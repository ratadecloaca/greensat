"""Motor de cálculo rápido de GreenSat: el flujo del proyecto de ArcGIS, en Python y precalculado.

Idea: todo lo pesado se calcula UNA VEZ por provincia y se guarda en el ordenador; cuando el
usuario elige parcelas, el servidor solo lee de su disco y aplica la red (menos de 1 s).

    python -m greensat.motor.precalcular 28 23        # Madrid y Jaén
    python -m greensat.motor.precalcular --todas      # toda España (varias horas)
    python -m greensat.motor.precalcular --estado     # qué provincias están listas

Pasos por provincia (equivalentes al "Paso 0" de ArcGIS), todos reanudables:

    1. recintos   SIGPAC (cultivo declarado) de toda la provincia → base local con índice espacial
    2. teselas    rásteres de 8 × 8 km a 10 m con NDVI de verano (media 2019-hoy) y covariables
                  (altitud, pendiente, orientación, TWI, clima medio), calculados en Earth Engine
    3. modelos    la red del proyecto (8 neuronas tanh, pinball τ = 0,90) por cultivo
    4. resultados NDVI medio, potencial y brecha de TODOS los recintos de la provincia

Módulos:
    base.py        SQLite (recintos + R*Tree, teselas, modelos, resultados)
    recintos.py    descarga de SIGPAC por recuadros (como descarga_sigpac.py de ArcGIS)
    teselas.py     descarga de rásteres desde Earth Engine (computePixels)
    red.py         la red: entrenamiento con PyTorch (script del proyecto) y aplicación en NumPy
    zonas.py       zonas de mejora sobre la cuadrícula ráster (como la herramienta Zonas)
    precalcular.py orquesta los pasos 1-4
    consulta.py    lo que usa la API: parcela por punto, potencial, capa de recintos
    api.py         endpoints /api/rapido/*
"""
