/* Jared's Scrolling — configuración de la red.
 *
 * Conexión REAL con Google: CONFIGURADA por el administrador el
 * 2026-11-29 en su cuenta de Google Cloud (proyecto «Jared's Scrolling»,
 * ver ~/workspace/jareds-scrolling/CONFIG-GOOGLE.md). Con estos dos
 * valores presentes, la app arranca con el GoogleDriveAdapter ACTIVO
 * (ya no entra en modo demostración por defecto).
 *
 * El inicio de sesión lo hace la carcasa nativa (OAuth 2.0 + PKCE vía
 * ASWebAuthenticationSession, v0.2) con el cliente de abajo y los
 * scopes declarados en GOOGLE_SCOPES; los tokens llegan a esta capa
 * por el puente y la sesión persiste entre aperturas.
 *
 * El modo demostración (MockDrive) sigue existiendo para pruebas: se
 * fuerza poniendo window.JS_FORCE_DEMO = true antes de cargar la app
 * (así lo ejerce la suite automática contra el mock).
 *
 * Ninguna credencial secreta va escrita en el código: el token de
 * acceso de Google se obtiene en tiempo de ejecución tras el inicio de
 * sesión del propio usuario. (El consentimiento OAuth sigue en estado
 * «Testing»: ver CONFIG-GOOGLE.md.)
 */
window.JS_CONFIG = {
  GOOGLE_CLIENT_ID: "782123277941-b2vi3gh4bbc28cgh0inh51ghk64mp484.apps.googleusercontent.com",
  NETWORK_ROOT_FOLDER_ID: "11pz1R3I-AMVYgzBDkAltktEgpa6BrmXE",
  GOOGLE_PROJECT_ID: "jareds-scrolling",
  GOOGLE_PROJECT_NUMBER: "782123277941",
  /* Scopes que pide el inicio de sesión (los mismos que usa la
   * carcasa nativa al construir la URL de autorización). */
  GOOGLE_SCOPES: ["openid", "email", "profile", "https://www.googleapis.com/auth/drive.file"],
  /* Esquema de URL iOS para el retorno de Google Sign-In.
   * DERIVADO (client ID invertido, el esquema estándar de Google);
   * la consola no lo mostró al crear el cliente — verificar en el
   * primer inicio de sesión real en el iPhone. */
  GOOGLE_IOS_URL_SCHEME_DERIVED: "com.googleusercontent.apps.782123277941-b2vi3gh4bbc28cgh0inh51ghk64mp484",
  ADMIN_EMAIL: "jacoberis@gmail.com",
  NETWORK_NAME: "Jared's Scrolling"
};
