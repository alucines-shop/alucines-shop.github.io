# Alucines Shop — app de control

App privada de Alucines Shop (inventario por talla, compras en EE. UU., ventas, abonos, Mercado Libre y Amazon).
HTML + CSS + JavaScript sin compilar, Firebase (Auth + Firestore, proyecto `alucines-shop`), publicada en GitHub Pages.

- Datos del negocio en `tiendas/alucines/...`; solo entran cuentas aprobadas (`firestore.rules`).
- Modo prueba: solo en localhost con `?demo=1` (`&como=pendiente` o `&como=sinverificar` para ver esas pantallas).
- En cada publicación sube `VERSION` en `js/version.js` (el `CACHE` de `sw.js` sale de ahí), anótala en `CAMBIOS.md` y pon `git tag v<versión>`.
