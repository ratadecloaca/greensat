Pruebas de las reglas de privacidad en un PostgreSQL local que imita a Supabase:

```bash
createdb t && psql -d t -f stubs.sql -f ../schema.sql -f ../ejemplos.sql -f pruebas.sql
```
Las líneas marcadas «debe FALLAR» tienen que dar error de permisos.
