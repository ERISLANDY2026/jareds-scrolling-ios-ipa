/* Jared's Scrolling — configuración de la red.
 *
 * Conexión REAL con Google: CONFIGURADA por el administrador el
 * 2026-11-29 en su cuenta de Google Cloud (proyecto «Jared's Scrolling»,
 * ver ~/workspace/jareds-scrolling/CONFIG-GOOGLE.md). Con estos dos
 * valores presentes, la app arranca con el GoogleDriveAdapter ACTIVO
 * (ya no entra en modo demostración por defecto).
 *
 * El modo demostración (MockDrive) sigue existiendo para pruebas: se
 * fuerza poniendo window.JS_FORCE_DEMO = true antes de cargar la app
 * (así lo ejerce la suite automática contra el mock).
 *
 * Ninguna credencial secreta va escrita en el código: el token de
 * acceso de Google se obtiene en tiempo de ejecución tras el inicio de
 * sesión del propio usuario.
 *
 * NOTA (consentimiento OAuth en estado TESTING): mientras la pantalla
 * de consentimiento siga en «Testing», solo los correos añadidos como
 * usuarios de prueba en la consola (máx. 100) pueden entrar; cada amigo
 * nuevo hay que añadirlo hasta que la app se publique/verifique.
 */
window.JS_CONFIG = {
  GOOGLE_CLIENT_ID: "782123277941-b2vi3gh4bbc28cgh0inh51ghk64mp484.apps.googleusercontent.com",
  NETWORK_ROOT_FOLDER_ID: "11pz1R3I-AMVYgzBDkAltktEgpa6BrmXE",
  GOOGLE_PROJECT_ID: "jareds-scrolling",
  GOOGLE_PROJECT_NUMBER: "782123277941",
  /* Esquema de URL iOS para el retorno de Google Sign-In.
   * DERIVADO (client ID invertido, el esquema estándar de Google);
   * la consola no lo mostró al crear el cliente — verificar en el
   * primer inicio de sesión real en el iPhone. */
  GOOGLE_IOS_URL_SCHEME_DERIVED: "com.googleusercontent.apps.782123277941-b2vi3gh4bbc28cgh0inh51ghk64mp484",
  ADMIN_EMAIL: "jacoberis@gmail.com",
  NETWORK_NAME: "Jared's Scrolling"
};
