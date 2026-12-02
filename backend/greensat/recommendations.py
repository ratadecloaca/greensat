"""Alertas y recomendaciones basadas en reglas agronómicas fijas.

Las reglas son deliberadamente prudentes: el NDVI indica vigor, no diagnostica la causa.
Por eso cada recomendación sugiere qué COMPROBAR, no un tratamiento concreto.
Cada regla tiene un ``id`` estable para poder citarla en la memoria y en los tests.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

# Usos SIGPAC de cultivos leñosos (olivar, viñedo, frutales, cítricos, frutos secos…)
USOS_LENOSOS = {"OV", "VI", "VO", "FY", "FS", "FL", "CI", "CF", "CS", "FV", "OF", "OC"}


@dataclass
class Indicadores:
    ndvi: float
    ndmi: float | None = None
    tendencia: float | None = None          # cambio de NDVI frente a los compuestos previos
    fase: str = "desconocida"
    percentil_vecinas: float | None = None   # 0-100
    diff_mediana_vecinas: float | None = None
    n_vecinas: int = 0
    cv_intraparcela: float | None = None     # coeficiente de variación del NDVI en la parcela
    pct_max_propio: float | None = None
    lluvia_30d_mm: float | None = None
    lluvia_7d_prevista_mm: float | None = None
    sistema: str | None = None               # 'S' secano, 'R' regadío
    uso_sigpac: str | None = None
    dias_desde_imagen: int = 0


@dataclass
class Aviso:
    id: str
    nivel: str      # 'alta' | 'media' | 'info'
    titulo: str
    texto: str


def _lenoso(i: Indicadores) -> bool:
    return (i.uso_sigpac or "").upper() in USOS_LENOSOS


def alertas(i: Indicadores) -> list[Aviso]:
    out: list[Aviso] = []
    senescencia_normal = i.fase in ("senescencia", "suelo_o_barbecho")

    if i.tendencia is not None and i.tendencia <= -0.10 and not senescencia_normal:
        out.append(Aviso("A1", "alta", "Caída brusca del NDVI",
                         f"El vigor ha bajado {abs(i.tendencia):.2f} puntos respecto a las últimas imágenes "
                         "sin que corresponda al final de la campaña."))
    if i.percentil_vecinas is not None and i.n_vecinas >= 5 and i.percentil_vecinas < 20:
        out.append(Aviso("A2", "alta" if i.percentil_vecinas < 10 else "media",
                         "Por debajo de tus vecinas",
                         f"Tu parcela está en el {i.percentil_vecinas:.0f} % inferior de las "
                         f"{i.n_vecinas} parcelas con el mismo cultivo de tu zona."))
    if i.ndmi is not None and i.ndmi < 0.0 and i.ndvi > 0.3 and i.fase in ("crecimiento", "maximo", "estable"):
        out.append(Aviso("A3", "media", "Posible estrés hídrico",
                         "El índice de humedad (NDMI) es bajo para una vegetación activa."))
    # Tras la cosecha o en barbecho las diferencias dentro de la parcela no indican un problema
    if i.cv_intraparcela is not None and i.cv_intraparcela > 0.25 and i.ndvi > 0.25 and not senescencia_normal:
        out.append(Aviso("A4", "media", "Parcela muy heterogénea",
                         "Hay zonas con vigor muy distinto dentro de la misma parcela."))
    if i.dias_desde_imagen > 20:
        out.append(Aviso("A5", "info", "Imagen antigua",
                         f"La última imagen sin nubes es de hace {i.dias_desde_imagen} días."))
    return out


def recomendaciones(i: Indicadores) -> list[Aviso]:
    out: list[Aviso] = []
    seco = i.lluvia_30d_mm is not None and i.lluvia_30d_mm < 15
    llueve_pronto = (i.lluvia_7d_prevista_mm or 0) >= 10
    bajo_vecinas = i.percentil_vecinas is not None and i.n_vecinas >= 5 and i.percentil_vecinas < 35
    estres = i.ndmi is not None and i.ndmi < 0.05

    if i.fase in ("senescencia", "suelo_o_barbecho"):
        out.append(Aviso("R0", "info", "Descenso esperado",
                         "La curva indica final de ciclo o suelo sin cultivo: un NDVI bajo es normal ahora. "
                         "Compara con la misma fecha de años anteriores en la gráfica."))
        return out

    if estres and i.sistema == "R":
        out.append(Aviso("R1", "alta", "Revisa el riego",
                         "Parcela de regadío con señales de falta de agua: comprueba caudales, goteros o "
                         "turnos de riego, sobre todo en las zonas más rojas del mapa."
                         + (" Hay lluvia prevista esta semana." if llueve_pronto else "")))
    elif estres and seco:
        out.append(Aviso("R2", "media", "Sequía en secano",
                         "Lleva poca lluvia en 30 días y la humedad del cultivo es baja. Si es posible, "
                         "retrasa aportes de abono hasta que llueva para no forzar la planta."))

    if bajo_vecinas and not estres:
        if _lenoso(i):
            texto = ("Tu cultivo leñoso tiene menos vigor que los de alrededor con humedad normal: "
                     "revisa poda, estado sanitario (plagas y enfermedades) y abonado.")
        else:
            texto = ("Menos vigor que las vecinas sin falta de agua aparente: revisa la nascencia, "
                     "posibles carencias de nitrógeno y presencia de malas hierbas o plagas.")
        out.append(Aviso("R3", "media", "Por qué va por detrás", texto))

    if i.cv_intraparcela is not None and i.cv_intraparcela > 0.25:
        out.append(Aviso("R4", "media", "Visita las zonas débiles",
                         "Empieza la inspección por las columnas más bajas del mapa 3D: pueden indicar "
                         "encharcamiento, compactación, fallos de siembra o de riego."))

    if i.pct_max_propio is not None and i.pct_max_propio >= 90 and not bajo_vecinas:
        out.append(Aviso("R5", "info", "Muy buen estado",
                         "Estás cerca del máximo histórico de tu parcela. Mantén el manejo actual."))

    if not out:
        out.append(Aviso("R6", "info", "Sin incidencias",
                         "No se detectan anomalías. Vuelve a consultar tras la próxima imagen (cada ~5 días)."))
    return out


def evaluar(i: Indicadores) -> dict:
    return {"alertas": [asdict(a) for a in alertas(i)],
            "recomendaciones": [asdict(r) for r in recomendaciones(i)]}
