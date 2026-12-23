@AGENTS.md

# Pedidos (cevichao-app) — contexto del proyecto

App web en español para un equipo. Antes era solo "Cevichao" (pedir ceviche cada día); ahora se llama **Pedidos** y tiene dos módulos
que se eligen en `/inicio` después de loguearse:

1. **🐟 Cevichao** — pedir el ceviche del día, tabla pública con filtros, historial y cobros.
2. **🎂 Cumpleaños** — reemplaza un Excel ("Pedidos Cumpleaños"): cada persona pone qué pide y cuánto cuesta; el cumpleañero no paga y su
   pedido se reparte entre los demás; se marca quién pagó; se exporta a Excel.

Stack: Next.js 16.3 (App Router, Turbopack), React 19, Tailwind 4, Supabase (auth + Postgres), `exceljs`. TypeScript.
Todo el texto de la interfaz está en español (Ecuador). Los comandos de verificación son `npx tsc --noEmit` y `npx eslint <ruta>`.

## Next 16 (ojo, lo dice AGENTS.md)
- `middleware.ts` ahora es **`src/proxy.ts`** (función `proxy`). Redirige a `/login` sin sesión y a `/inicio` si ya hay sesión en `/login`.
- Antes de usar APIs de Next, leer `node_modules/next/dist/docs/`.

## Mapa de rutas
| Ruta | Qué es |
|---|---|
| `/login` | Login/registro (logo `AppLogo`, SVG propio: tazón de ceviche con velita) |
| `/inicio` | Elegir módulo (grupo `(hub)`) |
| `/dashboard` | **Menú** de Cevichao (página principal del módulo) |
| `/pedir`, `/mi-pedido`, `/tabla`, `/historial` | Cevichao: pedir, ver mi pedido (+ cómo pagar), tabla del día, historial |
| `/pagos?tab=` | Cobros de Cevichao (pestañas: cobros, pagador, cierre, datos). Solo `canCollect` |
| `/admin?tab=` | Solo admins: pestañas pedidos, proteínas, bases, extras, bebidas (editar menú y precios, editar/borrar pedidos) |
| `/admin/editar/[orderId]` | Editar un pedido ajeno (mismo `OrderForm` con `adminEdit`) |
| `/cumple`, `/cumple/[id]?tab=` | Eventos de cumpleaños. Pestañas: pedido, resumen; organizador: pagos, cuenta, organizar |
| `/api/orders/save`, `/api/orders/cancel` | Guardar/cancelar mi pedido (valida y recalcula el total en el servidor) |
| `/api/admin/{menu,update-order,delete-order,mark-paid,lock}` | Acciones de admin / cobrador |
| `/api/pagos/{mark-all,payer,payment-info}` | Cobros de Cevichao |
| `/api/cumple/{me,manage,export}` | Cumpleaños: acciones del participante, del organizador y exportar `.xlsx` |

Grupos de layout: `(app)` = Cevichao con su navbar, `(hub)` = `/inicio`, `cumple/` = layout propio. El `Navbar` (`src/components/Navbar.tsx`)
es genérico (props `items`, `brand`) y tiene el botón **⇄ Módulos**.

### Módulo 🥣 Cevichocho (3.er módulo, `/cevichocho/*`)
Como Cevichao pero el menú es una lista de platos con un precio y se pide **plato + cantidad + comentario**. Todo propio e independiente:
`chocho_menu` (editable por admins en Pagos → Menú) y `chocho_orders` (`items` jsonb `{clave: cantidad}`, `total` calculado en el servidor, `paid`),
migración `migrations/2026-11-15-cevichocho.sql` (la 5.ª; se corre a mano). Cierre, pagador (`YYYY-MM-DD|userId`), cuenta y QR viven en `settings`
con claves `chocho_*` (ver `CHOCHO_KEYS` en `src/lib/chocho.ts`). Sin políticas de escritura: todo se escribe con service role desde
`/api/chocho/order` (cada persona) y `/api/chocho/admin` (cobradores; `saveItem`/`addItem` solo admins). Páginas: menú, pedir, mi-pedido, tabla, pagos
(pestañas cobros/pagador/cierre/datos/menú). Sin historial por ahora. Precios del menú sembrados a partir de una foto del cartel: revisar.

### Módulo 💸 Morosos (4.º módulo, `/morosos`)
Junta lo que falta por pagar de los tres módulos (`loadDebts` en `src/lib/debts.ts`, sin migración). Todos ven «Lo que yo debo» agrupado por a quién
pagar (con su cuenta guardada, `acct:<userId>`) y «Quién debe» (por persona; tu fila lleva «tú»); el enlace «Cobrar →» a la pantalla del día solo sale a cobradores/organizadores/admins.
«A quién se le paga»: Cumpleaños = `payer_order_id`; Cevichao/Cevichocho = `settings` `payer_day:<fecha>` / `chocho_payer_day:<fecha>` (se escribe al elegir pagador;
**días anteriores a este cambio no tienen registro**, salen «No se sabe a quién pagar»). `/pagos` y `/cevichocho/pagos` aceptan `?fecha=YYYY-MM-DD` (`DayPicker`,
`pickDate` en `src/lib/date.ts`) para cobrar y borrar (🗑, `/api/admin/delete-order` ahora admite cobradores) pedidos de días anteriores.
**«Ya pagué»** (`ClaimButton`, `/api/pagos/claim`): la persona avisa que pagó (transferencia = foto del comprobante reducida a ~100 KB en el navegador; efectivo = solo el aviso).
Se guarda en `payment_claims` (migración `2026-12-16-comprobantes.sql`, se corre a mano; crea también el bucket privado `comprobantes`) con `debt_id` = `Debt.id`
(`c:`/`h:`/`e:` + id del pedido). Solo **admins** revisan (`ReviewControls`, `/api/pagos/review`, con modal de «se borrará el comprobante»); aprobar o rechazar **borra la foto**.
Cualquier otra ruta que marque pagado o borre un pedido llama `deleteClaims` (`src/lib/claims.ts`), así no quedan fotos huérfanas.

### 🔍 Auditoría (`/auditoria`, migración `2026-12-17-auditoria.sql`)
Registro solo-agregar (`audit_log`, con trigger que impide editar/borrar) de quién marcó/quitó pagado, marcó todos, aprobó/rechazó comprobantes, avisó/canceló un pago,
borró pedidos o cambió el pagador, en los 3 módulos. Se escribe con `logAudit`/`logDebtAudit` (`src/lib/audit.ts`, nunca rompe la acción original). La pantalla la ve
**solo** quien tiene `profiles.can_audit` (`staff.canAudit`; los admins NO entran sin él). La migración se lo da a «Jean Admin» y «Jeremy Muñoz».
Pendiente/no registrado: editar pedidos ajenos (`/api/admin/update-order`) y cambios de menú.

## Roles y permisos (`src/lib/auth.ts`)
`getStaff()` devuelve `{ isAdmin, canCollect, canOrganize }`. Los admins son superset.
- `profiles.is_admin` — administra menú/precios y pedidos.
- `profiles.can_collect` — entra a **Pagos** de Cevichao (marcar pagados, cerrar pedidos, datos de cobro).
- `profiles.can_organize` — crea y maneja **eventos de cumpleaños**.
- **Admin añade pedidos ajenos** (`/admin` → Pedidos → «Añadir el pedido de alguien», `/admin/nuevo`, `/api/admin/create-order`): a una cuenta que aún no pidió hoy, o a un **invitado sin cuenta** (`orders.user_id` null + `orders.guest_name`, migración `2026-12-23-invitados-cevichao.sql`, se corre a mano). Mostrar siempre el nombre con `orderName(o)` (`src/lib/orders.ts`) y no comparar `user_id === pagador` sin comprobar que no sea null. Los invitados no salen en Rewind ni pueden usar «Ya pagué» (no tienen cuenta); en Morosos salen por nombre.
- Las rutas API usan `requireCollector()` / `requireOrganizer()` / `getStaff()`. Las escrituras sensibles usan `createAdminClient()` (service role) **después** de validar permisos.

## Base de datos (Supabase) — migraciones en `migrations/`
El esquema inicial está en `schema.sql` / `reset-and-setup.sql` (desactualizados: no incluyen `settings`). Las migraciones se **ejecutan a mano en Supabase → SQL Editor** (el agente no puede). En orden:
1. `2026-11-12-bebidas-multiples.sql` — columnas `orders.bebidas` y `orders.extras` (jsonb con cantidades). Se mantienen las columnas antiguas (`bebida`, `extra_*` booleanos) y la app las sigue llenando.
2. `2026-11-12-pagos.sql` — `profiles.can_collect` + cierra un hueco: la política `update_own_profile` dejaba a cualquiera editar su `is_admin`; ahora solo puede cambiar `display_name`.
3. `2026-11-13-menu-editable.sql` — tabla `menu_items` (kind: protein/base/extra/bebida; key estable, label, price, active, sort) + siembra + quita los `check` fijos de `orders.protein/base/bebida`.
4. `2026-11-14-cumpleanos.sql` — `profiles.can_organize`, tablas `events` y `event_orders`.

Tabla `settings` (key/value) guarda: `orders_locked`, `payer` (`YYYY-MM-DD|userId`), `payment_info` (JSON de la cuenta), `payment_qr` (data URL).
**Si un SQL no se corrió, la app no se cae**: `loadMenu()` cae al menú por defecto y las pantallas muestran un aviso pidiendo ejecutar el archivo, pero **guardar pedidos falla** sin las columnas de la migración 1.

## Cevichao: cómo funciona
- **El menú vive en la base de datos** (`menu_items`), no en el código. `src/lib/menu.ts` (tipos y funciones puras: `itemsOf`, `labelOf`, `priceOf`, `slugify`, `defaultMenu`) y `src/lib/menu-server.ts` (`loadMenu()`).
- `src/lib/pricing.ts`: salsas (fijas), límites, `calculateTotal(menu, order)`, `extrasOf`, `bebidasOf`. Las claves de proteína/base/extra/bebida son `string` (vienen del menú).
- **Maní y guacamole** (gratis, los pone la señora) y las **salsas** (tomate, limón, mostaza, ají: no/poco/medio/mucho) son fijos, no editables.
- Extras y bebidas se piden **por cantidad** (componente `QtyRow` en `OrderForm`, botones de 44 px para celular, máx. 10).
- Patacones cuesta +$1.00 (precio de la base, editable). Se quitaron "No por hoy" y "No gracias" del formulario (los datos viejos con esos valores siguen mostrándose).
- Los pedidos guardan su `total` al momento: cambiar precios **no** cambia pedidos ya hechos (por eso "Mi pedido" ya no muestra precio por ítem).
- Seguridad: `sanitizeOrder(raw, menu, {allowInactive})` en `src/lib/orders.ts` valida contra el menú y **recalcula el total en el servidor**; el cliente nunca decide `user_id`, fecha ni total.
- Fecha de hoy: `todayDate()` en `src/lib/date.ts` (zona `America/Guayaquil`).
- Tabla pública `/tabla`: resumen del día (para saber cuánto pedir en el local), filtros (`FilterBar`, solo opciones que existen), cuadro grande "N + qué se cuenta + total".
- Pagos: quien "pagó en el local" queda con su pedido pagado; "Datos de cobro" = formulario por campos (bancos de Ecuador en `src/lib/payment.ts`) + QR (se reduce a 480 px en el navegador y se guarda como data URL). Se ve en "Mi pedido" mientras no se haya pagado.

## Cumpleaños: reglas de negocio (salen del Excel original)
Lógica en `src/lib/cumple.ts` (`computeSummary`). Verificada contra la hoja "Cumple Andy" (8 de 9 totales coinciden; el 9.º difiere porque en el Excel el pedido del cumpleañero estaba tecleado como subtotal).
- `IVA = (Valor + Bebidas y extras) × iva_rate` (15 % por defecto, editable por evento).
- **Cumpleañero(s)**: no pagan; su subtotal se divide entre todos los demás participantes ("Invitado" en el Excel). Quien dice **"Esta vez no"** paga solo esa parte.
- **No se redondea en el medio** (igual que el Excel): solo se redondea el total de cada persona a centavos. Por eso `money()` usa `Math.round(n + EPSILON)`.
- Quien pagó la cuenta cuenta como pagado (`events.payer_order_id`); pagado/no pagado es un booleano (sin pagos parciales).
- Participantes = usuarios que ponen su pedido + invitados sin cuenta (`user_id` null) que agrega el organizador. **Todas las cuentas están siempre en el evento** como «sin pedido» (`attending=false`) y pagan la parte del cumpleañero aunque no pidan: `ensureEveryoneInEvent` (`src/lib/cumple-server.ts`) corre al crear el evento y cada vez que se abre un evento abierto (así quien se registra después entra solo). Las cuentas no se pueden quitar; solo invitados sin cuenta. `linkAccount` une un invitado con su cuenta real. Ya no existe «Quitar mi pedido» para participantes.
- **Gaseosa compartida**: el organizador (pestaña «Gaseosa», `SodaEditor`) crea gaseosas con nombre y precio y marca quiénes la toman (cualquiera que siga en el evento, haya pedido comida o no; «No participo» queda fuera). El precio se reparte en partes iguales entre los marcados y entra como un extra más (`sodaShares` → 4.º parámetro de `computeSummary`, `Line.soda`): lleva IVA, y si el que la toma es el cumpleañero la reparten los demás. Quien no está marcado no paga nada. Se guarda en `settings` (clave `cumple_soda:<eventId>`, `loadSodas`/`saveSodas` en `cumple-server.ts`), sin migración; acciones `saveSoda`/`deleteSoda` en `/api/cumple/manage`. En el Excel va dentro de «Bebidas y extras».
- **Menú de restaurante (Las Palmeras)**: opcional por evento. El organizador lo activa en Organizar → «Menú del restaurante» (`setMenu` en `/api/cumple/manage`; se guarda en `settings` clave `cumple_menu:<eventId>`, `loadEventMenu`/`saveEventMenu`, sin migración). Con él, cada quien elige platos en un **modal** (`MenuPicker`: pestañas por sección, cantidad y **precio editable por plato**, porque la carta puede estar desactualizada; `OrderEditor menu`) en vez de escribir texto y montos; `src/lib/palmeras.ts` trae la carta (precios del PDF «Menú palmeras 05-2026», **ya incluyen IVA**: al activarlo el IVA del evento pasa a 0), `menuOrder` arma descripción/valor/extras («2× Plato a $6.50, 1× Limonada — nota»; el «a $X» solo sale si el precio no es el de la carta) y `parseSelection` la deshace para editar. El servidor valida platos, cantidades y precios (0–999.99) y arma los totales (`orderFromBody`); el precio lo decide quien pide. Porciones y bebidas van en «Bebidas y extras». Los demás eventos siguen con texto libre. Si cambian los precios, se editan en `palmeras.ts`.
- Exportar: `/api/cumple/export` genera `.xlsx` con las columnas Nombre, Pedido, Valor, Bebidas y extras, IVA, Subtotal, Invitado, Total a pagar, Pagado, Saldo, con fórmulas vivas y el cumpleañero en amarillo.

## Convenciones de UI
- **Identidad «puesto de ceviche»** (rediseño del 2026-11-12): arena cálida + verde azulado (`--primary`) + terracota (`--accent`, también para los **montos de dinero**) + `--sun`. Toldo con festón bajo la barra (`.awning`, dentro de `Navbar`), papel punteado de fondo, carta con puntos guía (`.menu-row` + `.leader` + `.menu-price`), tickets con borde discontinuo. Fuentes con `next/font/google` en `layout.tsx`: Bricolage Grotesque (`--font-display`, títulos y la clase `.font-display`) + Figtree (`--font-body`).
- Colores solo con variables CSS de `src/app/globals.css` (tema claro/oscuro con `data-theme`). Texto sobre fondos de color: `--primary-fg|accent-fg|success-fg|danger-fg|sun-fg` (nunca `white`). Chips semánticos: `.chip chip-ok|warn|info|neutral|poco|medio|mucho`.
- **Campos** (`input/select/textarea`): `globals.css` les fuerza fondo `--field` y borde `--field-bd` con `!important` (contraste suficiente) y 16 px en celular (evita el zoom de iPhone). Para salirse: atributo `data-own-style` (lo usa `FilterBar`). Sombra de tarjeta: clase `shadow-card`.
- Pestañas con scroll lateral: clase `.tabs-fade` (degradado que avisa que hay más); `.tabs-fade-sm` solo en celular.
- Ancho de contenido `max-w-5xl` en navbar y layouts; barra inferior móvil de 56 px (`h-14`), solo si hay más de un destino. `OrderForm` lleva una barra fija (total + Atrás/Siguiente) que se apoya sobre esa barra inferior.
- No usar la clase `capitalize` en fechas (en español pone «De»): capitalizar solo la primera letra.
- Pestañas: `TabNav` (en la URL `?tab=`), usado en `/pagos` y `/admin`. (`/pagos` aún tiene su propia copia de ese código.) En `/cumple/[id]` las secciones (`items` que llevan `?tab=`; el activo sale de la URL con `pickActiveHref` en `src/lib/nav.ts`; `NavItem.badge` para avisos) van en un **menú lateral siempre abierto** (`SectionNav`, lo pone `CumpleShell`; en el celular, botón ☰ del `Navbar` con `sideMenu` que abre un cajón). Cada página de cumpleaños se envuelve en `CumpleShell` (el layout solo protege con sesión). Cevichao y Cevichocho siguen con las secciones en la barra superior.
- Quien queda como pagador (Cevichao/Cevichocho: el de hoy; Cumpleaños: `payer_order_id`) y no tiene cuenta puesta ve `PayerAccountModal` con un botón al formulario («Mi pedido» en Cevichao/Cevichocho, pestaña «Mi cuenta» en cumpleaños). El pagador de hoy puede guardar su cuenta aunque no sea cobrador (`/api/pagos/payment-info`, `/api/chocho/admin` `savePayment`). La cuenta se guarda además **por persona** (`settings` clave `acct:<userId>`, `src/lib/saved-account.ts`, compartida entre módulos): al guardarla se copia a quien paga, y al elegir pagador se pone la guardada de esa persona (`nextPayerAccount`: si cambió de persona queda la de la nueva o ninguna; si es la misma o no había, solo se rellena si está vacía). `AccountForm` tiene «Borrar cuenta» (`account: null` en los 4 endpoints de guardado).
- Acciones de servidor desde botones: `ActionButton` (con confirmación en dos pasos opcional).
- Mobile primero: padding 16-24 px, objetivos táctiles ≥ 44 px, pestañas con scroll horizontal.

## Trampas conocidas (importante)
- **PowerShell 5.1 corrompe UTF-8**: `Get-Content -Raw` + `Set-Content` convierte acentos y emojis en `MenÃº`. No reescribir archivos con PowerShell; usar las herramientas Edit/Write. Ya pasó una vez y hubo que repararlo.
- La herramienta **Bash** de este entorno se cuelga (timeouts); usar PowerShell para comandos, sobre todo `git`.
- En PowerShell, los mensajes de commit con comillas rompen el comando: guardar el mensaje en un archivo y usar `git commit -F`.
- El error de hidratación con `bis_skin_checked` en dev **lo causa una extensión del navegador** (Bitdefender), no el código. `<html>` y `<body>` ya tienen `suppressHydrationWarning` por el script del tema.
- Errores de eslint **anteriores a este trabajo** (no tocar sin pedir): `react/no-unescaped-entities` en `historial/page.tsx` y `admin/page.tsx`, y `set-state-in-effect` en `Navbar.tsx`.
- Las claves `sb_secret_…` de Supabase solo van en el header `apikey` (no como `Bearer`). `.env.local` está en `.gitignore`: **nunca** subir claves ni datos bancarios al repo; los datos de cobro se guardan solo en la base de datos.
- Un login con `invalid_credentials` en local suele ser un proyecto de Supabase distinto al de producción; las 3 variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) deben ser del mismo proyecto.

## Estado del trabajo
- Rama de trabajo: `feature/pagos-y-menu` (existe en `origin`; `main` sigue en el estado anterior). **No mezclar a `main` sin haber corrido las 4 migraciones**: producción probablemente se despliega sola desde `main` y el código nuevo escribe columnas que aún no existen.
- Ya está en la rama remota: Pagos, cantidades en bebidas/extras, menú como página principal, validación en servidor. **Sin commit todavía** (último trabajo local): menú editable en BD + `/admin` con pestañas, módulo de Cumpleaños completo, pantalla `/inicio`, `AppLogo`, y el plugin `awesome-claude-skills`.
- **Nada de lo reciente se probó contra la base de datos real** (solo `tsc` y pruebas de la lógica con números del Excel). Pendiente verificar en el navegador: crear evento, agregar personas, marcar cumpleañero, exportar Excel, editar precios del menú.
- Pendientes que el usuario aún debe hacer: correr las migraciones 3 y 4 (y 1 y 2 si no las corrió), dar los permisos con `update profiles set can_collect/can_organize = true where display_name = '…'`, y poner una `SUPABASE_SERVICE_ROLE_KEY` válida (la que pegó antes daba 401).
- Ícono de pestaña: `src/app/icon.svg` (tazón + velita simplificado sobre fondo arena), `icon.png`, `apple-icon.png` y `favicon.ico` salen de ese SVG; si se cambia el diseño hay que regenerarlos. Next los detecta por convención de nombres (el servidor de desarrollo necesita reiniciarse la primera vez).
- Ideas mencionadas pero no hechas: hacer editables maní/guacamole/salsas, pagos parciales en cumpleaños, unificar las pestañas de `/pagos` con `TabNav`, revisar los precios del cartel físico del local (combos con cola, nombres de bases) contra la app.

## Cómo trabajar con el usuario
- Responder en español, claro y corto; explicar qué falta correr o probar. Decir con honestidad lo que **no** se probó.
- Hacer commit/push solo cuando lo pide; si está en `main`, crear rama primero. Terminar los commits con la línea `Co-Authored-By` indicada por el sistema.
- Antes de cambios que afecten datos reales (recalcular totales, borrar, SQL), avisar y esperar confirmación.
