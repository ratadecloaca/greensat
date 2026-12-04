-- GreenSat · motor rápido: copia en la nube de lo que entrena el servidor local.
-- Proyecto Supabase: greensat-motor (https://begrsgqfzbdwtdjfneid.supabase.co). Ya aplicado.
-- Escribe solo el servidor (clave secreta en backend/.env). Leer es público: no hay datos personales.

create table if not exists public.motor_provincias (
  provincia   smallint primary key,
  nombre      text not null,
  campana     smallint not null,
  recintos    integer,
  modelos     integer,
  actualizado timestamptz not null default now()
);

create table if not exists public.motor_modelos (
  provincia   smallint not null,
  producto    smallint not null,
  cultivo     text,
  campana     smallint not null,
  entrenado   timestamptz not null,
  red         jsonb not null,
  validacion  jsonb not null,
  meta        jsonb not null,
  primary key (provincia, producto, campana)
);

create table if not exists public.motor_resumen (
  ref         text not null,
  campana     smallint not null,
  provincia   smallint not null,
  producto    smallint,
  n_px        integer,
  ndvi_medio  real,
  potencial   real,
  brecha      real,
  primary key (ref, campana)
);
create index if not exists motor_resumen_prov on public.motor_resumen (provincia, campana);

alter table public.motor_provincias enable row level security;
alter table public.motor_modelos    enable row level security;
alter table public.motor_resumen    enable row level security;

create policy "lectura publica" on public.motor_provincias for select to anon, authenticated using (true);
create policy "lectura publica" on public.motor_modelos    for select to anon, authenticated using (true);
create policy "lectura publica" on public.motor_resumen    for select to anon, authenticated using (true);

grant select on public.motor_provincias, public.motor_modelos, public.motor_resumen to anon, authenticated;
grant all    on public.motor_provincias, public.motor_modelos, public.motor_resumen to service_role;
