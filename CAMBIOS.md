# Cambios de la app Alucines

## 0.11.2 (2026-12-18)
- Se dice "socios" en toda la app.
- Agregar / Editar socio con **color**: su círculo va relleno de ese color y las fichas de sus prendas también (reglas: campo opcional `tono` 0–5).
- "Sin asignar" → "Pasar a <socio>": todas las prendas sin dueño pasan a ese socio de una vez (las apartadas o publicadas no se mueven).
- Estrellas y muñeco se mueven siempre, también en computadoras con "reducir movimiento" (el muñeco a media velocidad).

## 0.11.1 (2026-12-18)
- Inventario abre con un mosaico por socia (con su color y cuántas piezas tiene) y "Todo el inventario"; al tocar uno se ve su stock, con "Volver a las socias".
- "Sin asignar" en Socias y ganancias explica qué es y cómo repartir esas prendas; botón "Agregar socia" arriba cuando todavía no hay socias.

Cada publicación sube `VERSION` en `js/version.js` (el `CACHE` de `sw.js` sale de ahí) y lleva su etiqueta `git tag v<versión>`.

## 0.11.0 — 2026-12-17 (4 socias: cada prenda tiene su dueña)
- Socias sin cuenta (decisión de la dueña): lista de nombres que solo un admin agrega o renombra (`socias/{id}`: nombre, activa, uid en null).
- Cada producto y cada pieza llevan su socia (`socia` + `sociaNombre`). La de la pieza no cambia; solo un admin la traspasa (no vendida ni apartada) y queda en la bitácora. Lo de antes queda "Sin asignar" hasta que un admin la elige.
- La venta es una sola; cada línea copia la socia de su pieza. Al cobrar: "Se acreditó a cada socia", una línea por persona. El ticket no lleva nombres.
- Más → Socias y ganancias: un mosaico por socia (abre su perfil: ganancia, vendido, en tienda, lo que vendió, "Ver su inventario") y uno con el total y la comparativa.
- Inicio: "Ganancias generales" para todos. Inventario: filtro y chip por socia. Avatares con tono por lugar en la lista y sin colores de estado.
- (2026-12-18, pedido de la dueña) Cada socia tiene su color: el recuadro de datos de sus mosaicos va de ese color (6 pasteles con texto oscuro).
- Barra de abajo: Inicio · Inventario · Vender · Caja · Ventas · Más (Clientas pasa a Más). Ventas: "Vendido hoy" y un mosaico por socia; al tocarlo, sus ventas de hoy y las recientes ("0 ventas hoy" si no hay). "Todas las ventas" abre la lista de folios.
- (2026-12-18, pedido de la dueña) El muñeco de la marca flota en el fondo de todas las pantallas, girando y cambiando de rumbo al azar (`js/flotante.js`, `img/muneco-flotante.webp` sin fondo, 15 KB). Quieto si el celular pide reducir movimiento; se pausa si la app no se ve.
- Reglas: colección `socias`; `socia` obligatoria y activa al dar de alta productos y piezas; inmutable salvo admin. Sin rol "socia".

## 0.10.0 — 2026-12-16 (lector de códigos de barras)
- Se usan los códigos de barras de fábrica de las prendas (UPC/EAN) con el lector USB de la laptop o con la cámara (Android con el lector del navegador; iPhone con `js/vendor/barcode-detector-3.2.6`, que se baja la primera vez que se usa).
- Inventario → Escanear código: si el código ya existe suma 1 pieza (con confirmación o "No preguntar en esta sesión"); si es nuevo abre el producto con el código puesto, o se agrega a uno que ya existe. Un código = una talla. Avisa si el código ya está en otro producto.
- Vender: el buscador recibe el lector ("Escanea o busca") y el foco vuelve solo; si el código está en varios productos se elige.
- Contar inventario: cada escaneo cuenta una pieza más de ese código, con tarjeta del último y botón − para corregir.
- Se quitaron las etiquetas QR propias (etiquetas.js, qr.js y jsQR). Las piezas viejas conservan su código AL-.
- CSP: `'wasm-unsafe-eval'` en script-src (solo para el lector de iPhone).

## 0.9.0 — 2026-12-13 (clientas, etiquetas con QR y ticket)
- Clientas: Te deben / Al corriente, ficha con su saldo, historial, abonos y mensaje por WhatsApp. Un solo saldo por persona: si abona de más queda a favor y se usa en su siguiente compra a cuenta. Al dar de alta, el admin puede anotar lo que ya debía.
- Cobrar: elegir o agregar a la clienta, dejar todo o una parte a cuenta, y dejar el cambio a su favor. Al cancelar la venta su cuenta queda como antes.
- Admin: cancelar un abono mal capturado (con motivo) y borrar los datos de una clienta en ceros.
- Etiquetas de 50×30 mm con logo, marca, modelo, talla, precio y QR; en hoja carta o etiquetadora. Más → Etiquetas o desde cada producto.
- Escanear al vender (cámara o lector USB) y Más → Contar inventario.
- Ticket por WhatsApp, como imagen o impreso, al cobrar y desde la lista de ventas.
- Reglas: el saldo de una clienta solo cambia junto con su venta o su abono y por la cantidad exacta; cada pago lleva su abono obligatorio.

## 0.8.0 — 2026-12-11 (T8a ventas)
- Vender: buscar, elegir talla, descuento en pesos o porcentaje, efectivo (con cambio), transferencia, tarjeta o pago dividido. Funciona sin internet.
- Cada venta lleva folio de su caja (A-1, A-2…), saca las piezas del inventario y suma el efectivo a la caja.
- Más → Ventas: las del mes con su detalle. Admin: cancelar con motivo (regresa las piezas y registra la devolución). Para vender o cancelar la caja debe estar abierta.
- Si el servidor no acepta una venta hecha sin internet: aviso rojo con "Cobrar otra vez" o "Anular folio" (admin); las demás ventas sí suben y los folios saltados se ven en Ventas.
- Inicio: vendido hoy y ganancia del mes. El corte separa efectivo, tarjeta y transferencia.

## 0.7.0 — 2026-12-11 (T7 caja)
- Más → Caja: cada celular es una caja con su letra; abrir con fondo, entradas y salidas de efectivo con motivo, y corte con lo contado.
- El corte necesita internet y ya no se puede cambiar; abrir caja y registrar entradas o salidas funciona sin internet.
- Admin: asignar la caja a un celular y pasarla a otro (queda en la bitácora).
- Reglas: un turno abierto por caja, efectivo solo en turnos abiertos y corte que cuadra con su diferencia.

## 0.6.2 — 2026-12-11 (T3 proyecto de pruebas)
- En la computadora local la app usa el Firebase `alucines-pruebas`; el sitio publicado sigue usando solo `alucines-shop`.

## 0.6.1 — 2026-12-11
- Reglas: productos con su propia regla (campos, textos cortos, foto JPEG ≤70 000, papelera solo admin); piezas con estados válidos y dañada/perdida solo admin; movimientos con fecha del servidor y cantidad acotada.
- Tallas con cualquier nombre sin romper la pantalla; precio y costo con tope de $999,999.99; fotos de más de 15 MB se rechazan.
- Un paquete de más de 400 cambios se rechaza completo (nunca queda a medias).
- Aviso de privacidad: fotos de productos y su copia en el celular.

## 0.6.0 — 2026-12-11 (T4 inventario)
- Inventario en mosaicos: disponibles / agotados, buscador, filtros por tipo y tallas de colores.
- Agregar producto con foto (se achica en el celular) y piezas por talla; funciona sin internet. Editar y agregar más piezas.
- Admin: costo y ganancia por pieza, quitar una pieza (con internet y motivo), papelera con Deshacer y Recuperar.
- Cada pieza que entra o sale deja su movimiento (kardex). Inicio cuenta las existencias.

## 0.5.1 — 2026-12-11
- Si a una cuenta le quitan el acceso y dejó algo sin subir, la pantalla de espera lo muestra y deja salir avisando que se pierde.
- Aviso de privacidad: registro de errores y copia en el celular.
- Reglas: `errores` con fecha del servidor y tamaños en todos sus campos.

## 0.5.0 — 2026-12-11
- Sin internet la app no se congela: lo guardado queda en una lista propia (`js/pendientes.js`) hasta que el servidor lo confirma.
- Aviso arriba: "Sin conexión · N pendientes" (ámbar) o "Conflicto" (rojo) → pantalla "Sin subir".
- Salir queda bloqueado mientras haya algo sin subir (solo un administrador puede forzarlo).
- Al abrir con internet se revisa lo que quedó pendiente de la vez anterior.
- `store.js` v2: listas con filtros, `merge`, ids automáticos, `transaccion()`, `getServidor()`.
- Registro de errores sin datos personales (`js/errores.js` → `errores/`, solo admin lo lee).
- Aprobar o quitar cuentas avisa si no hay internet en vez de quedarse esperando.

## 0.4.0 — 2026-12-11
- Dinero en centavos (`js/dinero.js`: `aCent`, `pesos`, `usdAMxn`, `repartir`) y día de México (`js/fechas.js`). Prueba: `node pruebas/dinero.test.mjs`.
- Versión visible al pie de Más y de la pantalla de entrada; el `CACHE` del modo sin internet usa esta versión.
- Entrar y Crear cuenta: cada error sale debajo de su campo, en rojo.
- Reglas de Firestore T0 (folios sin huecos, piezas, abonos, caja, bitácora).

## Antes
- v4 (2026-12-11): diseño nuevo (tema Alucines, iconos Lucide, fuentes propias).
- 2026-12-09: primera publicación (entrar, crear cuenta, aprobar cuentas).
