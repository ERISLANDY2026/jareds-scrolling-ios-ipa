# Jared's Scrolling — iOS (IPA sin firmar)

Red social pequeña para amigos cercanos. Núcleo web (HTML/JS sin frameworks)
dentro de una carcasa WKWebView. Servidor previsto: la cuenta de Google
Drive del administrador (carpeta compartida de la red); en el esqueleto
v0.1 la capa de datos corre contra **MockDrive** (datos de demostración
en el aparato) y el adaptador real de Google Drive queda tras
`web/config.js` (`GOOGLE_CLIENT_ID` + `NETWORK_ROOT_FOLDER_ID`), listo
para activarse sin reescribir la app.

- Bundle id: `com.erislandy.jaredsscrolling`
- Versión: 0.1 (build 1)
- Compilación: GitHub Actions (`macos-latest`), IPA **sin firmar**.
- Especificación completa: `ESPECIFICACION.md` en la carpeta del proyecto.
