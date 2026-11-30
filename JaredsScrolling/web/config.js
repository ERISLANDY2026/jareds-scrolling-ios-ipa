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
 * sesión del propio usuario. (El consentimiento OAuth quedó PUBLICADO
 * «In production» el 2026-11-29: cualquiera con Gmail puede entrar,
 * sin lista de prueba; ver CONFIG-GOOGLE.md.)
 */
window.JS_CONFIG = {
  GOOGLE_CLIENT_ID: "782123277941-b2vi3gh4bbc28cgh0inh51ghk64mp484.apps.googleusercontent.com",
  NETWORK_ROOT_FOLDER_ID: "11pz1R3I-AMVYgzBDkAltktEgpa6BrmXE",
  GOOGLE_PROJECT_ID: "jareds-scrolling",
  GOOGLE_PROJECT_NUMBER: "782123277941",
  /* Scopes que pide el inicio de sesión (los mismos que usa la
   * carcasa nativa al construir la URL de autorización). */
  GOOGLE_SCOPES: ["openid", "email", "profile", "https://www.googleapis.com/auth/drive.file", "https://www.googleapis.com/auth/drive.readonly"],
  /* Esquema de URL iOS para el retorno de Google Sign-In.
   * DERIVADO (client ID invertido, el esquema estándar de Google);
   * la consola no lo mostró al crear el cliente — verificar en el
   * primer inicio de sesión real en el iPhone. */
  GOOGLE_IOS_URL_SCHEME_DERIVED: "com.googleusercontent.apps.782123277941-b2vi3gh4bbc28cgh0inh51ghk64mp484",
  /* Portero (v0.3): aplicación web de Apps Script que corre con la
   * cuenta del admin y es la vía de registro de los miembros nuevos.
   * La carpeta raíz es del admin y NO está compartida, y el scope
   * drive.file no deja ver ni escribir carpetas ajenas: con su propio
   * token, un miembro nuevo no puede escribir directory/members.json
   * (fallo real confirmado el 2026-11-29; ver INFORME-ESQUELETO.md
   * §v0.3). El portero verifica el token de quien llama y escribe en
   * el Drive del admin con su autoridad.
   * GATEKEEPER_URL va vacío a propósito: la URL del portero solo
   * existe tras desplegarlo (paso del dueño, gatekeeper/
   * INSTRUCCIONES-DESPLIEGUE.md) y la app la resuelve desde
   * GATEKEEPER_CONFIG_URL — un JSON público en GitHub Pages — y la
   * cachea 6 horas. Así la URL se activa SIN una nueva versión de la
   * app. Sin URL resuelta, el adaptador usa la vía directa de Drive
   * (que sirve al dueño de la carpeta). */
  GATEKEEPER_URL: "",
  GATEKEEPER_CONFIG_URL: "https://erislandy2026.github.io/jareds-scrolling-ios-ipa/gatekeeper.json",
  /* Tiempo real (v0.5): la configuración del proyecto Firebase se
   * resuelve en tiempo de ejecución desde FIREBASE_CONFIG_URL — un
   * JSON público en GitHub Pages (docs/firebase.json), cacheado 6 h,
   * mismo patrón que el portero — así se activa SIN nueva versión.
   * FIREBASE_CONFIG es el respaldo empaquetado (null = ninguno). La
   * apiKey de una app web de Firebase es un identificador público del
   * cliente: la seguridad la ponen las reglas de Firestore. */
  FIREBASE_CONFIG: null,
  FIREBASE_CONFIG_URL: "https://erislandy2026.github.io/jareds-scrolling-ios-ipa/firebase.json",
  /* Llamadas (v0.6): la dirección del servidor de LiveKit Cloud y
   * su API key (identificador público del proyecto; el SECRETO vive
   * solo en las Script Properties del portero, que acuña los
   * tokens) se resuelven en tiempo de ejecución desde
   * LIVEKIT_CONFIG_URL — JSON público en GitHub Pages
   * (docs/livekit.json), cacheado 6 h, mismo patrón. */
  LIVEKIT_CONFIG: null,
  LIVEKIT_CONFIG_URL: "https://erislandy2026.github.io/jareds-scrolling-ios-ipa/livekit.json",
  ADMIN_EMAIL: "jacoberis@gmail.com",
  NETWORK_NAME: "Jared's Scrolling"
};
