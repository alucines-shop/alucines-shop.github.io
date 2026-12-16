# Lector de códigos de barras para la cámara (iPhone)

- `ponyfill.js`: `barcode-detector` 3.2.6 (npm, licencia MIT, `dist/iife/ponyfill.js`). Deja `self.BarcodeDetectionAPI`.
- `zxing_reader.wasm`: `zxing-wasm` 3.1.9 (npm, licencia MIT, `dist/reader/zxing_reader.wasm`),
  SHA-256 `98354cd653ca45dd875673c34ab4b0e995672f3eda758d6ab79a1ed8b77811f1` (el mismo que trae ponyfill.js).
- Bajados de registry.npmjs.org el 2026-12-16 con el permiso de la dueña; integridad sha512 del paquete comprobada.
- Solo lo carga `js/escaner.js` cuando el navegador no trae su propio `BarcodeDetector` (iPhone). El .wasm se pide
  a la app (`setZXingModuleOverrides({ locateFile })`), nunca al CDN que trae por defecto.
- Peso: 50 KB + 959 KB. No va en el precache de `sw.js`: se guarda la primera vez que se usa.
