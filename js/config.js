// Datos de conexión con Firebase (no son secretos: lo que protege los datos
// son las contraseñas y las reglas de seguridad de Firestore).
const tienda = {
  apiKey: "AIzaSyBn6Tu5wJUDJBd49H2e4p6J2c0vzNlIThw",
  authDomain: "alucines-shop.firebaseapp.com",
  projectId: "alucines-shop",
  storageBucket: "alucines-shop.firebasestorage.app",
  messagingSenderId: "438256915264",
  appId: "1:438256915264:web:5fb117943cf0f7ac6f60a5"
};
// Proyecto de pruebas (T3): solo datos de prueba, nunca datos reales.
const pruebas = {
  apiKey: "AIzaSyCprhdyEsqUWUuvb4mx0NJitfqsU9ojcHU",
  authDomain: "alucines-pruebas.firebaseapp.com",
  projectId: "alucines-pruebas",
  storageBucket: "alucines-pruebas.firebasestorage.app",
  messagingSenderId: "378111745162",
  appId: "1:378111745162:web:de11580a18bd0d99702173"
};
// Nombre EXACTO del equipo: en la computadora local se usa pruebas; en cualquier otro sitio, la tienda.
export const firebaseConfig = ['localhost', '127.0.0.1'].includes(location.hostname) ? pruebas : tienda;
