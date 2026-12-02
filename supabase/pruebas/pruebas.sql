\set ON_ERROR_STOP 0
\pset footer off
-- usuarios reales A (Aranjuez) y B (Ocaña)
insert into auth.users values ('aaaaaaaa-0000-4000-8000-000000000000','a@x.es','{"nombre":"Ana","apellidos":"Prueba","municipio":"Aranjuez","lon":-3.60,"lat":40.03,"cultivos":["Maíz","Trigo"]}');
insert into auth.users values ('bbbbbbbb-0000-4000-8000-000000000000','b@x.es','{"nombre":"Bea","municipio":"Ocaña","lon":-3.50,"lat":39.96}');
grant usage, select on all sequences in schema public to authenticated;

set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000000';
select '1 perfil creado por trigger' t, nombre, municipio, (select cultivos from perfiles_privado where id = auth.uid()) from perfiles where id = auth.uid();
select '2 A ve perfiles' t, count(*) from perfiles;
select '3 A ve privado de Manuel (no le sigue) → 0' t, count(*) from perfiles_privado where id = '00000000-0000-4000-8000-000000000003';
select '4 A ve parcelas ajenas → 0' t, count(*) from parcelas;
select '5 A ve pubs (solo públicas, 12 esperadas sin la auto de Lucía ni la cosecha de Manuel)' t, count(*) from publicaciones;
insert into seguimientos (seguidor, seguido) values (auth.uid(), '00000000-0000-4000-8000-000000000001');
select '6 seguir a Lucía (ejemplo) → aceptado y recíproco' t, seguidor = auth.uid() as yo, estado from seguimientos order by 2;
select '7 ahora A ve privado, parcela y pubs de Lucía' t, (select count(*) from perfiles_privado where id='00000000-0000-4000-8000-000000000001') privado,
  (select count(*) from parcelas) parcelas, (select count(*) from publicaciones where autor='00000000-0000-4000-8000-000000000001') pubs_lucia;
insert into mensajes (de, para, texto) values (auth.uid(), '00000000-0000-4000-8000-000000000001', 'Hola Lucía');
select '8 mensaje a Lucía enviado' t, count(*) from mensajes;
insert into mensajes (de, para, texto) values (auth.uid(), '00000000-0000-4000-8000-000000000002', 'Hola Amparo');  -- debe FALLAR
insert into seguimientos (seguidor, seguido, estado) values (auth.uid(), 'bbbbbbbb-0000-4000-8000-000000000000', 'aceptado'); -- debe FALLAR
insert into seguimientos (seguidor, seguido) values (auth.uid(), 'bbbbbbbb-0000-4000-8000-000000000000');
select '9 cercanos a Aranjuez <=50 km' t, nombre, municipio, distancia_km, yo_sigo, me_sigue from agricultores_cercanos(50);
select '10 zona: pubs públicas cercanas' t, count(*) from publicaciones_zona(50);
update perfiles set nombre = 'Hack' where id = 'bbbbbbbb-0000-4000-8000-000000000000';
select '11 A no puede editar a B' t, nombre from perfiles where id = 'bbbbbbbb-0000-4000-8000-000000000000';

set request.jwt.claim.sub = 'bbbbbbbb-0000-4000-8000-000000000000';
select '12 contadores de B' t, contadores();
select '13 B ve el privado de A antes de nada? → 0' t, count(*) from perfiles_privado where id = 'aaaaaaaa-0000-4000-8000-000000000000';
update seguimientos set estado = 'aceptado' where seguido = auth.uid();
select '14 B aceptó' t, estado from seguimientos where seguido = auth.uid();
insert into mensajes (de, para, texto) values (auth.uid(), 'aaaaaaaa-0000-4000-8000-000000000000', 'Hola'); -- debe FALLAR (no mutuo)

set request.jwt.claim.sub = 'aaaaaaaa-0000-4000-8000-000000000000';
select '15 A ve privado de B tras aceptar' t, count(*) from perfiles_privado where id = 'bbbbbbbb-0000-4000-8000-000000000000';
insert into publicaciones (autor, tipo, texto, visibilidad) values (auth.uid(), 'texto', 'privada mía', 'privada');
insert into publicaciones (autor, tipo, texto, visibilidad) values ('bbbbbbbb-0000-4000-8000-000000000000', 'texto', 'suplantación', 'publica'); -- debe FALLAR

set request.jwt.claim.sub = 'bbbbbbbb-0000-4000-8000-000000000000';
select '16 B no ve la privada de A' t, count(*) from publicaciones where texto = 'privada mía';
update mensajes set texto = 'cambiado';  -- debe FALLAR (solo leido)
select '17 borrar cuenta B' t; select borrar_mi_cuenta();
reset role;
select '18 B borrado' t, (select count(*) from auth.users where email='b@x.es') users, (select count(*) from perfiles where nombre='Bea') perfiles, (select count(*) from seguimientos where seguido='bbbbbbbb-0000-4000-8000-000000000000') seg;
