# Parche v5 del portero — acceso por contraseña de la red (v0.7)

Este documento sirve para aplicar A MANO, tecleando, el mismo cambio que ya
está aplicado en `gatekeeper/Code.gs`, dentro del editor web de Apps Script
(donde no se puede pegar). El portero pasa de la **versión 4 a la versión 5**.

- La **URL del despliegue NO cambia**.
- Al terminar de teclear los 6 pasos, hay que **redesplegar como «Nueva
  versión»**: Implementar → Gestionar implementaciones → Editar → Versión:
  Nueva versión → Implementar.
- En cada paso: pulsa **Ctrl+F**, busca el ancla (texto literal y único del
  Code.gs v4, tal como está escrito aquí), y haz exactamente el cambio que se
  indica: reemplazar la línea o insertar líneas DESPUÉS de la indicada.
- El código de los bloques se teclea tal cual, respetando espacios al inicio
  de cada línea.

---

## Paso 1 — Subir la versión a 5

**Ancla (Ctrl+F):**

```
var GATEKEEPER_VERSION = 4;
```

**Cambio:** reemplaza esa línea por:

```
var GATEKEEPER_VERSION = 5;
```

---

## Paso 2 — Tres casos especiales nuevos en doPost

**Ancla (Ctrl+F):**

```
    if (action === 'lookup') return jsonOut_(actionLookup_(payload));
```

**Cambio:** deja esa línea como está e inserta DESPUÉS de ella estas tres
líneas:

```
    if (action === 'loginPassword') return jsonOut_(actionLoginPassword_(payload));
    if (action === 'requestRescue') return jsonOut_(actionRequestRescue_(payload));
    if (action === 'resetCredentials') return jsonOut_(actionResetCredentials_(payload));
```

---

## Paso 3 — La acción setPassword en la tabla ACTIONS

**Ancla (Ctrl+F):**

```
      adminAnnounce: actionAdminAnnounce_, storyPhoto: actionStoryPhoto_
    };
```

**Cambio:** reemplaza esas dos líneas por estas cuatro (ojo: la línea de
`storyPhoto` gana una coma al final):

```
      adminAnnounce: actionAdminAnnounce_, storyPhoto: actionStoryPhoto_,
      /* v0.7: contraseña de la red */
      setPassword: actionSetPassword_
    };
```

Nota: `setPassword` es una acción mutante; NO hay que añadirla a ninguna
lista de acciones no mutantes.

---

## Paso 4 — actionRegister_ acepta la contraseña inicial (md.password)

Este paso tiene dos inserciones dentro de `actionRegister_`.

### 4a — Validación de la contraseña

**Ancla (Ctrl+F):**

```
  if (!md.photo) return { ok: false, error: 'PHOTO_REQUIRED' };
  if (!/^[a-z0-9_.]{3,24}$/.test(username)) return { ok: false, error: 'USERNAME_INVALID' };
```

**Cambio:** deja esas dos líneas como están e inserta DESPUÉS de ellas:

```
  /* v0.7: contraseña de la red (opcional al registrarse). Si viene
   * y es corta, el registro se rechaza; si es válida, el registro
   * nace ya con su sal y su hash (nunca la contraseña en claro). */
  var password = (typeof md.password === 'string') ? md.password : '';
  if (password && password.length < 6) return { ok: false, error: 'PASSWORD_TOO_SHORT' };
```

### 4b — El registro nace con sal y hash

**Ancla (Ctrl+F):**

```
      privacy: { posts: 'friends', albums: 'friends', friendsList: 'friends',
                 requests: 'all', emailVis: 'friends', presenceVis: 'friends' }
    };

    /* Su espacio propio dentro de la red: members/<correo>/ con su
```

**Cambio:** inserta las líneas del bloque siguiente DESPUÉS de la línea
`    };` y ANTES de la línea en blanco y el comentario
`    /* Su espacio propio dentro de la red: members/<correo>/ con su`:

```
    if (password) {
      record.pwSalt = salt_();
      record.pwHash = pwHash_(record.pwSalt, password);
    }
```

---

## Paso 5 — publicMember_ expone solo hasPassword

**Ancla (Ctrl+F):**

```
    since: rec.since, expelled: !!rec.expelled,
    isAdmin: rec.email === ADMIN_EMAIL,
```

**Cambio:** reemplaza esas dos líneas por estas tres (se inserta la línea de
`hasPassword` en medio; jamás se añaden `pwHash` ni `pwSalt` a esta
proyección):

```
    since: rec.since, expelled: !!rec.expelled,
    hasPassword: !!rec.pwHash,
    isAdmin: rec.email === ADMIN_EMAIL,
```

---

## Paso 6 — Funciones nuevas AL FINAL del archivo

Ve al final completo del archivo (después de la última función existente,
`setupCheck`, cuya última línea es `}`) y teclea ENTER y luego TODO el bloque
siguiente, entero, tal cual:

```javascript
/* ============================ v0.7: contraseña de la red ============================
 * Acceso por contraseña PROPIA de la red (además de Google): al
 * registrarse —o después, desde Ajustes, con la acción setPassword—
 * el miembro fija una contraseña de la que el portero guarda SOLO
 * una sal aleatoria y el hash SHA-256 de (sal + '::' + contraseña);
 * la contraseña en claro nunca se guarda ni viaja en ninguna
 * respuesta. publicMember_ solo expone hasPassword (si tiene o no),
 * jamás pwHash ni pwSalt.
 *
 * loginPassword entra por @usuario o por correo, sin token de
 * Google (es el acceso cuando Google no está a mano): 8 fallos
 * seguidos bloquean la entrada por contraseña 10 minutos.
 * requestRescue exige el token de Google de siempre y manda un
 * código de 6 dígitos al correo del miembro (MailApp directo, sin
 * el tope de maybeMail_: es un código de un solo uso que caduca a
 * los 15 minutos y del que solo se guarda su hash con sal).
 * resetCredentials canjea ese código por una contraseña nueva. */

/* Sal aleatoria: un UUID sin guiones = 32 caracteres hex. */
function salt_() {
  return Utilities.getUuid().replace(/-/g, '');
}

/* Hash de una contraseña con su sal: hex minúscula del SHA-256 de
 * (sal + '::' + contraseña) en UTF-8. computeDigest devuelve bytes
 * con signo: cada byte se pasa a hex de 2 dígitos con (b & 0xFF). */
function pwHash_(salt, password) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    salt + '::' + String(password), Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var h = (bytes[i] & 0xFF).toString(16);
    if (h.length < 2) h = '0' + h;
    hex += h;
  }
  return hex;
}

/* ¿Coincide la contraseña con la guardada en el registro? */
function pwCheck_(rec, password) {
  return !!(rec && rec.pwHash && pwHash_(rec.pwSalt, password) === rec.pwHash);
}

/* Fijar o cambiar mi contraseña (acción con token, tabla ACTIONS):
 * invalida cualquier código de rescate pendiente y limpia el
 * contador de fallos y el bloqueo. Persiste como las demás acciones
 * mutantes de perfil: syncRecord_ (writeMembers_ + profile.json). */
function actionSetPassword_(payload, caller, members) {
  var password = String(payload.password || '');
  if (password.length < 6) return { ok: false, error: 'PASSWORD_TOO_SHORT' };
  var rec = members[caller];
  rec.pwSalt = salt_();
  rec.pwHash = pwHash_(rec.pwSalt, password);
  delete rec.rescueHash;
  delete rec.rescueSalt;
  delete rec.rescueExp;
  rec.pwFails = 0;
  rec.pwLockUntil = 0;
  syncRecord_(members, caller);
  return { ok: true };
}

/* Entrar con @usuario (o correo) y contraseña de la red, SIN token
 * de Google: caso especial en doPost, como register y lookup. Los
 * contadores de fallos y el bloqueo se mueven bajo cerrojo,
 * releyendo el registro dentro (patrón de actionRegister_). */
function actionLoginPassword_(payload) {
  var id = String(payload.username || '').trim().toLowerCase().replace(/^@+/, '');
  var password = String(payload.password || '');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var members = readMembers_();
    var rec = null;
    Object.keys(members).some(function (e) {
      if ((members[e].username || '') === id || e === id) { rec = members[e]; return true; }
      return false;
    });
    if (!rec || rec.expelled) return { ok: false, error: 'INVALID_CREDENTIALS' };
    if (!rec.pwHash) return { ok: false, error: 'NO_PASSWORD_SET' };
    if (rec.pwLockUntil && rec.pwLockUntil > Date.now()) {
      return { ok: false, error: 'TOO_MANY_ATTEMPTS' };
    }
    if (!pwCheck_(rec, password)) {
      rec.pwFails = (rec.pwFails || 0) + 1;
      if (rec.pwFails >= 8) {
        rec.pwLockUntil = Date.now() + 10 * 60e3;
        rec.pwFails = 0;
      }
      writeMembers_(members);
      return { ok: false, error: 'INVALID_CREDENTIALS' };
    }
    rec.pwFails = 0;
    rec.pwLockUntil = 0;
    writeMembers_(members);
    return { ok: true, member: publicMember_(rec) };
  } finally {
    lock.releaseLock();
  }
}

/* Pedir el código de rescate: exige el token de Google (el correo
 * verificado ES el destinatario). Del código solo se guarda su
 * hash con sal y su caducidad (15 minutos); el código viaja SOLO
 * en el correo, nunca en la respuesta. */
function actionRequestRescue_(payload) {
  var caller = verifyCaller_(payload.accessToken);
  if (!caller) return { ok: false, error: 'UNAUTHORIZED' };
  var members = readMembers_();
  var rec = members[caller];
  if (!rec || rec.expelled) return { ok: false, error: 'MEMBER_NOT_FOUND' };
  var code = String(Math.floor(100000 + Math.random() * 900000));
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var fresh = readMembers_();
    var freshRec = fresh[caller];
    if (!freshRec || freshRec.expelled) return { ok: false, error: 'MEMBER_NOT_FOUND' };
    freshRec.rescueSalt = salt_();
    freshRec.rescueHash = pwHash_(freshRec.rescueSalt, code);
    freshRec.rescueExp = Date.now() + 15 * 60e3;
    writeMembers_(fresh);
  } finally {
    lock.releaseLock();
  }
  MailApp.sendEmail(caller,
    "Jared's Scrolling — código de rescate / rescue code",
    'Tu código de rescate de Jared\'s Scrolling es / Your Jared\'s Scrolling rescue code is:\n\n' +
    code + '\n\n' +
    'Caduca en 15 minutos y es de un solo uso. Úsalo en la app para fijar una contraseña nueva.\n' +
    'It expires in 15 minutes and can be used only once. Use it in the app to set a new password.\n\n' +
    'Si no lo pediste, ignora este correo. / If you did not request it, ignore this email.');
  return { ok: true };
}

/* Canjear el código de rescate por una contraseña nueva: sin token
 * (quien pide rescate es porque no puede entrar). El canje se hace
 * bajo cerrojo, releyendo el registro dentro, y quema el código. */
function actionResetCredentials_(payload) {
  var email = String(payload.email || '').trim().toLowerCase();
  var code = String(payload.code || '').trim();
  var newPassword = String(payload.newPassword || '');
  if (newPassword.length < 6) return { ok: false, error: 'PASSWORD_TOO_SHORT' };
  var members = readMembers_();
  var rec = members[email];
  if (!rec || !rec.rescueHash || !rec.rescueExp || rec.rescueExp < Date.now()) {
    return { ok: false, error: 'RESCUE_EXPIRED' };
  }
  if (pwHash_(rec.rescueSalt, code) !== rec.rescueHash) {
    return { ok: false, error: 'RESCUE_CODE_INVALID' };
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var fresh = readMembers_();
    var freshRec = fresh[email];
    if (!freshRec || !freshRec.rescueHash || !freshRec.rescueExp || freshRec.rescueExp < Date.now()) {
      return { ok: false, error: 'RESCUE_EXPIRED' };
    }
    if (pwHash_(freshRec.rescueSalt, code) !== freshRec.rescueHash) {
      return { ok: false, error: 'RESCUE_CODE_INVALID' };
    }
    freshRec.pwSalt = salt_();
    freshRec.pwHash = pwHash_(freshRec.pwSalt, newPassword);
    delete freshRec.rescueHash;
    delete freshRec.rescueSalt;
    delete freshRec.rescueExp;
    freshRec.pwFails = 0;
    freshRec.pwLockUntil = 0;
    writeMembers_(fresh);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}
```

---

## Verificación final

1. Guarda el proyecto (Ctrl+S) y redespliega como «Nueva versión» (ver el
   aviso del principio).
2. Abre la URL del portero en el navegador (petición GET de salud): debe
   responder exactamente:

```json
{"ok":true,"service":"jareds-scrolling-gatekeeper","version":5}
```

Si responde `"version":4`, el redespliegue no tomó la nueva versión: repite
el paso de «Nueva versión».
