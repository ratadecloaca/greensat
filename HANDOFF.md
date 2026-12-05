# Handoff

## Estado

Se limpiaron los lindes catastrales del mapa y se simplificó el selector del panel de resultados: Actual/Potencial/Brecha siguen en sus tarjetas y las vistas extra aparecen como botones compactos de Zonas de mejora y Por cultivo.

También se afinó el borde del resultado del modo Potencial. El backend devuelve la geometría (`huella`) de las celdas que tocan el lindero SIGPAC, recortada al recinto. Aporta las celdas exteriores que tocan el polígono, con el valor interior válido más cercano, solo para dibujarlas. Las estadísticas y las zonas analíticas siguen usando la máscara interior original.

El panel muestra por defecto el agregado de las parcelas calculadas. Al elegir una tarjeta de «Tus parcelas», filtra estadísticas, píxeles y zonas a esa parcela y enfoca el mapa; «Ver todas juntas» restaura el agregado.

El frontend usa `huella` para esas celdas; las interiores siguen usando cuadrados de 10 m. `frontend/dist` ya se reconstruyó con `VITE_API_URL=mismo`; `npm run build` terminó correctamente. No se ejecutaron pruebas.

## Archivos tocados

- `backend/greensat/motor/consulta.py`
- `backend/greensat/motor/teselas.py`
- `frontend/src/components/PanelResultado.tsx`
- `frontend/src/App.tsx`
- `frontend/src/lib/types.ts`
- `frontend/src/lib/mapaNativo.ts`
- `frontend/src/styles.css`

## Pendiente

El proceso activo de Uvicorn no se pudo reiniciar desde esta sesión: la política del entorno rechazó su terminación. Reiniciar GreenSat manualmente y volver a calcular la explotación para que el backend entregue las geometrías de borde nuevas.
