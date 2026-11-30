# Parche v6 del portero — modelo de datos v0.8: cada miembro guarda lo suyo en SU Drive

Este documento sirve para aplicar A MANO, tecleando, el mismo cambio que ya
está aplicado en `gatekeeper/Code.gs`, dentro del editor web de Apps Script
(donde no se puede pegar). El portero pasa de la **versión 5 a la versión 6**.

Qué hace la v6 (spec: `REQUISITOS-V0.8-DATOS.md`): cada miembro guarda su
contenido en SU PROPIO Google Drive. El portero aprende el ID de la carpeta
publicada de cada miembro (`pubFolderId`, fijado en el registro o con la
acción nueva `setPubFolder`), gana dos acciones de migración
(`migrationExport` y `migrationFile`) para copiar lo legado de cada miembro
desde la raíz del admin a su carpeta propia, y DEJA de guardar archivos
nuevos: las acciones de subida/servido de originales responden
`USE_OWN_DRIVE`. No se toca nada de la v5 (contraseñas, rescate, LiveKit).

- La **URL del despliegue NO cambia**.
- Al terminar de teclear los 13 pasos, hay que **redesplegar como «Nueva
  versión»**: Implementar → Gestionar implementaciones → Editar → Versión:
  Nueva versión → Implementar.
- En cada paso: pulsa **Ctrl+F**, busca el ancla (texto literal y único del
  Code.gs v5, tal como está escrito aquí), y haz exactamente el cambio que se
  indica: reemplazar la línea o insertar líneas DESPUÉS de la indicada.
- El código de los bloques se teclea tal cual, respetando espacios al inicio
  de cada línea.

---

## Paso 1 — Subir la versión a 6

**Ancla (Ctrl+F):**

```
var GATEKEEPER_VERSION = 5;
```

**Cambio:** reemplaza esa línea por:

```
var GATEKEEPER_VERSION = 6;
```

---

## Paso 2 — La acción setPubFolder en la tabla ACTIONS

**Ancla (Ctrl+F):**

```
      /* v0.7: contraseña de la red */
      setPassword: actionSetPassword_
    };
```

**Cambio:** reemplaza esas tres líneas por estas cinco (ojo: la línea de
`setPassword` gana una coma al final):

```
      /* v0.7: contraseña de la red */
      setPassword: actionSetPassword_,
      /* v0.8: carpeta publicada propia */
      setPubFolder: actionSetPubFolder_
    };
```

Nota: `setPubFolder` es una acción mutante; NO hay que añadirla a ninguna
lista de acciones no mutantes.

---

## Paso 3 — Las acciones de migración en la tabla ACTIONS

**Ancla (Ctrl+F):** (es la línea que acabas de teclear en el paso 2)

```
      setPubFolder: actionSetPubFolder_
```

**Cambio:** deja esa línea como está e inserta DESPUÉS de ella estas dos
líneas (antes de la línea `    };` que cierra la tabla):

```
      /* v0.8: migración al Drive propio */
      migrationExport: actionMigrationExport_, migrationFile: actionMigrationFile_
```

Nota: ojo, al insertarlas la línea de `setPubFolder` necesita una coma al
final; el resultado de los pasos 2 y 3 juntos debe quedar así:

```
      /* v0.7: contraseña de la red */
      setPassword: actionSetPassword_,
      /* v0.8: carpeta publicada propia */
      setPubFolder: actionSetPubFolder_,
      /* v0.8: migración al Drive propio */
      migrationExport: actionMigrationExport_, migrationFile: actionMigrationFile_
    };
```

`migrationExport` y `migrationFile` también son acciones con sesión de la
tabla; no hay que añadirlas a ninguna lista de acciones no mutantes.

---

## Paso 4 — actionRegister_ acepta la carpeta publicada (md.pubFolderId)

**Ancla (Ctrl+F):**

```
    if (password) {
      record.pwSalt = salt_();
      record.pwHash = pwHash_(record.pwSalt, password);
    }
```

**Cambio:** deja esas cuatro líneas como están e inserta DESPUÉS de ellas:

```
    /* v0.8: carpeta publicada propia (opcional al registrarse): la
     * app crea la carpeta en el Drive DEL MIEMBRO y deja aquí solo
     * su ID, para que el directorio la localice. */
    if (typeof md.pubFolderId === 'string' && md.pubFolderId) {
      record.pubFolderId = md.pubFolderId.slice(0, 128);
    }
```

---

## Paso 5 — publicMember_ expone pubFolderId

**Ancla (Ctrl+F):**

```
    hasPassword: !!rec.pwHash,
    isAdmin: rec.email === ADMIN_EMAIL,
```

**Cambio:** reemplaza esas dos líneas por estas tres (se inserta la línea de
`pubFolderId` en medio; es un ID de carpeta, no un secreto: el directorio lo
necesita para localizar la carpeta publicada de cada miembro):

```
    hasPassword: !!rec.pwHash,
    pubFolderId: rec.pubFolderId || '',
    isAdmin: rec.email === ADMIN_EMAIL,
```

---

## Paso 6 — Guarda USE_OWN_DRIVE en createPost (solo si trae fotos)

**Ancla (Ctrl+F):**

```
  var photos = (data.photos || []).filter(Boolean);
```

**Cambio:** deja esa línea como está e inserta DESPUÉS de ella:

```
  /* v0.8: el contenido vive en el Drive del miembro — un post con
   * fotos ya no se archiva aquí (el de solo texto sigue). */
  if (photos.length) return { ok: false, error: 'USE_OWN_DRIVE' };
```

El post de solo texto NO se toca: sigue archivándose como metadatos, igual
que en la v5.

---

## Paso 7 — Guarda USE_OWN_DRIVE en addComment (solo si trae foto)

**Ancla (Ctrl+F):**

```
  if (!text && !payload.photo) return { ok: false, error: 'EMPTY_COMMENT' };
```

**Cambio:** deja esa línea como está e inserta DESPUÉS de ella:

```
  /* v0.8: el contenido vive en el Drive del miembro — un comentario
   * con foto ya no se archiva aquí (el de solo texto sigue). */
  if (payload.photo) return { ok: false, error: 'USE_OWN_DRIVE' };
```

El comentario de solo texto NO se toca.

---

## Paso 8 — Guarda USE_OWN_DRIVE en sendMessage (solo si trae foto o audio)

**Ancla (Ctrl+F):**

```
  if (!text.trim() && !payload.photo && !payload.audio) {
    return { ok: false, error: 'EMPTY_MESSAGE' };
  }
```

**Cambio:** deja esas tres líneas como están e inserta DESPUÉS de ellas:

```
  /* v0.8: el contenido vive en el Drive del miembro — un mensaje con
   * foto o audio ya no se archiva aquí (el de solo texto sigue). */
  if (payload.photo || payload.audio) return { ok: false, error: 'USE_OWN_DRIVE' };
```

El mensaje de solo texto NO se toca.

---

## Paso 9 — Guarda USE_OWN_DRIVE en addPhotoToAlbum (acción desactivada)

**Ancla (Ctrl+F):**

```
function actionAddPhotoToAlbum_(payload, caller, members) {
  var entry;
```

**Cambio:** inserta las dos líneas siguientes ENTRE la línea de la función
y la línea `  var entry;` (el resto de la función queda como está, sin
borrar nada; simplemente ya no se alcanza):

```
  /* v0.8: el contenido vive en el Drive del miembro */
  return { ok: false, error: 'USE_OWN_DRIVE' };
```

---

## Paso 10 — Guarda USE_OWN_DRIVE en addStory (acción desactivada)

**Ancla (Ctrl+F):**

```
function actionAddStory_(payload, caller, members) {
  if (!payload.photo) return { ok: false, error: 'PHOTO_REQUIRED' };
```

**Cambio:** inserta las dos líneas siguientes ENTRE la línea de la función
y la línea del `PHOTO_REQUIRED` (el resto de la función queda como está):

```
  /* v0.8: el contenido vive en el Drive del miembro */
  return { ok: false, error: 'USE_OWN_DRIVE' };
```

---

## Paso 11 — Guarda USE_OWN_DRIVE en postPhoto (acción desactivada)

El original de un post ya no vive en el Drive del admin: la app lo lee de la
carpeta publicada de su autor (`pubFolderId` del directorio).

**Ancla (Ctrl+F):**

```
function actionPostPhoto_(payload, caller, members) {
  var postId = String(payload.postId || '');
```

**Cambio:** inserta las cinco líneas siguientes ENTRE la línea de la
función y la línea `  var postId = ...` (el resto de la función queda como
está):

```
  /* v0.8: el contenido vive en el Drive del miembro — el original
   * ya no está en el Drive del admin; la app lo lee de la carpeta
   * publicada de su autor (pubFolderId del directorio). */
  return { ok: false, error: 'USE_OWN_DRIVE' };
```

---

## Paso 12 — Guarda USE_OWN_DRIVE en storyPhoto (acción desactivada)

Lo mismo que postPhoto, para el original de una historia.

**Ancla (Ctrl+F):**

```
function actionStoryPhoto_(payload, caller, members) {
  var storyId = String(payload.storyId || '');
```

**Cambio:** inserta las cinco líneas siguientes ENTRE la línea de la
función y la línea `  var storyId = ...` (el resto de la función queda como
está):

```
  /* v0.8: el contenido vive en el Drive del miembro — el original
   * ya no está en el Drive del admin; la app lo lee de la carpeta
   * publicada de su autor (pubFolderId del directorio). */
  return { ok: false, error: 'USE_OWN_DRIVE' };
```

---

## Paso 13 — Funciones nuevas AL FINAL del archivo

Ve al final completo del archivo (después de la última función existente,
`actionResetCredentials_`, cuya última línea es `}`) y teclea ENTER y luego
TODO el bloque siguiente, entero, tal cual:

```javascript
/* ============================ v0.8: datos en el Drive de cada miembro ============================
 * Modelo nuevo (REQUISITOS-V0.8-DATOS.md): cada miembro guarda SU
 * contenido (posts y fotos, álbumes, historias, originales) en una
 * carpeta de SU PROPIO Google Drive, creada por la app al
 * registrarse y compartida SOLO con los correos de los miembros
 * (nunca «cualquiera con el enlace»). El portero ya no recibe ni
 * guarda archivos nuevos de los miembros: las acciones de subida
 * responden USE_OWN_DRIVE (guardas en cada una). Al portero le
 * quedan el registro y el directorio, los hash de contraseñas, los
 * tokens de LiveKit y los avisos/admin.
 *
 * Del modelo nuevo, al portero le tocan tres piezas:
 *  - pubFolderId: el ID de la carpeta publicada del miembro vive en
 *    su registro (lo fija el registro con md.pubFolderId, o la
 *    acción setPubFolder después) y publicMember_ lo expone porque
 *    el directorio lo necesita para localizarla. Es un ID de
 *    carpeta, no un secreto.
 *  - migrationExport / migrationFile: la migración de los miembros
 *    actuales. La app COPIA el contenido legado de cada miembro
 *    desde su carpeta en la raíz del admin a su carpeta propia;
 *    estas dos acciones solo sirven archivos de la carpeta del
 *    PROPIO llamante, jamás de otro miembro. Nada se borra aquí:
 *    lo viejo solo se limpia tras verificar la copia.
 */

/* Fijar o cambiar el ID de mi carpeta publicada (acción con token,
 * tabla ACTIONS). Persiste como las demás acciones mutantes de
 * perfil: syncRecord_ (writeMembers_ + profile.json). */
function actionSetPubFolder_(payload, caller, members) {
  var pubFolderId = String(payload.pubFolderId || '').trim().slice(0, 128);
  if (!pubFolderId) return { ok: false, error: 'PUBFOLDER_REQUIRED' };
  var rec = members[caller];
  rec.pubFolderId = pubFolderId;
  syncRecord_(members, caller);
  return { ok: true, member: publicMember_(rec) };
}

/* Recorrido recursivo de una carpeta: acumula en `out` los datos
 * {id, name, mime, size} de cada archivo, hasta el tope dado. */
function collectFiles_(folder, out, cap, prefix) {
  var fit = folder.getFiles();
  while (fit.hasNext() && out.length < cap) {
    var f = fit.next();
    out.push({ id: f.getId(), name: f.getName(),
               mime: f.getMimeType(), size: f.getSize(),
               path: (prefix || '') + f.getName() });
  }
  var dit = folder.getFolders();
  while (dit.hasNext() && out.length < cap) {
    var sub = dit.next();
    collectFiles_(sub, out, cap, (prefix || '') + sub.getName() + '/');
  }
}

/* Lista los archivos LEGADOS del llamante: todo lo que el portero
 * guarda de él en su carpeta de miembro en la raíz del admin,
 * incluidas las subcarpetas (posts/, albums/, stories/, messages/
 * y el propio profile.json), con un tope de 500 archivos. Solo la
 * carpeta del PROPIO llamante: la de ningún otro miembro se toca. */
function actionMigrationExport_(payload, caller, members) {
  var folder = memberFolder_(caller, false);
  if (!folder) return { ok: true, files: [] };
  var files = [];
  collectFiles_(folder, files, 500);
  return { ok: true, files: files };
}

/* ¿Está `file` dentro de la carpeta `folderId` o de una de sus
 * subcarpetas? Sube por la cadena de padres (tope de profundidad
 * 20). File y Folder comparten getParents() en Apps Script. */
function isInsideFolder_(file, folderId, depth) {
  if (depth > 20) return false;
  var parents = file.getParents();
  while (parents.hasNext()) {
    var p = parents.next();
    if (p.getId() === folderId) return true;
    if (isInsideFolder_(p, folderId, depth + 1)) return true;
  }
  return false;
}

/* Trae UN archivo legado del llamante, en base64, para que la app
 * lo copie a su Drive propio. El archivo tiene que estar dentro de
 * la carpeta del PROPIO llamante (o de una subcarpeta suya): si no,
 * FORBIDDEN (también si el ID no existe: no se confirma ni se niega
 * nada de carpetas ajenas). Tope de 20 MB por archivo. */
function actionMigrationFile_(payload, caller, members) {
  var fileId = String(payload.fileId || '');
  if (!fileId) return { ok: false, error: 'REQUIRED_FIELDS' };
  var folder = memberFolder_(caller, false);
  if (!folder) return { ok: false, error: 'FORBIDDEN' };
  var file = null;
  try { file = DriveApp.getFileById(fileId); } catch (e) { file = null; }
  if (!file) return { ok: false, error: 'FORBIDDEN' };
  if (!isInsideFolder_(file, folder.getId(), 0)) {
    return { ok: false, error: 'FORBIDDEN' };
  }
  if (file.getSize() > 20 * 1024 * 1024) {
    return { ok: false, error: 'FILE_TOO_BIG' };
  }
  return { ok: true, file: { id: file.getId(), name: file.getName(),
    mime: file.getMimeType(), size: file.getSize(),
    b64: Utilities.base64Encode(file.getBlob().getBytes()) } };
}
```

---

## Verificación final

1. Guarda el proyecto (Ctrl+S) y redespliega como «Nueva versión» (ver el
   aviso del principio).
2. Abre la URL del portero en el navegador (petición GET de salud): debe
   responder exactamente:

```json
{"ok":true,"service":"jareds-scrolling-gatekeeper","version":6}
```

Si responde `"version":5`, el redespliegue no tomó la nueva versión: repite
el paso de «Nueva versión».
