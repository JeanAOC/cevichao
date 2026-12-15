-- Corrige los precios del menú de Cevichocho según el cartel. Ejecutar en Supabase → SQL Editor (si ya corriste
-- 2026-11-15-cevichocho.sql). Es seguro ejecutarlo más de una vez.
--  * Cevichocho con corvina: $2.00 (antes $3.00).
--  * Camarón, ceviche de camarón y ceviche de pescado tienen dos precios ($4 y $5); la solo fritada, $5 y $6.
--    Cada precio es un plato aparte (las claves de los platos viejos no cambian, así que los pedidos ya hechos siguen igual).
-- Si en la app editaste a mano otros precios, esto vuelve a poner los del cartel solo en los platos de esta lista.

insert into chocho_menu (key, label, price, active, sort) values
  ('corvina',                   'Cevichocho con corvina',                          2.00, true,  4),
  ('cuero_cocinado_reventado',  'Cevichocho con cuero cocinado + reventado',       3.00, true,  5),
  ('volquetero',                'Volquetero',                                      3.00, true,  6),
  ('fritada',                   'Cevichocho con fritada',                          3.50, true,  7),
  ('mixto_cuero_corvina',       'Mixto cuero cocinado + corvina',                  3.50, true,  8),
  ('camaron',                   'Cevichocho con camarón ($4)',                     4.00, true,  9),
  ('ceviche_camaron',           'Ceviche de camarón ($4)',                         4.00, true, 10),
  ('ceviche_pescado',           'Ceviche de pescado ($4)',                         4.00, true, 11),
  ('mixto_fritada_cuero',       'Mixto fritada + cuero cocinado',                  4.50, true, 12),
  ('mixto_fritada_reventado',   'Mixto fritada + cuero reventado',                 4.50, true, 13),
  ('mixto_cuero_atun',          'Mixto cuero cocinado + atún',                     4.50, true, 14),
  ('camaron_5',                 'Cevichocho con camarón ($5)',                     5.00, true, 15),
  ('ceviche_camaron_5',         'Ceviche de camarón ($5)',                         5.00, true, 16),
  ('ceviche_pescado_5',         'Ceviche de pescado ($5)',                         5.00, true, 17),
  ('mixto_atun_camaron',        'Mixto atún + camarón',                            5.00, true, 18),
  ('mixto_corvina_camaron',     'Mixto corvina + camarón',                         5.00, true, 19),
  ('mixto_cuero_camaron',       'Mixto cuero cocinado + camarón',                  5.00, true, 20),
  ('solo_fritada',              'Solo fritada ($5)',                               5.00, true, 21),
  ('solo_fritada_6',            'Solo fritada ($6)',                               6.00, true, 22),
  ('mixto_fritada_camaron',     'Mixto fritada + camarón',                         6.00, true, 23),
  ('fritada_cuero_reventado',   'Fritada + cuero cocinado + reventado',            6.00, true, 24),
  ('fritada_cuero_corvina',     'Fritada + cuero cocinado + corvina',              6.50, true, 25),
  ('fritada_cuero_camaron',     'Fritada + cuero cocinado + camarón',              7.00, true, 26),
  ('bandera',                   'Bandera: fritada + camarón + corvina',            7.00, true, 27)
on conflict (key) do update set label = excluded.label, price = excluded.price, sort = excluded.sort;

-- Los demás platos (vegetariano, cuero cocinado/reventado) solo cambian de lugar en la lista
update chocho_menu set sort = 1 where key = 'vegetariano';
update chocho_menu set sort = 2 where key = 'cuero_cocinado';
update chocho_menu set sort = 3 where key = 'cuero_reventado';
