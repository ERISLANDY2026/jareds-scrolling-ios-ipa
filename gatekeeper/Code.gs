/**
 * Jared's Scrolling — PORTERO (gatekeeper) · Apps Script
 * =====================================================
 * Aplicación web de Apps Script que corre con la cuenta del
 * administrador (jacoberis@gmail.com). Desde la v0.4 es la API
 * completa de la red, no solo la puerta de registro.
 *
 * Por qué todo pasa por aquí: la carpeta raíz de la red es del admin
 * y NO está compartida, y el scope «drive.file» de la app no da
 * acceso a archivos que la app no haya creado. El token de un
 * miembro no ve NI la raíz NI el espacio de otro miembro (fallo real
 * confirmado en la v0.2/v0.3). Por tanto ningún cruce entre cuentas
 * puede ir directo a Drive: lo hace este portero, que VERIFICA el
 * token de Google de quien llama (tokeninfo: emisor, audiencia =
 * nuestro cliente OAuth, correo verificado) y actúa en el Drive del
 * admin con su autoridad, siempre COMO el dueño del token: ningún
 * campo «actor» enviado por el cliente se tiene en cuenta.
 *
 * El registro sigue ABIERTO (decisión del dueño: «el portero no
 * detiene a nadie, acepta a todos con una cuenta de Google»): estas
 * acciones no son una lista de admisión; solo exigen ser un miembro
 * registrado y no expulsado para actuar dentro de la red.
 *
 * Modelo de datos (ESPECIFICACION.md §3), todo bajo la raíz:
 *   directory/members.json            registro por correo
 *   directory/requests/<id>.json      {id, from, to, status, ts}
 *   directory/mail-log.json           tope de correos (ver abajo)
 *   members/<correo>/profile.json     espejo del registro
 *   members/<correo>/friends.json     [correos]
 *   members/<correo>/notifications.json [{id,type,from,postId,text,ts,read}]
 *   members/<correo>/posts/<postId>/post.json + photo-N.jpg
 *                                     (post.json guarda photoFiles y
 *                                      comentarios con photoFile; al
 *                                      servir, las fotos se incrustan
 *                                      como data URI porque la app de
 *                                      otro miembro no puede leer los
 *                                      archivos bajo drive.file)
 *   members/<correo>/albums/<albumId>/album.json + photo-N.jpg
 *   members/<correo>/stories/<storyId>.json + <storyId>.jpg
 *   members/<correo>/messages/<otro>/<msgId>.json (+ -photo.jpg /
 *                                     -voice.bin si lleva adjunto)
 *
 * Notificaciones EXTERNAS por correo (MailApp): al recibir una
 * solicitud de amistad o un mensaje, el portero manda UN correo al
 * destinatario, con tope de 1 por hora y combinación
 * destinatario+tipo+emisor (registro en directory/mail-log.json).
 * La cuota diaria de MailApp en cuentas de consumo de Google es de
 * ~100 destinatarios/día: con el tope por hora, un miembro no puede
 * recibir más de 48 correos/día del portero ni en el peor caso.
 * Un fallo de correo NUNCA tumba la acción principal.
 *
 * Acciones (POST con cuerpo JSON, Content-Type text/plain). Todas
 * llevan accessToken; el actor es siempre el correo verificado:
 *   register        {member} → alta de miembro (v0.3, sin cambios)
 *   lookup          {email} → registro propio / del admin / de un miembro
 *   directory       → proyección pública de la red + relación conmigo
 *   friends         → mis amigos (proyección pública)
 *   profileFriends  {email} → amigos de un perfil (null = candado)
 *   sendRequest     {to} · incomingRequests · respondRequest {requestId, accept}
 *   createPost      {post:{text, location, photos[]}} · editPost {postId, text}
 *   deletePost      {postId} (autor o admin)
 *   feed            · wall {email} (null = candado) · allPosts (admin)
 *   toggleLike      {postId} · toggleReaction {postId, emoji}
 *   canComment      {postId} · addComment {postId, text, parentId, photo}
 *   conversations   · messages {with} · sendMessage {to, text, photo, audio}
 *   updateProfile   {name, phrase, photo} · updatePrivacy {privacy}
 *   albums          {email} (null = candado) · createAlbum {name}
 *   addPhotoToAlbum {albumId, photo} · setAlbumCover {albumId, index}
 *   setAlbumPrivacy {albumId, value} · setPhotoPrivacy {albumId, index, value}
 *   stories         · addStory {photo} (honra id de cliente, v0.6)
 *   notifications   · markNotificationsRead
 *   adminMembers    · adminExpel {email} (solo jacoberis@gmail.com)
 *   --- v0.6 ---
 *   livekitToken    {callId, with} → JWT de LiveKit (la API SECRET
 *                   vive SOLO en las Script Properties del proyecto:
 *                   LIVEKIT_API_KEY, LIVEKIT_API_SECRET, LIVEKIT_WS_URL)
 *   blockUser {email} · unblockUser {email} · blockedList
 *                   (bloqueo total: rompe amistad y solicitudes)
 *   deleteMyAccount → borrado total de la cuenta de quien llama
 *   updatePrefs     {notifPrefs, chatPrefs} → preferencias de Ajustes
 *   adminAnnounce   {text} (solo el admin; respeta preferencias)
 *   storyPhoto      {storyId} → foto original de una historia
 *   createPost honra post.id (custodia del camino rápido Firestore)
 *
 * Errores: {ok:false, error:"CODIGO"} con los mismos códigos que usa
 * la app. El token solo se usa para verificar identidad: no se guarda
 * ni se registra en ningún log.
 *
 * Despliegue: ver INSTRUCCIONES-DESPLIEGUE.md. Para actualizar el
 * código SIN cambiar la URL: Implementar → Gestionar implementaciones
 * → Editar → Versión: Nueva versión → Implementar.
 */

/* ===== Constantes de la red (de CONFIG-GOOGLE.md) ===== */
var ROOT_FOLDER_ID = '11pz1R3I-AMVYgzBDkAltktEgpa6BrmXE';
var OAUTH_CLIENT_ID = '782123277941-b2vi3gh4bbc28cgh0inh51ghk64mp484.apps.googleusercontent.com';
var ADMIN_EMAIL = 'jacoberis@gmail.com';
var GATEKEEPER_VERSION = 6;
var REQUEST_TTL_MS = 30 * 24 * 3600e3;   /* Batería 2 nº 25: caducan a los 30 días */
var STORY_TTL_MS = 24 * 3600e3;          /* Batería 2 nº 54 */
var NOTIF_CAP = 100;                     /* avisos guardados por miembro */
var MAIL_TOP_MS = 3600e3;                /* 1 correo / hora / tipo / emisor */

/* ============================ entrada ============================ */

function doGet(e) {
  return jsonOut_({ ok: true, service: 'jareds-scrolling-gatekeeper', version: GATEKEEPER_VERSION });
}

function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = String(payload.action || '');
    if (action === 'register') return jsonOut_(actionRegister_(payload));
    if (action === 'lookup') return jsonOut_(actionLookup_(payload));
    if (action === 'loginPassword') return jsonOut_(actionLoginPassword_(payload));
    if (action === 'requestRescue') return jsonOut_(actionRequestRescue_(payload));
    if (action === 'resetCredentials') return jsonOut_(actionResetCredentials_(payload));
    var ACTIONS = {
      directory: actionDirectory_, friends: actionFriends_,
      profileFriends: actionProfileFriends_, sendRequest: actionSendRequest_,
      incomingRequests: actionIncomingRequests_, respondRequest: actionRespondRequest_,
      createPost: actionCreatePost_, editPost: actionEditPost_, deletePost: actionDeletePost_,
      feed: actionFeed_, wall: actionWall_, allPosts: actionAllPosts_,
      toggleLike: actionToggleLike_, toggleReaction: actionToggleReaction_,
      canComment: actionCanComment_, addComment: actionAddComment_,
      conversations: actionConversations_, messages: actionMessages_,
      sendMessage: actionSendMessage_,
      updateProfile: actionUpdateProfile_, updatePrivacy: actionUpdatePrivacy_,
      albums: actionAlbums_, createAlbum: actionCreateAlbum_,
      addPhotoToAlbum: actionAddPhotoToAlbum_, setAlbumCover: actionSetAlbumCover_,
      setAlbumPrivacy: actionSetAlbumPrivacy_, setPhotoPrivacy: actionSetPhotoPrivacy_,
      stories: actionStories_, addStory: actionAddStory_,
      notifications: actionNotifications_, markNotificationsRead: actionMarkNotificationsRead_,
      adminMembers: actionAdminMembers_, adminExpel: actionAdminExpel_,
      notifyMail: actionNotifyMail_, postPhoto: actionPostPhoto_,
      /* v0.6: tokens de LiveKit, bloqueo total, borrar mi cuenta,
       * preferencias granulares, anuncios del admin y foto original
       * de una historia. */
      livekitToken: actionLivekitToken_, blockUser: actionBlockUser_,
      unblockUser: actionUnblockUser_, blockedList: actionBlockedList_,
      deleteMyAccount: actionDeleteMyAccount_, updatePrefs: actionUpdatePrefs_,
      adminAnnounce: actionAdminAnnounce_, storyPhoto: actionStoryPhoto_,
      /* v0.7: contraseña de la red */
      setPassword: actionSetPassword_,
      /* v0.8: carpeta publicada propia */
      setPubFolder: actionSetPubFolder_,
      /* v0.8: migración al Drive propio */
      migrationExport: actionMigrationExport_, migrationFile: actionMigrationFile_
    };
    if (!ACTIONS[action]) return jsonOut_({ ok: false, error: 'UNKNOWN_ACTION' });
    var caller = verifyCaller_(payload.accessToken);
    if (!caller) return jsonOut_({ ok: false, error: 'UNAUTHORIZED' });
    var members = readMembers_();
    var me = members[caller];
    if (!me || me.expelled) return jsonOut_({ ok: false, error: 'FORBIDDEN' });
    var mutating = action !== 'directory' && action !== 'friends' &&
      action !== 'profileFriends' && action !== 'incomingRequests' &&
      action !== 'feed' && action !== 'wall' && action !== 'allPosts' &&
      action !== 'canComment' && action !== 'conversations' &&
      action !== 'messages' && action !== 'albums' && action !== 'stories' &&
      action !== 'notifications' && action !== 'adminMembers' && action !== 'postPhoto' &&
      action !== 'blockedList' && action !== 'livekitToken' && action !== 'storyPhoto';
    if (!mutating) return jsonOut_(ACTIONS[action](payload, caller, members));
    var lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try {
      /* Releer dentro del cerrojo: el estado pudo cambiar. */
      var fresh = readMembers_();
      if (!fresh[caller] || fresh[caller].expelled) return jsonOut_({ ok: false, error: 'FORBIDDEN' });
      return jsonOut_(ACTIONS[action](payload, caller, fresh));
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOut_({ ok: false, error: 'GATEKEEPER_ERROR', detail: String(err && err.message || err) });
  }
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function uid_(prefix) {
  return prefix + '_' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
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

/* ============================ registro (v0.3) ============================ */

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
  /* v0.7: contraseña de la red (opcional al registrarse). Si viene
   * y es corta, el registro se rechaza; si es válida, el registro
   * nace ya con su sal y su hash (nunca la contraseña en claro). */
  var password = (typeof md.password === 'string') ? md.password : '';
  if (password && password.length < 6) return { ok: false, error: 'PASSWORD_TOO_SHORT' };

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
      cover: '',
      since: Date.now(),
      expelled: false,
      /* v0.6: preferencias granulares de Ajustes y bloqueo total.
       * Todo nace encendido (el comportamiento de la v0.5). */
      notifPrefs: { messages: true, calls: true, friendPosts: true,
                    requests: true, likesComments: true, adminAnnouncements: true },
      chatPrefs: { readReceipts: true, ringtone: true },
      blocked: [],
      privacy: { posts: 'friends', albums: 'friends', friendsList: 'friends',
                 requests: 'all', emailVis: 'nobody', presenceVis: 'friends' }
    };
    if (password) {
      record.pwSalt = salt_();
      record.pwHash = pwHash_(record.pwSalt, password);
    }
    /* v0.8: carpeta publicada propia (opcional al registrarse): la
     * app crea la carpeta en el Drive DEL MIEMBRO y deja aquí solo
     * su ID, para que el directorio la localice. */
    if (typeof md.pubFolderId === 'string' && md.pubFolderId) {
      record.pubFolderId = md.pubFolderId.slice(0, 128);
    }

    /* Su espacio propio dentro de la red: members/<correo>/ con su
     * profile.json, compartido con el miembro como editor. */
    var folder = ensureMemberFolder_(email);
    record.folderId = folder.getId();
    writeProfile_(folder, record);
    writeJsonIn_(folder, 'friends.json', []);
    writeJsonIn_(folder, 'notifications.json', []);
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
  /* Arreglo build 16 (P1, lado portero): el registro CRUDO (con
   * fecha de nacimiento, bloqueos y los hash/sal de credenciales)
   * solo lo recibe el PROPIO miembro o el admin; para cualquier
   * otro miembro, la consulta devuelve la proyección pública.
   * (Copia del repo: el despliegue en el editor es manual.) */
  if (caller === target || caller === ADMIN_EMAIL) {
    return { ok: true, member: members[target] || null };
  }
  return { ok: true, member: publicMember_(members[target]) };
}

/* ============================ proyecciones ============================
 * La misma forma pública que produce el MockDrive (_publicMember):
 * lo básico SIEMPRE visible en la red (nombre, @usuario, foto, frase)
 * para que el buscador funcione, más la privacidad (la app la usa
 * para pintar candados y la visibilidad del correo). La foto se
 * devuelve TAL CUAL está guardada: si es una URL de Google va la URL;
 * si es un data URI (foto subida en el registro) va entero — Apps
 * Script no puede generar miniaturas y la app ya limita la captura a
 * ≤1000 px; queda documentado como límite de escala en el informe. */
function publicMember_(rec) {
  if (!rec) return null;
  /* Arreglo build 16 (P1, lado portero): la proyección pública
   * ya NO lleva las preferencias de avisos/chat de su dueño (son
   * suyas, no del directorio); quien las necesita del lado del
   * servidor las lee del registro crudo, no de esta proyección.
   * Y emailVis nace en 'nobody' (nota d): el correo solo se
   * muestra si su dueño lo activa en Privacidad.
   * OJO: este cambio vive en la COPIA del repo — el portero en
   * producción se pega a mano en el editor de Apps Script. */
  return {
    email: rec.email, name: rec.name, lastName: rec.lastName || '',
    username: rec.username || '', phrase: rec.phrase || '', photo: rec.photo,
    cover: rec.cover || '',
    since: rec.since, expelled: !!rec.expelled,
    hasPassword: !!rec.pwHash,
    pubFolderId: rec.pubFolderId || '',
    isAdmin: rec.email === ADMIN_EMAIL,
    privacy: JSON.parse(JSON.stringify(rec.privacy ||
      { posts: 'friends', albums: 'friends', friendsList: 'friends', requests: 'all', emailVis: 'nobody', presenceVis: 'friends' }))
  };
}

/* ¿Puede `me` ver la sección `section` de `owner`? Réplica exacta de
 * la regla del mock: dueño y admin siempre; 'network' → cualquier
 * miembro; 'onlyme'/'nobody' → nadie más; 'friends' → solo amigos. */
function settingAllows_(me, owner, setting, members) {
  if (me === owner) return true;
  if (me === ADMIN_EMAIL) return true;
  if (setting === 'network') return true;
  if (setting === 'onlyme' || setting === 'nobody') return false;
  return readFriends_(owner).indexOf(me) >= 0;
}
function canSee_(me, owner, section, members) {
  if (me === owner) return true;
  if (me === ADMIN_EMAIL) return true;
  var rec = members[owner];
  if (!rec) return false;
  var setting = (rec.privacy && rec.privacy[section]) || 'friends';
  return settingAllows_(me, owner, setting, members);
}

/* ============================ bloqueo (v0.6) ============================
 * Bloqueo TOTAL (Batería 2): la lista vive en el registro del que
 * bloquea (rec.blocked). Si cualquiera de los dos bloqueó al otro,
 * para la red es como si no existieran el uno para el otro: fuera
 * del directorio y de los amigos, sin solicitudes, sin mensajes y
 * sin llamadas. Desbloquear NO restaura la amistad. */
function blockedListOf_(rec) {
  return (rec && Array.isArray(rec.blocked)) ? rec.blocked : [];
}
function blockedEither_(a, b, members) {
  return blockedListOf_(members[a]).indexOf(b) >= 0 ||
         blockedListOf_(members[b]).indexOf(a) >= 0;
}

/* ============================ directorio ============================ */

function relationOf_(me, other, members) {
  if (readFriends_(me).indexOf(other) >= 0) return 'friend';
  var rel = 'none';
  readRequests_().forEach(function (r) {
    if (r.status !== 'pending') return;
    if (Date.now() - r.ts > REQUEST_TTL_MS) return;
    if (r.from === me && r.to === other) rel = 'outgoing';
    if (r.from === other && r.to === me) rel = 'incoming';
  });
  return rel;
}

function actionDirectory_(payload, caller, members) {
  var list = Object.keys(members)
    .filter(function (e) {
      return e !== caller && !members[e].expelled && !blockedEither_(caller, e, members);
    })
    .map(function (e) {
      var pub = publicMember_(members[e]);
      pub.relation = relationOf_(caller, e, members);
      return pub;
    });
  return { ok: true, members: list };
}

function actionFriends_(payload, caller, members) {
  var list = readFriends_(caller)
    .filter(function (e) {
      return members[e] && !members[e].expelled && !blockedEither_(caller, e, members);
    })
    .map(function (e) { return publicMember_(members[e]); });
  return { ok: true, friends: list };
}

function actionProfileFriends_(payload, caller, members) {
  var owner = String(payload.email || '').trim().toLowerCase();
  if (!members[owner]) return { ok: true, friends: null };
  if (!canSee_(caller, owner, 'friendsList', members)) return { ok: true, friends: null };
  var list = readFriends_(owner)
    .filter(function (e) { return members[e] && !members[e].expelled; })
    .map(function (e) { return publicMember_(members[e]); });
  return { ok: true, friends: list };
}

/* ============================ solicitudes ============================ */

function actionSendRequest_(payload, caller, members) {
  var to = String(payload.to || '').trim().toLowerCase();
  var target = members[to];
  if (!target || target.expelled || to === caller) return { ok: false, error: 'MEMBER_NOT_FOUND' };
  if (blockedEither_(caller, to, members)) return { ok: false, error: 'BLOCKED' };
  if (target.privacy && target.privacy.requests === 'none') {
    return { ok: false, error: 'REQUESTS_PAUSED' };
  }
  if (readFriends_(caller).indexOf(to) >= 0) return { ok: true, already: true };
  var dup = readRequests_().some(function (r) {
    return r.status === 'pending' && Date.now() - r.ts <= REQUEST_TTL_MS &&
      ((r.from === caller && r.to === to) || (r.from === to && r.to === caller));
  });
  if (dup) return { ok: true, already: true };
  var req = { id: uid_('req'), from: caller, to: to, status: 'pending', ts: Date.now() };
  writeRequest_(req);
  notify_(to, { type: 'request', from: caller });
  maybeMail_(to, 'request', caller, members);
  return { ok: true };
}

function actionIncomingRequests_(payload, caller, members) {
  var list = readRequests_()
    .filter(function (r) {
      return r.to === caller && r.status === 'pending' &&
        Date.now() - r.ts <= REQUEST_TTL_MS && members[r.from] && !members[r.from].expelled;
    })
    .sort(function (a, b) { return b.ts - a.ts; })
    .map(function (r) {
      return { id: r.id, from: r.from, ts: r.ts, member: publicMember_(members[r.from]) };
    });
  return { ok: true, requests: list };
}

function actionRespondRequest_(payload, caller, members) {
  var req = readRequest_(String(payload.requestId || ''));
  if (!req || req.to !== caller || req.status !== 'pending') {
    return { ok: false, error: 'REQUEST_NOT_FOUND' };
  }
  req.status = payload.accept ? 'accepted' : 'rejected';
  writeRequest_(req);
  if (payload.accept) {
    addFriend_(caller, req.from);
    addFriend_(req.from, caller);
    notify_(req.from, { type: 'request_accepted', from: caller });
  }
  return { ok: true };
}

/* ============================ publicaciones ============================ */

/* Forma de salida de un post (la del mock): fotos incrustadas como
 * data URI y comentarios con su foto incrustada si la tienen. */
function postOut_(authorEmail, stored) {
  var folder = postFolder_(authorEmail, stored.id, false);
  var photos = (stored.photoFiles || []).map(function (name) {
    var f = folder ? fileIn_(folder, name) : null;
    return f ? blobToDataUri_(f.getBlob()) : null;
  }).filter(Boolean);
  var comments = (stored.comments || []).map(function (c) {
    var photo = null;
    if (c.photoFile && folder) {
      var cf = fileIn_(folder, c.photoFile);
      if (cf) photo = blobToDataUri_(cf.getBlob());
    }
    return { id: c.id, author: c.author, text: c.text, photo: photo,
             parentId: c.parentId || null, ts: c.ts };
  });
  return { id: stored.id, author: authorEmail, text: stored.text || '',
           location: stored.location || null, ts: stored.ts,
           photos: photos, likes: stored.likes || [],
           reactions: stored.reactions || {}, comments: comments,
           edited: !!stored.edited, deleted: !!stored.deleted };
}

function readPost_(authorEmail, postId) {
  var folder = postFolder_(authorEmail, postId, false);
  if (!folder) return null;
  return readJsonIn_(folder, 'post.json', null);
}
function writePost_(authorEmail, stored) {
  var folder = postFolder_(authorEmail, stored.id, true);
  writeJsonIn_(folder, 'post.json', stored);
  return folder;
}
function allPostsOf_(authorEmail) {
  var folder = memberFolder_(authorEmail, false);
  if (!folder) return [];
  var postsRoot = childFolder_(folder, 'posts', false);
  if (!postsRoot) return [];
  var out = [];
  var it = postsRoot.getFolders();
  while (it.hasNext()) {
    var pf = it.next();
    var stored = readJsonIn_(pf, 'post.json', null);
    if (stored && !stored.deleted) out.push(postOut_(authorEmail, stored));
  }
  return out;
}
/* Localiza un post entre los autores candidatos (para interactuar hay
 * que poder verlo: el propio, los de los amigos o, para el admin,
 * cualquiera). Devuelve {author, stored} o null. */
function findPost_(caller, postId, members) {
  var candidates = {};
  candidates[caller] = true;
  readFriends_(caller).forEach(function (e) { candidates[e] = true; });
  if (caller === ADMIN_EMAIL) Object.keys(members).forEach(function (e) { candidates[e] = true; });
  var found = null;
  Object.keys(candidates).some(function (author) {
    var stored = readPost_(author, postId);
    if (stored && !stored.deleted) { found = { author: author, stored: stored }; return true; }
    return false;
  });
  return found;
}

function actionCreatePost_(payload, caller, members) {
  var data = payload.post || {};
  var text = String(data.text || '');
  var photos = (data.photos || []).filter(Boolean);
  /* v0.8: el contenido vive en el Drive del miembro — un post con
   * fotos ya no se archiva aquí (el de solo texto sigue). */
  if (photos.length) return { ok: false, error: 'USE_OWN_DRIVE' };
  if (text.length > 500) return { ok: false, error: 'TEXT_TOO_LONG' };
  if (photos.length > 4) return { ok: false, error: 'TOO_MANY_PHOTOS' };
  if (!text.trim() && !photos.length) return { ok: false, error: 'EMPTY_POST' };
  /* v0.6: la app publica por el camino rápido (Firestore) con un id
   * de cliente y el portero archiva la copia con los originales
   * HONRANDO ese id, para que postPhoto encuentre la custodia. */
  var clientId = String(data.id || '');
  var stored = { id: (/^[A-Za-z0-9_-]{6,80}$/.test(clientId) ? clientId : uid_('post')), text: text,
                 location: String(data.location || '').trim() || null,
                 ts: Date.now(), likes: [], reactions: {}, comments: [],
                 edited: false, deleted: false, photoFiles: [] };
  var folder = writePost_(caller, stored);
  photos.forEach(function (dataUri, i) {
    var name = 'photo-' + (i + 1) + '.jpg';
    folder.createFile(dataUriToBlob_(String(dataUri), name));
    stored.photoFiles.push(name);
  });
  writeJsonIn_(folder, 'post.json', stored);
  /* Aviso interno a los amigos (Batería 2 nº 35). */
  readFriends_(caller).forEach(function (f) {
    notify_(f, { type: 'friend_post', from: caller, postId: stored.id });
  });
  return { ok: true, post: postOut_(caller, stored) };
}

function actionEditPost_(payload, caller, members) {
  var stored = readPost_(caller, String(payload.postId || ''));
  if (!stored || stored.deleted) return { ok: false, error: 'POST_NOT_FOUND' };
  var text = String(payload.text || '');
  if (text.length > 500) return { ok: false, error: 'TEXT_TOO_LONG' };
  if (!text.trim() && !(stored.photoFiles && stored.photoFiles.length)) {
    return { ok: false, error: 'EMPTY_POST' };
  }
  stored.text = text;
  stored.edited = true;
  writePost_(caller, stored);
  return { ok: true, post: postOut_(caller, stored) };
}

function actionDeletePost_(payload, caller, members) {
  var postId = String(payload.postId || '');
  var found = findPost_(caller, postId, members);
  if (!found) return { ok: false, error: 'POST_NOT_FOUND' };
  if (caller !== ADMIN_EMAIL && found.author !== caller) {
    return { ok: false, error: 'NOT_ALLOWED' };
  }
  found.stored.deleted = true;
  writePost_(found.author, found.stored);
  return { ok: true };
}

function actionFeed_(payload, caller, members) {
  var authors = {};
  authors[caller] = true;
  readFriends_(caller).forEach(function (e) { authors[e] = true; });
  var posts = [];
  Object.keys(authors).forEach(function (author) {
    if (!members[author] || members[author].expelled) return;
    if (author !== caller && blockedEither_(caller, author, members)) return;
    posts = posts.concat(allPostsOf_(author));
  });
  posts.sort(function (a, b) { return b.ts - a.ts; });
  return { ok: true, posts: posts };
}

function actionWall_(payload, caller, members) {
  var owner = String(payload.email || '').trim().toLowerCase();
  if (!members[owner] || members[owner].expelled) return { ok: true, posts: [] };
  if (!canSee_(caller, owner, 'posts', members)) return { ok: true, posts: null };
  var posts = allPostsOf_(owner);
  posts.sort(function (a, b) { return b.ts - a.ts; });
  return { ok: true, posts: posts };
}

function actionAllPosts_(payload, caller, members) {
  if (caller !== ADMIN_EMAIL) return { ok: false, error: 'NOT_ADMIN' };
  var posts = [];
  Object.keys(members).forEach(function (author) {
    if (!members[author].expelled) posts = posts.concat(allPostsOf_(author));
  });
  posts.sort(function (a, b) { return b.ts - a.ts; });
  return { ok: true, posts: posts };
}

function actionToggleLike_(payload, caller, members) {
  var found = findPost_(caller, String(payload.postId || ''), members);
  if (!found) return { ok: false, error: 'POST_NOT_FOUND' };
  var likes = found.stored.likes || [];
  var i = likes.indexOf(caller);
  var added = i < 0;
  if (added) likes.push(caller); else likes.splice(i, 1);
  found.stored.likes = likes;
  writePost_(found.author, found.stored);
  if (added && found.author !== caller) {
    notify_(found.author, { type: 'like', from: caller, postId: found.stored.id });
  }
  return { ok: true, post: postOut_(found.author, found.stored) };
}

function actionToggleReaction_(payload, caller, members) {
  var emoji = String(payload.emoji || '');
  if (!emoji) return { ok: false, error: 'REQUIRED_FIELDS' };
  var found = findPost_(caller, String(payload.postId || ''), members);
  if (!found) return { ok: false, error: 'POST_NOT_FOUND' };
  var reactions = found.stored.reactions || {};
  reactions[emoji] = reactions[emoji] || [];
  var i = reactions[emoji].indexOf(caller);
  var added = i < 0;
  if (added) reactions[emoji].push(caller); else reactions[emoji].splice(i, 1);
  if (!reactions[emoji].length) delete reactions[emoji];
  found.stored.reactions = reactions;
  writePost_(found.author, found.stored);
  if (added && found.author !== caller) {
    notify_(found.author, { type: 'reaction', from: caller, postId: found.stored.id, text: emoji });
  }
  return { ok: true, post: postOut_(found.author, found.stored) };
}

function canComment_(caller, author) {
  return caller === author || readFriends_(author).indexOf(caller) >= 0;
}

function actionCanComment_(payload, caller, members) {
  var found = findPost_(caller, String(payload.postId || ''), members);
  return { ok: true, can: !!found && canComment_(caller, found.author) };
}

function actionAddComment_(payload, caller, members) {
  var found = findPost_(caller, String(payload.postId || ''), members);
  if (!found) return { ok: false, error: 'POST_NOT_FOUND' };
  if (!canComment_(caller, found.author)) return { ok: false, error: 'COMMENT_NOT_ALLOWED' };
  var text = String(payload.text || '').trim();
  if (!text && !payload.photo) return { ok: false, error: 'EMPTY_COMMENT' };
  /* v0.8: el contenido vive en el Drive del miembro — un comentario
   * con foto ya no se archiva aquí (el de solo texto sigue). */
  if (payload.photo) return { ok: false, error: 'USE_OWN_DRIVE' };
  var parentId = null;
  if (payload.parentId) {
    var parent = null;
    (found.stored.comments || []).forEach(function (c) { if (c.id === payload.parentId) parent = c; });
    if (!parent) return { ok: false, error: 'PARENT_NOT_FOUND' };
    parentId = parent.id;
  }
  var comment = { id: uid_('c'), author: caller, text: text, parentId: parentId, ts: Date.now() };
  if (payload.photo) {
    var folder = postFolder_(found.author, found.stored.id, false);
    comment.photoFile = 'comment-' + comment.id + '.jpg';
    folder.createFile(dataUriToBlob_(String(payload.photo), comment.photoFile));
  }
  found.stored.comments = found.stored.comments || [];
  found.stored.comments.push(comment);
  writePost_(found.author, found.stored);
  if (found.author !== caller) {
    notify_(found.author, { type: 'comment', from: caller, postId: found.stored.id, text: text.slice(0, 80) });
  }
  return { ok: true, post: postOut_(found.author, found.stored) };
}

/* ============================ mensajes ============================
 * Privados de verdad (Batería 2 nº 41): viven en el espacio del
 * EMISOR y el portero solo los sirve a los dos participantes; el
 * panel del admin no tiene ninguna acción que los lea. Escribir:
 * solo entre amigos, o si uno de los dos es el admin (canal directo
 * nº 46). «Visto» (nº 30): al abrir la conversación, los mensajes
 * dirigidos a quien llama quedan marcados seen:true. */

function messageOut_(folder, stored) {
  var out = { id: stored.id, from: stored.from, to: stored.to,
              text: stored.text || '', ts: stored.ts, seen: !!stored.seen,
              photo: null, audio: null };
  if (stored.photoFile) {
    var pf = fileIn_(folder, stored.photoFile);
    if (pf) out.photo = blobToDataUri_(pf.getBlob());
  }
  if (stored.audioFile) {
    var af = fileIn_(folder, stored.audioFile);
    if (af) out.audio = blobToDataUri_(af.getBlob());
  }
  return out;
}
function conversationMessages_(ownerEmail, otherEmail) {
  /* Los mensajes que `ownerEmail` envió a `otherEmail` (su carpeta). */
  var folder = memberFolder_(ownerEmail, false);
  if (!folder) return [];
  var msgsRoot = childFolder_(folder, 'messages', false);
  if (!msgsRoot) return [];
  var conv = childFolder_(msgsRoot, otherEmail, false);
  if (!conv) return [];
  var out = [];
  var it = conv.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (/\.json$/.test(f.getName())) {
      var stored = null;
      try { stored = JSON.parse(f.getBlob().getDataAsString()); } catch (e) {}
      if (stored) out.push({ folder: conv, file: f, stored: stored });
    }
  }
  return out;
}

function actionSendMessage_(payload, caller, members) {
  var to = String(payload.to || '').trim().toLowerCase();
  if (!members[to] || members[to].expelled || to === caller) {
    return { ok: false, error: 'MEMBER_NOT_FOUND' };
  }
  if (blockedEither_(caller, to, members)) return { ok: false, error: 'BLOCKED' };
  var allowed = readFriends_(caller).indexOf(to) >= 0 || to === ADMIN_EMAIL || caller === ADMIN_EMAIL;
  if (!allowed) return { ok: false, error: 'NOT_FRIENDS' };
  var text = String(payload.text || '');
  if (!text.trim() && !payload.photo && !payload.audio) {
    return { ok: false, error: 'EMPTY_MESSAGE' };
  }
  /* v0.8: el contenido vive en el Drive del miembro — un mensaje con
   * foto o audio ya no se archiva aquí (el de solo texto sigue). */
  if (payload.photo || payload.audio) return { ok: false, error: 'USE_OWN_DRIVE' };
  var folder = memberFolder_(caller, true);
  var msgsRoot = childFolder_(folder, 'messages', true);
  var conv = childFolder_(msgsRoot, to, true);
  var stored = { id: uid_('m'), from: caller, to: to, text: text, ts: Date.now(), seen: false };
  if (payload.photo) {
    stored.photoFile = stored.id + '-photo.jpg';
    conv.createFile(dataUriToBlob_(String(payload.photo), stored.photoFile));
  }
  if (payload.audio) {
    stored.audioFile = stored.id + '-voice.bin';
    conv.createFile(dataUriToBlob_(String(payload.audio), stored.audioFile));
  }
  writeJsonIn_(conv, stored.id + '.json', stored);
  notify_(to, { type: 'message', from: caller, text: text.slice(0, 80) });
  maybeMail_(to, 'message', caller, members);
  return { ok: true, message: messageOut_(conv, stored) };
}

function actionMessages_(payload, caller, members) {
  var other = String(payload.with || '').trim().toLowerCase();
  if (!members[other]) return { ok: true, messages: [] };
  var mine = conversationMessages_(caller, other);
  var theirs = conversationMessages_(other, caller);
  /* «Visto»: los suyos dirigidos a mí quedan marcados al abrir. */
  theirs.forEach(function (entry) {
    if (!entry.stored.seen) {
      entry.stored.seen = true;
      entry.file.setContent(JSON.stringify(entry.stored));
    }
  });
  var all = mine.concat(theirs).map(function (entry) {
    return messageOut_(entry.folder, entry.stored);
  });
  all.sort(function (a, b) { return a.ts - b.ts; });
  return { ok: true, messages: all };
}

function actionConversations_(payload, caller, members) {
  var others = {};
  Object.keys(members).forEach(function (e) {
    if (e !== caller && !members[e].expelled) others[e] = true;
  });
  var list = [];
  Object.keys(others).forEach(function (other) {
    var sent = conversationMessages_(caller, other);
    var received = conversationMessages_(other, caller);
    if (!sent.length && !received.length) return;
    var all = sent.concat(received);
    all.sort(function (a, b) { return a.stored.ts - b.stored.ts; });
    var lastEntry = all[all.length - 1];
    var unread = received.filter(function (e2) { return !e2.stored.seen; }).length;
    list.push({ 'with': other, member: publicMember_(members[other]),
                last: messageOut_(lastEntry.folder, lastEntry.stored), unread: unread });
  });
  list.sort(function (a, b) { return b.last.ts - a.last.ts; });
  return { ok: true, conversations: list };
}

/* ============================ perfil y privacidad ============================ */

function syncRecord_(members, email) {
  writeMembers_(members);
  var folder = memberFolder_(email, false);
  if (folder) writeProfile_(folder, members[email]);
}

function actionUpdateProfile_(payload, caller, members) {
  var rec = members[caller];
  if (typeof payload.name === 'string' && payload.name.trim()) rec.name = payload.name.trim();
  if (typeof payload.phrase === 'string') rec.phrase = payload.phrase.trim();
  if (payload.photo) rec.photo = String(payload.photo);
  if (typeof payload.cover === 'string') rec.cover = payload.cover;
  syncRecord_(members, caller);
  return { ok: true, member: publicMember_(rec) };
}

function actionUpdatePrivacy_(payload, caller, members) {
  var valid = { posts: ['friends', 'network'], albums: ['friends', 'network'],
                friendsList: ['friends', 'network', 'onlyme'], requests: ['all', 'none'],
                emailVis: ['nobody', 'friends', 'network'],
                presenceVis: ['friends', 'network', 'nobody'] };
  var rec = members[caller];
  rec.privacy = rec.privacy || { posts: 'friends', albums: 'friends', friendsList: 'friends', requests: 'all', emailVis: 'nobody', presenceVis: 'friends' };
  var incoming = payload.privacy || {};
  Object.keys(valid).forEach(function (k) {
    if (valid[k].indexOf(incoming[k]) >= 0) rec.privacy[k] = incoming[k];
  });
  syncRecord_(members, caller);
  return { ok: true, member: publicMember_(rec) };
}

/* ============================ álbumes ============================
 * Privacidad efectiva: la del álbum o, si es null, el ajuste global;
 * la de la foto: la suya o la efectiva del álbum (Batería 2 nº 18).
 * Devuelve null si el dueño tiene álbumes pero ninguno es visible
 * para el visitante (la app pinta el candado). */

function albumStored_(owner, albumId) {
  var folder = memberFolder_(owner, false);
  if (!folder) return null;
  var albumsRoot = childFolder_(folder, 'albums', false);
  if (!albumsRoot) return null;
  var af = childFolder_(albumsRoot, albumId, false);
  if (!af) return null;
  var stored = readJsonIn_(af, 'album.json', null);
  return stored ? { folder: af, stored: stored } : null;
}
function allAlbumsOf_(owner) {
  var folder = memberFolder_(owner, false);
  if (!folder) return [];
  var albumsRoot = childFolder_(folder, 'albums', false);
  if (!albumsRoot) return [];
  var out = [];
  var it = albumsRoot.getFolders();
  while (it.hasNext()) {
    var af = it.next();
    var stored = readJsonIn_(af, 'album.json', null);
    if (stored) out.push({ folder: af, stored: stored });
  }
  return out;
}
function albumOut_(caller, owner, entry, members) {
  var stored = entry.stored;
  var globalSetting = (members[owner].privacy && members[owner].privacy.albums) || 'friends';
  var effAlbum = stored.privacy || globalSetting;
  if (!settingAllows_(caller, owner, effAlbum, members)) return null;
  var photos = [];
  (stored.photos || []).forEach(function (ph, idx) {
    var effPhoto = ph.privacy || effAlbum;
    if (!settingAllows_(caller, owner, effPhoto, members)) return;
    var f = fileIn_(entry.folder, ph.file);
    if (f) photos.push({ src: blobToDataUri_(f.getBlob()), privacy: ph.privacy || null, idx: idx });
  });
  var cover = null;
  photos.forEach(function (ph) { if (ph.idx === stored.coverIndex) cover = ph.src; });
  if (!cover && photos.length) cover = photos[0].src;
  return { id: stored.id, name: stored.name, coverIndex: stored.coverIndex,
           privacy: stored.privacy || null, photos: photos, cover: cover,
           totalPhotos: (stored.photos || []).length };
}

function actionAlbums_(payload, caller, members) {
  var owner = String(payload.email || '').trim().toLowerCase();
  if (!members[owner] || members[owner].expelled) return { ok: true, albums: null };
  var all = allAlbumsOf_(owner);
  var visible = [];
  all.forEach(function (entry) {
    var out = albumOut_(caller, owner, entry, members);
    if (out) visible.push(out);
  });
  if (all.length && !visible.length) return { ok: true, albums: null };
  return { ok: true, albums: visible };
}

function actionCreateAlbum_(payload, caller, members) {
  var name = String(payload.name || '').trim();
  if (!name) return { ok: false, error: 'REQUIRED_FIELDS' };
  if (allAlbumsOf_(caller).length >= 20) return { ok: false, error: 'ALBUM_LIMIT' };
  var folder = memberFolder_(caller, true);
  var albumsRoot = childFolder_(folder, 'albums', true);
  var stored = { id: uid_('alb'), name: name, coverIndex: 0, privacy: null, photos: [] };
  var af = albumsRoot.createFolder(stored.id);
  writeJsonIn_(af, 'album.json', stored);
  return { ok: true, album: { id: stored.id, name: stored.name, coverIndex: 0,
                              privacy: null, photos: [], cover: null, totalPhotos: 0 } };
}

function ownAlbum_(caller, payload) {
  var entry = albumStored_(caller, String(payload.albumId || ''));
  if (!entry) throw new Error('ALBUM_NOT_FOUND');
  return entry;
}

function actionAddPhotoToAlbum_(payload, caller, members) {
  /* v0.8: el contenido vive en el Drive del miembro */
  return { ok: false, error: 'USE_OWN_DRIVE' };
  var entry;
  try { entry = ownAlbum_(caller, payload); } catch (e) { return { ok: false, error: 'ALBUM_NOT_FOUND' }; }
  if (!payload.photo) return { ok: false, error: 'PHOTO_REQUIRED' };
  var stored = entry.stored;
  stored.photos = stored.photos || [];
  if (stored.photos.length >= 500) return { ok: false, error: 'ALBUM_FULL' };
  var name = 'photo-' + (stored.photos.length + 1) + '-' + Date.now().toString(36) + '.jpg';
  entry.folder.createFile(dataUriToBlob_(String(payload.photo), name));
  stored.photos.push({ file: name, privacy: null });
  writeJsonIn_(entry.folder, 'album.json', stored);
  return { ok: true, count: stored.photos.length };
}

function actionSetAlbumCover_(payload, caller, members) {
  var entry;
  try { entry = ownAlbum_(caller, payload); } catch (e) { return { ok: false, error: 'ALBUM_NOT_FOUND' }; }
  var index = Number(payload.index);
  if (!(index >= 0) || index >= (entry.stored.photos || []).length) {
    return { ok: false, error: 'ALBUM_NOT_FOUND' };
  }
  entry.stored.coverIndex = index;
  writeJsonIn_(entry.folder, 'album.json', entry.stored);
  return { ok: true };
}

function actionSetAlbumPrivacy_(payload, caller, members) {
  var entry;
  try { entry = ownAlbum_(caller, payload); } catch (e) { return { ok: false, error: 'ALBUM_NOT_FOUND' }; }
  var value = payload.value;
  if (value !== null && value !== 'friends' && value !== 'network') {
    return { ok: false, error: 'BAD_VALUE' };
  }
  entry.stored.privacy = value;
  writeJsonIn_(entry.folder, 'album.json', entry.stored);
  return { ok: true };
}

function actionSetPhotoPrivacy_(payload, caller, members) {
  var entry;
  try { entry = ownAlbum_(caller, payload); } catch (e) { return { ok: false, error: 'ALBUM_NOT_FOUND' }; }
  var index = Number(payload.index);
  if (!(index >= 0) || !(entry.stored.photos || [])[index]) {
    return { ok: false, error: 'PHOTO_NOT_FOUND' };
  }
  var value = payload.value;
  if (value !== null && value !== 'friends' && value !== 'network') {
    return { ok: false, error: 'BAD_VALUE' };
  }
  entry.stored.photos[index].privacy = value;
  writeJsonIn_(entry.folder, 'album.json', entry.stored);
  return { ok: true };
}

/* ============================ historias ============================ */

function actionAddStory_(payload, caller, members) {
  /* v0.8: el contenido vive en el Drive del miembro */
  return { ok: false, error: 'USE_OWN_DRIVE' };
  if (!payload.photo) return { ok: false, error: 'PHOTO_REQUIRED' };
  var folder = memberFolder_(caller, true);
  var storiesRoot = childFolder_(folder, 'stories', true);
  /* v0.6: se honra el id de cliente (la historia viva va por
   * Firestore con miniatura; aquí queda el original). */
  var clientId = String(payload.id || '');
  var stored = { id: (/^[A-Za-z0-9_-]{6,80}$/.test(clientId) ? clientId : uid_('story')), author: caller, ts: Date.now(), photoFile: '' };
  stored.photoFile = stored.id + '.jpg';
  storiesRoot.createFile(dataUriToBlob_(String(payload.photo), stored.photoFile));
  writeJsonIn_(storiesRoot, stored.id + '.json', stored);
  return { ok: true, story: { id: stored.id, author: caller,
                              photo: String(payload.photo), ts: stored.ts } };
}

function actionStories_(payload, caller, members) {
  var cutoff = Date.now() - STORY_TTL_MS;
  var allowed = {};
  allowed[caller] = true;
  readFriends_(caller).forEach(function (e) { allowed[e] = true; });
  var byAuthor = {};
  Object.keys(allowed).forEach(function (author) {
    if (!members[author] || members[author].expelled) return;
    var folder = memberFolder_(author, false);
    if (!folder) return;
    var storiesRoot = childFolder_(folder, 'stories', false);
    if (!storiesRoot) return;
    var it = storiesRoot.getFiles();
    while (it.hasNext()) {
      var f = it.next();
      if (!/\.json$/.test(f.getName())) continue;
      var stored = null;
      try { stored = JSON.parse(f.getBlob().getDataAsString()); } catch (e) {}
      if (!stored || stored.ts <= cutoff) continue;
      var pf = fileIn_(storiesRoot, stored.photoFile);
      if (!pf) continue;
      (byAuthor[author] = byAuthor[author] || []).push({
        id: stored.id, author: author, photo: blobToDataUri_(pf.getBlob()), ts: stored.ts
      });
    }
  });
  var groups = Object.keys(byAuthor).map(function (email) {
    var items = byAuthor[email].sort(function (a, b) { return b.ts - a.ts; });
    return { email: email, items: items, latest: items[0].ts };
  });
  groups.sort(function (a, b) { return b.latest - a.latest; });
  return { ok: true, groups: groups };
}

/* ============================ notificaciones ============================
 * INTERNAS: notifications.json en el espacio de cada miembro; el
 * portero añade un aviso en cada evento cruzado (solicitud,
 * aceptación, comentario, like, reacción, mensaje, post de amigo).
 * La app las lee con la acción notifications y las marca leídas con
 * markNotificationsRead. */

/* v0.6: los avisos respetan las preferencias por tipo del
 * destinatario (Ajustes → Avisos). Tipo sin preferencia asociada =
 * siempre se crea. La función no conoce `members`, así que lee el
 * registro del destinatario de su propio profile.json. */
var NOTIF_PREF_BY_TYPE_ = { message: 'messages', call: 'calls',
  friend_post: 'friendPosts', request: 'requests',
  request_accepted: 'requests', like: 'likesComments',
  reaction: 'likesComments', comment: 'likesComments',
  announcement: 'adminAnnouncements' };
function notifAllowed_(email, type) {
  var key = NOTIF_PREF_BY_TYPE_[type];
  if (!key) return true;
  try {
    var folder = memberFolder_(email, false);
    if (!folder) return true;
    var rec = readJsonIn_(folder, 'profile.json', null);
    var prefs = (rec && rec.notifPrefs) || null;
    if (!prefs) return true;
    return prefs[key] !== false;
  } catch (e) { return true; }
}

function notify_(email, evt) {
  try {
    if (!notifAllowed_(email, evt.type)) return;
    var folder = memberFolder_(email, false);
    if (!folder) return;
    var list = readJsonIn_(folder, 'notifications.json', []);
    list.push({ id: uid_('n'), type: evt.type, from: evt.from,
                postId: evt.postId || null, text: evt.text || '',
                ts: Date.now(), read: false });
    if (list.length > NOTIF_CAP) list = list.slice(list.length - NOTIF_CAP);
    writeJsonIn_(folder, 'notifications.json', list);
  } catch (e) { /* un aviso nunca tumba la acción principal */ }
}

function actionNotifications_(payload, caller, members) {
  var folder = memberFolder_(caller, false);
  var list = folder ? readJsonIn_(folder, 'notifications.json', []) : [];
  var sorted = list.slice().sort(function (a, b) { return b.ts - a.ts; });
  var unread = list.filter(function (n) { return !n.read; }).length;
  return { ok: true, notifications: sorted, unread: unread };
}

function actionMarkNotificationsRead_(payload, caller, members) {
  var folder = memberFolder_(caller, false);
  if (!folder) return { ok: true };
  var list = readJsonIn_(folder, 'notifications.json', []);
  list.forEach(function (n) { n.read = true; });
  writeJsonIn_(folder, 'notifications.json', list);
  return { ok: true };
}

/* ============================ v0.5 ============================
 * Dos acciones ligeras al servicio de la capa de tiempo real:
 *  - notifyMail: el mensaje ya viajó por Firestore; el portero solo
 *    presta su canal de correo externo (MailApp con el tope de
 *    siempre). Sin esto, el aviso por correo moriría con el sondeo.
 *  - postPhoto: el feed de Firestore pinta MINIATURAS; la foto
 *    ORIGINAL de un post sigue en Drive y solo se trae al abrirla,
 *    con la misma exigencia de visibilidad que el muro. */

/* kind: 'message' | 'request'. El actor es el emisor (del token). */
function actionNotifyMail_(payload, caller, members) {
  var to = String(payload.to || '').trim().toLowerCase();
  var kind = String(payload.kind || 'message');
  if (!members[to] || members[to].expelled || to === caller) {
    return { ok: false, error: 'MEMBER_NOT_FOUND' };
  }
  if (kind !== 'message' && kind !== 'request') return { ok: false, error: 'BAD_KIND' };
  maybeMail_(to, kind, caller, members);
  return { ok: true };
}

/* La foto original (índice 0-based) de un post. Visibilidad: el
 * autor, sus amigos, el admin, o cualquier miembro si el autor
 * tiene los posts en «Toda la red». */
function actionPostPhoto_(payload, caller, members) {
  /* v0.8: el contenido vive en el Drive del miembro — el original
   * ya no está en el Drive del admin; la app lo lee de la carpeta
   * publicada de su autor (pubFolderId del directorio). */
  return { ok: false, error: 'USE_OWN_DRIVE' };
  var postId = String(payload.postId || '');
  var index = Number(payload.index || 0);
  var found = findPost_(caller, postId, members);
  if (!found) {
    /* Segunda pasada: posts visibles para toda la red. */
    Object.keys(members).some(function (author) {
      if (found) return true;
      var rec = members[author];
      if (!rec || rec.expelled) return false;
      if (!rec.privacy || rec.privacy.posts !== 'network') return false;
      var stored = readPost_(author, postId);
      if (stored && !stored.deleted) { found = { author: author, stored: stored }; return true; }
      return false;
    });
  }
  if (!found) return { ok: false, error: 'POST_NOT_FOUND' };
  var name = (found.stored.photoFiles || [])[index];
  if (!name) return { ok: false, error: 'PHOTO_NOT_FOUND' };
  var folder = postFolder_(found.author, found.stored.id, false);
  var f = folder ? fileIn_(folder, name) : null;
  if (!f) return { ok: false, error: 'PHOTO_NOT_FOUND' };
  return { ok: true, photo: blobToDataUri_(f.getBlob()) };
}

/* Correo externo (MailApp) con tope: 1 por hora y combinación
 * destinatario+tipo+emisor. El registro vive en directory/mail-log.json. */
function maybeMail_(to, kind, from, members) {
  try {
    if (!members[to] || !members[from]) return;
    /* v0.6: el correo respeta la preferencia del tipo (mensajes /
     * solicitudes) del destinatario. */
    var prefKey = kind === 'request' ? 'requests' : 'messages';
    var prefs = members[to].notifPrefs || {};
    if (prefs[prefKey] === false) return;
    var dir = directoryFolder_(true);
    var log = readJsonIn_(dir, 'mail-log.json', {});
    var key = to + '|' + kind + '|' + from;
    if (log[key] && Date.now() - log[key] < MAIL_TOP_MS) return;
    var fromName = members[from].name;
    var subject, body;
    if (kind === 'request') {
      subject = "Jared's Scrolling: " + fromName + ' quiere ser tu amigo / wants to be your friend';
      body = fromName + ' te ha enviado una solicitud de amistad en Jared\'s Scrolling.\n' +
             fromName + ' sent you a friend request on Jared\'s Scrolling.\n\n' +
             'Abre la app para aceptarla o rechazarla. / Open the app to accept or decline it.';
    } else {
      subject = "Jared's Scrolling: nuevo mensaje de " + fromName + ' / new message from ' + fromName;
      body = fromName + ' te ha enviado un mensaje en Jared\'s Scrolling.\n' +
             fromName + ' sent you a message on Jared\'s Scrolling.\n\n' +
             'Abre la app para leerlo. / Open the app to read it.';
    }
    MailApp.sendEmail(to, subject, body);
    log[key] = Date.now();
    writeJsonIn_(dir, 'mail-log.json', log);
  } catch (e) { /* el correo nunca tumba la acción principal */ }
}

/* ============================ administración ============================ */

function actionAdminMembers_(payload, caller, members) {
  if (caller !== ADMIN_EMAIL) return { ok: false, error: 'NOT_ADMIN' };
  var list = Object.keys(members).map(function (e) { return publicMember_(members[e]); });
  return { ok: true, members: list };
}

/* Expulsar (Batería 2 nº 44): se BORRA la cuenta y TODO su contenido:
 * su carpeta entera (posts, álbumes, historias, mensajes enviados),
 * su registro, las solicitudes que lo tocan, su presencia en las
 * listas de amigos ajenas y las carpetas de mensajes que otros le
 * enviaron (viven en el espacio de cada emisor). */
function actionAdminExpel_(payload, caller, members) {
  if (caller !== ADMIN_EMAIL) return { ok: false, error: 'NOT_ADMIN' };
  var target = String(payload.email || '').trim().toLowerCase();
  if (!members[target]) return { ok: false, error: 'MEMBER_NOT_FOUND' };
  if (target === ADMIN_EMAIL) return { ok: false, error: 'NOT_ALLOWED' };
  expelMember_(target, members);
  return { ok: true };
}

/* La limpieza completa de una cuenta (la usan la expulsión del
 * admin y «Borrar mi cuenta»): carpeta entera a la papelera, fuera
 * de amigos y conversaciones ajenas, solicitudes fuera y fuera del
 * directorio. */
function expelMember_(target, members) {
  /* 1) su carpeta entera a la papelera (con todo su contenido) */
  var folder = memberFolder_(target, false);
  if (folder) {
    try {
      var editors = folder.getEditors();
      for (var i = 0; i < editors.length; i++) {
        try { folder.removeEditor(editors[i]); } catch (e1) {}
      }
    } catch (e2) {}
    folder.setTrashed(true);
  }
  /* 2) fuera de las listas de amigos y de las conversaciones ajenas */
  Object.keys(members).forEach(function (other) {
    if (other === target) return;
    var friends = readFriends_(other);
    var fi = friends.indexOf(target);
    if (fi >= 0) { friends.splice(fi, 1); writeFriends_(other, friends); }
    var of = memberFolder_(other, false);
    if (!of) return;
    var msgsRoot = childFolder_(of, 'messages', false);
    if (msgsRoot) {
      var conv = childFolder_(msgsRoot, target, false);
      if (conv) conv.setTrashed(true);
    }
  });
  /* 3) solicitudes que lo tocan, fuera */
  readRequests_().forEach(function (r) {
    if (r.from === target || r.to === target) deleteRequest_(r.id);
  });
  /* 4) fuera del directorio */
  delete members[target];
  writeMembers_(members);
}

/* ============================ v0.6 ============================
 * Llamadas (tokens de LiveKit), bloqueo total, «borrar mi cuenta»,
 * preferencias granulares de Ajustes, anuncios del admin y la foto
 * original de una historia. */

/* ---------- tokens de LiveKit ----------
 * El JWT de acceso lo acuña SOLO el portero: la API SECRET vive en
 * las Script Properties del proyecto (LIVEKIT_API_KEY,
 * LIVEKIT_API_SECRET, LIVEKIT_WS_URL) y NUNCA sale de aquí — la app
 * recibe el token ya firmado, válido 2 horas, para UNA sala (el id
 * de la llamada) y con identidad = su @usuario. Solo entre amigos
 * (o por el canal directo con el admin), como los mensajes. */
function b64url_(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}
function livekitJwt_(apiKey, secret, identity, name, room) {
  var now = Math.floor(Date.now() / 1000);
  var header = { alg: 'HS256', typ: 'JWT' };
  var claims = {
    iss: apiKey, sub: identity, name: name || '',
    nbf: now - 10, exp: now + 7200,
    video: { roomJoin: true, room: room, canPublish: true,
             canSubscribe: true, canPublishData: true }
  };
  var enc = function (obj) {
    return b64url_(Utilities.newBlob(JSON.stringify(obj)).getBytes());
  };
  var unsigned = enc(header) + '.' + enc(claims);
  var sig = Utilities.computeHmacSha256Signature(unsigned, secret);
  return unsigned + '.' + b64url_(sig);
}

function actionLivekitToken_(payload, caller, members) {
  var callId = String(payload.callId || '');
  var to = String(payload.with || '').trim().toLowerCase();
  if (!callId) return { ok: false, error: 'REQUIRED_FIELDS' };
  if (!members[to] || members[to].expelled || to === caller) {
    return { ok: false, error: 'MEMBER_NOT_FOUND' };
  }
  if (blockedEither_(caller, to, members)) return { ok: false, error: 'BLOCKED' };
  var allowed = readFriends_(caller).indexOf(to) >= 0 || to === ADMIN_EMAIL || caller === ADMIN_EMAIL;
  if (!allowed) return { ok: false, error: 'NOT_FRIENDS' };
  var props = PropertiesService.getScriptProperties();
  var apiKey = props.getProperty('LIVEKIT_API_KEY');
  var secret = props.getProperty('LIVEKIT_API_SECRET');
  var wsUrl = props.getProperty('LIVEKIT_WS_URL');
  if (!apiKey || !secret || !wsUrl) return { ok: false, error: 'LIVEKIT_NOT_CONFIGURED' };
  var me = members[caller];
  var identity = '@' + (me.username || caller);
  var token = livekitJwt_(apiKey, secret, identity, me.name || '', callId);
  return { ok: true, token: token, wsUrl: wsUrl, room: callId, identity: identity };
}

/* ---------- bloqueo total ---------- */
function blockedOut_(caller, members) {
  return blockedListOf_(members[caller])
    .filter(function (e) { return members[e]; })
    .map(function (e) { return publicMember_(members[e]); });
}
function actionBlockedList_(payload, caller, members) {
  return { ok: true, members: blockedOut_(caller, members) };
}
function actionBlockUser_(payload, caller, members) {
  var target = String(payload.email || '').trim().toLowerCase();
  if (!members[target] || target === caller) return { ok: false, error: 'MEMBER_NOT_FOUND' };
  var rec = members[caller];
  rec.blocked = blockedListOf_(rec).slice();
  if (rec.blocked.indexOf(target) < 0) rec.blocked.push(target);
  /* El bloqueo rompe la amistad en los dos sentidos… */
  var mine = readFriends_(caller);
  var mi = mine.indexOf(target);
  if (mi >= 0) { mine.splice(mi, 1); writeFriends_(caller, mine); }
  var theirs = readFriends_(target);
  var ti = theirs.indexOf(caller);
  if (ti >= 0) { theirs.splice(ti, 1); writeFriends_(target, theirs); }
  /* …y cancela cualquier solicitud pendiente entre ambos. */
  readRequests_().forEach(function (r) {
    if (r.status === 'pending' &&
        ((r.from === caller && r.to === target) || (r.from === target && r.to === caller))) {
      deleteRequest_(r.id);
    }
  });
  syncRecord_(members, caller);
  return { ok: true, blocked: blockedListOf_(members[caller]).slice() };
}
function actionUnblockUser_(payload, caller, members) {
  var target = String(payload.email || '').trim().toLowerCase();
  var rec = members[caller];
  rec.blocked = blockedListOf_(rec).filter(function (e) { return e !== target; });
  syncRecord_(members, caller);
  /* Desbloquear NO restaura la amistad: habrá que pedírsela de nuevo. */
  return { ok: true, blocked: blockedListOf_(rec).slice() };
}

/* ---------- borrar mi cuenta (borrado total, nº 44) ---------- */
function actionDeleteMyAccount_(payload, caller, members) {
  expelMember_(caller, members);
  return { ok: true };
}

/* ---------- preferencias de Ajustes (v0.6) ----------
 * Solo claves conocidas y solo booleanos: lo demás se ignora. Las
 * preferencias viven en el registro y viajan en publicMember_. */
var NOTIF_PREF_KEYS_ = ['messages', 'calls', 'friendPosts', 'requests', 'likesComments', 'adminAnnouncements'];
var CHAT_PREF_KEYS_ = ['readReceipts', 'ringtone'];
function actionUpdatePrefs_(payload, caller, members) {
  var rec = members[caller];
  rec.notifPrefs = rec.notifPrefs || { messages: true, calls: true, friendPosts: true,
    requests: true, likesComments: true, adminAnnouncements: true };
  rec.chatPrefs = rec.chatPrefs || { readReceipts: true, ringtone: true };
  var incoming = payload.prefs || payload;
  var np = incoming.notifPrefs || {};
  NOTIF_PREF_KEYS_.forEach(function (k) {
    if (typeof np[k] === 'boolean') rec.notifPrefs[k] = np[k];
  });
  var cp = incoming.chatPrefs || {};
  CHAT_PREF_KEYS_.forEach(function (k) {
    if (typeof cp[k] === 'boolean') rec.chatPrefs[k] = cp[k];
  });
  syncRecord_(members, caller);
  return { ok: true, member: publicMember_(rec) };
}

/* ---------- anuncios del admin (Batería 2) ----------
 * Un aviso tipo 'announcement' para cada miembro (notify_ respeta
 * la preferencia adminAnnouncements de cada uno). */
function actionAdminAnnounce_(payload, caller, members) {
  if (caller !== ADMIN_EMAIL) return { ok: false, error: 'NOT_ADMIN' };
  var text = String(payload.text || '').trim();
  if (!text) return { ok: false, error: 'REQUIRED_FIELDS' };
  if (text.length > 500) return { ok: false, error: 'TEXT_TOO_LONG' };
  Object.keys(members).forEach(function (e) {
    if (e === caller || members[e].expelled) return;
    notify_(e, { type: 'announcement', from: caller, text: text.slice(0, 120) });
  });
  return { ok: true };
}

/* ---------- foto original de una historia ----------
 * La historia viva (Firestore) pinta una miniatura; el original
 * sigue en Drive, en el espacio de su autor. Mismo público que la
 * acción stories: el autor, sus amigos o el admin. */
function actionStoryPhoto_(payload, caller, members) {
  /* v0.8: el contenido vive en el Drive del miembro — el original
   * ya no está en el Drive del admin; la app lo lee de la carpeta
   * publicada de su autor (pubFolderId del directorio). */
  return { ok: false, error: 'USE_OWN_DRIVE' };
  var storyId = String(payload.storyId || '');
  if (!storyId) return { ok: false, error: 'REQUIRED_FIELDS' };
  var authors = {};
  authors[caller] = true;
  readFriends_(caller).forEach(function (e) { authors[e] = true; });
  if (caller === ADMIN_EMAIL) Object.keys(members).forEach(function (e) { authors[e] = true; });
  var found = null;
  Object.keys(authors).some(function (author) {
    var folder = memberFolder_(author, false);
    if (!folder) return false;
    var storiesRoot = childFolder_(folder, 'stories', false);
    if (!storiesRoot) return false;
    var jf = fileIn_(storiesRoot, storyId + '.json');
    if (!jf) return false;
    var stored = null;
    try { stored = JSON.parse(jf.getBlob().getDataAsString()); } catch (e) {}
    if (!stored) return false;
    var pf = fileIn_(storiesRoot, stored.photoFile);
    if (!pf) return false;
    found = blobToDataUri_(pf.getBlob());
    return true;
  });
  if (!found) return { ok: false, error: 'STORY_NOT_FOUND' };
  return { ok: true, photo: found };
}

/* ============================ Drive: base ============================ */

function rootFolder_() {
  return DriveApp.getFolderById(ROOT_FOLDER_ID);
}

function childFolder_(parent, name, create) {
  var it = parent.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return create ? parent.createFolder(name) : null;
}

function fileIn_(folder, name) {
  var it = folder.getFilesByName(name);
  return it.hasNext() ? it.next() : null;
}

function readJsonIn_(folder, name, fallback) {
  var f = fileIn_(folder, name);
  if (!f) return fallback;
  try {
    var parsed = JSON.parse(f.getBlob().getDataAsString());
    return (parsed === null || parsed === undefined) ? fallback : parsed;
  } catch (e) {
    return fallback;
  }
}

function writeJsonIn_(folder, name, obj) {
  var content = JSON.stringify(obj);
  var f = fileIn_(folder, name);
  if (f) { f.setContent(content); return f; }
  return folder.createFile(Utilities.newBlob(content, 'application/json', name));
}

function directoryFolder_(create) {
  return childFolder_(rootFolder_(), 'directory', create);
}

function membersFile_(create) {
  var dir = directoryFolder_(create);
  if (!dir) return null;
  var f = fileIn_(dir, 'members.json');
  if (f) return f;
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

function memberFolder_(email, create) {
  var membersRoot = childFolder_(rootFolder_(), 'members', create);
  if (!membersRoot) return null;
  return childFolder_(membersRoot, email, create);
}

function ensureMemberFolder_(email) {
  return memberFolder_(email, true);
}

function writeProfile_(folder, record) {
  writeJsonIn_(folder, 'profile.json', record);
}

function postFolder_(authorEmail, postId, create) {
  var folder = memberFolder_(authorEmail, create);
  if (!folder) return null;
  var postsRoot = childFolder_(folder, 'posts', create);
  if (!postsRoot) return null;
  return childFolder_(postsRoot, postId, create);
}

/* amigos */
function readFriends_(email) {
  var folder = memberFolder_(email, false);
  if (!folder) return [];
  var list = readJsonIn_(folder, 'friends.json', []);
  return Array.isArray(list) ? list : [];
}
function writeFriends_(email, list) {
  var folder = memberFolder_(email, true);
  writeJsonIn_(folder, 'friends.json', list);
}
function addFriend_(email, friend) {
  var list = readFriends_(email);
  if (list.indexOf(friend) < 0) { list.push(friend); writeFriends_(email, list); }
}

/* solicitudes en directory/requests/<id>.json */
function requestsFolder_(create) {
  var dir = directoryFolder_(create);
  if (!dir) return null;
  return childFolder_(dir, 'requests', create);
}
function readRequests_() {
  var folder = requestsFolder_(false);
  if (!folder) return [];
  var out = [];
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    try {
      var r = JSON.parse(f.getBlob().getDataAsString());
      if (r && r.id) out.push(r);
    } catch (e) {}
  }
  return out;
}
function readRequest_(id) {
  if (!id) return null;
  var folder = requestsFolder_(false);
  if (!folder) return null;
  var f = fileIn_(folder, id + '.json');
  if (!f) return null;
  try { return JSON.parse(f.getBlob().getDataAsString()); } catch (e) { return null; }
}
function writeRequest_(req) {
  var folder = requestsFolder_(true);
  writeJsonIn_(folder, req.id + '.json', req);
}
function deleteRequest_(id) {
  var folder = requestsFolder_(false);
  if (!folder) return;
  var f = fileIn_(folder, id + '.json');
  if (f) f.setTrashed(true);
}

/* ============================ medios ============================
 * Las fotos y notas de voz viajan como data URI (la app las produce
 * así) y se guardan como archivos de verdad en Drive. */
function dataUriToBlob_(dataUri, name) {
  var m = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(dataUri);
  if (!m) return Utilities.newBlob(dataUri, 'application/octet-stream', name);
  var type = m[1] || 'application/octet-stream';
  if (m[2]) {
    return Utilities.newBlob(Utilities.base64Decode(m[3]), type, name);
  }
  return Utilities.newBlob(decodeURIComponent(m[3]), type, name);
}
function blobToDataUri_(blob) {
  return 'data:' + (blob.getContentType() || 'application/octet-stream') +
    ';base64,' + Utilities.base64Encode(blob.getBytes());
}

/* ====================== prueba manual (editor) ======================
 * El dueño puede ejecutar esta función desde el editor de Apps Script
 * para comprobar que el portero tiene acceso a la carpeta raíz: debe
 * registrar en el log el nombre de la carpeta («Jared's Scrolling»),
 * el número de miembros y el de solicitudes pendientes. */
function setupCheck() {
  var root = rootFolder_();
  Logger.log('Carpeta raíz accesible: ' + root.getName() + ' (' + root.getId() + ')');
  var members = readMembers_();
  Logger.log('Miembros actuales en directory/members.json: ' + Object.keys(members).length);
  var pending = readRequests_().filter(function (r) { return r.status === 'pending'; });
  Logger.log('Solicitudes pendientes en directory/requests/: ' + pending.length);
  Logger.log('Portero v' + GATEKEEPER_VERSION + ' listo: acciones de red completas (directorio, amigos, posts, mensajes, álbumes, historias, avisos, admin, llamadas, bloqueo, ajustes).');
}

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
