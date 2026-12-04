-- =====================================================================================
-- GreenSat · Agrofriends — esquema de base de datos para Supabase
-- Pegar entero en Supabase → SQL Editor → Run. Se puede ejecutar más de una vez.
--
-- Privacidad (decidida con el equipo):
--   · Cualquier usuario con sesión ve el perfil PÚBLICO: nombre, municipio y foto.
--   · Cultivos, parcelas (con su NDVI) y cosechas solo los ven los seguidores ACEPTADOS,
--     y solo lo que el dueño haya activado en sus interruptores.
--   · Seguir = solicitud + aceptación. El chat se abre cuando ambos se siguen.
--   · En el mapa cada agricultor aparece en el centro de su municipio, nunca en sus parcelas.
-- =====================================================================================

-- ------------------------------------------------------------------ tablas
create table if not exists public.perfiles (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (char_length(nombre) between 1 and 60),
  apellidos   text not null default '' check (char_length(apellidos) <= 80),
  municipio   text not null check (char_length(municipio) between 1 and 120),
  lon         double precision not null check (lon between -19 and 5),
  lat         double precision not null check (lat between 27 and 44.5),
  foto_url    text,
  es_ejemplo  boolean not null default false,
  creado      timestamptz not null default now()
);

create table if not exists public.perfiles_privado (
  id                uuid primary key references public.perfiles(id) on delete cascade,
  cultivos          text[] not null default '{}',
  mostrar_cultivos  boolean not null default true,
  mostrar_parcelas  boolean not null default true,
  mostrar_cosechas  boolean not null default true,
  novedades_auto    boolean not null default true
);

create table if not exists public.parcelas (
  id               uuid primary key default gen_random_uuid(),
  usuario          uuid not null references public.perfiles(id) on delete cascade,
  nombre           text not null check (char_length(nombre) between 1 and 80),
  referencia       jsonb not null,
  ref_texto        text not null,
  geometry         jsonb not null,
  cultivo          integer,
  sistema          text check (sistema in ('S', 'R')),
  superficie_m2    double precision,
  ultimo_ndvi      real,
  ultimo_pct_max   real,
  ultimo_percentil real,
  fecha_imagen     date,
  creado           timestamptz not null default now(),
  unique (usuario, ref_texto)
);

create table if not exists public.seguimientos (
  seguidor  uuid not null references public.perfiles(id) on delete cascade,
  seguido   uuid not null references public.perfiles(id) on delete cascade,
  estado    text not null default 'pendiente' check (estado in ('pendiente', 'aceptado')),
  creado    timestamptz not null default now(),
  primary key (seguidor, seguido),
  check (seguidor <> seguido)
);

create table if not exists public.publicaciones (
  id           uuid primary key default gen_random_uuid(),
  autor        uuid not null references public.perfiles(id) on delete cascade,
  tipo         text not null check (tipo in ('texto', 'foto', 'cosecha', 'auto')),
  texto        text check (char_length(texto) <= 2000),
  foto_url     text,
  parcela      uuid references public.parcelas(id) on delete set null,
  campana      integer check (campana between 2000 and 2100),
  kg           double precision check (kg >= 0),
  kg_ha        double precision check (kg_ha >= 0),
  visibilidad  text not null default 'seguidores' check (visibilidad in ('publica', 'seguidores', 'privada')),
  creado       timestamptz not null default now()
);
create index if not exists publicaciones_autor_creado on public.publicaciones (autor, creado desc);

create table if not exists public.mensajes (
  id      bigserial primary key,
  de      uuid not null references public.perfiles(id) on delete cascade,
  para    uuid not null references public.perfiles(id) on delete cascade,
  texto   text not null check (char_length(texto) between 1 and 2000),
  leido   boolean not null default false,
  creado  timestamptz not null default now()
);
create index if not exists mensajes_para_leido on public.mensajes (para, leido);

-- ------------------------------------------------------------------ permisos de tabla
-- Los proyectos nuevos de Supabase ya no dan permisos automáticos sobre las tablas nuevas:
-- hay que concederlos. Quién ve QUÉ FILAS lo siguen decidiendo las reglas (RLS) de abajo.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.perfiles, public.perfiles_privado, public.parcelas,
  public.seguimientos, public.publicaciones to authenticated;
grant select, insert on public.mensajes to authenticated;
grant usage, select on sequence public.mensajes_id_seq to authenticated;

-- ------------------------------------------------------------------ funciones de apoyo
-- SECURITY DEFINER para poder consultarse desde las reglas sin recursión.
create or replace function public.sigue(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from seguimientos where seguidor = a and seguido = b and estado = 'aceptado')
$$;

create or replace function public.amigos(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.sigue(a, b) and public.sigue(b, a)
$$;

create or replace function public.permite(dueno uuid, que text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select case que when 'cultivos' then mostrar_cultivos when 'parcelas' then mostrar_parcelas
                                    when 'cosechas' then mostrar_cosechas end
                   from perfiles_privado where id = dueno), false)
$$;

create or replace function public.distancia_km(lat1 double precision, lon1 double precision,
                                               lat2 double precision, lon2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2)
         + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)))
$$;

-- ------------------------------------------------------------------ reglas (RLS)
alter table public.perfiles          enable row level security;
alter table public.perfiles_privado  enable row level security;
alter table public.parcelas          enable row level security;
alter table public.seguimientos      enable row level security;
alter table public.publicaciones     enable row level security;
alter table public.mensajes          enable row level security;

drop policy if exists perfiles_leer on public.perfiles;
drop policy if exists perfiles_crear on public.perfiles;
drop policy if exists perfiles_editar on public.perfiles;
drop policy if exists perfiles_borrar on public.perfiles;
create policy perfiles_leer   on public.perfiles for select to authenticated using (true);
create policy perfiles_crear  on public.perfiles for insert to authenticated with check (id = auth.uid() and not es_ejemplo);
create policy perfiles_editar on public.perfiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid() and not es_ejemplo);
create policy perfiles_borrar on public.perfiles for delete to authenticated using (id = auth.uid());

drop policy if exists privado_leer on public.perfiles_privado;
drop policy if exists privado_crear on public.perfiles_privado;
drop policy if exists privado_editar on public.perfiles_privado;
create policy privado_leer   on public.perfiles_privado for select to authenticated
  using (id = auth.uid() or public.sigue(auth.uid(), id));
create policy privado_crear  on public.perfiles_privado for insert to authenticated with check (id = auth.uid());
create policy privado_editar on public.perfiles_privado for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists parcelas_leer on public.parcelas;
drop policy if exists parcelas_crear on public.parcelas;
drop policy if exists parcelas_editar on public.parcelas;
drop policy if exists parcelas_borrar on public.parcelas;
create policy parcelas_leer   on public.parcelas for select to authenticated
  using (usuario = auth.uid() or (public.sigue(auth.uid(), usuario) and public.permite(usuario, 'parcelas')));
create policy parcelas_crear  on public.parcelas for insert to authenticated with check (usuario = auth.uid());
create policy parcelas_editar on public.parcelas for update to authenticated using (usuario = auth.uid()) with check (usuario = auth.uid());
create policy parcelas_borrar on public.parcelas for delete to authenticated using (usuario = auth.uid());

drop policy if exists seg_leer on public.seguimientos;
drop policy if exists seg_pedir on public.seguimientos;
drop policy if exists seg_aceptar on public.seguimientos;
drop policy if exists seg_borrar on public.seguimientos;
create policy seg_leer    on public.seguimientos for select to authenticated using (seguidor = auth.uid() or seguido = auth.uid());
create policy seg_pedir   on public.seguimientos for insert to authenticated with check (seguidor = auth.uid() and estado = 'pendiente');
create policy seg_aceptar on public.seguimientos for update to authenticated using (seguido = auth.uid()) with check (seguido = auth.uid() and estado = 'aceptado');
create policy seg_borrar  on public.seguimientos for delete to authenticated using (seguidor = auth.uid() or seguido = auth.uid());

drop policy if exists pub_leer on public.publicaciones;
drop policy if exists pub_crear on public.publicaciones;
drop policy if exists pub_editar on public.publicaciones;
drop policy if exists pub_borrar on public.publicaciones;
create policy pub_leer   on public.publicaciones for select to authenticated using (
  autor = auth.uid()
  or (visibilidad = 'publica' and (tipo <> 'cosecha' or public.permite(autor, 'cosechas')))
  or (visibilidad = 'seguidores' and public.sigue(auth.uid(), autor) and (tipo <> 'cosecha' or public.permite(autor, 'cosechas'))));
create policy pub_crear  on public.publicaciones for insert to authenticated with check (autor = auth.uid());
create policy pub_editar on public.publicaciones for update to authenticated using (autor = auth.uid()) with check (autor = auth.uid());
create policy pub_borrar on public.publicaciones for delete to authenticated using (autor = auth.uid());

drop policy if exists msg_leer on public.mensajes;
drop policy if exists msg_enviar on public.mensajes;
drop policy if exists msg_leido on public.mensajes;
create policy msg_leer   on public.mensajes for select to authenticated using (de = auth.uid() or para = auth.uid());
create policy msg_enviar on public.mensajes for insert to authenticated with check (de = auth.uid() and public.amigos(de, para));
create policy msg_leido  on public.mensajes for update to authenticated using (para = auth.uid()) with check (para = auth.uid());
-- del mensaje recibido solo se puede cambiar "leido"
revoke update on public.mensajes from authenticated;
grant update (leido) on public.mensajes to authenticated;

-- ------------------------------------------------------------------ automatismos
-- Al crear la cuenta se crea el perfil con los datos del formulario de registro.
create or replace function public.nuevo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into perfiles (id, nombre, apellidos, municipio, lon, lat)
  values (new.id, coalesce(nullif(m->>'nombre', ''), 'Agricultor'), coalesce(m->>'apellidos', ''),
          coalesce(nullif(m->>'municipio', ''), 'Madrid'),
          coalesce((m->>'lon')::double precision, -3.7038), coalesce((m->>'lat')::double precision, 40.4168))
  on conflict (id) do nothing;
  insert into perfiles_privado (id, cultivos)
  values (new.id, coalesce(array(select jsonb_array_elements_text(m->'cultivos')), '{}'))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users for each row execute function public.nuevo_usuario();

-- Los agricultores de ejemplo aceptan automáticamente y siguen de vuelta (para poder probar el chat).
create or replace function public.ejemplo_acepta() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from perfiles where id = new.seguido and es_ejemplo) then
    update seguimientos set estado = 'aceptado' where seguidor = new.seguidor and seguido = new.seguido;
    insert into seguimientos (seguidor, seguido, estado) values (new.seguido, new.seguidor, 'aceptado')
    on conflict (seguidor, seguido) do update set estado = 'aceptado';
  end if;
  return null;
end $$;
drop trigger if exists ejemplo_acepta on public.seguimientos;
create trigger ejemplo_acepta after insert on public.seguimientos for each row
  when (new.estado = 'pendiente') execute function public.ejemplo_acepta();

-- ------------------------------------------------------------------ consultas para la web
-- Agricultores a menos de km del municipio del usuario, con el estado de seguimiento.
create or replace function public.agricultores_cercanos(km double precision default 50)
returns table (id uuid, nombre text, apellidos text, municipio text, lon double precision, lat double precision,
               foto_url text, es_ejemplo boolean, distancia_km double precision, yo_sigo text, me_sigue text)
language sql stable security invoker set search_path = public as $$
  with yo as (select lat, lon from perfiles where id = auth.uid())
  select p.id, p.nombre, p.apellidos, p.municipio, p.lon, p.lat, p.foto_url, p.es_ejemplo,
         round(distancia_km(yo.lat, yo.lon, p.lat, p.lon)::numeric, 1)::double precision,
         (select estado from seguimientos s where s.seguidor = auth.uid() and s.seguido = p.id),
         (select estado from seguimientos s where s.seguidor = p.id and s.seguido = auth.uid())
  from perfiles p, yo
  where p.id <> auth.uid() and distancia_km(yo.lat, yo.lon, p.lat, p.lon) <= km
  order by 9
$$;

-- Publicaciones públicas de agricultores a menos de km (pestaña «Mi zona»).
create or replace function public.publicaciones_zona(km double precision default 50, limite integer default 50)
returns setof public.publicaciones
language sql stable security invoker set search_path = public as $$
  select pu.* from publicaciones pu
  join perfiles a on a.id = pu.autor
  join perfiles yo on yo.id = auth.uid()
  where pu.visibilidad = 'publica' and distancia_km(yo.lat, yo.lon, a.lat, a.lon) <= km
  order by pu.creado desc limit limite
$$;

-- Contadores para los avisos dentro de la web.
create or replace function public.contadores() returns json
language sql stable security invoker set search_path = public as $$
  select json_build_object(
    'solicitudes', (select count(*) from seguimientos where seguido = auth.uid() and estado = 'pendiente'),
    'mensajes', (select count(*) from mensajes where para = auth.uid() and not leido))
$$;

-- Borrar mi cuenta y todos mis datos (perfil, parcelas, publicaciones, mensajes, seguimientos).
create or replace function public.borrar_mi_cuenta() returns void
language plpgsql security definer set search_path = public as $$
declare yo uuid := auth.uid();
begin
  if yo is null then raise exception 'Sin sesión'; end if;
  -- (las fotos las borra antes la web con la API de Storage, que no permite borrarlas desde SQL)
  delete from perfiles where id = yo;
  delete from auth.users where id = yo;
end $$;

revoke all on function public.borrar_mi_cuenta() from public, anon;
grant execute on function public.borrar_mi_cuenta() to authenticated;

-- ------------------------------------------------------------------ fotos
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', true) on conflict (id) do nothing;
drop policy if exists fotos_subir on storage.objects;
drop policy if exists fotos_cambiar on storage.objects;
drop policy if exists fotos_borrar on storage.objects;
create policy fotos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy fotos_cambiar on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy fotos_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ------------------------------------------------------------------ chat en tiempo real
do $$ begin
  alter publication supabase_realtime add table public.mensajes;
exception when duplicate_object then null; end $$;

-- funciones que llama la web
grant execute on function public.agricultores_cercanos(double precision), public.publicaciones_zona(double precision, integer),
  public.contadores(), public.sigue(uuid, uuid), public.amigos(uuid, uuid), public.permite(uuid, text),
  public.distancia_km(double precision, double precision, double precision, double precision) to authenticated;
