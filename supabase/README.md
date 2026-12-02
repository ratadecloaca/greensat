# Base de datos de Agrofriends (Supabase)

## Instalación (una vez)

1. Supabase → **SQL Editor** → *New query* → pega **todo** `schema.sql` → **Run**.
2. Nueva consulta → pega **todo** `ejemplos.sql` → **Run** (agricultores de ejemplo para la demo).
3. **Authentication → URL Configuration**:
   - *Site URL*: `https://ratadecloaca.github.io/greensat/`
   - *Redirect URLs*: añade `https://ratadecloaca.github.io/greensat/**` y `http://localhost:5173/**`
4. (Opcional, recomendado para la demo) **Authentication → Sign In / Providers → Email**:
   desactiva *Confirm email* para que las cuentas funcionen al momento. El correo gratuito de
   Supabase solo permite unos pocos envíos por hora.

Los dos scripts se pueden ejecutar varias veces sin romper nada.

## Qué contiene

| Tabla | Para qué |
|---|---|
| `perfiles` | Datos públicos: nombre, municipio (y su centro), foto |
| `perfiles_privado` | Cultivos e interruptores de privacidad |
| `parcelas` | Parcelas guardadas por cada usuario (con su último NDVI) |
| `seguimientos` | Solicitudes y seguimientos aceptados |
| `publicaciones` | Texto, foto, cosecha y novedades automáticas |
| `mensajes` | Chat privado entre agricultores que se siguen mutuamente |

Las **reglas de seguridad (RLS)** están en `schema.sql` y se han probado con 18 casos
(ver de quién se ve qué, quién puede escribir a quién, borrado de cuenta…).

Regenerar los ejemplos tras cambiar `backend/greensat/demo.py`:
```bash
cd backend && python ../supabase/generar_ejemplos.py > ../supabase/ejemplos.sql
```
