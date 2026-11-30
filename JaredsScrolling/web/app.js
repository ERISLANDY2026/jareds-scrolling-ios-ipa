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
    lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><circle cx="12" cy="15.2" r="1.4"/>',
    pin: '<path d="M12 21s-6.5-5.4-6.5-10.4A6.5 6.5 0 0 1 12 4a6.5 6.5 0 0 1 6.5 6.6C18.5 15.6 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.3"/>',
    folder: '<path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4l2 2.5h8A1.5 1.5 0 0 1 20.5 9v8.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
    image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17.5 9.5 12l3.5 3.5 2.8-2.8 4.7 4.8"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    article: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9.5h8M8 13h5.5"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3.5v2.6M12 17.9v2.6M3.5 12h2.6M17.9 12h2.6M6 6l1.8 1.8M16.2 16.2 18 18M18 6l-1.8 1.8M7.8 16.2 6 18"/>'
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
  var TAB = "feed";       // pestaña actual
  var NAV = [];           // pila de «atrás» para pantallas superpuestas
  var OPEN_COMMENTS = {}; // postId -> true si los comentarios están abiertos
  var EDIT_POST_ID = null;
  /* v0.5 — tiempo real: qué está abierto (para repintar solo eso
   * cuando llega algo por los listeners) y la grabación de voz. */
  var CHAT_OPEN = null;   // correo del chat abierto (o null)
  var NOTIF_OPEN = false; // vista de avisos abierta
  var POST_CACHE = {};    // postId -> post (para abrir la foto original)
  var VOICE_REC = null;   // {other, startedAt, timer} grabando, o null
  var presenceTimer = null;
  var publishDraft = { photos: [], albumId: null };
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
  function confirmModal(text) {
    return new Promise(function (resolve) {
      $("#modal-text").textContent = text;
      $("#modal-veil").classList.add("show");
      $("#modal-yes").onclick = function () { $("#modal-veil").classList.remove("show"); resolve(true); };
      $("#modal-no").onclick = function () { $("#modal-veil").classList.remove("show"); resolve(false); };
    });
  }
  function pickPhoto(cb) { fileCb = cb; $("#filePicker").click(); }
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
  /* ---------------- puerta real: Entrar con Google ----------------
   * Un solo botón (Batería 1): la carcasa abre la página oficial de
   * Google y devuelve el perfil verificado. Si ese correo ya es
   * miembro → directo al feed. Si es su primera vez → formulario de
   * registro (Batería 2) precargado con lo que trae Google. */
  function googleSignInFlow() {
    var btn = $("#btn-signin");
    if (btn.disabled) return;
    btn.disabled = true;
    toast(t("signingIn"));
    Drive.googleSignIn().then(function (profile) {
      btn.disabled = false;
      afterGoogleAuth(profile);
    }).catch(function (err) {
      btn.disabled = false;
      var code = String(err && err.message || "");
      toast(code.indexOf("CANCEL") >= 0 ? t("signInCancelled") : t("signInError"));
    });
  }
  function afterGoogleAuth(profile) {
    Drive.getMember(profile.email).then(function (m) {
      if (m && !m.expelled) { ME = m; enterApp(); return; }
      if (m && m.expelled) { toast(t("genericError")); return; }
      openRegistration(profile);
    }).catch(function () { openRegistration(profile); });
  }
  function openRegistration(profile) {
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
    Drive.registerMember(data).then(function (m) {
      ME = m;
      registerDraft = { photo: null };
      $("#register-box").style.display = "none";
      enterApp();
    }).catch(function (err) {
      var code = String(err && err.message || "");
      var map = { USERNAME_TAKEN: "usernameTaken", USERNAME_INVALID: "usernameInvalid",
                  EMAIL_TAKEN: "emailTaken", PHOTO_REQUIRED: "photoRequired", REQUIRED_FIELDS: "requiredFields" };
      regError(t(map[code] || "genericError"));
    });
  }

  /* ---------------- entrada a la app ---------------- */
  function buildTabbar() {
    var tabs = [
      ["feed", "home", t("feed")], ["publish", "plusCircle", t("publish")], ["friends", "users", t("friends")],
      ["messages", "chat", t("messages")], ["profile", "user", t("profile")]
    ];
    if (ME.email === ADMIN) tabs.push(["admin", "shield", t("admin")]);
    $("#tabbar").innerHTML = tabs.map(function (tb) {
      return '<button data-action="tab" data-tab="' + tb[0] + '" data-testid="tab-' + tb[0] +
        '" class="' + (TAB === tb[0] ? "active" : "") + '"><span class="ic">' + icon(tb[1]) + "</span>" + esc(tb[2]) + "</button>";
    }).join("");
    $("#app-demo-badge").innerHTML = window.JS_IS_DEMO ? '<span class="badge-demo">' + esc(t("demoBadge")) + "</span>" : "";
  }
  function refreshDirectory() {
    return Promise.all([soft(Drive.getDirectory(ME.email), []), soft(Drive.getFriends(ME.email), [])]).then(function (res) {
      res[0].forEach(function (m) { DIR[m.email] = m; });
      DIR[ME.email] = ME;
      MY_FRIENDS = {};
      res[1].forEach(function (f) { MY_FRIENDS[f.email] = true; });
    });
  }
  function enterApp() {
    $("#screen-access").style.display = "none";
    $("#screen-app").style.display = "flex";
    buildTabbar();
    /* v0.5: arranca el tiempo real (si Firebase se resuelve) y el
     * latido de presencia. Si no arranca, la app sigue por el
     * portero como en la v0.4 — nada de esto bloquea la entrada. */
    Drive.onRealtimeEvent = handleRealtimeEvent;
    if (Drive.startRealtime) Drive.startRealtime(ME.email);
    if (!presenceTimer) {
      presenceTimer = setInterval(function () {
        if (ME && Drive.touchPresence) Drive.touchPresence(ME.email);
      }, 45000);
    }
    refreshDirectory().then(function () { showTab("feed"); refreshBell(); });
  }
  /* Lo que llega por los listeners de Firestore: repintar SOLO lo
   * que el usuario está mirando, desde la caché del adaptador (sin
   * peticiones nuevas). Nada de sondeos: esta función solo corre
   * cuando el transporte avisa de un cambio real. */
  function handleRealtimeEvent(evt) {
    if (!ME || !evt) return;
    if (evt.kind === "notifications") {
      refreshBell();
      if (NOTIF_OPEN) renderNotifications(false);
    } else if (evt.kind === "messages") {
      if (CHAT_OPEN && evt.convId === window.JSRealtime.convId(ME.email, CHAT_OPEN)) {
        paintChatMessages(CHAT_OPEN);
      }
      refreshBell();
    } else if (evt.kind === "conversations") {
      if (TAB === "messages" && !CHAT_OPEN && !NAV.length) renderMessages();
    } else if (evt.kind === "feed") {
      var anyComments = Object.keys(OPEN_COMMENTS).some(function (k) { return OPEN_COMMENTS[k]; });
      if (TAB === "feed" && !NAV.length && !anyComments && !EDIT_POST_ID) renderFeed();
    } else if (evt.kind === "presence") {
      if (CHAT_OPEN) paintChatPresence(CHAT_OPEN);
      else if (TAB === "messages" && !NAV.length) renderMessages();
    }
  }
  function showTab(tab) {
    TAB = tab; NAV = []; CHAT_OPEN = null; NOTIF_OPEN = false;
    buildTabbar();
    if (tab === "feed") renderFeed();
    else if (tab === "publish") renderPublish();
    else if (tab === "friends") renderFriends();
    else if (tab === "messages") renderMessages();
    else if (tab === "profile") renderMyProfile();
    else if (tab === "admin") renderAdmin();
    window.scrollTo(0, 0);
  }
  function goBack() { var f = NAV.pop(); if (f) f(); else showTab(TAB); }

  /* ---------------- publicaciones ---------------- */
  function adminBadge() {
    return '<span class="tag-admin inline" data-testid="admin-badge">' + icon("shield") + " " + esc(t("adminBadge")) + "</span>";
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
  /* Visor de foto a pantalla completa con la ORIGINAL. */
  function openPhotoViewer(src) {
    if (!src) return;
    var viewer = $("#story-viewer");
    viewer.innerHTML = '<img data-testid="photo-full" src="' + src + '" alt="">' +
      '<button class="btn ghost close" data-action="story-close" data-testid="photo-close">' + esc(t("cancel")) + "</button>";
    viewer.classList.add("show");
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
     * (COMMENT_NOT_ALLOWED) y aquí se refleja en la interfaz. */
    var canComment = p.author === ME.email || !!MY_FRIENDS[p.author];
    function threadHtml(parentId, depth) {
      return p.comments.filter(function (c) { return (c.parentId || null) === parentId; }).map(function (c) {
        var cm = memberOf(c.author);
        var html = '<div class="comment" data-testid="comment" data-comment-id="' + c.id + '" style="margin-left:' + (Math.min(depth, 3) * 16) + 'px">' +
          '<img src="' + cm.photo + '" alt=""><div><span class="who">' + esc(cm.name) + "</span>" + esc(c.text) +
          (c.photo ? '<img class="comment-photo" data-testid="comment-photo" src="' + c.photo + '" alt="">' : "") +
          (canComment ? '<br><button class="reply-btn" data-action="comment-reply" data-comment-id="' + c.id + '" data-name="' + esc(cm.name) + '">' + esc(t("reply")) + "</button>" : "") +
          "</div></div>";
        return html + threadHtml(c.id, depth + 1);
      }).join("");
    }
    var commentsHtml = "";
    if (OPEN_COMMENTS[p.id]) {
      var draftBits = "";
      if (commentDraft.postId === p.id && commentDraft.parentId) {
        draftBits += '<div style="margin-top:8px"><span class="chip">' + icon("comment") + " " + esc(commentDraft.replyName) +
          ' <button class="rm-inline" data-action="comment-reply-cancel">×</button></span></div>';
      }
      if (commentDraft.postId === p.id && commentDraft.photo) {
        draftBits += '<div style="margin-top:8px"><img data-testid="comment-photo-preview" src="' + commentDraft.photo + '" style="width:74px;height:56px;object-fit:cover;border-radius:8px;vertical-align:middle"> ' +
          '<button class="chip" data-action="comment-photo-remove">×</button></div>';
      }
      commentsHtml = '<div class="comments" data-testid="comments">' + threadHtml(null, 0) +
        (canComment ?
          draftBits + '<div class="row-input"><input data-testid="comment-input" placeholder="' + esc(t("writeComment")) + '">' +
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
        (p.location ? '<div class="post-loc">' + icon("pin") + " " + esc(p.location) + "</div>" : "") + postPhotosHtml(p);
    }
    return '<article class="card" data-testid="post" data-post-id="' + p.id + '" data-author="' + esc(p.author) + '">' +
      '<div class="post-head"><img class="av" src="' + a.photo + '" alt="" data-action="open-profile" data-email="' + esc(p.author) + '">' +
      '<div><div class="nm" data-action="open-profile" data-email="' + esc(p.author) + '">' + esc(a.name) +
      (p.author === ADMIN ? adminBadge() : "") + "</div>" +
      '<div class="tm">' + relTime(p.ts) + (p.edited ? ' · <span class="edited-mark">' + esc(t("edited")) + "</span>" : "") + "</div></div>" +
      (mine && EDIT_POST_ID !== p.id ? '<button class="edit-btn" data-action="post-edit" title="' + esc(t("editPost")) + '">' + icon("pencil") + '</button>' : "") +
      (canDelete ? '<button class="del" data-action="delete-post" title="' + esc(t("deletePost")) + '">' + icon("trash") + '</button>' : "") + "</div>" +
      bodyHtml +
      '<div class="post-actions">' +
      '<button class="chip' + (liked ? " on" : "") + '" data-action="like">' + icon("heart") + ' <span class="n" data-testid="like-count">' +
      p.likes.length + "</span></button>" + reactionChips +
      '<button class="chip" data-action="comments-toggle">' + icon("comment") + " " + esc(t("comments")) + " (" + p.comments.length + ")</button>" +
      "</div>" + commentsHtml + "</article>";
  }

  /* ---------------- historias (nº 54) ---------------- */
  function storiesStrip(groups) {
    var mine = groups.filter(function (g) { return g.email === ME.email; })[0];
    var html = '<div class="stories" data-testid="stories">' +
      '<button class="story" data-action="story-add" data-testid="story-add"><span class="ring plus"><img src="' + ME.photo + '" alt="">' +
      '<span class="plus-badge">+</span></span><span class="nm">' + esc(t("yourStory")) + "</span></button>" +
      (mine ? '<button class="story" data-action="story-open" data-email="' + esc(ME.email) + '" data-testid="story-circle" data-story-email="' + esc(ME.email) + '">' +
        '<span class="ring"><img src="' + ME.photo + '" alt=""></span><span class="nm">' + esc(t("stories")) + "</span></button>" : "");
    html += groups.filter(function (g) { return g.email !== ME.email; }).map(function (g) {
      var m = memberOf(g.email);
      return '<button class="story" data-action="story-open" data-email="' + esc(g.email) + '" data-testid="story-circle" data-story-email="' + esc(g.email) + '">' +
        '<span class="ring"><img src="' + m.photo + '" alt=""></span><span class="nm">' + esc(m.name.split(" ")[0]) + "</span></button>";
    }).join("") + "</div>";
    return html;
  }
  function openStoryViewer(email, groups) {
    var g = groups.filter(function (x) { return x.email === email; })[0];
    if (!g || !g.items.length) return;
    var m = memberOf(email);
    var viewer = $("#story-viewer");
    viewer.innerHTML = '<div class="who">' + esc(t("storyFrom", { name: m.name })) + " · " + relTime(g.items[0].ts) + "</div>" +
      '<img data-testid="story-img" src="' + g.items[0].photo + '" alt="">' +
      '<div class="char-count" style="color:#9aa3b2;margin-top:8px">' + esc(t("storyExpires")) + "</div>" +
      /* Responder a la historia con un mensaje privado (Batería 3 nº 13). */
      (email !== ME.email ?
        '<div class="row-input" style="width:100%;max-width:420px;margin-top:12px"><input data-testid="story-reply-input" placeholder="' + esc(t("storyReplyPh")) + '">' +
        '<button class="btn small" data-action="story-reply-send" data-email="' + esc(email) + '">' + esc(t("send")) + "</button></div>" : "") +
      '<button class="btn ghost close" data-action="story-close" data-testid="story-close">' + esc(t("cancel")) + "</button>";
    viewer.classList.add("show");
  }
  var lastStoryGroups = [];
  function renderFeed() {
    LAST_VIEW = renderFeed;
    Promise.all([soft(Drive.getFeed(ME.email), []), soft(Drive.getStories(ME.email), [])]).then(function (res) {
      var posts = res[0];
      lastStoryGroups = res[1];
      /* Feed cronológico (nº 7/51): abre siempre en lo más reciente. */
      $("#content").innerHTML = storiesStrip(lastStoryGroups) +
        '<button class="btn ghost small" data-action="refresh" style="margin-bottom:12px">' + icon("refresh") + " " + esc(t("refresh")) + "</button>" +
        (posts.length ? posts.map(postCard).join("") : '<p class="empty">' + esc(t("noPostsYet")) + "</p>");
      refreshBell();
    });
  }

  /* ---------------- publicar ---------------- */
  function renderPublish() {
    LAST_VIEW = renderPublish;
    soft(Drive.getAlbums(ME.email, ME.email), []).then(function (albums) {
      albums = albums || [];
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
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">' +
        '<button class="btn ghost small" data-action="photo-new">' + icon("camera") + " " + esc(t("addPhoto")) + "</button>" +
        '<button class="btn" data-action="publish-submit" data-testid="publish-btn" style="margin-left:auto">' + esc(t("post")) + "</button></div>" +
        (albums.length ? '<div style="margin-top:14px"><div class="empty" style="padding:0 0 6px">' + esc(t("fromAlbum")) +
          ' · ' + esc(t("chooseFromAlbum")) + '</div><div style="display:flex;gap:6px;flex-wrap:wrap">' + albumBtns + "</div>" + albumPhotos + "</div>" : "") +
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
    });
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
      '<img src="' + m.photo + '" alt=""><div class="sp"><div class="nm">' + esc(m.name) +
      (m.email === ADMIN ? adminBadge() : "") + '</div><div class="un">' + (m.username ? "@" + esc(m.username) : "") +
      '</div><div class="ph">' + esc(m.phrase || "") + "</div></div>" + act + "</div>";
  }
  /* Buscador (Batería 2 nº 37): por nombre, por @usuario y por correo
   * EXACTO (un fragmento de correo no encuentra a nadie). */
  function directoryList(filter) {
    return soft(Drive.getDirectory(ME.email), []).then(function (list) {
      list.forEach(function (m) { DIR[m.email] = m; });
      if (filter && filter.trim()) {
        var q = filter.trim().toLowerCase();
        var qu = q.replace(/^@+/, "");
        list = list.filter(function (m) {
          return m.name.toLowerCase().indexOf(q) >= 0 ||
                 (m.username || "").indexOf(qu) >= 0 ||
                 m.email.toLowerCase() === q;
        });
      }
      return list;
    });
  }
  function renderFriends() {
    LAST_VIEW = renderFriends;
    Promise.all([soft(Drive.getIncomingRequests(ME.email), []), soft(Drive.getFriends(ME.email), []), directoryList("")])
      .then(function (res) {
        var reqs = res[0], friends = res[1], dir = res[2];
        var html = '<h2 class="sec">' + esc(t("incomingRequests")) + "</h2>";
        html += reqs.length ? reqs.map(function (r) {
          return '<div class="person" data-testid="request" data-request-id="' + r.id + '"><img src="' + r.member.photo + '" alt="">' +
            '<div class="sp"><div class="nm">' + esc(r.member.name) + '</div><div class="ph">' + esc(r.member.email) + "</div></div>" +
            '<button class="btn small" data-action="req-accept" data-request-id="' + r.id + '">' + esc(t("accept")) + "</button>" +
            '<button class="btn ghost small" data-action="req-reject" data-request-id="' + r.id + '">' + esc(t("reject")) + "</button></div>";
        }).join("") : '<p class="empty">' + esc(t("noRequests")) + "</p>";
        html += '<h2 class="sec">' + esc(t("searchPeople")) + "</h2>" +
          '<input class="search-input" data-testid="people-search" placeholder="' + esc(t("searchByAll")) + '">' +
          '<div id="dir-list">' + (dir.length ? dir.map(personRow).join("") : '<p class="empty">' + esc(t("noResults")) + "</p>") + "</div>";
        html += '<h2 class="sec">' + esc(t("myFriends")) + "</h2>";
        html += friends.length ? friends.map(function (f) {
          return '<div class="person" data-testid="friend" data-email="' + esc(f.email) + '" data-action="open-profile" data-email-link="' + esc(f.email) + '">' +
            '<img src="' + f.photo + '" alt=""><div class="sp"><div class="nm">' + esc(f.name) + '</div><div class="ph">' + esc(f.phrase || "") + "</div></div></div>";
        }).join("") : '<p class="empty">' + esc(t("noFriendsYet")) + "</p>";
        $("#content").innerHTML = html;
        var input = $("[data-testid='people-search']");
        input.addEventListener("input", function () {
          directoryList(input.value).then(function (list) {
            $("#dir-list").innerHTML = list.length ? list.map(personRow).join("") : '<p class="empty">' + esc(t("noResults")) + "</p>";
          });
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
                      like: "heart", reaction: "heart", message: "chat", friend_post: "article" };
  function notifText(n) {
    var m = memberOf(n.from);
    var key = { request: "notifRequest", request_accepted: "notifAccepted", comment: "notifComment",
                like: "notifLike", reaction: "notifReaction", message: "notifMessage",
                friend_post: "notifPost" }[n.type] || "notifPost";
    return t(key, { name: m.name });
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
      }).join("") : '<p class="empty">' + esc(t("noNotifications")) + "</p>";
      $("#content").innerHTML = html;
      window.scrollTo(0, 0);
      soft(Drive.markNotificationsRead(ME.email), true).then(refreshBell);
    });
  }

  /* ---------------- mensajes ---------------- */
  function renderMessages() {
    LAST_VIEW = renderMessages;
    NOTIF_OPEN = false;
    Promise.all([soft(Drive.getConversations(ME.email), []), soft(Drive.getFriends(ME.email), []), soft(Drive.getMember(ADMIN), null)]).then(function (res) {
      var convs = res[0], friends = res[1], admin = res[2];
      var presence = Drive.getPresence ? Drive.getPresence(convs.map(function (c) { return c["with"]; })) : {};
      var html = '<h2 class="sec">' + esc(t("conversations")) + "</h2>";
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
      html += convs.length ? convs.map(function (c) {
        var preview = c.last.text || (c.last.photo ? t("photoMsg") : (c.last.audio ? t("voiceMsg") : ""));
        return '<div class="person" data-testid="conversation" data-email="' + esc(c.with) + '" data-action="open-chat" data-email-link="' + esc(c.with) + '">' +
          '<img src="' + c.member.photo + '" alt=""><div class="sp"><div class="nm">' + esc(c.member.name) +
          (presence[c["with"]] ? '<span class="online-dot" data-testid="presence-dot"></span>' : "") +
          '</div><div class="chat-list-msg">' + esc(preview) + "</div></div>" +
          (c.unread ? '<span class="unread-badge" data-testid="conv-unread">' + c.unread + "</span>" : "") + "</div>";
      }).join("") : '<p class="empty">' + esc(t("noConversations")) + "</p>";
      $("#content").innerHTML = html;
    });
  }
  function chatMsgsHtml(msgs) {
    return msgs.map(function (x) {
      var inner = "";
      if (x.photo) inner += '<img class="msg-photo" data-testid="msg-photo" src="' + x.photo + '" alt="">';
      if (x.audio) inner += '<audio class="msg-audio" data-testid="msg-audio" controls src="' + x.audio + '"></audio>';
      if (x.text) inner += esc(x.text);
      if (x.pending) inner += '<span class="msg-status" data-testid="msg-status">' + esc(t("sendingMsg")) + "</span>";
      return '<div class="bubble ' + (x.from === ME.email ? "me" : "them") + (x.pending ? " pending" : "") + '"' +
        (x.pending ? ' data-testid="msg-pending"' : ' data-testid="msg"') + ">" + inner + "</div>" +
        (x.from === ME.email && x.seen ? '<div class="msg-seen" data-testid="msg-seen">' + icon("check") + icon("check") + "</div>" : "");
    }).join("");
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
      box2.innerHTML = chatMsgsHtml(msgs);
      if (nearBottom) window.scrollTo(0, document.body.scrollHeight);
    });
  }
  function paintChatPresence(other) {
    var el = $("#chat-presence");
    if (!el || CHAT_OPEN !== other) return;
    var on = Drive.getPresence && Drive.getPresence([other])[other];
    el.innerHTML = on ? '<span class="online-dot" data-testid="presence-dot"></span> ' + esc(t("onlineNow")) : "";
  }
  function renderChat(other, freshNav) {
    LAST_VIEW = function () { renderChat(other, false); };
    NOTIF_OPEN = false;
    CHAT_OPEN = other;
    if (freshNav !== false) NAV.push(function () { showTab("messages"); });
    var m = memberOf(other);
    soft(Drive.getMessages(ME.email, other), []).then(function (msgs) {
      if (CHAT_OPEN !== other) return;
      $("#content").innerHTML = '<button class="back-btn" data-action="back">' + icon("chevronLeft") + " " + esc(t("back")) + "</button>" +
        '<div class="person" style="margin-bottom:14px"><img src="' + m.photo + '" alt=""><div class="sp"><div class="nm">' + esc(m.name) + "</div>" +
        '<div class="ph" id="chat-presence"></div></div></div>' +
        '<div id="chat-msgs">' + chatMsgsHtml(msgs) + "</div>" +
        '<div id="chat-bar-zone">' + chatBarHtml(other) + "</div>";
      paintChatPresence(other);
      window.scrollTo(0, document.body.scrollHeight);
    });
  }
  function chatBarHtml(other) {
    return '<div class="chat-bar">' +
      '<button class="icon-btn chat-attach" data-action="chat-photo" data-email="' + esc(other) + '" title="' + esc(t("sendPhoto")) + '">' + icon("camera") + '</button>' +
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
       * se ofrece el adjunto de audio de siempre. */
      pickAudio(function (dataUrl) {
        Drive.sendMessage(ME.email, other, "", { audio: dataUrl }).then(function () {
          NAV.pop();
          renderChat(other);
        }).catch(function () { toast(t("genericError")); });
      });
    });
  }
  function stopVoiceRecording(send) {
    if (!VOICE_REC) return;
    var rec = VOICE_REC;
    VOICE_REC = null;
    if (rec.timer) clearInterval(rec.timer);
    if (!send) {
      Drive.voiceRecordCancel();
      var zone = $("#chat-bar-zone");
      if (zone && CHAT_OPEN === rec.other) zone.innerHTML = chatBarHtml(rec.other);
      return;
    }
    Drive.voiceRecordStop().then(function (res) {
      Drive.sendMessage(ME.email, rec.other, "", { audio: res.audio }).then(function () {
        NAV.pop();
        renderChat(rec.other);
      });
    }).catch(function () { toast(t("genericError")); });
  }

  /* ---------------- perfiles ---------------- */
  function lockCard(section) {
    return '<div class="lock" data-testid="lock" data-section="' + section + '"><span class="lk">' + icon("lock") + "</span>" +
      esc(t("friendsOnly")) + "<br>" + esc(t("becomeFriendsToSee")) + "</div>";
  }
  function albumsGrid(owner, albums) {
    if (!albums.length) return '<p class="empty">' + esc(t("noAlbumsYet")) + "</p>";
    return '<div class="albums-grid">' + albums.map(function (a) {
      return '<button class="album-card" data-testid="album-card" data-album-id="' + a.id + '" data-action="album-open" data-owner="' + esc(owner) + '" data-album-link="' + a.id + '">' +
        (a.cover ? '<img data-testid="album-cover" src="' + a.cover + '" alt="">' : '<img alt="">') +
        '<span class="meta" style="display:block"><span class="nm">' + esc(a.name) + '</span><br><span class="ct">' +
        a.photos.length + " " + esc(t("photos")) + "</span></span></button>";
    }).join("") + "</div>";
  }
  function friendsStrip(friends) {
    if (!friends.length) return '<p class="empty">' + esc(t("noFriendsYet")) + "</p>";
    return '<div class="friends-strip">' + friends.map(function (f) {
      return '<button class="fr" data-action="open-profile" data-email="' + esc(f.email) + '"><img src="' + f.photo + '" alt=""><span class="nm">' + esc(f.name.split(" ")[0]) + "</span></button>";
    }).join("") + "</div>";
  }
  function emailVisible(m, relation) {
    /* Visibilidad del correo (nº 36): la decide cada usuario. */
    if (ME.email === ADMIN) return true;
    var setting = (m.privacy && m.privacy.emailVis) || "friends";
    if (setting === "network") return true;
    if (setting === "nobody") return false;
    return relation === "friend";
  }
  function renderProfile(email, freshNav) {
    if (email === ME.email) { renderMyProfile(true); return; }
    NOTIF_OPEN = false;
    LAST_VIEW = function () { renderProfile(email, false); };
    if (freshNav !== false) NAV.push(function () { showTab(TAB); });
    Promise.all([soft(Drive.getMember(email), null), directoryList(""), soft(Drive.getWall(ME.email, email), null),
                 soft(Drive.getAlbums(ME.email, email), null), soft(Drive.getProfileFriends(ME.email, email), null),
                 soft(Drive.getIncomingRequests(ME.email), [])])
      .then(function (res) {
        var m = res[0]; if (!m) { showTab(TAB); return; }
        var dirEntry = DIR[email] || m;
        var relation = dirEntry.relation || "none";
        var wall = res[2], albums = res[3], friends = res[4];
        var incoming = res[5].filter(function (r) { return r.from === email; })[0];
        var acts = "";
        if (relation === "friend") {
          acts = '<span class="chip on">' + icon("check") + " " + esc(t("friendsNow")) + "</span>" +
            '<button class="btn small" data-action="open-chat" data-email="' + esc(email) + '">' + icon("chat") + " " + esc(t("message")) + "</button>";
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
        if (email === ADMIN) {
          /* Contacto directo con el admin para cualquiera (nº 46). */
          acts += '<button class="btn ghost small" data-action="open-chat" data-email="' + esc(email) + '">' + icon("shield") + " " + esc(t("contactAdmin")) + "</button>";
        }
        var html = '<button class="back-btn" data-action="back">' + icon("chevronLeft") + " " + esc(t("back")) + "</button>" +
          '<div class="card profile-head" data-testid="profile-page" data-email="' + esc(email) + '">' +
          '<img class="big" src="' + m.photo + '" alt=""><div class="nm">' + esc(m.name) +
          (email === ADMIN ? adminBadge() : "") + "</div>" +
          (m.username ? '<div class="un">@' + esc(m.username) + "</div>" : "") +
          '<div class="ph">' + esc(m.phrase || "") + "</div>" +
          (emailVisible(m, relation) ? '<div class="em">' + esc(m.email) + "</div>" : "") +
          '<div class="acts">' + acts + "</div></div>";
        html += '<h2 class="sec">' + esc(t("myWall")) + "</h2>";
        html += wall === null ? lockCard("posts") : (wall.length ? wall.map(postCard).join("") : '<p class="empty">' + esc(t("noPostsYet")) + "</p>");
        html += '<h2 class="sec">' + esc(t("albums")) + "</h2>";
        html += albums === null ? lockCard("albums") : albumsGrid(email, albums);
        html += '<h2 class="sec">' + esc(t("myFriends")) + "</h2>";
        html += friends === null ? lockCard("friends") : friendsStrip(friends);
        $("#content").innerHTML = html;
        window.scrollTo(0, 0);
      });
  }
  function privacyRow(key, labelKey, options) {
    var cur = (ME.privacy || {})[key];
    return '<div class="set-row" data-testid="privacy-' + key + '"><div class="lbl">' + esc(t(labelKey)) + '</div><div class="seg">' +
      options.map(function (o) {
        return '<button data-action="privacy-set" data-key="' + key + '" data-value="' + o[0] + '" class="' +
          (cur === o[0] ? "active" : "") + '">' + esc(t(o[1])) + "</button>";
      }).join("") + "</div></div>";
  }
  function renderMyProfile(fromNav) {
    LAST_VIEW = function () { renderMyProfile(true); };
    if (!fromNav) TAB = "profile";
    Promise.all([soft(Drive.getWall(ME.email, ME.email), []), soft(Drive.getAlbums(ME.email, ME.email), []), soft(Drive.getFriends(ME.email), [])])
      .then(function (res) {
        var wall = res[0] || [], albums = res[1] || [], friends = res[2];
        var html = '<div class="card profile-head" data-testid="my-profile">' +
          '<img class="big" src="' + ME.photo + '" alt=""><div class="nm" data-testid="my-name">' + esc(ME.name) +
          (ME.email === ADMIN ? adminBadge() : "") + "</div>" +
          (ME.username ? '<div class="un" data-testid="my-username">@' + esc(ME.username) + "</div>" : "") +
          '<div class="ph" data-testid="my-phrase">' + esc(ME.phrase || "") + '</div><div class="em">' + esc(ME.email) + "</div>" +
          '<div class="acts"><button class="btn ghost small" data-action="profile-edit">' + esc(t("editProfile")) + "</button></div></div>" +
          '<div id="edit-box"></div>';
        html += '<h2 class="sec">' + esc(t("myWall")) + "</h2>";
        html += wall.length ? wall.map(postCard).join("") : '<p class="empty">' + esc(t("noPostsYet")) + "</p>";
        html += '<h2 class="sec">' + esc(t("myFriends")) + "</h2>" + friendsStrip(friends);
        html += '<h2 class="sec">' + esc(t("myAlbums")) + "</h2>" + albumsGrid(ME.email, albums) +
          '<div class="card" style="margin-top:12px"><div class="field"><label>' + esc(t("albumName")) + '</label>' +
          '<input data-testid="album-name" placeholder="' + esc(t("albumName")) + '"></div>' +
          '<button class="btn small" data-action="album-create">' + icon("plusCircle") + " " + esc(t("newAlbum")) + "</button></div>";
        html += '<h2 class="sec">' + esc(t("settings")) + "</h2>" +
          '<div class="card"><div class="set-row"><div class="lbl">' + esc(t("language")) + '</div><div class="seg">' +
          ["es", "en"].map(function (l) {
            return '<button data-action="lang-set" data-lang="' + l + '" class="' + (I18N.lang === l ? "active" : "") + '">' +
              (l === "es" ? "Español" : "English") + "</button>";
          }).join("") + "</div></div>" +
          '<div class="set-row" data-testid="theme-row"><div class="lbl">' + esc(t("theme")) + '</div><div class="seg">' +
          [["dark", "themeDark"], ["light", "themeLight"]].map(function (o) {
            return '<button data-action="theme-set" data-value="' + o[0] + '" class="' +
              (currentTheme() === o[0] ? "active" : "") + '">' + esc(t(o[1])) + "</button>";
          }).join("") + "</div></div>" +
          '<h3 style="margin:18px 0 10px;font-size:15px">' + icon("lock") + " " + esc(t("privacy")) + "</h3>" +
          privacyRow("posts", "privPosts", [["friends", "optFriends"], ["network", "optNetwork"]]) +
          privacyRow("albums", "privAlbums", [["friends", "optFriends"], ["network", "optNetwork"]]) +
          privacyRow("friendsList", "privFriends", [["friends", "optFriends"], ["network", "optNetwork"], ["onlyme", "optOnlyMe"]]) +
          privacyRow("requests", "privRequests", [["all", "optAll"], ["none", "optNobody"]]) +
          privacyRow("emailVis", "privEmail", [["nobody", "optNobodySee"], ["friends", "optFriends"], ["network", "optNetwork"]]) +
          privacyRow("presenceVis", "privPresence", [["friends", "optFriends"], ["network", "optNetwork"], ["nobody", "optNobodySee"]]) +
          '<button class="btn danger" data-action="signout" style="margin-top:8px">' + esc(t("signOut")) + "</button></div>";
        $("#content").innerHTML = html;
        if (!fromNav) window.scrollTo(0, 0);
      });
  }
  function renderEditProfile() {
    $("#edit-box").innerHTML = '<div class="card"><div class="field"><label>' + esc(t("name")) + '</label>' +
      '<input data-testid="edit-name" value="' + esc(ME.name) + '"></div>' +
      '<div class="field"><label>' + esc(t("phrase")) + '</label>' +
      '<input data-testid="edit-phrase" value="' + esc(ME.phrase || "") + '"></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost small" data-action="avatar-change">' + icon("image") + " " + esc(t("changePhoto")) + "</button>" +
      '<button class="btn small" data-action="profile-save">' + esc(t("save")) + "</button>" +
      '<button class="btn ghost small" data-action="profile-cancel">' + esc(t("cancel")) + "</button></div></div>";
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
        return '<figure><img data-testid="album-photo" src="' + ph.src + '" alt="">' + privBtn +
          (ph.idx === a.coverIndex ? '<span class="cov">' + esc(t("cover")) + "</span>" : "") +
          (own && ph.idx !== a.coverIndex ? '<button class="setcov" data-action="album-set-cover" data-album-id="' + a.id + '" data-idx="' + ph.idx + '">' + esc(t("setCover")) + "</button>" : "") +
          "</figure>";
      }).join("") + "</div>" : '<p class="empty">' + esc(t("emptyAlbum")) + "</p>";
      if (own) html += '<div style="margin-top:14px"><button class="btn small" data-action="album-add-photo" data-album-id="' + a.id + '">' + icon("plusCircle") + " " + esc(t("addPhotos")) + "</button></div>";
      $("#content").innerHTML = html;
      window.scrollTo(0, 0);
    });
  }

  /* ---------------- admin ---------------- */
  function renderAdmin() {
    LAST_VIEW = renderAdmin;
    if (ME.email !== ADMIN) { showTab("feed"); return; }
    Promise.all([soft(Drive.adminGetMembers(ME.email), []), soft(Drive.getAllPosts(), [])]).then(function (res) {
      var members = res[0], posts = res[1];
      var html = '<h2 class="sec">' + icon("shield") + " " + esc(t("adminPanel")) + "</h2>" +
        '<h2 class="sec">' + esc(t("members")) + '</h2><div data-testid="admin-members">' +
        members.map(function (m) {
          var right = m.email === ME.email ? '<span class="tag-admin">' + esc(t("demoAdminNote")) + "</span>"
            : '<button class="btn danger small" data-action="admin-expel" data-email="' + esc(m.email) + '">' + esc(t("expel")) + "</button>";
          return '<div class="person" data-testid="member-row" data-email="' + esc(m.email) + '"><img src="' + m.photo + '" alt="">' +
            '<div class="sp"><div class="nm">' + esc(m.name) + '</div><div class="ph">' + esc(m.email) +
            (m.username ? " · @" + esc(m.username) : "") + "</div></div>" + right + "</div>";
        }).join("") + "</div>";
      html += '<h2 class="sec">' + esc(t("allPosts")) + '</h2><div data-testid="admin-posts">' +
        (posts.length ? posts.map(function (p) {
          var a = memberOf(p.author);
          return '<div class="person" data-testid="admin-post" data-post-id="' + p.id + '"><img src="' + a.photo + '" alt="">' +
            '<div class="sp"><div class="nm">' + esc(a.name) + '</div><div class="ph" style="max-width:150px">' + esc(p.text || t("photoMsg")) + "</div></div>" +
            '<button class="btn danger small" data-action="admin-delete-post" data-post-id="' + p.id + '">' + esc(t("deleteBtn")) + "</button></div>";
        }).join("") : '<p class="empty">' + esc(t("noPostsYet")) + "</p>") + "</div>";
      $("#content").innerHTML = html;
    });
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
    ["first", "last", "birth", "email", "username"].forEach(function (k) {
      var el = $("[data-testid='reg-" + k + "']");
      if (el) registerDraft[k] = el.value;
    });
  }
  document.addEventListener("click", function (e) {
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
    if (action === "tab") { showTab(el.getAttribute("data-tab")); return; }
    if (action === "back") { goBack(); return; }

    if (!ME) return;

    switch (action) {
      case "refresh": renderFeed(); break;
      case "theme-set": applyTheme(el.getAttribute("data-value")); renderMyProfile(); break;
      case "story-add":
        pickPhoto(function (dataUrl) { Drive.addStory(ME.email, dataUrl).then(function () { renderFeed(); }); });
        break;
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
        var pid = currentPostId(el);
        Drive.toggleLike(ME.email, pid).then(rerenderCurrent);
        break;
      }
      case "react": {
        Drive.toggleReaction(ME.email, currentPostId(el), el.getAttribute("data-emoji")).then(rerenderCurrent);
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
        rerenderCurrent();
        break;
      }
      case "comment-reply-cancel":
        commentDraft.parentId = null; commentDraft.replyName = "";
        rerenderCurrent();
        break;
      case "comment-photo": {
        var pidP = currentPostId(el);
        pickPhoto(function (dataUrl) {
          commentDraft.postId = pidP;
          commentDraft.photo = dataUrl;
          rerenderCurrent();
        });
        break;
      }
      case "comment-photo-remove":
        commentDraft.photo = null;
        rerenderCurrent();
        break;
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
        Drive.addComment(ME.email, pidC, text, opts).then(function () {
          commentDraft = { postId: null, parentId: null, replyName: "", photo: null };
          rerenderCurrent();
        }).catch(function (err) {
          if (String(err.message).indexOf("COMMENT_NOT_ALLOWED") >= 0) toast(t("onlyFriendsComment"));
        });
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
        if (!textP && !publishDraft.photos.length) break;
        Drive.createPost(ME.email, { text: textP, photos: publishDraft.photos, location: loc }).then(function () {
          publishDraft = { photos: [], albumId: null, text: "", location: "" };
          toast(t("postPublished"));
          showTab("feed");
        }).catch(function (err) { toast(String(err.message)); });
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
          Drive.sendMessage(ME.email, otherPh, "", { photo: dataUrl }).then(function () {
            NAV.pop();
            renderChat(otherPh);
          }).catch(function () { toast(t("genericError")); });
        });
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
        Drive.sendMessage(ME.email, other, txt).then(function () {
          NAV.pop();
          renderChat(other);
        });
        break;
      }
      case "profile-edit": renderEditProfile(); break;
      case "profile-cancel": renderMyProfile(); break;
      case "avatar-change":
        pickPhoto(function (dataUrl) {
          Drive.updateProfile(ME.email, { photo: dataUrl }).then(function (m) { ME = m; DIR[ME.email] = m; renderMyProfile(); });
        });
        break;
      case "profile-save": {
        var nm = $("[data-testid='edit-name']").value;
        var ph = $("[data-testid='edit-phrase']").value;
        Drive.updateProfile(ME.email, { name: nm, phrase: ph }).then(function (m) {
          ME = m; DIR[ME.email] = m;
          toast(t("profileSaved"));
          renderMyProfile();
        });
        break;
      }
      case "privacy-set": {
        var key = el.getAttribute("data-key");
        var val = el.getAttribute("data-value");
        var priv = JSON.parse(JSON.stringify(ME.privacy || {}));
        priv[key] = val;
        Drive.updatePrivacy(ME.email, priv).then(function (m) {
          ME = m; DIR[ME.email] = m;
          toast(t("privacySaved"));
          renderMyProfile();
        });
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
          Drive.addPhotoToAlbum(ME.email, albId, dataUrl).then(function () {
            NAV.pop();
            renderAlbum(ME.email, albId);
          });
        });
        break;
      }
      case "album-set-cover": {
        var albId2 = el.getAttribute("data-album-id");
        Drive.setAlbumCover(ME.email, albId2, parseInt(el.getAttribute("data-idx"), 10)).then(function () {
          NAV.pop();
          renderAlbum(ME.email, albId2);
        });
        break;
      }
      case "album-privacy-set": {
        var albId3 = el.getAttribute("data-album-id");
        var v = el.getAttribute("data-value");
        Drive.setAlbumPrivacy(ME.email, albId3, v === "inherit" ? null : v).then(function () {
          NAV.pop();
          renderAlbum(ME.email, albId3);
        });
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
        });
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
      case "signout":
        Drive.signOut().then(function () { location.reload(); });
        break;
    }
  });
  $("#btn-search").addEventListener("click", function () { if (ME) renderSearch(); });
  $("#btn-bell").addEventListener("click", function () { if (ME) renderNotifications(); });
  $("#btn-signin").addEventListener("click", function () {
    if (window.JS_IS_DEMO) { showIdentities(); return; }
    googleSignInFlow();
  });

  /* ---------------- arranque ----------------
   * Sesión persistente (decisión de batería): si hay sesión guardada,
   * la app entra directa al feed. Si hay cuenta de Google pero falta
   * el registro de miembro, se abre el registro precargado. */
  applyTheme(currentTheme());
  applyStatic();
  Drive.getSession().then(function (m) {
    if (m) { ME = m; enterApp(); return null; }
    return Drive.restoreGoogleSession().then(function () {
      return Drive.getSession();
    }).then(function (m2) {
      if (m2) { ME = m2; enterApp(); return; }
      var prof = Drive.getGoogleProfile ? Drive.getGoogleProfile() : null;
      if (prof) openRegistration(prof);
    });
  }).catch(function () {});
})();
