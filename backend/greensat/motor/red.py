"""Red neuronal de cuantiles: el NDVI que se puede alcanzar en cada tipo de terreno.

Es la red del proyecto de ArcGIS (``RedNeuronal.pyt``). Se ENTRENA con PyTorch, con la
misma función que el script del proyecto (``entrenar_torch``), y se APLICA con NumPy: el
servidor que atiende a los usuarios no necesita cargar PyTorch. Si PyTorch no está
instalado, se entrena con la versión NumPy de ``RedCuantil`` (misma red y misma pérdida).

    entradas tipificadas -> 8 neuronas tanh -> 1 salida

Pérdida *pinball* con tau = 0,90: quedarse corto pesa 9 veces más que pasarse, así que la
red no aprende el NDVI medio de un terreno sino su techo realista (percentil 90): lo que
consiguen las mejores parcelas del entorno con el mismo cultivo en ese mismo terreno.

La validación es la de ArcGIS: se apartan el 20 % de los píxeles y se mide la *cobertura*
(fracción de píxeles por debajo del potencial). Si la red está bien calibrada vale ~0,90,
también por tramos de potencial.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np

TAU = 0.90
NEURONAS = 8
SEMILLA = 42


def pinball(y: np.ndarray, pred: np.ndarray, tau: float = TAU) -> float:
    e = y - pred
    return float(np.maximum(tau * e, (tau - 1.0) * e).mean())


def corte(n: int, frac_entreno: float = 0.8, semilla: int = SEMILLA) -> tuple[np.ndarray, np.ndarray]:
    """Índices de entrenamiento y validación, reproducibles."""
    idx = np.random.default_rng(semilla).permutation(n)
    k = int(n * frac_entreno)
    return idx[:k], idx[k:]


@dataclass
class RedCuantil:
    """Perceptrón de una capa oculta entrenado con pérdida pinball (Adam, por lotes)."""

    tau: float = TAU
    neuronas: int = NEURONAS
    epocas: int = 120
    lote: int = 256
    lr: float = 0.02
    decae: float = 0.97          # el paso se multiplica por esto en cada época
    semilla: int = SEMILLA
    pesos: dict[str, np.ndarray] = field(default_factory=dict)
    mu: np.ndarray | None = None
    sd: np.ndarray | None = None
    historial: list[float] = field(default_factory=list)

    # ------------------------------------------------------------------ propagación
    def _adelante(self, Xn: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        w = self.pesos
        h = np.tanh(Xn @ w["W1"] + w["b1"])
        return h, (h @ w["W2"] + w["b2"]).ravel()

    def _tipificar(self, X: np.ndarray) -> np.ndarray:
        return (X - self.mu) / self.sd

    @property
    def n_parametros(self) -> int:
        return int(sum(v.size for v in self.pesos.values()))

    # ------------------------------------------------------------------ entrenamiento
    def ajustar(self, X: np.ndarray, y: np.ndarray) -> "RedCuantil":
        X = np.asarray(X, dtype=np.float64)
        y = np.asarray(y, dtype=np.float64)
        rng = np.random.default_rng(self.semilla)
        self.mu = X.mean(axis=0)
        self.sd = X.std(axis=0)
        self.sd[self.sd == 0] = 1.0
        Xn = self._tipificar(X)
        n, d = Xn.shape

        # Inicialización como la de torch.nn.Linear (uniforme ±1/sqrt(entradas)).
        # El sesgo de salida arranca en el percentil tau: converge mucho antes.
        a1, a2 = 1 / np.sqrt(d), 1 / np.sqrt(self.neuronas)
        self.pesos = {
            "W1": rng.uniform(-a1, a1, (d, self.neuronas)), "b1": rng.uniform(-a1, a1, self.neuronas),
            "W2": rng.uniform(-a2, a2, (self.neuronas, 1)), "b2": np.array([np.quantile(y, self.tau)]),
        }
        m = {k: np.zeros_like(v) for k, v in self.pesos.items()}
        v = {k: np.zeros_like(v) for k, v in self.pesos.items()}
        b1, b2, eps, t = 0.9, 0.999, 1e-8, 0
        lr = self.lr
        self.historial = []

        for _ in range(self.epocas):
            perm = rng.permutation(n)
            for i in range(0, n, self.lote):
                j = perm[i:i + self.lote]
                xb, yb = Xn[j], y[j]
                h, pred = self._adelante(xb)
                e = yb - pred
                # derivada de la pinball respecto a la predicción
                g = np.where(e > 0, -self.tau, 1.0 - self.tau)[:, None] / len(j)
                dh = (g @ self.pesos["W2"].T) * (1.0 - h ** 2)
                grad = {"W2": h.T @ g, "b2": g.sum(axis=0), "W1": xb.T @ dh, "b1": dh.sum(axis=0)}
                t += 1
                for k in self.pesos:
                    m[k] = b1 * m[k] + (1 - b1) * grad[k]
                    v[k] = b2 * v[k] + (1 - b2) * grad[k] ** 2
                    mh, vh = m[k] / (1 - b1 ** t), v[k] / (1 - b2 ** t)
                    self.pesos[k] = self.pesos[k] - lr * mh / (np.sqrt(vh) + eps)
            lr *= self.decae
            self.historial.append(pinball(y, self._adelante(Xn)[1], self.tau))
        return self

    def predecir(self, X: np.ndarray) -> np.ndarray:
        if not self.pesos:
            raise RuntimeError("La red no está entrenada")
        return self._adelante(self._tipificar(np.asarray(X, dtype=np.float64)))[1]


def validar(red: RedCuantil, X: np.ndarray, y: np.ndarray, tramos: int = 5) -> dict[str, Any]:
    """Cobertura global y por tramos de potencial (de menor a mayor)."""
    p = red.predecir(X)
    orden = np.argsort(p)
    por_tramo = []
    for b in np.array_split(orden, tramos):
        if len(b):
            por_tramo.append({"potencial_medio": round(float(p[b].mean()), 3),
                              "cobertura": round(float((y[b] <= p[b]).mean()), 3), "n": int(len(b))})
    return {"cobertura": round(float((y <= p).mean()), 3), "objetivo": red.tau, "n": int(len(y)),
            "pinball": round(pinball(y, p, red.tau), 5), "tramos": por_tramo}


def entrenar_y_validar(X: np.ndarray, y: np.ndarray, **kw) -> tuple[RedCuantil, dict[str, Any]]:
    """Corte 80/20, entrena con el 80 % y valida con el 20 % apartado (como en ArcGIS).

    Después reentrena con todos los píxeles para predecir: la validación ya está medida.
    """
    tr, va = corte(len(y))
    red = RedCuantil(**kw).ajustar(X[tr], y[tr])
    val = validar(red, X[va], y[va])
    final = RedCuantil(**kw).ajustar(X, y)
    val["parametros"] = final.n_parametros
    return final, val


# ------------------------------------------------------------------------------ PyTorch (script del proyecto)
def _pasos(n: int, lote: int, objetivo: int = 3000) -> int:
    """Épocas para dar ~``objetivo`` pasos de Adam. En ArcGIS había cientos de miles de píxeles
    por cultivo y bastaban 30 épocas; con menos píxeles hacen falta más épocas."""
    por_epoca = max(1, -(-n // lote))
    return int(min(400, max(30, round(objetivo / por_epoca))))


def entrenar_torch(X: np.ndarray, y: np.ndarray, *, tau: float = TAU, neuronas: int = NEURONAS,
                   lr: float = 0.01, semilla: int = SEMILLA) -> RedCuantil:
    """``entrenar`` de RedNeuronal.pyt: Linear → Tanh → Linear, pinball, Adam y paso decreciente.

    Diferencias con el script de ArcGIS (por haber menos píxeles por cultivo y provincia):
    el lote es de 512 en vez de 8192 y el número de épocas se ajusta para dar ~3000 pasos.
    Devuelve una ``RedCuantil`` con los pesos copiados, para aplicarla sin PyTorch.
    """
    import torch
    import torch.nn as nn

    torch.manual_seed(semilla)
    mu = X.mean(axis=0)
    sd = X.std(axis=0)
    sd[sd == 0] = 1.0
    Xt = torch.tensor((X - mu) / sd, dtype=torch.float32)
    yt = torch.tensor(y, dtype=torch.float32)

    red = nn.Sequential(nn.Linear(X.shape[1], neuronas), nn.Tanh(), nn.Linear(neuronas, 1))
    with torch.no_grad():  # arranca en el percentil tau: converge antes
        red[2].bias.fill_(float(np.quantile(y, tau)))
    lote = min(8192, max(64, 512))
    epocas = _pasos(len(yt), lote)
    opt = torch.optim.Adam(red.parameters(), lr=lr)
    sch = torch.optim.lr_scheduler.ExponentialLR(opt, gamma=0.02 ** (1 / epocas))  # termina en lr × 0,02
    n = len(yt)
    for _ in range(epocas):
        perm = torch.randperm(n)
        for i in range(0, n, lote):
            j = perm[i:i + lote]
            e = yt[j] - red(Xt[j]).squeeze(-1)
            perdida = torch.maximum(tau * e, (tau - 1.0) * e).mean()
            opt.zero_grad()
            perdida.backward()
            opt.step()
        sch.step()

    out = RedCuantil(tau=tau, neuronas=neuronas)
    out.mu, out.sd = mu, sd
    out.pesos = {"W1": red[0].weight.detach().numpy().T.astype(np.float64),
                 "b1": red[0].bias.detach().numpy().astype(np.float64),
                 "W2": red[2].weight.detach().numpy().T.astype(np.float64),
                 "b2": red[2].bias.detach().numpy().astype(np.float64)}
    return out


def hay_torch() -> bool:
    try:
        import torch  # noqa: F401
        return True
    except Exception:
        return False


def entrenar(X: np.ndarray, y: np.ndarray) -> tuple[RedCuantil, dict[str, Any]]:
    """Corte 80/20 como en ArcGIS: entrena con el 80 %, valida con el 20 % y reentrena con todo."""
    fit = entrenar_torch if hay_torch() else (lambda a, b: RedCuantil().ajustar(a, b))
    tr, va = corte(len(y))
    val = validar(fit(X[tr], y[tr]), X[va], y[va])
    final = fit(X, y)
    val["parametros"] = final.n_parametros
    val["motor"] = "pytorch" if hay_torch() else "numpy"
    return final, val


def a_dict(red: RedCuantil) -> dict[str, Any]:
    return {"tau": red.tau, "neuronas": red.neuronas, "mu": red.mu.tolist(), "sd": red.sd.tolist(),
            "pesos": {k: v.tolist() for k, v in red.pesos.items()}}


def de_dict(d: dict[str, Any]) -> RedCuantil:
    red = RedCuantil(tau=d["tau"], neuronas=d["neuronas"])
    red.mu, red.sd = np.asarray(d["mu"]), np.asarray(d["sd"])
    red.pesos = {k: np.asarray(v) for k, v in d["pesos"].items()}
    return red
