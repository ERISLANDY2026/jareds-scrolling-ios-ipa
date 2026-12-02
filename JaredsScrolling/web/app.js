/* Jared's Scrolling — aplicación (núcleo web).
 * Habla SOLO con window.Drive (DriveAdapter). Sin frameworks.
 * Vistas: acceso + registro · feed (cronológico, con historias) ·
 * publicar (≤4 fotos, ≤500 caracteres, editable) · amigos · búsqueda
 * (nombre / @usuario / correo exacto) · mensajes/chat · perfil (propio
 * y ajeno, con privacidad aplicada) · álbum (privacidad por álbum y
 * por foto) · admin. Tema oscuro por defecto, claro a elección. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var ADMIN = window.JS_CONFIG.ADMIN_EMAIL;
  var REACTIONS = ["❤️", "😂", "😮", "👍", "😢"];
  var MAX_PHOTOS = 4, MAX_TEXT = 500;

  /* ============ set de iconos propio (v0.4) ============
   * Requisito del dueño (2026-11-29): «Todos los iconos y funciones
   * dentro de la app que se vean modernos y originales, no de bajo
   * costo como los actuales». Set SVG original de trazo consistente
   * (viewBox 24, trazo 1.8, extremos y esquinas redondeados,
   * currentColor) para navegación y acciones. Los emojis SOLO quedan
   * como contenido: las reacciones de posts/mensajes, nunca como
   * iconos de interfaz. */
  var ICONS = {
    home: '<path d="M4 11.2 12 4l8 7.2"/><path d="M6.2 9.8V20h11.6V9.8"/><path d="M10 20v-5h4v5"/>',
    plusCircle: '<circle cx="12" cy="12" r="8.6"/><path d="M12 8.4v7.2M8.4 12h7.2"/>',
    users: '<circle cx="9" cy="8.6" r="3.4"/><path d="M3.6 19.4c.7-3 2.8-4.5 5.4-4.5s4.7 1.5 5.4 4.5"/><path d="M15.6 5.7a3.4 3.4 0 0 1 0 6.1M17.9 15.2c1.4.7 2.3 2 2.7 4.2"/>',
    chat: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.4 0-2.8-.3-4-.9L3 20l.9-5.5A8.5 8.5 0 1 1 21 11.5z"/>',
    user: '<circle cx="12" cy="8.2" r="3.8"/><path d="M5 20.2c.9-3.6 3.6-5.4 7-5.4s6.1 1.8 7 5.4"/>',
    userPlus: '<circle cx="10" cy="8.2" r="3.4"/><path d="M4.5 19.6c.7-3.1 2.8-4.7 5.5-4.7 1 0 2 .2 2.8.6M18.5 8v6M15.5 11h6"/>',
    shield: '<path d="M12 3l7 2.6v5.2c0 4.6-3 8-7 10.2-4-2.2-7-5.6-7-10.2V5.6z"/><path d="M9.2 11.8l2 2 3.6-3.8"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    bell: '<path d="M6.2 16.8v-6A5.8 5.8 0 0 1 12 5a5.8 5.8 0 0 1 5.8 5.8v6l1.5 3.2H4.7z"/><path d="M10.2 20a1.9 1.9 0 0 0 3.6 0"/>',
    heart: '<path d="M12 20.3S4 15 4 9.9A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.9c0 5.1-8 10.4-8 10.4z"/>',
    comment: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H9l-5 4z"/>',
    send: '<path d="M20.5 3.5 10 14"/><path d="M20.5 3.5 13.8 20.5 10 14l-6.5-3.8z"/>',
    camera: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><circle cx="12" cy="13.5" r="3.4"/><path d="M8.5 7 10 4.5h4L15.5 7"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
    trash: '<path d="M4 6.5h16M9.5 6V4.5A1.5 1.5 0 0 1 11 3h2a1.5 1.5 0 0 1 1.5 1.5V6M6.5 6.5l1 13A1.5 1.5 0 0 0 9 21h6a1.5 1.5 0 0 0 1.5-1.5l1-13"/><path d="M10 10.5v6M14 10.5v6"/>',
    pencil: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 3.5V8h-4.5"/>',
    chevronLeft: '<path d="M14.5 5 8 12l6.5 7"/>',
    chevronRight: '<path d="M9.5 5 16 12l-6.5 7"/>',
    lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><circle cx="12" cy="15.2" r="1.4"/>',
    pin: '<path d="M12 21s-6.5-5.4-6.5-10.4A6.5 6.5 0 0 1 12 4a6.5 6.5 0 0 1 6.5 6.6C18.5 15.6 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.3"/>',
    folder: '<path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4l2 2.5h8A1.5 1.5 0 0 1 20.5 9v8.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
    image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17.5 9.5 12l3.5 3.5 2.8-2.8 4.7 4.8"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    article: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9.5h8M8 13h5.5"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3.5v2.6M12 17.9v2.6M3.5 12h2.6M17.9 12h2.6M6 6l1.8 1.8M16.2 16.2 18 18M18 6l-1.8 1.8M7.8 16.2 6 18"/>',
    phone: '<path d="M5.5 4h4l1.5 4.5L8.6 10a13 13 0 0 0 5.4 5.4l1.5-2.4L20 14.5v4A2 2 0 0 1 17.8 20.5C10 19.7 4.3 14 3.5 6.2A2 2 0 0 1 5.5 4z"/>',
    video: '<rect x="3" y="7" width="12.5" height="10" rx="2.5"/><path d="M15.5 10.8 20.5 7.5v9l-5-3.3"/>',
    phoneDown: '<g transform="rotate(135 12 12)"><path d="M5.5 4h4l1.5 4.5L8.6 10a13 13 0 0 0 5.4 5.4l1.5-2.4L20 14.5v4A2 2 0 0 1 17.8 20.5C10 19.7 4.3 14 3.5 6.2A2 2 0 0 1 5.5 4z"/></g>',
    micOff: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/><path d="M4.5 4.5l15 15"/>',
    videoOff: '<rect x="3" y="7" width="12.5" height="10" rx="2.5"/><path d="M15.5 10.8 20.5 7.5v9l-5-3.3"/><path d="M4 4l16 16"/>',
    speaker: '<path d="M4 10v4h3.5L12 18.5v-13L7.5 10z"/><path d="M15.5 9.5a3.6 3.6 0 0 1 0 5M18 7a7 7 0 0 1 0 10"/>',
    speakerOff: '<path d="M4 10v4h3.5L12 18.5v-13L7.5 10z"/><path d="M16 9.5l6 6M22 9.5l-6 6"/>',
    switchCam: '<path d="M4.5 9a8 8 0 0 1 14-2.2M19.5 15a8 8 0 0 1-14 2.2"/><path d="M18.8 3.4v3.6h-3.6M5.2 20.6V17h3.6"/>',
    bookmark: '<path d="M6.5 4h11v16l-5.5-3.8L6.5 20z"/>',
    gift: '<rect x="4" y="10" width="16" height="4"/><path d="M6 14v6.5h12V14M12 10v10.5M12 10a2.8 2.8 0 1 1 2.8-2.8c0 1.8-2.8 2.8-2.8 2.8zm0 0a2.8 2.8 0 1 0-2.8-2.8C9.2 8.2 12 10 12 10z"/>',
    ban: '<circle cx="12" cy="12" r="8.6"/><path d="M6 6l12 12"/>',
    download: '<path d="M12 4v10.5M7.5 11 12 15.5 16.5 11"/><path d="M4.5 19.5h15"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.7A1.7 1.7 0 0 0 5 19.7z"/><path d="M5 17.5V4.5M19 18H6.7A1.7 1.7 0 0 0 5 19.7V21h13.5"/>'
  };
  function icon(name) {
    return '<svg class="ic-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (ICONS[name] || "") + "</svg>";
  }

  var ME = null;          // miembro con sesión iniciada
  var LAST_VIEW = null;   // función que repinta la vista actual (feed, perfil…)
  var DIR = {};           // email -> miembro público (directorio)
  var MY_FRIENDS = {};    // email -> true (mis amigos; para la regla de comentar)
  var commentDraft = { postId: null, parentId: null, replyName: "", photo: null };

  /* ================= v0.9.4: estado de las funciones nuevas ======
   * MY_EXTRAS: mis datos propios (birthdate, guardados, listas de
   * chats, votos) tal como viven en MI documento de miembro; se
   * cargan al entrar y cada escritura los actualiza en sitio.
   * Ventanas de listas: FEED_LIMIT/MSGS_LIMIT crecen por trozos y
   * nunca encogen dentro de la sesión; CHAT_SHOWN acota la cabeza
   * del historial de cada chat (la cola siempre se pinta entera). */
  var MY_EXTRAS = null;
  var FEED_LIMIT = 15, MSGS_LIMIT = 25;
  var CHAT_SHOWN = {}, CHAT_MSGS = {}, CHAT_QUOTE = null, CHAT_JUMP_ID = null;
  var ARCHIVED_OPEN = false, SAVED_OPEN = false, CF_OPEN = false;
  var LP_SUPPRESS = false;

  /* Háptica sutil por el puente nativo (v0.9.4): un toque ligero al
   * dar like/reaccionar y al enviar. Sin carcasa (demo, navegador)
   * no hace nada; el ajuste del sistema manda porque lo sirve
   * UIImpactFeedbackGenerator en la carcasa. */
  function haptic(style) {
    try {
      if (window.__NativeBridge && window.__NativeBridge.available()) {
        window.__NativeBridge.call("haptic", { style: style || "light" }).catch(function () {});
      }
    } catch (e) {}
  }

  /* ---------- hojas inferiores (bottom sheets, v0.9.4) ----------
   * UNA hoja genérica reutilizable: velo + caja que sube desde
   * abajo (solo transform). Los botones de dentro usan el mismo
   * data-action de siempre; quien abre decide el contenido. */
  function openSheet(html) {
    var veil = $("#sheet-veil"), box = $("#sheet-box");
    if (!veil || !box) return;
    box.innerHTML = html;
    veil.classList.add("show");
  }
  function closeSheet() {
    var veil = $("#sheet-veil");
    if (veil) veil.classList.remove("show");
  }
  function sheetRow(action, attrs, iconName, label) {
    return '<button class="sheet-row" data-action="' + action + '"' + (attrs || "") + ">" +
      (iconName ? icon(iconName) : "") + "<span>" + esc(label) + "</span></button>";
  }

  /* ---------- borradores persistidos (v0.9.4) ----------
   * El TEXTO que escribo en un chat o en un comentario se guarda
   * por conversación/post en localStorage al teclear y se restaura
   * SOLO al abrir la caja (nunca se repinta encima de quien
   * escribe: el escudo de cajas de la v0.9.2 sigue mandando). Al
   * enviar, el borrador se borra. La foto/respuesta de un
   * comentario siguen en memoria como hasta hoy. */
  function draftKey(kind, id) { return "js_draft94_" + kind + "_" + (ME ? ME.email : "") + "_" + id; }
  function draftGet(kind, id) {
    try { return localStorage.getItem(draftKey(kind, id)) || ""; } catch (e) { return ""; }
  }
  function draftSet(kind, id, value) {
    try {
      if (value) localStorage.setItem(draftKey(kind, id), value);
      else localStorage.removeItem(draftKey(kind, id));
    } catch (e) {}
  }
  document.addEventListener("input", function (e) {
    var el = e.target;
    if (!ME || !el || !el.getAttribute) return;
    var tid = el.getAttribute("data-testid");
    if (tid === "chat-input" && CHAT_OPEN) draftSet("chat", CHAT_OPEN, el.value);
    else if (tid === "comment-input") {
      var card = el.closest ? el.closest("[data-post-id]") : null;
      if (card) draftSet("comment", card.getAttribute("data-post-id"), el.value);
    }
  }, true);

  /* ---------- mantener presionado (v0.9.4) ----------
   * Burbuja de mensaje → hoja con «Responder» (citar). Fila de
   * conversación → hoja con fijar/archivar. El clic que sigue a un
   * long-press se traga (LP_SUPPRESS) para no abrir el chat ni
   * disparar lo que haya bajo el dedo. En escritorio, el menú
   * contextual (clic derecho) abre la misma hoja. */
  var lpTimer = null, lpX = 0, lpY = 0;
  function lpTarget(el) {
    if (!el || !el.closest) return null;
    var b = el.closest(".bubble[data-msg-id]");
    if (b) return { kind: "msg", id: b.getAttribute("data-msg-id") };
    var row = el.closest('[data-testid="conversation"]');
    if (row) return { kind: "conv", id: row.getAttribute("data-email") };
    /* build 15: mantener presionado «Tu historia» = elegir
     * audiencia (el toque corto publica para amigos, como siempre). */
    var sa = el.closest('[data-testid="story-add"]');
    if (sa) return { kind: "storyadd", id: null };
    return null;
  }
  function lpOpen(target, el) {
    if (!target) return;
    /* El clic sintético que sigue al gesto cae SOBRE el elemento
     * presionado: solo ese se traga, y una sola vez. Los toques en
     * la hoja (otros elementos, milisegundos después) jamás. */
    LP_SUPPRESS = el || true;
    setTimeout(function () { if (LP_SUPPRESS === (el || true)) LP_SUPPRESS = false; }, 1500);
    if (target.kind === "msg") openMsgSheet(target.id);
    else if (target.kind === "storyadd") openStoryAudienceSheet();
    else openConvSheet(target.id);
  }
  function lpElement(target, e) {
    if (target.kind === "msg") return e.target.closest(".bubble[data-msg-id]");
    if (target.kind === "storyadd") return e.target.closest('[data-testid="story-add"]');
    return e.target.closest('[data-testid="conversation"]');
  }
  document.addEventListener("pointerdown", function (e) {
    if (!ME) return;
    var target = lpTarget(e.target);
    if (!target) return;
    lpX = e.clientX; lpY = e.clientY;
    if (lpTimer) clearTimeout(lpTimer);
    var el = lpElement(target, e);
    lpTimer = setTimeout(function () { lpTimer = null; lpOpen(target, el); }, 480);
  }, true);
  document.addEventListener("pointermove", function (e) {
    if (lpTimer && (Math.abs(e.clientX - lpX) > 10 || Math.abs(e.clientY - lpY) > 10)) {
      clearTimeout(lpTimer); lpTimer = null;
    }
  }, true);
  ["pointerup", "pointercancel"].forEach(function (evName) {
    document.addEventListener(evName, function () {
      if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; }
    }, true);
  });
  document.addEventListener("contextmenu", function (e) {
    if (!ME) return;
    var target = lpTarget(e.target);
    if (target) {
      e.preventDefault();
      lpOpen(target, lpElement(target, e));
    }
  });
  function openMsgSheet(msgId) {
    var msg = (CHAT_MSGS[CHAT_OPEN] || []).filter(function (x) { return x.id === msgId; })[0];
    if (!msg) return;
    var m = memberOf(msg.from);
    var preview = msg.text ? msg.text.slice(0, 90) : (msg.photo ? t("photoMsg") : (msg.audio ? t("voiceMsg") : ""));
    /* build 15: la fila de reacciones abre la hoja — tocar un
     * emoji reacciona (o quita mi reacción) sin salir del gesto. */
    var myR = msg.reactions || {};
    var reactRow = '<div class="sheet-reactions" data-testid="msg-react-row">' + REACTIONS.map(function (e) {
      var on = (myR[e] || []).indexOf(ME.email) >= 0;
      return '<button class="sheet-react' + (on ? " on" : "") + '" data-action="msg-react" data-msg-id="' + esc(msgId) + '" data-emoji="' + e + '">' + e + "</button>";
    }).join("") + "</div>";
    openSheet(reactRow +
      '<div class="sheet-preview"><b>' + esc(m.name) + "</b><span>" + esc(preview) + "</span></div>" +
      sheetRow("msg-reply", ' data-msg-id="' + esc(msgId) + '"', "comment", t("reply")) +
      sheetRow("sheet-close", "", null, t("cancel")));
  }
  /* build 15: hoja de AUDIENCIA al mantener presionado «Tu
   * historia» — el toque normal sigue publicando para amigos,
   * como siempre; aquí se elige publicar SOLO para mejores
   * amigos (o editar la lista) antes de elegir la foto. */
  function openStoryAudienceSheet() {
    var n = (MY_EXTRAS && MY_EXTRAS.closeFriends) ? MY_EXTRAS.closeFriends.length : 0;
    openSheet('<div class="sheet-preview"><b>' + esc(t("yourStory")) + "</b><span>" + esc(t("whoCanSee")) + "</span></div>" +
      sheetRow("story-aud-friends", "", "users", t("audienceFriends")) +
      sheetRow("story-aud-close", "", "heart", t("audienceClose") + " (" + n + ")") +
      sheetRow("close-friends-open", "", "pencil", t("editCloseFriends")) +
      sheetRow("sheet-close", "", null, t("cancel")));
  }
  function openConvSheet(email) {
    if (!email || !MY_EXTRAS) return;
    var lists = MY_EXTRAS.chatLists || { pinned: [], archived: [] };
    var pinned = lists.pinned.indexOf(email) >= 0;
    var archived = lists.archived.indexOf(email) >= 0;
    var m = memberOf(email);
    openSheet('<div class="sheet-preview"><b>' + esc(m.name) + "</b><span>" + esc(email) + "</span></div>" +
      sheetRow(pinned ? "conv-unpin" : "conv-pin", ' data-email="' + esc(email) + '"', "pin", t(pinned ? "unpinChat" : "pinChat")) +
      sheetRow(archived ? "conv-unarchive" : "conv-archive", ' data-email="' + esc(email) + '"', "folder", t(archived ? "unarchiveChat" : "archiveChat")) +
      sheetRow("sheet-close", "", null, t("cancel")));
  }

  /* ---------- tirar para actualizar (v0.9.4) ----------
   * Gesto en el feed y en Mensajes estando arriba del todo: el
   * indicador violeta baja con el dedo y, si pasa el umbral, al
   * soltar se refresca la vista por su camino normal (firmas y
   * parcheo: si nada cambió, nada se reconstruye). */
  var ptrY0 = 0, ptrPull = 0;
  function ptrShow(dy, armed) {
    var ind = $("#ptr-ind");
    if (!ind) return;
    ind.style.transform = "translate(-50%," + Math.round(dy - 64) + "px)";
    ind.classList.toggle("armed", !!armed);
    ind.classList.add("show");
  }
  function ptrHide() {
    var ind = $("#ptr-ind");
    if (!ind) return;
    ind.classList.remove("show", "armed");
    ind.style.transform = "translate(-50%,-64px)";
  }
  document.addEventListener("touchstart", function (e) {
    ptrY0 = e.touches && e.touches[0] ? e.touches[0].clientY : 0;
    ptrPull = 0;
  }, { passive: true });
  document.addEventListener("touchmove", function (e) {
    if (!ME || NAV.length || CHAT_OPEN) return;
    if (TAB !== "feed" && TAB !== "messages") return;
    if ((window.scrollY || 0) > 0 || !e.touches || !e.touches[0]) return;
    var dy = e.touches[0].clientY - ptrY0;
    if (dy > 18) { ptrPull = dy; ptrShow(Math.min(dy, 96), dy > 72); }
  }, { passive: true });
  document.addEventListener("touchend", function () {
    if (ptrPull > 72) {
      ptrHide();
      if (TAB === "feed") renderFeed();
      else if (TAB === "messages") renderMessages();
    } else if (ptrPull > 0) ptrHide();
    ptrPull = 0;
  });
  var TAB = "feed";       // pestaña actual
  var NAV = [];           // pila de «atrás» para pantallas superpuestas
  var OPEN_COMMENTS = {}; // postId -> true si los comentarios están abiertos
  var EDIT_POST_ID = null;
  /* v0.5 — tiempo real: qué está abierto (para repintar solo eso
   * cuando llega algo por los listeners) y la grabación de voz. */
  var CHAT_OPEN = null;   // correo del chat abierto (o null)
  var NOTIF_OPEN = false; // vista de avisos abierta
  var POST_CACHE = {};    // postId -> post (para abrir la foto original)
  var MSG_MEDIA = {};     // v0.8: msgId -> media (video de un mensaje)
  var REEL_CACHE = {};    // v0.8: reelId -> reel
  var OPEN_REEL_COMMENTS = {};
  var ALBUM_VIEW = null;  // v0.8: álbum en pantalla {owner, album}
  var VOICE_REC = null;   // {other, startedAt, timer} grabando, o null
  var presenceTimer = null;
  /* v0.6 — pase de velocidad, presencia, llamadas y Ajustes:
   * PENDING_POSTS: mis posts aún en vuelo (pintado optimista);
   * FRIENDS_LIST / REQ_CACHE: últimas listas conocidas para pintar
   * Amigos/Mensajes al instante; CALL: la llamada en curso. */
  var PENDING_POSTS = [];
  var FRIENDS_LIST = [];
  var REQ_CACHE = [];
  var CALL = null;
  /* v0.7 — acceso nuevo: estado de la pantalla de desbloqueo
   * (LOCK: {member, vault, pin, mode}), del rescate de credenciales
   * (RECOVER: {email, step}) y de la tarjeta de Acceso en Ajustes
   * (ACCESS_STATE: {vault} cacheado como BLOCKED_CACHE). */
  var LOCK = null;
  var RECOVER = { email: null, step: 1 };
  var ACCESS_STATE = null;
  /* El usuario ya tocó la pantalla de acceso (abrió el rescate, el
   * desbloqueo o envió el formulario): la continuación tardía del
   * arranque NO puede secuestrarla (p. ej. abriendo el registro con
   * el perfil que el propio rescate acaba de verificar). */
  var ACCESS_TOUCHED = false;
  var presenceUiTimer = null;
  var publishDraft = { photos: [], albumId: null, pollOn: false, pollOptions: ["", ""] };
  var registerDraft = { photo: null };
  var fileCb = null;

  /* ---------------- utilidades ---------------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function memberOf(email) {
    if (ME && email === ME.email) return ME;
    return DIR[email] || { email: email, name: email, username: "", photo: window.JS_AVATAR("?", 262), phrase: "" };
  }
  function knownUsername(u) {
    u = (u || "").toLowerCase();
    if (ME && (ME.username || "") === u) return true;
    return Object.keys(DIR).some(function (e) { return (DIR[e].username || "") === u; });
  }
  /* Texto enriquecido de las publicaciones (Batería 2 nº 12/15):
   * #hashtags, @menciones a miembros de la red y enlaces tocables.
   * Se escapa primero y se enriquece después, en una sola pasada. */
  function richText(text) {
    var safe = esc(text);
    return safe.replace(/(https?:\/\/[^\s<]+)|#([\p{L}\p{N}_]+)|@([a-z0-9_.]+)/giu, function (m, url, tag, user) {
      if (url) return '<a href="' + url + '" target="_blank" rel="noopener">' + url + "</a>";
      if (tag) return '<span class="tag">#' + tag + "</span>";
      if (user && knownUsername(user)) return '<span class="mention">@' + user + "</span>";
      return m;
    });
  }
  function relTime(ts) {
    var diff = Date.now() - ts;
    if (diff < 60e3) return t("justNow");
    if (diff < 3600e3) return t("minutesAgo", { n: Math.floor(diff / 60e3) });
    if (diff < 24 * 3600e3) return t("hoursAgo", { n: Math.floor(diff / 3600e3) });
    if (diff < 48 * 3600e3) return t("yesterday");
    return t("daysAgo", { n: Math.floor(diff / (24 * 3600e3)) });
  }
  var toastTimer = null;
  function toast(msg) {
    var el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2200);
  }
  /* v0.9.4 build 19 (A12 de la auditoría completa) — NINGÚN error
   * en crudo llega al usuario: los códigos internos (GK_*,
   * PERMISSION_DENIED, textos del SDK…) se traducen a un mensaje
   * humano según su clase; el detalle técnico queda en consola
   * para diagnóstico. Antes varias acciones enseñaban el
   * err.message tal cual: el usuario veía el código en crudo. */
  function humanError(err) {
    var code = String((err && (err.code || err.message)) || err || "");
    try { console.warn("[js] error:", code); } catch (e) {}
    if (/GK_OFFLINE|NETWORK|Failed to fetch|Load failed|ERR_INTERNET|offline/i.test(code)) return t("errNoConnection");
    if (/NOT_FRIENDS/.test(code)) return t("errNotFriends");
    if (/BLOCKED/.test(code)) return t("errBlocked");
    if (/MEMBER_NOT_FOUND|NOT_FOUND|GK_NO_MEMBER/.test(code)) return t("errMemberGone");
    if (/TOO_LARGE|PAYLOAD|413|VIDEO_TOO_LONG|PHOTO_TOO/.test(code)) return t("errPhotoTooBig");
    if (/DRIVE_DENIED|PERMISSION_DENIED|permission-denied/.test(code)) return t("errDriveDenied");
    if (/UPLOAD|DRIVE_/.test(code)) return t("errUploadFailed");
    return t("errGeneric");
  }
  function confirmModal(text) {
    return new Promise(function (resolve) {
      $("#modal-text").textContent = text;
      $("#modal-veil").classList.add("show");
      $("#modal-yes").onclick = function () { $("#modal-veil").classList.remove("show"); resolve(true); };
      $("#modal-no").onclick = function () { $("#modal-veil").classList.remove("show"); resolve(false); };
    });
  }
  /* v0.9: crea el <video> de un medio ya resuelto (post, reel o
   * mensaje) y lo pone en el lugar del marcador `el`. Si la src es
   * jsstream:// (streaming nativo por rangos), el elemento lleva un
   * onerror que reintenta UNA vez por el camino Blob de siempre:
   * marca el fileId como «sin streaming» en el adaptador (para que
   * resolveMediaSrc no vuelva a entregar la URL jsstream de ese
   * archivo) y cambia la src por la de fetchDriveFile. Si el Blob
   * también falla, se avisa como antes. */
  function swapForVideo(el, opts) {
    var v = document.createElement("video");
    v.className = opts.className;
    if (opts.testId) v.setAttribute("data-testid", opts.testId);
    v.controls = true;
    v.autoplay = true;
    v.playsInline = true;
    if (opts.loop) v.loop = true;
    if (opts.poster) v.poster = opts.poster;
    var src = opts.src || "";
    if (src.indexOf("jsstream://") === 0 && opts.fileId) {
      v.onerror = function () {
        v.onerror = null;
        if (Drive.disableStreaming) Drive.disableStreaming(opts.fileId);
        Drive.fetchDriveFile(opts.owner, opts.fileId).then(function (blobSrc) {
          if (!blobSrc) { toast(t("videoUnavailable")); return; }
          v.src = blobSrc;
          var p = null;
          try { p = v.play(); } catch (e) {}
          if (p && p.catch) p.catch(function () {});
        }).catch(function () { toast(t("videoUnavailable")); });
      };
    }
    v.src = src;
    el.parentNode.replaceChild(v, el);
    return v;
  }
  /* ============ v0.9.2 (Frente 4): reproductor de reels ============
   * Sobre el <video> de swapForVideo se monta la capa del reel:
   * barra de progreso con tiempo transcurrido/restante, botón de
   * silencio con estado RECORDADO (localStorage, entre reels y
   * entre aperturas), doble toque = like con su corazón, y UN SOLO
   * reproductor activo: al sonar uno, los demás se pausan; al
   * salir un reel de la pantalla (scroll), se pausa solo. */
  var REEL_VIDEOS = {};   // reelId -> <video> vivo
  var reelObserver = null;
  function reelsMuted() {
    try { return localStorage.getItem("js_reels_muted") === "1"; } catch (e) { return false; }
  }
  function setReelsMuted(m) {
    try { localStorage.setItem("js_reels_muted", m ? "1" : "0"); } catch (e) {}
    Object.keys(REEL_VIDEOS).forEach(function (id) {
      var v = REEL_VIDEOS[id];
      if (v) v.muted = m;
    });
    $$('[data-testid="reel-mute"]').forEach(function (b) {
      b.innerHTML = icon(m ? "speakerOff" : "speaker");
    });
  }
  function fmtClock(s) {
    s = Math.max(0, Math.round(s || 0));
    return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
  }
  function flipReelChipLocal(reelId, emoji) {
    var card = $("#content").querySelector('[data-testid="reel"][data-reel-id="' + reelId + '"]');
    if (!card) return;
    var btn = emoji ? card.querySelector('[data-action="reel-react"][data-emoji="' + emoji + '"]')
                    : card.querySelector('[data-action="reel-like"]');
    if (!btn) return;
    var on = !btn.classList.contains("on");
    var span = btn.querySelector(".n");
    var n = span ? (parseInt(span.textContent || "0", 10) || 0) : 0;
    setChip(btn, on, Math.max(0, n + (on ? 1 : -1)),
            { always: !emoji, testId: emoji ? undefined : "reel-like-count", emoji: emoji || undefined });
  }
  function swapForReelVideo(el, reel, src) {
    var v = swapForVideo(el, { className: "reel-video-el", testId: "reel-video", src: src,
                               loop: true, poster: reel.coverThumb || "",
                               owner: reel.author, fileId: reel.fileId });
    v.controls = false;
    v.muted = reelsMuted();
    v.setAttribute("data-reel-id", reel.id);
    var wrap = document.createElement("div");
    wrap.className = "reel-player";
    wrap.setAttribute("data-testid", "reel-player");
    wrap.setAttribute("data-reel-id", reel.id);
    v.parentNode.replaceChild(wrap, v);
    wrap.appendChild(v);
    var heart = document.createElement("div");
    heart.className = "reel-heart";
    heart.setAttribute("data-testid", "reel-heart");
    heart.innerHTML = icon("heart");
    wrap.appendChild(heart);
    var bar = document.createElement("div");
    bar.className = "reel-bar";
    bar.innerHTML = '<div class="reel-progress" data-testid="reel-progress"><div class="reel-progress-fill"></div></div>' +
      '<span class="reel-time" data-testid="reel-time">0:00 / -' + fmtClock(reel.duration || 0) + "</span>" +
      '<button class="reel-mute" data-action="reel-mute" data-testid="reel-mute" data-reel-id="' + reel.id + '">' +
      icon(reelsMuted() ? "speakerOff" : "speaker") + "</button>";
    wrap.appendChild(bar);
    REEL_VIDEOS[reel.id] = v;
    /* Un solo reproductor activo: al sonar este, los demás paran. */
    v.addEventListener("play", function () {
      Object.keys(REEL_VIDEOS).forEach(function (id) {
        var o = REEL_VIDEOS[id];
        if (o && o !== v && !o.paused) { try { o.pause(); } catch (e) {} }
      });
    });
    v.addEventListener("timeupdate", function () {
      var dur = v.duration || reel.duration || 0;
      var cur = v.currentTime || 0;
      var fill = bar.querySelector(".reel-progress-fill");
      if (fill && dur > 0) fill.style.width = Math.min(100, (cur / dur) * 100) + "%";
      var lab = bar.querySelector(".reel-time");
      if (lab) lab.textContent = fmtClock(cur) + " / -" + fmtClock(Math.max(0, dur - cur));
    });
    /* Doble toque sobre el video = like, con su corazón visible. */
    v.addEventListener("dblclick", function () { reelDoubleTap(reel.id, wrap); });
    /* Al hacer scroll y salir de la pantalla, el reel se pausa. */
    if (window.IntersectionObserver) {
      if (!reelObserver) {
        reelObserver = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) return;
            var vid = en.target.querySelector("video");
            if (vid && !vid.paused) { try { vid.pause(); } catch (e) {} }
          });
        }, { threshold: 0.25 });
      }
      reelObserver.observe(wrap);
    }
    return v;
  }
  function reelDoubleTap(reelId, wrap) {
    var heart = wrap.querySelector(".reel-heart");
    if (heart) {
      heart.classList.remove("show");
      void heart.offsetWidth;
      heart.classList.add("show");
    }
    var r = freshReel(reelId) || REEL_CACHE[reelId];
    if (r && (r.likes || []).indexOf(ME.email) < 0) {
      flipReelChipLocal(reelId, null);
      Drive.toggleLikeReel(ME.email, reelId).then(function () {
        var f = freshReel(reelId); if (f) syncReelChips(f);
      }, function () {
        var f2 = freshReel(reelId); if (f2) syncReelChips(f2);
      });
    }
  }
  function pickPhoto(cb) { fileCb = cb; $("#filePicker").click(); }
  /* v0.8: selector de video + sonda (duración y portada). Devuelve
   * {dataUri, duration, sizeBytes, poster} o rechaza con el código
   * de tope (VIDEO_TOO_LONG / VIDEO_TOO_BIG) según los topes que el
   * llamante pase en caps {maxSec, maxBytes}. */
  /* Topes por superficie. v0.9.2 (Frente 4): el reel sube a
   * 90 s / 50 MB (antes 60 s / 25 MB de la v0.8) — el mismo tope
   * vive en el editor nativo y en su preset de exportación. */
  var VIDEO_CAPS = { post: { maxSec: 180, maxBytes: 100 * 1024 * 1024 },
                     msg: { maxSec: 120, maxBytes: 50 * 1024 * 1024 },
                     reel: { maxSec: 90, maxBytes: 50 * 1024 * 1024 } };
  var videoCb = null;
  function pickVideo(caps, cb) { videoCb = { caps: caps, cb: cb }; var p = $("#videoPicker"); if (p) p.click(); }
  $("#videoPicker").addEventListener("change", function () {
    var f = this.files && this.files[0];
    var job = videoCb; videoCb = null; this.value = "";
    if (!f || !job) return;
    if (f.size > job.caps.maxBytes) { toast(t("videoTooBig")); return; }
    var url = URL.createObjectURL(f);
    var v = document.createElement("video");
    v.preload = "metadata"; v.muted = true; v.playsInline = true;
    v.onloadedmetadata = function () {
      var dur = v.duration || 0;
      if (dur > job.caps.maxSec + 0.5) { URL.revokeObjectURL(url); toast(t("videoTooLong")); return; }
      v.currentTime = Math.min(0.6, Math.max(0, dur / 2));
    };
    v.onseeked = function () {
      var poster = null;
      try {
        var cv = document.createElement("canvas");
        cv.width = v.videoWidth || 360; cv.height = v.videoHeight || 640;
        cv.getContext("2d").drawImage(v, 0, 0, cv.width, cv.height);
        poster = cv.toDataURL("image/jpeg", 0.7);
      } catch (e) {}
      var rd = new FileReader();
      rd.onload = function () {
        URL.revokeObjectURL(url);
        job.cb({ dataUri: rd.result, duration: Math.round(dur0(v)), sizeBytes: f.size, poster: poster });
      };
      rd.readAsDataURL(f);
      function dur0(vv) { return vv.duration || 0; }
    };
    v.onerror = function () { URL.revokeObjectURL(url); toast(t("videoUnavailable")); };
    v.src = url;
  });
  /* Nota de voz: se adjunta un archivo de audio (la grabación dentro
   * de la propia vista web no se promete: en WKWebView no es fiable;
   * el adjunto sí viaja y se reproduce en el chat). */
  var audioCb = null;
  function pickAudio(cb) { audioCb = cb; var p = $("#audioPicker"); if (p) p.click(); }
  $("#audioPicker").addEventListener("change", function () {
    var f = this.files && this.files[0];
    var cb = audioCb; audioCb = null; this.value = "";
    if (!f || !cb) return;
    var rd = new FileReader();
    rd.onload = function () { cb(rd.result); };
    rd.readAsDataURL(f);
  });
  $("#filePicker").addEventListener("change", function () {
    var f = this.files && this.files[0];
    var cb = fileCb; fileCb = null; this.value = "";
    if (!f || !cb) return;
    var url = URL.createObjectURL(f);
    var img = new Image();
    img.onload = function () {
      /* En el DEMO la foto se reduce para que quepa en el almacenamiento
       * local del aparato; en la red real (Drive) se guarda en calidad
       * original, como decidió el dueño (Batería 2 nº 52). */
      var max = 1000, w = img.width, h = img.height;
      var scale = Math.min(1, max / Math.max(w, h));
      var cv = document.createElement("canvas");
      cv.width = Math.round(w * scale); cv.height = Math.round(h * scale);
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      cb(cv.toDataURL("image/jpeg", 0.85));
    };
    img.src = url;
  });

  /* ---------------- tema (nº 50: oscuro de fábrica, claro a elección) -- */
  function applyTheme(name) {
    var theme = name === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", theme);
    try { localStorage.setItem("js_theme", theme); } catch (e) {}
  }
  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") || "dark";
  }

  /* ---------------- acceso y registro ---------------- */
  function applyStatic() {
    $$("[data-i18n]").forEach(function (el) { el.textContent = t(el.getAttribute("data-i18n")); });
    $("#modal-no").textContent = t("cancel");
    $("#modal-yes").textContent = t("deleteBtn");
    var ls = $("#access-lang");
    ls.innerHTML = ["es", "en"].map(function (l) {
      return '<button data-action="lang-set" data-lang="' + l + '" class="' +
        (I18N.lang === l ? "active" : "") + '">' + l.toUpperCase() + "</button>";
    }).join("");
    var demo = $("#access-demo");
    if (window.JS_IS_DEMO) {
      demo.innerHTML = '<span class="badge-demo">' + esc(t("demoBadge")) + "</span>" +
        '<p class="demo-note">' + esc(t("demoNote")) + "</p>";
    } else { demo.innerHTML = ""; }
  }
  function showIdentities() {
    Drive.demoIdentities().then(function (list) {
      var box = $("#identity-box");
      box.style.display = "block";
      box.innerHTML = "<h3>" + esc(t("chooseIdentity")) + "</h3>" + list.map(function (m) {
        var tag = m.email === ADMIN ? '<span class="tag-admin">' + esc(t("demoAdminNote")) + "</span>" : "";
        return '<button class="identity" data-action="identity" data-email="' + esc(m.email) + '" data-testid="identity">' +
          '<img src="' + m.photo + '" alt=""><span><span class="nm">' + esc(m.name) + "</span><br>" +
          '<span class="em">' + esc(m.email) + (m.username ? " · @" + esc(m.username) : "") + "</span></span>" + tag + "</button>";
      }).join("") +
      /* Solo en el DEMO: crear una cuenta de ejemplo desde el selector
       * de identidades. En la app real NO hay camino de «crear cuenta»:
       * se entra con Google y el registro sale solo la primera vez. */
      '<button class="identity" data-action="register-open" data-testid="register-open">' +
      '<span style="width:44px;display:flex;align-items:center;justify-content:center;color:var(--accent)">' + icon("plusCircle") + '</span><span><span class="nm">' +
      esc(t("createDemoAccount")) + "</span></span></button>";
    });
  }
  /* Arreglo build 16 (nota c): la bolita violeta girando es EL
   * indicador de carga del acceso: se enciende al empezar
   * cualquier camino de entrada (Google, contraseña, recordado,
   * restauración de sesión del arranque) y se apaga al entrar,
   * al fallar o al llegar a otra pantalla (registro/bloqueo). */
  function loginBusy(on) {
    var o = $("#login-orb");
    if (o) o.hidden = !on;
  }
  /* ---------------- puerta real: Entrar con Google ----------------
   * Un solo botón (Batería 1): la carcasa abre la página oficial de
   * Google y devuelve el perfil verificado. Si ese correo ya es
   * miembro → directo al feed. Si es su primera vez → formulario de
   * registro (Batería 2) precargado con lo que trae Google. */
  function googleSignInFlow() {
    var btn = $("#btn-signin");
    if (btn.disabled) return;
    btn.disabled = true;
    loginBusy(true);
    toast(t("signingIn"));
    Drive.googleSignIn().then(function (profile) {
      btn.disabled = false;
      afterGoogleAuth(profile);
    }).catch(function (err) {
      btn.disabled = false;
      loginBusy(false);
      var code = String(err && err.message || "");
      toast(code.indexOf("CANCEL") >= 0 ? t("signInCancelled") : t("signInError"));
    });
  }
  function afterGoogleAuth(profile) {
    Drive.getMember(profile.email).then(function (m) {
      if (m && !m.expelled) { ME = m; enterApp(); maybeOfferAccessSetup(); return; }
      if (m && m.expelled) { loginBusy(false); toast(t("genericError")); return; }
      openRegistration(profile);
    }).catch(function () { openRegistration(profile); });
  }
  /* ================= v0.7: acceso nuevo =================
   * MIGRACIÓN (orden del dueño): un miembro que YA existe (su Gmail
   * está registrado) NUNCA recibe una cuenta nueva ni duplicada: se
   * le empareja por su correo y, una sola vez, se le ofrece fijar su
   * contraseña de la red (su @usuario no cambia) y, si quiere,
   * Face ID / PIN / entrada automática. Su cuenta, perfil, amigos,
   * posts, álbumes y mensajes quedan intactos: solo se AÑADE la
   * credencial. La oferta se marca en este aparato para no repetirla;
   * la tarjeta de Acceso en Ajustes queda siempre disponible. */
  var LS_V07_OFFERED = "js_v07_access_offered";
  function maybeOfferAccessSetup() {
    if (!ME || ME.hasPassword) return;
    var offered = false;
    try { offered = !!localStorage.getItem(LS_V07_OFFERED); } catch (e) {}
    if (offered) return;
    showAccessSetup();
  }
  function markAccessOffered() {
    try { localStorage.setItem(LS_V07_OFFERED, "1"); } catch (e) {}
  }
  function showAccessSetup() {
    if (document.getElementById("access-setup-overlay")) return;
    var ov = document.createElement("div");
    ov.id = "access-setup-overlay";
    ov.setAttribute("style", "position:fixed;inset:0;z-index:60;background:rgba(5,6,12,.72);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:26px 16px;");
    ov.innerHTML =
      '<div class="card" style="max-width:400px;width:100%">' +
      "<h3>" + esc(t("completeAccessTitle")) + "</h3>" +
      '<p class="demo-note" style="margin:0 0 12px;text-align:left">' + esc(t("completeAccessExplain")) + "</p>" +
      '<div class="form-error" id="setup-error" data-testid="setup-error"></div>' +
      '<div class="field"><label>' + esc(t("networkPassword")) + '</label><input type="password" data-testid="setup-pass" autocomplete="new-password">' +
      '<div class="char-count" style="text-align:left">' + esc(t("passwordHint")) + "</div></div>" +
      '<div class="field"><label>' + esc(t("confirmPassword")) + '</label><input type="password" data-testid="setup-pass2" autocomplete="new-password"></div>' +
      '<div class="field"><label>' + esc(t("pinCode")) + " · " + esc(t("pinChoose")) + '</label><input type="password" inputmode="numeric" data-testid="setup-pin" placeholder="PIN (opcional)"></div>' +
      '<div class="field"><label>' + esc(t("pinConfirm")) + '</label><input type="password" inputmode="numeric" data-testid="setup-pin2"></div>' +
      '<label class="check-row"><input type="checkbox" data-testid="setup-faceid"> ' + esc(t("faceId")) + "</label>" +
      '<label class="check-row"><input type="checkbox" data-testid="setup-remember"> ' + esc(t("rememberMe")) + "</label>" +
      '<label class="check-row"><input type="checkbox" data-testid="setup-auto"> ' + esc(t("autoEnter")) + "</label>" +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn" data-action="access-setup-submit" data-testid="setup-submit">' + esc(t("setPasswordBtn")) + "</button>" +
      '<button class="btn ghost" data-action="access-setup-skip" data-testid="setup-skip">' + esc(t("notNow")) + "</button></div></div>";
    document.body.appendChild(ov);
  }
  function closeAccessSetup() {
    var ov = document.getElementById("access-setup-overlay");
    if (ov) ov.remove();
    markAccessOffered();
  }
  function setupError(msg) {
    var e = $("#setup-error");
    if (!e) return;
    e.textContent = msg || "";
    e.classList.toggle("show", !!msg);
  }
  function submitAccessSetup() {
    var pw = ($("[data-testid='setup-pass']").value || "");
    var pw2 = ($("[data-testid='setup-pass2']").value || "");
    if (pw.length < 6) { setupError(t("passwordTooShort")); return; }
    if (pw !== pw2) { setupError(t("passwordMismatch")); return; }
    var pin = ($("[data-testid='setup-pin']").value || "").trim();
    var pin2 = ($("[data-testid='setup-pin2']").value || "").trim();
    if (pin && !/^(\d{4}|\d{6})$/.test(pin)) { setupError(t("pinChoose")); return; }
    if (pin && pin !== pin2) { setupError(t("passwordMismatch")); return; }
    var wantFace = $("[data-testid='setup-faceid']").checked;
    var wantRemember = $("[data-testid='setup-remember']").checked;
    var wantAuto = $("[data-testid='setup-auto']").checked;
    Drive.setPassword(ME.email, pw).then(function (updated) {
      if (updated) ME = updated; else ME.hasPassword = true;
      var chain = Promise.resolve(true);
      if (pin) chain = chain.then(function () { return Drive.vaultSetPin(pin); });
      if (wantFace) chain = chain.then(function () {
        return Drive.vaultSetFaceId(true).then(function (r) {
          if (r && r.ok === false) toast(t("biometryUnavailable"));
        }).catch(function () { toast(t("biometryUnavailable")); });
      });
      if (wantRemember || wantAuto) chain = chain.then(function () {
        return Drive.vaultSetRemembered(ME.username || ME.email, pw, wantAuto);
      });
      return chain;
    }).then(function () {
      closeAccessSetup();
      ACCESS_STATE = null;
      toast(t("accessSavedOk"));
    }).catch(function (err) {
      var code = String(err && err.message || "");
      setupError(code === "PASSWORD_TOO_SHORT" ? t("passwordTooShort") : t("genericError"));
    });
  }
  /* ---------- entrada con usuario + contraseña ---------- */
  function loginError(msg) {
    loginBusy(false);
    var e = $("#login-error");
    if (!e) return;
    e.textContent = msg || "";
    e.classList.toggle("show", !!msg);
  }
  function loginErrorFor(code) {
    if (code === "NO_PASSWORD_SET") return t("noPasswordSet");
    if (code === "TOO_MANY_ATTEMPTS") return t("tooManyAttempts");
    return t("invalidCredentials");
  }
  function renderLoginBox() {
    var box = $("#login-box");
    if (!box) return;
    box.style.display = "block";
    box.innerHTML = "<h3>" + esc(t("loginWithPassword")) + "</h3>" +
      '<div id="login-remembered"></div>' +
      '<div class="form-error" id="login-error" data-testid="login-error"></div>' +
      '<div class="field"><label>' + esc(t("usernameOrEmail")) + '</label><input data-testid="login-user" autocomplete="username" autocapitalize="none"></div>' +
      '<div class="field"><label>' + esc(t("networkPassword")) + '</label><input type="password" data-testid="login-pass" autocomplete="current-password"></div>' +
      '<label class="check-row"><input type="checkbox" data-testid="login-remember"> ' + esc(t("rememberMe")) + "</label>" +
      '<label class="check-row"><input type="checkbox" data-testid="login-auto"> ' + esc(t("autoEnter")) + "</label>" +
      '<button class="btn" data-action="login-submit" data-testid="login-submit" style="width:100%">' + esc(t("loginBtn")) + "</button>" +
      '<div style="text-align:center"><button class="link-btn" data-action="recover-open" data-testid="recover-open">' + esc(t("recoverCredentials")) + "</button></div>";
    if (Drive.vaultStatus) {
      Drive.vaultStatus().then(function (v) {
        if (!v || !v.hasRemembered) return;
        Drive.vaultGetRemembered().then(function (r) {
          var slot = $("#login-remembered");
          if (!slot || !r || !r.ok) return;
          slot.innerHTML = '<button class="btn ghost" data-action="login-remembered" data-testid="login-remembered" style="width:100%;margin-bottom:12px">' +
            esc(t("welcomeBack")) + ": @" + esc(String(r.username || "").replace(/^@+/, "")) + " · " + esc(t("loginBtn")) + "</button>";
        }).catch(function () {});
      }).catch(function () {});
    }
  }
  function submitPasswordLogin() {
    ACCESS_TOUCHED = true;
    var user = ($("[data-testid='login-user']").value || "").trim();
    var pw = $("[data-testid='login-pass']").value || "";
    if (!user || !pw) { loginError(t("invalidCredentials")); return; }
    var remember = $("[data-testid='login-remember']").checked;
    var auto = $("[data-testid='login-auto']").checked;
    loginBusy(true);
    Drive.loginWithPassword(user, pw).then(function (m) {
      if (!m) { loginError(t("invalidCredentials")); return; }
      ME = m;
      var chain = Promise.resolve(true);
      if (remember || auto) {
        chain = Drive.vaultSetRemembered(m.username || user, pw, auto).catch(function () { return null; });
      }
      chain.then(function () { enterApp(); });
    }).catch(function (err) {
      loginError(loginErrorFor(String(err && err.message || "")));
    });
  }
  function loginWithRemembered() {
    loginBusy(true);
    Drive.vaultGetRemembered().then(function (r) {
      if (!r || !r.ok) { loginError(t("invalidCredentials")); return; }
      Drive.loginWithPassword(r.username, r.password).then(function (m) {
        if (m) { ME = m; enterApp(); }
      }).catch(function (err) { loginError(loginErrorFor(String(err && err.message || ""))); });
    }).catch(function () { loginError(t("invalidCredentials")); });
  }
  /* ---------- rescate de credenciales ---------- */
  function renderRecover() {
    ACCESS_TOUCHED = true;
    var box = $("#login-box");
    if (!box) return;
    box.style.display = "block";
    if (RECOVER.step === 1) {
      var first = window.JS_IS_DEMO
        ? '<div class="field"><label>' + esc(t("email")) + '</label><input type="email" data-testid="recover-email" autocomplete="email"></div>' +
          '<button class="btn" data-action="recover-send" data-testid="recover-send" style="width:100%">' + esc(t("recoverSend")) + "</button>"
        : '<button class="btn-google" data-action="recover-google" data-testid="recover-google" style="width:100%;justify-content:center"><span class="g">G</span><span>' + esc(t("signInGoogle")) + "</span></button>";
      box.innerHTML = "<h3>" + esc(t("recoverCredentials")) + "</h3>" +
        '<p class="demo-note" style="margin:0 0 12px;text-align:left">' + esc(t("recoverExplain")) + "</p>" +
        '<div class="form-error" id="login-error" data-testid="login-error"></div>' + first +
        '<div style="text-align:center"><button class="link-btn" data-action="recover-cancel">' + esc(t("cancel")) + "</button></div>";
    } else {
      box.innerHTML = "<h3>" + esc(t("recoverCredentials")) + "</h3>" +
        '<p class="demo-note" style="margin:0 0 12px;text-align:left">' + esc(t("recoverCodeSent")) + "</p>" +
        '<div class="form-error" id="login-error" data-testid="login-error"></div>' +
        '<div class="field"><label>' + esc(t("rescueCode")) + '</label><input data-testid="recover-code" inputmode="numeric" autocomplete="one-time-code"></div>' +
        '<div class="field"><label>' + esc(t("newPassword")) + '</label><input type="password" data-testid="recover-pass" autocomplete="new-password"></div>' +
        '<div class="field"><label>' + esc(t("confirmPassword")) + '</label><input type="password" data-testid="recover-pass2" autocomplete="new-password"></div>' +
        '<button class="btn" data-action="recover-reset" data-testid="recover-reset" style="width:100%">' + esc(t("resetBtn")) + "</button>" +
        '<div style="text-align:center"><button class="link-btn" data-action="recover-cancel">' + esc(t("cancel")) + "</button></div>";
    }
  }
  function recoverGoogle() {
    Drive.googleSignIn().then(function (profile) {
      return Drive.getMember(profile.email).then(function (m) {
        if (!m || m.expelled) { loginError(t("invalidCredentials")); return null; }
        RECOVER.email = profile.email;
        return Drive.requestRescue(profile.email).then(function () {
          RECOVER.step = 2;
          renderRecover();
        });
      });
    }).catch(function () { loginError(t("signInError")); });
  }
  function recoverSendDemo() {
    var email = ($("[data-testid='recover-email']").value || "").trim().toLowerCase();
    if (!email) { loginError(t("invalidCredentials")); return; }
    Drive.requestRescue(email).then(function () {
      RECOVER.email = email;
      RECOVER.step = 2;
      renderRecover();
    }).catch(function () { loginError(t("invalidCredentials")); });
  }
  function recoverReset() {
    var code = ($("[data-testid='recover-code']").value || "").trim();
    var pw = $("[data-testid='recover-pass']").value || "";
    var pw2 = $("[data-testid='recover-pass2']").value || "";
    if (pw.length < 6) { loginError(t("passwordTooShort")); return; }
    if (pw !== pw2) { loginError(t("passwordMismatch")); return; }
    Drive.resetCredentials(RECOVER.email, code, pw).then(function () {
      toast(t("accessResetOk"));
      return Drive.loginWithPassword(RECOVER.email, pw).then(function (m) {
        if (m) { ME = m; RECOVER = { email: null, step: 1 }; enterApp(); }
      });
    }).catch(function (err) {
      var code2 = String(err && err.message || "");
      if (code2 === "RESCUE_EXPIRED") loginError(t("rescueExpired"));
      else if (code2 === "RESCUE_CODE_INVALID") loginError(t("rescueInvalid"));
      else if (code2 === "PASSWORD_TOO_SHORT") loginError(t("passwordTooShort"));
      else loginError(t("genericError"));
    });
  }
  /* ---------- pantalla de desbloqueo (Face ID / PIN, opt-in) ----------
   * Solo aparece si el usuario ACTIVÓ Face ID o PIN en este aparato
   * (regla de Batería 2: sin bloqueo de apertura por defecto). La
   * sesión ya existe; esto solo protege la apertura. Respaldo
   * cruzado: PIN agotado (5 fallos) → contraseña; Face ID cancelado
   * → quedan PIN y contraseña a la vista. */
  function renderLock(member, vault) {
    loginBusy(false);
    LOCK = { member: member || null, vault: vault || {}, pin: "", mode: vault && vault.hasPin ? "pin" : "password" };
    $("#identity-box").style.display = "none";
    $("#login-box").style.display = "none";
    $("#register-box").style.display = "none";
    var btn = $("#btn-signin"); if (btn) btn.style.display = "none";
    var box = $("#lock-box");
    box.style.display = "block";
    paintLock("");
  }
  function paintLock(msg) {
    if (!LOCK) return;
    var box = $("#lock-box");
    var v = LOCK.vault, m = LOCK.member;
    var who = m ? '<div class="lock-who"><img src="' + m.photo + '" alt=""><span><span class="nm" style="font-weight:700">' +
      esc(m.name) + '</span><br><span class="em" style="color:var(--muted);font-size:12.5px">@' + esc(m.username || "") + "</span></span></div>" : "";
    var html = "<h3>" + esc(t("unlockTitle")) + "</h3>" + who +
      (msg ? '<div class="form-error show" data-testid="lock-error">' + esc(msg) + "</div>" : '<div class="form-error" data-testid="lock-error"></div>');
    if (LOCK.mode === "pin" && v.hasPin) {
      var len = v.pinLength || LOCK.pin.length || 4;
      var dots = "";
      for (var i = 0; i < len; i++) dots += "<span" + (i < LOCK.pin.length ? ' class="on"' : "") + "></span>";
      html += '<div style="text-align:center;color:var(--muted);font-size:13px">' + esc(t("enterPinDots")) + '</div><div class="pin-dots">' + dots + "</div>" +
        '<div class="pin-pad">' +
        ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map(function (d) {
          if (d === "") return "<span></span>";
          if (d === "del") return '<button class="util" data-action="pin-del" data-testid="pin-del">⌫</button>';
          return '<button data-action="pin-digit" data-d="' + d + '" data-testid="pin-' + d + '">' + d + "</button>";
        }).join("") + "</div>";
    } else if (LOCK.mode === "password" || !v.hasPin) {
      html += '<div class="field"><label>' + esc(t("usernameOrEmail")) + '</label><input data-testid="lock-user" autocomplete="username" autocapitalize="none" value="' +
        esc(m ? (m.username || m.email) : "") + '"></div>' +
        '<div class="field"><label>' + esc(t("networkPassword")) + '</label><input type="password" data-testid="lock-pass" autocomplete="current-password"></div>' +
        '<button class="btn" data-action="unlock-password" data-testid="unlock-password" style="width:100%">' + esc(t("unlockPassword")) + "</button>";
    }
    var alts = "";
    if (v.faceId) alts += '<button class="link-btn" data-action="unlock-faceid" data-testid="unlock-faceid">' + esc(t("unlockFaceId")) + "</button>";
    if (v.hasPin && LOCK.mode !== "pin") alts += '<button class="link-btn" data-action="unlock-mode-pin">' + esc(t("unlockPin")) + "</button>";
    if (LOCK.mode !== "password") alts += '<button class="link-btn" data-action="unlock-mode-password">' + esc(t("unlockPassword")) + "</button>";
    alts += '<button class="link-btn" data-action="recover-open">' + esc(t("recoverCredentials")) + "</button>";
    html += '<div class="lock-alts">' + alts + "</div>";
    box.innerHTML = html;
    if (v.faceId && LOCK.mode !== "password") tryUnlockFaceId(true);
  }
  function finishUnlock() {
    var m = LOCK && LOCK.member;
    var vault = LOCK && LOCK.vault;
    LOCK = null;
    var box = $("#lock-box");
    if (box) { box.style.display = "none"; box.innerHTML = ""; }
    var btn = $("#btn-signin"); if (btn) btn.style.display = "";
    if (m) { ME = m; enterApp(); maybeOfferAccessSetup(); return; }
    /* Sin sesión guardada: las credenciales recordadas hacen el
     * resto (la bóveda solo se abre tras Face ID/PIN correctos). */
    Drive.vaultGetRemembered().then(function (r) {
      if (!r || !r.ok) { renderLoginBox(); return; }
      Drive.loginWithPassword(r.username, r.password).then(function (mm) {
        if (mm) { ME = mm; enterApp(); } else renderLoginBox();
      }).catch(function () { renderLoginBox(); });
    }).catch(function () { renderLoginBox(); });
  }
  function tryUnlockFaceId(auto) {
    Drive.vaultUnlockFaceId().then(function (r) {
      if (r && r.ok) { finishUnlock(); return; }
      if (!auto && LOCK) {
        var code = r && r.error;
        LOCK.mode = LOCK.vault.hasPin ? "pin" : "password";
        paintLock(code === "BIOMETRY_UNAVAILABLE" ? t("biometryUnavailable") : t("biometryFailed"));
      }
    }).catch(function () { if (!auto && LOCK) paintLock(t("biometryFailed")); });
  }
  function pinDigit(d) {
    if (!LOCK || LOCK.verifying) return;
    var len = LOCK.vault.pinLength || 6;
    if (LOCK.pin.length >= len) return;
    LOCK.pin += d;
    paintLock("");
    if (LOCK.pin.length === len) {
      var pin = LOCK.pin;
      /* El teclado se bloquea mientras la bóveda verifica: si no, la
       * respuesta tardía pisaría los dígitos del intento siguiente. */
      LOCK.verifying = true;
      loginBusy(true);
      Drive.vaultVerifyPin(pin).then(function (r) {
        if (!LOCK) return;
        LOCK.verifying = false;
        loginBusy(false);
        if (r && r.ok) { finishUnlock(); return; }
        LOCK.pin = "";
        if (r && r.locked) { LOCK.mode = "password"; paintLock(t("pinLocked")); return; }
        paintLock(t("pinWrong").replace("{n}", String(r && r.attemptsLeft != null ? r.attemptsLeft : "")));
      }).catch(function () { if (LOCK) { LOCK.verifying = false; LOCK.pin = ""; paintLock(t("genericError")); } });
    }
  }
  function unlockWithPassword() {
    var user = ($("[data-testid='lock-user']").value || "").trim();
    var pw = $("[data-testid='lock-pass']").value || "";
    if (!user || !pw) { paintLock(t("invalidCredentials")); return; }
    loginBusy(true);
    Drive.loginWithPassword(user, pw).then(function (m) {
      loginBusy(false);
      if (!m) { if (LOCK) paintLock(t("invalidCredentials")); return; }
      if (LOCK) LOCK.member = m;
      finishUnlock();
    }).catch(function (err) {
      loginBusy(false);
      if (LOCK) paintLock(loginErrorFor(String(err && err.message || "")));
    });
  }
  function openRegistration(profile) {
    loginBusy(false);
    var first = profile.givenName || "", last = profile.familyName || "";
    if (!first && profile.name) {
      var parts = String(profile.name).split(" ");
      first = parts.shift() || "";
      last = parts.join(" ");
    }
    var suggested = String(profile.email || "").split("@")[0].toLowerCase().replace(/[^a-z0-9_.]/g, "");
    registerDraft = { photo: profile.picture || null, first: first, last: last,
                      email: profile.email || "", username: suggested, emailLocked: true };
    renderRegister();
  }
  /* Envuelve una promesa de contenido: si la capa de datos aún no puede
   * responder (p. ej. la orquestación de Drive pendiente), la vista se
   * pinta vacía en vez de quedarse muerta. */
  function soft(p, fallback) { return Promise.resolve(p).then(function (v) { return v; }, function () { return fallback; }); }
  function regError(msg) {
    var e = $("#reg-error");
    if (!e) return;
    e.textContent = msg || "";
    e.classList.toggle("show", !!msg);
  }
  function renderRegister() {
    var box = $("#register-box");
    $("#identity-box").style.display = "none";
    box.style.display = "block";
    box.innerHTML = "<h3>" + esc(t("registerTitle")) + "</h3>" +
      '<div class="form-error" id="reg-error" data-testid="reg-error"></div>' +
      '<div class="field"><label>' + esc(t("firstName")) + '</label><input data-testid="reg-first" autocomplete="given-name" value="' + esc(registerDraft.first || "") + '"></div>' +
      '<div class="field"><label>' + esc(t("lastName")) + '</label><input data-testid="reg-last" autocomplete="family-name" value="' + esc(registerDraft.last || "") + '"></div>' +
      '<div class="field"><label>' + esc(t("birthdate")) + '</label><input type="date" data-testid="reg-birth" value="' + esc(registerDraft.birth || "") + '"></div>' +
      '<div class="field"><label>' + esc(t("email")) + '</label><input type="email" data-testid="reg-email" autocomplete="email" placeholder="tunombre@gmail.com" value="' + esc(registerDraft.email || "") + '"' +
      (registerDraft.emailLocked ? ' readonly' : "") + '>' +
      (registerDraft.emailLocked ? '<div class="char-count" style="text-align:left">' + esc(t("emailFromGoogle")) + "</div>" : "") + '</div>' +
      '<div class="field"><label>' + esc(t("username")) + '</label><input data-testid="reg-username" placeholder="@usuario" value="' + esc(registerDraft.username || "") + '">' +
      '<div class="char-count" style="text-align:left">' + esc(t("usernameHint")) + "</div></div>" +
      '<div class="field"><label>' + esc(t("networkPassword")) + '</label><input type="password" data-testid="reg-pass" autocomplete="new-password" value="' + esc(registerDraft.pass || "") + '">' +
      '<div class="char-count" style="text-align:left">' + esc(t("passwordHint")) + "</div></div>" +
      '<div class="field"><label>' + esc(t("confirmPassword")) + '</label><input type="password" data-testid="reg-pass2" autocomplete="new-password" value="' + esc(registerDraft.pass2 || "") + '"></div>' +
      '<div class="field"><label>' + esc(t("profilePhoto")) + "</label>" +
      (registerDraft.photo ? '<img class="reg-photo-preview" data-testid="reg-photo-preview" src="' + registerDraft.photo + '" alt="">' : "") +
      '<button class="btn ghost small" data-action="register-photo" data-testid="reg-photo-btn">' + icon("camera") + " " + esc(t("addPhoto")) + "</button></div>" +
      '<p class="demo-note" style="margin:0 0 12px">' + esc(t("registerNote")) + "</p>" +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-action="register-submit" data-testid="reg-submit">' + esc(t("registerBtn")) + "</button>" +
      '<button class="btn ghost" data-action="register-cancel">' + esc(t("cancel")) + "</button></div>";
  }
  function submitRegister() {
    var data = {
      firstName: ($("[data-testid='reg-first']").value || "").trim(),
      lastName: ($("[data-testid='reg-last']").value || "").trim(),
      birthdate: $("[data-testid='reg-birth']").value || "",
      email: ($("[data-testid='reg-email']").value || "").trim(),
      username: ($("[data-testid='reg-username']").value || "").trim(),
      photo: registerDraft.photo
    };
    if (!data.firstName || !data.lastName || !data.birthdate || !data.email || !data.username) {
      regError(t("requiredFields")); return;
    }
    if (!data.photo) { regError(t("photoRequired")); return; }
    /* v0.7: al unirse se fija TAMBIÉN la contraseña de la red. */
    data.password = $("[data-testid='reg-pass']").value || "";
    var pass2 = $("[data-testid='reg-pass2']").value || "";
    if (data.password.length < 6) { regError(t("passwordTooShort")); return; }
    if (data.password !== pass2) { regError(t("passwordMismatch")); return; }
    Drive.registerMember(data).then(function (m) {
      ME = m;
      registerDraft = { photo: null };
      $("#register-box").style.display = "none";
      enterApp();
      /* v0.8: el miembro nuevo crea SU carpeta en SU Drive y la
       * comparte con el directorio — en segundo plano, con el único
       * permiso general del registro (nunca se vuelve a pedir). */
      if (Drive.setupMyDrive) {
        Drive.setupMyDrive().catch(function () {});
      }
    }).catch(function (err) {
      var code = String(err && err.message || "");
      var map = { USERNAME_TAKEN: "usernameTaken", USERNAME_INVALID: "usernameInvalid",
                  EMAIL_TAKEN: "emailTaken", PHOTO_REQUIRED: "photoRequired", REQUIRED_FIELDS: "requiredFields",
                  PASSWORD_TOO_SHORT: "passwordTooShort" };
      regError(t(map[code] || "genericError"));
    });
  }

  /* ---------------- entrada a la app ---------------- */
  function buildTabbar() {
    /* v0.9.3 — REDISTRIBUCIÓN APROBADA por el dueño (llamada
     * 2026-12-01): la barra baja a 7 pestañas para TODOS. Orden por
     * frecuencia de uso: Feed · Reels · Mensajes · Publicar (centro,
     * elevado, degradado violeta: la acción principal) · Amigos ·
     * Perfil · Ajustes. El Admin SALE de la barra: vive como entrada
     * destacada dentro del Perfil del admin y SOLO existe si el
     * correo de la sesión es el suyo (ver renderMyProfile). El
     * rótulo se lee SOLO en la pestaña activa; las demás, solo
     * ícono. Ajustes sigue como pestaña propia (orden suya de la
     * v0.6: fuera de Perfil, no se revierte). */
    var tabs = [
      ["feed", "home", t("feed")], ["reels", "video", t("reels")], ["messages", "chat", t("messages")],
      ["publish", "plusCircle", t("publish")], ["friends", "users", t("friends")],
      ["profile", "user", t("profile")], ["settings", "gear", t("settings")]
    ];
    var activeIdx = 0;
    tabs.forEach(function (tb, i) { if (tb[0] === TAB) activeIdx = i; });
    var html = '<span class="tab-glider" style="transform:translateX(' + (activeIdx * 100) + '%)"></span>';
    html += tabs.map(function (tb) {
      var isPub = tb[0] === "publish";
      return '<button data-action="tab" data-tab="' + tb[0] + '" data-testid="tab-' + tb[0] +
        '" class="' + (TAB === tb[0] ? "active" : "") + (isPub ? " publish-tab" : "") + '"><span class="ic">' + icon(tb[1]) +
        '</span><span class="tab-label">' + esc(tb[2]) + "</span></button>";
    }).join("");
    $("#tabbar").innerHTML = html;
    $("#app-demo-badge").innerHTML = window.JS_IS_DEMO ? '<span class="badge-demo">' + esc(t("demoBadge")) + "</span>" : "";
  }
  /* v0.9.4 b17 (diagnóstico de demoras): cambiar de pestaña ya NO
   * reconstruye la barra entera — solo mueve la clase activa y el
   * planeador sobre los botones que ya existen. La reconstrucción
   * completa queda para buildTabbar (entrada e idioma). */
  function paintTabbarActive() {
    var bar = $("#tabbar");
    if (!bar || !bar.querySelector("[data-action='tab']")) { buildTabbar(); return; }
    /* El rótulo de la activa aparece AL INSTANTE (como cuando la
     * barra se reconstruía): durante el cambio se apaga su
     * transición de 0,18 s para que no se quede a mitad de fundido. */
    bar.classList.add("no-anim");
    var idx = 0;
    $$("#tabbar [data-action='tab']").forEach(function (b, i) {
      var on = b.getAttribute("data-tab") === TAB;
      if (on) idx = i;
      if (b.classList.contains("active") !== on) b.classList.toggle("active", on);
    });
    var gl = bar.querySelector(".tab-glider");
    if (gl) gl.style.transform = "translateX(" + (idx * 100) + "%)";
    void bar.offsetWidth;
    bar.classList.remove("no-anim");
  }
  /* Fusiona un directorio recién traído con la caché: entra lo
   * nuevo y SALE lo que ya no está (expulsados y bloqueados no
   * pueden quedar fantasmas en la caché local). */
  function mergeDirectory(list) {
    var seen = {};
    (list || []).forEach(function (m) { DIR[m.email] = m; seen[m.email] = true; });
    Object.keys(DIR).forEach(function (e) {
      if (e !== ME.email && !seen[e]) delete DIR[e];
    });
  }
  function refreshDirectory() {
    return Promise.all([soft(Drive.getDirectory(ME.email), []), soft(Drive.getFriends(ME.email), [])]).then(function (res) {
      mergeDirectory(res[0]);
      DIR[ME.email] = ME;
      MY_FRIENDS = {};
      FRIENDS_LIST = res[1] || [];
      res[1].forEach(function (f) { MY_FRIENDS[f.email] = true; });
    });
  }
  function enterApp() {
    loginBusy(false);
    $("#screen-access").style.display = "none";
    $("#screen-app").style.display = "flex";
    /* v0.9.2 (puerta de diagnóstico): las firmas de repintado y el
     * HTML guardado de las vistas son POR SESIÓN y POR USUARIO: al
     * (re)entrar — sobre todo al entrar como OTRO miembro sin
     * recargar la página — se descartan, para que la primera
     * pintura de cada vista sea completa con los datos de ESTE
     * usuario. (La demo lo destapó: la lista de mensajes podía
     * «restaurar» la del usuario anterior y la conversación nueva
     * no aparecía nunca.) Dentro de la sesión, las firmas siguen
     * evitando reconstrucciones como manda el Frente 2. */
    FEED_SIG = ""; REELS_SIG = ""; MSGS_SIG = ""; VIEW_HTML = {}; POST_CACHE = {}; FEED_WARM = false;
    /* v0.9.4 b17: las firmas del pintado instantáneo también son
     * por sesión y por usuario. */
    PROFILE_SIG = ""; PUBLISH_ALBUMS_SIG = "__none__"; ADMIN_SIGS = {}; FRIENDS_SIG = "";
    /* v0.9.4: el estado de las funciones nuevas también es por
     * sesión y por usuario. */
    MY_EXTRAS = null; FEED_LIMIT = 15; MSGS_LIMIT = 25;
    CHAT_SHOWN = {}; CHAT_MSGS = {}; CHAT_QUOTE = null; CHAT_JUMP_ID = null;
    ARCHIVED_OPEN = false; SAVED_OPEN = false; CF_OPEN = false;
    buildTabbar();
    /* v0.5: arranca el tiempo real (si Firebase se resuelve) y el
     * latido de presencia. Si no arranca, la app sigue por el
     * portero como en la v0.4 — nada de esto bloquea la entrada.
     * v0.9.2 (Frente 5): la PRIMERA pintura sale de la FOTO LOCAL
     * persistente (stale-while-revalidate): las cachés del
     * adaptador se siembran con lo último conocido ANTES de que la
     * red responda, y la entrada ya no espera a refreshDirectory.
     * Los listeners (startRealtime engancha todos de una vez)
     * corrigen encima en los primeros segundos con el sistema de
     * firmas/parcheo por tarjeta. El latido de presencia baja a
     * ~45 s y la ventana de «en línea» sube a ~100 s (Frente 2). */
    Drive.onRealtimeEvent = handleRealtimeEvent;
    /* v0.9.2 (Frente 3): los fallos en segundo plano enseñan el
     * código real del error, no un genérico. */
    Drive.onActionError = function (code) {
      toast(code ? t("genericError") + " (" + code + ")" : t("genericError"));
    };
    if (Drive.restoreSnapshotSync) { try { Drive.restoreSnapshotSync(ME.email); } catch (e) {} }
    if (Drive.startRealtime) Drive.startRealtime(ME.email);
    if (!presenceTimer) {
      presenceTimer = setInterval(function () {
        if (ME && Drive.touchPresence) Drive.touchPresence(ME.email);
      }, 45000);
    }
    if (!presenceUiTimer) {
      /* El bombillo también envejece en local: si alguien salió sin
       * avisar, su marca vence a los ~100 s y el punto pasa a rojo
       * sin esperar ningún evento. */
      presenceUiTimer = setInterval(function () { if (ME) paintPresenceBulbs(); }, 15000);
    }
    /* v0.9.4 b17 (diagnóstico de demoras): PRECALENTAR en segundo
     * plano lo que Perfil y Publicar pintan — muro y álbumes se
     * piden al ENTRAR, no al tocar la pestaña, para que al llegar
     * allí ya estén en caché y el pintado sea el instantáneo. */
    setTimeout(function () {
      if (!ME) return;
      if (Drive.bgPaused && Drive.bgPaused()) return;
      soft(Drive.getWall(ME.email, ME.email), null);
      soft(Drive.getAlbums(ME.email, ME.email), null);
      if (ME.email === ADMIN && Drive.adminGetMembers) soft(Drive.adminGetMembers(ME.email), null);
      if (ME.email === ADMIN && Drive.getAllPosts) soft(Drive.getAllPosts(), null);
    }, 1200);
    showTab("feed");
    refreshBell();
    /* v0.9.4: mis datos propios (guardados, listas de chats, votos,
     * cumpleaños) se cargan al entrar; la lista de mensajes se
     * repinta si llegan después de su primera pintura, y se mira
     * si hoy es el cumpleaños de algún amigo. */
    if (Drive.getMyExtras) {
      Drive.getMyExtras(ME.email).then(function (ex) {
        MY_EXTRAS = ex;
        if (TAB === "messages" && !CHAT_OPEN && !NAV.length) { MSGS_SIG = ""; paintMessages(); }
      }).catch(function () {});
    }
    checkBirthdays();
    refreshDirectory().then(function () {
      /* Corrección en segundo plano: si el directorio vivo difiere
       * de la foto local, se repinta la vista actual desde caché. */
      if (TAB === "feed" && !NAV.length) paintFeed();
      refreshBell();
    });
    if (Drive.snapshotRestore) {
      Drive.snapshotRestore(ME.email).then(function (seeded) {
        if (seeded && TAB === "feed" && !NAV.length) paintFeed();
      }).catch(function () {});
    }
  }
  document.addEventListener("visibilitychange", function () {
    if (!ME) return;
    if (document.hidden) {
      /* v0.9.2 (Frente 5): al ocultar, se guarda la foto local del
       * estado (nunca bloquea: es en segundo plano y acotada). */
      if (Drive.snapshotSave) { try { Drive.snapshotSave(); } catch (e) {} }
      if (Drive.clearPresence) Drive.clearPresence(ME.email);
    }
    else if (Drive.touchPresence) Drive.touchPresence(ME.email);
  });
  window.addEventListener("pagehide", function () {
    if (!ME) return;
    if (Drive.snapshotSave) { try { Drive.snapshotSave(); } catch (e) {} }
    if (Drive.clearPresence) Drive.clearPresence(ME.email);
  });
  /* v0.9.2 (Frente 5): guardado de la foto local tras cambios
   * relevantes, con respiro (una ráfaga de eventos = un guardado). */
  var snapSaveTimer = null;
  function scheduleSnapshotSave() {
    if (!Drive.snapshotSave) return;
    if (snapSaveTimer) clearTimeout(snapSaveTimer);
    snapSaveTimer = setTimeout(function () {
      snapSaveTimer = null;
      try { Drive.snapshotSave(); } catch (e) {}
    }, 1500);
  }
  /* ============ v0.9.2 (Frente 6): planificador de repintados ====
   * Los eventos de los listeners NO repintan al instante uno a
   * uno: se AGRUPAN en una sola pasada por frame
   * (requestAnimationFrame). Una tormenta de snapshots produce
   * como máximo una pasada por frame, y el único camino visual en
   * caliente es el parcheo por tarjeta/firma de cada pintor.
   * ESCUDO DE CAJAS (requisito duro): si el usuario está
   * escribiendo en una caja de la vista, la pasada estructural se
   * ENCOLA hasta que la caja pierde el foco; mientras tanto solo
   * se parchean regiones que no contienen la caja (los chips de
   * likes/reacciones). Ningún evento entrante puede reconstruir la
   * vista, mover la caja, borrar el borrador, robar el foco ni
   * cambiar el scroll mientras se escribe. */
  var REPAINT_Q = {};
  var repaintFrameOn = false;
  var DEFERRED_PAINTS = {};
  function boxActive() {
    var a = document.activeElement;
    if (!a) return null;
    var c = $("#content");
    if (!c || !c.contains(a)) return null;
    return (a.tagName === "INPUT" || a.tagName === "TEXTAREA") ? a : null;
  }
  function scheduleRepaint(key, fn) {
    REPAINT_Q[key] = fn;
    if (repaintFrameOn) return;
    repaintFrameOn = true;
    var done = false;
    var run = function () {
      if (done) return;
      done = true;
      repaintFrameOn = false;
      var q = REPAINT_Q;
      REPAINT_Q = {};
      Object.keys(q).forEach(function (k) {
        try { q[k](); } catch (e) {}
      });
    };
    /* La pasada sale en el próximo frame O a los ~50 ms, lo que
     * llegue antes: requestAnimationFrame se estanca cuando la
     * vista no está en pantalla (WebView en segundo plano, Chrome
     * sin cabeza) y una pasada encolada no puede esperar a que la
     * vista «respire» — la puerta de diagnóstico lo destapó con
     * tiempos agotados erráticos en la demo. El fundido de
     * eventos del mismo frame se conserva. */
    if (window.requestAnimationFrame) requestAnimationFrame(run);
    setTimeout(run, 50);
  }
  /* Pasada de un pintor con escudo: si hay caja activa y el pintor
   * reconstruiría la vista que la contiene, se parchean solo los
   * chips (feed/reels) y la pasada completa se encola. */
  function shieldedPaint(key, fullFn, chipsFn) {
    if (boxActive()) {
      if (chipsFn) { try { chipsFn(); } catch (e) {} }
      /* La pasada diferida guarda el token de SU vista: si el
       * usuario ya navegó a otra parte cuando el foco sale, la
       * pasada es de una vista muerta y se descarta — sin esto,
       * una pintura vieja del feed aterrizaba encima del chat
       * recién abierto (lo destapó la puerta de diagnóstico). */
      DEFERRED_PAINTS[key] = { fn: fullFn, tab: TAB, nav: NAV.length, chat: CHAT_OPEN };
      return;
    }
    fullFn();
  }
  function flushDeferredPaints() {
    if (boxActive()) return;
    var d = DEFERRED_PAINTS;
    DEFERRED_PAINTS = {};
    Object.keys(d).forEach(function (k) {
      var p = d[k];
      if (!p || typeof p.fn !== "function") return;
      if (p.tab !== TAB || p.nav !== NAV.length || p.chat !== CHAT_OPEN) return;
      try { p.fn(); } catch (e) {}
    });
  }
  document.addEventListener("focusout", function () {
    /* Al dejar la caja (enviar, tocar fuera), lo encolado se pinta. */
    setTimeout(flushDeferredPaints, 0);
  }, true);
  /* Lo que llega por los listeners de Firestore: repintar SOLO lo
   * que el usuario está mirando, desde la caché del adaptador (sin
   * peticiones nuevas). Nada de sondeos: esta función solo corre
   * cuando el transporte avisa de un cambio real. v0.9.2: las
   * pasadas van por el planificador (una por frame) y con el
   * escudo de cajas activo. */
  function handleRealtimeEvent(evt) {
    if (!ME || !evt) return;
    /* v0.9.2 (Frente 5): todo cambio relevante refresca la foto
     * local persistente (con respiro; la presencia no cuenta). */
    if (evt.kind !== "presence" && evt.kind !== "calls") scheduleSnapshotSave();
    if (evt.kind === "notifications") {
      refreshBell();
      if (NOTIF_OPEN) renderNotifications(false);
    } else if (evt.kind === "messages") {
      if (CHAT_OPEN && evt.convId === window.JSRealtime.convId(ME.email, CHAT_OPEN)) {
        var chatOther = CHAT_OPEN;
        scheduleRepaint("chat", function () { paintChatMessages(chatOther); });
      }
      refreshBell();
    } else if (evt.kind === "conversations") {
      if (TAB === "messages" && !CHAT_OPEN && !NAV.length) {
        scheduleRepaint("messages", function () { renderMessages(); });
      }
    } else if (evt.kind === "reels") {
      if (TAB === "reels" && !NAV.length) {
        scheduleRepaint("reels", function () {
          shieldedPaint("reels",
            function () { paintReels(Drive.getReelsCached()); },
            function () {
              syncAllReelChips(Drive.getReelsCached());
              /* Build 19 (A5): con una caja activa (p. ej. la de
               * comentar un reel, con el foco dentro), el escudo
               * también parchea las zonas de comentarios por
               * tarjeta — sin esto, el eco del comentario enviado
               * no se pintaba nunca mientras la caja tuviera el
               * foco (el mismo fallo que el build 18 corrigió en
               * el feed, presente aún en reels). */
              syncAllReelComments(Drive.getReelsCached());
            });
        });
      }
    } else if (evt.kind === "wall") {
      /* Build 19 (A7): si el perfil de ese miembro está abierto,
       * su sección de muro se corrige al llegar cualquiera de las
       * dos fuentes (la viva de Firestore o la legada del
       * portero, candado incluido) — solo si la sección sigue en
       * esqueleto, enseña el vacío o el candado manda: una caja
       * de comentario abierta dentro del muro jamás se destruye
       * por un refresco. */
      var pHead = $("[data-testid='profile-page']");
      if (pHead && evt.email && pHead.getAttribute("data-email") === evt.email) {
        var z = $("[data-testid='profile-wall']");
        if (z) {
          var wNow = null;
          try { wNow = Drive.getWallCached ? Drive.getWallCached(ME.email, evt.email) : null; } catch (e) { wNow = null; }
          var stillLoading = !!z.querySelector("[data-testid='profile-loading']");
          var showsEmpty = !!z.querySelector("p.empty");
          if (wNow === null || stillLoading || (showsEmpty && wNow && wNow.length)) {
            z.outerHTML = profileWallSection(wNow, false);
            paintPresenceBulbs();
          }
        }
      }
    } else if (evt.kind === "feed") {
      if (TAB === "feed" && !NAV.length && !EDIT_POST_ID) {
        scheduleRepaint("feed", function () {
          shieldedPaint("feed",
            function () { renderFeed(); },
            function () {
              var posts = feedPostsMerged();
              syncAllPostChips(posts);
              /* Build 18: con la caja activa, las zonas de
               * comentarios también se parchean por tarjeta —
               * la lista no es la caja: ni el foco, ni el texto,
               * ni el scroll se mueven. */
              syncAllPostComments(posts);
            });
        });
      }
    } else if (evt.kind === "directory") {
      /* v0.7: el directorio/amigos/solicitudes viven en Firestore;
       * al cambiar, se refrescan las listas desde la caché local
       * (sin portero) y se repinta la vista social si está abierta. */
      refreshDirectory().then(function () {
        if (TAB === "friends" && !NAV.length) {
          scheduleRepaint("friends", function () { renderFriends(); });
        }
      });
      /* v0.9.4: los votos de las encuestas viven en los documentos
       * del directorio: un voto ajeno parchea los bloques de
       * resultados EN SITIO (sin reconstruir nada; el bloque no
       * contiene cajas, así que ni el escudo de tecleo se inmuta). */
      syncPollBlocks();
      refreshBell();
    } else if (evt.kind === "postEcho") {
      onPostEcho(evt);
    } else if (evt.kind === "admin-stories" || evt.kind === "albums" || evt.kind === "stories") {
      /* v0.9.4 b17: si el panel admin está abierto, sus secciones
       * se parchean desde la caché al llegar datos nuevos. */
      if ($("#admin-members")) patchAdminSections();
      if (evt.kind === "stories" && TAB === "feed" && !NAV.length) {
        scheduleRepaint("feed", function () { renderFeed(); });
      }
    } else if (evt.kind === "calls") {
      onCallsEvent(evt.calls || []);
    } else if (evt.kind === "presence") {
      /* La presencia solo toca sus bombillos (regiones sin cajas). */
      paintPresenceBulbs();
      if (CHAT_OPEN) paintChatPresence(CHAT_OPEN);
      else if (TAB === "messages" && !NAV.length) {
        scheduleRepaint("messages", function () { renderMessages(); });
      }
    }
  }
  function showTab(tab) {
    TAB = tab; NAV = []; CHAT_OPEN = null; NOTIF_OPEN = false; SAVED_OPEN = false; CF_OPEN = false;
    /* v0.9.4 b17 (carriles de prioridad): el gesto manda — el
     * trabajo de fondo se aparta tras cada toque de pestaña. */
    if (Drive.noteInteraction) Drive.noteInteraction();
    /* v0.9.2: al salir del área de chats, el «visto» automático
     * se apaga (si no, marcaba leído lo que nadie estaba viendo). */
    if (Drive.setOpenConv) Drive.setOpenConv(null);
    paintTabbarActive();
    if (tab === "feed") renderFeed();
    else if (tab === "reels") renderReels();
    else if (tab === "publish") renderPublish();
    else if (tab === "friends") renderFriends();
    else if (tab === "messages") renderMessages();
    else if (tab === "profile") renderMyProfile();
    else if (tab === "settings") renderSettings();
    else if (tab === "admin") renderAdmin();
    window.scrollTo(0, 0);
    /* v0.9.4 b17 (diagnóstico de demoras): la animación de entrada
     * de 0,24 s al cambiar de pestaña se RETIRA — forzaba un
     * repintado síncrono (void offsetWidth) y sumaba su duración a
     * CADA cambio, que es justo la demora que el dueño reporta. El
     * cambio de pestaña ahora es instantáneo. */
  }
  function goBack() { var f = NAV.pop(); if (f) f(); else showTab(TAB); }

  /* ---------------- publicaciones ---------------- */
  function adminBadge() {
    return '<span class="tag-admin inline" data-testid="admin-badge">' + icon("shield") + " " + esc(t("adminBadge")) + "</span>";
  }
  /* v0.9.3 — estado vacío ILUSTRADO: icono con resplandor dentro de
   * un anillo con degradado + la frase de siempre (la clase «empty»
   * y el texto se conservan: nada que los lea cambia). */
  function emptyState(iconName, text) {
    return '<div class="empty empty-state"><span class="empty-ic">' + icon(iconName) + '</span>' +
      '<span class="empty-tx">' + esc(text) + "</span></div>";
  }
  /* v0.9.3 — micro-animación de reacción: el chip TOCADO estalla
   * (pop) y, si es el corazón, suelta partículas violetas. Solo
   * transform/opacity, partículas fuera tras la animación, y con
   * «Reducir movimiento» no se crea nada. Se llama SOLO desde el
   * gesto del usuario (nunca desde un parcheo del listener). */
  function reducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
  }
  /* v0.9.4 b17 (espec, idea aprobada 1 — caché de medios): las
   * fotos ya vistas se DECODIFICAN una vez y se guardan (tope LRU
   * de 80); al repintar una vista con las mismas fotos el navegador
   * reutiliza la imagen decodificada en vez de re-decodificarla en
   * cada reconstrucción. Es calentamiento en segundo plano: nunca
   * bloquea el pintado. */
  var IMG_DECODED = {};
  var IMG_DECODED_KEYS = [];
  function warmImages(srcs) {
    (srcs || []).forEach(function (src) {
      if (!src || typeof src !== "string" || src.indexOf("data:") !== 0 && src.indexOf("http") !== 0) return;
      if (IMG_DECODED[src]) return;
      var img = new Image();
      IMG_DECODED[src] = img;
      IMG_DECODED_KEYS.push(src);
      if (IMG_DECODED_KEYS.length > 80) {
        var old = IMG_DECODED_KEYS.shift();
        delete IMG_DECODED[old];
      }
      img.src = src;
      if (img.decode) img.decode().catch(function () {});
    });
  }
  function chipPop(btn, emoji) {
    if (!btn || reducedMotion()) return;
    if (!btn.classList.contains("on")) return;
    btn.classList.remove("pop"); void btn.offsetWidth; btn.classList.add("pop");
    if (emoji !== "❤️") return;
    for (var i = 0; i < 6; i++) {
      var s = document.createElement("span");
      s.className = "chip-particle p" + i;
      s.textContent = "•";
      btn.appendChild(s);
      (function (el) { setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 720); })(s);
    }
  }
  function postPhotosHtml(p) {
    var photos = p.photos || [];
    if (!photos.length) return "";
    /* v0.5: en el feed se pinta la MINIATURA; al tocarla se trae la
     * foto original (acción photo-open → Drive.getOriginalPhoto). */
    if (photos.length === 1) return '<img class="post-photo" data-action="photo-open" data-idx="0" src="' + photos[0] + '" alt="">';
    return '<div class="post-photos">' + photos.map(function (src, i) {
      return '<img data-action="photo-open" data-idx="' + i + '" src="' + src + '" alt="">';
    }).join("") + "</div>";
  }
  /* v0.8: el video de un post. Se pinta la portada con el botón de
   * reproducir; al tocarlo se trae el archivo del Drive del autor
   * (con MI token) y se reproduce ahí mismo. */
  function postVideoHtml(p) {
    var hasVideo = (p.media && p.media.some(function (m) { return m.kind === "video"; })) || p.video;
    if (!hasVideo) return "";
    var poster = p.videoPoster || (p.video && p.video.poster) || "";
    return '<div class="post-video" data-testid="post-video" data-action="post-video-open" data-post-id="' + p.id + '">' +
      (poster ? '<img src="' + poster + '" alt="">' : "") +
      '<span class="play-badge">' + icon("video") + "</span></div>";
  }
  /* Visor de foto a pantalla completa con la ORIGINAL. */
  function openPhotoViewer(src) {
    if (!src) return;
    var viewer = $("#story-viewer");
    viewer.innerHTML = '<img data-testid="photo-full" src="' + src + '" alt="">' +
      '<button class="btn ghost close" data-action="story-close" data-testid="photo-close">' + esc(t("cancel")) + "</button>";
    viewer.classList.add("show");
  }
  /* v0.9.4: encuesta de un post. Los resultados se cuentan en
   * vivo desde los votos que cada miembro guarda en SU documento
   * (Drive.getPollResults, síncrono desde la caché del
   * directorio): la tarjeta los pinta sin esperas y el bloque se
   * parchea EN SITIO cuando cambian (mi voto o el de otro), sin
   * reconstruir la tarjeta ni tocar ninguna caja. */
  function pollInnerHtml(p) {
    var res = { counts: [], mine: null, total: 0 };
    try { res = Drive.getPollResults(p.id) || res; } catch (e) {}
    var total = res.total || 0;
    return p.poll.options.map(function (opt, i) {
      var n = res.counts[i] || 0;
      var pct = total ? Math.round(n * 100 / total) : 0;
      return '<button class="poll-opt' + (res.mine === i ? " mine" : "") + '" data-action="poll-vote" data-idx="' + i + '" data-testid="poll-opt">' +
        '<span class="poll-fill" style="width:' + pct + '%"></span>' +
        '<span class="poll-label">' + esc(opt) + "</span>" +
        '<span class="poll-pct">' + pct + "% · " + n + "</span></button>";
    }).join("") + '<div class="poll-total">' + esc(t("pollVotes", { n: total })) + "</div>";
  }
  function pollHtml(p) {
    if (!p.poll || !p.poll.options || p.poll.options.length < 2) return "";
    return '<div class="poll" data-testid="poll" data-poll-for="' + p.id + '">' + pollInnerHtml(p) + "</div>";
  }
  function patchPollBlock(postId) {
    var node = $("#content") && $("#content").querySelector('[data-poll-for="' + postId + '"]');
    var p = POST_CACHE[postId];
    if (!node || !p || !p.poll) return;
    node.innerHTML = pollInnerHtml(p);
  }
  function syncPollBlocks() {
    if (!$("#content")) return;
    $$("#content [data-poll-for]").forEach(function (node) {
      patchPollBlock(node.getAttribute("data-poll-for"));
    });
  }
  /* ¿Puedo comentar este post? Autor o amigo del autor (nº 3). */
  function canCommentOn(p) { return p.author === ME.email || !!MY_FRIENDS[p.author]; }
  /* El hilo de comentarios de un post (recursivo por parentId).
   * Vive fuera de postCard desde el build 18: el parcheo por
   * tarjeta regenera SOLO esta pieza para una tarjeta. */
  function commentThreadHtml(p) {
    var canComment = canCommentOn(p);
    function threadHtml(parentId, depth) {
      return (p.comments || []).filter(function (c) { return (c.parentId || null) === parentId; }).map(function (c) {
        var cm = memberOf(c.author);
        var html = '<div class="comment" data-testid="comment" data-comment-id="' + c.id + '" style="margin-left:' + (Math.min(depth, 3) * 16) + 'px">' +
          '<img src="' + cm.photo + '" alt=""><div><span class="who">' + esc(cm.name) + "</span>" + esc(c.text) +
          (c.photo ? '<img class="comment-photo" data-testid="comment-photo" src="' + c.photo + '" alt="">' : "") +
          (c.failed ? '<span class="msg-status failed" data-testid="comment-failed">' + esc(t("commentFailed")) + '</span> <button class="reply-btn" data-action="comment-retry" data-comment-id="' + c.id + '">' + esc(t("retry")) + "</button>"
                    : (c.pending ? '<span class="msg-status" data-testid="comment-pending">' + esc(t("sendingMsg")) + "</span>" : "")) +
          (canComment ? '<br><button class="reply-btn" data-action="comment-reply" data-comment-id="' + c.id + '" data-name="' + esc(cm.name) + '">' + esc(t("reply")) + "</button>" : "") +
          "</div></div>";
        return html + threadHtml(c.id, depth + 1);
      }).join("");
    }
    return threadHtml(null, 0);
  }
  /* Los bits del borrador de comentario de un post (chip de
   * respuesta y miniatura de la foto): pieza aparte de la lista
   * para parchearla sin tocar ni la lista ni la caja. */
  function commentDraftBitsHtml(postId) {
    var bits = "";
    if (commentDraft.postId === postId && commentDraft.parentId) {
      bits += '<div style="margin-top:8px"><span class="chip">' + icon("comment") + " " + esc(commentDraft.replyName) +
        ' <button class="rm-inline" data-action="comment-reply-cancel">×</button></span></div>';
    }
    if (commentDraft.postId === postId && commentDraft.photo) {
      bits += '<div style="margin-top:8px"><img data-testid="comment-photo-preview" src="' + commentDraft.photo + '" style="width:74px;height:56px;object-fit:cover;border-radius:8px;vertical-align:middle"> ' +
        '<button class="chip" data-action="comment-photo-remove">×</button></div>';
    }
    return bits;
  }
  function postCard(p) {
    POST_CACHE[p.id] = p;
    var a = memberOf(p.author);
    var mine = p.author === ME.email;
    var canDelete = mine || ME.email === ADMIN;
    var liked = p.likes.indexOf(ME.email) >= 0;
    var reactionChips = REACTIONS.map(function (e) {
      var users = (p.reactions && p.reactions[e]) || [];
      var on = users.indexOf(ME.email) >= 0;
      return '<button class="chip' + (on ? " on" : "") + '" data-action="react" data-emoji="' + e + '">' + e +
        (users.length ? ' <span class="n" data-testid="reaction-count" data-emoji="' + e + '">' + users.length + "</span>" : "") + "</button>";
    }).join("");
    /* Comentarios CON HILO y con foto (Batería 3 nº 1/2). Comentar:
     * SOLO los amigos del autor (nº 3) — la capa de datos lo exige
     * (COMMENT_NOT_ALLOWED) y aquí se refleja en la interfaz.
     * Build 18: la zona de comentarios tiene TRES piezas con
     * nombre — la lista (comments-list), los bits del borrador
     * (comments-draft) y la caja (row-input) — para que el parcheo
     * por tarjeta repinte la lista o los bits SIN tocar la caja. */
    var canComment = canCommentOn(p);
    var commentsHtml = "";
    if (OPEN_COMMENTS[p.id]) {
      commentsHtml = '<div class="comments" data-testid="comments">' +
        '<div class="comments-list" data-testid="comments-list">' + commentThreadHtml(p) + "</div>" +
        '<div class="comments-draft">' + commentDraftBitsHtml(p.id) + "</div>" +
        (canComment ?
          '<div class="row-input"><input data-testid="comment-input" placeholder="' + esc(t("writeComment")) + '" value="' + esc(draftGet("comment", p.id)) + '">' +
          '<button class="chip icon-chip" data-action="comment-photo" title="' + esc(t("sendPhoto")) + '">' + icon("camera") + '</button>' +
          '<button class="btn small" data-action="comment-send">' + esc(t("send")) + "</button></div>" :
          '<div class="empty" data-testid="comment-locked">' + icon("lock") + " " + esc(t("onlyFriendsComment")) + "</div>") +
        "</div>";
    }
    var bodyHtml;
    if (EDIT_POST_ID === p.id) {
      bodyHtml = '<textarea class="ta" data-testid="edit-text" maxlength="' + MAX_TEXT + '">' + esc(p.text || "") + "</textarea>" +
        '<div style="display:flex;gap:8px;margin-top:9px"><button class="btn small" data-action="post-edit-save">' + esc(t("save")) + "</button>" +
        '<button class="btn ghost small" data-action="post-edit-cancel">' + esc(t("cancel")) + "</button></div>";
    } else {
      bodyHtml = (p.text ? '<p class="post-text">' + richText(p.text) + "</p>" : "") +
        (p.location ? '<div class="post-loc">' + icon("pin") + " " + esc(p.location) + "</div>" : "") + postPhotosHtml(p) + postVideoHtml(p) +
        pollHtml(p);
    }
    return '<article class="card' + (p.pending ? " post-pending" : "") + '" data-testid="post" data-post-id="' + p.id + '" data-author="' + esc(p.author) + '">' +
      '<div class="post-head"><img class="av" src="' + a.photo + '" alt="" data-action="open-profile" data-email="' + esc(p.author) + '">' +
      '<div><div class="nm" data-action="open-profile" data-email="' + esc(p.author) + '">' + esc(a.name) +
      (p.author === ADMIN ? adminBadge() : "") + "</div>" +
      '<div class="tm">' + relTime(p.ts) + (p.edited ? ' · <span class="edited-mark">' + esc(t("edited")) + "</span>" : "") + "</div></div>" +
      (mine && EDIT_POST_ID !== p.id ? '<button class="edit-btn" data-action="post-edit" title="' + esc(t("editPost")) + '">' + icon("pencil") + '</button>' : "") +
      (canDelete ? '<button class="del" data-action="delete-post" title="' + esc(t("deletePost")) + '">' + icon("trash") + '</button>' : "") + "</div>" +
      bodyHtml +
      (p.failed ? '<div class="post-status failed" data-testid="post-failed">' + esc(t("postFailed")) +
          ' <button class="chip" data-action="post-retry" data-post-id="' + p.id + '">' + esc(t("retry")) + "</button></div>"
                : (p.pending ? '<div class="post-status" data-testid="post-pending">' + esc(t("sendingMsg")) + "</div>" : "")) +
      '<div class="post-actions">' +
      '<button class="chip' + (liked ? " on" : "") + '" data-action="like">' + icon("heart") + ' <span class="n" data-testid="like-count">' +
      p.likes.length + "</span></button>" + reactionChips +
      '<button class="chip" data-action="comments-toggle">' + icon("comment") + " " + esc(t("comments")) + " (" + p.comments.length + ")</button>" +
      '<button class="chip' + (MY_EXTRAS && MY_EXTRAS.savedPosts.indexOf(p.id) >= 0 ? " on" : "") + '" data-action="post-save" data-testid="post-save" title="' + esc(t("savedPosts")) + '">' + icon("bookmark") + "</button>" +
      "</div>" + commentsHtml + "</article>";
  }

  /* ---------------- reels (v0.8) ----------------
   * Feed vertical de videos cortos. PÚBLICOS para todos los
   * miembros de la plataforma (excepción expresa del dueño al
   * modelo por amistad): cualquiera ve, reacciona y comenta. El
   * video vive en el Drive de su autor; aquí solo viajan los
   * metadatos (Firestore) y la referencia al archivo. */
  var REEL_DRAFT = { video: null, caption: "", sound: null, soundPath: null, soundTitle: null, templateId: null };
  function bridgeCall(action, payload) {
    if (window.__NativeBridge && window.__NativeBridge.available()) {
      return window.__NativeBridge.call(action, payload || {});
    }
    return Promise.resolve(null);
  }
  function renderReels() {
    LAST_VIEW = renderReels;
    paintReels(Drive.getReelsCached ? Drive.getReelsCached() : []);
    if (Drive.getReels) Drive.getReels().then(function (reels) { paintReels(reels); }).catch(function () {});
  }
  /* v0.9.2: firma de reels (sin likes/reacciones: se parchean por
   * tarjeta, igual que en el feed) + HTML guardado para restaurar
   * la pestaña al instante. */
  var REELS_SIG = "";
  function reelsSig(reels) {
    /* Build 19 (A5): el conteo de comentarios SALE de la firma —
     * como en el feed del build 18, un comentario nuevo ya no
     * reconstruye todos los reels: su lista se parchea por
     * tarjeta (syncReelComments) y el chip se actualiza en sitio. */
    return JSON.stringify(reels.map(function (r) {
      return [r.id, r.caption || "", r.coverThumb ? 1 : 0,
              OPEN_REEL_COMMENTS[r.id] ? 1 : 0, r.templateId || "",
              (r.sound && r.sound.title) || "", r.author];
    }));
  }
  /* Build 19 (A5): la lista de comentarios de UN reel, como
   * fragmento reutilizable (tarjeta y parche comparten forma). */
  function reelCommentsListHtml(r) {
    return (r.comments || []).map(function (c) {
      var cm = memberOf(c.author);
      return '<div class="comment"><img src="' + cm.photo + '" alt=""><div><span class="who">' + esc(cm.name) + "</span>" + esc(c.text) +
        (c.pending ? ' <span class="msg-status" data-testid="reel-comment-pending">' + esc(t("sendingMsg")) + "</span>" : "") + "</div></div>";
    }).join("");
  }
  /* Parchea SOLO la zona de comentarios de la tarjeta de un reel
   * (gemelo de syncPostComments del build 18): el chip de conteo
   * y, si la zona está abierta, la lista con nombre propio — la
   * caja de escribir vive FUERA de la lista y no se toca: ni su
   * nodo, ni su foco, ni su texto. */
  function syncReelComments(reelId) {
    var reel = null;
    try { reel = (Drive.getReelsCached() || []).filter(function (r) { return r.id === reelId; })[0] || null; } catch (e) { reel = null; }
    if (!reel) reel = REEL_CACHE[reelId] || null;
    if (!reel || !ME) return;
    REEL_CACHE[reel.id] = reel;
    var content = $("#content");
    if (!content) return;
    var card = content.querySelector('[data-testid="reel"][data-reel-id="' + reel.id + '"]');
    if (!card) return;
    var chip = card.querySelector('[data-action="reel-comments-toggle"]');
    if (chip) {
      var want = icon("comment") + " " + esc(t("comments")) + " (" + (reel.comments || []).length + ")";
      if (chip.innerHTML !== want) chip.innerHTML = want;
    }
    if (!OPEN_REEL_COMMENTS[reel.id]) return;
    var list = card.querySelector('[data-testid="reel-comments-list"]');
    if (!list) return;
    var html = reelCommentsListHtml(reel);
    if (list.innerHTML !== html) list.innerHTML = html;
  }
  function syncAllReelComments(reels) {
    (reels || []).forEach(function (r) { syncReelComments(r.id); });
  }
  function syncReelChips(reel) {
    if (!reel || !ME) return;
    var card = $("#content").querySelector('[data-testid="reel"][data-reel-id="' + reel.id + '"]');
    if (!card) return;
    setChip(card.querySelector('[data-action="reel-like"]'),
            (reel.likes || []).indexOf(ME.email) >= 0, (reel.likes || []).length,
            { always: true, testId: "reel-like-count" });
    REACTIONS.forEach(function (e) {
      var users = (reel.reactions && reel.reactions[e]) || [];
      setChip(card.querySelector('[data-action="reel-react"][data-emoji="' + e + '"]'),
              users.indexOf(ME.email) >= 0, users.length, { emoji: e });
    });
  }
  function syncAllReelChips(reels) { (reels || []).forEach(syncReelChips); }
  function freshReel(reelId) {
    try {
      return (Drive.getReelsCached() || []).filter(function (r) { return r.id === reelId; })[0] || null;
    } catch (e) { return null; }
  }
  function paintReels(reels) {
    if (TAB !== "reels" || NAV.length) return;
    reels = (reels || []).filter(function (r) { return !r.deleted; });
    reels.forEach(function (r) { REEL_CACHE[r.id] = r; });
    var sig = reelsSig(reels);
    var content = $("#content");
    if (sig === REELS_SIG) {
      if (content.querySelector("[data-testid='reel'], [data-testid='reels-empty']")) {
        syncAllReelChips(reels);
        syncAllReelComments(reels);
        return;
      }
      if (VIEW_HTML.reels) {
        content.innerHTML = VIEW_HTML.reels;
        syncAllReelChips(reels);
        syncAllReelComments(reels);
        preloadReelCovers(reels);
        return;
      }
    }
    var html = '<div style="display:flex;align-items:center;justify-content:space-between">' +
      '<h2 class="sec">' + esc(t("reels")) + "</h2>" +
      '<button class="btn small" data-action="reel-new" data-testid="reel-new">' + icon("plusCircle") + " " + esc(t("newReel")) + "</button></div>";
    if (!reels.length) html += '<div class="empty empty-state" data-testid="reels-empty"><span class="empty-ic">' + icon("video") + '</span><span class="empty-tx">' + esc(t("noReels")) + "</span></div>";
    html += reels.map(reelCard).join("");
    content.innerHTML = html;
    VIEW_HTML.reels = html;
    REELS_SIG = sig;
    preloadReelCovers(reels);
  }
  /* v0.9.2 (Frente 4): precarga/decodifica las portadas de los
   * siguientes reels para que al abrirlos no parpadeen en negro. */
  function preloadReelCovers(reels) {
    (reels || []).slice(0, 4).forEach(function (r) {
      if (!r.coverThumb) return;
      try {
        var img = new Image();
        img.src = r.coverThumb;
        if (img.decode) img.decode().catch(function () {});
      } catch (e) {}
    });
  }
  function reelCard(r) {
    var a = memberOf(r.author);
    var liked = (r.likes || []).indexOf(ME.email) >= 0;
    var reactionChips = REACTIONS.map(function (e) {
      var list = (r.reactions && r.reactions[e]) || [];
      var on = list.indexOf(ME.email) >= 0;
      return '<button class="chip' + (on ? " on" : "") + '" data-action="reel-react" data-reel-id="' + r.id + '" data-emoji="' + e + '">' + e +
        (list.length ? ' <span class="n">' + list.length + "</span>" : "") + "</button>";
    }).join("");
    var commentsHtml = "";
    if (OPEN_REEL_COMMENTS[r.id]) {
      /* Build 19 (A5): la lista tiene contenedor con nombre
       * propio y la caja de escribir vive FUERA de él — el parche
       * por tarjeta (syncReelComments) repinta solo la lista. */
      commentsHtml = '<div class="comments" data-testid="reel-comments">' +
        '<div class="reel-comments-list" data-testid="reel-comments-list">' + reelCommentsListHtml(r) + "</div>" +
        '<div class="row-input"><input data-testid="reel-comment-input" placeholder="' + esc(t("writeComment")) + '">' +
        '<button class="btn small" data-action="reel-comment-send" data-reel-id="' + r.id + '">' + esc(t("send")) + "</button></div></div>";
    }
    var soundLine = r.sound && r.sound.title ? '<div class="post-loc">' + icon("mic") + " " + esc(r.sound.title) + "</div>" : "";
    return '<article class="card reel-card" data-testid="reel" data-reel-id="' + r.id + '">' +
      '<div class="post-head"><img class="av" src="' + a.photo + '" alt="" data-action="open-profile" data-email="' + esc(r.author) + '">' +
      '<div><div class="nm" data-action="open-profile" data-email="' + esc(r.author) + '">' + esc(a.name) +
      (r.author === ADMIN ? adminBadge() : "") + '</div><div class="tm">' + relTime(r.ts) + "</div></div>" +
      (r.author === ME.email || ME.email === ADMIN ? '<button class="del" data-action="reel-delete" data-reel-id="' + r.id + '" title="' + esc(t("deleteReel")) + '">' + icon("trash") + "</button>" : "") + "</div>" +
      '<div class="reel-media" data-testid="reel-media" data-action="reel-open" data-reel-id="' + r.id + '">' +
      (r.coverThumb ? '<img src="' + r.coverThumb + '" alt="">' : "") + '<span class="play-badge">' + icon("video") + "</span></div>" +
      (r.caption ? '<p class="post-text">' + richText(r.caption) + "</p>" : "") + soundLine +
      '<div class="post-actions">' +
      '<button class="chip' + (liked ? " on" : "") + '" data-action="reel-like" data-reel-id="' + r.id + '">' + icon("heart") +
      ' <span class="n" data-testid="reel-like-count">' + (r.likes || []).length + "</span></button>" + reactionChips +
      '<button class="chip" data-action="reel-comments-toggle" data-reel-id="' + r.id + '">' + icon("comment") + " " + esc(t("comments")) + " (" + (r.comments || []).length + ")</button>" +
      '<button class="chip" data-action="reel-use-sound" data-reel-id="' + r.id + '">' + icon("mic") + " " + esc(t("useSound")) + "</button>" +
      (r.templateId ? '<button class="chip" data-action="reel-use-template" data-reel-id="' + r.id + '">' + icon("plusCircle") + " " + esc(t("useTemplate")) + "</button>" : "") +
      "</div>" + commentsHtml + "</article>";
  }
  /* Pantalla previa a subir un reel: avisa que será visible para
   * TODA la plataforma y ofrece el editor nativo (o, sin cascarón,
   * elegir un video ya hecho). */
  /* v0.9.2 (Frente 4): la subida de un reel enseña su progreso —
   * nada de espera silenciosa. El % se actualiza tocando SOLO la
   * barra (sin repintar la pantalla). */
  var REEL_UPLOADING = false;
  function setReelUploadProgress(frac) {
    var box = $("[data-testid='reel-upload-progress']");
    if (!box) return;
    box.style.display = "block";
    var fill = box.querySelector(".up-fill");
    if (fill) fill.style.width = Math.round(Math.min(1, Math.max(0, frac)) * 100) + "%";
    var lab = box.querySelector(".up-label");
    if (lab) lab.textContent = t("uploadingReel", { n: Math.round(Math.min(1, Math.max(0, frac)) * 100) });
  }
  function renderReelUpload() {
    LAST_VIEW = renderReelUpload;
    var native = !!(window.__NativeBridge && window.__NativeBridge.available());
    var bits = "";
    if (REEL_DRAFT.sound) bits += '<div style="margin-top:8px"><span class="chip on">' + icon("mic") + " " + esc(REEL_DRAFT.sound.title || t("useSound")) + "</span></div>";
    if (REEL_DRAFT.templateId) bits += '<div style="margin-top:8px"><span class="chip on">' + esc(t("template")) + ": " + esc(REEL_DRAFT.templateId) + "</span></div>";
    if (REEL_DRAFT.video) bits += '<div class="previews"><figure>' + (REEL_DRAFT.video.poster ? '<img data-testid="reel-draft-poster" src="' + REEL_DRAFT.video.poster + '" alt="">' : "") + "</figure>" +
      '<span class="char-count">' + esc(t("videoAttached", { s: REEL_DRAFT.video.duration || 0 })) + "</span></div>";
    $("#content").innerHTML =
      '<button class="btn ghost small" data-action="back">' + "← " + esc(t("back")) + "</button>" +
      '<h2 class="sec">' + esc(t("newReel")) + "</h2>" +
      '<div class="card"><div class="empty" data-testid="reel-public-notice" style="padding:4px 0">' + icon("users") + " " + esc(t("reelPublicNotice")) + "</div>" +
      '<textarea class="ta" data-testid="reel-caption" maxlength="500" placeholder="' + esc(t("reelCaptionPh")) + '"></textarea>' + bits +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">' +
      (native ? '<button class="btn" data-action="reel-editor-open" data-testid="reel-editor-open">' + icon("video") + " " + esc(t("openEditor")) + "</button>"
              : '<button class="btn ghost" data-action="reel-pick" data-testid="reel-pick">' + icon("video") + " " + esc(t("pickVideo")) + "</button>" +
                '<button class="btn" data-action="reel-publish" data-testid="reel-publish">' + esc(t("publishReel")) + "</button>") +
      "</div>" +
      '<div class="reel-upload-progress" data-testid="reel-upload-progress" style="display:' + (REEL_UPLOADING ? "block" : "none") + '">' +
      '<div class="up-track"><div class="up-fill"></div></div>' +
      '<div class="up-label">' + esc(t("uploadingReel", { n: 0 })) + "</div></div>" +
      "</div>";
    var cap = $("[data-testid='reel-caption']");
    cap.value = REEL_DRAFT.caption || "";
    cap.addEventListener("input", function () { REEL_DRAFT.caption = cap.value; });
  }
  function publishReelFromDraft() {
    if (!REEL_DRAFT.video) { toast(t("pickVideoFirst")); return; }
    if (REEL_UPLOADING) return;
    var data = { videoDataUri: REEL_DRAFT.video.dataUri, duration: REEL_DRAFT.video.duration || 0,
                 coverDataUri: REEL_DRAFT.video.poster || null,
                 caption: (REEL_DRAFT.caption || "").trim(),
                 sound: REEL_DRAFT.sound || null, templateId: REEL_DRAFT.templateId || null,
                 onProgress: function (frac) { setReelUploadProgress(frac); } };
    REEL_DRAFT = { video: null, caption: "", sound: null, soundPath: null, soundTitle: null, templateId: null };
    REEL_UPLOADING = true;
    setReelUploadProgress(0);
    Drive.createReel(ME.email, data).then(function () {
      REEL_UPLOADING = false;
      toast(t("reelPublished"));
      NAV = [];
      showTab("reels");
    }).catch(function (err) {
      REEL_UPLOADING = false;
      var box = $("[data-testid='reel-upload-progress']");
      if (box) box.style.display = "none";
      toast(humanError(err));
    });
  }

  /* ---------------- historias (nº 54) ---------------- */
  function storiesStrip(groups) {
    var mine = groups.filter(function (g) { return g.email === ME.email; })[0];
    var html = '<div class="stories" data-testid="stories">' +
      '<button class="story" data-action="story-add" data-testid="story-add"><span class="ring plus"><img src="' + ME.photo + '" alt="">' +
      '<span class="plus-badge">+</span></span><span class="nm">' + esc(t("yourStory")) + "</span></button>" +
      (mine ? '<button class="story" data-action="story-open" data-email="' + esc(ME.email) + '" data-testid="story-circle" data-story-email="' + esc(ME.email) + '">' +
        '<span class="ring"><img src="' + ME.photo + '" alt=""></span><span class="nm">' + esc(t("stories")) + "</span>" +
        /* Build 19 (A2): mi historia en vuelo o FALLIDA se marca
         * sobre mi círculo; la fallida lleva su propio botón de
         * reintento (data-action propio: el closest del delegado
         * lo encuentra antes que el de abrir). */
        (function () {
          var failed = (mine.items || []).filter(function (s) { return s.failed; })[0];
          if (failed) return '<span class="story-state failed" data-action="story-retry" data-story-id="' + esc(failed.id) + '" data-testid="story-failed" title="' + esc(t("storyFailed")) + '">⚠</span>';
          if ((mine.items || []).some(function (s) { return s.pending; })) return '<span class="story-state" data-testid="story-pending">…</span>';
          return "";
        })() + "</button>" : "");
    html += groups.filter(function (g) { return g.email !== ME.email; }).map(function (g) {
      var m = memberOf(g.email);
      /* build 15: anillo VERDE si el grupo trae historias de
       * mejores amigos (las que solo su lista puede ver). */
      var hasClose = (g.items || []).some(function (s) { return s.audience === "close"; });
      return '<button class="story" data-action="story-open" data-email="' + esc(g.email) + '" data-testid="story-circle" data-story-email="' + esc(g.email) + '">' +
        '<span class="ring' + (hasClose ? " close" : "") + '"><img src="' + m.photo + '" alt=""></span><span class="nm">' + esc(m.name.split(" ")[0]) + "</span></button>";
    }).join("") + "</div>";
    return html;
  }
  function openStoryViewer(email, groups) {
    var g = groups.filter(function (x) { return x.email === email; })[0];
    if (!g || !g.items.length) return;
    var m = memberOf(email);
    var viewer = $("#story-viewer");
    viewer.innerHTML = '<div class="who">' + esc(t("storyFrom", { name: m.name })) + " · " + relTime(g.items[0].ts) + "</div>" +
      /* build 15: distintivo de audiencia restringida. */
      (g.items[0].audience === "close" ? '<div class="story-aud-badge" data-testid="story-audience">' + icon("heart") + " " + esc(t("audienceClose")) + "</div>" : "") +
      '<img data-testid="story-img" src="' + g.items[0].photo + '" alt="">' +
      '<div class="char-count" style="color:#9aa3b2;margin-top:8px">' + esc(t("storyExpires")) + "</div>" +
      /* Responder a la historia con un mensaje privado (Batería 3 nº 13). */
      (email !== ME.email ?
        '<div class="row-input" style="width:100%;max-width:420px;margin-top:12px"><input data-testid="story-reply-input" placeholder="' + esc(t("storyReplyPh")) + '">' +
        '<button class="btn small" data-action="story-reply-send" data-email="' + esc(email) + '">' + esc(t("send")) + "</button></div>" : "") +
      '<button class="btn ghost close" data-action="story-close" data-testid="story-close">' + esc(t("cancel")) + "</button>";
    viewer.classList.add("show");
    /* v0.6: si la historia trae miniatura (camino rápido), la foto
     * original llega en segundo plano y sustituye a la miniatura. */
    if (g.items[0]._thumbs && Drive.getOriginalStory) {
      Drive.getOriginalStory(g.items[0]).then(function (src) {
        var img = viewer.querySelector("[data-testid='story-img']");
        if (img && src) img.src = src;
      }).catch(function () {});
    }
  }
  var lastStoryGroups = [];
  var STORIES_KNOWN = false;
  /* El feed se pinta AL INSTANTE desde la caché local (v0.6): mis
   * posts aún en vuelo van primero (pendientes; si fallan, marcados
   * con reintento) y detrás lo que los listeners ya trajeron. El
   * refresco de fondo repinta cuando llega algo nuevo. */
  function feedPostsMerged() {
    var fetched = [];
    try { fetched = Drive.getFeedCached(ME.email) || []; } catch (e) { fetched = []; }
    var inFetched = function (p) {
      return fetched.some(function (f) {
        return f.id === p.id || (f.author === p.author && f.text === p.text &&
          (f.photos || []).length === (p.photos || []).length &&
          Math.abs((f.ts || 0) - p.ts) < 60000);
      });
    };
    var flying = PENDING_POSTS.filter(function (p) { return !inFetched(p); });
    PENDING_POSTS = PENDING_POSTS.filter(function (p) { return !inFetched(p) || p.failed; });
    return flying.concat(fetched);
  }
  function onPostEcho(evt) {
    var p = PENDING_POSTS.filter(function (x) { return x.id === evt.id; })[0];
    if (!p) return;
    if (evt.status === "failed") { p.failed = true; p.pending = true; }
    else { PENDING_POSTS = PENDING_POSTS.filter(function (x) { return x.id !== evt.id; }); }
    if (TAB === "feed" && !NAV.length) paintFeed();
  }
  /* ============ v0.9.2: firmas, restauración y parcheo por tarjeta ============
   * El feed (y los reels) guardan la firma de sus datos y su HTML
   * construido. Si la firma no cambió: con la vista en pantalla no
   * se reconstruye NADA (solo se parchean los chips de likes y
   * reacciones, que la firma excluye a propósito); al volver a la
   * pestaña se restaura el HTML guardado tal cual. La firma excluye
   * likes/reacciones porque esos cambios se pintan POR TARJETA
   * (precisión del dueño): ni mi toque, ni el eco del adaptador, ni
   * la confirmación del listener pueden reconstruir la vista por
   * un like — la confirmación solo parchea si el DOM difiere. */
  var FEED_SIG = "";
  var FEED_WARM = false;
  var VIEW_HTML = {};
  function feedSig(posts, groups) {
    return JSON.stringify([
      posts.map(function (p) {
        /* Build 18: los comentarios ya NO forman parte de la
         * firma global — ni su conteo, ni el último, ni su estado
         * pendiente, ni el borrador de la caja. Un comentario
         * (mío o entrante, al enviar o al confirmar) jamás
         * reconstruye el feed: se parchea por tarjeta con
         * syncPostComments, que la pasada de chips invoca siempre. */
        return [p.id, p.edited ? 1 : 0, p.pending ? 1 : 0, p.failed ? 1 : 0, p.text || "",
                (p.photos || []).length,
                (p.media || []).map(function (m) { return m.kind + ":" + (m.fileId || ""); }).join(","),
                p.videoPoster ? 1 : 0, p.location || "",
                OPEN_COMMENTS[p.id] ? 1 : 0, EDIT_POST_ID === p.id ? 1 : 0];
      }),
      /* Build 19 (A2): el ESTADO de mis historias (pendiente/
       * fallida) entra en la firma — sin esto, la transición a
       * fallida no repintaba la tira y el distintivo de error con
       * su reintento nunca aparecía (el mismo patrón que el
       * «Enviando» colgado del build 17, ahora en historias). */
      (groups || []).map(function (g) {
        return [g.email, g.latest, (g.items || []).length,
                (g.items || []).map(function (s) { return (s.pending ? "p" : "") + (s.failed ? "f" : ""); }).join("")];
      })
    ]);
  }
  /* Pone un chip (like o reacción) en el estado dado tocando SOLO
   * ese botón: clase y contador. Si ya está como debe, no escribe. */
  function setChip(btn, on, count, opts) {
    if (!btn) return;
    opts = opts || {};
    /* v0.9.3: la clase «pop» de la micro-animación SOBREVIVE a la
     * sincronización (si no, la confirmación la borraba a mitad de
     * la animación: la suite lo destapó). */
    var wantClass = "chip" + (on ? " on" : "") + (btn.classList.contains("pop") ? " pop" : "");
    if (btn.className !== wantClass) btn.className = wantClass;
    var span = btn.querySelector(".n");
    if (opts.always || count > 0) {
      if (!span) {
        span = document.createElement("span");
        span.className = "n";
        if (opts.testId) span.setAttribute("data-testid", opts.testId);
        if (opts.emoji) span.setAttribute("data-emoji", opts.emoji);
        btn.appendChild(document.createTextNode(" "));
        btn.appendChild(span);
      }
      var txt = String(count);
      if (span.textContent !== txt) span.textContent = txt;
    } else if (span) {
      span.parentNode.removeChild(span);
    }
  }
  /* Parchea los chips de UNA tarjeta de post desde su dato. */
  function syncPostChips(post) {
    if (!post || !ME) return;
    var card = $("#content").querySelector('[data-testid="post"][data-post-id="' + post.id + '"]');
    if (!card) return;
    setChip(card.querySelector('[data-action="like"]'),
            (post.likes || []).indexOf(ME.email) >= 0, (post.likes || []).length,
            { always: true, testId: "like-count" });
    REACTIONS.forEach(function (e) {
      var users = (post.reactions && post.reactions[e]) || [];
      setChip(card.querySelector('[data-action="react"][data-emoji="' + e + '"]'),
              users.indexOf(ME.email) >= 0, users.length,
              { testId: "reaction-count", emoji: e });
    });
  }
  function syncAllPostChips(posts) { (posts || []).forEach(syncPostChips); }
  /* ============ build 18: parcheo de comentarios POR TARJETA ====
   * Hasta el build 17, comentar reconstruía el feed ENTERO (la
   * firma global llevaba el conteo y el último comentario) y el
   * estado pendiente ni siquiera entraba en la firma: el rótulo
   * «Enviando» quedaba colgado tras confirmar (diagnóstico de
   * comentarios 2026-12-02). Desde este build los comentarios
   * están FUERA de la firma global y se parchean por tarjeta:
   * enviar, confirmar o fallar un comentario repinta SOLO la
   * lista de comentarios de esa tarjeta y su chip de conteo —
   * la foto no se re-crea, la caja no se destruye (conserva nodo,
   * foco y texto) y el resto del feed ni se toca. */
  function syncPostComments(post) {
    if (!post || !ME) return;
    POST_CACHE[post.id] = post;
    var content = $("#content");
    if (!content) return;
    var card = content.querySelector('[data-testid="post"][data-post-id="' + post.id + '"]');
    if (!card) return;
    var chip = card.querySelector('[data-action="comments-toggle"]');
    if (chip) {
      var want = icon("comment") + " " + esc(t("comments")) + " (" + (post.comments || []).length + ")";
      if (chip.innerHTML !== want) chip.innerHTML = want;
    }
    if (!OPEN_COMMENTS[post.id]) return;
    var list = card.querySelector('[data-testid="comments-list"]');
    if (!list) return;
    var html = commentThreadHtml(post);
    if (list.innerHTML !== html) list.innerHTML = html;
  }
  function syncAllPostComments(posts) { (posts || []).forEach(syncPostComments); }
  /* La copia más fresca de un post para parchear: la del
   * adaptador (con ecos y comentarios de la subcolección ya
   * fusionados), la del feed o la última pintada. */
  function postForPatch(postId) {
    var p = null;
    try { p = Drive.getPostCached ? Drive.getPostCached(postId) : null; } catch (e) { p = null; }
    if (!p) p = freshPost(postId);
    return p || POST_CACHE[postId] || null;
  }
  function patchPostComments(postId) {
    var p = postForPatch(postId);
    if (p) syncPostComments(p);
  }
  /* Pasada completa de zonas de comentarios del feed: las listas
   * por tarjeta y los bits del borrador en curso (el HTML
   * restaurado puede traerlos de una foto anterior). */
  function syncFeedCommentZones(posts) {
    syncAllPostComments(posts);
    if (commentDraft.postId) patchCommentDraft(commentDraft.postId);
  }
  /* Parchea SOLO los bits del borrador (respuesta/foto) de una
   * tarjeta. Devuelve false si la tarjeta no está en pantalla
   * (el llamante decide si repinta la vista como antes). */
  function patchCommentDraft(postId) {
    var content = $("#content");
    if (!content) return false;
    var card = content.querySelector('[data-testid="post"][data-post-id="' + postId + '"]');
    if (!card) return false;
    var zone = card.querySelector(".comments-draft");
    if (!zone) return false;
    var html = commentDraftBitsHtml(postId);
    if (zone.innerHTML !== html) zone.innerHTML = html;
    return true;
  }
  /* Volteo LOCAL e inmediato de un like/reacción: primero el dato
   * de mi copia (POST_CACHE) y al instante el chip en el DOM. La
   * confirmación posterior solo repinta si difiere (syncPostChips
   * con el dato confirmado). */
  function flipPostChipLocal(postId, emoji) {
    var p0 = POST_CACHE[postId];
    if (p0) {
      /* v0.9.2 (puerta de diagnóstico): el volteo se hace sobre
       * una COPIA — en modo demo la caché comparte referencia con
       * el estado del MockDrive, y mutarla hacía que el toggle
       * del backend interpretara el like ya puesto y lo quitara:
       * el volteo y la confirmación se cancelaban. La copia queda
       * en POST_CACHE y la confirmación la reemplaza al llegar. */
      var p = Object.assign({}, p0);
      p.likes = (p0.likes || []).slice();
      p.reactions = {};
      Object.keys(p0.reactions || {}).forEach(function (k) { p.reactions[k] = (p0.reactions[k] || []).slice(); });
      if (emoji) {
        var users = p.reactions[emoji] || (p.reactions[emoji] = []);
        var i = users.indexOf(ME.email);
        if (i < 0) users.push(ME.email); else users.splice(i, 1);
      } else {
        var j = p.likes.indexOf(ME.email);
        if (j < 0) p.likes.push(ME.email); else p.likes.splice(j, 1);
      }
      POST_CACHE[postId] = p;
      syncPostChips(p);
      return;
    }
    var card = $("#content").querySelector('[data-testid="post"][data-post-id="' + postId + '"]');
    if (!card) return;
    var btn = emoji ? card.querySelector('[data-action="react"][data-emoji="' + emoji + '"]')
                    : card.querySelector('[data-action="like"]');
    if (!btn) return;
    var on = !btn.classList.contains("on");
    var span = btn.querySelector(".n");
    var n = span ? (parseInt(span.textContent || "0", 10) || 0) : 0;
    setChip(btn, on, Math.max(0, n + (on ? 1 : -1)),
            { always: !emoji, testId: emoji ? "reaction-count" : "like-count", emoji: emoji || undefined });
  }
  function freshPost(postId) {
    try {
      return (Drive.getFeedCached(ME.email) || []).filter(function (p) { return p.id === postId; })[0] || null;
    } catch (e) { return null; }
  }
  function paintFeed() {
    var posts = feedPostsMerged();
    var cachedGroups = null;
    try { cachedGroups = Drive.getStoriesCached ? Drive.getStoriesCached(ME.email) : null; } catch (e) {}
    if (cachedGroups && (cachedGroups.length || STORIES_KNOWN)) lastStoryGroups = cachedGroups;
    var sig = feedSig(posts, lastStoryGroups);
    var content = $("#content");
    /* Contadores de diagnóstico (v0.9.2): distinguen reconstruir
     * de restaurar/parchear; las suites los leen y en producción
     * no cuestan nada. */
    var PS = window.__paintStats || (window.__paintStats = { feedRebuilds: 0, feedRestores: 0, feedChipSyncs: 0 });
    if (sig === FEED_SIG) {
      if (content.querySelector("[data-testid='stories']")) {
        /* Ya en pantalla y sin cambios estructurales: SOLO se
         * parchean los chips de likes/reacciones que difieran y,
         * desde el build 18, las zonas de comentarios por tarjeta
         * (la lista y el conteo; la caja jamás se toca). */
        PS.feedChipSyncs++;
        syncAllPostChips(posts);
        syncFeedCommentZones(posts);
        refreshBell();
        return;
      }
      if (VIEW_HTML.feed) {
        /* Volver a la pestaña: el HTML guardado, al instante. */
        PS.feedRestores++;
        content.innerHTML = VIEW_HTML.feed;
        syncAllPostChips(posts);
        syncFeedCommentZones(posts);
        observeMore("#feed-more", appendFeedChunk);
        refreshBell();
        return;
      }
    }
    PS.feedRebuilds++;
    var y = window.scrollY || 0;
    /* v0.9.4 (listas ventana): el feed pinta el primer trozo
     * (FEED_LIMIT) y un centinela; al acercarse el final se AÑADE
     * el siguiente trozo sin tocar las tarjetas ya pintadas. */
    var html = storiesStrip(lastStoryGroups) +
      '<button class="btn ghost small" data-action="refresh" style="margin-bottom:12px">' + icon("refresh") + " " + esc(t("refresh")) + "</button>" +
      (posts.length ? posts.slice(0, FEED_LIMIT).map(postCard).join("") + feedMoreHtml(posts.length) : emptyState("article", t("noPostsYet")));
    content.innerHTML = html;
    VIEW_HTML.feed = html;
    FEED_SIG = sig;
    /* Build 19 (A13): las fotos del feed (y las miniaturas de
     * historias) se calientan tras pintar: decodificadas una vez,
     * no se re-decodifican en cada reconstrucción. */
    warmImages(posts.slice(0, FEED_LIMIT).reduce(function (acc, p) {
      return acc.concat(p.photos || []);
    }, []).concat(lastStoryGroups.reduce(function (acc, g) {
      return acc.concat((g.items || []).map(function (s) { return s.photo; }));
    }, [])));
    observeMore("#feed-more", appendFeedChunk);
    /* Al repintar de verdad (dato nuevo), el scroll se conserva. */
    if (y && Math.abs((window.scrollY || 0) - y) > 2) window.scrollTo(0, y);
    refreshBell();
  }
  /* v0.9.4 (listas ventana): centinela + observador compartidos por
   * el feed y la lista de conversaciones. El trozo siguiente se
   * AÑADE al DOM (las tarjetas ya pintadas no se tocan: ni su
   * nodo, ni su scroll, ni ninguna caja abierta dentro) y el HTML
   * guardado de la vista se actualiza con el resultado. Sin
   * IntersectionObserver, el botón «Ver más» del centinela hace el
   * mismo trabajo a toques. */
  var MORE_IO = null, MORE_CB = {};
  function observeMore(sel, cb) {
    var node = $(sel);
    if (!node) return;
    MORE_CB[sel] = cb;
    if (!("IntersectionObserver" in window)) return;
    if (!MORE_IO) {
      MORE_IO = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          var sel2 = en.target.id === "feed-more" ? "#feed-more" : "#msgs-more";
          if (MORE_CB[sel2]) MORE_CB[sel2]();
        });
      }, { rootMargin: "700px" });
    }
    MORE_IO.observe(node);
  }
  function feedMoreHtml(total) {
    return total > FEED_LIMIT
      ? '<div id="feed-more" data-testid="feed-more"><button class="btn ghost small" data-action="feed-more">' + esc(t("showMore")) + "</button></div>"
      : "";
  }
  function appendFeedChunk() {
    var content = $("#content");
    if (!content || TAB !== "feed" || NAV.length) return;
    var posts = feedPostsMerged();
    var rendered = content.querySelectorAll('[data-testid="post"]').length;
    if (rendered >= posts.length) { var s0 = $("#feed-more"); if (s0) s0.remove(); return; }
    FEED_LIMIT = Math.max(FEED_LIMIT, rendered) + 15;
    var slice = posts.slice(rendered, FEED_LIMIT);
    if (!slice.length) return;
    var sentinel = $("#feed-more");
    var tmp = document.createElement("div");
    tmp.innerHTML = slice.map(postCard).join("");
    while (tmp.firstChild) content.insertBefore(tmp.firstChild, sentinel);
    if (FEED_LIMIT >= posts.length && sentinel) sentinel.remove();
    else observeMore("#feed-more", appendFeedChunk);
    VIEW_HTML.feed = content.innerHTML;
    paintPresenceBulbs();
  }
  /* v0.9.3 — esqueleto con brillo para la PRIMERA espera del feed
   * (sin foto local ni caché: el arranque en frío de verdad). En
   * cuanto el dato llega, paintFeed lo sustituye; con caché o foto
   * local nunca se ve (la pintura instantánea de la v0.9.2 manda). */
  function paintFeedSkeleton() {
    var card = '<div class="card skel-card"><div class="skel-row"><span class="skel skel-av"></span>' +
      '<span class="skel skel-line w40"></span></div><span class="skel skel-media"></span>' +
      '<span class="skel skel-line w80"></span><span class="skel skel-line w60"></span></div>';
    $("#content").innerHTML = '<div data-testid="feed-skeleton">' + card + card + "</div>";
  }
  function renderFeed() {
    /* v0.9.2: quien llama fuera de contexto (una promesa que
     * resuelve tarde, p. ej. publicar una historia) no puede
     * pintar el feed encima de otra vista. */
    if (TAB !== "feed") return;
    LAST_VIEW = renderFeed;
    if (!FEED_WARM && !VIEW_HTML.feed && !feedPostsMerged().length) paintFeedSkeleton();
    else paintFeed();
    Promise.all([soft(Drive.getFeed(ME.email), null), soft(Drive.getStories(ME.email), null)]).then(function (res) {
      FEED_WARM = true;
      if (res[1]) { lastStoryGroups = res[1]; STORIES_KNOWN = true; }
      if (TAB === "feed" && !NAV.length && !EDIT_POST_ID) paintFeed();
    });
  }

  /* ---------------- bombillo de presencia (v0.6) ----------------
   * Punto junto al NOMBRE: VERDE en línea, ROJO fuera de línea, y
   * SIN punto cuando el ajuste presenceVis de esa persona no me
   * deja verlo. Lo alimentan el listener de presencia (empuja en
   * ~1 s) y un repintado local cada 15 s que envejece las marcas
   * (ventana de 60 s) aunque no llegue ningún evento. */
  function presenceSlot(email) {
    return '<span class="presence-slot" data-presence-for="' + esc(email) + '" data-state=""></span>';
  }
  function paintPresenceBulbs() {
    var slots = $$("[data-presence-for]");
    if (!slots.length || !Drive.getPresenceState) return;
    var emails = slots.map(function (s) { return s.getAttribute("data-presence-for"); });
    var states = {};
    try { states = Drive.getPresenceState(emails) || {}; } catch (e) {}
    slots.forEach(function (s) {
      var st = states[s.getAttribute("data-presence-for")] || "hidden";
      var want = st === "online" ? "on" : (st === "offline" ? "off" : "");
      if (s.getAttribute("data-state") === want) return;
      s.setAttribute("data-state", want);
      s.innerHTML = want ? '<span class="bulb ' + want + '" data-testid="presence-dot"></span>' : "";
    });
  }

  /* ---------------- publicar ----------------
   * v0.9.4 b17 (diagnóstico de demoras): Publicar pintaba NADA
   * hasta que getAlbums volvía del portero. Ahora pinta AL
   * INSTANTE desde la caché de álbumes y el refresco en segundo
   * plano solo toca la zona de álbumes (o repinta si nadie está
   * escribiendo y la firma cambió). */
  var PUBLISH_ALBUMS_SIG = "__none__";
  function publishAlbumsSig(albums) {
    return (albums || []).map(function (a) {
      return a.id + ":" + (a.photos || []).length + ":" + (publishDraft.albumId === a.id ? 1 : 0);
    }).join(",");
  }
  function publishAlbumsHtml(albums) {
    albums = albums || [];
    if (!albums.length) return "";
    var albumBtns = albums.map(function (a) {
      return '<button class="chip' + (publishDraft.albumId === a.id ? " on" : "") +
        '" data-action="publish-album" data-album-id="' + a.id + '">' + esc(a.name) + "</button>";
    }).join("");
    var albumPhotos = "";
    var sel = albums.filter(function (a) { return a.id === publishDraft.albumId; })[0];
    if (sel) {
      albumPhotos = '<p class="empty">' + esc(t("tapPhotoToPublish")) + '</p><div class="pick-photos">' +
        sel.photos.map(function (ph) {
          return '<img src="' + ph.src + '" data-action="publish-album-photo" data-photo="' + encodeURIComponent(ph.src) +
            '" class="' + (publishDraft.photos.indexOf(ph.src) >= 0 ? "sel" : "") + '">';
        }).join("") + "</div>";
    }
    return '<div style="margin-top:14px"><div class="empty" style="padding:0 0 6px">' + esc(t("fromAlbum")) +
      ' · ' + esc(t("chooseFromAlbum")) + '</div><div style="display:flex;gap:6px;flex-wrap:wrap">' + albumBtns + "</div>" + albumPhotos + "</div>";
  }
  function paintPublish(albums) {
    albums = albums || [];
    PUBLISH_ALBUMS_SIG = publishAlbumsSig(albums);
    var previews = publishDraft.photos.length ?
      '<div class="previews">' + publishDraft.photos.map(function (src, i) {
        return '<figure><img data-testid="post-photo-preview" src="' + src + '" alt="">' +
          '<button class="rm" data-action="photo-remove" data-idx="' + i + '">×</button></figure>';
      }).join("") + "</div>" : "";
    $("#content").innerHTML =
      '<h2 class="sec">' + esc(t("whatsNew")) + "</h2>" +
      '<div class="card"><textarea class="ta" data-testid="post-text" maxlength="' + MAX_TEXT + '" placeholder="' + esc(t("writePost")) + '"></textarea>' +
      '<div class="char-count" data-testid="char-count">' + t("charCount", { n: (publishDraft.text || "").length }) + " · " + esc(t("photosMax")) + "</div>" +
      '<input class="search-input" style="margin:10px 0 0" data-testid="post-location" placeholder="' + esc(t("addLocation")) + '">' +
      previews +
      (publishDraft.video ?
        '<div class="previews"><figure>' + (publishDraft.video.poster ? '<img data-testid="post-video-preview" src="' + publishDraft.video.poster + '" alt="">' : "") +
        '<button class="rm" data-action="video-remove">×</button></figure>' +
        '<span class="char-count">' + esc(t("videoAttached", { s: publishDraft.video.duration || 0 })) + "</span></div>" : "") +
      /* v0.9.4: editor de encuesta (2–4 opciones; el texto del
       * post es la pregunta). */
      (publishDraft.pollOn ? pollEditorHtml() :
        '<div style="margin-top:12px"><button class="btn ghost small" data-action="poll-toggle" data-testid="poll-toggle">' + icon("article") + " " + esc(t("pollAdd")) + "</button></div>") +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">' +
      '<button class="btn ghost small" data-action="photo-new">' + icon("camera") + " " + esc(t("addPhoto")) + "</button>" +
      '<button class="btn ghost small" data-action="photo-video" data-testid="post-video-btn">' + icon("video") + " " + esc(t("addVideo")) + "</button>" +
      '<button class="btn" data-action="publish-submit" data-testid="publish-btn" style="margin-left:auto">' + esc(t("post")) + "</button></div>" +
      '<div id="publish-albums">' + publishAlbumsHtml(albums) + "</div>" +
      "</div>";
    var ta = $("[data-testid='post-text']");
    ta.value = publishDraft.text || "";
    var locInp = $("[data-testid='post-location']");
    if (locInp) locInp.value = publishDraft.location || "";
    ta.addEventListener("input", function () {
      if (ta.value.length > MAX_TEXT) ta.value = ta.value.slice(0, MAX_TEXT);
      publishDraft.text = ta.value;
      $("[data-testid='char-count']").textContent = t("charCount", { n: ta.value.length }) + " · " + t("photosMax");
    });
    /* v0.9.4: las opciones de la encuesta viven en el borrador
     * de publicación (sobreviven a los repintados de la vista). */
    $$(".poll-opt-input").forEach(function (inp) {
      inp.addEventListener("input", function () {
        var idx = parseInt(inp.getAttribute("data-idx"), 10);
        publishDraft.pollOptions = publishDraft.pollOptions || ["", ""];
        publishDraft.pollOptions[idx] = inp.value;
      });
    });
  }
  function renderPublish() {
    LAST_VIEW = renderPublish;
    paintPublish(Drive.getAlbumsCached ? (Drive.getAlbumsCached(ME.email, ME.email) || []) : []);
    soft(Drive.getAlbums(ME.email, ME.email), []).then(function (albums) {
      albums = albums || [];
      if (TAB !== "publish" || NAV.length) return;
      if (publishAlbumsSig(albums) === PUBLISH_ALBUMS_SIG) return;
      PUBLISH_ALBUMS_SIG = publishAlbumsSig(albums);
      var zone = $("#publish-albums");
      if (zone) zone.innerHTML = publishAlbumsHtml(albums);
    });
  }
  /* v0.9.4: editor de encuesta de la vista Publicar. */
  function pollEditorHtml() {
    var opts = publishDraft.pollOptions || ["", ""];
    return '<div class="poll-editor" data-testid="poll-editor"><div style="font-weight:700;margin-bottom:8px">' + esc(t("pollTitle")) + "</div>" +
      opts.map(function (o, i) {
        return '<div class="poll-row"><input class="poll-opt-input" data-testid="poll-opt-' + i + '" data-idx="' + i + '" maxlength="60" placeholder="' + esc(t("pollOptionPh", { n: i + 1 })) + '" value="' + esc(o) + '">' +
          (opts.length > 2 ? '<button class="rm-inline" data-action="poll-opt-del" data-idx="' + i + '">×</button>' : "") + "</div>";
      }).join("") +
      '<div style="display:flex;gap:8px;margin-top:6px">' +
      (opts.length < 4 ? '<button class="btn ghost small" data-action="poll-opt-add">' + esc(t("pollAddOption")) + "</button>" : "") +
      '<button class="btn ghost small" data-action="poll-toggle">' + esc(t("cancel")) + "</button></div></div>";
  }

  /* ---------------- personas / amigos / búsqueda ---------------- */
  function personRow(m) {
    var act = "";
    if (m.relation === "friend") act = '<span class="chip on">' + icon("check") + " " + esc(t("friendsNow")) + "</span>";
    else if (m.relation === "outgoing") act = '<span class="chip">' + esc(t("requestSent")) + "</span>";
    else if (m.relation === "incoming") act = '<span class="chip on">' + esc(t("incomingRequests")) + "</span>";
    else if (m.privacy && m.privacy.requests === "none") act = '<span class="chip">' + icon("lock") + " " + esc(t("requestsPaused")) + "</span>";
    else act = '<button class="btn small" data-action="friend-add" data-email="' + esc(m.email) + '">' + esc(t("addFriend")) + "</button>";
    return '<div class="person" data-testid="person" data-email="' + esc(m.email) + '" data-action="open-profile" data-email-link="' + esc(m.email) + '">' +
      '<img src="' + m.photo + '" alt=""><div class="sp"><div class="nm">' + esc(m.name) + presenceSlot(m.email) +
      (m.email === ADMIN ? adminBadge() : "") + '</div><div class="un">' + (m.username ? "@" + esc(m.username) : "") +
      '</div><div class="ph">' + esc(m.phrase || "") + "</div></div>" + act + "</div>";
  }
  /* Buscador (Batería 2 nº 37): por nombre, por @usuario y por correo
   * EXACTO (un fragmento de correo no encuentra a nadie). v0.6: se
   * responde desde el directorio YA conocido (pintado al instante) y
   * la red refresca el directorio en segundo plano. */
  function directoryList(filter) {
    var applyFilter = function (list) {
      if (filter && filter.trim()) {
        var q = filter.trim().toLowerCase();
        var qu = q.replace(/^@+/, "");
        return list.filter(function (m) {
          return m.name.toLowerCase().indexOf(q) >= 0 ||
                 (m.username || "").indexOf(qu) >= 0 ||
                 m.email.toLowerCase() === q;
        });
      }
      return list;
    };
    var cached = Object.keys(DIR).filter(function (e) { return e !== ME.email; })
      .map(function (e) { return DIR[e]; });
    soft(Drive.getDirectory(ME.email), []).then(function (list) { mergeDirectory(list); });
    if (cached.length) return Promise.resolve(applyFilter(cached));
    return soft(Drive.getDirectory(ME.email), []).then(function (list) {
      mergeDirectory(list);
      return applyFilter(list);
    });
  }
  /* Amigos: se pinta AL INSTANTE desde lo ya conocido (solicitudes,
   * amigos y directorio cacheados al entrar y tras cada acción) y se
   * refresca en segundo plano; el refresco solo repinta si el
   * buscador no está en uso, para no robarle el texto a nadie. */
  function renderFriends() {
    LAST_VIEW = renderFriends;
    /* v0.9.2: las solicitudes llegan por el listener de Firestore
     * (enganchado al arrancar); entrar en la pestaña ya no dispara
     * ningún refresco legado del portero (eliminado). */
    paintFriends();
    Promise.all([soft(Drive.getIncomingRequests(ME.email), null), soft(Drive.getFriends(ME.email), null),
                 soft(Drive.getDirectory(ME.email), null)])
      .then(function (res) {
        if (res[0]) REQ_CACHE = res[0];
        if (res[1]) { FRIENDS_LIST = res[1]; MY_FRIENDS = {}; res[1].forEach(function (f) { MY_FRIENDS[f.email] = true; }); }
        if (res[2]) mergeDirectory(res[2]);
        if (TAB !== "friends" || NAV.length) return;
        var input = $("[data-testid='people-search']");
        if (input && (input.value || document.activeElement === input)) return;
        /* Solo se repinta si algo CAMBIÓ: repintar lo mismo
         * reemplazaría filas que el usuario está a punto de tocar.
         * Pero los bombillos de presencia SÍ se refrescan siempre:
         * un cambio de visibilidad (p. ej. a «Nadie») no altera la
         * firma y el bombillo quedaría con el estado viejo. */
        if (friendsSignature() === FRIENDS_SIG) { paintPresenceBulbs(); return; }
        paintFriends();
      });
  }
  var FRIENDS_SIG = "";
  function friendsSignature() {
    var dirSig = Object.keys(DIR).sort().map(function (e) {
      return e + ":" + (DIR[e].relation || "");
    }).join(",");
    return JSON.stringify([REQ_CACHE.map(function (r) { return r.id; }),
      FRIENDS_LIST.map(function (f) { return f.email; }), dirSig]);
  }
  function paintFriends() {
    var reqs = REQ_CACHE, friends = FRIENDS_LIST;
    var dir = Object.keys(DIR).filter(function (e) { return e !== ME.email; })
      .map(function (e) { return DIR[e]; });
    var html = '<h2 class="sec">' + esc(t("incomingRequests")) + "</h2>";
    html += reqs.length ? reqs.map(function (r) {
      return '<div class="person" data-testid="request" data-request-id="' + r.id + '"><img src="' + r.member.photo + '" alt="">' +
        '<div class="sp"><div class="nm">' + esc(r.member.name) + '</div><div class="ph">' + esc(r.member.email) + "</div></div>" +
        '<button class="btn small" data-action="req-accept" data-request-id="' + r.id + '">' + esc(t("accept")) + "</button>" +
        '<button class="btn ghost small" data-action="req-reject" data-request-id="' + r.id + '">' + esc(t("reject")) + "</button></div>";
    }).join("") : emptyState("users", t("noRequests"));
    html += '<h2 class="sec">' + esc(t("searchPeople")) + "</h2>" +
      '<input class="search-input" data-testid="people-search" placeholder="' + esc(t("searchByAll")) + '">' +
      '<div id="dir-list">' + (dir.length ? dir.map(personRow).join("") : '<p class="empty">' + esc(t("noResults")) + "</p>") + "</div>";
    html += '<h2 class="sec">' + esc(t("myFriends")) + "</h2>";
    html += friends.length ? friends.map(function (f) {
      return '<div class="person" data-testid="friend" data-email="' + esc(f.email) + '" data-action="open-profile" data-email-link="' + esc(f.email) + '">' +
        '<img src="' + f.photo + '" alt=""><div class="sp"><div class="nm">' + esc(f.name) + presenceSlot(f.email) + '</div><div class="ph">' + esc(f.phrase || "") + "</div></div></div>";
    }).join("") : emptyState("users", t("noFriendsYet"));
    $("#content").innerHTML = html;
    FRIENDS_SIG = friendsSignature();
    paintPresenceBulbs();
    var input = $("[data-testid='people-search']");
    input.addEventListener("input", function () {
      directoryList(input.value).then(function (list) {
        var box = $("#dir-list");
        if (box) { box.innerHTML = list.length ? list.map(personRow).join("") : '<p class="empty">' + esc(t("noResults")) + "</p>"; paintPresenceBulbs(); }
      });
    });
  }
  function renderSearch(freshNav) {
    NOTIF_OPEN = false;
    LAST_VIEW = function () { renderSearch(false); };
    if (freshNav !== false) NAV.push(function () { showTab(TAB); });
    $("#content").innerHTML = '<button class="back-btn" data-action="back">' + icon("chevronLeft") + " " + esc(t("back")) + "</button>" +
      '<h2 class="sec">' + esc(t("searchPeople")) + "</h2>" +
      '<input class="search-input" data-testid="search-input" placeholder="' + esc(t("searchByAll")) + '">' +
      '<div id="search-results"></div>';
    var input = $("[data-testid='search-input']");
    function run() {
      directoryList(input.value).then(function (list) {
        $("#search-results").innerHTML = list.length ? list.map(personRow).join("") : '<p class="empty">' + esc(t("noResults")) + "</p>";
      });
    }
    input.addEventListener("input", run);
    run();
    input.focus();
  }

  /* ---------------- avisos (Batería 2 §F) ----------------
   * Centro de avisos interno alimentado por la capa de datos (en la
   * red real, el portero añade un aviso a notifications.json en cada
   * evento: solicitud, aceptación, comentario, like, reacción,
   * mensaje y publicación de un amigo). La campana de la cabecera
   * lleva el contador de no leídos. */
  var NOTIF_ICONS = { request: "userPlus", request_accepted: "check", comment: "comment",
                      like: "heart", reaction: "heart", message: "chat", friend_post: "article",
                      birthday: "gift" };
  function notifText(n) {
    var m = memberOf(n.from);
    var key = { request: "notifRequest", request_accepted: "notifAccepted", comment: "notifComment",
                like: "notifLike", reaction: "notifReaction", message: "notifMessage",
                friend_post: "notifPost", birthday: "notifBirthday" }[n.type] || "notifPost";
    return t(key, { name: m.name });
  }
  /* v0.9.4: cumpleaños de amigos — al entrar (y una sola vez al
   * día por aparato; el adaptador además deduplica por amigo y
   * año) se mira si algún amigo cumple hoy y se le deja el aviso
   * en MI buzón por el canal de notificaciones, respetando la
   * preferencia «birthdays» de Ajustes. */
  function checkBirthdays() {
    if (!ME || !Drive.getFriendBirthdays || !Drive.notifyBirthday) return;
    var today = new Date();
    var stamp = today.getFullYear() + "-" + (today.getMonth() + 1) + "-" + today.getDate();
    try {
      if (localStorage.getItem("js_bday_seen_" + ME.email) === stamp) return;
      localStorage.setItem("js_bday_seen_" + ME.email, stamp);
    } catch (e) {}
    Drive.getFriendBirthdays(ME.email).then(function (list) {
      (list || []).forEach(function (f) {
        var parts = String(f.birthdate || "").split("-");
        if (parts.length !== 3) return;
        if (parseInt(parts[1], 10) === today.getMonth() + 1 &&
            parseInt(parts[2], 10) === today.getDate()) {
          Drive.notifyBirthday(ME.email, f.email).then(function (made) {
            if (made) refreshBell();
          }).catch(function () {});
        }
      });
    }).catch(function () {});
  }
  function refreshBell() {
    var badge = $("#bell-badge");
    if (!badge || !ME) return;
    soft(Drive.getNotifications(ME.email), { notifications: [], unread: 0 }).then(function (res) {
      var n = (res && res.unread) || 0;
      badge.style.display = n > 0 ? "flex" : "none";
      badge.textContent = n > 99 ? "99" : String(n);
    });
  }
  function renderNotifications(freshNav) {
    LAST_VIEW = function () { renderNotifications(false); };
    NOTIF_OPEN = true;
    if (freshNav !== false) NAV.push(function () { showTab(TAB); });
    soft(Drive.getNotifications(ME.email), { notifications: [], unread: 0 }).then(function (res) {
      var list = (res && res.notifications) || [];
      var html = '<button class="back-btn" data-action="back">' + icon("chevronLeft") + " " + esc(t("back")) + "</button>" +
        '<h2 class="sec">' + icon("bell") + " " + esc(t("notifications")) + "</h2>";
      html += list.length ? list.map(function (n) {
        var m = memberOf(n.from);
        return '<div class="person notif' + (n.read ? "" : " unread") + '" data-testid="notif" data-type="' + esc(n.type) +
          '" data-action="notif-open" data-from="' + esc(n.from) + '" data-ntype="' + esc(n.type) + '">' +
          '<img src="' + m.photo + '" alt=""><div class="sp"><div class="ntx">' + esc(notifText(n)) + "</div>" +
          '<div class="ph">' + relTime(n.ts) + "</div></div>" +
          '<span class="notif-ic">' + icon(NOTIF_ICONS[n.type] || "bell") + "</span>" +
          (n.read ? "" : '<span class="unread-dot"></span>') + "</div>";
      }).join("") : emptyState("bell", t("noNotifications"));
      $("#content").innerHTML = html;
      window.scrollTo(0, 0);
      soft(Drive.markNotificationsRead(ME.email), true).then(refreshBell);
    });
  }

  /* ---------------- mensajes ---------------- */
  /* Mensajes: se pinta AL INSTANTE desde las cachés (conversaciones
   * del listener, amigos y directorio ya conocidos) y se refresca en
   * segundo plano — cambiar a esta pestaña ya no espera a la red. */
  function renderMessages() {
    LAST_VIEW = renderMessages;
    NOTIF_OPEN = false;
    /* v0.9.2: fuera el reseteo de la firma — volver a la pestaña ya
     * no fuerza una reconstrucción: paintMessages repinta solo si
     * la firma cambió o si la vista no está en pantalla. */
    paintMessages();
    Promise.all([soft(Drive.getConversations(ME.email), null), soft(Drive.getFriends(ME.email), null),
                 soft(Drive.getMember(ADMIN), null)]).then(function (res) {
      if (res[1]) { FRIENDS_LIST = res[1]; }
      if (res[2]) DIR[ADMIN] = res[2];
      if (TAB === "messages" && !CHAT_OPEN && !NAV.length) paintMessages();
    });
  }
  var MSGS_SIG = "";
  function callPreviewText(call) {
    if (!call) return "";
    if (call.outcome === "completed") return t("callLogCompleted");
    if (call.outcome === "declined") return t("callLogDeclined");
    return t("callLogMissed");
  }
  /* v0.9.4: fila de conversación (compartida por la pintura
   * completa y por el añadido por trozos). Los fijados llevan su
   * marca; el orden lo decide paintMessages. */
  var MSGS_LAST = { ordered: [], arch: [], presence: {} };
  function convRowHtml(c, presence, pinned) {
    var preview = c.last.call ? callPreviewText(c.last.call)
      : (c.last.text || (c.last.photo ? t("photoMsg") : (c.last.audio ? t("voiceMsg") : "")));
    var st = presence[c["with"]] || "hidden";
    var bulb = st === "online" ? '<span class="bulb on" data-testid="presence-dot"></span>'
             : (st === "offline" ? '<span class="bulb off" data-testid="presence-dot"></span>' : "");
    return '<div class="person' + (pinned ? " pinned" : "") + '" data-testid="conversation" data-email="' + esc(c.with) + '" data-action="open-chat" data-email-link="' + esc(c.with) + '">' +
      '<img src="' + c.member.photo + '" alt=""><div class="sp"><div class="nm">' + esc(c.member.name) + bulb +
      (pinned ? '<span class="pin-mark" data-testid="conv-pinned">' + icon("pin") + "</span>" : "") +
      '</div><div class="chat-list-msg">' + esc(preview) + "</div></div>" +
      (c.unread ? '<span class="unread-badge" data-testid="conv-unread">' + c.unread + "</span>" : "") + "</div>";
  }
  function paintMessages() {
    var convs = [];
    try { convs = Drive.getConversationsCached(ME.email) || []; } catch (e) { convs = []; }
    var friends = FRIENDS_LIST;
    var admin = DIR[ADMIN] || null;
    var presence = Drive.getPresenceState ? Drive.getPresenceState(convs.map(function (c) { return c["with"]; })) : {};
    /* v0.9.4: mis listas (fijados primero; archivados fuera de la
     * lista principal, en su sección). Viven en MY_EXTRAS y entran
     * en la firma: fijar o archivar repinta la lista, nada más. */
    var lists = (MY_EXTRAS && MY_EXTRAS.chatLists) || { pinned: [], archived: [] };
    var isPinned = {}, isArch = {};
    (lists.pinned || []).forEach(function (e) { isPinned[e] = true; });
    (lists.archived || []).forEach(function (e) { isArch[e] = true; });
    var main = convs.filter(function (c) { return !isArch[c["with"]]; });
    var ordered = main.filter(function (c) { return isPinned[c["with"]]; })
      .concat(main.filter(function (c) { return !isPinned[c["with"]]; }));
    var arch = convs.filter(function (c) { return isArch[c["with"]]; });
    MSGS_LAST = { ordered: ordered, arch: arch, presence: presence, isPinned: isPinned };
    /* Firma anti-repintado: si nada cambió (ni conversaciones, ni
     * no leídos, ni presencia), no se toca el DOM — repintar lo
     * mismo reemplazaría la fila que el usuario va a tocar. */
    var sig = JSON.stringify([convs.map(function (c) {
      return [c["with"], c.last.ts, c.unread, c.last.call ? c.last.call.outcome : ""];
    }), friends.map(function (f) { return f.email; }), presence, !!admin,
       lists, ARCHIVED_OPEN ? 1 : 0, MSGS_LIMIT]);
    /* v0.9.2 (puerta de diagnóstico): el «ya está pintada» se
     * comprueba contra el MARCADOR de esta vista, no contra
     * clases genéricas — la versión anterior aceptaba un «.empty»
     * de OTRA vista (Ajustes) como prueba y la lista de
     * conversaciones no se pintaba nunca al volver de Ajustes con
     * la misma firma. */
    if (sig === MSGS_SIG && $("#content").querySelector("[data-testid='messages-view']")) return;
    MSGS_SIG = sig;
    var html = '<h2 class="sec" data-testid="messages-view">' + esc(t("conversations")) + "</h2>";
    /* Canal directo al admin (nº 46): cualquiera puede escribirle
     * aunque no sea su amigo. Es la excepción a «mensajes solo entre
     * amigos». El admin NO puede leer mensajes ajenos (nº 41): su
     * panel no tiene acceso a conversaciones de otros. */
    if (ME.email !== ADMIN && admin) {
      html += '<div class="person" data-testid="contact-admin" data-action="open-chat" data-email="' + esc(ADMIN) + '" data-email-link="' + esc(ADMIN) + '">' +
        '<img src="' + admin.photo + '" alt=""><div class="sp"><div class="nm">' + esc(admin.name) + adminBadge() +
        '</div><div class="chat-list-msg">' + icon("shield") + " " + esc(t("contactAdmin")) + "</div></div></div>";
    }
    if (friends.length) {
      html += '<div class="friends-strip">' + friends.map(function (f) {
        return '<button class="fr" data-action="open-chat" data-email="' + esc(f.email) + '"><img src="' + f.photo + '" alt=""><span class="nm">' + esc(f.name.split(" ")[0]) + "</span></button>";
      }).join("") + "</div>";
    }
    /* v0.9.4 (listas ventana): primer trozo + centinela. */
    html += ordered.length ? ordered.slice(0, MSGS_LIMIT).map(function (c) {
      return convRowHtml(c, presence, !!isPinned[c["with"]]);
    }).join("") + (ordered.length > MSGS_LIMIT
      ? '<div id="msgs-more" data-testid="msgs-more"><button class="btn ghost small" data-action="msgs-more">' + esc(t("showMore")) + "</button></div>" : "")
      : emptyState("chat", t("noConversations"));
    /* v0.9.4: sección de archivados (plegada por defecto). */
    if (arch.length) {
      html += '<button class="archived-head" data-action="archived-toggle" data-testid="archived-head">' +
        icon("folder") + " " + esc(t("archivedChats")) + " (" + arch.length + ")" +
        '<span class="archived-arrow">' + icon(ARCHIVED_OPEN ? "chevronLeft" : "chevronRight") + "</span></button>";
      if (ARCHIVED_OPEN) {
        html += arch.map(function (c) {
          return '<div class="person archived-row" data-testid="conversation-archived" data-email="' + esc(c.with) + '">' +
            '<img src="' + c.member.photo + '" alt=""><div class="sp"><div class="nm">' + esc(c.member.name) +
            '</div><div class="chat-list-msg">' + esc(t("archivedChats")) + "</div></div>" +
            '<button class="btn ghost small" data-action="conv-unarchive" data-email="' + esc(c.with) + '">' + esc(t("unarchiveChat")) + "</button></div>";
        }).join("");
      }
    }
    $("#content").innerHTML = html;
    observeMore("#msgs-more", appendMsgsChunk);
  }
  function appendMsgsChunk() {
    var content = $("#content");
    if (!content || TAB !== "messages" || CHAT_OPEN || NAV.length) return;
    var ordered = MSGS_LAST.ordered || [];
    var rendered = content.querySelectorAll('[data-testid="conversation"]').length;
    if (rendered >= ordered.length) { var s0 = $("#msgs-more"); if (s0) s0.remove(); return; }
    MSGS_LIMIT = Math.max(MSGS_LIMIT, rendered) + 25;
    var slice = ordered.slice(rendered, MSGS_LIMIT);
    if (!slice.length) return;
    var sentinel = $("#msgs-more");
    var tmp = document.createElement("div");
    tmp.innerHTML = slice.map(function (c) {
      return convRowHtml(c, MSGS_LAST.presence, !!MSGS_LAST.isPinned[c["with"]]);
    }).join("");
    while (tmp.firstChild) content.insertBefore(tmp.firstChild, sentinel);
    if (MSGS_LIMIT >= ordered.length && sentinel) sentinel.remove();
    else observeMore("#msgs-more", appendMsgsChunk);
    /* La firma incluye MSGS_LIMIT: sin invalidarla, el próximo
     * evento con la misma firma saltaría la pintura y el trozo
     * añadido se perdería en la siguiente reconstrucción. */
    MSGS_SIG = "";
  }
  function chatMsgsHtml(msgs) {
    return msgs.map(function (x) {
      if (x.call) {
        var dur = x.call.durationMs ? " · " + fmtDuration(x.call.durationMs) : "";
        var label = x.call.outcome === "completed" ? t("callLogCompleted")
          : (x.call.outcome === "declined" ? t("callLogDeclined") : t("callLogMissed"));
        return '<div class="msg-call" data-testid="msg-call" data-outcome="' + esc(x.call.outcome || "") + '">' +
          icon(x.call.type === "video" ? "video" : "phone") + " " + esc(label) + esc(dur) + "</div>";
      }
      var inner = "";
      /* v0.9.4: la cita viaja dentro del mensaje; tocarla salta a
       * la burbuja original (si está fuera de la ventana pintada,
       * la ventana se abre hasta incluirla). */
      if (x.quote && x.quote.id) {
        var qm = memberOf(x.quote.from);
        inner += '<button class="msg-quote" data-action="quote-jump" data-msg-id="' + esc(x.quote.id) + '" data-testid="msg-quote">' +
          "<b>" + esc(qm.name) + "</b><span>" + esc(x.quote.text || (x.quote.photo ? t("photoMsg") : "")) + "</span></button>";
      }
      if (x.media && x.media.kind === "video") {
        MSG_MEDIA[x.id] = x.media;
        inner += '<div class="msg-video" data-testid="msg-video" data-action="msg-video-open" data-msg-id="' + x.id + '">' +
          (x.photo ? '<img src="' + x.photo + '" alt="">' : "") + '<span class="play-badge">' + icon("video") + "</span></div>";
      } else if (x.photo) inner += '<img class="msg-photo" data-testid="msg-photo" src="' + x.photo + '" alt="">';
      if (x.audio) inner += '<audio class="msg-audio" data-testid="msg-audio" controls src="' + x.audio + '"></audio>';
      if (x.text) inner += esc(x.text);
      if (x.failed) inner += '<span class="msg-status failed" data-testid="msg-failed">' + esc(t("msgFailed")) +
        ' <button class="retry-btn" data-action="msg-retry" data-msg-id="' + esc(x.id) + '" data-email="' + esc(x.to) + '">' + esc(t("retry")) + "</button></span>";
      /* Build 19 (A4): un adjunto SUBIENDO enseña su progreso
       * dentro de la burbuja (antes el mensaje ni existía hasta
       * que la subida terminaba). */
      else if (x.pending) inner += '<span class="msg-status" data-testid="msg-status">' +
        (typeof x.progress === "number" && (x.media || x.photo)
          ? esc(t("uploadingMsg", { n: Math.round(Math.max(0, Math.min(1, x.progress)) * 100) }))
          : esc(t("sendingMsg"))) + "</span>";
      return '<div class="bubble ' + (x.from === ME.email ? "me" : "them") + (x.pending ? " pending" : "") + (x.failed ? " failed" : "") + '"' +
        ' data-msg-id="' + esc(x.id) + '"' +
        (x.failed ? ' data-testid="msg-failed-bubble"' : (x.pending ? ' data-testid="msg-pending"' : ' data-testid="msg"')) + ">" + inner + msgReactionsHtml(x) + "</div>" +
        (x.from === ME.email && x.seen ? '<div class="msg-seen" data-testid="msg-seen">' + icon("check") + icon("check") + "</div>" : "");
    }).join("");
  }
  /* v0.9.4 (build 15): reacciones de UNA burbuja — chips con el
   * conteo (la forma de posts: {emoji: [correos]}); tocar un chip
   * alterna MI reacción. Se pintan dentro de la burbuja y se
   * parchean EN SITIO (patchMsgReactions): ni mi toque ni la
   * confirmación reconstruyen el chat. */
  function msgReactionsHtml(x) {
    var r = x.reactions || {};
    var keys = Object.keys(r).filter(function (k) { return (r[k] || []).length; });
    if (!keys.length) return "";
    return '<div class="msg-reactions" data-testid="msg-reactions">' + keys.map(function (e) {
      var users = r[e] || [];
      var on = users.indexOf(ME.email) >= 0;
      return '<button class="chip msg-rchip' + (on ? " on" : "") + '" data-action="msg-react" data-msg-id="' + esc(x.id) + '" data-emoji="' + e + '">' + e +
        ' <span class="n" data-testid="msg-reaction-count" data-emoji="' + e + '">' + users.length + "</span></button>";
    }).join("") + "</div>";
  }
  function patchMsgReactions(msgId) {
    var box = $("#chat-msgs");
    if (!box || !CHAT_OPEN) return;
    var bubble = box.querySelector('.bubble[data-msg-id="' + msgId + '"]');
    if (!bubble) return;
    var msg = (CHAT_MSGS[CHAT_OPEN] || []).filter(function (x) { return x.id === msgId; })[0];
    if (!msg) return;
    var html = msgReactionsHtml(msg);
    var cur = bubble.querySelector(".msg-reactions");
    if (!html) { if (cur) cur.remove(); return; }
    if (cur) cur.outerHTML = html;
    else {
      var tmp = document.createElement("div");
      tmp.innerHTML = html;
      bubble.appendChild(tmp.firstChild);
    }
  }
  /* Volteo LOCAL de mi reacción (mismo algoritmo que el
   * adaptador): la burbuja responde en este tick; la confirmación
   * del adaptador solo parchea si el estado confirmado difiere.
   * El volteo se hace sobre una COPIA que reemplaza la entrada de
   * la caché — la misma corrección de la v0.9.2 para los posts:
   * en modo demo la caché comparte referencia con el estado del
   * MockDrive, y mutarla hacía que el toggle del adaptador
   * interpretara la reacción ya puesta y la quitara (el volteo y
   * la confirmación se cancelaban; hallazgo de la puerta del
   * build 15, corregido en la versión). */
  function flipMsgReactionLocal(msgId, emoji) {
    var list = CHAT_MSGS[CHAT_OPEN] || [];
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === msgId) { idx = i; break; }
    if (idx < 0) return null;
    var m = Object.assign({}, list[idx]);
    var r = {};
    Object.keys(m.reactions || {}).forEach(function (k) { r[k] = (m.reactions[k] || []).slice(); });
    r[emoji] = r[emoji] || [];
    var i = r[emoji].indexOf(ME.email);
    if (i < 0) r[emoji].push(ME.email); else r[emoji].splice(i, 1);
    if (!r[emoji].length) delete r[emoji];
    m.reactions = r;
    list[idx] = m;
    return m;
  }
  function fmtDuration(ms) {
    var s = Math.round((ms || 0) / 1000);
    return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
  }
  /* v0.9.4 build 19 (A6 de la auditoría completa) — parcheo POR
   * BURBUJA: hasta el build 18 cada evento del chat reconstruía
   * TODAS las burbujas de la ventana (60 nodos nuevos por un
   * mensaje que llega: medido). Ahora cada mensaje es una UNIDAD
   * (su burbuja + su «visto» si lo lleva; las entradas de llamada
   * se identifican por su propio HTML, inmutable) y solo se
   * reemplazan las unidades cuyo HTML cambió y se añaden las
   * nuevas al final. Cualquier otra diferencia (orden distinto,
   * ventana distinta, botón «anteriores» que aparece o
   * desaparece, salto a una cita) cae a la reconstrucción de
   * siempre: el parche es una vía rápida, no un riesgo. */
  function chatUnitsOf(box) {
    var units = [];
    var nodes = Array.prototype.slice.call(box.childNodes);
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.nodeType !== 1) continue;
      if (n.classList.contains("chat-earlier")) { units.push({ key: "__earlier", nodes: [n], html: n.outerHTML }); continue; }
      if (n.classList.contains("bubble")) {
        var grp = [n];
        var nx = nodes[i + 1];
        if (nx && nx.nodeType === 1 && nx.classList.contains("msg-seen")) { grp.push(nx); i++; }
        units.push({ key: "msg:" + n.getAttribute("data-msg-id"), nodes: grp,
                     html: grp.map(function (x) { return x.outerHTML; }).join("") });
        continue;
      }
      if (n.classList.contains("msg-call")) { units.push({ key: "html:" + n.outerHTML, nodes: [n], html: n.outerHTML }); continue; }
      return null;
    }
    return units;
  }
  function tryPatchChatUnits(box, units) {
    var cur = chatUnitsOf(box);
    if (!cur) return false;
    if (cur.length > units.length) return false;
    for (var i = 0; i < cur.length; i++) {
      if (cur[i].key !== units[i].key) return false;
    }
    /* Prefijo idéntico en claves: se parchean las unidades con
     * HTML distinto y se añaden las nuevas al final. */
    for (var j = 0; j < cur.length; j++) {
      if (cur[j].html === units[j].html) continue;
      var tmp = document.createElement("div");
      tmp.innerHTML = units[j].html;
      var first = cur[j].nodes[0];
      while (tmp.firstChild) box.insertBefore(tmp.firstChild, first);
      cur[j].nodes.forEach(function (n) { if (n.parentNode === box) box.removeChild(n); });
    }
    if (units.length > cur.length) {
      var tmp2 = document.createElement("div");
      tmp2.innerHTML = units.slice(cur.length).map(function (u) { return u.html; }).join("");
      while (tmp2.firstChild) box.appendChild(tmp2.firstChild);
    }
    return true;
  }
  /* Repinta SOLO la zona de mensajes del chat abierto (v0.5): así un
   * mensaje que llega en vivo no destruye lo que el usuario está
   * escribiendo en la caja. */
  function paintChatMessages(other) {
    var box = $("#chat-msgs");
    if (!box || CHAT_OPEN !== other) return;
    var nearBottom = (window.innerHeight + window.scrollY) >= (document.body.scrollHeight - 260);
    Drive.getMessagesLive(ME.email, other).then(function (msgs) {
      var box2 = $("#chat-msgs");
      if (!box2 || CHAT_OPEN !== other) return;
      CHAT_MSGS[other] = msgs;
      /* v0.9.4 (listas ventana): del historial solo se pinta la
       * COLA (CHAT_SHOWN, 60 por defecto); «Ver anteriores» abre
       * la ventana hacia atrás. La cola siempre va entera: un
       * mensaje nuevo nunca queda fuera. */
      var shown = CHAT_SHOWN[other] || 60;
      var slice = msgs.slice(Math.max(0, msgs.length - shown));
      /* Build 19 (A13): las miniaturas de la ventana se calientan
       * en segundo plano (decodificadas una sola vez). */
      warmImages(slice.map(function (m) { return m.photo; }));
      /* Build 19 (A6): vía rápida por burbuja — si la estructura
       * es la misma y solo cambian/crecen las unidades, no se
       * reconstruye nada más (el salto a cita usa la vía de
       * siempre). */
      if (!CHAT_JUMP_ID && box2.childNodes.length) {
        var units = [];
        if (msgs.length > slice.length) units.push({ key: "__earlier", html: '<button class="chat-earlier" data-action="chat-earlier" data-testid="chat-earlier">' + esc(t("loadEarlier")) + "</button>" });
        slice.forEach(function (m) {
          units.push({ key: m.call ? ("html:" + chatMsgsHtml([m])) : ("msg:" + m.id), html: chatMsgsHtml([m]) });
        });
        if (tryPatchChatUnits(box2, units)) {
          var inp2 = $("input[data-testid='chat-input']");
          var typing2 = !!(inp2 && document.activeElement === inp2 && (inp2.value || "").length > 0);
          if (nearBottom && !typing2) window.scrollTo(0, document.body.scrollHeight);
          return;
        }
      }
      var html = (msgs.length > slice.length
        ? '<button class="chat-earlier" data-action="chat-earlier" data-testid="chat-earlier">' + esc(t("loadEarlier")) + "</button>" : "") +
        chatMsgsHtml(slice);
      box2.innerHTML = html;
      /* v0.9.4: salto a un mensaje citado — si el original quedó
       * fuera de la ventana, se abre la ventana entera y se
       * repinta una sola vez antes de saltar. */
      if (CHAT_JUMP_ID) {
        var target = box2.querySelector('[data-msg-id="' + CHAT_JUMP_ID + '"]');
        if (!target && msgs.length > slice.length) {
          CHAT_SHOWN[other] = msgs.length;
          box2.innerHTML = chatMsgsHtml(msgs);
          target = box2.querySelector('[data-msg-id="' + CHAT_JUMP_ID + '"]');
        }
        if (target) flashBubble(target);
        CHAT_JUMP_ID = null;
        return;
      }
      /* v0.9.2 (Frente 6): la caja del chat vive FUERA de
       * #chat-msgs (hermana), así que repintar los mensajes nunca
       * la toca; y si el usuario está escribiendo un borrador, no
       * se fuerza el scroll: su texto, foco y posición quedan
       * intactos aunque entren mensajes. */
      var input = $("input[data-testid='chat-input']");
      var typing = !!(input && document.activeElement === input && (input.value || "").length > 0);
      if (nearBottom && !typing) window.scrollTo(0, document.body.scrollHeight);
    });
  }
  /* v0.9.4: salto visual a una burbuja (cita): se centra y se
   * marca un instante con un anillo violeta (solo box-shadow). */
  function flashBubble(b) {
    try { b.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) { b.scrollIntoView(); }
    b.classList.add("flash");
    setTimeout(function () { b.classList.remove("flash"); }, 1300);
  }
  function jumpToMessage(id) {
    var box = $("#chat-msgs");
    var b = box && box.querySelector('[data-msg-id="' + id + '"]');
    if (b) { flashBubble(b); return; }
    CHAT_JUMP_ID = id;
    if (CHAT_OPEN) paintChatMessages(CHAT_OPEN);
  }
  /* v0.9.4: la cita en curso se enseña sobre la barra del chat
   * (nombre + extracto) y se puede cancelar; al enviar viaja
   * dentro del mensaje. */
  function paintQuoteBar() {
    var z = $("#quote-bar");
    if (!z) return;
    if (!CHAT_QUOTE) { z.innerHTML = ""; return; }
    var m = memberOf(CHAT_QUOTE.from);
    z.innerHTML = '<div class="quote-bar" data-testid="quote-bar"><div class="qb-tx"><b>' + esc(m.name) + "</b><span>" +
      esc(CHAT_QUOTE.text || t("photoMsg")) + "</span></div>" +
      '<button class="rm-inline" data-action="quote-cancel" aria-label="×">×</button></div>';
  }
  function paintChatPresence(other) {
    var el = $("#chat-presence");
    if (!el || CHAT_OPEN !== other) return;
    var st = "hidden";
    try { st = (Drive.getPresenceState ? Drive.getPresenceState([other])[other] : null) || "hidden"; } catch (e) {}
    el.innerHTML = st === "online" ? '<span class="bulb on" data-testid="presence-dot"></span> ' + esc(t("onlineNow"))
      : (st === "offline" ? '<span class="bulb off" data-testid="presence-dot"></span> ' + esc(t("offlineNow")) : "");
  }
  /* El chat se pinta AL INSTANTE (v0.6): cabecera con bombillo y
   * botones de llamada, mensajes desde lo vivo/cacheado, y el
   * histórico completo refresca en segundo plano sin bloquear. */
  function renderChat(other, freshNav) {
    LAST_VIEW = function () { renderChat(other, false); };
    NOTIF_OPEN = false;
    CHAT_OPEN = other;
    CHAT_QUOTE = null;
    if (freshNav !== false) NAV.push(function () { showTab("messages"); });
    var m = memberOf(other);
    /* Arreglo build 16 (nota a del dueño): la cabecera del chat —
     * con los botones de llamada y videollamada — queda FIJA
     * bajo la barra de la app mientras los mensajes se desplazan:
     * antes vivía en la tarjeta .person dentro del flujo y los
     * botones se perdían al hacer scroll. La cabecera es sticky
     * dentro del mismo scroll de la ventana (como la appbar) y
     * conserva los mismos data-action/data-testid de siempre. */
    $("#content").innerHTML =
      '<div class="chat-topbar" data-testid="chat-topbar">' +
      '<button class="icon-btn chat-back" data-action="back" title="' + esc(t("back")) + '">' + icon("chevronLeft") + "</button>" +
      '<img src="' + m.photo + '" alt=""><div class="sp"><div class="nm">' + esc(m.name) + "</div>" +
      '<div class="ph" id="chat-presence"></div></div>' +
      '<div class="chat-call-btns">' +
      '<button class="icon-btn" data-action="call-voice" data-email="' + esc(other) + '" data-testid="call-voice-btn" title="' + esc(t("callVoice")) + '">' + icon("phone") + "</button>" +
      '<button class="icon-btn" data-action="call-video" data-email="' + esc(other) + '" data-testid="call-video-btn" title="' + esc(t("callVideo")) + '">' + icon("video") + "</button>" +
      "</div></div>" +
      '<div id="chat-msgs"></div>' +
      '<div id="quote-bar"></div>' +
      '<div id="chat-bar-zone">' + chatBarHtml(other) + "</div>";
    /* v0.9.4: el borrador de ESTA conversación se restaura al
     * abrir (la pintura de mensajes nunca toca la barra). */
    var draft = draftGet("chat", other);
    if (draft) {
      var inp0 = $("[data-testid='chat-input']");
      if (inp0) inp0.value = draft;
    }
    paintChatPresence(other);
    paintChatMessages(other);
    window.scrollTo(0, document.body.scrollHeight);
    soft(Drive.getMessages(ME.email, other), []).then(function () {
      if (CHAT_OPEN !== other) return;
      paintChatMessages(other);
      paintChatPresence(other);
    });
  }
  function chatBarHtml(other) {
    return '<div class="chat-bar">' +
      '<button class="icon-btn chat-attach" data-action="chat-photo" data-email="' + esc(other) + '" title="' + esc(t("sendPhoto")) + '">' + icon("camera") + '</button>' +
      '<button class="icon-btn chat-attach" data-action="chat-video" data-testid="chat-video-btn" data-email="' + esc(other) + '" title="' + esc(t("sendVideo")) + '">' + icon("video") + '</button>' +
      '<button class="icon-btn chat-attach" data-action="chat-voice" data-email="' + esc(other) + '" title="' + esc(t("recordVoice")) + '">' + icon("mic") + '</button>' +
      '<input data-testid="chat-input" placeholder="' + esc(t("writeMessage")) + '">' +
      '<button class="btn small" data-action="chat-send" data-email="' + esc(other) + '">' + icon("send") + " " + esc(t("send")) + "</button></div>";
  }
  /* Grabación de nota de voz DENTRO de la app (Fase 2 de la v0.5):
   * la carcasa graba (AVAudioRecorder por el puente); la barra del
   * chat se convierte en barra de grabación con tiempo, cancelar y
   * enviar. Sin carcasa capaz, chat-voice cae al selector de
   * archivos de la v0.4. */
  function startVoiceRecording(other) {
    Drive.voiceRecordStart().then(function () {
      VOICE_REC = { other: other, startedAt: Date.now(), timer: null };
      var zone = $("#chat-bar-zone");
      if (!zone) { Drive.voiceRecordCancel(); VOICE_REC = null; return; }
      zone.innerHTML = '<div class="chat-bar rec-bar" data-testid="voice-rec">' +
        '<span class="rec-dot"></span><span class="rec-label">' + esc(t("recordingVoice")) +
        ' <span id="voice-timer">0:00</span></span>' +
        '<button class="btn ghost small" data-action="voice-cancel">' + esc(t("cancel")) + "</button>" +
        '<button class="btn small" data-action="voice-send" data-email="' + esc(other) + '">' + icon("send") + " " + esc(t("send")) + "</button></div>";
      VOICE_REC.timer = setInterval(function () {
        var el = $("#voice-timer");
        if (!el || !VOICE_REC) return;
        var s = Math.floor((Date.now() - VOICE_REC.startedAt) / 1000);
        el.textContent = Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
      }, 500);
    }).catch(function () {
      /* Sin grabación posible (demo, sin puente o permiso denegado):
       * se ofrece el adjunto de audio de siempre. Al elegirlo, la
       * nota se pinta AL INSTANTE como enviando (v0.6). */
      pickAudio(function (dataUrl) {
        Drive.sendMessage(ME.email, other, "", { audio: dataUrl }).then(function () {
          paintChatMessages(other);
        }).catch(function () { toast(t("genericError")); });
      });
    });
  }
  function stopVoiceRecording(send) {
    if (!VOICE_REC) return;
    var rec = VOICE_REC;
    VOICE_REC = null;
    if (rec.timer) clearInterval(rec.timer);
    var zone = $("#chat-bar-zone");
    if (!send) {
      Drive.voiceRecordCancel();
      if (zone && CHAT_OPEN === rec.other) zone.innerHTML = chatBarHtml(rec.other);
      return;
    }
    /* v0.6: la barra vuelve al instante y, en cuanto la carcasa
     * entrega el audio, la burbuja se pinta como «enviando» sin
     * esperar a que la subida confirme (va en segundo plano). */
    if (zone && CHAT_OPEN === rec.other) zone.innerHTML = chatBarHtml(rec.other);
    Drive.voiceRecordStop().then(function (res) {
      Drive.sendMessage(ME.email, rec.other, "", { audio: res.audio }).then(function () {
        paintChatMessages(rec.other);
      });
    }).catch(function () { toast(t("genericError")); });
  }

  /* ==================== llamadas de voz y video (v0.6) ====================
   * Señalización por Firestore (adaptador) y medio por LiveKit
   * (calls.js). La pantalla de llamada es un overlay propio
   * (#call-overlay) con tres estados: saliente (timbre), entrante
   * (aceptar/rechazar) y en llamada (mute, altavoz, cámara, cambiar
   * cámara, colgar). El registro en el chat lo escribe SOLO quien
   * llama, al llegar el estado terminal. Sin Apple Developer no hay
   * push con la app cerrada: el timbre suena con la app abierta. */
  function nativeCall(action) {
    if (window.__NativeBridge && window.__NativeBridge.available()) {
      return window.__NativeBridge.call(action).catch(function () { return null; });
    }
    return Promise.resolve(null);
  }
  var toneCtx = null, toneTimer = null;
  function toneStart(freq) {
    toneStop();
    try {
      toneCtx = new (window.AudioContext || window.webkitAudioContext)();
      var beep = function () {
        if (!toneCtx) return;
        var o = toneCtx.createOscillator(), g = toneCtx.createGain();
        o.frequency.value = freq; o.type = "sine";
        g.gain.setValueAtTime(0.0001, toneCtx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.12, toneCtx.currentTime + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, toneCtx.currentTime + 0.7);
        o.connect(g); g.connect(toneCtx.destination);
        o.start(); o.stop(toneCtx.currentTime + 0.75);
      };
      beep();
      toneTimer = setInterval(beep, 1800);
    } catch (e) {}
  }
  function toneStop() {
    if (toneTimer) { clearInterval(toneTimer); toneTimer = null; }
    if (toneCtx) { try { toneCtx.close(); } catch (e) {} toneCtx = null; }
  }
  function myChatPrefs() { return (ME && ME.chatPrefs) || {}; }

  function startCall(other, type) {
    if (CALL) return;
    if (!window.JS_IS_DEMO && Drive.realtimeActive && !Drive.realtimeActive()) {
      toast(t("callsNotSetup")); return;
    }
    if (window.JSCalls && !JSCalls.probe()) { toast(t("callsUnavailable")); return; }
    var m = memberOf(other);
    CALL = { id: null, "with": other, type: type, dir: "out", state: "dialing",
             room: null, startedAt: 0, logged: false, durTimer: null, ringTimer: null };
    renderCallOverlay();
    Drive.createCall(ME.email, other, type).then(function (call) {
      if (!CALL || CALL.state === "closed") return;
      CALL.id = call.id;
      CALL.state = "ringing";
      renderCallOverlay();
      toneStart(440);
      Drive.watchCall(call.id, onCallDoc);
      connectCallMedia(call.id, other);
      /* Timbre sin respuesta en 45 s → llamada perdida. */
      CALL.ringTimer = setTimeout(function () {
        if (CALL && CALL.id === call.id && CALL.state === "ringing") {
          Drive.updateCallState(call.id, { state: "missed", endedAt: Date.now(), endedBy: ME.email })
            .catch(function () {});
        }
      }, 45000);
    }).catch(function (err) {
      var code = String((err && err.message) || "");
      finishCallUi();
      toast(code.indexOf("NOT_FRIENDS") >= 0 || code.indexOf("BLOCKED") >= 0 ? t("callNotFriends") : t("callFailed"));
    });
  }
  /* Entrantes: el listener de mis llamadas avisa; si estoy libre,
   * suena el timbre (salvo que lo apagué en Ajustes). */
  function onCallsEvent(calls) {
    if (!ME || CALL) return;
    var incoming = (calls || []).filter(function (c) {
      return c.to === ME.email && c.state === "ringing";
    }).sort(function (a, b) { return b.createdAt - a.createdAt; })[0];
    if (!incoming) return;
    CALL = { id: incoming.id, "with": incoming.from, type: incoming.type, dir: "in",
             state: "ringing", room: null, startedAt: 0, logged: false, durTimer: null, ringTimer: null };
    renderCallOverlay();
    if (myChatPrefs().ringtone !== false) toneStart(520);
    Drive.watchCall(incoming.id, onCallDoc);
    /* Arreglo build 16 (P2 de la auditoría — «hot call on ring»):
     * el token de LiveKit y la conexión de la sala se preparan AL
     * TIMBRAR, en paralelo al timbre — no después de contestar.
     * Al aceptar, solo queda publicar mi micrófono/cámara sobre
     * la sala ya conectada: la llamada empieza sin la espera de
     * token + conexión que antes se pagaba tras pulsar Aceptar.
     * Nada se publica (ni mic ni cámara) hasta aceptar, y las
     * pistas remotas que lleguen se guardan sin adjuntar: el
     * overlay «en llamada» no existe aún y renderCallOverlay las
     * adjunta al pintar, como siempre. Si la preconnexión falla,
     * se traga en silencio (el timbre no es sitio de errores) y
     * acceptCall reintenta la conexión completa. */
    preconnectCallMedia(incoming.id, incoming.from);
  }
  function onCallDoc(doc) {
    if (!doc) return;
    /* Terminal: la contabilidad (registro en el chat / aviso de
     * perdida) NO depende de que la UI siga viva — la capa de medio
     * puede haber cerrado ya el overlay al detectar que el otro se
     * fue (onParticipantLeft → endCall), y si este documento se
     * descartara por «sin CALL», el registro nunca se escribiría. */
    if (doc.state === "declined" || doc.state === "missed" || doc.state === "ended") {
      var outcome = doc.state === "ended" ? "completed" : doc.state;
      if (CALL && doc.id === CALL.id) finishCallUi();
      onCallTerminal(doc, outcome);
      return;
    }
    if (!CALL || doc.id !== CALL.id) return;
    if (doc.state === "accepted" && CALL.state === "ringing") {
      CALL.state = "incall";
      CALL.startedAt = doc.answeredAt || Date.now();
      toneStop();
      if (CALL.ringTimer) { clearTimeout(CALL.ringTimer); CALL.ringTimer = null; }
      renderCallOverlay();
      startDurationTimer();
      if (CALL.dir === "in") connectCallMedia(CALL.id, CALL["with"]);
    }
  }
  /* El registro en el chat lo escribe quien llamó; la perdida la
   * anota además como aviso interno en el teléfono que no contestó. */
  var lastTerminalCallId = null;
  function onCallTerminal(doc, outcome) {
    if (lastTerminalCallId === doc.id) return;
    lastTerminalCallId = doc.id;
    var durationMs = (doc.answeredAt && doc.endedAt) ? (doc.endedAt - doc.answeredAt) : 0;
    if (doc.from === ME.email) {
      Drive.sendMessage(ME.email, doc.to, "", { call: {
        type: doc.type, outcome: outcome, durationMs: durationMs
      } }).catch(function () {});
      if (CHAT_OPEN === doc.to) setTimeout(function () { paintChatMessages(doc.to); }, 350);
    } else if (outcome === "missed") {
      Drive.notifySelf(ME.email, { type: "call", from: doc.from }).catch(function () {});
      toast(t("missedCall"));
    }
  }
  /* Build 16 (P2): traer la sala CONECTADA (config + token +
   * sala + connect), SIN publicar micrófono ni cámara. Lo usan la
   * preconnexión al timbrar (entrantes) y la conexión completa al
   * aceptar/llamar. Los manejadores de pistas son los de siempre:
   * guardan la pista en CALL y piden adjuntarla; sin overlay «en
   * llamada» presente, adjuntar es un no-op. */
  function fetchCallRoom(callId, other) {
    var cfgP = window.JS_IS_DEMO ? Promise.resolve({ wsUrl: "demo://local" })
                                 : JSCalls.resolveConfig();
    return cfgP.then(function (cfg) {
      if (!cfg || !cfg.wsUrl) throw new Error("LIVEKIT_NOT_CONFIGURED");
      return Drive.getLiveKitToken(ME.email, other, callId).then(function (tk) {
        return JSCalls.createRoomFor(tk.wsUrl || cfg.wsUrl).then(function (room) {
          if (!CALL || CALL.id !== callId) { room.disconnect(); throw new Error("CALL_GONE"); }
          CALL.room = room;
          room.onRemoteTrack(function (kind, track) {
            if (kind === "video") {
              /* La pista puede llegar ANTES de que el overlay pinte
               * el estado «en llamada» (donde vive el <video>): se
               * guarda y se adjunta en cada render, no una sola vez. */
              if (CALL && CALL.id === callId) CALL.remoteTrack = track;
              attachRemotePreview();
            } else if (kind === "audio") {
              /* La voz remota (v0.8.1): una pista de audio que no se
               * adjunta a ningún elemento NO SUENA — la v0.8 ignoraba
               * estas pistas y la llamada conectaba y se veía, pero
               * nadie escuchaba a nadie (bug cazado por el dueño en
               * prueba real con dos iPhones). Mismo patrón que el
               * video: se guarda y se adjunta al llegar y en cada
               * render del overlay. */
              if (CALL && CALL.id === callId) CALL.remoteAudioTrack = track;
              attachRemoteAudio();
            }
          });
          room.onParticipantLeft(function () {
            if (CALL && CALL.state === "incall") endCall();
          });
          room.onDisconnected(function () {});
          return room.connect(tk.wsUrl || cfg.wsUrl, tk.token).then(function () { return room; });
        });
      });
    });
  }
  /* Build 16 (P2): preconnexión al timbrar — la sala queda
   * conectada y en espera; publicar queda para connectCallMedia. */
  function preconnectCallMedia(callId, other) {
    if (!CALL || CALL.id !== callId || CALL.room || CALL._mediaPromise) return;
    CALL._mediaPromise = fetchCallRoom(callId, other).then(function (room) {
      if (CALL && CALL.id === callId) CALL._mediaReady = true;
      return room;
    }).catch(function () {
      /* En silencio: si la llamada sigue viva, aceptar reintenta
       * la conexión completa; si ya colgaron, no hay nada que
       * anunciar. */
      if (CALL && CALL.id === callId) CALL._mediaPromise = null;
      return null;
    });
  }
  function connectCallMedia(callId, other) {
    if (!CALL || CALL.id !== callId) return;
    var publish = function (room) {
      if (!room || !CALL || CALL.id !== callId) return;
      nativeCall("callAudioStart");
      return Promise.resolve(room.setMic(true)).then(function () {
        if (CALL && CALL.id === callId && CALL.type === "video") {
          return room.setCam(true).then(function () { attachLocalPreview(); });
        }
      }).catch(function () {});
    };
    /* Sala ya conectada al timbrar (P2): solo publicar. */
    if (CALL.room && CALL._mediaReady) { publish(CALL.room); return; }
    /* Preconnexión aún en vuelo: publicar cuando aterrice. */
    if (CALL._mediaPromise) {
      CALL._mediaPromise.then(function (room) {
        if (room) { publish(room); return; }
        /* La preconnexión falló: un intento completo ahora. */
        if (CALL && CALL.id === callId && !CALL.room) {
          CALL._mediaPromise = null;
          connectCallMedia(callId, other);
        }
      });
      return;
    }
    /* Camino completo (salientes, o entrante sin preconnexión). */
    CALL._mediaPromise = fetchCallRoom(callId, other);
    CALL._mediaPromise.then(function (room) {
      if (CALL && CALL.id === callId) CALL._mediaReady = true;
      publish(room);
    }).catch(function () {
      if (CALL && CALL.id === callId) CALL._mediaPromise = null;
      if (CALL && CALL.id === callId && CALL.state !== "incall") {
        toast(t("callsNotSetup"));
      }
    });
  }
  function attachLocalPreview() {
    if (!CALL || !CALL.room || !CALL.room.localVideoTrack) return;
    var track = CALL.room.localVideoTrack();
    var el = $("#call-local-video");
    if (el && track && track.attach) track.attach(el);
  }
  function attachRemotePreview() {
    if (!CALL || !CALL.remoteTrack) return;
    var el = $("#call-remote-video");
    if (el && CALL.remoteTrack.attach) CALL.remoteTrack.attach(el);
  }
  /* La voz remota vive en el <audio> persistente del overlay
   * (#call-remote-audio), presente en llamadas de audio Y de video. */
  function attachRemoteAudio() {
    if (!CALL || !CALL.remoteAudioTrack) return;
    var el = $("#call-remote-audio");
    if (el && CALL.remoteAudioTrack.attach) CALL.remoteAudioTrack.attach(el);
  }
  function startDurationTimer() {
    if (!CALL) return;
    CALL.durTimer = setInterval(function () {
      var el = $("#call-duration");
      if (el && CALL && CALL.startedAt) el.textContent = fmtDuration(Date.now() - CALL.startedAt);
    }, 1000);
  }
  function finishCallUi() {
    toneStop();
    if (CALL) {
      if (CALL.ringTimer) clearTimeout(CALL.ringTimer);
      if (CALL.durTimer) clearInterval(CALL.durTimer);
      /* La pista de audio remota se suelta igual que se desconecta
       * la sala: sin detach quedaría enganchada al elemento. */
      if (CALL.remoteAudioTrack && CALL.remoteAudioTrack.detach) {
        try { CALL.remoteAudioTrack.detach(); } catch (e) {}
      }
      if (CALL.room) { try { CALL.room.disconnect(); } catch (e) {} }
    }
    CALL = null;
    nativeCall("callAudioEnd");
    var ov = $("#call-overlay");
    if (ov) { ov.classList.remove("show"); ov.innerHTML = ""; }
  }
  function acceptCall() {
    if (!CALL || CALL.dir !== "in") return;
    toneStop();
    Drive.updateCallState(CALL.id, { state: "accepted", answeredAt: Date.now() })
      .catch(function () { toast(t("callFailed")); });
  }
  function declineCall() {
    if (!CALL) return;
    var id = CALL.id;
    finishCallUi();
    if (id) Drive.updateCallState(id, { state: "declined", endedAt: Date.now(), endedBy: ME.email }).catch(function () {});
  }
  function endCall() {
    if (!CALL) return;
    var c = CALL;
    finishCallUi();
    if (!c.id) return;
    if (c.state === "incall") {
      Drive.updateCallState(c.id, { state: "ended", endedAt: Date.now(), endedBy: ME.email }).catch(function () {});
    } else if (c.dir === "out") {
      Drive.updateCallState(c.id, { state: "missed", endedAt: Date.now(), endedBy: ME.email }).catch(function () {});
    } else {
      Drive.updateCallState(c.id, { state: "declined", endedAt: Date.now(), endedBy: ME.email }).catch(function () {});
    }
  }
  function renderCallOverlay() {
    var ov = $("#call-overlay");
    if (!ov || !CALL) return;
    var m = memberOf(CALL["with"]);
    var state = CALL.state === "dialing" ? "ringing" : CALL.state;
    ov.setAttribute("data-testid", "call-overlay");
    ov.setAttribute("data-state", state);
    ov.setAttribute("data-ringtone", myChatPrefs().ringtone === false ? "off" : "on");
    var html = "";
    if (state === "ringing" && CALL.dir === "in") {
      html = '<div class="call-card" data-testid="call-incoming">' +
        '<img class="call-av" src="' + m.photo + '" alt="">' +
        '<div class="call-nm">' + esc(m.name) + "</div>" +
        '<div class="call-sub">' + esc(CALL.type === "video" ? t("incomingVideoCall") : t("incomingCall")) + "</div>" +
        '<div class="call-row">' +
        '<button class="call-btn decline" data-action="call-decline" data-testid="call-decline">' + icon("phoneDown") + "<span>" + esc(t("reject")) + "</span></button>" +
        '<button class="call-btn accept" data-action="call-accept" data-testid="call-accept">' + icon(CALL.type === "video" ? "video" : "phone") + "<span>" + esc(t("accept")) + "</span></button>" +
        "</div></div>";
    } else if (state === "ringing") {
      html = '<div class="call-card">' +
        '<img class="call-av" src="' + m.photo + '" alt="">' +
        '<div class="call-nm">' + esc(m.name) + "</div>" +
        '<div class="call-sub">' + esc(CALL.type === "video" ? t("callingVideo") : t("calling")) + "</div>" +
        '<div class="call-row">' +
        '<button class="call-btn decline" data-action="call-end" data-testid="call-end">' + icon("phoneDown") + "<span>" + esc(t("cancel")) + "</span></button>" +
        "</div></div>";
    } else if (state === "incall") {
      var st = CALL.room ? CALL.room.localState() : { mic: true, cam: CALL.type === "video", facing: "front" };
      html = '<div class="call-stage">' +
        /* El <audio> de la voz remota existe SIEMPRE en llamada
         * (también en las de solo voz, donde no hay ningún <video>):
         * es el elemento al que se adjunta la pista de audio. */
        '<audio id="call-remote-audio" data-testid="call-remote-audio" autoplay></audio>' +
        (CALL.type === "video" ? '<video id="call-remote-video" class="call-remote" data-testid="call-remote-video" autoplay playsinline></video>' +
                                 '<video id="call-local-video" class="call-local" data-testid="call-local-video" autoplay playsinline muted></video>' : "") +
        '<div class="call-top"><img class="call-av small" src="' + m.photo + '" alt="">' +
        '<div><div class="call-nm">' + esc(m.name) + '</div>' +
        '<div class="call-sub" id="call-duration" data-testid="call-duration">0:00</div></div></div>' +
        '<div class="call-controls">' +
        '<button class="call-btn ctrl' + (st.mic ? "" : " off") + '" data-action="call-mute" data-testid="call-mute">' + icon(st.mic ? "mic" : "micOff") + "<span>" + esc(t("mute")) + "</span></button>" +
        '<button class="call-btn ctrl" data-action="call-speaker" data-testid="call-speaker">' + icon("speaker") + "<span>" + esc(t("speaker")) + "</span></button>" +
        (CALL.type === "video" ?
          '<button class="call-btn ctrl' + (st.cam ? "" : " off") + '" data-action="call-cam" data-testid="call-cam">' + icon(st.cam ? "video" : "videoOff") + "<span>" + esc(t("camera")) + "</span></button>" +
          '<button class="call-btn ctrl" data-action="call-switch" data-testid="call-switch">' + icon("switchCam") + "<span>" + esc(t("switchCamera")) + "</span></button>" : "") +
        '<button class="call-btn decline" data-action="call-end" data-testid="call-end">' + icon("phoneDown") + "<span>" + esc(t("endCall")) + "</span></button>" +
        "</div></div>";
    }
    ov.innerHTML = html;
    ov.classList.add("show");
    if (state === "incall") {
      /* La voz se adjunta en CADA render (el overlay se repinta con
       * los controles) y en llamadas de audio y de video por igual. */
      attachRemoteAudio();
      if (CALL.type === "video") { attachLocalPreview(); attachRemotePreview(); }
    }
  }

  /* ---------------- perfiles ---------------- */
  function lockCard(section) {
    return '<div class="lock" data-testid="lock" data-section="' + section + '"><span class="lk">' + icon("lock") + "</span>" +
      esc(t("friendsOnly")) + "<br>" + esc(t("becomeFriendsToSee")) + "</div>";
  }
  function albumsGrid(owner, albums) {
    if (!albums.length) return emptyState("image", t("noAlbumsYet"));
    return '<div class="albums-grid">' + albums.map(function (a) {
      return '<button class="album-card" data-testid="album-card" data-album-id="' + a.id + '" data-action="album-open" data-owner="' + esc(owner) + '" data-album-link="' + a.id + '">' +
        (a.cover ? '<img data-testid="album-cover" src="' + a.cover + '" alt="">' : '<img alt="">') +
        '<span class="meta" style="display:block"><span class="nm">' + esc(a.name) + '</span><br><span class="ct">' +
        a.photos.length + " " + esc(t("photos")) + "</span></span></button>";
    }).join("") + "</div>";
  }
  function friendsStrip(friends) {
    if (!friends.length) return emptyState("users", t("noFriendsYet"));
    return '<div class="friends-strip">' + friends.map(function (f) {
      return '<button class="fr" data-action="open-profile" data-email="' + esc(f.email) + '"><img src="' + f.photo + '" alt=""><span class="nm">' + esc(f.name.split(" ")[0]) + presenceSlot(f.email) + "</span></button>";
    }).join("") + "</div>";
  }
  function emailVisible(m, relation) {
    /* Visibilidad del correo (nº 36): la decide cada usuario.
     * Arreglo build 16 (nota d del dueño): SIN ajuste expreso NO
     * se muestra — el correo solo aparece si su dueño lo activa
     * en Privacidad («friends» o «network»). */
    if (ME.email === ADMIN) return true;
    var setting = (m.privacy && m.privacy.emailVis) || "nobody";
    if (setting === "network") return true;
    if (setting === "nobody") return false;
    return relation === "friend";
  }
  /* v0.9.2 (Frente 6): el perfil se pinta en DOS tiempos — la
   * cabecera sale AL INSTANTE desde el directorio cacheado (sin
   * esperar a la red) y las secciones (muro/álbumes/amigos, que
   * pueden venir de una lectura legada) se completan cuando las
   * promesas aterrizan. Nada de pantalla en blanco esperando. */
  function profileHtml(email, m, relation, wall, albums, friends, incoming, loading) {
        var acts = "";
        if (loading) {
          /* v0.9.2: la cabecera instantánea NO presenta botones ni
           * conclusiones de privacidad: relación y privacidad aún
           * no están confirmadas (la demo cazó un «Añadir amigo»
           * ofrecido a quien tiene las solicitudes pausadas). */
          acts = '<span class="chip">…</span>';
        } else if (relation === "friend") {
          acts = '<span class="chip on">' + icon("check") + " " + esc(t("friendsNow")) + "</span>" +
            '<button class="btn small" data-action="open-chat" data-email="' + esc(email) + '">' + icon("chat") + " " + esc(t("message")) + "</button>" +
            '<button class="btn ghost small" data-action="call-voice" data-email="' + esc(email) + '" data-testid="call-voice-btn">' + icon("phone") + " " + esc(t("callVoice")) + "</button>" +
            '<button class="btn ghost small" data-action="call-video" data-email="' + esc(email) + '" data-testid="call-video-btn">' + icon("video") + " " + esc(t("callVideo")) + "</button>";
        } else if (relation === "outgoing") {
          acts = '<span class="chip">' + esc(t("requestSent")) + "</span>";
        } else if (relation === "incoming" && incoming) {
          acts = '<button class="btn small" data-action="req-accept" data-request-id="' + incoming.id + '">' + esc(t("accept")) + "</button>" +
            '<button class="btn ghost small" data-action="req-reject" data-request-id="' + incoming.id + '">' + esc(t("reject")) + "</button>";
        } else if (m.privacy && m.privacy.requests === "none") {
          acts = '<span class="chip">' + icon("lock") + " " + esc(t("requestsPaused")) + "</span>";
        } else {
          acts = '<button class="btn small" data-action="friend-add" data-email="' + esc(email) + '">' + esc(t("addFriend")) + "</button>";
        }
        if (!loading && email === ADMIN) {
          /* Contacto directo con el admin para cualquiera (nº 46). */
          acts += '<button class="btn ghost small" data-action="open-chat" data-email="' + esc(email) + '">' + icon("shield") + " " + esc(t("contactAdmin")) + "</button>" +
            '<button class="btn ghost small" data-action="call-voice" data-email="' + esc(email) + '" data-testid="call-voice-btn">' + icon("phone") + " " + esc(t("callVoice")) + "</button>" +
            '<button class="btn ghost small" data-action="call-video" data-email="' + esc(email) + '" data-testid="call-video-btn">' + icon("video") + " " + esc(t("callVideo")) + "</button>";
        }
        /* Bloqueo total (Batería 2): desde el perfil de cualquiera. */
        if (!loading) acts += '<button class="btn danger small" data-action="block-user" data-email="' + esc(email) + '" data-testid="block-btn">' + icon("ban") + " " + esc(t("blockUser")) + "</button>";
        var html = '<button class="back-btn" data-action="back">' + icon("chevronLeft") + " " + esc(t("back")) + "</button>" +
          profileHeadHtml(email, m, acts, relation);
        html += profileWallSection(wall, loading);
        html += profileAlbumsSection(email, albums, loading);
        html += profileFriendsSection(friends, loading);
        return html;
  }
  /* Build 19 (A7): el perfil de otro miembro se pinta y se
   * parchea POR SECCIONES — cabecera, muro, álbumes y amigos son
   * piezas con nombre propio que renderProfile rellena según
   * llega CADA fuente, sin esperar a que vuelvan todas (antes un
   * Promise.all con dos viajes al portero dejaba las secciones en
   * esqueleto hasta el final: 1,5–3 s medidos). */
  function profileHeadHtml(email, m, acts, relation) {
    return '<div class="card profile-head" data-testid="profile-page" data-email="' + esc(email) + '">' +
      '<div class="profile-cover" data-testid="profile-cover">' + (m.cover ? '<img src="' + m.cover + '" alt="">' : "") + "</div>" +
      '<img class="big" src="' + m.photo + '" alt=""><div class="nm">' + esc(m.name) + presenceSlot(email) +
      (email === ADMIN ? adminBadge() : "") + "</div>" +
      (m.username ? '<div class="un">@' + esc(m.username) + "</div>" : "") +
      '<div class="ph">' + esc(m.phrase || "") + "</div>" +
      (emailVisible(m, relation || "none") ? '<div class="em">' + esc(m.email) + "</div>" : "") +
      '<div class="acts">' + acts + "</div></div>";
  }
  /* Los botones de acción de la cabecera, con la MISMA lógica de
   * relación/privacidad de siempre (extraídos de profileHtml para
   * que el parcheo de cabecera los regenere idénticos). */
  function profileActsHtml(email, m, relation, incoming, loading) {
    var acts = "";
    if (loading) {
      acts = '<span class="chip">…</span>';
    } else if (relation === "friend") {
      acts = '<span class="chip on">' + icon("check") + " " + esc(t("friendsNow")) + "</span>" +
        '<button class="btn small" data-action="open-chat" data-email="' + esc(email) + '">' + icon("chat") + " " + esc(t("message")) + "</button>" +
        '<button class="btn ghost small" data-action="call-voice" data-email="' + esc(email) + '" data-testid="call-voice-btn">' + icon("phone") + " " + esc(t("callVoice")) + "</button>" +
        '<button class="btn ghost small" data-action="call-video" data-email="' + esc(email) + '" data-testid="call-video-btn">' + icon("video") + " " + esc(t("callVideo")) + "</button>";
    } else if (relation === "outgoing") {
      acts = '<span class="chip">' + esc(t("requestSent")) + "</span>";
    } else if (relation === "incoming" && incoming) {
      acts = '<button class="btn small" data-action="req-accept" data-request-id="' + incoming.id + '">' + esc(t("accept")) + "</button>" +
        '<button class="btn ghost small" data-action="req-reject" data-request-id="' + incoming.id + '">' + esc(t("reject")) + "</button>";
    } else if (m.privacy && m.privacy.requests === "none") {
      acts = '<span class="chip">' + icon("lock") + " " + esc(t("requestsPaused")) + "</span>";
    } else {
      acts = '<button class="btn small" data-action="friend-add" data-email="' + esc(email) + '">' + esc(t("addFriend")) + "</button>";
    }
    if (!loading && email === ADMIN) {
      acts += '<button class="btn ghost small" data-action="open-chat" data-email="' + esc(email) + '">' + icon("shield") + " " + esc(t("contactAdmin")) + "</button>" +
        '<button class="btn ghost small" data-action="call-voice" data-email="' + esc(email) + '" data-testid="call-voice-btn">' + icon("phone") + " " + esc(t("callVoice")) + "</button>" +
        '<button class="btn ghost small" data-action="call-video" data-email="' + esc(email) + '" data-testid="call-video-btn">' + icon("video") + " " + esc(t("callVideo")) + "</button>";
    }
    if (!loading) acts += '<button class="btn danger small" data-action="block-user" data-email="' + esc(email) + '" data-testid="block-btn">' + icon("ban") + " " + esc(t("blockUser")) + "</button>";
    return acts;
  }
  function profileLoadingHtml() {
    return '<div data-testid="profile-loading"><div class="card skel-card"><div class="skel-row"><span class="skel skel-av"></span><span class="skel skel-line w40"></span></div><span class="skel skel-line w80"></span><span class="skel skel-line w60"></span></div></div>';
  }
  function profileWallSection(wall, loading) {
    return '<div data-testid="profile-wall"><h2 class="sec">' + esc(t("myWall")) + "</h2>" +
      (wall == null ? (loading ? profileLoadingHtml() : lockCard("posts"))
        : (wall.length ? wall.map(postCard).join("") : '<p class="empty">' + esc(t("noPostsYet")) + "</p>")) + "</div>";
  }
  function profileAlbumsSection(email, albums, loading) {
    return '<div data-testid="profile-albums"><h2 class="sec">' + esc(t("albums")) + "</h2>" +
      (albums == null ? (loading ? profileLoadingHtml() : lockCard("albums")) : albumsGrid(email, albums)) + "</div>";
  }
  function profileFriendsSection(friends, loading) {
    return '<div data-testid="profile-friends"><h2 class="sec">' + esc(t("myFriends")) + "</h2>" +
      (friends == null ? (loading ? profileLoadingHtml() : lockCard("friends")) : friendsStrip(friends)) + "</div>";
  }
  function renderProfile(email, freshNav) {
    if (email === ME.email) { renderMyProfile(true); return; }
    NOTIF_OPEN = false;
    LAST_VIEW = function () { renderProfile(email, false); };
    if (freshNav !== false) NAV.push(function () { showTab(TAB); });
    /* Build 19 (A7): pintado POR SECCIONES desde caché y parcheo
     * al llegar cada fuente — la cabecera sale del directorio al
     * instante, el muro y los álbumes de las cachés del adaptador
     * si ya están, y cada sección se rellena cuando SU llamada
     * vuelve, sin esperar al resto (fuera el Promise.all que
     * dejaba todo en esqueleto hasta que el portero contestaba
     * la última). Si el miembro ni siquiera está en el
     * directorio, se pinta la cabecera mínima con esqueleto y la
     * llegada de getMember decide (antes: pantalla en blanco). */
    var cached = DIR[email] || null;
    var wall0 = null, alb0 = null;
    try { wall0 = Drive.getWallCached ? Drive.getWallCached(ME.email, email) : null; } catch (e) { wall0 = null; }
    try { alb0 = Drive.getAlbumsCached ? Drive.getAlbumsCached(ME.email, email) : null; } catch (e) { alb0 = null; }
    var base = cached || memberOf(email);
    $("#content").innerHTML = profileHtml(email, base, cached ? (cached.relation || "none") : "none",
                                          wall0, alb0, null, null, true);
    paintPresenceBulbs();
    window.scrollTo(0, 0);
    var onProfile = function () {
      var head = $("[data-testid='profile-page']");
      return !!head && head.getAttribute("data-email") === email;
    };
    var patchSection = function (testid, html) {
      if (!onProfile()) return;
      var z = $("[data-testid='" + testid + "']");
      if (z) z.outerHTML = html;
      paintPresenceBulbs();
    };
    soft(Drive.getWall(ME.email, email), null).then(function (wall) {
      patchSection("profile-wall", profileWallSection(wall, false));
    });
    soft(Drive.getAlbums(ME.email, email), null).then(function (albums) {
      patchSection("profile-albums", profileAlbumsSection(email, albums, false));
    });
    soft(Drive.getProfileFriends(ME.email, email), null).then(function (friends) {
      patchSection("profile-friends", profileFriendsSection(friends, false));
    });
    Promise.all([soft(Drive.getMember(email), null), directoryList(""),
                 soft(Drive.getIncomingRequests(ME.email), [])])
      .then(function (res) {
        var m = res[0];
        if (!m) { if (!cached) showTab(TAB); return; }
        if (!onProfile()) return;
        var dirEntry = DIR[email] || m;
        var relation = dirEntry.relation || "none";
        var incoming = res[2].filter(function (r) { return r.from === email; })[0];
        var head = $("[data-testid='profile-page']");
        var tmp = document.createElement("div");
        tmp.innerHTML = profileHeadHtml(email, m, profileActsHtml(email, m, relation, incoming, false), relation);
        head.parentNode.replaceChild(tmp.firstChild, head);
        paintPresenceBulbs();
      });
  }
  function privacyRow(key, labelKey, options) {
    var cur = (ME.privacy || {})[key];
    /* Build 16 (nota d): sin ajuste guardado, el valor EFECTIVO
     * de emailVis es «nobody» — la fila lo enseña marcado para
     * que el dueño vea el estado real y lo active si quiere. */
    if (cur === undefined && key === "emailVis") cur = "nobody";
    return '<div class="set-row" data-testid="privacy-' + key + '"><div class="lbl">' + esc(t(labelKey)) + '</div><div class="seg">' +
      options.map(function (o) {
        return '<button data-action="privacy-set" data-key="' + key + '" data-value="' + o[0] + '" class="' +
          (cur === o[0] ? "active" : "") + '">' + esc(t(o[1])) + "</button>";
      }).join("") + "</div></div>";
  }
  /* v0.9.4: «Guardados» — mi colección privada de posts. La lista
   * de ids vive SOLO en mi documento; las tarjetas se resuelven
   * desde los posts que ya conozco (feed/muros). */
  function renderSaved(freshNav) {
    SAVED_OPEN = true;
    LAST_VIEW = function () { renderSaved(false); };
    NOTIF_OPEN = false;
    if (freshNav !== false) NAV.push(function () { renderMyProfile(true); });
    var ids = MY_EXTRAS ? MY_EXTRAS.savedPosts.slice() : [];
    soft(Drive.getSavedPosts ? Drive.getSavedPosts(ME.email, ids) : Promise.resolve([]), []).then(function (posts) {
      if (!SAVED_OPEN) return;
      var html = '<button class="back-btn" data-action="back">' + icon("chevronLeft") + " " + esc(t("back")) + "</button>" +
        '<h2 class="sec" data-testid="saved-view">' + icon("bookmark") + " " + esc(t("savedPosts")) + "</h2>";
      html += (posts && posts.length) ? posts.map(postCard).join("") : emptyState("bookmark", t("savedEmpty"));
      $("#content").innerHTML = html;
      paintPresenceBulbs();
      window.scrollTo(0, 0);
    });
  }
  /* v0.9.4 (build 15): «Mejores amigos» — gestión de MI lista.
   * La lista vive en mis datos propios (closeFriends) y solo
   * admite amigos actuales; es la que la regla de historias lee
   * de mi documento para la audiencia 'close'. Alternar parchea
   * SOLO el chip tocado (sin reconstruir la lista). */
  function renderCloseFriends(freshNav, backFn) {
    CF_OPEN = true;
    LAST_VIEW = function () { renderCloseFriends(false, backFn); };
    NOTIF_OPEN = false;
    if (freshNav !== false) NAV.push(backFn || function () { renderSettings(); });
    Promise.all([soft(Drive.getFriends(ME.email), []),
                 MY_EXTRAS ? Promise.resolve(MY_EXTRAS) : soft(Drive.getMyExtras ? Drive.getMyExtras(ME.email) : Promise.resolve(null), null)])
      .then(function (res) {
        if (!CF_OPEN) return;
        if (res[1]) MY_EXTRAS = res[1];
        var friends = res[0] || [];
        var list = (MY_EXTRAS && MY_EXTRAS.closeFriends) || [];
        var html = '<button class="back-btn" data-action="back">' + icon("chevronLeft") + " " + esc(t("back")) + "</button>" +
          '<h2 class="sec" data-testid="close-friends-view">' + icon("heart") + " " + esc(t("closeFriends")) +
          ' <span id="cf-count">(' + list.length + ")</span></h2>" +
          '<p class="empty" style="text-align:left;padding:0 4px 10px">' + esc(t("closeFriendsExplain")) + "</p>";
        html += friends.length ? friends.map(function (f) {
          var on = list.indexOf(f.email) >= 0;
          return '<div class="person" data-testid="close-friend" data-email="' + esc(f.email) + '"><img src="' + f.photo + '" alt=""><div class="sp"><div class="nm">' + esc(f.name) + '</div><div class="ph">' + esc(f.email) + "</div></div>" +
            '<button class="chip' + (on ? " on" : "") + '" data-action="close-friend-toggle" data-email="' + esc(f.email) + '" data-testid="close-friend-toggle">' + esc(t(on ? "cfInList" : "cfAddList")) + "</button></div>";
        }).join("") : emptyState("users", t("noFriendsYet"));
        $("#content").innerHTML = html;
        paintPresenceBulbs();
        window.scrollTo(0, 0);
      });
  }
  /* v0.9.4 b17 (diagnóstico de demoras): Mi Perfil pintaba NADA
   * hasta que volvían juntas las 4 llamadas (muro y álbumes por el
   * portero). Ahora pinta AL INSTANTE desde las cachés del
   * adaptador y refresca en segundo plano SOLO si la firma de lo
   * pintado cambió — y nunca encima de la caja de edición abierta. */
  var PROFILE_SIG = "";
  function profileSig(wall, albums, friends) {
    return JSON.stringify([
      ME.name, ME.phrase || "", ME.photo, ME.cover || "",
      (wall || []).map(function (p) {
        return p.id + ":" + (p.likes || []).length + ":" + (p.comments || []).length + ":" + (p.edited ? 1 : 0) + ":" + (p.text || "");
      }).join(","),
      (albums || []).map(function (a) { return a.id + ":" + (a.photos || []).length + ":" + a.coverIndex; }).join(","),
      (friends || []).map(function (f) { return f.email; }).join(","),
      MY_EXTRAS ? MY_EXTRAS.savedPosts.length : -1
    ]);
  }
  /* Botón de portada SOBRE el hueco (decisión del dueño 2026-12-02:
   * la barra violeta era la portada vacía sin decir qué era). Sin
   * portada dice «Añadir portada»; con portada, «Cambiar portada».
   * Abre el editor de encuadre: la foto NO se estira ni se encoge. */
  function myCoverHtml(small) {
    return '<div class="profile-cover' + (small ? " small-cover" : "") + '" data-testid="profile-cover">' +
      (ME.cover ? '<img src="' + ME.cover + '" alt="">' : "") +
      '<button class="cover-add-btn" data-action="cover-change" data-testid="cover-add">' + icon("image") + " " +
      esc(t(ME.cover ? "changeCover" : "addCover")) + "</button></div>";
  }
  function paintMyProfile(wall, albums, friends, keepScroll) {
    PROFILE_SIG = profileSig(wall, albums, friends);
    var html = '<div class="card profile-head" data-testid="my-profile">' +
      myCoverHtml(false) +
      '<img class="big" src="' + ME.photo + '" alt=""><div class="nm" data-testid="my-name">' + esc(ME.name) +
      (ME.email === ADMIN ? adminBadge() : "") + "</div>" +
      (ME.username ? '<div class="un" data-testid="my-username">@' + esc(ME.username) + "</div>" : "") +
      '<div class="ph" data-testid="my-phrase">' + esc(ME.phrase || "") + '</div><div class="em">' + esc(ME.email) + "</div>" +
      '<div class="acts"><button class="btn ghost small" data-action="profile-edit">' + esc(t("editProfile")) + "</button></div></div>" +
      '<div id="edit-box"></div>';
    /* v0.9.3 — el panel Admin vive AQUÍ, como entrada destacada
     * de MI perfil, y SOLO existe si el correo de la sesión es
     * el del admin (jacoberis@gmail.com). Para cualquier otra
     * cuenta este HTML ni se genera: no hay superficie admin en
     * ninguna parte (ni barra, ni perfil, ni ajustes). */
    if (ME.email === ADMIN) {
      html += '<button class="admin-entry" data-action="admin-open" data-testid="profile-admin-entry">' +
        '<span class="admin-entry-ic">' + icon("shield") + '</span>' +
        '<span class="admin-entry-tx"><span class="admin-entry-tt">' + esc(t("adminPanel")) + '</span>' +
        '<span class="admin-entry-st">' + esc(t("admin")) + " · " + esc(ME.email) + "</span></span>" +
        '<span class="admin-entry-arrow">' + icon("chevronRight") + "</span></button>";
    }
    html += '<h2 class="sec">' + esc(t("myWall")) + "</h2>";
    html += wall.length ? wall.map(postCard).join("") : emptyState("article", t("noPostsYet"));
    html += '<h2 class="sec">' + esc(t("myFriends")) + "</h2>" + friendsStrip(friends);
    html += '<h2 class="sec">' + esc(t("myAlbums")) + "</h2>" + albumsGrid(ME.email, albums) +
      '<div class="card" style="margin-top:12px"><div class="field"><label>' + esc(t("albumName")) + '</label>' +
      '<input data-testid="album-name" placeholder="' + esc(t("albumName")) + '"></div>' +
      '<button class="btn small" data-action="album-create">' + icon("plusCircle") + " " + esc(t("newAlbum")) + "</button></div>";
    /* v0.9.4: «Guardados», mi colección privada de posts. */
    html += '<h2 class="sec">' + esc(t("savedPosts")) + "</h2>" +
      '<button class="btn ghost small" data-action="saved-open" data-testid="saved-open">' + icon("bookmark") + " " +
      esc(t("savedPosts")) + " (" + (MY_EXTRAS ? MY_EXTRAS.savedPosts.length : 0) + ")</button>";
    /* v0.6: los Ajustes YA NO viven al final de Perfil — tienen
     * su propia pestaña (engranaje) en la barra inferior. */
    $("#content").innerHTML = html;
    paintPresenceBulbs();
    warmImages([ME.cover, ME.photo].concat((wall || []).reduce(function (acc, p) {
      return acc.concat(p.photos || []);
    }, [])));
    if (!keepScroll) window.scrollTo(0, 0);
  }
  function renderMyProfile(fromNav) {
    LAST_VIEW = function () { renderMyProfile(true); };
    if (!fromNav) TAB = "profile";
    var w0 = Drive.getWallCached ? Drive.getWallCached(ME.email, ME.email) : null;
    var a0 = Drive.getAlbumsCached ? Drive.getAlbumsCached(ME.email, ME.email) : null;
    paintMyProfile(w0 || [], a0 || [], FRIENDS_LIST || [], !!fromNav);
    Promise.all([soft(Drive.getWall(ME.email, ME.email), []), soft(Drive.getAlbums(ME.email, ME.email), []), soft(Drive.getFriends(ME.email), []),
                 MY_EXTRAS ? Promise.resolve(MY_EXTRAS) : soft(Drive.getMyExtras ? Drive.getMyExtras(ME.email) : Promise.resolve(null), null)])
      .then(function (res) {
        if (res[3]) MY_EXTRAS = res[3];
        var wall = res[0] || [], albums = res[1] || [], friends = res[2];
        if (friends) FRIENDS_LIST = friends;
        if (TAB !== "profile" || NAV.length) return;
        var eb = $("#edit-box");
        if (eb && eb.innerHTML) return;   /* edición abierta: no se pisa */
        if (profileSig(wall, albums, FRIENDS_LIST) === PROFILE_SIG) { paintPresenceBulbs(); return; }
        paintMyProfile(wall, albums, FRIENDS_LIST, true);
      });
  }
  /* ---------- editor de portada (b17) ----------
   * La foto se presenta con su aspecto INTACTO (la escala base es
   * la de «cubrir» el hueco, sin deformar); el usuario la arrastra
   * y le da zoom, y al guardar se dibuja en un lienzo EXACTAMENTE
   * lo encuadrado. La imagen guardada ya es el encuadre del
   * usuario: al mostrarse no vuelve a cortarse ni estirarse. */
  var COVER_EDIT = null;
  function openCoverEditor(dataUrl) {
    closeCoverEditor();
    var veil = document.createElement("div");
    veil.id = "cover-editor";
    veil.innerHTML = '<div class="cover-ed-box">' +
      '<h3>' + esc(t("coverEditTitle")) + "</h3>" +
      '<div class="cover-ed-frame" data-testid="cover-frame"><img data-testid="cover-ed-img" alt="" draggable="false"></div>' +
      '<p class="ph" style="margin:10px 0">' + esc(t("coverDragHint")) + "</p>" +
      '<label style="display:flex;gap:10px;align-items:center">' + esc(t("coverZoom")) +
      ' <input type="range" data-testid="cover-zoom" min="100" max="300" value="100" style="flex:1"></label>' +
      '<div style="display:flex;gap:9px;justify-content:flex-end;margin-top:14px">' +
      '<button class="btn ghost" data-action="cover-cancel">' + esc(t("cancel")) + "</button>" +
      '<button class="btn" data-action="cover-save" data-testid="cover-save">' + esc(t("coverUse")) + "</button></div></div>";
    document.body.appendChild(veil);
    var img = veil.querySelector("[data-testid='cover-ed-img']");
    var frame = veil.querySelector("[data-testid='cover-frame']");
    COVER_EDIT = { img: img, frame: frame, zoom: 1, dx: 0, dy: 0, dispW: 0, dispH: 0 };
    img.addEventListener("load", function () { layoutCoverEditor(); });
    img.src = dataUrl;
    if (img.complete && img.naturalWidth) layoutCoverEditor();
    var drag = null;
    frame.addEventListener("pointerdown", function (e) {
      drag = { x: e.clientX, y: e.clientY, dx: COVER_EDIT.dx, dy: COVER_EDIT.dy };
      try { frame.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    frame.addEventListener("pointermove", function (e) {
      if (!drag || !COVER_EDIT) return;
      COVER_EDIT.dx = drag.dx + (e.clientX - drag.x);
      COVER_EDIT.dy = drag.dy + (e.clientY - drag.y);
      layoutCoverEditor();
    });
    frame.addEventListener("pointerup", function () { drag = null; });
    frame.addEventListener("pointercancel", function () { drag = null; });
    veil.querySelector("[data-testid='cover-zoom']").addEventListener("input", function () {
      if (!COVER_EDIT) return;
      COVER_EDIT.zoom = (parseInt(this.value, 10) || 100) / 100;
      layoutCoverEditor();
    });
  }
  function layoutCoverEditor() {
    var ce = COVER_EDIT;
    if (!ce || !ce.img.naturalWidth) return;
    var fw = ce.frame.clientWidth, fh = ce.frame.clientHeight;
    if (!fw || !fh) return;
    var base = Math.max(fw / ce.img.naturalWidth, fh / ce.img.naturalHeight);
    var w = ce.img.naturalWidth * base * ce.zoom;
    var h = ce.img.naturalHeight * base * ce.zoom;
    ce.dx = Math.min(0, Math.max(fw - w, ce.dx));
    ce.dy = Math.min(0, Math.max(fh - h, ce.dy));
    ce.dispW = w; ce.dispH = h;
    ce.img.style.width = w + "px";
    ce.img.style.height = h + "px";
    ce.img.style.left = ce.dx + "px";
    ce.img.style.top = ce.dy + "px";
  }
  function closeCoverEditor() {
    var v = $("#cover-editor");
    if (v) v.remove();
    COVER_EDIT = null;
  }
  function saveCoverEditor() {
    var ce = COVER_EDIT;
    if (!ce || !ce.dispW) return;
    var W = 1000;
    var H = Math.max(1, Math.round(W * ce.frame.clientHeight / ce.frame.clientWidth));
    var cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    var k = W / ce.frame.clientWidth;
    cv.getContext("2d").drawImage(ce.img, ce.dx * k, ce.dy * k, ce.dispW * k, ce.dispH * k);
    var dataUrl = cv.toDataURL("image/jpeg", 0.85);
    closeCoverEditor();
    /* Build 19 (A3/A12): la portada se guarda local primero en el
     * adaptador (sin esperar al portero) y un fallo se avisa. */
    Drive.updateProfile(ME.email, { cover: dataUrl }).then(function (m) {
      if (m) { ME = m; DIR[ME.email] = m; }
      toast(t("profileSaved"));
      rerenderCurrent();
    }).catch(function (err) { toast(humanError(err)); });
  }

  function renderEditProfile() {
    $("#edit-box").innerHTML = '<div class="card"><div class="field"><label>' + esc(t("name")) + '</label>' +
      '<input data-testid="edit-name" value="' + esc(ME.name) + '"></div>' +
      '<div class="field"><label>' + esc(t("phrase")) + '</label>' +
      '<input data-testid="edit-phrase" value="' + esc(ME.phrase || "") + '"></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost small" data-action="avatar-change">' + icon("image") + " " + esc(t("changePhoto")) + "</button>" +
      '<button class="btn ghost small" data-action="cover-change">' + icon("image") + " " + esc(t("changeCover")) + "</button>" +
      '<button class="btn small" data-action="profile-save">' + esc(t("save")) + "</button>" +
      '<button class="btn ghost small" data-action="profile-cancel">' + esc(t("cancel")) + "</button></div></div>";
  }

  /* ==================== AJUSTES (v0.6) ====================
   * Pantalla ÚNICA de ajustes tras el engranaje de la barra
   * inferior (fuera de Perfil, por orden del dueño). REGLA: cada
   * interruptor hace algo real y persiste — nada decorativo:
   *  · Cuenta: nombre, frase, foto y portada (updateProfile).
   *  · Apariencia: tema e idioma (locales, inmediatos).
   *  · Privacidad: las 5 claves de privacy del registro.
   *  · Presencia: presenceVis (el bombillo verde/rojo la respeta).
   *  · Avisos: notifPrefs por tipo — el portero no crea los
   *    apagados, el correo los respeta y la app no los muestra ni
   *    los cuenta.
   *  · Llamadas y mensajes: chatPrefs — «visto» (mi app deja de
   *    marcar leído) y tono de llamada entrante.
   *  · Datos: exportar lo propio (JSON), limpiar la caché local de
   *    configuraciones, borrar mi cuenta (borrado total, nº 44).
   *  · Bloqueados: lista con desbloqueo (el bloqueo es total).
   *  · Ayuda: normas escritas y contacto directo con el admin.
   *  · Admin (solo el admin): entrada a su panel (con anuncios). */
  var BLOCKED_CACHE = null;
  function prefRow(kind, key, labelKey) {
    var prefs = kind === "notif" ? (ME.notifPrefs || {}) : (ME.chatPrefs || {});
    var cur = prefs[key] !== false;
    return '<div class="set-row" data-testid="' + (kind === "notif" ? "notifpref-" : "chatpref-") + key + '"><div class="lbl">' + esc(t(labelKey)) + '</div><div class="seg">' +
      [["on", "optOn"], ["off", "optOff"]].map(function (o) {
        var active = (o[0] === "on") === cur;
        return '<button data-action="' + (kind === "notif" ? "notif-pref" : "chat-pref") + '" data-key="' + key + '" data-value="' + o[0] + '" class="' +
          (active ? "active" : "") + '">' + esc(t(o[1])) + "</button>";
      }).join("") + "</div></div>";
  }
  /* v0.7 — tarjeta «Acceso»: contraseña de la red, Face ID, PIN y
   * recordarme/entrada automática. Todo es OPT-IN (Batería 2: sin
   * bloqueo de apertura por defecto). El estado de la bóveda se
   * cachea como el de bloqueados y se refresca tras cada cambio. */
  function accessCardHtml() {
    var v = (ACCESS_STATE && ACCESS_STATE.vault) || null;
    var html = '<div class="card" data-testid="access-card"><h3 class="set-h">' + icon("shield") + " " + esc(t("settingsAccess")) + "</h3>";
    html += '<div class="set-row"><div class="lbl">' + esc(t("accessPasswordState")) + '</div><div class="seg"><span class="ph">' +
      esc(ME.hasPassword ? t("accessPasswordOn") : t("accessPasswordOff")) + "</span></div></div>" +
      '<div class="field"><label>' + esc(t("networkPassword")) + '</label><input type="password" data-testid="access-pass" autocomplete="new-password">' +
      '<div class="char-count" style="text-align:left">' + esc(t("passwordHint")) + "</div></div>" +
      '<div class="field"><label>' + esc(t("confirmPassword")) + '</label><input type="password" data-testid="access-pass2" autocomplete="new-password"></div>' +
      '<label class="check-row"><input type="checkbox" data-testid="access-remember"> ' + esc(t("rememberMe")) +
      '<span class="ph" style="display:block;font-size:12px">' + esc(t("rememberExplain")) + "</span></label>" +
      '<label class="check-row"><input type="checkbox" data-testid="access-auto"> ' + esc(t("autoEnter")) + "</label>" +
      '<button class="btn small" data-action="access-save-password" data-testid="access-pass-save">' +
      esc(ME.hasPassword ? t("changePassword") : t("setPasswordBtn")) + "</button>";
    if (v && v.available) {
      html += '<div class="set-row" style="margin-top:14px"><div class="lbl">' + esc(t("faceId")) + '</div><div class="seg">' +
        '<button data-action="access-faceid-toggle" data-testid="access-faceid-btn" class="' + (v.faceId ? "active" : "") + '">' +
        esc(v.faceId ? t("pinOn") : t("pinOff")) + "</button></div></div>" +
        '<div class="ph" style="font-size:12.5px;margin-bottom:8px">' + esc(v.faceId ? t("faceIdOn") : t("faceIdOff")) + "</div>";
      html += '<div class="set-row"><div class="lbl">' + esc(t("pinCode")) + '</div><div class="seg"><span class="ph">' +
        esc(v.hasPin ? t("pinOn") + " (" + v.pinLength + ")" : t("pinOff")) + "</span></div></div>" +
        '<div class="ph" style="font-size:12.5px;margin-bottom:8px">' + esc(t("pinChoose")) + "</div>" +
        '<div class="field"><label>' + esc(t("pinEnter")) + '</label><input type="password" inputmode="numeric" data-testid="access-pin"></div>' +
        '<div class="field"><label>' + esc(t("pinConfirm")) + '</label><input type="password" inputmode="numeric" data-testid="access-pin2"></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost small" data-action="access-pin-save" data-testid="access-pin-save">' + esc(t("pinCode")) + "</button>" +
        (v.hasPin ? '<button class="btn ghost small" data-action="access-pin-remove" data-testid="access-pin-remove">' + esc(t("pinRemove")) + "</button>" : "") + "</div>";
      html += '<div class="set-row" style="margin-top:14px"><div class="lbl">' + esc(t("autoEnter")) + '</div><div class="seg">' +
        '<button data-action="access-auto-toggle" data-testid="access-auto-btn" class="' + (v.autoEnter ? "active" : "") + '">' +
        esc(v.autoEnter ? t("pinOn") : t("pinOff")) + "</button></div></div>" +
        '<div class="ph" style="font-size:12.5px">' + esc(t("autoEnterExplain")) + "</div>";
    }
    return html + "</div>";
  }
  function refreshAccessState() {
    if (!Drive.vaultStatus) return;
    Drive.vaultStatus().then(function (v) {
      ACCESS_STATE = { vault: v || { available: false } };
      if (TAB === "settings" && !NAV.length) renderSettings();
    }).catch(function () {});
  }
  function renderSettings() {
    LAST_VIEW = renderSettings;
    NOTIF_OPEN = false;
    if (BLOCKED_CACHE === null) {
      soft(Drive.getBlocked(ME.email), []).then(function (list) {
        BLOCKED_CACHE = list || [];
        /* v0.9.2 (Frente 6): la corrección en segundo plano no
         * reconstruye Ajustes si el usuario está escribiendo en
         * una de sus cajas; la lista se pinta en la próxima
         * apertura. */
        if (TAB === "settings" && !NAV.length && !boxActive()) renderSettings();
      });
    }
    if (ACCESS_STATE === null) { ACCESS_STATE = { vault: null }; refreshAccessState(); }
    var blocked = BLOCKED_CACHE || [];
    var html = '<h2 class="sec">' + icon("gear") + " " + esc(t("settings")) + "</h2>";
    /* Cuenta */
    html += '<div class="card"><h3 class="set-h">' + icon("user") + " " + esc(t("settingsAccount")) + "</h3>" +
      myCoverHtml(true) +
      '<div style="display:flex;gap:12px;align-items:center;margin-bottom:12px"><img src="' + ME.photo + '" alt="" style="width:56px;height:56px;border-radius:50%;object-fit:cover">' +
      '<div><div style="font-weight:800">' + esc(ME.name) + '</div><div class="ph">' + (ME.username ? "@" + esc(ME.username) + " · " : "") + esc(ME.email) + "</div></div></div>" +
      '<div class="field"><label>' + esc(t("name")) + '</label><input data-testid="set-name" value="' + esc(ME.name) + '"></div>' +
      '<div class="field"><label>' + esc(t("phrase")) + '</label><input data-testid="set-phrase" value="' + esc(ME.phrase || "") + '"></div>' +
      /* v0.9.4: mi fecha de nacimiento (vive en MIS datos propios;
       * es la que usan los avisos de cumpleaños de mis amigos). */
      '<div class="field"><label>' + esc(t("birthdateLabel")) + '</label><div style="display:flex;gap:8px">' +
      '<input type="date" data-testid="set-birthdate" value="' + esc((MY_EXTRAS && MY_EXTRAS.birthdate) || "") + '" style="flex:1">' +
      '<button class="btn ghost small" data-action="birthdate-save">' + esc(t("save")) + "</button></div></div>" +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost small" data-action="avatar-change">' + icon("image") + " " + esc(t("changePhoto")) + "</button>" +
      '<button class="btn ghost small" data-action="cover-change">' + icon("image") + " " + esc(t("changeCover")) + "</button>" +
      '<button class="btn small" data-action="settings-save-profile" data-testid="settings-save">' + esc(t("save")) + "</button></div></div>";
    /* Apariencia */
    html += '<div class="card"><h3 class="set-h">' + icon("article") + " " + esc(t("settingsAppearance")) + "</h3>" +
      '<div class="set-row" data-testid="theme-row"><div class="lbl">' + esc(t("theme")) + '</div><div class="seg">' +
      [["dark", "themeDark"], ["light", "themeLight"]].map(function (o) {
        return '<button data-action="theme-set" data-value="' + o[0] + '" class="' +
          (currentTheme() === o[0] ? "active" : "") + '">' + esc(t(o[1])) + "</button>";
      }).join("") + "</div></div>" +
      '<div class="set-row"><div class="lbl">' + esc(t("language")) + '</div><div class="seg">' +
      ["es", "en"].map(function (l) {
        return '<button data-action="lang-set" data-lang="' + l + '" class="' + (I18N.lang === l ? "active" : "") + '">' +
          (l === "es" ? "Español" : "English") + "</button>";
      }).join("") + "</div></div></div>";
    /* Privacidad */
    html += '<div class="card"><h3 class="set-h">' + icon("lock") + " " + esc(t("privacy")) + "</h3>" +
      privacyRow("posts", "privPosts", [["friends", "optFriends"], ["network", "optNetwork"]]) +
      privacyRow("albums", "privAlbums", [["friends", "optFriends"], ["network", "optNetwork"]]) +
      privacyRow("friendsList", "privFriends", [["friends", "optFriends"], ["network", "optNetwork"], ["onlyme", "optOnlyMe"]]) +
      privacyRow("requests", "privRequests", [["all", "optAll"], ["none", "optNobody"]]) +
      privacyRow("emailVis", "privEmail", [["nobody", "optNobodySee"], ["friends", "optFriends"], ["network", "optNetwork"]]) +
      '<p class="empty" style="padding-top:2px">' + esc(t("albumsPrivacyNote")) + "</p></div>";
    /* Mejores amigos (build 15): la lista de la audiencia
     * restringida de historias; la aplica el servidor al leer. */
    html += '<div class="card"><h3 class="set-h">' + icon("heart") + " " + esc(t("closeFriends")) + "</h3>" +
      '<p class="empty" style="text-align:left;padding:0 0 8px">' + esc(t("closeFriendsExplain")) + "</p>" +
      '<button class="btn ghost small" data-action="close-friends-open" data-testid="close-friends-open">' + icon("users") + " " +
      esc(t("editCloseFriends")) + " (" + ((MY_EXTRAS && MY_EXTRAS.closeFriends) || []).length + ")</button></div>";
    /* Presencia */
    html += '<div class="card"><h3 class="set-h">' + icon("bell") + " " + esc(t("settingsPresence")) + "</h3>" +
      privacyRow("presenceVis", "privPresence", [["friends", "optFriends"], ["network", "optNetwork"], ["nobody", "optNobodySee"]]) +
      '<p class="empty" style="padding-top:2px">' + esc(t("presenceExpl")) + "</p></div>";
    /* Avisos por tipo */
    html += '<div class="card"><h3 class="set-h">' + icon("bell") + " " + esc(t("notifications")) + "</h3>" +
      prefRow("notif", "messages", "notifMessages") +
      prefRow("notif", "calls", "notifCalls") +
      prefRow("notif", "friendPosts", "notifFriendPosts") +
      prefRow("notif", "requests", "notifRequests") +
      prefRow("notif", "likesComments", "notifLikesComments") +
      prefRow("notif", "adminAnnouncements", "notifAnnouncements") +
      prefRow("notif", "birthdays", "notifBirthdays") + "</div>";
    /* Acceso (v0.7) */
    html += accessCardHtml();
    /* Mi espacio (v0.8): mi contenido vive en MI Google Drive. */
    html += '<div class="card"><h3 class="set-h">' + icon("shield") + " " + esc(t("mySpace")) + "</h3>" +
      '<p class="empty" style="padding:0">' + esc(t("mySpaceText")) + "</p>" +
      '<div style="margin-top:10px"><button class="btn ghost small" data-action="space-sync" data-testid="space-sync">' + esc(t("syncSpaceAccess")) + "</button></div></div>";
    /* Llamadas y mensajes */
    html += '<div class="card"><h3 class="set-h">' + icon("chat") + " " + esc(t("settingsChat")) + "</h3>" +
      prefRow("chat", "readReceipts", "prefReadReceipts") +
      prefRow("chat", "ringtone", "prefRingtone") + "</div>";
    /* Bloqueados */
    html += '<div class="card"><h3 class="set-h">' + icon("ban") + " " + esc(t("blockedUsers")) + '</h3><div data-testid="blocked-list">' +
      (blocked.length ? blocked.map(function (b) {
        return '<div class="person" data-testid="blocked" data-email="' + esc(b.email) + '"><img src="' + b.photo + '" alt="">' +
          '<div class="sp"><div class="nm">' + esc(b.name) + '</div><div class="ph">' + esc(b.email) + "</div></div>" +
          '<button class="btn ghost small" data-action="unblock" data-email="' + esc(b.email) + '">' + esc(t("unblock")) + "</button></div>";
      }).join("") : '<p class="empty">' + esc(t("noBlocked")) + "</p>") + "</div></div>";
    /* Datos */
    html += '<div class="card"><h3 class="set-h">' + icon("download") + " " + esc(t("settingsData")) + "</h3>" +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost small" data-action="export-data" data-testid="export-btn">' + icon("download") + " " + esc(t("exportData")) + "</button>" +
      '<button class="btn ghost small" data-action="clear-cache" data-testid="clear-cache-btn">' + icon("refresh") + " " + esc(t("clearCache")) + "</button></div>" +
      '<div id="export-zone"></div>' +
      '<div style="margin-top:16px"><button class="btn danger small" data-action="delete-account" data-testid="delete-account-btn">' + icon("trash") + " " + esc(t("deleteAccount")) + "</button></div></div>";
    /* Ayuda */
    html += '<div class="card"><h3 class="set-h">' + icon("book") + " " + esc(t("settingsHelp")) + "</h3>" +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost small" data-action="rules-open" data-testid="rules-btn">' + icon("book") + " " + esc(t("rulesTitle")) + "</button>" +
      (ME.email !== ADMIN ? '<button class="btn ghost small" data-action="open-chat" data-email="' + esc(ADMIN) + '">' + icon("shield") + " " + esc(t("contactAdmin")) + "</button>" : "") + "</div>" +
      '<div id="rules-zone"></div>' +
      '<p class="empty" style="padding-top:10px">Jared\'s Scrolling · v0.9.4</p></div>';
    /* v0.9.3: Ajustes YA NO enlaza al panel Admin — su única casa
     * es la entrada destacada de MI perfil (redistribución
     * aprobada). Para un no-admin nunca existió (iba guardado). */
    html += '<button class="btn danger" data-action="signout" style="margin-top:4px">' + esc(t("signOut")) + "</button>";
    $("#content").innerHTML = html;
    window.scrollTo(0, 0);
  }

  /* ---------------- álbum ---------------- */
  function renderAlbum(owner, albumId, freshNav) {
    NOTIF_OPEN = false;
    LAST_VIEW = function () { renderAlbum(owner, albumId, false); };
    if (freshNav !== false) NAV.push(function () { renderProfile(owner); });
    soft(Drive.getAlbums(ME.email, owner), []).then(function (albums) {
      albums = albums || [];
      var a = albums.filter(function (x) { return x.id === albumId; })[0];
      if (!a) { goBack(); return; }
      ALBUM_VIEW = { owner: owner, album: a };
      var own = owner === ME.email;
      var html = '<button class="back-btn" data-action="back">' + icon("chevronLeft") + " " + esc(t("back")) + "</button>" +
        '<h2 class="sec" data-testid="album-page" data-album-id="' + a.id + '">' + icon("folder") + " " + esc(a.name) + "</h2>";
      if (own) {
        var cur = a.privacy || "inherit";
        html += '<div class="set-row" data-testid="album-privacy"><div class="lbl">' + esc(t("albumPrivacy")) + '</div><div class="seg">' +
          [["inherit", "privInherit"], ["friends", "optFriends"], ["network", "optNetwork"]].map(function (o) {
            return '<button data-action="album-privacy-set" data-album-id="' + a.id + '" data-value="' + o[0] + '" class="' +
              (cur === o[0] ? "active" : "") + '">' + esc(t(o[1])) + "</button>";
          }).join("") + "</div></div>";
      }
      html += a.photos.length ? '<div class="photos-grid">' + a.photos.map(function (ph) {
        var privBtn = "";
        if (own) {
          var pv = ph.privacy || "inherit";
          var lbl = pv === "friends" ? icon("lock") + " " + t("optFriends") : (pv === "network" ? icon("users") + " " + t("optNetwork") : t("privInherit"));
          privBtn = '<button class="priv" data-action="photo-privacy" data-album-id="' + a.id + '" data-idx="' + ph.idx +
            '" data-priv="' + pv + '" title="' + esc(t("photoPrivacy")) + '">' + esc(lbl) + "</button>";
        }
        return '<figure><img data-testid="album-photo" data-action="album-photo-open" data-idx="' + ph.idx + '" src="' + ph.src + '" alt="">' + privBtn +
          (ph.idx === a.coverIndex ? '<span class="cov">' + esc(t("cover")) + "</span>" : "") +
          (own && ph.idx !== a.coverIndex ? '<button class="setcov" data-action="album-set-cover" data-album-id="' + a.id + '" data-idx="' + ph.idx + '">' + esc(t("setCover")) + "</button>" : "") +
          "</figure>";
      }).join("") + "</div>" : '<p class="empty">' + esc(t("emptyAlbum")) + "</p>";
      if (own) html += '<div style="margin-top:14px"><button class="btn small" data-action="album-add-photo" data-album-id="' + a.id + '">' + icon("plusCircle") + " " + esc(t("addPhotos")) + "</button></div>";
      $("#content").innerHTML = html;
      window.scrollTo(0, 0);
    });
  }

  /* ---------------- admin ----------------
   * v0.9.4 b17 (diagnóstico de demoras + panel completo):
   * · El panel pintaba NADA hasta que volvían adminMembers (sin
   *   caché, viaje completo al portero) y allPosts (la lectura más
   *   cara). Ahora pinta la CÁSCARA y cada sección AL INSTANTE
   *   desde las cachés, y el refresco en segundo plano parchea
   *   SOLO la sección cuya firma cambió (la caja del anuncio jamás
   *   se pisa).
   * · Herramientas del piso SIN servidor (las reglas publicadas ya
   *   lo permiten): moderar REELS, HISTORIAS y ÁLBUMES (ver y
   *   borrar), estadísticas básicas de la red y detalle por
   *   miembro, además de anuncio, miembros/expulsar y posts.
   * · Pendiente del piso SERVIDOR (no construido, no simulado):
   *   suspender sin borrar, denuncias/reportes y borrar comentarios
   *   ajenos. PROHIBIDO por la regla de privacidad del dueño: leer
   *   mensajes privados ajenos — el panel no los toca. */
  function adminData() {
    return {
      members: Drive.adminGetMembersCached ? Drive.adminGetMembersCached(ME.email) : [],
      posts: Drive.getAllPostsCached ? Drive.getAllPostsCached() : [],
      reels: Drive.getReelsCached ? Drive.getReelsCached() : [],
      stories: Drive.adminGetStoriesCached ? Drive.adminGetStoriesCached(ME.email) : [],
      albums: Drive.adminGetAlbumsCached ? Drive.adminGetAlbumsCached(ME.email) : []
    };
  }
  function adminStatsHtml(d) {
    var cells = [[t("statMembers"), d.members.length], [t("statPosts"), d.posts.length],
                 [t("statReels"), d.reels.length], [t("statStories"),
                   d.stories.reduce(function (n, g) { return n + (g.items || []).length; }, 0)],
                 [t("statAlbums"), d.albums.length]];
    return '<div class="admin-stats">' + cells.map(function (c) {
      return '<div class="admin-stat"><div class="admin-stat-n">' + c[1] + '</div><div class="admin-stat-l">' + esc(c[0]) + "</div></div>";
    }).join("") + "</div>";
  }
  function adminMembersHtml(members) {
    return members.map(function (m) {
      var right = m.email === ME.email ? '<span class="tag-admin">' + esc(t("demoAdminNote")) + "</span>"
        : '<button class="btn danger small" data-action="admin-expel" data-email="' + esc(m.email) + '">' + esc(t("expel")) + "</button>";
      return '<div class="person" data-testid="member-row" data-email="' + esc(m.email) + '"><img src="' + m.photo + '" alt="">' +
        '<div class="sp"><div class="nm">' + esc(m.name) + '</div><div class="ph">' + esc(m.email) +
        (m.username ? " · @" + esc(m.username) : "") + "</div></div>" +
        '<button class="btn ghost small" data-action="admin-member-detail" data-email="' + esc(m.email) + '">' + esc(t("memberDetail")) + "</button>" +
        right + "</div>";
    }).join("");
  }
  function adminPostsHtml(posts) {
    return posts.length ? posts.map(function (p) {
      var a = memberOf(p.author);
      return '<div class="person" data-testid="admin-post" data-post-id="' + p.id + '"><img src="' + a.photo + '" alt="">' +
        '<div class="sp"><div class="nm">' + esc(a.name) + '</div><div class="ph" style="max-width:150px">' + esc(p.text || t("photoMsg")) + "</div></div>" +
        '<button class="btn danger small" data-action="admin-delete-post" data-post-id="' + p.id + '">' + esc(t("deleteBtn")) + "</button></div>";
    }).join("") : emptyState("article", t("noPostsYet"));
  }
  function adminReelsHtml(reels) {
    return reels.length ? reels.map(function (r) {
      var a = memberOf(r.author);
      return '<div class="person" data-testid="admin-reel" data-reel-id="' + r.id + '">' +
        (r.coverThumb ? '<img src="' + r.coverThumb + '" alt="">' : '<img src="' + a.photo + '" alt="">') +
        '<div class="sp"><div class="nm">' + esc(a.name) + '</div><div class="ph" style="max-width:150px">' + esc(r.caption || t("photoMsg")) + "</div></div>" +
        '<button class="btn danger small" data-action="admin-delete-reel" data-reel-id="' + r.id + '">' + esc(t("deleteBtn")) + "</button></div>";
    }).join("") : emptyState("video", t("noPostsYet"));
  }
  function adminStoriesHtml(groups) {
    var rows = [];
    (groups || []).forEach(function (g) {
      var a = memberOf(g.email);
      (g.items || []).forEach(function (s) {
        rows.push('<div class="person" data-testid="admin-story" data-story-id="' + s.id + '"><img src="' + (s.photo || a.photo) + '" alt="">' +
          '<div class="sp"><div class="nm">' + esc(a.name) + '</div><div class="ph">' +
          esc(new Date(s.ts).toLocaleString()) + "</div></div>" +
          '<button class="btn danger small" data-action="admin-delete-story" data-story-id="' + s.id + '">' + esc(t("deleteBtn")) + "</button></div>");
      });
    });
    return rows.length ? rows.join("") : emptyState("camera", t("noPostsYet"));
  }
  function adminAlbumsHtml(list) {
    return list.length ? list.map(function (e) {
      var a = memberOf(e.owner);
      var al = e.album;
      return '<div class="person" data-testid="admin-album" data-album-id="' + al.id + '">' +
        (al.cover ? '<img src="' + al.cover + '" alt="">' : '<img src="' + a.photo + '" alt="">') +
        '<div class="sp"><div class="nm">' + esc(al.name || "") + '</div><div class="ph">' + esc(a.name) + " · " +
        (al.photos ? al.photos.length : (al.totalPhotos || 0)) + "</div></div>" +
        '<button class="btn danger small" data-action="admin-delete-album" data-owner="' + esc(e.owner) + '" data-album-id="' + al.id + '">' + esc(t("deleteBtn")) + "</button></div>";
    }).join("") : emptyState("folder", t("noPostsYet"));
  }
  var ADMIN_SIGS = {};
  function adminSectionSig(name, d) {
    if (name === "stats") return [d.members.length, d.posts.length, d.reels.length,
      d.stories.reduce(function (n, g) { return n + (g.items || []).length; }, 0), d.albums.length].join(":");
    if (name === "members") return d.members.map(function (m) { return m.email; }).join(",");
    if (name === "posts") return d.posts.map(function (p) { return p.id; }).join(",");
    if (name === "reels") return d.reels.map(function (r) { return r.id; }).join(",");
    if (name === "stories") return d.stories.map(function (g) {
      return g.email + "(" + (g.items || []).map(function (s) { return s.id; }).join(",") + ")";
    }).join(",");
    if (name === "albums") return d.albums.map(function (e) { return e.owner + "/" + e.album.id; }).join(",");
    return "";
  }
  function patchAdminSections() {
    if (!$("#admin-members")) return;   /* el panel no está abierto */
    var d = adminData();
    var jobs = [["stats", "#admin-stats", adminStatsHtml], ["members", "#admin-members", adminMembersHtml],
                ["posts", "#admin-posts", adminPostsHtml], ["reels", "#admin-reels", adminReelsHtml],
                ["stories", "#admin-stories", adminStoriesHtml], ["albums", "#admin-albums", adminAlbumsHtml]];
    jobs.forEach(function (j) {
      var sig = adminSectionSig(j[0], d);
      if (ADMIN_SIGS[j[0]] === sig) return;
      var box = $(j[1]);
      if (!box) return;
      ADMIN_SIGS[j[0]] = sig;
      box.innerHTML = j[2](j[0] === "stats" ? d : d[j[0]]);
    });
  }
  function renderAdmin() {
    LAST_VIEW = renderAdmin;
    if (ME.email !== ADMIN) { showTab("feed"); return; }
    var d = adminData();
    ADMIN_SIGS = { stats: adminSectionSig("stats", d), members: adminSectionSig("members", d),
                   posts: adminSectionSig("posts", d), reels: adminSectionSig("reels", d),
                   stories: adminSectionSig("stories", d), albums: adminSectionSig("albums", d) };
    var html = '<button class="back-btn" data-action="back">' + icon("chevronLeft") + " " + esc(t("back")) + "</button>" +
      '<h2 class="sec">' + icon("shield") + " " + esc(t("adminPanel")) + "</h2>" +
      '<div class="card" data-testid="announce-card"><h3 class="set-h">' + icon("bell") + " " + esc(t("announceTitle")) + "</h3>" +
      '<div class="field"><input data-testid="announce-input" placeholder="' + esc(t("announcePh")) + '"></div>' +
      '<button class="btn small" data-action="announce-send" data-testid="announce-send">' + esc(t("announceTitle")) + "</button></div>" +
      '<h2 class="sec">' + esc(t("adminStats")) + '</h2><div data-testid="admin-stats" id="admin-stats">' + adminStatsHtml(d) + "</div>" +
      '<h2 class="sec">' + esc(t("members")) + '</h2><div data-testid="admin-members" id="admin-members">' + adminMembersHtml(d.members) + "</div>" +
      '<div id="admin-member-detail"></div>' +
      '<h2 class="sec">' + esc(t("allPosts")) + '</h2><div data-testid="admin-posts" id="admin-posts">' + adminPostsHtml(d.posts) + "</div>" +
      '<h2 class="sec">' + esc(t("adminReels")) + '</h2><div data-testid="admin-reels" id="admin-reels">' + adminReelsHtml(d.reels) + "</div>" +
      '<h2 class="sec">' + esc(t("adminStories")) + '</h2><div data-testid="admin-stories" id="admin-stories">' + adminStoriesHtml(d.stories) + "</div>" +
      '<h2 class="sec">' + esc(t("adminAlbums")) + '</h2><div data-testid="admin-albums" id="admin-albums">' + adminAlbumsHtml(d.albums) + "</div>";
    $("#content").innerHTML = html;
    /* Refresco en segundo plano: ninguna sección espera para
     * pintarse; al llegar los datos se parchea solo lo que cambió. */
    var jobs = [soft(Drive.adminGetMembers(ME.email), null), soft(Drive.getAllPosts(), null)];
    if (Drive.adminGetStories) jobs.push(soft(Drive.adminGetStories(ME.email), null));
    if (Drive.adminGetAlbums) jobs.push(soft(Drive.adminGetAlbums(ME.email), null));
    if (Drive.getReels) jobs.push(soft(Drive.getReels(), null));
    Promise.all(jobs).then(function () { patchAdminSections(); });
  }

  /* ---------------- acciones (delegación) ---------------- */
  function currentPostId(el) {
    var card = el.closest("[data-post-id]");
    return card ? card.getAttribute("data-post-id") : null;
  }
  function rerenderCurrent() {
    if (LAST_VIEW) LAST_VIEW();
    else showTab(TAB);
  }
  function savePublishText() {
    var ta = $("[data-testid='post-text']");
    if (ta) publishDraft.text = ta.value;
    var loc = $("[data-testid='post-location']");
    if (loc) publishDraft.location = loc.value;
  }
  function snapshotRegister() {
    ["first", "last", "birth", "email", "username", "pass", "pass2"].forEach(function (k) {
      var el = $("[data-testid='reg-" + k + "']");
      if (el) registerDraft[k] = el.value;
    });
  }
  document.addEventListener("click", function (e) {
    /* v0.9.4: el clic sintético tras un long-press cae sobre el
     * elemento presionado: solo ese clic se traga (una vez). Un
     * clic en cualquier otro sitio — la hoja, por ejemplo — pasa
     * siempre y limpia la marca. */
    if (LP_SUPPRESS) {
      var swallow = LP_SUPPRESS === true ||
        (e.target && e.target.closest && LP_SUPPRESS.contains && LP_SUPPRESS.contains(e.target));
      LP_SUPPRESS = false;
      if (swallow) return;
    }
    var el = e.target.closest("[data-action]");
    if (!el) return;
    var action = el.getAttribute("data-action");

    if (action === "lang-set") {
      I18N.setLang(el.getAttribute("data-lang"));
      applyStatic();
      if (ME) { buildTabbar(); rerenderCurrent(); }
      return;
    }
    if (action === "identity") {
      Drive.signInDemo(el.getAttribute("data-email")).then(function (m) { ME = m; enterApp(); });
      return;
    }
    if (action === "register-open") {
      /* Solo existe en el selector de identidades del DEMO. En la app
       * real el registro se abre solo tras el primer «Entrar con
       * Google» de un correo sin registro (openRegistration). */
      if (!window.JS_IS_DEMO) return;
      registerDraft = { photo: null };
      renderRegister();
      return;
    }
    if (action === "register-cancel") { $("#register-box").style.display = "none"; return; }
    if (action === "register-photo") {
      snapshotRegister();
      pickPhoto(function (dataUrl) { registerDraft.photo = dataUrl; renderRegister(); });
      return;
    }
    if (action === "register-submit") { submitRegister(); return; }
    /* v0.7: las acciones de la pantalla de ACCESO (entrada por
     * contraseña, desbloqueo, rescate y la oferta de migración) se
     * atienden ANTES de la puerta «if (!ME) return»: ocurren sin
     * sesión iniciada o justo al entrar. */
    if (action === "login-submit") { submitPasswordLogin(); return; }
    if (action === "login-remembered") { loginWithRemembered(); return; }
    if (action === "recover-open") {
      LOCK = null;
      var lbx = $("#lock-box"); if (lbx) { lbx.style.display = "none"; lbx.innerHTML = ""; }
      var sbt = $("#btn-signin"); if (sbt) sbt.style.display = "";
      RECOVER = { email: null, step: 1 };
      renderRecover();
      return;
    }
    if (action === "recover-cancel") { RECOVER = { email: null, step: 1 }; renderLoginBox(); return; }
    if (action === "recover-google") { recoverGoogle(); return; }
    if (action === "recover-send") { recoverSendDemo(); return; }
    if (action === "recover-reset") { recoverReset(); return; }
    if (action === "access-setup-submit") { submitAccessSetup(); return; }
    if (action === "access-setup-skip") { closeAccessSetup(); return; }
    if (action === "unlock-faceid") { tryUnlockFaceId(false); return; }
    if (action === "unlock-mode-pin") { if (LOCK) { LOCK.mode = "pin"; LOCK.pin = ""; paintLock(""); } return; }
    if (action === "unlock-mode-password") { if (LOCK) { LOCK.mode = "password"; paintLock(""); } return; }
    if (action === "unlock-password") { unlockWithPassword(); return; }
    if (action === "pin-digit") { pinDigit(el.getAttribute("data-d")); return; }
    if (action === "pin-del") { if (LOCK && !LOCK.verifying) { LOCK.pin = LOCK.pin.slice(0, -1); paintLock(""); } return; }
    if (action === "tab") { showTab(el.getAttribute("data-tab")); return; }
    if (action === "back") { goBack(); return; }

    if (!ME) return;

    switch (action) {
      case "refresh": renderFeed(); break;
      case "theme-set": applyTheme(el.getAttribute("data-value")); rerenderCurrent(); break;
      case "story-add":
        /* Build 19 (A2): el eco del adaptador pinta la historia al
         * instante (el evento de feed la trae); si la subida FALLA,
         * el fallo se VE (aviso humano + distintivo en mi círculo
         * con reintento) — fuera el éxito fingido en silencio. */
        pickPhoto(function (dataUrl) {
          Drive.addStory(ME.email, dataUrl).then(function () { renderFeed(); })
            .catch(function (err) { toast(t("storyFailed") + " — " + humanError(err)); renderFeed(); });
        });
        break;
      case "story-retry": {
        var stId = el.getAttribute("data-story-id");
        if (Drive.retryStory) {
          Drive.retryStory(ME.email, stId).then(function () { renderFeed(); })
            .catch(function (err) { toast(t("storyFailed") + " — " + humanError(err)); renderFeed(); });
        }
        break;
      }
      case "story-open": openStoryViewer(el.getAttribute("data-email"), lastStoryGroups); break;
      case "story-close": $("#story-viewer").classList.remove("show"); break;
      case "story-reply-send": {
        var sInp = $("[data-testid='story-reply-input']");
        var sTxt = (sInp.value || "").trim();
        if (!sTxt) break;
        Drive.sendMessage(ME.email, el.getAttribute("data-email"), sTxt).then(function () {
          toast(t("messageSent"));
          $("#story-viewer").classList.remove("show");
        });
        break;
      }
      case "like": {
        /* v0.9.2 (precisión del dueño): respuesta INMEDIATA y LOCAL
         * — el chip tocado se voltea en este mismo tick y NADA
         * reconstruye la vista por un like: ni el eco, ni el
         * listener, ni esta promesa. La confirmación solo parchea
         * el chip si el estado confirmado difiere del local. */
        var pid = currentPostId(el);
        flipPostChipLocal(pid, null);
        chipPop(el, "❤️");
        haptic("light");
        Drive.toggleLike(ME.email, pid).then(function (post) {
          if (post) { POST_CACHE[pid] = post; syncPostChips(post); }
        }, function () {
          var fp = freshPost(pid);
          if (fp) { POST_CACHE[pid] = fp; syncPostChips(fp); }
        });
        break;
      }
      case "react": {
        var pid2 = currentPostId(el);
        var emoji2 = el.getAttribute("data-emoji");
        flipPostChipLocal(pid2, emoji2);
        chipPop(el, emoji2);
        haptic("light");
        Drive.toggleReaction(ME.email, pid2, emoji2).then(function (post) {
          if (post) { POST_CACHE[pid2] = post; syncPostChips(post); }
        }, function () {
          var fp2 = freshPost(pid2);
          if (fp2) { POST_CACHE[pid2] = fp2; syncPostChips(fp2); }
        });
        break;
      }
      case "comments-toggle": {
        var id = currentPostId(el);
        OPEN_COMMENTS[id] = !OPEN_COMMENTS[id];
        if (!OPEN_COMMENTS[id] && commentDraft.postId === id) commentDraft = { postId: null, parentId: null, replyName: "", photo: null };
        rerenderCurrent();
        break;
      }
      case "comment-reply": {
        var pidR = currentPostId(el);
        commentDraft.postId = pidR;
        commentDraft.parentId = el.getAttribute("data-comment-id");
        commentDraft.replyName = el.getAttribute("data-name") || "";
        /* Build 18: solo cambian los bits del borrador de ESA
         * tarjeta; si no está en pantalla, como antes. */
        if (!patchCommentDraft(pidR)) rerenderCurrent();
        break;
      }
      case "comment-reply-cancel": {
        var pidX = currentPostId(el);
        commentDraft.parentId = null; commentDraft.replyName = "";
        if (!patchCommentDraft(pidX)) rerenderCurrent();
        break;
      }
      case "comment-photo": {
        var pidP = currentPostId(el);
        pickPhoto(function (dataUrl) {
          commentDraft.postId = pidP;
          commentDraft.photo = dataUrl;
          if (!patchCommentDraft(pidP)) rerenderCurrent();
        });
        break;
      }
      case "comment-photo-remove": {
        var pidQ = currentPostId(el);
        commentDraft.photo = null;
        if (!patchCommentDraft(pidQ)) rerenderCurrent();
        break;
      }
      case "comment-send": {
        var card = el.closest("[data-post-id]");
        var pidC = card.getAttribute("data-post-id");
        var input = $("input[data-testid='comment-input']", card);
        var text = (input.value || "").trim();
        var opts = {};
        if (commentDraft.postId === pidC) {
          if (commentDraft.parentId) opts.parentId = commentDraft.parentId;
          if (commentDraft.photo) opts.photo = commentDraft.photo;
        }
        if (!text && !opts.photo) break;
        /* v0.9.4: enviado → el borrador persistido de este post se
         * borra y la háptica marca el envío. */
        draftSet("comment", pidC, "");
        haptic("light");
        commentDraft = { postId: null, parentId: null, replyName: "", photo: null };
        /* Build 18 (parcheo por tarjeta): la caja NO se destruye —
         * su texto se vacía en el mismo nodo y el foco se queda
         * donde estaba; los bits del borrador se parchean y el eco
         * entra SOLO en la lista de esta tarjeta. La confirmación
         * (o el fallo) vuelve a parchear la misma lista: el
         * rótulo «Enviando» cae en ese momento. */
        if (input) input.value = "";
        patchCommentDraft(pidC);
        Drive.addComment(ME.email, pidC, text, opts).then(function () {
          patchPostComments(pidC);
        }).catch(function (err) {
          if (String(err.message).indexOf("COMMENT_NOT_ALLOWED") >= 0) toast(t("onlyFriendsComment"));
          patchPostComments(pidC);
        });
        patchPostComments(pidC);
        break;
      }
      case "comment-retry": {
        var pidT = currentPostId(el);
        Drive.retryComment(ME.email, pidT, el.getAttribute("data-comment-id"))
          .then(function () { patchPostComments(pidT); },
                function () { patchPostComments(pidT); });
        patchPostComments(pidT);
        break;
      }
      case "delete-post": {
        var pid2 = currentPostId(el);
        confirmModal(t("confirmDeletePost")).then(function (ok) {
          if (ok) Drive.deletePost(ME.email, pid2).then(function () { toast(t("deletedOk")); rerenderCurrent(); });
        });
        break;
      }
      case "post-edit": EDIT_POST_ID = currentPostId(el); rerenderCurrent(); break;
      case "post-edit-cancel": EDIT_POST_ID = null; rerenderCurrent(); break;
      case "post-edit-save": {
        var cardE = el.closest("[data-post-id]");
        var taE = $("textarea[data-testid='edit-text']", cardE);
        Drive.editPost(ME.email, cardE.getAttribute("data-post-id"), { text: taE.value }).then(function () {
          EDIT_POST_ID = null;
          toast(t("changesSaved"));
          rerenderCurrent();
        }).catch(function () { toast(t("charCount", { n: MAX_TEXT })); });
        break;
      }
      case "photo-new":
        savePublishText();
        if (publishDraft.photos.length >= MAX_PHOTOS) { toast(t("photosMax")); break; }
        pickPhoto(function (dataUrl) { publishDraft.photos.push(dataUrl); renderPublish(); });
        break;
      case "photo-video":
        savePublishText();
        pickVideo(VIDEO_CAPS.post, function (v) { publishDraft.video = v; renderPublish(); });
        break;
      case "video-remove":
        publishDraft.video = null;
        renderPublish();
        break;
      case "photo-remove":
        savePublishText();
        publishDraft.photos.splice(parseInt(el.getAttribute("data-idx"), 10), 1);
        renderPublish();
        break;
      case "publish-album": savePublishText(); publishDraft.albumId = el.getAttribute("data-album-id"); renderPublish(); break;
      case "publish-album-photo": {
        savePublishText();
        var src = decodeURIComponent(el.getAttribute("data-photo"));
        var ix = publishDraft.photos.indexOf(src);
        if (ix >= 0) publishDraft.photos.splice(ix, 1);
        else if (publishDraft.photos.length < MAX_PHOTOS) publishDraft.photos.push(src);
        else { toast(t("photosMax")); break; }
        renderPublish();
        break;
      }
      case "publish-submit": {
        var ta = $("[data-testid='post-text']");
        var textP = (ta.value || "").trim();
        var locEl = $("[data-testid='post-location']");
        var loc = locEl ? (locEl.value || "").trim() : "";
        /* v0.9.4: encuesta — 2–4 opciones con texto y la pregunta
         * (el texto del post) obligatoria. */
        var pollData = null;
        if (publishDraft.pollOn) {
          var popts = (publishDraft.pollOptions || []).map(function (o) { return (o || "").trim(); }).filter(Boolean);
          if (popts.length < 2) { toast(t("pollNeedsTwo")); break; }
          if (!textP) { toast(t("pollNeedsQuestion")); break; }
          pollData = { options: popts };
        }
        if (!textP && !publishDraft.photos.length && !publishDraft.video) break;
        var draftData = { text: textP, photos: publishDraft.photos.slice(), location: loc,
                          video: publishDraft.video || null, poll: pollData };
        publishDraft = { photos: [], albumId: null, text: "", location: "", pollOn: false, pollOptions: ["", ""] };
        /* v0.6: el post se pinta AL INSTANTE en el feed como
         * pendiente (PENDING_POSTS); la confirmación llega por el
         * evento postEcho y, si falla, queda marcado con reintento. */
        Drive.createPost(ME.email, draftData).then(function (post) {
          post._data = draftData;
          PENDING_POSTS.unshift(post);
          toast(t("postPublished"));
          /* v0.9.2 (Frente 6, puerta de diagnóstico): la
           * confirmación NO navega: el showTab síncrono de abajo
           * ya llevó al feed, y si el usuario se movió a otra
           * vista mientras la promesa volvía (con red lenta puede
           * tardar segundos), sacarlo de allí era un tirón de
           * vista prohibido. Solo se repinta el feed si sigue
           * abierto, como hace onPostEcho. */
          if (TAB === "feed" && !NAV.length) paintFeed();
        }).catch(function (err) { toast(humanError(err)); });
        showTab("feed");
        break;
      }
      case "post-retry": {
        var failedPost = PENDING_POSTS.filter(function (p) { return p.id === el.getAttribute("data-post-id"); })[0];
        if (!failedPost || !failedPost._data) break;
        var oldId = failedPost.id;
        PENDING_POSTS = PENDING_POSTS.filter(function (p) { return p.id !== oldId; });
        Drive.createPost(ME.email, failedPost._data).then(function (post) {
          post._data = failedPost._data;
          PENDING_POSTS.unshift(post);
          if (TAB === "feed" && !NAV.length) paintFeed();
        });
        paintFeed();
        break;
      }
      case "friend-add": {
        var to = el.getAttribute("data-email");
        Drive.sendRequest(ME.email, to).then(function () {
          toast(t("requestSent"));
          refreshDirectory().then(rerenderCurrent);
        }).catch(function (err) {
          if (String(err.message).indexOf("REQUESTS_PAUSED") >= 0) toast(t("requestsPaused"));
        });
        break;
      }
      case "req-accept":
        Drive.respondRequest(ME.email, el.getAttribute("data-request-id"), true).then(function () {
          toast(t("requestAccepted"));
          refreshDirectory().then(rerenderCurrent);
        });
        break;
      case "req-reject":
        Drive.respondRequest(ME.email, el.getAttribute("data-request-id"), false).then(rerenderCurrent);
        break;
      case "open-profile": {
        var em = el.getAttribute("data-email") || el.getAttribute("data-email-link");
        if (em) renderProfile(em);
        break;
      }
      case "open-chat": renderChat(el.getAttribute("data-email")); break;
      case "chat-photo": {
        var otherPh = el.getAttribute("data-email");
        pickPhoto(function (dataUrl) {
          /* v0.6: la foto se pinta al instante como enviando. */
          Drive.sendMessage(ME.email, otherPh, "", { photo: dataUrl }).then(function () {
            paintChatMessages(otherPh);
          }).catch(function () { toast(t("genericError")); });
          paintChatMessages(otherPh);
        });
        break;
      }
      case "chat-video": {
        var otherVd = el.getAttribute("data-email");
        pickVideo(VIDEO_CAPS.msg, function (v) {
          Drive.sendMessage(ME.email, otherVd, "", { video: v }).then(function () {
            paintChatMessages(otherVd);
          }).catch(function () { toast(t("genericError")); });
        });
        break;
      }
      case "msg-video-open": {
        var mediaM = MSG_MEDIA[el.getAttribute("data-msg-id")];
        if (!mediaM) break;
        Drive.resolveMediaSrc(mediaM.owner, mediaM).then(function (src) {
          if (!src) { toast(t("videoUnavailable")); return; }
          swapForVideo(el, { className: "msg-video-el", testId: "msg-video-el", src: src,
                             owner: mediaM.owner, fileId: mediaM.fileId });
        }).catch(function () { toast(t("videoUnavailable")); });
        break;
      }
      case "chat-voice": {
        /* v0.5: grabar dentro de la app (carcasa); si no se puede,
         * startVoiceRecording cae al selector de archivos. */
        startVoiceRecording(el.getAttribute("data-email"));
        break;
      }
      case "voice-cancel": stopVoiceRecording(false); break;
      case "voice-send": stopVoiceRecording(true); break;
      case "photo-open": {
        var cardP = el.closest("[data-post-id]");
        var postP = cardP ? POST_CACHE[cardP.getAttribute("data-post-id")] : null;
        if (postP) {
          Drive.getOriginalPhoto(postP, parseInt(el.getAttribute("data-idx"), 10) || 0)
            .then(function (src) { openPhotoViewer(src); });
        }
        break;
      }
      case "album-photo-open": {
        if (!ALBUM_VIEW) break;
        var aph = (ALBUM_VIEW.album.photos || []).filter(function (x) {
          return x.idx === parseInt(el.getAttribute("data-idx"), 10);
        })[0];
        if (!aph) break;
        if (aph.fileId && Drive.fetchDriveFile) {
          Drive.fetchDriveFile(ALBUM_VIEW.owner, aph.fileId).then(function (src) {
            openPhotoViewer(src || aph.src);
          }).catch(function () { openPhotoViewer(aph.src); });
        } else openPhotoViewer(aph.src);
        break;
      }
      case "space-sync":
        if (Drive.syncPublishedAcl) {
          Drive.syncPublishedAcl(true).then(function () { toast(t("spaceSynced")); })
            .catch(function () { toast(t("genericError")); });
        }
        break;
      case "reel-new":
        REEL_DRAFT = { video: null, caption: "", sound: null, soundPath: null, soundTitle: null, templateId: null };
        NAV.push(renderReels);
        renderReelUpload();
        break;
      case "reel-open": {
        var reelO = REEL_CACHE[el.getAttribute("data-reel-id")];
        if (!reelO || !reelO.fileId) break;
        Drive.resolveMediaSrc(reelO.author, { kind: "video", fileId: reelO.fileId, owner: reelO.author }).then(function (src) {
          if (!src) { toast(t("videoUnavailable")); return; }
          swapForReelVideo(el, reelO, src);
        }).catch(function () { toast(t("videoUnavailable")); });
        break;
      }
      case "reel-like": {
        /* v0.9.2: parcheo local inmediato del chip; la confirmación
         * solo repinta si difiere (nada de reconstruir los reels:
         * eso mataba el video que sonaba). */
        var rlId = el.getAttribute("data-reel-id");
        flipReelChipLocal(rlId, null);
        chipPop(el, "❤️");
        Drive.toggleLikeReel(ME.email, rlId).then(function () {
          var f = freshReel(rlId); if (f) syncReelChips(f);
        }, function () {
          var f2 = freshReel(rlId); if (f2) syncReelChips(f2);
        });
        break;
      }
      case "reel-react": {
        var rrId = el.getAttribute("data-reel-id");
        var rrEmoji = el.getAttribute("data-emoji");
        flipReelChipLocal(rrId, rrEmoji);
        chipPop(el, rrEmoji);
        Drive.toggleReactionReel(ME.email, rrId, rrEmoji).then(function () {
          var f3 = freshReel(rrId); if (f3) syncReelChips(f3);
        }, function () {
          var f4 = freshReel(rrId); if (f4) syncReelChips(f4);
        });
        break;
      }
      case "reel-mute":
        setReelsMuted(!reelsMuted());
        break;
      case "reel-comments-toggle": {
        var rcId = el.getAttribute("data-reel-id");
        OPEN_REEL_COMMENTS[rcId] = !OPEN_REEL_COMMENTS[rcId];
        /* Build 19 (A5): al abrir, la subcolección de comentarios
         * de este reel se escucha (los de otros ya llegan solos). */
        if (OPEN_REEL_COMMENTS[rcId] && Drive.ensureReelComments) Drive.ensureReelComments(rcId);
        paintReels(Drive.getReelsCached());
        break;
      }
      case "reel-comment-send": {
        /* Build 19 (A1 de la auditoría): el botón MISMO lleva
         * data-reel-id — el closest('[data-reel-id]') viejo se
         * encontraba a sí mismo, el input quedaba fuera y comentar
         * un reel no hacía NADA (medido: el adaptador jamás era
         * llamado). La tarjeta es el <article data-testid="reel">.
         * Y el envío ya no repinta los reels: el eco del adaptador
         * entra por syncReelComments parcheando SOLO la lista de
         * esta tarjeta; la caja se limpia en el sitio y conserva
         * el foco, como en los posts del build 18. */
        var rsId = el.getAttribute("data-reel-id");
        var card = el.closest('[data-testid="reel"]');
        var inp = card ? card.querySelector("[data-testid='reel-comment-input']") : null;
        var txt = inp ? (inp.value || "").trim() : "";
        if (!txt) break;
        if (inp) inp.value = "";
        Drive.addReelComment(ME.email, rsId, txt).then(function () { syncReelComments(rsId); })
          .catch(function (err) { toast(humanError(err)); syncReelComments(rsId); });
        break;
      }
      case "reel-delete": {
        var rdId = el.getAttribute("data-reel-id");
        confirmModal(t("confirmDeleteReel")).then(function (ok) {
          if (!ok) return;
          Drive.deleteReel(ME.email, rdId).then(function () { paintReels(Drive.getReelsCached()); })
            .catch(function (err) { toast(humanError(err)); });
        });
        break;
      }
      case "reel-use-template": {
        var rt = REEL_CACHE[el.getAttribute("data-reel-id")];
        REEL_DRAFT = { video: null, caption: "", sound: null, soundPath: null, soundTitle: null, templateId: rt ? rt.templateId : null };
        NAV.push(renderReels);
        renderReelUpload();
        break;
      }
      case "reel-use-sound": {
        var ru = REEL_CACHE[el.getAttribute("data-reel-id")];
        if (!ru) break;
        var soundRef = { kind: "reel", title: (ru.sound && ru.sound.title) || (ru.caption ? ru.caption.slice(0, 40) : t("originalSound")), sourceReelId: ru.id };
        REEL_DRAFT = { video: null, caption: "", sound: soundRef, soundPath: null, soundTitle: soundRef.title, templateId: null };
        if (window.__NativeBridge && window.__NativeBridge.available() && !window.JS_IS_DEMO) {
          /* El editor nativo necesita el audio como archivo local:
           * se baja el reel origen y se guarda temporal vía puente. */
          toast(t("preparingSound"));
          Drive.resolveMediaSrc(ru.author, { kind: "video", fileId: ru.fileId, owner: ru.author }).then(function (src) {
            /* v0.9: una URL jsstream:// no se puede fetch() desde JS
             * (solo la sirve el nativo a los <video>); los bytes del
             * sonido se piden por el camino Blob de siempre. */
            if (src && src.indexOf("jsstream://") === 0) {
              return Drive.fetchDriveFile(ru.author, ru.fileId);
            }
            return src;
          }).then(function (src) {
            return fetch(src).then(function (r) { return r.blob(); });
          }).then(function (blob) {
            return new Promise(function (resolve) {
              var rd = new FileReader();
              rd.onload = function () { resolve(String(rd.result).split(",")[1] || ""); };
              rd.readAsDataURL(blob);
            });
          }).then(function (b64) {
            return bridgeCall("stashFile", { name: "sound-" + ru.id + ".mp4", base64: b64 });
          }).then(function (res) {
            if (res && res.ok && res.path) REEL_DRAFT.soundPath = res.path;
            else REEL_DRAFT.sound = null; /* sin archivo no se promete el sonido */
            NAV.push(renderReels);
            renderReelUpload();
          }).catch(function () {
            REEL_DRAFT.sound = null;
            toast(t("soundUnavailable"));
            NAV.push(renderReels);
            renderReelUpload();
          });
        } else {
          NAV.push(renderReels);
          renderReelUpload();
        }
        break;
      }
      case "reel-pick":
        pickVideo(VIDEO_CAPS.reel, function (v) { REEL_DRAFT.video = v; renderReelUpload(); });
        break;
      case "reel-publish":
        publishReelFromDraft();
        break;
      case "reel-editor-open": {
        var payload = { mode: "create", locale: window.I18N.lang === "en" ? "en-US" : "es-ES" };
        if (REEL_DRAFT.templateId) payload.templateId = REEL_DRAFT.templateId;
        if (REEL_DRAFT.soundPath) { payload.soundFilePath = REEL_DRAFT.soundPath; payload.soundTitle = REEL_DRAFT.soundTitle || ""; }
        if (REEL_DRAFT.sound && REEL_DRAFT.sound.sourceReelId) payload.soundReelId = REEL_DRAFT.sound.sourceReelId;
        bridgeCall("openReelEditor", payload).then(function (res) {
          if (!res || !res.ok) {
            if (res && res.error === "REEL_TOO_LONG") toast(t("videoTooLong"));
            else if (res && res.error === "REEL_TOO_BIG") toast(t("videoTooBig"));
            else if (res && res.error !== "CANCELLED") toast(t("editorUnavailable"));
            return;
          }
          var jobs = [bridgeCall("readEditedReel", { path: res.videoPath })];
          if (res.coverPath) jobs.push(bridgeCall("readEditedReel", { path: res.coverPath }));
          Promise.all(jobs).then(function (reads) {
            var vRead = reads[0];
            if (!vRead || !vRead.ok || !vRead.base64) { toast(t("editorUnavailable")); return; }
            var coverUri = reads[1] && reads[1].ok && reads[1].base64 ? "data:image/jpeg;base64," + reads[1].base64 : null;
            var data = { videoDataUri: "data:video/mp4;base64," + vRead.base64,
                         duration: res.durationSec || 0, coverDataUri: coverUri,
                         caption: (REEL_DRAFT.caption || "").trim(),
                         sound: res.sound || REEL_DRAFT.sound || null,
                         templateId: res.templateId || REEL_DRAFT.templateId || null,
                         subtitles: res.subtitles || [],
                         onProgress: function (frac) { setReelUploadProgress(frac); } };
            REEL_DRAFT = { video: null, caption: "", sound: null, soundPath: null, soundTitle: null, templateId: null };
            REEL_UPLOADING = true;
            renderReelUpload();
            setReelUploadProgress(0);
            Drive.createReel(ME.email, data).then(function () {
              REEL_UPLOADING = false;
              toast(t("reelPublished"));
              NAV = [];
              showTab("reels");
            }).catch(function (err) {
              REEL_UPLOADING = false;
              var box = $("[data-testid='reel-upload-progress']");
              if (box) box.style.display = "none";
              toast(humanError(err));
            });
          });
        });
        break;
      }
      case "post-video-open": {
        var postV = POST_CACHE[el.getAttribute("data-post-id")];
        if (!postV) break;
        var mediaV = (postV.media || []).filter(function (m) { return m.kind === "video"; })[0];
        var srcJob = mediaV
          ? Drive.resolveMediaSrc(postV.author, mediaV)
          : Promise.resolve(postV.video && postV.video.dataUri || null);
        srcJob.then(function (src) {
          if (!src) { toast(t("videoUnavailable")); return; }
          swapForVideo(el, { className: "post-video-el", testId: "post-video-el", src: src,
                             owner: postV.author, fileId: mediaV ? mediaV.fileId : null });
        }).catch(function () { toast(t("videoUnavailable")); });
        break;
      }
      case "notif-open": {
        var nFrom = el.getAttribute("data-from");
        var nType = el.getAttribute("data-ntype");
        if (nType === "message") renderChat(nFrom);
        else if (nType === "request" || nType === "request_accepted") showTab("friends");
        else renderProfile(nFrom);
        break;
      }
      case "chat-send": {
        var other = el.getAttribute("data-email");
        var inp = $("[data-testid='chat-input']");
        var txt = (inp.value || "").trim();
        if (!txt) break;
        inp.value = "";
        /* v0.9.4: la cita en curso viaja dentro del mensaje; el
         * borrador persistido se borra; háptica de envío. */
        var sendOpts = {};
        if (CHAT_QUOTE) { sendOpts.quote = CHAT_QUOTE; CHAT_QUOTE = null; paintQuoteBar(); }
        draftSet("chat", other, "");
        haptic("light");
        /* v0.6: la burbuja se pinta AL INSTANTE como «enviando»
         * (eco optimista) y se confirma en segundo plano; la vista
         * ya no se reconstruye esperando a la red. */
        Drive.sendMessage(ME.email, other, txt, sendOpts).then(function () {
          paintChatMessages(other);
        });
        paintChatMessages(other);
        break;
      }
      /* ================= v0.9.4: acciones nuevas ================= */
      case "sheet-close": closeSheet(); break;
      /* build 15: reaccionar a un mensaje — volteo local y
       * parcheo de la burbuja en el mismo tick; la confirmación
       * del adaptador solo parchea si difiere, y un fallo revierte
       * el volteo (mismo patrón que like/reacción de posts). */
      case "msg-react": {
        var mrId = el.getAttribute("data-msg-id");
        var mrEmoji = el.getAttribute("data-emoji");
        closeSheet();
        if (!mrId || !mrEmoji || !CHAT_OPEN) break;
        haptic("light");
        flipMsgReactionLocal(mrId, mrEmoji);
        patchMsgReactions(mrId);
        Drive.toggleMessageReaction(ME.email, CHAT_OPEN, mrId, mrEmoji).then(function (res) {
          if (res && CHAT_OPEN) {
            var cm = (CHAT_MSGS[CHAT_OPEN] || []).filter(function (x) { return x.id === mrId; })[0];
            if (cm) { cm.reactions = res.reactions || {}; patchMsgReactions(mrId); }
          }
        }).catch(function () {
          flipMsgReactionLocal(mrId, mrEmoji);
          patchMsgReactions(mrId);
        });
        break;
      }
      /* build 15: publicar historia con la audiencia elegida en
       * la hoja (el toque corto de «Tu historia» sigue siendo
       * para amigos, sin hoja, como siempre). */
      case "story-aud-friends": case "story-aud-close": {
        var aud = action === "story-aud-close" ? "close" : "friends";
        closeSheet();
        pickPhoto(function (dataUrl) {
          Drive.addStory(ME.email, dataUrl, { audience: aud }).then(function () { renderFeed(); })
            .catch(function (err) { toast(t("storyFailed") + " — " + humanError(err)); renderFeed(); });
        });
        break;
      }
      case "close-friends-open": {
        var veil = $("#sheet-veil");
        var fromSheet = !!(veil && veil.classList.contains("show"));
        closeSheet();
        renderCloseFriends(true, fromSheet ? function () { renderFeed(); } : null);
        break;
      }
      case "close-friend-toggle": {
        var cfEmail = el.getAttribute("data-email");
        if (!cfEmail || !MY_EXTRAS) break;
        var cfList = (MY_EXTRAS.closeFriends || []).slice();
        var cfOn = cfList.indexOf(cfEmail) >= 0;
        cfList = cfOn ? cfList.filter(function (e) { return e !== cfEmail; })
                      : cfList.concat([cfEmail]);
        haptic("light");
        Drive.setCloseFriends(ME.email, cfList).then(function (list) {
          MY_EXTRAS.closeFriends = list;
          /* Parcheo en sitio: solo el chip tocado y el contador. */
          el.classList.toggle("on", !cfOn);
          el.textContent = t(cfOn ? "cfAddList" : "cfInList");
          var cnt = $("#cf-count");
          if (cnt) cnt.textContent = "(" + list.length + ")";
        }).catch(function () { toast(t("genericError")); });
        break;
      }
      case "msg-reply": {
        var mid = el.getAttribute("data-msg-id");
        var qmsg = (CHAT_MSGS[CHAT_OPEN] || []).filter(function (x) { return x.id === mid; })[0];
        closeSheet();
        if (qmsg) {
          CHAT_QUOTE = { id: qmsg.id, from: qmsg.from,
                         text: (qmsg.text || "").slice(0, 140),
                         photo: qmsg.photo ? 1 : 0 };
          paintQuoteBar();
          var ci = $("[data-testid='chat-input']");
          if (ci) ci.focus();
        }
        break;
      }
      case "quote-cancel": CHAT_QUOTE = null; paintQuoteBar(); break;
      case "quote-jump": jumpToMessage(el.getAttribute("data-msg-id")); break;
      case "chat-earlier": {
        if (CHAT_OPEN) {
          CHAT_SHOWN[CHAT_OPEN] = (CHAT_SHOWN[CHAT_OPEN] || 60) + 60;
          paintChatMessages(CHAT_OPEN);
        }
        break;
      }
      case "feed-more": appendFeedChunk(); break;
      case "msgs-more": appendMsgsChunk(); break;
      case "conv-pin": case "conv-unpin": case "conv-archive": case "conv-unarchive": {
        var cEmail = el.getAttribute("data-email");
        closeSheet();
        if (!cEmail || !MY_EXTRAS) break;
        var cl = MY_EXTRAS.chatLists || { pinned: [], archived: [] };
        var pin = cl.pinned.slice(), arc = cl.archived.slice();
        if (action === "conv-pin") { if (pin.indexOf(cEmail) < 0) pin.push(cEmail); }
        if (action === "conv-unpin") pin = pin.filter(function (e) { return e !== cEmail; });
        if (action === "conv-archive") { if (arc.indexOf(cEmail) < 0) arc.push(cEmail); }
        if (action === "conv-unarchive") arc = arc.filter(function (e) { return e !== cEmail; });
        Drive.updateMyExtras(ME.email, { chatLists: { pinned: pin, archived: arc } })
          .then(function (ex) {
            MY_EXTRAS = ex;
            if (TAB === "messages" && !CHAT_OPEN) paintMessages();
          }).catch(function () { toast(t("genericError")); });
        break;
      }
      case "archived-toggle": ARCHIVED_OPEN = !ARCHIVED_OPEN; paintMessages(); break;
      case "post-save": {
        var pidS = currentPostId(el);
        if (!pidS || !MY_EXTRAS) break;
        var saved = MY_EXTRAS.savedPosts.slice();
        var wasSaved = saved.indexOf(pidS) >= 0;
        saved = wasSaved ? saved.filter(function (x) { return x !== pidS; }) : saved.concat([pidS]);
        haptic("light");
        Drive.updateMyExtras(ME.email, { savedPosts: saved }).then(function (ex) {
          MY_EXTRAS = ex;
          /* Parcheo en sitio: solo la clase del chip tocado. */
          var cardS = el.closest("[data-post-id]");
          var chipS = cardS && cardS.querySelector('[data-action="post-save"]');
          if (chipS) chipS.classList.toggle("on", !wasSaved);
          if (SAVED_OPEN) renderSaved(false);
          toast(t(wasSaved ? "saveRemoved" : "savedOk"));
        }).catch(function () { toast(t("genericError")); });
        break;
      }
      case "poll-vote": {
        var cardV = el.closest("[data-post-id]");
        if (!cardV) break;
        var pidV = cardV.getAttribute("data-post-id");
        var idxV = parseInt(el.getAttribute("data-idx"), 10);
        haptic("light");
        /* Build 19 (A11): el adaptador aplica el voto y los
         * conteos EN LOCAL en este mismo tick (optimista): el
         * bloque se parchea ya, y la confirmación/reversión
         * vuelven a parchearlo cuando el transporte contesta. */
        Drive.votePoll(ME.email, pidV, idxV).then(function () {
          patchPollBlock(pidV);
        }).catch(function (err) { patchPollBlock(pidV); toast(humanError(err)); });
        patchPollBlock(pidV);
        break;
      }
      case "saved-open": renderSaved(true); break;
      case "poll-toggle":
        publishDraft.pollOn = !publishDraft.pollOn;
        if (!publishDraft.pollOptions) publishDraft.pollOptions = ["", ""];
        renderPublish();
        break;
      case "poll-opt-add":
        publishDraft.pollOptions = publishDraft.pollOptions || ["", ""];
        if (publishDraft.pollOptions.length < 4) { publishDraft.pollOptions.push(""); renderPublish(); }
        break;
      case "poll-opt-del": {
        var di = parseInt(el.getAttribute("data-idx"), 10);
        if (publishDraft.pollOptions && publishDraft.pollOptions.length > 2) {
          publishDraft.pollOptions.splice(di, 1);
          renderPublish();
        }
        break;
      }
      case "birthdate-save": {
        var bInp = $("[data-testid='set-birthdate']");
        var bVal = bInp ? (bInp.value || "") : "";
        Drive.updateMyExtras(ME.email, { birthdate: bVal || null }).then(function (ex) {
          MY_EXTRAS = ex;
          toast(t("savedOk"));
        }).catch(function () { toast(t("genericError")); });
        break;
      }
      case "msg-retry": {
        Drive.retryMessage(ME.email, el.getAttribute("data-email"), el.getAttribute("data-msg-id"))
          .then(function () { paintChatMessages(CHAT_OPEN); });
        break;
      }
      case "profile-edit": renderEditProfile(); break;
      case "admin-open":
        /* v0.9.3: el panel se abre desde la entrada de MI perfil;
         * renderAdmin ya expulsa a cualquier no-admin al feed. La
         * vuelta es «Atrás» a mi perfil (la pestaña Perfil sigue
         * activa en la barra: el panel es una subvista suya). */
        if (ME.email !== ADMIN) { showTab("feed"); break; }
        NAV.push(function () { renderMyProfile(true); });
        renderAdmin();
        break;
      case "profile-cancel": renderMyProfile(); break;
      case "avatar-change":
        pickPhoto(function (dataUrl) {
          Drive.updateProfile(ME.email, { photo: dataUrl }).then(function (m) { if (m) { ME = m; DIR[ME.email] = m; } rerenderCurrent(); })
            .catch(function (err) { toast(humanError(err)); });
        });
        break;
      case "cover-change":
        /* v0.9.4 b17 (decisión del dueño): la portada se elige y se
         * ENCUADRA en el editor — la foto no se estira ni se
         * encoge; lo que se guarda es exactamente el encuadre que
         * el usuario dejó en el editor. */
        pickPhoto(function (dataUrl) { openCoverEditor(dataUrl); });
        break;
      case "cover-save": saveCoverEditor(); break;
      case "cover-cancel": closeCoverEditor(); break;
      case "profile-save": {
        var nm = $("[data-testid='edit-name']").value;
        var ph = $("[data-testid='edit-phrase']").value;
        /* Build 19 (A3/A12): guardar el perfil ya no espera al
         * portero (el adaptador guarda local primero) y un fallo
         * se AVISA con mensaje humano — antes la promesa sin
         * .catch dejaba el fallo en silencio absoluto. */
        Drive.updateProfile(ME.email, { name: nm, phrase: ph }).then(function (m) {
          if (m) { ME = m; DIR[ME.email] = m; }
          toast(t("profileSaved"));
          renderMyProfile();
        }).catch(function (err) { toast(humanError(err)); });
        break;
      }
      case "privacy-set": {
        var key = el.getAttribute("data-key");
        var val = el.getAttribute("data-value");
        var priv = JSON.parse(JSON.stringify(ME.privacy || {}));
        priv[key] = val;
        Drive.updatePrivacy(ME.email, priv).then(function (m) {
          if (m) { ME = m; DIR[ME.email] = m; }
          toast(t("privacySaved"));
          rerenderCurrent();
        }).catch(function (err) { toast(humanError(err)); });
        break;
      }
      case "album-create": {
        var nameInp = $("[data-testid='album-name']");
        var nm2 = (nameInp.value || "").trim();
        if (!nm2) break;
        Drive.createAlbum(ME.email, nm2).then(function () { renderMyProfile(); })
          .catch(function () { toast(t("albumLimit")); });
        break;
      }
      case "album-open":
        renderAlbum(el.getAttribute("data-owner"), el.getAttribute("data-album-link"));
        break;
      case "album-add-photo": {
        var albId = el.getAttribute("data-album-id");
        pickPhoto(function (dataUrl) {
          /* Build 19 (A9/A12): la foto entra como eco «subiendo»
           * en el álbum (el evento de álbumes la pinta); un fallo
           * se avisa y el eco queda marcado — nada en silencio. */
          Drive.addPhotoToAlbum(ME.email, albId, dataUrl).then(function () {
            NAV.pop();
            renderAlbum(ME.email, albId);
          }).catch(function (err) { toast(humanError(err)); });
        });
        break;
      }
      case "album-set-cover": {
        var albId2 = el.getAttribute("data-album-id");
        Drive.setAlbumCover(ME.email, albId2, parseInt(el.getAttribute("data-idx"), 10)).then(function () {
          NAV.pop();
          renderAlbum(ME.email, albId2);
        }).catch(function (err) { toast(humanError(err)); });
        break;
      }
      case "album-privacy-set": {
        var albId3 = el.getAttribute("data-album-id");
        var v = el.getAttribute("data-value");
        Drive.setAlbumPrivacy(ME.email, albId3, v === "inherit" ? null : v).then(function () {
          NAV.pop();
          renderAlbum(ME.email, albId3);
        }).catch(function (err) { toast(humanError(err)); });
        break;
      }
      case "photo-privacy": {
        var albId4 = el.getAttribute("data-album-id");
        var idx4 = parseInt(el.getAttribute("data-idx"), 10);
        var cur4 = el.getAttribute("data-priv");
        var next4 = cur4 === "inherit" ? "friends" : (cur4 === "friends" ? "network" : null);
        Drive.setPhotoPrivacy(ME.email, albId4, idx4, next4).then(function () {
          NAV.pop();
          renderAlbum(ME.email, albId4);
        }).catch(function (err) { toast(humanError(err)); });
        break;
      }
      case "admin-expel": {
        var target = el.getAttribute("data-email");
        confirmModal(t("confirmExpel")).then(function (ok) {
          if (ok) Drive.adminExpel(ME.email, target).then(function () { refreshDirectory().then(renderAdmin); });
        });
        break;
      }
      case "admin-delete-post": {
        var pid3 = el.getAttribute("data-post-id");
        confirmModal(t("confirmDeletePost")).then(function (ok) {
          if (ok) Drive.deletePost(ME.email, pid3).then(function () { toast(t("deletedOk")); renderAdmin(); });
        });
        break;
      }
      /* v0.9.4 b17: moderación del piso sin servidor — tras borrar
       * se PARCHEA la sección desde la caché, sin reconstruir el
       * panel (la caja del anuncio conserva su texto). */
      case "admin-delete-reel": {
        var rid3 = el.getAttribute("data-reel-id");
        confirmModal(t("confirmDeletePost")).then(function (ok) {
          if (ok) Drive.deleteReel(ME.email, rid3).then(function () { toast(t("deletedOk")); patchAdminSections(); });
        });
        break;
      }
      case "admin-delete-story": {
        var sid3 = el.getAttribute("data-story-id");
        confirmModal(t("confirmDeletePost")).then(function (ok) {
          if (ok) Drive.adminDeleteStory(ME.email, sid3).then(function () { toast(t("deletedOk")); patchAdminSections(); });
        });
        break;
      }
      case "admin-delete-album": {
        var aid3 = el.getAttribute("data-album-id");
        var aow3 = el.getAttribute("data-owner");
        confirmModal(t("confirmDeletePost")).then(function (ok) {
          if (ok) Drive.adminDeleteAlbum(ME.email, aow3, aid3).then(function () { toast(t("deletedOk")); patchAdminSections(); });
        });
        break;
      }
      case "admin-member-detail": {
        var em3 = el.getAttribute("data-email");
        var zone3 = $("#admin-member-detail");
        if (!zone3) break;
        var d3 = adminData();
        var m3 = d3.members.filter(function (x) { return x.email === em3; })[0] || memberOf(em3);
        var nPosts = d3.posts.filter(function (p) { return p.author === em3; }).length;
        var nReels = d3.reels.filter(function (r) { return r.author === em3; }).length;
        var nStories = d3.stories.reduce(function (n, g) {
          return n + (g.email === em3 ? (g.items || []).length : 0);
        }, 0);
        var nAlbums = d3.albums.filter(function (e) { return e.owner === em3; }).length;
        zone3.innerHTML = '<div class="card" data-testid="admin-member-detail" data-email="' + esc(em3) + '">' +
          '<h3 class="set-h">' + icon("user") + " " + esc(m3.name || em3) + "</h3>" +
          '<div class="ph">' + esc(em3) + (m3.username ? " · @" + esc(m3.username) : "") + "</div>" +
          '<div class="ph">' + esc(t("memberSince")) + ": " +
          (m3.since ? esc(new Date(m3.since).toLocaleDateString()) : "—") + "</div>" +
          '<div class="ph">' + esc(t("statPosts")) + ": " + nPosts + " · " + esc(t("statReels")) + ": " + nReels +
          " · " + esc(t("statStories")) + ": " + nStories + " · " + esc(t("statAlbums")) + ": " + nAlbums + "</div></div>";
        break;
      }
      case "signout":
        /* v0.6: marca de salida inmediata (el bombillo se apaga en
         * segundos en los demás teléfonos). */
        try { Drive.clearPresence(ME.email); } catch (e) {}
        /* v0.7: la salida explícita limpia la bóveda del aparato
         * (PIN, Face ID y credenciales recordadas); la contraseña de
         * la red sigue verificando contra el portero. */
        Drive.vaultClearAll().catch(function () {}).then(function () {
          return Drive.signOut();
        }).then(function () { location.reload(); });
        break;
      /* ---------- v0.7: tarjeta de Acceso en Ajustes (con sesión) ---------- */
      case "access-save-password": {
        var apw = ($("[data-testid='access-pass']").value || "");
        var apw2 = ($("[data-testid='access-pass2']").value || "");
        if (apw.length < 6) { toast(t("passwordTooShort")); break; }
        if (apw !== apw2) { toast(t("passwordMismatch")); break; }
        var aRem = $("[data-testid='access-remember']").checked;
        var aAuto = $("[data-testid='access-auto']").checked;
        Drive.setPassword(ME.email, apw).then(function (updated) {
          if (updated) ME = updated; else ME.hasPassword = true;
          markAccessOffered();
          if (aRem || aAuto) {
            return Drive.vaultSetRemembered(ME.username || ME.email, apw, aAuto).catch(function () { return null; });
          }
          return null;
        }).then(function () {
          ACCESS_STATE = null; refreshAccessState();
          toast(t("accessSavedOk"));
        }).catch(function () { toast(t("genericError")); });
        break;
      }
      case "access-faceid-toggle": {
        var curF = ACCESS_STATE && ACCESS_STATE.vault && ACCESS_STATE.vault.faceId;
        Drive.vaultSetFaceId(!curF).then(function (r) {
          if (r && r.ok === false) { toast(t("biometryUnavailable")); return; }
          ACCESS_STATE = null; refreshAccessState();
          toast(t("accessSavedOk"));
        }).catch(function () { toast(t("biometryUnavailable")); });
        break;
      }
      case "access-pin-save": {
        var pin1 = ($("[data-testid='access-pin']").value || "").trim();
        var pin2 = ($("[data-testid='access-pin2']").value || "").trim();
        if (!/^(\d{4}|\d{6})$/.test(pin1)) { toast(t("pinChoose")); break; }
        if (pin1 !== pin2) { toast(t("passwordMismatch")); break; }
        Drive.vaultSetPin(pin1).then(function (r) {
          if (r && r.ok === false) { toast(t("pinChoose")); return; }
          ACCESS_STATE = null; refreshAccessState();
          toast(t("pinSetOk"));
        }).catch(function () { toast(t("genericError")); });
        break;
      }
      case "access-pin-remove":
        Drive.vaultClearPin().then(function () {
          ACCESS_STATE = null; refreshAccessState();
          toast(t("accessSavedOk"));
        }).catch(function () { toast(t("genericError")); });
        break;
      case "access-auto-toggle": {
        Drive.vaultGetRemembered().then(function (r) {
          if (!r || !r.ok) { toast(t("rememberExplain")); return; }
          return Drive.vaultSetRemembered(r.username, r.password, !r.auto).then(function () {
            ACCESS_STATE = null; refreshAccessState();
            toast(t("accessSavedOk"));
          });
        }).catch(function () { toast(t("genericError")); });
        break;
      }
      /* ---------- v0.6: llamadas ---------- */
      case "call-voice": startCall(el.getAttribute("data-email"), "audio"); break;
      case "call-video": startCall(el.getAttribute("data-email"), "video"); break;
      case "call-accept": acceptCall(); break;
      case "call-decline": declineCall(); break;
      case "call-end": endCall(); break;
      case "call-mute":
        if (CALL && CALL.room) CALL.room.setMic(!CALL.room.localState().mic).then(renderCallOverlay);
        break;
      case "call-cam":
        if (CALL && CALL.room) CALL.room.setCam(!CALL.room.localState().cam).then(function () { renderCallOverlay(); attachLocalPreview(); });
        break;
      case "call-switch":
        if (CALL && CALL.room) CALL.room.switchCamera().then(function () { renderCallOverlay(); attachLocalPreview(); });
        break;
      case "call-speaker":
        nativeCall("callSpeaker");
        toast(t("speaker"));
        break;
      /* ---------- v0.6: ajustes ---------- */
      case "open-admin": /* v0.9.3: sin uso (la entrada vive en Perfil); se conserva la guarda por si quedara un botón viejo en un HTML restaurado. */
        if (ME.email !== ADMIN) { showTab("feed"); break; }
        NAV.push(function () { showTab(TAB); }); renderAdmin(); break;
      case "settings-save-profile": {
        var snm = $("[data-testid='set-name']").value;
        var sph = $("[data-testid='set-phrase']").value;
        /* Build 19 (A3/A12): local primero en el adaptador y
         * fallo VISIBLE con mensaje humano (antes, sin .catch). */
        Drive.updateProfile(ME.email, { name: snm, phrase: sph }).then(function (m) {
          if (m) { ME = m; DIR[ME.email] = m; }
          toast(t("profileSaved"));
          renderSettings();
        }).catch(function (err) { toast(humanError(err)); });
        break;
      }
      case "notif-pref": case "chat-pref": {
        var pKey = el.getAttribute("data-key");
        var pOn = el.getAttribute("data-value") === "on";
        var patch = {};
        patch[pKey] = pOn;
        Drive.updatePrefs(ME.email, action === "notif-pref" ? { notifPrefs: patch } : { chatPrefs: patch })
          .then(function (m) { if (m) { ME = m; DIR[ME.email] = m; } renderSettings(); })
          .catch(function (err) { toast(humanError(err)); });
        break;
      }
      case "block-user": {
        var bEmail = el.getAttribute("data-email");
        confirmModal(t("confirmBlock")).then(function (ok) {
          if (!ok) return;
          Drive.blockUser(ME.email, bEmail).then(function () {
            BLOCKED_CACHE = null;
            toast(t("blockedOk"));
            refreshDirectory().then(function () { showTab("friends"); });
          }).catch(function () { toast(t("genericError")); });
        });
        break;
      }
      case "unblock": {
        var uEmail = el.getAttribute("data-email");
        Drive.unblockUser(ME.email, uEmail).then(function () {
          BLOCKED_CACHE = null;
          toast(t("unblockedOk"));
          renderSettings();
        }).catch(function () { toast(t("genericError")); });
        break;
      }
      case "export-data":
        Drive.exportMyData(ME.email).then(function (data) {
          var zone = $("#export-zone");
          if (zone) zone.innerHTML = '<textarea data-testid="export-json" readonly rows="8">' +
            esc(JSON.stringify(data, null, 1)) + "</textarea>";
        }).catch(function () { toast(t("genericError")); });
        break;
      case "clear-cache":
        ["js_firebase_config", "js_gatekeeper_url", "js_livekit_config"].forEach(function (k) {
          try { localStorage.removeItem(k); } catch (e) {}
        });
        /* Build 19 (A14): ahora limpia TAMBIÉN las cachés de
         * contenido de verdad (instantáneas, extras servidos y
         * URLs de medios del adaptador, y la caché de imágenes
         * decodificadas de la vista) — antes solo tocaba las
         * claves de configuración y todo el contenido cacheado
         * sobrevivía al «Limpiar caché». */
        IMG_DECODED = {}; IMG_DECODED_KEYS = [];
        if (Drive.clearLocalCaches) Drive.clearLocalCaches();
        toast(t("cacheCleared"));
        break;
      case "delete-account":
        confirmModal(t("confirmDeleteAccount")).then(function (ok) {
          if (!ok) return;
          Drive.deleteMyAccount(ME.email).then(function () { location.reload(); })
            .catch(function () { toast(t("genericError")); });
        });
        break;
      case "rules-open": {
        var rz = $("#rules-zone");
        if (rz) rz.innerHTML = '<div class="card" style="margin-top:10px"><h3 class="set-h">' + esc(t("rulesTitle")) + "</h3>" +
          '<p style="white-space:pre-line;line-height:1.55">' + esc(t("rulesText")) + "</p></div>";
        break;
      }
      case "announce-send": {
        var aInp = $("[data-testid='announce-input']");
        var aTxt = (aInp.value || "").trim();
        if (!aTxt) break;
        Drive.adminAnnounce(ME.email, aTxt).then(function () {
          toast(t("announcedOk"));
          renderAdmin();
        }).catch(function (err) {
          /* v0.9.2 (Frente 3): el código real del error, a la vista. */
          toast(t("genericError") + " (" + String((err && (err.code || err.message)) || "ERROR") + ")");
        });
        break;
      }
    }
  });
  /* v0.9.4: tocar el velo cierra la hoja inferior. */
  $("#sheet-veil").addEventListener("click", function (e) { if (e.target === this) closeSheet(); });
  $("#btn-search").addEventListener("click", function () { if (ME) renderSearch(); });
  $("#btn-bell").addEventListener("click", function () { if (ME) renderNotifications(); });
  $("#btn-signin").addEventListener("click", function () {
    if (window.JS_IS_DEMO) { showIdentities(); return; }
    googleSignInFlow();
  });

  /* ---------------- arranque ----------------
   * Sesión persistente (decisión de batería): si hay sesión guardada,
   * la app entra directa al feed. Si hay cuenta de Google pero falta
   * el registro de miembro, se abre el registro precargado.
   * v0.7: antes de entrar se consulta la bóveda del aparato. Solo si
   * el usuario ACTIVÓ Face ID o PIN (opt-in) se interpone la
   * pantalla de desbloqueo; si activó «recordarme» con entrada
   * automática y no hay bloqueo, entra solo con su contraseña de la
   * red. Si no activó nada, el arranque es el de siempre. */
  applyTheme(currentTheme());
  applyStatic();
  renderLoginBox();
  /* Build 16 (nota c): mientras el arranque restaura la sesión,
   * la bolita violeta gira en la pantalla de acceso. */
  loginBusy(true);
  var sessionP = Drive.getSession().then(function (m) {
    if (m) return m;
    return Drive.restoreGoogleSession().then(function () {
      return Drive.getSession();
    });
  }).catch(function () { return null; });
  var vaultP = Drive.vaultStatus ? Drive.vaultStatus().catch(function () { return null; }) : Promise.resolve(null);
  Promise.all([vaultP, sessionP]).then(function (res) {
    var vault = res[0] || {};
    var member = res[1];
    var gated = !!(vault.available && (vault.hasPin || vault.faceId));
    if (member) {
      if (gated) { renderLock(member, vault); return; }
      ME = member; enterApp();
      /* Miembro existente sin contraseña (migración v0.7): la oferta
       * única de completar el acceso también sale con la sesión
       * restaurada, no solo tras «Entrar con Google». */
      maybeOfferAccessSetup();
      return;
    }
    if (vault.hasRemembered) {
      if (gated) { renderLock(null, vault); return; }
      if (vault.autoEnter) {
        Drive.vaultGetRemembered().then(function (r) {
          if (!r || !r.ok) { loginBusy(false); return; }
          return Drive.loginWithPassword(r.username, r.password).then(function (m) {
            if (m) { ME = m; enterApp(); } else loginBusy(false);
          });
        }).catch(function () { loginBusy(false); });
        return;
      }
    }
    var prof = Drive.getGoogleProfile ? Drive.getGoogleProfile() : null;
    if (prof && !ACCESS_TOUCHED && !ME) { openRegistration(prof); return; }
    /* Sin sesión que restaurar: la pantalla de acceso queda
     * quieta y la bolita se apaga. */
    loginBusy(false);
  }).catch(function () { loginBusy(false); });
})();
