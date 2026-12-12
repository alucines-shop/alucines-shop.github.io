// El sitio real nunca usa el proyecto de pruebas. Correr: node pruebas/config.test.mjs
import assert from 'node:assert/strict';
const casos = {
  'localhost': 'alucines-pruebas',
  '127.0.0.1': 'alucines-pruebas',
  'alucines-shop.github.io': 'alucines-shop',
  'localhost.evil.com': 'alucines-shop',
  'milocalhost': 'alucines-shop',
  '': 'alucines-shop',
};
let i = 0;
for (const [hostname, proyecto] of Object.entries(casos)) {
  globalThis.location = { hostname };
  const { firebaseConfig } = await import(`../js/config.js?caso=${i++}`);
  assert.equal(firebaseConfig.projectId, proyecto, hostname);
}
console.log('config: bien');
