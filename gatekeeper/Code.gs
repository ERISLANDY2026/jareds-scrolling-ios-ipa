/**
 * Jared's Scrolling — PORTERO (gatekeeper) · Apps Script
 * =====================================================
 * Aplicación web de Apps Script que corre con la cuenta del
 * administrador (jacoberis@gmail.com) y es la ÚNICA vía por la que una
 * cuenta nueva puede registrarse en la red.
 *
 * Por qué existe (v0.3): la carpeta raíz de la red en Drive es del
 * admin y NO está compartida, y el scope «drive.file» de la app no da
 * acceso a archivos ajenos que la app no haya creado. Cuando un
 * miembro nuevo intentaba registrarse, la app (con SU token) no veía
 * la carpeta raíz y el registro moría con «Something went wrong».
 * Este portero recibe la petición de la app, VERIFICA el token de
 * Google de quien llama (tokeninfo: emisor, audiencia = nuestro
 * cliente OAuth, correo verificado y coincidente) y, solo entonces,
 * escribe en el Drive del admin con la autoridad del admin.
 *
 * Acciones (POST con cuerpo JSON, Content-Type text/plain):
 *   {action:"register", accessToken, member:{firstName, lastName,
 *     birthdate, email, username, photo}}
 *     → valida duplicados, añade el registro a directory/members.json,
 *       crea members/<correo>/ con su profile.json y comparte esa
 *       carpeta con el miembro (editor). Devuelve {ok:true, member}.
 *   {action:"lookup", accessToken, email}
 *     → devuelve {ok:true, member|null}. Solo se permite consultar el
 *       propio registro, el admin, o un miembro ya registrado.
 *
 * Errores: {ok:false, error:"CODIGO"} con los mismos códigos que usa
 * la app (EMAIL_TAKEN, USERNAME_TAKEN, USERNAME_INVALID,
 * REQUIRED_FIELDS, PHOTO_REQUIRED, UNAUTHORIZED, FORBIDDEN…).
 *
 * El token de acceso de quien llama se usa SOLO para verificar su
 * identidad contra tokeninfo: no se guarda ni se registra en ningún
 * log.
 *
 * Despliegue: ver INSTRUCCIONES-DESPLIEGUE.md (Implementar →
 * Aplicación web → Ejecutar como «Yo» → Acceso «Cualquier persona»).
 */

/* ===== Constantes de la red (de CONFIG-GOOGLE.md) ===== */
var ROOT_FOLDER_ID = '11pz1R3I-AMVYgzBDkAltktEgpa6BrmXE';
var OAUTH_CLIENT_ID = '782123277941-b2vi3gh4bbc28cgh0inh51ghk64mp484.apps.googleusercontent.com';
var ADMIN_EMAIL = 'jacoberis@gmail.com';
var GATEKEEPER_VERSION = 1;

/* ============================ entrada ============================ */

function doGet(e) {
  return jsonOut_({ ok: true, service: 'jareds-scrolling-gatekeeper', version: GATEKEEPER_VERSION });
}

function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (payload.action === 'register') return jsonOut_(actionRegister_(payload));
    if (payload.action === 'lookup') return jsonOut_(actionLookup_(payload));
    return jsonOut_({ ok: false, error: 'UNKNOWN_ACTION' });
  } catch (err) {
    return jsonOut_({ ok: false, error: 'GATEKEEPER_ERROR', detail: String(err && err.message || err) });
  }
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ====================== verificación de identidad ======================
 * El token de acceso de quien llama se verifica contra el endpoint
 * oficial de Google (tokeninfo): debe estar vigente, haber sido
 * emitido para NUESTRO cliente OAuth y traer un correo verificado.
 * Devuelve el correo verificado o null. */
function verifyCaller_(accessToken) {
  if (!accessToken) return null;
  var resp = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(accessToken),
    { muteHttpExceptions: true });
  if (resp.getResponseCode() !== 200) return null;
  var info = JSON.parse(resp.getContentText());
  var audience = info.issued_to || info.audience || info.aud || '';
  if (audience !== OAUTH_CLIENT_ID) return null;
  if (!info.email) return null;
  var verified = (info.verified_email === true || info.verified_email === 'true' ||
                  info.email_verified === true || info.email_verified === 'true');
  if (!verified) return null;
  if (info.expires_in !== undefined && Number(info.expires_in) <= 0) return null;
  return String(info.email).toLowerCase();
}

/* ============================ acciones ============================ */

function actionRegister_(payload) {
  var md = payload.member || {};
  var email = String(md.email || '').trim().toLowerCase();
  var caller = verifyCaller_(payload.accessToken);
  if (!caller) return { ok: false, error: 'UNAUTHORIZED' };
  if (caller !== email) return { ok: false, error: 'FORBIDDEN' };

  var first = String(md.firstName || '').trim();
  var last = String(md.lastName || '').trim();
  var username = String(md.username || '').trim().replace(/^@+/, '').toLowerCase();
  if (!first || !last || !md.birthdate || !email || !username) {
    return { ok: false, error: 'REQUIRED_FIELDS' };
  }
  if (!md.photo) return { ok: false, error: 'PHOTO_REQUIRED' };
  if (!/^[a-z0-9_.]{3,24}$/.test(username)) return { ok: false, error: 'USERNAME_INVALID' };

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var members = readMembers_();
    if (members[email]) return { ok: false, error: 'EMAIL_TAKEN' };
    var taken = Object.keys(members).some(function (e) {
      return (members[e].username || '') === username;
    });
    if (taken) return { ok: false, error: 'USERNAME_TAKEN' };

    var record = {
      email: email,
      name: first + ' ' + last,
      lastName: last,
      username: username,
      birthdate: md.birthdate,
      phrase: '',
      photo: md.photo,
      since: Date.now(),
      expelled: false,
      privacy: { posts: 'friends', albums: 'friends', friendsList: 'friends',
                 requests: 'all', emailVis: 'friends' }
    };

    /* Su espacio propio dentro de la red: members/<correo>/ con su
     * profile.json, compartido con el miembro como editor. */
    var folder = ensureMemberFolder_(email);
    record.folderId = folder.getId();
    writeProfile_(folder, record);
    if (email !== ADMIN_EMAIL) {
      try { folder.addEditor(email); } catch (shareErr) { /* el registro no muere por el compartido */ }
    }

    members[email] = record;
    writeMembers_(members);
    return { ok: true, member: record };
  } finally {
    lock.releaseLock();
  }
}

function actionLookup_(payload) {
  var target = String(payload.email || '').trim().toLowerCase();
  var caller = verifyCaller_(payload.accessToken);
  if (!caller) return { ok: false, error: 'UNAUTHORIZED' };
  if (!target) return { ok: false, error: 'REQUIRED_FIELDS' };
  var members = readMembers_();
  var allowed = (caller === target) || (caller === ADMIN_EMAIL) || !!members[caller];
  if (!allowed) return { ok: false, error: 'FORBIDDEN' };
  return { ok: true, member: members[target] || null };
}

/* ============================ Drive ============================ */

function rootFolder_() {
  return DriveApp.getFolderById(ROOT_FOLDER_ID);
}

function childFolder_(parent, name, create) {
  var it = parent.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return create ? parent.createFolder(name) : null;
}

function directoryFolder_(create) {
  return childFolder_(rootFolder_(), 'directory', create);
}

function membersFile_(create) {
  var dir = directoryFolder_(create);
  if (!dir) return null;
  var it = dir.getFilesByName('members.json');
  if (it.hasNext()) return it.next();
  if (!create) return null;
  return dir.createFile(Utilities.newBlob('{}', 'application/json', 'members.json'));
}

function readMembers_() {
  var f = membersFile_(false);
  if (!f) return {};
  try {
    var parsed = JSON.parse(f.getBlob().getDataAsString());
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (e) {
    return {};
  }
}

function writeMembers_(members) {
  var f = membersFile_(true);
  f.setContent(JSON.stringify(members));
}

function ensureMemberFolder_(email) {
  var membersRoot = childFolder_(rootFolder_(), 'members', true);
  return childFolder_(membersRoot, email, true);
}

function writeProfile_(folder, record) {
  var it = folder.getFilesByName('profile.json');
  var content = JSON.stringify(record);
  if (it.hasNext()) { it.next().setContent(content); }
  else { folder.createFile(Utilities.newBlob(content, 'application/json', 'profile.json')); }
}

/* ====================== prueba manual (editor) ======================
 * El dueño puede ejecutar esta función desde el editor de Apps Script
 * para comprobar que el portero tiene acceso a la carpeta raíz: debe
 * registrar en el log el nombre de la carpeta («Jared's Scrolling»). */
function setupCheck() {
  var root = rootFolder_();
  Logger.log('Carpeta raíz accesible: ' + root.getName() + ' (' + root.getId() + ')');
  var members = readMembers_();
  Logger.log('Miembros actuales en directory/members.json: ' + Object.keys(members).length);
}
