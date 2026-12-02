/* Jared's Scrolling — capa de datos «DriveAdapter».
 *
 * La app SOLO habla con esta interfaz. Hay dos implementaciones:
 *
 *  (a) MockDrive — datos de demostración guardados en el propio aparato
 *      (localStorage). Reproduce fielmente el modelo de datos de Drive
 *      descrito en ESPECIFICACION.md: directorio de miembros, solicitudes,
 *      carpeta por miembro con perfil, publicaciones, álbumes y mensajes.
 *
 *  (b) GoogleDriveAdapter — código real contra la Drive API v3. Se activa
 *      SOLO si config.js trae GOOGLE_CLIENT_ID y NETWORK_ROOT_FOLDER_ID.
 *      El token de acceso lo aporta el flujo nativo de «Entrar con
 *      Google» (OAuth 2.0 + PKCE vía ASWebAuthenticationSession en la
 *      carcasa; v0.2) a través de window.__NativeBridge. La PUERTA es
 *      real entera: sign-in, sesión persistente y el registro de
 *      miembros en directory/members.json. Desde la v0.4, TODA la
 *      orquestación (directorio, amigos, posts, comentarios, mensajes,
 *      álbumes, historias, avisos, admin) es real también: corre por
 *      el PORTERO (gatekeeper/Code.gs v2), porque el token de un
 *      miembro no puede ver ni la raíz ni el espacio de otro.
 *
 * Modelo (resumen; detalle en ESPECIFICACION.md):
 *   carpeta raíz de la red (del admin)
 *     directory/members.json · directory/requests/<id>.json
 *     members/<miembro>/profile.json
 *     members/<miembro>/posts/<postId>/post.json (+ photo.jpg)
 *     members/<miembro>/albums/<albumId>/album.json (+ fotos)
 *     members/<miembro>/friends.json · messages/…
 * El feed de un miembro = sus publicaciones + las de sus AMIGOS.
 */
(function () {
  "use strict";

  /* ---------- utilidades de imágenes de ejemplo (SVG en data URI) ------- */
  function svgURI(svg) { return "data:image/svg+xml;utf8," + encodeURIComponent(svg); }
  function avatarURI(initials, hue) {
    return svgURI(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">' +
      '<rect width="200" height="200" fill="hsl(' + hue + ',42%,30%)"/>' +
      '<circle cx="100" cy="100" r="86" fill="hsl(' + hue + ',48%,38%)"/>' +
      '<text x="100" y="118" font-family="Arial,sans-serif" font-size="64" font-weight="bold" fill="#eef2f5" text-anchor="middle">' +
      initials + "</text></svg>");
  }
  function photoURI(hueA, hueB, emoji, w, h) {
    w = w || 800; h = h || 600;
    return svgURI(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="hsl(' + hueA + ',55%,62%)"/>' +
      '<stop offset="1" stop-color="hsl(' + hueB + ',55%,34%)"/></linearGradient></defs>' +
      '<rect width="' + w + '" height="' + h + '" fill="url(#g)"/>' +
      '<circle cx="' + (w * 0.78) + '" cy="' + (h * 0.24) + '" r="' + (h * 0.11) + '" fill="rgba(255,244,200,0.9)"/>' +
      '<path d="M0 ' + (h * 0.78) + ' Q ' + (w * 0.3) + ' ' + (h * 0.55) + ' ' + (w * 0.62) + ' ' + (h * 0.76) +
      ' T ' + w + ' ' + (h * 0.72) + ' V ' + h + ' H 0 Z" fill="hsl(' + hueB + ',40%,24%)" opacity="0.85"/>' +
      '<text x="' + (w / 2) + '" y="' + (h * 0.52) + '" font-size="' + (h * 0.34) + '" text-anchor="middle">' +
      emoji + "</text></svg>");
  }
  function uid(p) { return p + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  /* SHA-256 síncrono en JS puro. Lo usan el Mock (contraseña de la
   * red simulada) y la bóveda simulada del demo. En PRODUCCIÓN el
   * hash de la contraseña vive en el portero (Utilities.computeDigest)
   * y el del PIN en el Keychain nativo: esto es solo el doble local. */
  function sha256Hex(input) {
    var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
             0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
             0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
             0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
             0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
             0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
             0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
             0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    var str = unescape(encodeURIComponent(String(input)));
    var bytes = [];
    for (var i = 0; i < str.length; i++) bytes.push(str.charCodeAt(i) & 0xff);
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    bytes.push(0, 0, 0, 0, (bitLen >>> 24) & 0xff, (bitLen >>> 16) & 0xff, (bitLen >>> 8) & 0xff, bitLen & 0xff);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64), t, block;
    for (block = 0; block < bytes.length; block += 64) {
      for (t = 0; t < 16; t++) {
        w[t] = (bytes[block + t * 4] << 24) | (bytes[block + t * 4 + 1] << 16) |
               (bytes[block + t * 4 + 2] << 8) | bytes[block + t * 4 + 3];
      }
      for (t = 16; t < 64; t++) {
        var s0 = rr(w[t - 15], 7) ^ rr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = rr(w[t - 2], 17) ^ rr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (h + S1 + ch + K[t] + w[t]) | 0;
        var S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + temp1) | 0; d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(function (x) { return ("0000000" + (x >>> 0).toString(16)).slice(-8); }).join("");
  }
  function saltHex() {
    var s = "";
    for (var i = 0; i < 16; i++) s += "0123456789abcdef"[Math.floor(Math.random() * 16)];
    return s + Date.now().toString(16);
  }

  /* ===================== puente con la carcasa nativa ==================
   * JS → nativo: window.webkit.messageHandlers.bridge.postMessage(
   *   {action, requestId, ...}) — el mismo canal «bridge» de siempre.
   * Nativo → JS: la carcasa llama window.__nativeDispatch(requestId,
   *   base64delJSON) y la promesa correspondiente se resuelve con el
   *   objeto ya parseado. En un navegador sin carcasa (o en la suite,
   *   que inyecta un puente falso) available() dice si hay puente. */
  window.__NativeBridge = (function () {
    var seq = 0;
    var pending = {};
    window.__nativeDispatch = function (id, b64) {
      var p = pending[id];
      if (!p) return;
      delete pending[id];
      try { p.resolve(JSON.parse(decodeURIComponent(escape(atob(b64))))); }
      catch (e) { p.reject(e); }
    };
    function handler() {
      return (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.bridge) || null;
    }
    return {
      available: function () { return !!handler(); },
      call: function (action, extra) {
        return new Promise(function (resolve, reject) {
          var h = handler();
          if (!h) { reject(new Error("NATIVE_BRIDGE_UNAVAILABLE")); return; }
          var id = "nb" + (++seq) + "_" + Date.now().toString(36);
          pending[id] = { resolve: resolve, reject: reject };
          var msg = { action: action, requestId: id };
          if (extra) Object.keys(extra).forEach(function (k) { msg[k] = extra[k]; });
          h.postMessage(msg);
        });
      }
    };
  })();

  /* ================= v0.9: streaming de video (jsstream) ==============
   * En la carcasa iOS, ViewController registra un WKURLSchemeHandler
   * para el esquema «jsstream» e inyecta window.__JS_STREAM__ = true a
   * document start (WKUserScript). Con la bandera activa, un VIDEO se
   * resuelve SIN fetch ni Blob: la URL jsstream://file/<fileId> la
   * sirve el nativo desde Drive con Authorization y Range, en
   * streaming progresivo. Sin bandera (Chrome de escritorio, suites)
   * todo sigue por el camino Blob de siempre. Si un <video> jsstream
   * falla al reproducirse, la vista (app.js) marca el fileId aquí con
   * disableStreaming y reintenta UNA vez por fetchDriveFile: la marca
   * hace que resolveMediaSrc no vuelva a entregar la URL de streaming
   * para ese archivo (sin bucles). Las FOTOS nunca van por streaming. */
  var _streamOff = {};
  function streamUrlFor(media) {
    if (!media || media.kind !== "video" || !media.fileId) return null;
    if (!window.__JS_STREAM__) return null;
    if (_streamOff[media.fileId]) return null;
    return "jsstream://file/" + encodeURIComponent(media.fileId);
  }

  /* ================= v0.9.4: datos propios en MI documento =========
   * Cosas que son SOLO mías y viven en mi propio registro de
   * miembro (nadie más las escribe; las reglas ya dejan a cada quien
   * escribir su documento): mi fecha de nacimiento (cumpleaños), mis
   * posts guardados, mis listas de chats (fijados/archivados), mis
   * votos en encuestas (un voto por miembro y post, por construcción:
   * la clave es el post) y — build 15 — mi lista de MEJORES AMIGOS
   * (closeFriends): la regla de lectura de historias la lee de mi
   * documento para aplicar la audiencia 'close' en el servidor.
   * Forma canónica con valores por defecto. */
  function emptyExtras() {
    return { birthdate: null, savedPosts: [], chatLists: { pinned: [], archived: [] }, pollVotes: {}, closeFriends: [] };
  }
  function extrasFrom(src) {
    var ex = emptyExtras();
    if (!src) return ex;
    if (typeof src.birthdate === "string" && src.birthdate) ex.birthdate = src.birthdate;
    if (Array.isArray(src.savedPosts)) {
      ex.savedPosts = src.savedPosts.filter(function (x) { return typeof x === "string"; });
    }
    if (src.chatLists) {
      if (Array.isArray(src.chatLists.pinned)) {
        ex.chatLists.pinned = src.chatLists.pinned.filter(function (x) { return typeof x === "string"; });
      }
      if (Array.isArray(src.chatLists.archived)) {
        ex.chatLists.archived = src.chatLists.archived.filter(function (x) { return typeof x === "string"; });
      }
    }
    if (src.pollVotes && typeof src.pollVotes === "object") {
      Object.keys(src.pollVotes).forEach(function (k) {
        var v = src.pollVotes[k];
        if (typeof v === "number" && v >= 0 && v < 16) ex.pollVotes[k] = v;
      });
    }
    if (Array.isArray(src.closeFriends)) {
      ex.closeFriends = src.closeFriends.filter(function (x) { return typeof x === "string"; });
    }
    return ex;
  }
  /* Alterna `email` en el mapa de reacciones {emoji: [correos]}
   * (la forma de posts, reels y — build 15 — mensajes). Devuelve
   * un mapa NUEVO; el llamante decide qué hacer con el anterior. */
  function toggledReactions(reactions, email, emoji) {
    var out = {};
    Object.keys(reactions || {}).forEach(function (k) {
      out[k] = (reactions[k] || []).slice();
    });
    out[emoji] = out[emoji] || [];
    var i = out[emoji].indexOf(email);
    if (i < 0) out[emoji].push(email); else out[emoji].splice(i, 1);
    if (!out[emoji].length) delete out[emoji];
    return out;
  }
  /* Encuesta válida de un post: 2–4 opciones con texto. Devuelve la
   * forma a guardar o null si no hay encuesta que valga. */
  function cleanPoll(data) {
    if (!data || !Array.isArray(data.options)) return null;
    var opts = data.options.map(function (o) { return String(o || "").trim(); }).filter(Boolean);
    if (opts.length < 2 || opts.length > 4) return null;
    return { options: opts };
  }

  /* ============================ MockDrive ============================== */
  var LS_NET = "js_network_v1";
  var LS_SESSION = "js_session";

  function seedState() {
    var now = Date.now(), H = 3600e3, D = 24 * H;
    var M = {};
    function member(email, name, lastName, username, birthdate, phrase, initials, hue, daysAgo) {
      M[email] = { email: email, name: name, lastName: lastName, username: username,
                   birthdate: birthdate,
                   phrase: phrase, photo: avatarURI(initials, hue),
                   since: now - daysAgo * D, expelled: false,
                   /* v0.7 (SOLO demo): contraseña de la red de ejemplo
                    * «demo1234» para poder ejercer la entrada por
                    * contraseña; hash con sal, nunca en claro. */
                   pwSalt: "demo", pwHash: sha256Hex("demo::demo1234"),
                   /* Privacidad por usuario (ver ESPECIFICACION.md §4):
                    * posts/albums: 'friends' | 'network'
                    * friendsList:  'friends' | 'network' | 'onlyme'
                    * requests:     'all' | 'none' (pausar solicitudes)
                    * emailVis:     'nobody' | 'friends' | 'network' */
                   privacy: { posts: "friends", albums: "friends", friendsList: "friends", requests: "all", emailVis: "nobody", presenceVis: "friends" } };
    }
    member("jacoberis@gmail.com", "Erislandy", "Guerra", "erislandy", "1988-03-14", "Papá de Jared. Aquí mando yo 😄", "E", 262, 60);
    member("jared@demo.local", "Jared", "Guerra", "jared", "2017-06-22", "Me encanta el béisbol ⚾", "J", 205, 58);
    member("maria@demo.local", "María", "Pérez", "maria", "1990-11-05", "Fotógrafa de la familia 📷", "M", 330, 55);
    member("carlos@demo.local", "Carlos", "Ruiz", "carlos", "1985-01-30", "Siempre listo para el asado 🔥", "C", 20, 40);
    member("sofia@demo.local", "Sofía", "Luna", "sofia", "1995-08-19", "Nueva en la red 👋", "S", 275, 6);
    member("pedro@demo.local", "Pedro", "Mora", "pedro", "1992-12-01", "El primo lejano", "P", 95, 30);

    var posts = [
      { id: "post_jared_1", author: "jared@demo.local",
        text: "Tarde de parque con papá. ¡La pasamos genial!",
        photos: [photoURI(95, 140, "⚾")], ts: now - 2 * H,
        likes: ["maria@demo.local"], reactions: { "❤️": ["jacoberis@gmail.com"] },
        comments: [{ id: "c1", author: "maria@demo.local", text: "¡Qué bonita foto!", photo: null, parentId: null, ts: now - 1.5 * H },
                   { id: "c1r", author: "jared@demo.local", text: "¡Gracias, tía María!", photo: null, parentId: "c1", ts: now - 1.4 * H }],
        deleted: false },
      { id: "post_maria_1", author: "maria@demo.local",
        text: "Atardecer de ayer en la playa. Sin filtros.",
        photos: [photoURI(28, 265, "🌅")], location: "Miami Beach", ts: now - 5 * H,
        likes: ["jared@demo.local", "carlos@demo.local"], reactions: { "😮": ["jared@demo.local"] },
        comments: [], deleted: false },
      { id: "post_carlos_1", author: "carlos@demo.local",
        text: "Este domingo hay asado en casa. Confirmen por aquí.",
        photos: [], ts: now - 26 * H,
        likes: [], reactions: {}, comments: [{ id: "c2", author: "jacoberis@gmail.com", text: "Yo llevo las sodas.", photo: null, parentId: null, ts: now - 25 * H }],
        deleted: false },
      { id: "post_eris_1", author: "jacoberis@gmail.com",
        text: "Bienvenidos a nuestra red. Aquí solo amigos cercanos.",
        photos: [photoURI(262, 210, "🏠")], ts: now - 2 * D,
        likes: ["jared@demo.local", "maria@demo.local", "carlos@demo.local"], reactions: { "👍": ["maria@demo.local"] },
        comments: [], deleted: false },
      { id: "post_sofia_1", author: "sofia@demo.local",
        text: "¡Les presento a mi nuevo perrito, Rocky!",
        photos: [photoURI(35, 80, "🐶")], ts: now - 3 * H,
        likes: [], reactions: {}, comments: [], deleted: false },
      { id: "post_pedro_1", author: "pedro@demo.local",
        text: "Saludos a todos desde Tampa.",
        photos: [], ts: now - 3 * D,
        likes: [], reactions: {}, comments: [], deleted: false }
    ];

    /* Álbum: { privacy: null|'friends'|'network' } — null = hereda el
     * ajuste global del perfil. Foto: { src, privacy } con la misma
     * regla (null = hereda la privacidad efectiva del álbum). */
    function aph(src) { return { src: src, privacy: null }; }
    var albums = {
      "jacoberis@gmail.com": [
        { id: "alb_eris_1", name: "Recuerdos", coverIndex: 0, privacy: null,
          photos: [aph(photoURI(262, 210, "🏠")), aph(photoURI(160, 200, "🎄"))] }
      ],
      "jared@demo.local": [
        { id: "alb_jared_1", name: "Familia", coverIndex: 0, privacy: null,
          photos: [aph(photoURI(95, 140, "⚾")), aph(photoURI(45, 90, "🎂")), aph(photoURI(200, 230, "🏖️"))] },
        { id: "alb_jared_2", name: "Playas", coverIndex: 1, privacy: null,
          photos: [aph(photoURI(190, 220, "🌊")), aph(photoURI(28, 265, "🌅"))] }
      ],
      "sofia@demo.local": [
        { id: "alb_sofia_1", name: "Mi perrito", coverIndex: 0, privacy: null,
          photos: [aph(photoURI(35, 80, "🐶")), aph(photoURI(120, 160, "🦴"))] }
      ],
      "maria@demo.local": [], "carlos@demo.local": [], "pedro@demo.local": []
    };

    return {
      members: M,
      friendships: [
        ["jacoberis@gmail.com", "jared@demo.local"],
        ["jacoberis@gmail.com", "maria@demo.local"],
        ["jacoberis@gmail.com", "carlos@demo.local"],
        ["jared@demo.local", "maria@demo.local"]
      ],
      requests: [
        { id: "req_pedro_1", from: "pedro@demo.local", to: "jacoberis@gmail.com", status: "pending", ts: now - 5 * H }
      ],
      posts: posts,
      messages: [
        { id: "m1", from: "jared@demo.local", to: "jacoberis@gmail.com", text: "Papá, ¿viste mi foto del parque?", ts: now - 1.8 * H },
        { id: "m2", from: "jacoberis@gmail.com", to: "jared@demo.local", text: "¡Claro! Salió buenísima.", ts: now - 1.7 * H },
        { id: "m3", from: "maria@demo.local", to: "jacoberis@gmail.com", text: "Te mandé la foto del atardecer 🌅", ts: now - 4.5 * H }
      ],
      albums: albums,
      /* Avisos internos por miembro (Batería 2 §F): el portero real
       * los alimenta igual en members/<correo>/notifications.json. */
      notifications: {},
      /* Historias: desaparecen a las 24 h (la capa filtra por ts). */
      stories: [
        { id: "story_jared_1", author: "jared@demo.local", photo: photoURI(45, 90, "🎂"), ts: now - 1 * H },
        { id: "story_sofia_1", author: "sofia@demo.local", photo: photoURI(120, 160, "🦴"), ts: now - 2 * H }
      ]
    };
  }

  function MockDrive() { this._load(); }
  MockDrive.prototype._load = function () {
    var raw = null;
    try { raw = localStorage.getItem(LS_NET); } catch (e) {}
    this.state = raw ? JSON.parse(raw) : seedState();
    this.state.notifications = this.state.notifications || {};
    if (!raw) this._save();
  };
  MockDrive.prototype._save = function () {
    try { localStorage.setItem(LS_NET, JSON.stringify(this.state)); } catch (e) {}
  };
  MockDrive.prototype._friendsOf = function (email) {
    var out = [];
    this.state.friendships.forEach(function (pair) {
      if (pair[0] === email) out.push(pair[1]);
      if (pair[1] === email) out.push(pair[0]);
    });
    return out;
  };
  /* Aviso interno (paridad con el portero real): se añade a la lista
   * del destinatario; tope de 100, como en producción. */
  MockDrive.prototype._notify = function (email, evt) {
    if (!this.state.members[email]) return;
    var list = this.state.notifications[email] = this.state.notifications[email] || [];
    list.push({ id: uid("n"), type: evt.type, from: evt.from, postId: evt.postId || null,
                text: evt.text || "", ts: Date.now(), read: false });
    if (list.length > 100) this.state.notifications[email] = list.slice(list.length - 100);
  };
  MockDrive.prototype.getNotifications = function (me) {
    var prefs = (this.state.members[me] && this.state.members[me].notifPrefs) || {};
    var list = (this.state.notifications[me] || []).slice()
      .filter(function (n) {
        var key = NOTIF_TYPE_PREF[n.type];
        return !key || prefs[key] !== false;
      })
      .sort(function (a, b) { return b.ts - a.ts; });
    var unread = list.filter(function (n) { return !n.read; }).length;
    return Promise.resolve({ notifications: JSON.parse(JSON.stringify(list)), unread: unread });
  };
  MockDrive.prototype.markNotificationsRead = function (me) {
    (this.state.notifications[me] || []).forEach(function (n) { n.read = true; });
    this._save();
    return Promise.resolve(true);
  };
  MockDrive.prototype._publicMember = function (m) {
    return { email: m.email, name: m.name, lastName: m.lastName || "", username: m.username || "",
             phrase: m.phrase, photo: m.photo, cover: m.cover || null, since: m.since,
             expelled: !!m.expelled,
             notifPrefs: JSON.parse(JSON.stringify(m.notifPrefs || { messages: true, calls: true, friendPosts: true, requests: true, likesComments: true, adminAnnouncements: true })),
             chatPrefs: JSON.parse(JSON.stringify(m.chatPrefs || { readReceipts: true, ringtone: true })),
             privacy: JSON.parse(JSON.stringify(m.privacy || { posts: "friends", albums: "friends", friendsList: "friends", requests: "all", emailVis: "nobody", presenceVis: "friends" })),
             /* v0.7: SOLO el dato de si hay contraseña fijada; el
              * hash y la sal jamás salen del registro interno. */
             hasPassword: !!m.pwHash };
  };
  /* ¿Puede `me` ver la sección `section` del perfil de `owner`?
   * El dueño y el admin siempre; un amigo ve lo puesto en 'friends' o
   * 'network'; un no-amigo solo lo puesto en 'network'; la lista de
   * amigos en 'onlyme' no la ve ni un amigo. */
  MockDrive.prototype._canSee = function (me, owner, section) {
    if (me === owner) return true;
    if (me === window.JS_CONFIG.ADMIN_EMAIL) return true;
    var m = this.state.members[owner];
    if (!m) return false;
    var priv = m.privacy || {};
    var setting = priv[section] || "friends";
    return this._settingAllows(me, owner, setting);
  };
  /* ¿El ajuste concreto `setting` deja ver a `me` algo de `owner`?
   * 'network' → cualquier miembro; 'onlyme'/'nobody' → nadie más;
   * 'friends' → solo amigos. (Dueño y admin se resuelven antes.) */
  MockDrive.prototype._settingAllows = function (me, owner, setting) {
    if (me === owner) return true;
    if (me === window.JS_CONFIG.ADMIN_EMAIL) return true;
    if (setting === "network") return true;
    if (setting === "onlyme" || setting === "nobody") return false;
    return this._friendsOf(owner).indexOf(me) >= 0; // 'friends'
  };

  /* sesión */
  MockDrive.prototype.getSession = function () {
    var s = null;
    try { s = localStorage.getItem(LS_SESSION); } catch (e) {}
    if (s && this.state.members[s] && !this.state.members[s].expelled) return Promise.resolve(this._publicMember(this.state.members[s]));
    return Promise.resolve(null);
  };
  MockDrive.prototype.demoIdentities = function () {
    var self = this;
    return Promise.resolve(Object.keys(this.state.members)
      .filter(function (e) { return !self.state.members[e].expelled; })
      .map(function (e) { return self._publicMember(self.state.members[e]); }));
  };
  MockDrive.prototype.signInDemo = function (email) {
    var m = this.state.members[email];
    if (!m || m.expelled) return Promise.reject(new Error("IDENTITY_NOT_FOUND"));
    try { localStorage.setItem(LS_SESSION, email); } catch (e) {}
    return Promise.resolve(this._publicMember(m));
  };
  MockDrive.prototype.signOut = function () {
    try { localStorage.removeItem(LS_SESSION); } catch (e) {}
    return Promise.resolve(true);
  };
  /* En el demo no hay Google: la entrada es por identidades de ejemplo
   * (signInDemo). Estos tres métodos completan la interfaz común. */
  MockDrive.prototype.googleSignIn = function () { return Promise.reject(new Error("USE_DEMO_IDENTITIES")); };
  MockDrive.prototype.restoreGoogleSession = function () { return Promise.resolve(null); };
  MockDrive.prototype.getGoogleProfile = function () { return null; };
  /* ================= v0.7 (Mock): contraseña, rescate y bóveda =========
   * Espejo local del contrato del portero v5 y del puente nativo:
   * la contraseña se guarda SOLO como hash con sal; el rescate genera
   * un código de un solo uso que el demo «envía» guardándolo en
   * state.rescueMail (la suite lo lee como si fuera el correo); la
   * bóveda simulada vive en localStorage aparte, con el MISMO
   * contrato que las acciones vault* del cascarón Swift. */
  MockDrive.prototype._findByLogin = function (id) {
    id = String(id || "").trim().toLowerCase().replace(/^@+/, "");
    var keys = Object.keys(this.state.members);
    for (var i = 0; i < keys.length; i++) {
      var m = this.state.members[keys[i]];
      if (m.email === id || (m.username || "") === id) return m;
    }
    return null;
  };
  MockDrive.prototype.setPassword = function (me, password) {
    var m = this.state.members[me];
    if (!m || m.expelled) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    if (String(password || "").length < 6) return Promise.reject(new Error("PASSWORD_TOO_SHORT"));
    m.pwSalt = saltHex();
    m.pwHash = sha256Hex(m.pwSalt + "::" + String(password));
    m.pwFails = 0; delete m.pwLockUntil;
    this._save();
    return Promise.resolve(this._publicMember(m));
  };
  MockDrive.prototype.loginWithPassword = function (id, password) {
    var m = this._findByLogin(id);
    if (!m || m.expelled) return Promise.reject(new Error("INVALID_CREDENTIALS"));
    if (!m.pwHash) return Promise.reject(new Error("NO_PASSWORD_SET"));
    if (m.pwLockUntil && Date.now() < m.pwLockUntil) return Promise.reject(new Error("TOO_MANY_ATTEMPTS"));
    if (sha256Hex(m.pwSalt + "::" + String(password || "")) !== m.pwHash) {
      m.pwFails = (m.pwFails || 0) + 1;
      if (m.pwFails >= 8) { m.pwLockUntil = Date.now() + 10 * 60 * 1000; m.pwFails = 0; }
      this._save();
      return Promise.reject(new Error("INVALID_CREDENTIALS"));
    }
    m.pwFails = 0; delete m.pwLockUntil;
    this._save();
    try { localStorage.setItem(LS_SESSION, m.email); } catch (e) {}
    return Promise.resolve(this._publicMember(m));
  };
  MockDrive.prototype.requestRescue = function (email) {
    var m = this.state.members[String(email || "").toLowerCase()];
    if (!m || m.expelled) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    var code = String(Math.floor(100000 + Math.random() * 900000));
    m.rescueSalt = saltHex();
    m.rescueHash = sha256Hex(m.rescueSalt + "::" + code);
    m.rescueExp = Date.now() + 15 * 60 * 1000;
    this.state.rescueMail = { to: m.email, code: code, ts: Date.now() };
    this._save();
    return Promise.resolve(true);
  };
  MockDrive.prototype.resetCredentials = function (email, code, newPassword) {
    var m = this.state.members[String(email || "").toLowerCase()];
    if (!m || m.expelled) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    if (String(newPassword || "").length < 6) return Promise.reject(new Error("PASSWORD_TOO_SHORT"));
    if (!m.rescueHash || !m.rescueExp || Date.now() > m.rescueExp) return Promise.reject(new Error("RESCUE_EXPIRED"));
    if (sha256Hex(m.rescueSalt + "::" + String(code || "")) !== m.rescueHash) {
      return Promise.reject(new Error("RESCUE_CODE_INVALID"));
    }
    delete m.rescueHash; delete m.rescueSalt; delete m.rescueExp;
    return this.setPassword(m.email, newPassword);
  };
  /* Bóveda simulada (demo): mismo contrato que el puente nativo. */
  var LS_VAULT_SIM = "js_vault_sim_v1";
  MockDrive.prototype._vaultLoad = function () {
    try { return JSON.parse(localStorage.getItem(LS_VAULT_SIM) || "{}") || {}; } catch (e) { return {}; }
  };
  MockDrive.prototype._vaultSave = function (v) {
    try { localStorage.setItem(LS_VAULT_SIM, JSON.stringify(v)); } catch (e) {}
  };
  MockDrive.prototype.vaultStatus = function () {
    var v = this._vaultLoad();
    return Promise.resolve({ available: true, hasPin: !!v.pin, pinLength: v.pin ? v.pin.len : 0,
      faceId: !!v.faceId, hasRemembered: !!v.remembered,
      autoEnter: !!(v.remembered && v.remembered.auto) });
  };
  MockDrive.prototype.vaultSetPin = function (pin) {
    pin = String(pin || "");
    if (!/^(\d{4}|\d{6})$/.test(pin)) return Promise.resolve({ ok: false, error: "PIN_INVALID" });
    var v = this._vaultLoad();
    var salt = saltHex();
    v.pin = { salt: salt, hash: sha256Hex(salt + "::" + pin), len: pin.length };
    v.pinFails = 0;
    this._vaultSave(v);
    return Promise.resolve({ ok: true });
  };
  MockDrive.prototype.vaultVerifyPin = function (pin) {
    var v = this._vaultLoad();
    if (!v.pin) return Promise.resolve({ ok: false, error: "NO_PIN" });
    if ((v.pinFails || 0) >= 5) return Promise.resolve({ ok: false, locked: true, attemptsLeft: 0 });
    if (sha256Hex(v.pin.salt + "::" + String(pin || "")) === v.pin.hash) {
      v.pinFails = 0; this._vaultSave(v);
      return Promise.resolve({ ok: true });
    }
    v.pinFails = (v.pinFails || 0) + 1;
    this._vaultSave(v);
    var left = 5 - v.pinFails;
    return Promise.resolve({ ok: false, attemptsLeft: left, locked: left <= 0 });
  };
  MockDrive.prototype.vaultClearPin = function () {
    var v = this._vaultLoad();
    delete v.pin; delete v.pinFails;
    this._vaultSave(v);
    return Promise.resolve({ ok: true });
  };
  MockDrive.prototype.vaultSetFaceId = function (enabled) {
    var v = this._vaultLoad();
    v.faceId = !!enabled;
    this._vaultSave(v);
    return Promise.resolve({ ok: true });
  };
  MockDrive.prototype.vaultUnlockFaceId = function () {
    var v = this._vaultLoad();
    if (!v.faceId) return Promise.resolve({ ok: false, error: "FACEID_NOT_ENABLED" });
    if (typeof window !== "undefined" && window.__mockFaceIdFail) {
      return Promise.resolve({ ok: false, error: window.__mockFaceIdFail });
    }
    return Promise.resolve({ ok: true });
  };
  MockDrive.prototype.vaultSetRemembered = function (username, password, auto) {
    var v = this._vaultLoad();
    v.remembered = { username: String(username || ""), password: String(password || ""), auto: !!auto };
    this._vaultSave(v);
    return Promise.resolve({ ok: true });
  };
  MockDrive.prototype.vaultGetRemembered = function () {
    var v = this._vaultLoad();
    if (!v.remembered) return Promise.resolve({ ok: false, error: "NONE" });
    return Promise.resolve({ ok: true, username: v.remembered.username,
      password: v.remembered.password, auto: !!v.remembered.auto });
  };
  MockDrive.prototype.vaultClearRemembered = function () {
    var v = this._vaultLoad();
    delete v.remembered;
    this._vaultSave(v);
    return Promise.resolve({ ok: true });
  };
  MockDrive.prototype.vaultClearAll = function () {
    try { localStorage.removeItem(LS_VAULT_SIM); } catch (e) {}
    return Promise.resolve({ ok: true });
  };

  /* Registro abierto (Batería 2 nº 1/3/6): nombre, apellido, fecha de
   * nacimiento, correo Gmail, @usuario único y foto de perfil
   * OBLIGATORIA. Sin restricción de edad (nº 2): la fecha se guarda,
   * no bloquea. En el modo real, el correo llega verificado de la
   * cuenta de Google y el resto se recoge en este mismo formulario. */
  MockDrive.prototype.registerMember = function (data) {
    data = data || {};
    var first = (data.firstName || "").trim(), last = (data.lastName || "").trim();
    var email = (data.email || "").trim().toLowerCase();
    var username = (data.username || "").trim().replace(/^@+/, "").toLowerCase();
    if (!first || !last || !data.birthdate || !email || !username) {
      return Promise.reject(new Error("REQUIRED_FIELDS"));
    }
    if (!data.photo) return Promise.reject(new Error("PHOTO_REQUIRED"));
    if (!/^[a-z0-9_.]{3,24}$/.test(username)) return Promise.reject(new Error("USERNAME_INVALID"));
    if (this.state.members[email]) return Promise.reject(new Error("EMAIL_TAKEN"));
    var taken = Object.keys(this.state.members).some(function (e) {
      return (this.state.members[e].username || "") === username;
    }.bind(this));
    if (taken) return Promise.reject(new Error("USERNAME_TAKEN"));
    var m = { email: email, name: first + " " + last, lastName: last, username: username,
              birthdate: data.birthdate, phrase: "", photo: data.photo,
              since: Date.now(), expelled: false,
              privacy: { posts: "friends", albums: "friends", friendsList: "friends", requests: "all", emailVis: "nobody", presenceVis: "friends" } };
    /* v0.7: contraseña de la red fijada al unirse (hash con sal,
     * nunca en claro — mismo contrato que el portero). */
    if (data.password) {
      if (String(data.password).length < 6) return Promise.reject(new Error("PASSWORD_TOO_SHORT"));
      m.pwSalt = saltHex();
      m.pwHash = sha256Hex(m.pwSalt + "::" + String(data.password));
    }
    this.state.members[email] = m;
    this.state.albums[email] = [];
    this._save();
    try { localStorage.setItem(LS_SESSION, email); } catch (e) {}
    return Promise.resolve(this._publicMember(m));
  };

  /* miembros y relaciones */
  MockDrive.prototype.getMember = function (email) {
    var m = this.state.members[email];
    return Promise.resolve(m ? this._publicMember(m) : null);
  };
  MockDrive.prototype.getDirectory = function (me) {
    var self = this, friends = this._friendsOf(me);
    var list = Object.keys(this.state.members)
      .filter(function (e) { return e !== me && !self.state.members[e].expelled && !self._blockedEither(me, e); })
      .map(function (e) {
        var rel = "none";
        if (friends.indexOf(e) >= 0) rel = "friend";
        self.state.requests.forEach(function (r) {
          if (r.status !== "pending") return;
          if (r.from === me && r.to === e) rel = "outgoing";
          if (r.from === e && r.to === me) rel = "incoming";
        });
        var pub = self._publicMember(self.state.members[e]);
        pub.relation = rel;
        return pub;
      });
    return Promise.resolve(list);
  };
  MockDrive.prototype.getFriends = function (me) {
    var self = this;
    return Promise.resolve(this._friendsOf(me)
      .filter(function (e) { return self.state.members[e] && !self.state.members[e].expelled; })
      .map(function (e) { return self._publicMember(self.state.members[e]); }));
  };
  MockDrive.prototype.sendRequest = function (from, to) {
    var target = this.state.members[to];
    if (!target || target.expelled) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    if (this._blockedEither(from, to)) return Promise.reject(new Error("BLOCKED"));
    if (target.privacy && target.privacy.requests === "none") {
      return Promise.reject(new Error("REQUESTS_PAUSED"));
    }
    this.state.requests.push({ id: uid("req"), from: from, to: to, status: "pending", ts: Date.now() });
    this._notify(to, { type: "request", from: from });
    this._save();
    return Promise.resolve(true);
  };
  MockDrive.prototype.getIncomingRequests = function (me) {
    var self = this;
    var list = this.state.requests
      .filter(function (r) { return r.to === me && r.status === "pending"; })
      .map(function (r) {
        return { id: r.id, from: r.from, ts: r.ts, member: self._publicMember(self.state.members[r.from]) };
      });
    return Promise.resolve(list);
  };
  MockDrive.prototype.respondRequest = function (me, requestId, accept) {
    var r = null;
    this.state.requests.forEach(function (x) { if (x.id === requestId) r = x; });
    if (!r || r.to !== me || r.status !== "pending") return Promise.reject(new Error("REQUEST_NOT_FOUND"));
    r.status = accept ? "accepted" : "rejected";
    if (accept) {
      this.state.friendships.push([r.from, r.to]);
      this._notify(r.from, { type: "request_accepted", from: me });
    }
    this._save();
    return Promise.resolve(true);
  };

  /* publicaciones */
  /* El feed es SOLO de amigos (y lo propio) para todos, incluido el
   * admin; el admin ve todas las publicaciones en su PANEL (getAllPosts),
   * que es donde ejerce la moderación. */
  MockDrive.prototype._visiblePosts = function (me) {
    var allowed = { }; allowed[me] = true;
    this._friendsOf(me).forEach(function (e) { allowed[e] = true; });
    return this.state.posts.filter(function (p) {
      if (p.deleted) return false;
      var author = this.state.members[p.author];
      if (!author || author.expelled) return false;
      return !!allowed[p.author];
    }.bind(this)).sort(function (a, b) { return b.ts - a.ts; });
  };
  MockDrive.prototype.getFeed = function (me) { return Promise.resolve(this._visiblePosts(me)); };
  /* Muro de un perfil: null = sección cerrada por privacidad (la app
   * pinta el candado). El feed NO cambia: sigue siendo solo de amigos. */
  MockDrive.prototype.getWall = function (me, owner) {
    if (!this._canSee(me, owner, "posts")) return Promise.resolve(null);
    return Promise.resolve(this.state.posts
      .filter(function (p) { return p.author === owner && !p.deleted; })
      .sort(function (a, b) { return b.ts - a.ts; }));
  };
  /* v0.9.4 b17: pintado al instante — la versión SÍNCRONA del muro
   * (el estado del demo ya vive en memoria; paridad con el adaptador
   * real, que sirve su caché sin esperar a la red). */
  MockDrive.prototype.getWallCached = function (me, owner) {
    if (!this._canSee(me, owner, "posts")) return null;
    return this.state.posts
      .filter(function (p) { return p.author === owner && !p.deleted; })
      .sort(function (a, b) { return b.ts - a.ts; });
  };
  MockDrive.prototype.getAllPostsCached = function () {
    return this.state.posts
      .filter(function (p) { return !p.deleted; })
      .sort(function (a, b) { return b.ts - a.ts; });
  };
  /* Lista de amigos VISIBLE desde el perfil de `owner` (null = candado). */
  MockDrive.prototype.getProfileFriends = function (me, owner) {
    if (!this._canSee(me, owner, "friendsList")) return Promise.resolve(null);
    var self = this;
    return Promise.resolve(this._friendsOf(owner)
      .filter(function (e) { return self.state.members[e] && !self.state.members[e].expelled; })
      .map(function (e) { return self._publicMember(self.state.members[e]); }));
  };
  MockDrive.prototype.getAllPosts = function () {
    return Promise.resolve(this.state.posts
      .filter(function (p) { return !p.deleted; })
      .sort(function (a, b) { return b.ts - a.ts; }));
  };
  /* Publicación (Batería 2 nº 8/9/10): hasta 4 fotos, texto opcional
   * (vale solo texto y vale solo fotos), texto máx. 500 caracteres. */
  MockDrive.prototype.createPost = function (me, data) {
    var text = data.text || "";
    var photos = (data.photos || []).filter(Boolean);
    if (text.length > 500) return Promise.reject(new Error("TEXT_TOO_LONG"));
    if (photos.length > 4) return Promise.reject(new Error("TOO_MANY_PHOTOS"));
    if (!text.trim() && !photos.length) return Promise.reject(new Error("EMPTY_POST"));
    var post = { id: uid("post"), author: me, text: text, photos: photos,
                 location: (data.location || "").trim() || null,
                 ts: Date.now(), likes: [], reactions: {}, comments: [], deleted: false, edited: false };
    /* v0.9.4: encuesta simple (2–4 opciones); el texto del post es
     * la pregunta y los votos viven en el registro de cada votante. */
    var poll = cleanPoll(data.poll);
    if (poll) post.poll = poll;
    /* v0.8 (demo): los medios se «registran» en el Drive simulado
     * del autor y el post lleva las referencias, como en real. */
    var media = photos.map(function (src) {
      return { kind: "photo", fileId: this._mockRegisterFile(me, "posts", src), owner: me };
    }.bind(this));
    if (data.video) {
      media.push({ kind: "video", fileId: this._mockRegisterFile(me, "posts", data.video.dataUri || ""), owner: me, duration: data.video.duration || 0 });
      post.video = { duration: data.video.duration || 0, poster: data.video.poster || null };
      post.videoPoster = data.video.poster || null;
    }
    if (media.length) post.media = media;
    this.state.posts.push(post);
    var self = this;
    this._friendsOf(me).forEach(function (f) {
      self._notify(f, { type: "friend_post", from: me, postId: post.id });
    });
    this._save();
    return Promise.resolve(post);
  };
  /* Editar una publicación propia (nº 11): solo el autor; se marca
   * como editada. Las fotos no se tocan en esta edición del esqueleto. */
  MockDrive.prototype.editPost = function (me, postId, data) {
    var p = null;
    this.state.posts.forEach(function (x) { if (x.id === postId) p = x; });
    if (!p || p.deleted) return Promise.reject(new Error("POST_NOT_FOUND"));
    if (p.author !== me) return Promise.reject(new Error("NOT_ALLOWED"));
    var text = (data && data.text) || "";
    if (text.length > 500) return Promise.reject(new Error("TEXT_TOO_LONG"));
    if (!text.trim() && !(p.photos && p.photos.length)) return Promise.reject(new Error("EMPTY_POST"));
    p.text = text;
    p.edited = true;
    this._save();
    return Promise.resolve(p);
  };
  MockDrive.prototype.deletePost = function (me, postId) {
    var isAdmin = me === window.JS_CONFIG.ADMIN_EMAIL;
    var p = null;
    this.state.posts.forEach(function (x) { if (x.id === postId) p = x; });
    if (!p) return Promise.reject(new Error("POST_NOT_FOUND"));
    if (!isAdmin && p.author !== me) return Promise.reject(new Error("NOT_ALLOWED"));
    p.deleted = true;
    this._save();
    return Promise.resolve(true);
  };
  MockDrive.prototype.toggleLike = function (me, postId) {
    var p = null;
    this.state.posts.forEach(function (x) { if (x.id === postId) p = x; });
    if (!p) return Promise.reject(new Error("POST_NOT_FOUND"));
    var i = p.likes.indexOf(me);
    var added = i < 0;
    if (added) p.likes.push(me); else p.likes.splice(i, 1);
    if (added && p.author !== me) this._notify(p.author, { type: "like", from: me, postId: p.id });
    this._save();
    return Promise.resolve(p);
  };
  MockDrive.prototype.toggleReaction = function (me, postId, emoji) {
    var p = null;
    this.state.posts.forEach(function (x) { if (x.id === postId) p = x; });
    if (!p) return Promise.reject(new Error("POST_NOT_FOUND"));
    p.reactions[emoji] = p.reactions[emoji] || [];
    var i = p.reactions[emoji].indexOf(me);
    var added = i < 0;
    if (added) p.reactions[emoji].push(me); else p.reactions[emoji].splice(i, 1);
    if (!p.reactions[emoji].length) delete p.reactions[emoji];
    if (added && p.author !== me) this._notify(p.author, { type: "reaction", from: me, postId: p.id, text: emoji });
    this._save();
    return Promise.resolve(p);
  };
  /* ¿Puede `me` comentar la publicación? (Batería 3 nº 3): SOLO el
   * autor y sus amigos. Un no-amigo puede VER la publicación si la
   * privacidad lo permite, pero no comentar. */
  MockDrive.prototype._canComment = function (me, p) {
    return me === p.author || this._friendsOf(p.author).indexOf(me) >= 0;
  };
  MockDrive.prototype.canComment = function (me, postId) {
    var p = null;
    this.state.posts.forEach(function (x) { if (x.id === postId) p = x; });
    return Promise.resolve(!!p && this._canComment(me, p));
  };
  /* Comentarios CON HILO (nº 1: cada comentario puede llevar parentId)
   * y CON FOTO (nº 2: photo opcional). */
  MockDrive.prototype.addComment = function (me, postId, text, opts) {
    var p = null;
    this.state.posts.forEach(function (x) { if (x.id === postId) p = x; });
    if (!p || p.deleted) return Promise.reject(new Error("POST_NOT_FOUND"));
    if (!this._canComment(me, p)) return Promise.reject(new Error("COMMENT_NOT_ALLOWED"));
    opts = opts || {};
    var parentId = null;
    if (opts.parentId) {
      var parent = null;
      p.comments.forEach(function (c) { if (c.id === opts.parentId) parent = c; });
      if (!parent) return Promise.reject(new Error("PARENT_NOT_FOUND"));
      parentId = parent.id;
    }
    var body = (text || "").trim();
    if (!body && !opts.photo) return Promise.reject(new Error("EMPTY_COMMENT"));
    p.comments.push({ id: uid("c"), author: me, text: body, photo: opts.photo || null,
                      parentId: parentId, ts: Date.now() });
    if (p.author !== me) this._notify(p.author, { type: "comment", from: me, postId: p.id, text: body.slice(0, 80) });
    this._save();
    return Promise.resolve(p);
  };
  /* Build 18 (demo): la copia cacheada de un post, para el
   * parcheo por tarjeta de la zona de comentarios. */
  MockDrive.prototype.getPostCached = function (postId) {
    var p = null;
    this.state.posts.forEach(function (x) { if (x.id === postId) p = x; });
    return p;
  };

  /* mensajes */
  MockDrive.prototype.getConversations = function (me) {
    var last = {};
    var unread = {};
    this.state.messages.forEach(function (m) {
      var other = m.from === me ? m.to : (m.to === me ? m.from : null);
      if (!other) return;
      if (!last[other] || last[other].ts < m.ts) last[other] = m;
      if (m.to === me && !m.seen) unread[other] = (unread[other] || 0) + 1;
    });
    var self = this;
    var list = Object.keys(last).map(function (other) {
      return { with: other, member: self._publicMember(self.state.members[other]),
               last: last[other], unread: unread[other] || 0 };
    }).sort(function (a, b) { return b.last.ts - a.last.ts; });
    return Promise.resolve(list);
  };
  MockDrive.prototype.getMessages = function (me, other) {
    var changed = false;
    var list = this.state.messages
      .filter(function (m) {
        return (m.from === me && m.to === other) || (m.from === other && m.to === me);
      })
      .sort(function (a, b) { return a.ts - b.ts; });
    /* «Visto» (nº 30): al abrir la conversación, los suyos dirigidos
     * a mí quedan marcados, como hace el portero real. */
    list.forEach(function (m) { if (m.to === me && !m.seen) { m.seen = true; changed = true; } });
    if (changed) this._save();
    return Promise.resolve(list);
  };
  /* Mensajes de texto, con foto, con nota de voz o con registro de
   * llamada (opts.photo / opts.audio / opts.call; paridad con el
   * adaptador real). Con bloqueo entre ambos, no pasan. */
  MockDrive.prototype.sendMessage = function (me, to, text, opts) {
    opts = opts || {};
    if (this._blockedEither(me, to)) return Promise.reject(new Error("BLOCKED"));
    var msg = { id: uid("m"), from: me, to: to, text: text || "", ts: Date.now(),
                photo: opts.photo || null, audio: opts.audio || null,
                call: opts.call || null, seen: false,
                /* v0.9.4: cita al responder (campo extra del mensaje;
                 * la regla de creación no restringe campos). */
                quote: opts.quote || null };
    /* v0.8 (demo): el adjunto vive en Mensajes/<destinatario> del
     * Drive simulado del remitente; el mensaje lleva la referencia. */
    if (opts.video) {
      msg.media = { kind: "video", fileId: this._mockRegisterFile(me, "msg", opts.video.dataUri || "", to), owner: me, duration: opts.video.duration || 0 };
      msg.photo = opts.video.poster || null;
    } else if (opts.photo) {
      msg.media = { kind: "photo", fileId: this._mockRegisterFile(me, "msg", opts.photo, to), owner: me };
    }
    this.state.messages.push(msg);
    if (!opts.call) this._notify(to, { type: "message", from: me, text: (text || "").slice(0, 80) });
    this._save();
    return Promise.resolve(msg);
  };
  MockDrive.prototype._blockedEither = function (a, b) {
    var ma = this.state.members[a], mb = this.state.members[b];
    return !!((ma && (ma.blocked || []).indexOf(b) >= 0) ||
              (mb && (mb.blocked || []).indexOf(a) >= 0));
  };

  /* perfil */
  MockDrive.prototype.updateProfile = function (me, data) {
    var m = this.state.members[me];
    if (!m) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    if (typeof data.name === "string" && data.name.trim()) m.name = data.name.trim();
    if (typeof data.phrase === "string") m.phrase = data.phrase.trim();
    if (data.photo) m.photo = data.photo;
    if (data.cover) m.cover = data.cover;
    this._save();
    return Promise.resolve(this._publicMember(m));
  };

  /* Álbumes con privacidad POR ÁLBUM y POR FOTO (Batería 2 nº 18):
   * la privacidad efectiva de un álbum = la suya propia o, si es null,
   * el ajuste global del perfil; la de una foto = la suya o la efectiva
   * del álbum. Devuelve null si el dueño tiene álbumes pero NINGUNO es
   * visible para este visitante (la app pinta el candado). Límites
   * (nº 16/17): 20 álbumes por usuario, 500 fotos por álbum. */
  MockDrive.prototype.getAlbums = function (me, owner) {
    var m = this.state.members[owner];
    if (!m) return Promise.resolve(null);
    var globalSetting = (m.privacy && m.privacy.albums) || "friends";
    var all = this.state.albums[owner] || [];
    var self = this;
    var visible = [];
    all.forEach(function (a) {
      var effAlbum = a.privacy || globalSetting;
      if (!self._settingAllows(me, owner, effAlbum)) return;
      var photos = [];
      a.photos.forEach(function (ph, idx) {
        var effPhoto = ph.privacy || effAlbum;
        if (self._settingAllows(me, owner, effPhoto)) {
          photos.push({ src: ph.src, privacy: ph.privacy || null, idx: idx });
        }
      });
      var cover = null;
      photos.forEach(function (ph) { if (ph.idx === a.coverIndex) cover = ph.src; });
      if (!cover && photos.length) cover = photos[0].src;
      visible.push({ id: a.id, name: a.name, coverIndex: a.coverIndex, privacy: a.privacy || null,
                     photos: photos, cover: cover, totalPhotos: a.photos.length });
    });
    if (all.length && !visible.length) return Promise.resolve(null);
    return Promise.resolve(visible);
  };
  /* v0.9.4 b17: versión síncrona de getAlbums para el pintado al
   * instante (mismo cálculo, sin promesa). */
  MockDrive.prototype._albumsSync = function (me, owner) {
    var m = this.state.members[owner];
    if (!m) return null;
    var globalSetting = (m.privacy && m.privacy.albums) || "friends";
    var all = this.state.albums[owner] || [];
    var self = this;
    var visible = [];
    all.forEach(function (a) {
      var effAlbum = a.privacy || globalSetting;
      if (!self._settingAllows(me, owner, effAlbum)) return;
      var photos = [];
      a.photos.forEach(function (ph, idx) {
        var effPhoto = ph.privacy || effAlbum;
        if (self._settingAllows(me, owner, effPhoto)) {
          photos.push({ src: ph.src, privacy: ph.privacy || null, idx: idx });
        }
      });
      var cover = null;
      photos.forEach(function (ph) { if (ph.idx === a.coverIndex) cover = ph.src; });
      if (!cover && photos.length) cover = photos[0].src;
      visible.push({ id: a.id, name: a.name, coverIndex: a.coverIndex, privacy: a.privacy || null,
                     photos: photos, cover: cover, totalPhotos: a.photos.length });
    });
    if (all.length && !visible.length) return null;
    return visible;
  };
  MockDrive.prototype.getAlbumsCached = function (me, owner) {
    return this._albumsSync(me, owner);
  };
  MockDrive.prototype.createAlbum = function (me, name) {
    this.state.albums[me] = this.state.albums[me] || [];
    if (this.state.albums[me].length >= 20) return Promise.reject(new Error("ALBUM_LIMIT"));
    var album = { id: uid("alb"), name: name, coverIndex: 0, privacy: null, photos: [] };
    this.state.albums[me].push(album);
    this._save();
    return Promise.resolve({ id: album.id, name: album.name, coverIndex: 0, privacy: null, photos: [], cover: null, totalPhotos: 0 });
  };
  MockDrive.prototype._album = function (me, albumId) {
    var found = null;
    (this.state.albums[me] || []).forEach(function (a) { if (a.id === albumId) found = a; });
    return found;
  };
  MockDrive.prototype.addPhotoToAlbum = function (me, albumId, photo) {
    var a = this._album(me, albumId);
    if (!a) return Promise.reject(new Error("ALBUM_NOT_FOUND"));
    if (a.photos.length >= 500) return Promise.reject(new Error("ALBUM_FULL"));
    a.photos.push({ src: photo, privacy: null });
    this._save();
    return Promise.resolve(a.photos.length);
  };
  MockDrive.prototype.setAlbumCover = function (me, albumId, index) {
    var a = this._album(me, albumId);
    if (!a || index < 0 || index >= a.photos.length) return Promise.reject(new Error("ALBUM_NOT_FOUND"));
    a.coverIndex = index;
    this._save();
    return Promise.resolve(true);
  };
  MockDrive.prototype.setAlbumPrivacy = function (me, albumId, value) {
    var a = this._album(me, albumId);
    if (!a) return Promise.reject(new Error("ALBUM_NOT_FOUND"));
    if (value !== null && value !== "friends" && value !== "network") return Promise.reject(new Error("BAD_VALUE"));
    a.privacy = value;
    this._save();
    return Promise.resolve(true);
  };
  MockDrive.prototype.setPhotoPrivacy = function (me, albumId, index, value) {
    var a = this._album(me, albumId);
    if (!a || !a.photos[index]) return Promise.reject(new Error("PHOTO_NOT_FOUND"));
    if (value !== null && value !== "friends" && value !== "network") return Promise.reject(new Error("BAD_VALUE"));
    a.photos[index].privacy = value;
    this._save();
    return Promise.resolve(true);
  };

  /* Historias (Batería 2 nº 54): fotos que desaparecen a las 24 h.
   * Se ven las propias y las de los amigos, agrupadas por autor. */
  MockDrive.prototype._storiesGroups = function (me) {
    var cutoff = Date.now() - 24 * 3600e3;
    var allowed = {}; allowed[me] = true;
    this._friendsOf(me).forEach(function (e) { allowed[e] = true; });
    var byAuthor = {};
    var self = this;
    (this.state.stories || []).forEach(function (s) {
      if (s.ts <= cutoff || !allowed[s.author]) return;
      var author = self.state.members[s.author];
      if (!author || author.expelled) return;
      /* v0.9.4 (build 15): audiencia 'close' — solo si estoy en
       * los mejores amigos DEL AUTOR (su lista, no la mía); es el
       * espejo de la regla del servidor. El admin lo ve todo,
       * como manda su regla (isAdmin). */
      if ((s.audience || "friends") === "close" && s.author !== me &&
          me !== window.JS_CONFIG.ADMIN_EMAIL &&
          (author.closeFriends || []).indexOf(me) < 0) return;
      (byAuthor[s.author] = byAuthor[s.author] || []).push(s);
    });
    return Object.keys(byAuthor).map(function (email) {
      var items = byAuthor[email].sort(function (a, b) { return b.ts - a.ts; });
      return { email: email, items: items, latest: items[0].ts };
    }).sort(function (a, b) { return b.latest - a.latest; });
  };
  MockDrive.prototype.getStories = function (me) {
    return Promise.resolve(this._storiesGroups(me));
  };
  MockDrive.prototype.addStory = function (me, photo, opts) {
    if (!photo) return Promise.reject(new Error("PHOTO_REQUIRED"));
    var story = { id: uid("story"), author: me, photo: photo, ts: Date.now(),
                  audience: (opts && opts.audience === "close") ? "close" : "friends" };
    this.state.stories = this.state.stories || [];
    this.state.stories.push(story);
    this._save();
    return Promise.resolve(story);
  };

  /* privacidad del propio miembro (se guarda en su perfil; en Drive real
   * vivirá dentro de su profile.json, en su propio espacio) */
  MockDrive.prototype.updatePrivacy = function (me, privacy) {
    var m = this.state.members[me];
    if (!m) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    var valid = { posts: ["friends", "network"], albums: ["friends", "network"],
                  friendsList: ["friends", "network", "onlyme"], requests: ["all", "none"],
                  emailVis: ["nobody", "friends", "network"], presenceVis: ["friends", "network", "nobody"] };
    Object.keys(valid).forEach(function (k) {
      if (privacy && valid[k].indexOf(privacy[k]) >= 0) m.privacy[k] = privacy[k];
    });
    this._save();
    return Promise.resolve(this._publicMember(m));
  };

  /* administración */
  MockDrive.prototype.adminGetMembers = function (me) {
    if (me !== window.JS_CONFIG.ADMIN_EMAIL) return Promise.reject(new Error("NOT_ADMIN"));
    var self = this;
    return Promise.resolve(Object.keys(this.state.members).map(function (e) {
      return self._publicMember(self.state.members[e]);
    }));
  };
  /* v0.9.4 b17: panel admin completo (piso sin servidor). El panel
   * pinta desde estas versiones síncronas y refresca en segundo
   * plano; la lista de miembros se cachea por sesión. */
  MockDrive.prototype.adminGetMembersCached = function (me) {
    if (me !== window.JS_CONFIG.ADMIN_EMAIL) return [];
    var self = this;
    return Object.keys(this.state.members).map(function (e) {
      return self._publicMember(self.state.members[e]);
    });
  };
  /* TODAS las historias vivas de la red (moderación): sin filtro de
   * amistad ni de audiencia — el admin las ve por su regla. */
  MockDrive.prototype._allStoriesGroups = function () {
    var cutoff = Date.now() - 24 * 3600e3;
    var byAuthor = {};
    var self = this;
    (this.state.stories || []).forEach(function (s) {
      if (s.ts <= cutoff) return;
      var author = self.state.members[s.author];
      if (!author || author.expelled) return;
      (byAuthor[s.author] = byAuthor[s.author] || []).push(s);
    });
    return Object.keys(byAuthor).map(function (email) {
      var items = byAuthor[email].sort(function (a, b) { return b.ts - a.ts; });
      return { email: email, items: items, latest: items[0].ts };
    }).sort(function (a, b) { return b.latest - a.latest; });
  };
  MockDrive.prototype.adminGetStoriesCached = function (me) {
    if (me !== window.JS_CONFIG.ADMIN_EMAIL) return [];
    return this._allStoriesGroups();
  };
  MockDrive.prototype.adminGetStories = function (me) {
    if (me !== window.JS_CONFIG.ADMIN_EMAIL) return Promise.reject(new Error("NOT_ADMIN"));
    return Promise.resolve(this._allStoriesGroups());
  };
  /* TODOS los álbumes de la red, por dueño (moderación). */
  MockDrive.prototype.adminGetAlbumsCached = function (me) {
    if (me !== window.JS_CONFIG.ADMIN_EMAIL) return [];
    var self = this;
    var out = [];
    Object.keys(this.state.members).forEach(function (owner) {
      (self._albumsSync(me, owner) || []).forEach(function (a) {
        out.push({ owner: owner, album: a });
      });
    });
    return out;
  };
  MockDrive.prototype.adminGetAlbums = function (me) {
    return Promise.resolve(this.adminGetAlbumsCached(me));
  };
  MockDrive.prototype.adminDeleteStory = function (me, storyId) {
    if (me !== window.JS_CONFIG.ADMIN_EMAIL) return Promise.reject(new Error("NOT_ADMIN"));
    this.state.stories = (this.state.stories || []).filter(function (s) { return s.id !== storyId; });
    this._save();
    return Promise.resolve(true);
  };
  MockDrive.prototype.adminDeleteAlbum = function (me, owner, albumId) {
    if (me !== window.JS_CONFIG.ADMIN_EMAIL) return Promise.reject(new Error("NOT_ADMIN"));
    var list = this.state.albums[owner] || [];
    this.state.albums[owner] = list.filter(function (a) { return a.id !== albumId; });
    this._save();
    return Promise.resolve(true);
  };
  /* Expulsar (Batería 2 nº 44): se BORRA la cuenta y TODO su contenido
   * de la red (publicaciones, álbumes, historias, mensajes, amistades
   * y solicitudes). No queda ni el registro en el directorio. */
  MockDrive.prototype.adminExpel = function (me, target) {
    if (me !== window.JS_CONFIG.ADMIN_EMAIL) return Promise.reject(new Error("NOT_ADMIN"));
    if (!this.state.members[target]) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    delete this.state.members[target];
    delete this.state.albums[target];
    delete this.state.notifications[target];
    this.state.posts = this.state.posts.filter(function (p) { return p.author !== target; });
    this.state.stories = (this.state.stories || []).filter(function (s) { return s.author !== target; });
    this.state.messages = this.state.messages.filter(function (m) {
      return m.from !== target && m.to !== target;
    });
    this.state.friendships = this.state.friendships.filter(function (pair) {
      return pair[0] !== target && pair[1] !== target;
    });
    this.state.requests = this.state.requests.filter(function (r) {
      return r.from !== target && r.to !== target;
    });
    this._save();
    return Promise.resolve(true);
  };

  /* v0.6 — paridad de interfaz con el adaptador real. En el DEMO no
   * hay tiempo real (todo es local e instantáneo de por sí), pero la
   * app usa las mismas superficies nuevas: cachés de pintado al
   * instante, presencia sin bombillo (getPresenceState vacío = el
   * ajuste no deja verlo), llamadas con un «amigo» que auto-acepta
   * (sala loopback de calls.js), bloqueo, preferencias, exportar y
   * borrar la propia cuenta. */
  /* ================= v0.8 (Mock): drives por miembro con ACL =====
   * Espejo del modelo real para la demo: cada miembro tiene su
   * «Drive» en el estado, con su carpeta publicada (ACL = correos
   * del directorio, sincronizada) y sus archivos por carpeta. La
   * lectura de un archivo ajeno exige estar en su ACL (o ser el
   * destinatario en Mensajes/); lo de Privado/ no lo lee nadie más. */
  MockDrive.prototype._mockMe = function () {
    try { return localStorage.getItem(LS_SESSION); } catch (e) { return null; }
  };
  MockDrive.prototype._mockDrive = function (email) {
    this.state.drives = this.state.drives || {};
    if (!this.state.drives[email]) {
      this.state.drives[email] = { pubFolderId: "mockpub-" + email, acl: [], files: {} };
    }
    return this.state.drives[email];
  };
  MockDrive.prototype.setupMyDrive = function () {
    var me = this._mockMe();
    var d = this._mockDrive(me);
    this.syncPublishedAcl();
    this._save();
    return Promise.resolve({ pub: d.pubFolderId, root: "mockroot-" + me, msg: "mockmsg-" + me, priv: "mockpriv-" + me });
  };
  MockDrive.prototype.syncPublishedAcl = function () {
    var me = this._mockMe();
    if (!me || !this.state.members[me]) return Promise.resolve(false);
    var d = this._mockDrive(me);
    d.acl = Object.keys(this.state.members).filter(function (e) {
      return e !== me && !this.state.members[e].expelled;
    });
    this._save();
    return Promise.resolve(true);
  };
  MockDrive.prototype._mockRegisterFile = function (owner, folder, src, peer) {
    var d = this._mockDrive(owner);
    var fileId = uid("file");
    d.files[fileId] = { folder: folder, src: src, peer: peer || null };
    this._save();
    return fileId;
  };
  MockDrive.prototype.fetchDriveFile = function (owner, fileId) {
    var me = this._mockMe();
    var d = this.state.drives && this.state.drives[owner];
    var f = d && d.files[fileId];
    if (!f) return Promise.reject(new Error("DRIVE_DENIED"));
    if (owner === me) return Promise.resolve(f.src);
    if (f.folder === "priv") return Promise.reject(new Error("DRIVE_DENIED"));
    if (f.folder === "msg") {
      return f.peer === me ? Promise.resolve(f.src) : Promise.reject(new Error("DRIVE_DENIED"));
    }
    return (d.acl || []).indexOf(me) >= 0
      ? Promise.resolve(f.src) : Promise.reject(new Error("DRIVE_DENIED"));
  };
  MockDrive.prototype.resolveMediaSrc = function (owner, media) {
    if (!media || !media.fileId) return Promise.resolve(null);
    var stream = streamUrlFor(media);
    if (stream) return Promise.resolve(stream);
    return this.fetchDriveFile(owner, media.fileId);
  };
  /* v0.9: la vista marca un fileId cuyo <video> jsstream falló, para
   * que no se le vuelva a entregar la URL de streaming (ver app.js). */
  MockDrive.prototype.disableStreaming = function (fileId) {
    if (fileId) _streamOff[fileId] = true;
  };
  MockDrive.prototype.maybeMigrateV8 = function () { return Promise.resolve(false); };
  MockDrive.prototype.createReel = function (me, data) {
    this.state.reels = this.state.reels || [];
    var fileId = this._mockRegisterFile(me, "reels", data.videoDataUri || "");
    var coverId = data.coverDataUri ? this._mockRegisterFile(me, "reels", data.coverDataUri) : null;
    var reel = { id: uid("reel"), author: me, fileId: fileId, coverFileId: coverId,
                 coverThumb: data.coverDataUri || null, caption: data.caption || "",
                 ts: Date.now(), duration: data.duration || 0,
                 sound: data.sound || { kind: "original", title: "" },
                 templateId: data.templateId || null, subtitles: data.subtitles || [],
                 likes: [], reactions: {}, comments: [], deleted: false };
    this.state.reels.unshift(reel);
    this._save();
    return Promise.resolve(JSON.parse(JSON.stringify(reel)));
  };
  MockDrive.prototype.getReels = function () { return Promise.resolve(this.getReelsCached()); };
  MockDrive.prototype.getReelsCached = function () {
    return JSON.parse(JSON.stringify((this.state.reels || []).filter(function (r) { return !r.deleted; })
      .slice().sort(function (a, b) { return b.ts - a.ts; })));
  };
  MockDrive.prototype.mutateReel = function (reelId, fn) {
    var me = this._mockMe();
    var reel = (this.state.reels || []).filter(function (r) { return r.id === reelId; })[0];
    if (!reel) return Promise.reject(new Error("REEL_NOT_FOUND"));
    var next = fn(JSON.parse(JSON.stringify(reel)), me);
    if (!next) return Promise.reject(new Error("MUTATION_ABORTED"));
    var idx = this.state.reels.indexOf(reel);
    this.state.reels[idx] = next;
    this._save();
    return Promise.resolve(JSON.parse(JSON.stringify(next)));
  };
  MockDrive.prototype.deleteReel = function (me, reelId) {
    return this.mutateReel(reelId, function (doc, by) {
      if (doc.author !== by && by !== window.JS_CONFIG.ADMIN_EMAIL) return null;
      doc.deleted = true; return doc;
    }).then(function () { return true; });
  };
  MockDrive.prototype.toggleLikeReel = function (me, reelId) {
    var self = this;
    return this.mutateReel(reelId, function (doc) {
      doc.likes = doc.likes || [];
      var i = doc.likes.indexOf(me);
      if (i < 0) doc.likes.push(me); else doc.likes.splice(i, 1);
      return doc;
    }).then(function (doc) {
      if (doc.author !== me && doc.likes.indexOf(me) >= 0) self._notify(doc.author, { type: "like", from: me, postId: reelId });
      return doc;
    });
  };
  MockDrive.prototype.toggleReactionReel = function (me, reelId, emoji) {
    var self = this;
    return this.mutateReel(reelId, function (doc) {
      doc.reactions = doc.reactions || {};
      doc.reactions[emoji] = doc.reactions[emoji] || [];
      var i = doc.reactions[emoji].indexOf(me);
      if (i < 0) doc.reactions[emoji].push(me); else doc.reactions[emoji].splice(i, 1);
      if (!doc.reactions[emoji].length) delete doc.reactions[emoji];
      return doc;
    }).then(function (doc) {
      if (doc.author !== me && (doc.reactions[emoji] || []).indexOf(me) >= 0) {
        self._notify(doc.author, { type: "reaction", from: me, postId: reelId, text: emoji });
      }
      return doc;
    });
  };
  MockDrive.prototype.addReelComment = function (me, reelId, text) {
    var self = this;
    var comment = { id: uid("c"), author: me, text: (text || "").trim(), ts: Date.now() };
    if (!comment.text) return Promise.reject(new Error("EMPTY_COMMENT"));
    return this.mutateReel(reelId, function (doc) {
      doc.comments = doc.comments || [];
      doc.comments.push(comment);
      return doc;
    }).then(function (doc) {
      if (doc.author !== me) self._notify(doc.author, { type: "comment", from: me, postId: reelId, text: comment.text.slice(0, 80) });
      return doc;
    });
  };
  MockDrive.prototype.startRealtime = function () { return Promise.resolve(false); };
  MockDrive.prototype.setOpenConv = function () {};
  MockDrive.prototype.realtimeActive = function () { return false; };
  MockDrive.prototype.getPendingMessages = function () { return []; };
  MockDrive.prototype.getMessagesLive = function (me, other) { return this.getMessages(me, other); };
  MockDrive.prototype.touchPresence = function () { return Promise.resolve(false); };
  MockDrive.prototype.clearPresence = function () { return Promise.resolve(false); };
  MockDrive.prototype.getPresence = function () { return {}; };
  MockDrive.prototype.getPresenceState = function () { return {}; };
  MockDrive.prototype.getFeedCached = function (me) { return this._visiblePosts(me); };
  MockDrive.prototype.getConversationsCached = function (me) {
    var last = {}, unread = {}, self = this;
    this.state.messages.forEach(function (m) {
      var other = m.from === me ? m.to : (m.to === me ? m.from : null);
      if (!other || self._blockedEither(me, other)) return;
      if (!last[other] || last[other].ts < m.ts) last[other] = m;
      if (m.to === me && !m.seen) unread[other] = (unread[other] || 0) + 1;
    });
    return Object.keys(last).map(function (other) {
      return { with: other, member: self._publicMember(self.state.members[other]),
               last: last[other], unread: unread[other] || 0 };
    }).sort(function (a, b) { return b.last.ts - a.last.ts; });
  };
  MockDrive.prototype.getStoriesCached = function (me) { return this._storiesGroups(me); };
  MockDrive.prototype.retryMessage = function () { return Promise.resolve(false); };
  MockDrive.prototype.retryComment = function () { return Promise.resolve(false); };
  MockDrive.prototype.getOriginalPhoto = function (post, idx) {
    return Promise.resolve((post.photos || [])[idx] || null);
  };
  MockDrive.prototype.getOriginalStory = function (story) {
    return Promise.resolve(story ? story.photo : null);
  };
  MockDrive.prototype.voiceRecordStart = function () { return Promise.reject(new Error("VOICE_UNAVAILABLE")); };
  MockDrive.prototype.voiceRecordStop = function () { return Promise.reject(new Error("VOICE_UNAVAILABLE")); };
  MockDrive.prototype.voiceRecordCancel = function () { return Promise.resolve(true); };
  /* --- llamadas del demo: el amigo «contesta» solo a ~1,4 s --- */
  MockDrive.prototype._callWatchers = function () {
    this._cw = this._cw || {}; this._mcw = this._mcw || [];
    return this._cw;
  };
  MockDrive.prototype._emitCall = function (call) {
    var cw = this._callWatchers();
    (cw[call.id] || []).forEach(function (cb) { cb(JSON.parse(JSON.stringify(call))); });
    this._mcw.forEach(function (cb) {
      cb(Object.keys(this.state.calls || {}).map(function (k) { return this.state.calls[k]; }));
    });
    if (typeof this.onRealtimeEvent === "function") {
      try { this.onRealtimeEvent({ kind: "calls", calls: [call] }); } catch (e) {}
    }
  };
  MockDrive.prototype.createCall = function (me, other, type) {
    if (!this.state.members[other]) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    if (this._blockedEither(me, other)) return Promise.reject(new Error("BLOCKED"));
    if (this._friendsOf(me).indexOf(other) < 0 && other !== window.JS_CONFIG.ADMIN_EMAIL && me !== window.JS_CONFIG.ADMIN_EMAIL) {
      return Promise.reject(new Error("NOT_FRIENDS"));
    }
    var mine = this.state.members[me] || {};
    var call = { id: uid("call"), from: me, to: other, fromName: mine.name || "",
                 fromHandle: mine.username || "", type: type === "video" ? "video" : "voice",
                 state: "ringing", createdAt: Date.now(), answeredAt: null,
                 endedAt: null, endedBy: null, participants: [me, other] };
    this.state.calls = this.state.calls || {};
    this.state.calls[call.id] = call;
    this._save();
    this._emitCall(call);
    var self = this;
    setTimeout(function () {
      var cur = (self.state.calls || {})[call.id];
      if (cur && cur.state === "ringing" && cur.from === me) {
        cur.state = "accepted"; cur.answeredAt = Date.now();
        self._save(); self._emitCall(cur);
      }
    }, 1400);
    return Promise.resolve(JSON.parse(JSON.stringify(call)));
  };
  MockDrive.prototype.updateCallState = function (callId, patch) {
    var call = (this.state.calls || {})[callId];
    if (!call) return Promise.reject(new Error("CALL_NOT_FOUND"));
    Object.keys(patch || {}).forEach(function (k) { call[k] = patch[k]; });
    this._save();
    this._emitCall(call);
    return Promise.resolve(true);
  };
  MockDrive.prototype.watchCall = function (callId, cb) {
    var cw = this._callWatchers();
    (cw[callId] = cw[callId] || []).push(cb);
    var cur = (this.state.calls || {})[callId];
    if (cur) setTimeout(function () { cb(JSON.parse(JSON.stringify(cur))); }, 0);
    return Promise.resolve(function () {});
  };
  MockDrive.prototype.watchMyCalls = function (cb) {
    this._callWatchers();
    this._mcw.push(cb);
    return function () {};
  };
  MockDrive.prototype.getLiveKitToken = function (me, other, callId) {
    var mine = this.state.members[me] || {};
    return Promise.resolve({ token: "demo-token", wsUrl: "demo://local",
                             room: callId, identity: "@" + (mine.username || "") });
  };
  /* --- preferencias, bloqueo, datos (paridad) --- */
  MockDrive.prototype.updatePrefs = function (me, prefs) {
    var m = this.state.members[me];
    if (!m) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    prefs = prefs || {};
    if (prefs.notifPrefs) {
      m.notifPrefs = m.notifPrefs || { messages: true, calls: true, friendPosts: true, requests: true, likesComments: true, adminAnnouncements: true };
      Object.keys(prefs.notifPrefs).forEach(function (k) { m.notifPrefs[k] = !!prefs.notifPrefs[k]; });
    }
    if (prefs.chatPrefs) {
      m.chatPrefs = m.chatPrefs || { readReceipts: true, ringtone: true };
      Object.keys(prefs.chatPrefs).forEach(function (k) { m.chatPrefs[k] = !!prefs.chatPrefs[k]; });
    }
    this._save();
    return Promise.resolve(this._publicMember(m));
  };
  /* v0.9.4: mis datos propios (ver emptyExtras). En la demo viven en
   * mi registro de miembro simulado, igual que en producción. */
  MockDrive.prototype.getMyExtras = function (me) {
    return Promise.resolve(extrasFrom(this.state.members[me] || {}));
  };
  MockDrive.prototype.updateMyExtras = function (me, patch) {
    var m = this.state.members[me];
    if (!m) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    var ex = extrasFrom(m);
    patch = patch || {};
    ["birthdate", "savedPosts", "chatLists", "pollVotes", "closeFriends"].forEach(function (k) {
      if (patch[k] !== undefined) ex[k] = patch[k];
    });
    var clean = extrasFrom(ex);
    m.birthdate = clean.birthdate; m.savedPosts = clean.savedPosts;
    m.chatLists = clean.chatLists; m.pollVotes = clean.pollVotes;
    m.closeFriends = clean.closeFriends;
    this._save();
    return Promise.resolve(clean);
  };
  /* v0.9.4 (build 15): mis MEJORES AMIGOS — la lista vive en mi
   * registro (closeFriends) y solo puede contener AMIGOS actuales:
   * al leer se cruza con mis amistades y al guardar se poda igual.
   * Es la lista que la regla de historias lee de mi documento. */
  MockDrive.prototype.getCloseFriends = function (me) {
    var m = this.state.members[me];
    if (!m) return Promise.resolve([]);
    var friends = this._friendsOf(me);
    return Promise.resolve((m.closeFriends || []).filter(function (e) { return friends.indexOf(e) >= 0; }));
  };
  MockDrive.prototype.setCloseFriends = function (me, list) {
    var friends = this._friendsOf(me);
    var clean = (list || []).filter(function (e) { return friends.indexOf(e) >= 0; });
    return this.updateMyExtras(me, { closeFriends: clean }).then(function (ex) { return ex.closeFriends; });
  };
  /* v0.9.4 (build 15): reacciones sobre MENSAJES — cualquier
   * participante alterna su reacción; la forma es la de posts
   * ({emoji: [correos]}). La demo lo guarda en el mensaje mismo,
   * como hace el documento real de Firestore. */
  MockDrive.prototype.toggleMessageReaction = function (me, other, msgId, emoji) {
    var msg = (this.state.messages || []).filter(function (x) { return x.id === msgId; })[0];
    if (!msg) return Promise.reject(new Error("MSG_NOT_FOUND"));
    if (msg.from !== me && msg.to !== me) return Promise.reject(new Error("PERMISSION_DENIED"));
    msg.reactions = toggledReactions(msg.reactions, me, emoji);
    this._save();
    return Promise.resolve(JSON.parse(JSON.stringify(msg)));
  };
  /* v0.9.4: resultados de una encuesta, contados en vivo desde los
   * votos que cada miembro guarda en SU registro (un voto por
   * miembro y post: la clave del mapa es el post). Síncrono: la
   * tarjeta lo pinta sin esperas y se parchea al cambiar. */
  MockDrive.prototype.getPollResults = function (postId) {
    var counts = [], mine = null, total = 0, me = this._mockMe();
    var members = this.state.members || {};
    Object.keys(members).forEach(function (e) {
      var v = ((members[e] || {}).pollVotes || {})[postId];
      if (typeof v === "number") {
        counts[v] = (counts[v] || 0) + 1; total++;
        if (e === me) mine = v;
      }
    });
    return { counts: counts, mine: mine, total: total };
  };
  MockDrive.prototype.votePoll = function (me, postId, idx) {
    var m = this.state.members[me];
    if (!m) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    var votes = {};
    var cur = m.pollVotes || {};
    Object.keys(cur).forEach(function (k) { votes[k] = cur[k]; });
    votes[postId] = idx;
    var self = this;
    return this.updateMyExtras(me, { pollVotes: votes }).then(function () {
      return self.getPollResults(postId);
    });
  };
  /* v0.9.4: posts guardados («Guardados» de mi perfil): se resuelven
   * desde los posts que ya conozco, en el orden de mis marcas. */
  MockDrive.prototype.getSavedPosts = function (me, ids) {
    var byId = {};
    (this.state.posts || []).forEach(function (p) { if (!p.deleted) byId[p.id] = p; });
    var out = [];
    (ids || []).forEach(function (id) { if (byId[id]) out.push(byId[id]); });
    return Promise.resolve(JSON.parse(JSON.stringify(out)));
  };
  /* v0.9.4: cumpleaños de MIS amigos (la fecha vive en su registro
   * desde el alta; quien no la tenga no aparece). */
  MockDrive.prototype.getFriendBirthdays = function (me) {
    if (!this.state.members[me]) return Promise.resolve([]);
    var self = this;
    /* Las amistades de la demo viven en los pares de
     * state.friendships (no hay campo friends en el registro). */
    return Promise.resolve(this._friendsOf(me).map(function (e) {
      var f = self.state.members[e];
      return f && f.birthdate ? { email: e, birthdate: f.birthdate } : null;
    }).filter(Boolean));
  };
  /* v0.9.4: aviso de cumpleaños en MI buzón, una vez por amigo y
   * año (marca del día en el propio aviso), respetando mi
   * preferencia «birthdays» de Ajustes. */
  MockDrive.prototype.notifyBirthday = function (me, friendEmail) {
    var m = this.state.members[me];
    if (!m) return Promise.resolve(false);
    if (m.notifPrefs && m.notifPrefs.birthdays === false) return Promise.resolve(false);
    var now = new Date();
    var stamp = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate();
    var dup = (this.state.notifications[me] || []).some(function (n) {
      return n.type === "birthday" && n.from === friendEmail && n.bdayStamp === stamp;
    });
    if (dup) return Promise.resolve(false);
    var list = this.state.notifications[me] = this.state.notifications[me] || [];
    list.push({ id: uid("n"), type: "birthday", from: friendEmail, postId: null,
                text: "", ts: Date.now(), read: false, bdayStamp: stamp });
    if (list.length > 100) this.state.notifications[me] = list.slice(list.length - 100);
    this._save();
    return Promise.resolve(true);
  };
  MockDrive.prototype.notifySelf = function (me, evt) {
    var m = this.state.members[me];
    if (m && evt.type === "call" && m.notifPrefs && m.notifPrefs.calls === false) return Promise.resolve(false);
    this._notify(me, evt);
    this._save();
    return Promise.resolve(true);
  };
  MockDrive.prototype.blockUser = function (me, email) {
    var m = this.state.members[me];
    if (!m || !this.state.members[email] || email === me) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    m.blocked = m.blocked || [];
    if (m.blocked.indexOf(email) < 0) m.blocked.push(email);
    this.state.friendships = this.state.friendships.filter(function (pair) {
      return !(pair.indexOf(me) >= 0 && pair.indexOf(email) >= 0);
    });
    this.state.requests = this.state.requests.filter(function (r) {
      return !(r.from === me && r.to === email) && !(r.from === email && r.to === me);
    });
    this._save();
    return Promise.resolve(m.blocked.slice());
  };
  MockDrive.prototype.unblockUser = function (me, email) {
    var m = this.state.members[me];
    if (!m) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    m.blocked = (m.blocked || []).filter(function (e) { return e !== email; });
    this._save();
    return Promise.resolve(m.blocked.slice());
  };
  MockDrive.prototype.getBlocked = function (me) {
    var self = this;
    var m = this.state.members[me];
    return Promise.resolve(((m && m.blocked) || [])
      .filter(function (e) { return self.state.members[e]; })
      .map(function (e) { return self._publicMember(self.state.members[e]); }));
  };
  MockDrive.prototype.exportMyData = function (me) {
    var self = this;
    return Promise.all([this.getMember(me), this.getWall(me, me), this.getAlbums(me, me),
      this.getFriends(me), this.getConversations(me), this.getNotifications(me)])
      .then(function (res) {
        var convs = (res[4] || []).map(function (c) {
          return { "with": c["with"], messages: self.state.messages.filter(function (m) {
            return (m.from === me && m.to === c["with"]) || (m.from === c["with"] && m.to === me);
          }) };
        });
        return { app: "Jared's Scrolling", version: "0.6", exportedAt: new Date().toISOString(),
                 member: res[0], posts: res[1] || [], albums: res[2] || [], friends: res[3] || [],
                 conversations: convs, notifications: (res[5] && res[5].notifications) || [] };
      });
  };
  MockDrive.prototype.deleteMyAccount = function (me) {
    return this.adminExpel(window.JS_CONFIG.ADMIN_EMAIL, me).then(function () { return true; });
  };
  MockDrive.prototype.adminAnnounce = function (me, text) {
    if (me !== window.JS_CONFIG.ADMIN_EMAIL) return Promise.reject(new Error("NOT_ADMIN"));
    var self = this;
    var sent = 0;
    Object.keys(this.state.members).forEach(function (e) {
      if (e === me || self.state.members[e].expelled) return;
      var prefs = self.state.members[e].notifPrefs || {};
      if (prefs.adminAnnouncements === false) return;
      self._notify(e, { type: "announcement", from: me, text: (text || "").slice(0, 120) });
      sent++;
    });
    this._save();
    return Promise.resolve(sent);
  };

  /* ====================== GoogleDriveAdapter ==========================
   * Código real contra la Drive API v3 (https://www.googleapis.com/drive/v3).
   * Solo se instancia si config.js trae cliente y carpeta raíz.
   *
   * LA PUERTA (v0.2) es real de punta a punta:
   *  - «Entrar con Google»: OAuth 2.0 + PKCE en la carcasa nativa
   *    (ASWebAuthenticationSession) con los scopes de config.js; el
   *    perfil verificado de Google y los tokens llegan por el puente.
   *  - Sesión persistente: el perfil y el token viven en localStorage
   *    (js_google_profile / js_google_auth) y el refresh token en el
   *    Keychain de la carcasa, que renueva el acceso al restaurar.
   *  - Registro de miembros REAL en directory/members.json de la
   *    carpeta raíz (getMember / registerMember con las primitivas de
   *    abajo). OJO: escribir ahí exige acceso de escritura a la carpeta
   *    del admin; la semántica de compartidos entre miembros sigue
   *    pendiente de confirmar con cuentas reales (ver informe).
   * Desde la v0.4 el resto de la orquestación TAMBIÉN es real, pero
   * no por Drive directo: corre por el portero (ver la sección
   * «v0.4: la red entera por el portero» más abajo), que es la única
   * vía posible entre cuentas con la raíz sin compartir y el scope
   * drive.file.
   *
   * v0.3 — EL PORTERO: la confirmación llegó el 2026-11-29 con una
   * cuenta real (jaredgeris@gmail.com): el registro de un miembro
   * nuevo MUERE porque la carpeta raíz es del admin, no está
   * compartida, y su token drive.file ni siquiera la ve (la primera
   * llamada ya devuelve vacío y el alta de «directory» da 404). La
   * solución es el portero: una aplicación web de Apps Script que
   * corre con la cuenta del admin (gatekeeper/Code.gs), verifica el
   * token de Google de quien llama y escribe en el Drive del admin
   * con su autoridad. registerMember y getMember pasan por el portero
   * cuando su URL está resuelta (config GATEKEEPER_URL o el JSON
   * remoto de GATEKEEPER_CONFIG_URL, cacheado 6 h); sin URL, queda la
   * vía directa de Drive de la v0.2 (sirve al dueño de la carpeta). */
  var LS_G_EMAIL = "js_google_email", LS_G_PROFILE = "js_google_profile", LS_G_AUTH = "js_google_auth";
  function GoogleDriveAdapter(config) {
    this.clientId = config.GOOGLE_CLIENT_ID;
    this.rootId = config.NETWORK_ROOT_FOLDER_ID;
    this.apiBase = "https://www.googleapis.com/drive/v3";
    this.uploadBase = "https://www.googleapis.com/upload/drive/v3";
    this.gatekeeperConfigUrl = config.GATEKEEPER_CONFIG_URL || null;
    this._gkUrl = "";
    this._gkUrlPromise = null;
    /* v0.5 — tiempo real (Firestore vía realtime.js): sesión, cachés
     * alimentadas por listeners y bandeja de salida. Todo arranca en
     * null/vacío: sin sesión de tiempo real, cada método degrada a la
     * vía del portero de la v0.4. */
    this._rt = null;              // sesión JSRealtime {email, kind, transport}
    this._rtStarting = null;      // promesa de arranque en curso
    this._me = null;              // mi correo (al arrancar el tiempo real)
    this._msgCache = {};          // convId -> [mensajes]
    this._msgListeners = {};      // convId -> unsub
    this._openConv = null;        // convId del chat abierto (para «visto»)
    this._convCache = null;       // [{with,last,unread}] de Firestore
    this._notifCache = null;      // {items, unread} de Firestore
    this._feedCache = null;       // posts de Firestore (autores del feed)
    this._feedAuthorsKey = "";    // firma del conjunto de autores oído
    this._wallCache = {};         // email -> posts de Firestore
    this._wallListeners = {};     // email -> unsub
    this._allPostsCache = null;   // posts de Firestore (admin)
    this._presenceCache = {};     // email -> ts
    this._memberCache = {};       // email -> miembro público conocido
    this._membersRt = null;       // v0.7: email -> doc de members (Firestore)
    this._requestsRt = null;      // v0.7: [solicitudes mías] (Firestore)
    this._friendsCache = null;    // [emails] de mis amigos (o null)
    this._outboxTimer = null;
    this._flushing = false;
    this.onRealtimeEvent = null;  // la app pone aquí su manejador
    /* v0.6 — pase de velocidad y llamadas: cachés de pintado al
     * instante (las vistas se pintan desde aquí, sin esperar a la
     * red), ecos locales de lo que está en vuelo, llamadas y
     * preferencias. */
    this._feedCacheGk = null;     // (sin RT) último feed local conocido
    this._storiesCache = null;    // (sin RT) últimos grupos de historias locales
    /* v0.9.2 — fuera el portero de la ruta caliente: la importación
     * ÚNICA del historial legado por conversación (marca persistente
     * por aparato) y las cachés de sesión de las lecturas legadas
     * que quedan como fuente única (muro/todos/álbumes). */
    this._legacyImported = {};    // convId -> true (importación hecha, en memoria)
    this._legacyImporting = {};   // convId -> Promise en vuelo
    this._legacyImportReport = {};// convId -> {imported, foreign, denied}
    this._wallGkCache = {};       // owner -> posts legados (una lectura por sesión)
    this._albumsGkCache = {};     // owner -> álbumes legados (una lectura por sesión)
    this._allPostsGkCache = null; // posts legados del panel (una lectura por sesión)
    this._storiesDocs = null;     // historias vivas de Firestore (docs)
    this._storiesKey = "";        // firma de autores del listener de historias
    this._gkMsgCache = {};        // convId -> mensajes del portero (sin RT)
    this._echoMsgs = {};          // convId -> [mensajes míos en vuelo, vía portero]
    this._echoComments = {};      // postId -> [comentarios míos en vuelo]
    /* v0.9.4 build 18 — comentarios fuera del documento del post:
     * los de la subcolección posts/{id}/comments que el listener
     * ya trajo, las suscripciones vivas por post, y los comentarios
     * legados (portero) confirmados en ESTE aparato que la copia
     * cacheada del post aún no trae. */
    this._postComments = {};      // postId -> [comentarios de la subcolección]
    this._postCommentSubs = {};   // postId -> unsub del listener de comentarios
    this._localComments = {};     // postId -> [legados confirmados localmente]
    /* v0.9.4 build 19 (auditoría completa 2026-12-02) — el mismo
     * patrón del build 18 llevado a reels, y los ecos nuevos:
     * comentarios de reel en subcolección + ecos en vuelo, ecos de
     * historias, subidas de adjuntos del chat en curso (burbuja
     * pendiente con progreso) y ecos de fotos de álbum. */
    this._reelComments = {};      // reelId -> [comentarios de la subcolección]
    this._reelCommentSubs = {};   // reelId -> unsub del listener
    this._echoReelComments = {};  // reelId -> [comentarios míos en vuelo]
    this._echoStories = [];       // [historias mías en vuelo o fallidas]
    this._uploadPending = {};     // msgId -> {msg, opts, progress, failed}
    this._echoAlbumPhotos = {};   // albumId -> [fotos mías en vuelo]
    this._blockedRefreshDone = false; // getBlocked: refresco de fondo por sesión
    this._callCache = {};         // callId -> documento de llamada
    this._myBlocked = null;       // [emails] bloqueados por mí (espejo)
    /* Arreglo build 16: mi documento privado (memberPrivate) y la
     * siembra REAL de la caché de amigos. _friendsSeeded solo es
     * true cuando _friendsCache nació del documento real del
     * directorio, de una escritura deliberada (aceptar solicitud,
     * reconciliación, reparación) — nunca de una foto local ni de
     * un arranque en frío. El espejo SOLO escribe «friends» desde
     * una caché sembrada o desde el documento real: jamás desde
     * una caché fría (la causa raíz del bug de la amistad). */
    this._myPrivateRt = null;     // mi doc de memberPrivate (crudo) o null
    this._privSeen = false;       // el listener privado ya entregó
    this._friendsSeeded = false;  // _friendsCache viene de fuente real
    this.onActionError = null;    // la app pone aquí el aviso de fallos en 2º plano
  }
  /* Aviso a la app de que una acción en segundo plano falló (la UI
   * ya pintó lo optimista; esto solo alimenta el toast). */
  GoogleDriveAdapter.prototype._actionError = function (code) {
    if (typeof this.onActionError === "function") {
      try { this.onActionError(code); } catch (e) {}
    }
  };
  /* Token de acceso vigente: el guardado si no caduca; si caducó, se le
   * pide otro a la carcasa (que lo renueva con el refresh token del
   * Keychain). Sin token posible → GOOGLE_AUTH_PENDING. */
  GoogleDriveAdapter.prototype._token = function () {
    return this._tokenBundle().then(function (b) { return b.accessToken; });
  };
  /* Paquete de tokens vigente: el de acceso (para Drive y el portero)
   * y el de identidad (idToken, para Firebase Auth — v0.5). La
   * carcasa entrega ambos en el inicio de sesión y en cada
   * renovación (la respuesta del endpoint de tokens de Google trae
   * id_token también al refrescar); se guardan juntos y se renuevan
   * juntos cuando el de acceso está por caducar. */
  GoogleDriveAdapter.prototype._tokenBundle = function () {
    var auth = null;
    try { auth = JSON.parse(localStorage.getItem(LS_G_AUTH) || "null"); } catch (e) {}
    if (auth && auth.accessToken && auth.expiresAt > Date.now() + 60e3) {
      return Promise.resolve({ accessToken: auth.accessToken, idToken: auth.idToken || null });
    }
    if (window.__NativeBridge.available()) {
      return window.__NativeBridge.call("googleAccessToken").then(function (res) {
        if (!res || res.error || !res.accessToken) throw new Error("GOOGLE_AUTH_PENDING");
        try {
          localStorage.setItem(LS_G_AUTH, JSON.stringify({
            accessToken: res.accessToken,
            idToken: res.idToken || (auth && auth.idToken) || null,
            expiresAt: res.expiresAt || (Date.now() + 3600e3)
          }));
        } catch (e) {}
        return { accessToken: res.accessToken, idToken: res.idToken || (auth && auth.idToken) || null };
      });
    }
    return Promise.reject(new Error("GOOGLE_AUTH_PENDING"));
  };
  GoogleDriveAdapter.prototype._storeAuth = function (res) {
    try {
      localStorage.setItem(LS_G_PROFILE, JSON.stringify(res.profile));
      localStorage.setItem(LS_G_EMAIL, res.profile.email);
      if (res.accessToken) {
        localStorage.setItem(LS_G_AUTH, JSON.stringify({
          accessToken: res.accessToken,
          idToken: res.idToken || null,
          expiresAt: res.expiresAt || (Date.now() + 3600e3)
        }));
      }
    } catch (e) {}
  };
  /* «Entrar con Google»: delega en la carcasa (el navegador del sistema
   * muestra la página oficial de Google) y resuelve con el PERFIL
   * verificado {email, name, givenName, familyName, picture}. */
  GoogleDriveAdapter.prototype.googleSignIn = function () {
    var self = this;
    if (!window.__NativeBridge.available()) return Promise.reject(new Error("NATIVE_BRIDGE_UNAVAILABLE"));
    return window.__NativeBridge.call("googleSignIn").then(function (res) {
      if (!res || res.error || !res.profile || !res.profile.email) {
        throw new Error((res && res.error) || "SIGN_IN_FAILED");
      }
      self._storeAuth(res);
      return res.profile;
    });
  };
  /* Restaurar la sesión al abrir: primero lo guardado en el aparato;
   * si no hay nada, se pregunta a la carcasa (Keychain) por si el
   * almacenamiento web se hubiera limpiado. */
  GoogleDriveAdapter.prototype.restoreGoogleSession = function () {
    var prof = this.getGoogleProfile();
    if (prof) return Promise.resolve(prof);
    if (!window.__NativeBridge.available()) return Promise.resolve(null);
    var self = this;
    return window.__NativeBridge.call("googleRestoreSession").then(function (res) {
      if (!res || res.error || !res.profile) return null;
      self._storeAuth(res);
      return res.profile;
    }).catch(function () { return null; });
  };
  GoogleDriveAdapter.prototype.getGoogleProfile = function () {
    try { return JSON.parse(localStorage.getItem(LS_G_PROFILE) || "null"); } catch (e) { return null; }
  };
  GoogleDriveAdapter.prototype._api = function (path, opts) {
    var self = this;
    return this._token().then(function (token) {
      var init = { method: (opts && opts.method) || "GET",
                   headers: { "Authorization": "Bearer " + token } };
      if (opts && opts.json) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(opts.json); }
      if (opts && opts.body) init.body = opts.body;
      var base = (opts && opts.upload) ? self.uploadBase : self.apiBase;
      return fetch(base + path, init).then(function (r) {
        if (!r.ok) throw new Error("DRIVE_HTTP_" + r.status);
        return r.status === 204 ? null : r.json();
      });
    });
  };
  /* ==================== el portero (v0.3) ====================
   * Resolución de la URL del portero: (1) la fijada en config.js
   * (GATEKEEPER_URL, hoy vacía); (2) la cacheada de una resolución
   * remota anterior (TTL 6 h, solo valores no vacíos); (3) el JSON
   * público de GATEKEEPER_CONFIG_URL. Mientras no haya URL, la
   * resolución devuelve "" y NO se cachea el vacío: cada llamada lo
   * reintenta, así la URL empieza a funcionar en cuanto el dueño
   * despliega el portero y se publica en el JSON, sin reinstalar. */
  GoogleDriveAdapter.prototype._gatekeeperUrl = function () {
    var bundled = (window.JS_CONFIG && window.JS_CONFIG.GATEKEEPER_URL) || "";
    if (bundled) return Promise.resolve(bundled);
    if (this._gkUrl) return Promise.resolve(this._gkUrl);
    if (this._gkUrlPromise) return this._gkUrlPromise;
    var self = this;
    var p = (function () {
      try {
        var c = JSON.parse(localStorage.getItem("js_gatekeeper_url") || "null");
        if (c && c.url && (Date.now() - c.ts) < 6 * 3600e3) { self._gkUrl = c.url; return Promise.resolve(c.url); }
      } catch (e) {}
      if (!self.gatekeeperConfigUrl) return Promise.resolve("");
      var ctrl = ("AbortController" in window) ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 5000) : null;
      return fetch(self.gatekeeperConfigUrl, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (timer) clearTimeout(timer);
          var u = (j && typeof j.gatekeeperUrl === "string") ? j.gatekeeperUrl.trim() : "";
          if (u) {
            self._gkUrl = u;
            try { localStorage.setItem("js_gatekeeper_url", JSON.stringify({ url: u, ts: Date.now() })); } catch (e) {}
          }
          return u;
        })
        .catch(function () { if (timer) clearTimeout(timer); return ""; });
    })();
    this._gkUrlPromise = p.then(function (u) { if (!u) self._gkUrlPromise = null; return u; });
    return this._gkUrlPromise;
  };
  /* Una llamada al portero: POST con el cuerpo JSON como text/plain
   * (petición «simple», sin preflight CORS: Apps Script no responde
   * OPTIONS). Lleva el token de acceso de quien llama SOLO para que
   * el portero verifique su identidad contra tokeninfo de Google.
   * Resuelve con la respuesta {ok:true,…}; los {ok:false,error} se
   * convierten en Error(error) con el mismo código que usa la app. */
  GoogleDriveAdapter.prototype._gatekeeper = function (action, payload) {
    var self = this;
    return this._gatekeeperUrl().then(function (url) {
      if (!url) throw new Error("GATEKEEPER_NOT_CONFIGURED");
      return self._token().then(function (token) {
        var body = { action: action, accessToken: token };
        Object.keys(payload || {}).forEach(function (k) { body[k] = payload[k]; });
        return fetch(url, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(body)
        }).then(function (r) {
          if (!r.ok) throw new Error("GATEKEEPER_HTTP_" + r.status);
          return r.json();
        }).then(function (res) {
          if (!res || res.ok !== true) throw new Error((res && res.error) || "GATEKEEPER_ERROR");
          return res;
        });
      });
    });
  };
  /* v0.7 — llamada al portero SIN exigir token de Google: las
   * acciones de acceso (loginPassword, resetCredentials) corren
   * antes de tener sesión; si hay token guardado se adjunta igual
   * (requestRescue lo necesita: verifica al llamante con Google). */
  GoogleDriveAdapter.prototype._gatekeeperPublic = function (action, payload) {
    var self = this;
    return this._gatekeeperUrl().then(function (url) {
      if (!url) throw new Error("GATEKEEPER_NOT_CONFIGURED");
      return self._token().catch(function () { return ""; }).then(function (token) {
        var body = { action: action };
        if (token) body.accessToken = token;
        Object.keys(payload || {}).forEach(function (k) { body[k] = payload[k]; });
        return fetch(url, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(body)
        }).then(function (r) {
          if (!r.ok) throw new Error("GATEKEEPER_HTTP_" + r.status);
          return r.json();
        }).then(function (res) {
          if (!res || res.ok !== true) throw new Error((res && res.error) || "GATEKEEPER_ERROR");
          return res;
        });
      });
    });
  };
  /* ================= v0.7: acceso nuevo (contraseña y rescate) =========
   * La contraseña NUNCA viaja ni se guarda en claro en el aparato:
   * el portero guarda solo hash con sal y verifica. Aquí solo pasa
   * por el cuerpo de la petición HTTPS al fijarla o comprobarla. */
  GoogleDriveAdapter.prototype.setPassword = function (me, password) {
    var self = this;
    return this._gatekeeper("setPassword", { password: String(password || "") }).then(function () {
      return self.getMember(me);
    });
  };
  GoogleDriveAdapter.prototype.loginWithPassword = function (id, password) {
    var self = this;
    return this._gatekeeperPublic("loginPassword", {
      username: String(id || ""), password: String(password || "")
    }).then(function (res) {
      var m = res.member ? JSON.parse(JSON.stringify(res.member)) : null;
      if (!m) throw new Error("INVALID_CREDENTIALS");
      try { localStorage.setItem(LS_G_EMAIL, m.email); } catch (e) {}
      self._memberCache[m.email] = m;
      /* Reenlaza los tokens de Google en silencio cuando el aparato
       * conserva el refresh token (el caso normal: el mismo iPhone):
       * el plano de datos (fotos originales, portero con token)
       * vuelve a funcionar sin que el usuario vea otro paso. En un
       * aparato sin sesión de Google, la contraseña verifica pero
       * ese plano pedirá un paso de Google (degradación declarada). */
      self.restoreGoogleSession().catch(function () { return null; });
      return m;
    });
  };
  GoogleDriveAdapter.prototype.requestRescue = function () {
    return this._gatekeeperPublic("requestRescue", {}).then(function () { return true; });
  };
  GoogleDriveAdapter.prototype.resetCredentials = function (email, code, newPassword) {
    return this._gatekeeperPublic("resetCredentials", {
      email: String(email || "").toLowerCase(), code: String(code || ""),
      newPassword: String(newPassword || "")
    }).then(function () { return true; });
  };
  /* ================= v0.7: la bóveda del aparato (puente nativo) ======
   * PIN, Face ID y credenciales recordadas viven en el Keychain de
   * la carcasa (acciones vault* de ViewController.swift). Sin puente
   * (navegador de escritorio), todo degrada a «no disponible» y la
   * app sigue con la sesión de siempre. */
  GoogleDriveAdapter.prototype._vaultCall = function (action, extra) {
    if (!window.__NativeBridge || !window.__NativeBridge.available()) {
      return Promise.reject(new Error("VAULT_UNAVAILABLE"));
    }
    return window.__NativeBridge.call(action, extra || {});
  };
  GoogleDriveAdapter.prototype.vaultStatus = function () {
    return this._vaultCall("vaultStatus").catch(function () {
      return { available: false, hasPin: false, pinLength: 0, faceId: false, hasRemembered: false, autoEnter: false };
    });
  };
  GoogleDriveAdapter.prototype.vaultSetPin = function (pin) { return this._vaultCall("vaultSetPin", { pin: String(pin || "") }); };
  GoogleDriveAdapter.prototype.vaultVerifyPin = function (pin) { return this._vaultCall("vaultVerifyPin", { pin: String(pin || "") }); };
  GoogleDriveAdapter.prototype.vaultClearPin = function () { return this._vaultCall("vaultClearPin"); };
  GoogleDriveAdapter.prototype.vaultSetFaceId = function (enabled) { return this._vaultCall("vaultSetFaceId", { enabled: !!enabled }); };
  GoogleDriveAdapter.prototype.vaultUnlockFaceId = function () { return this._vaultCall("vaultUnlockFaceId"); };
  GoogleDriveAdapter.prototype.vaultSetRemembered = function (username, password, auto) {
    return this._vaultCall("vaultSetRemembered", { username: String(username || ""), password: String(password || ""), auto: !!auto });
  };
  GoogleDriveAdapter.prototype.vaultGetRemembered = function () { return this._vaultCall("vaultGetRemembered"); };
  GoogleDriveAdapter.prototype.vaultClearRemembered = function () { return this._vaultCall("vaultClearRemembered"); };
  GoogleDriveAdapter.prototype.vaultClearAll = function () { return this._vaultCall("vaultClearAll").catch(function () { return { ok: true }; }); };

  /* Lecturas reales: localizar un archivo hijo por nombre dentro de una carpeta. */
  GoogleDriveAdapter.prototype._findChild = function (parentId, name) {
    var q = encodeURIComponent("'" + parentId + "' in parents and name = '" + name.replace(/'/g, "\\'") + "' and trashed = false");
    return this._api("/files?q=" + q + "&fields=files(id,name,mimeType)").then(function (res) {
      return (res.files && res.files[0]) || null;
    });
  };
  GoogleDriveAdapter.prototype._readJson = function (fileId) {
    return this._api("/files/" + fileId + "?alt=media");
  };
  GoogleDriveAdapter.prototype._writeJson = function (parentId, name, obj, existingId) {
    var meta = { name: name, mimeType: "application/json" };
    if (!existingId) meta.parents = [parentId];
    var boundary = "jsboundary" + Date.now().toString(36);
    var body = "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
      JSON.stringify(meta) + "\r\n--" + boundary + "\r\nContent-Type: application/json\r\n\r\n" +
      JSON.stringify(obj) + "\r\n--" + boundary + "--";
    var path = existingId ? "/files/" + existingId + "?uploadType=multipart"
                          : "/files?uploadType=multipart";
    return this._token().then(function (token) {
      return fetch(this.uploadBase + path, {
        method: existingId ? "PATCH" : "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "multipart/related; boundary=" + boundary },
        body: body
      }).then(function (r) { if (!r.ok) throw new Error("DRIVE_HTTP_" + r.status); return r.json(); });
    }.bind(this));
  };
  /* La sesión = el correo verificado guardado + su registro de miembro.
   * Si hay correo de Google pero aún NO hay registro, devuelve null y la
   * app abre el formulario de registro (getGoogleProfile lo distingue). */
  GoogleDriveAdapter.prototype.getSession = function () {
    var email = null;
    try { email = localStorage.getItem(LS_G_EMAIL); } catch (e) {}
    if (!email) return Promise.resolve(null);
    return this.getMember(email).then(function (m) {
      return (m && !m.expelled) ? m : null;
    }).catch(function () { return null; });
  };
  GoogleDriveAdapter.prototype.demoIdentities = function () { return Promise.resolve([]); };
  GoogleDriveAdapter.prototype.signInDemo = function () { return Promise.reject(new Error("GOOGLE_AUTH_PENDING")); };
  GoogleDriveAdapter.prototype.signOut = function () {
    this._stopRealtime();
    try {
      localStorage.removeItem(LS_G_EMAIL);
      localStorage.removeItem(LS_G_PROFILE);
      localStorage.removeItem(LS_G_AUTH);
    } catch (e) {}
    if (window.__NativeBridge.available()) {
      return window.__NativeBridge.call("googleSignOut")
        .then(function () { return true; }, function () { return true; });
    }
    return Promise.resolve(true);
  };
  /* Localiza (y con create=true, crea) la carpeta «directory» de la raíz
   * y su members.json. Devuelve {dir, file} con nulls si no existen. */
  GoogleDriveAdapter.prototype._membersFile = function (create) {
    var self = this;
    return this._findChild(this.rootId, "directory").then(function (dir) {
      if (dir) return dir;
      if (!create) return null;
      return self._api("/files", { method: "POST", json: {
        name: "directory", mimeType: "application/vnd.google-apps.folder", parents: [self.rootId]
      } });
    }).then(function (dir) {
      if (!dir) return { dir: null, file: null };
      return self._findChild(dir.id, "members.json").then(function (f) {
        return { dir: dir, file: f };
      });
    });
  };
  /* Consulta de un miembro: con el portero desplegado, la lectura la
   * hace él (un miembro nuevo no puede leer members.json con su
   * token: el archivo no es suyo ni está compartido). Si el portero
   * no está configurado o falla, se cae a la vía directa (que sirve
   * al dueño de la carpeta). */
  GoogleDriveAdapter.prototype.getMember = function (email) {
    var self = this;
    /* v0.9.2: con el tiempo real activo y el miembro ya en el
     * directorio vivo de Firestore, la consulta se resuelve LOCAL
     * (la proyección pública es la misma): el «lookup» del portero
     * dejaba de ser un espejo y pasaba a ser una llamada por cada
     * pintado de mensajes. El registro maestro sigue mandando en
     * el portero para altas y credenciales (excepción declarada). */
    if (this._rt && this._membersRt && this._membersRt[email]) {
      var pub = this._projFromDoc(this._membersRt[email]);
      this._memberCache[email] = pub;
      return Promise.resolve(pub);
    }
    return this._gatekeeperUrl().then(function (url) {
      if (!url) return self._getMemberDirect(email);
      return self._gatekeeper("lookup", { email: email }).then(function (res) {
        return res.member ? JSON.parse(JSON.stringify(res.member)) : null;
      }).catch(function () { return self._getMemberDirect(email); });
    }).then(function (m) {
      if (m) {
        /* v0.7: el registro crudo puede traer secretos (hash/sal de
         * la contraseña, rescate): NUNCA llegan a la capa web; solo
         * el dato derivado hasPassword. */
        m.hasPassword = !!m.pwHash;
        delete m.pwHash; delete m.pwSalt; delete m.rescueHash;
        delete m.rescueSalt; delete m.rescueExp; delete m.pwFails; delete m.pwLockUntil;
        self._memberCache[m.email] = m;
      }
      return m;
    });
  };
  GoogleDriveAdapter.prototype._getMemberDirect = function (email) {
    var self = this;
    return this._membersFile(false).then(function (r) {
      if (!r.file) return null;
      return self._readJson(r.file.id).then(function (members) {
        var m = (members || {})[email];
        return m ? JSON.parse(JSON.stringify(m)) : null;
      });
    });
  };
  /* Registro REAL (Batería 2 nº 1/3/6): mismas validaciones que el mock.
   * El correo llega verificado de la cuenta de Google; el registro se
   * guarda en directory/members.json y la sesión queda abierta.
   * v0.3: con el portero desplegado, el alta la hace ÉL (verifica el
   * token, escribe members.json en el Drive del admin y crea la
   * carpeta del miembro); sin portero, queda la vía directa de la
   * v0.2, que solo le sirve al dueño de la carpeta raíz. */
  GoogleDriveAdapter.prototype.registerMember = function (data) {
    data = data || {};
    var first = (data.firstName || "").trim(), last = (data.lastName || "").trim();
    var email = (data.email || "").trim().toLowerCase();
    var username = (data.username || "").trim().replace(/^@+/, "").toLowerCase();
    if (!first || !last || !data.birthdate || !email || !username) {
      return Promise.reject(new Error("REQUIRED_FIELDS"));
    }
    if (!data.photo) return Promise.reject(new Error("PHOTO_REQUIRED"));
    if (!/^[a-z0-9_.]{3,24}$/.test(username)) return Promise.reject(new Error("USERNAME_INVALID"));
    var self = this;
    return this._gatekeeperUrl().then(function (url) {
      if (!url) return self._registerMemberDirect(first, last, email, username, data);
      return self._gatekeeper("register", { member: {
        firstName: first, lastName: last, birthdate: data.birthdate,
        email: email, username: username, photo: data.photo,
        password: data.password || undefined
      } }).then(function (res) {
        try { localStorage.setItem(LS_G_EMAIL, email); } catch (e) {}
        var pub = JSON.parse(JSON.stringify(res.member));
        /* v0.7: sin secretos en la capa web (ver getMember). */
        pub.hasPassword = !!pub.pwHash || !!data.password;
        delete pub.pwHash; delete pub.pwSalt; delete pub.rescueHash;
        delete pub.rescueSalt; delete pub.rescueExp;
        return pub;
      });
    });
  };
  /* Vía directa (v0.2): escribe members.json con el token del propio
   * usuario. Solo funciona si ese usuario es el dueño de la carpeta
   * raíz (el admin); para cualquier otra cuenta, Drive devuelve la
   * carpeta como inexistente y el alta muere con DRIVE_HTTP_404 —
   * el fallo que el portero viene a resolver. */
  GoogleDriveAdapter.prototype._registerMemberDirect = function (first, last, email, username, data) {
    var self = this;
    return this._membersFile(true).then(function (r) {
      var read = r.file ? self._readJson(r.file.id) : Promise.resolve({});
      return read.then(function (members) {
        members = members || {};
        if (members[email]) throw new Error("EMAIL_TAKEN");
        var taken = Object.keys(members).some(function (e) {
          return (members[e].username || "") === username;
        });
        if (taken) throw new Error("USERNAME_TAKEN");
        var m = { email: email, name: first + " " + last, lastName: last, username: username,
                  birthdate: data.birthdate, phrase: "", photo: data.photo,
                  since: Date.now(), expelled: false,
                  privacy: { posts: "friends", albums: "friends", friendsList: "friends", requests: "all", emailVis: "nobody" } };
        if (data.password) {
          if (String(data.password).length < 6) throw new Error("PASSWORD_TOO_SHORT");
          m.pwSalt = saltHex();
          m.pwHash = sha256Hex(m.pwSalt + "::" + String(data.password));
        }
        members[email] = m;
        return self._writeJson(r.dir.id, "members.json", members, r.file ? r.file.id : null)
          .then(function () {
            try { localStorage.setItem(LS_G_EMAIL, email); } catch (e) {}
            var pub = JSON.parse(JSON.stringify(m));
            pub.hasPassword = !!pub.pwHash;
            delete pub.pwHash; delete pub.pwSalt;
            return pub;
          });
      });
    });
  };
  /* ==================== v0.4: la red entera por el portero ====================
   * La orquestación completa (ESPECIFICACION.md §3) corre por el
   * portero: es la única vía entre cuentas, porque el token de un
   * miembro no ve ni la raíz ni el espacio de otro (drive.file +
   * raíz sin compartir). Cada método es una acción del portero con
   * la MISMA forma de entrada/salida que el MockDrive: el portero
   * aplica las reglas (privacidad, solo-amigos para comentar,
   * límites) y devuelve los objetos ya formados (fotos incrustadas
   * como data URI). El actor lo verifica el portero desde el token;
   * el parámetro `me` se mantiene por paridad de interfaz.
   * Sin la URL del portero resuelta, estos métodos rechazan con
   * GATEKEEPER_NOT_CONFIGURED y la app pinta las vistas vacías
   * (soft()): la red se enciende en cuanto el portero v2 está
   * desplegado, sin otra versión de la app. */
  /* ================= v0.7: directorio, amigos y solicitudes ==========
   * Con tiempo real activo, TODO esto se sirve de Firestore (las
   * cachés _membersRt/_requestsRt alimentadas por listeners en
   * startRealtime): ningún cambio de pantalla espera al portero.
   * Las amistades viven en el campo friends de MI documento de
   * members; las solicitudes, en la colección requests. Sin tiempo
   * real queda la vía del portero de la v0.4, intacta. */
  GoogleDriveAdapter.prototype._projFromDoc = function (doc) {
    if (!doc) return null;
    /* Arreglo build 16 (P1 + nota d): la proyección pública ya NO
     * trae fecha de nacimiento, bloqueados, votos, guardados,
     * listas de chat, mejores amigos ni preferencias — viven en
     * memberPrivate de cada dueño. Lo único de cumpleaños que el
     * público ve es bdayMD («MM-DD», sin año ni día exacto… el día
     * y el mes son lo que la función de cumpleaños necesita).
     * Y emailVis nace en «nobody»: el correo solo se muestra si
     * su dueño lo activa en Privacidad (regla del dueño). */
    return { email: doc.email, name: doc.name || "", lastName: doc.lastName || "",
             username: doc.username || "", phrase: doc.phrase || "", photo: doc.photo || "",
             cover: doc.cover || null, since: doc.since || 0, expelled: !!doc.expelled,
             isAdmin: doc.email === window.JS_CONFIG.ADMIN_EMAIL,
             hasPassword: !!doc.hasPassword,
             bdayMD: doc.bdayMD || "",
             privacy: JSON.parse(JSON.stringify(doc.privacy || { posts: "friends", albums: "friends", friendsList: "friends", requests: "all", emailVis: "nobody", presenceVis: "friends" })) };
  };
  GoogleDriveAdapter.prototype._myDocRt = function () {
    return (this._membersRt && this._me) ? (this._membersRt[this._me] || null) : null;
  };
  GoogleDriveAdapter.prototype._friendsRt = function () {
    var doc = this._myDocRt();
    if (doc && doc.friends) return doc.friends.slice();
    return (this._friendsCache || []).slice();
  };
  /* Mis preferencias de avisos/chat: viven en MI documento
   * privado (build 16); el registro del portero (mi caché de
   * miembro) queda como respaldo de arranque. */
  GoogleDriveAdapter.prototype._myNotifPrefs = function () {
    if (this._myPrivateRt && this._myPrivateRt.notifPrefs) return this._myPrivateRt.notifPrefs;
    var mine = this._me ? this._memberCache[this._me] : null;
    return (mine && mine.notifPrefs) || null;
  };
  GoogleDriveAdapter.prototype._myChatPrefs = function () {
    if (this._myPrivateRt && this._myPrivateRt.chatPrefs) return this._myPrivateRt.chatPrefs;
    var mine = this._me ? this._memberCache[this._me] : null;
    return (mine && mine.chatPrefs) || null;
  };
  /* Mi lista de bloqueados conocida en este aparato: el espejo
   * _myBlocked (del portero) o mi documento privado. */
  GoogleDriveAdapter.prototype._myBlockedList = function () {
    if (this._myBlocked) return this._myBlocked;
    if (this._myPrivateRt && Array.isArray(this._myPrivateRt.blocked)) return this._myPrivateRt.blocked;
    return null;
  };
  GoogleDriveAdapter.prototype._blockedEitherRt = function (a, b) {
    /* Build 16: los bloqueos de OTROS ya no se pueden leer en su
     * documento público (son privados); en el cliente solo se
     * prueba MI lado — el contrario lo aplica el servidor (las
     * reglas leen memberPrivate con get()). */
    var mine = this._myBlockedList() || [];
    if (a === this._me) return mine.indexOf(b) >= 0;
    if (b === this._me) return mine.indexOf(a) >= 0;
    return false;
  };
  /* Relación mía con otro, con la misma semántica que el portero:
   * friend / outgoing / incoming / none; las solicitudes con más de
   * 30 días caducan (Batería 2). */
  GoogleDriveAdapter.prototype._relationRt = function (other) {
    if (this._friendsRt().indexOf(other) >= 0) return "friend";
    var cutoff = Date.now() - 30 * 24 * 3600 * 1000, rel = "none";
    (this._requestsRt || []).forEach(function (r) {
      if (r.status !== "pending" || r.ts < cutoff) return;
      if (r.from === other) rel = "incoming";
      else if (r.to === other && rel === "none") rel = "outgoing";
    });
    return rel;
  };
  GoogleDriveAdapter.prototype.getDirectory = function (me) {
    var self = this;
    if (this._rt && this._membersRt) {
      /* Build 16: solo MI lista de bloqueados es consultable en
       * el cliente (la ajena es privada; el servidor la aplica en
       * mensajes/llamadas/solicitudes igualmente). */
      var myBlocked = this._myBlockedList() || [];
      var list = Object.keys(this._membersRt).map(function (e) { return self._membersRt[e]; })
        .filter(function (d) {
          return d.email !== me && !d.expelled &&
            myBlocked.indexOf(d.email) < 0;
        })
        .map(function (d) {
          var pub = self._projFromDoc(d);
          pub.relation = self._relationRt(d.email);
          self._memberCache[d.email] = pub;
          return pub;
        });
      return Promise.resolve(list);
    }
    /* v0.9.2: sin tiempo real no hay directorio que servir (vive en
     * Firestore desde la v0.7); nada de caer al portero. */
    return Promise.resolve([]);
  };
  GoogleDriveAdapter.prototype.getFriends = function (me) {
    var self = this;
    if (this._rt && this._membersRt) {
      var friends = this._friendsRt().map(function (e) { return self._membersRt[e]; })
        .filter(function (d) { return d && !d.expelled; })
        .map(function (d) {
          var pub = self._projFromDoc(d);
          self._memberCache[d.email] = pub;
          return pub;
        });
      this._friendsCache = friends.map(function (m) { return m.email; });
      this._friendsSeeded = true; /* nació de mi documento real */
      return Promise.resolve(friends);
    }
    /* v0.9.2: sin tiempo real, los amigos salen de la caché local
     * (el dato vivo está en Firestore desde la v0.7); sin portero. */
    return Promise.resolve((this._friendsCache || []).map(function (e) {
      return self._memberCache[e] || { email: e, name: e, photo: "" };
    }));
  };
  GoogleDriveAdapter.prototype.getProfileFriends = function (me, owner) {
    var self = this;
    if (this._rt && this._membersRt) {
      var doc = this._membersRt[owner];
      if (!doc || doc.expelled) return Promise.resolve(null);
      /* Misma disciplina que el portero (canSee_ 'friendsList'):
       * dueño y admin siempre; 'network' cualquier miembro;
       * 'onlyme' nadie más; 'friends' solo amigos del dueño. */
      var setting = (doc.privacy || {}).friendsList || "friends";
      var allowed = me === owner || me === window.JS_CONFIG.ADMIN_EMAIL ||
        setting === "network" ||
        (setting === "friends" && (doc.friends || []).indexOf(me) >= 0);
      if (!allowed) return Promise.resolve(null);
      return Promise.resolve((doc.friends || []).map(function (e) { return self._membersRt[e]; })
        .filter(function (d) { return d && !d.expelled; })
        .map(function (d) { return self._projFromDoc(d); }));
    }
    /* v0.9.2: sin el directorio vivo no se puede probar la
     * privacidad de la lista: se devuelve null (no visible), sin
     * portero. */
    return Promise.resolve(null);
  };
  GoogleDriveAdapter.prototype.sendRequest = function (from, to) {
    var self = this;
    if (this._rt && this._membersRt) {
      var target = this._membersRt[to];
      if (!target || target.expelled) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
      if (this._blockedEitherRt(from, to)) return Promise.reject(new Error("BLOCKED"));
      if (((target.privacy || {}).requests || "all") === "none") {
        return Promise.reject(new Error("REQUESTS_PAUSED"));
      }
      var rel = this._relationRt(to);
      if (rel === "friend" || rel === "outgoing" || rel === "incoming") return Promise.resolve(true);
      var doc = { id: uid("req"), from: from, to: to, parties: [from, to], status: "pending", ts: Date.now() };
      return this._rt.transport.createRequest(doc).then(function () {
        self._rtNotify(to, { type: "request", from: from });
        /* Espejo en segundo plano hacia el portero (sin bloquear el
         * pintado): sus comprobaciones de visibilidad (originales,
         * admin) siguen leyendo las amistades de su lado. */
        self._gatekeeper("sendRequest", { to: to }).catch(function () {});
        return true;
      });
    }
    /* v0.9.2: sin el directorio vivo no se puede crear la solicitud
     * (vive en Firestore desde la v0.7); la vía del portero como
     * camino principal sale — queda solo el espejo en segundo plano
     * de la rama RT, declarado excepción de registro. */
    return Promise.reject(new Error("NO_RT"));
  };
  /* v0.9.2 — FUERA el refresco legado de solicitudes: hasta la
   * v0.9.1 un temporizador de 60 s (y el arranque del tiempo real)
   * llamaba «incomingRequests» del portero para fusionar las
   * solicitudes creadas antes de la v0.7. Las solicitudes viven en
   * Firestore desde la v0.7 y el listener las mantiene al día: el
   * temporizador y la fusión se eliminan. Declarado en el informe:
   * una solicitud pendiente anterior a la v0.7 que nunca se hubiera
   * fusionado deja de listarse (en producción los dos únicos
   * miembros ya son amigos: sin efecto real). */
  GoogleDriveAdapter.prototype.getIncomingRequests = function (me) {
    var self = this;
    if (this._rt && this._requestsRt) {
      var cutoff = Date.now() - 30 * 24 * 3600 * 1000;
      return Promise.resolve(this._requestsRt.filter(function (r) {
        return r.to === me && r.status === "pending" && r.ts >= cutoff;
      }).map(function (r) {
        return { id: r.id, from: r.from, ts: r.ts,
                 member: self._projFromDoc(self._membersRt[r.from]) ||
                         self._memberCache[r.from] || { email: r.from, name: r.from, photo: "" } };
      }).filter(function (r) { return !!r.member; }));
    }
    return Promise.resolve([]);
  };
  GoogleDriveAdapter.prototype.respondRequest = function (me, requestId, accept) {
    var self = this;
    var reqRt = (this._rt && this._requestsRt)
      ? this._requestsRt.filter(function (r) { return r.id === requestId; })[0] : null;
    if (reqRt && reqRt.to === me && reqRt.status === "pending") {
      var req = reqRt;
      return this._rt.transport.updateRequest(requestId, { status: accept ? "accepted" : "rejected" })
        .then(function () {
          /* Espejo en segundo plano hacia el portero: localiza la
           * solicitud gemela de su lado y la responde igual, para
           * que sus amistades (visibilidad de originales, admin)
           * queden consistentes. Nunca bloquea ni hace fallar esto. */
          self._gatekeeper("incomingRequests", {}).then(function (res) {
            var twin = (res.requests || []).filter(function (r) {
              return r.from === req.from;
            })[0];
            if (twin) return self._gatekeeper("respondRequest", { requestId: twin.id, accept: !!accept });
            return null;
          }).catch(function () {});
          if (accept) {
            var friends = self._friendsRt();
            if (friends.indexOf(req.from) < 0) friends.push(req.from);
            self._friendsCache = friends;
            self._friendsSeeded = true; /* escritura deliberada */
            return self._rt.transport.updateMyMember({ friends: friends }).then(function () {
              self._rtNotify(req.from, { type: "request_accepted", from: me });
              self._ensureFeedListener();
              self._mirrorMember();
              return true;
            });
          }
          return true;
        });
    }
    /* v0.9.2: sin rama legada — las solicitudes que se listan son
     * las de Firestore; responder una que no está ahí (o sin
     * tiempo real) ya no va al portero. */
    return Promise.reject(new Error("REQUEST_NOT_FOUND"));
  };
  /* v0.6 — CAMINO CALIENTE de publicar: el post nace LOCAL con id de
   * cliente y se devuelve AL INSTANTE (la app lo pinta como
   * pendiente y la confirmación llega en segundo plano). La fuente
   * viva es Firestore: el documento lleva SOLO miniaturas. El
   * portero/Drive recibe la copia con los ORIGINALES de forma
   * ASÍNCRONA (custodia y panel del admin), honrando el mismo id
   * para que la foto original se pueda pedir luego (postPhoto).
   * Sin tiempo real, la única escritura es la del portero, también
   * en segundo plano tras el pintado optimista. Si algo falla, el
   * eco queda marcado (evento postEcho 'failed') y la app ofrece
   * reintentar: nunca desaparece en silencio. */
  GoogleDriveAdapter.prototype.createPost = function (me, data) {
    data = data || {};
    var self = this;
    var photos = (data.photos || []).filter(Boolean);
    var post = { id: uid("post"), author: me, text: data.text || "",
                 location: data.location || null, ts: Date.now(),
                 photos: photos.slice(), photoCount: photos.length,
                 likes: [], reactions: {}, comments: [], edited: false, deleted: false };
    if (data.video) post.video = { duration: data.video.duration || 0, poster: data.video.poster || null };
    /* v0.9.4: encuesta simple (2–4 opciones); el texto del post es
     * la pregunta y cada voto vive en el documento del votante. */
    var poll = cleanPoll(data.poll);
    if (poll) post.poll = poll;
    /* v0.8: los ORIGINALES suben a MI Publicado/posts (mi Drive,
     * mi cuota) y el documento de Firestore lleva las referencias
     * (media[].fileId). El portero ya no recibe archivos. */
    var work = this._myFolders().then(function (ids) {
      var media = [];
      var chain = Promise.resolve();
      photos.forEach(function (src, i) {
        chain = chain.then(function () {
          return self._uploadDataUri(ids.posts, post.id + "-" + i + ".jpg", src)
            .then(function (up) { media.push({ kind: "photo", fileId: up.id, owner: me }); });
        });
      });
      if (data.video) {
        chain = chain.then(function () {
          var blob = data.video.blob || self._dataUriToBlob(data.video.dataUri || "");
          return self._uploadBlob(ids.posts, post.id + "-video.mp4", blob)
            .then(function (up) {
              media.push({ kind: "video", fileId: up.id, owner: me, duration: data.video.duration || 0 });
            });
        });
      }
      return chain.then(function () { return media; });
    });
    if (this._rt) {
      work.then(function (media) {
        return Promise.all(photos.map(function (src) { return self._makeThumb(src); }))
          .then(function (thumbs) {
            var posterJob = (data.video && data.video.poster)
              ? self._makeThumb(data.video.poster).catch(function () { return null; })
              : Promise.resolve(null);
            return posterJob.then(function (poster) {
              return self._rt.transport.putPost({
                id: post.id, author: me, text: post.text || "",
                location: post.location || null, ts: post.ts,
                thumbs: thumbs, photoCount: photos.length,
                media: media, videoPoster: poster, poll: post.poll || null,
                pollCounts: post.poll ? post.poll.options.map(function () { return 0; }) : null,
                likes: [], reactions: {}, comments: [],
                edited: false, deleted: false
              });
            });
          });
      }).then(function () {
        (self._friendsCache || []).forEach(function (f) {
          self._rtNotify(f, { type: "friend_post", from: me, postId: post.id });
        });
        self._emit({ kind: "postEcho", id: post.id, status: "confirmed" });
      }).catch(function () {
        self._emit({ kind: "postEcho", id: post.id, status: "failed" });
      });
    } else {
      work.then(function () {
        self._emit({ kind: "postEcho", id: post.id, status: "confirmed" });
      }, function () {
        self._emit({ kind: "postEcho", id: post.id, status: "failed" });
      });
    }
    return Promise.resolve(post);
  };
  GoogleDriveAdapter.prototype.editPost = function (me, postId, data) {
    var self = this;
    /* v0.8: los posts nuevos viven en Firestore (sin copia en el
     * portero): se editan ahí. Los legados siguen por el portero. */
    if (this._rt && this._fsPost(postId)) {
      return this._rt.transport.mutatePost(postId, function (doc, by) {
        if (doc.author !== by) return null;
        doc.text = (data && data.text) || ""; doc.edited = true; return doc;
      }).then(function (doc) {
        return { id: doc.id, author: doc.author, text: doc.text, edited: true };
      });
    }
    return this._gatekeeper("editPost", { postId: postId, text: (data && data.text) || "" })
      .then(function (res) { return res.post; });
  };
  GoogleDriveAdapter.prototype.deletePost = function (me, postId) {
    var self = this;
    if (this._rt && this._fsPost(postId)) {
      return this._rt.transport.mutatePost(postId, function (doc, by) {
        if (doc.author !== by && by !== window.JS_CONFIG.ADMIN_EMAIL) return null;
        doc.deleted = true; return doc;
      }).then(function () { return true; });
    }
    return this._gatekeeper("deletePost", { postId: postId }).then(function () { return true; });
  };
  /* Feed: con tiempo real activo, la fuente viva es la caché de
   * Firestore (los listeners la mantienen al día) y NO se espera al
   * portero para pintar — esa espera era la lentitud que el dueño
   * reportó en la v0.5. Sin tiempo real manda el portero, y su
   * última respuesta queda cacheada para el pintado al instante. */
  GoogleDriveAdapter.prototype.getFeed = function (me) {
    var self = this;
    if (this._rt) {
      this._ensureFeedListener();
      return Promise.resolve(this.getFeedCached());
    }
    /* v0.9.2: sin tiempo real, el feed se queda con su caché local
     * (lo último pintado); el portero ya no es la fuente del feed. */
    return Promise.resolve(this.getFeedCached());
  };
  /* Lo que la vista pinta SIN esperar a la red: la caché viva (con
   * los comentarios míos aún en vuelo fusionados). */
  GoogleDriveAdapter.prototype.getFeedCached = function () {
    /* v0.9.2 (Frente 5, causa raíz del arranque): la caché se
     * sirve aunque la sesión de tiempo real aún no haya conectado
     * — la PRIMERA pintura sale de la foto local sembrada, no de
     * la caché legada vacía. Sin foto ni sesión, lo de siempre. */
    if (this._rt || this._feedCache) {
      var self = this;
      var posts = (this._feedCache || []).filter(function (d) { return !d.deleted; })
        .map(function (d) { return self._fsToAppPost(d); });
      return this._withEchoComments(posts);
    }
    return this._withEchoComments(this._mergeExtraComments(this._feedCacheGk || []));
  };
  /* Fusiona en cada post los comentarios míos que aún vuelan (eco):
   * se pintan al instante como pendientes; cuando el comentario real
   * aparece (mismo id, o mismo texto/autor en la ventana de fusión),
   * el eco se retira solo. Un eco fallido se queda, marcado. */
  GoogleDriveAdapter.prototype._withEchoComments = function (posts) {
    var self = this;
    (posts || []).forEach(function (p) {
      var base = (p.comments || []).filter(function (c) { return !c._echo; });
      var echoes = self._echoComments[p.id] || [];
      if (!echoes.length) { p.comments = base; return; }
      var kept = echoes.filter(function (ec) {
        return !base.some(function (c) {
          return c.id === ec.id ||
            (c.author === ec.author && c.text === ec.text && Math.abs((c.ts || 0) - ec.ts) < 30000);
        });
      });
      if (kept.length !== echoes.length) self._echoComments[p.id] = kept;
      p.comments = base.concat(kept);
    });
    return posts;
  };
  /* v0.9.4 build 18 — ¿dos comentarios son «el mismo»? Por id, o
   * por la heurística de fusión de siempre (autor + texto + ts en
   * 30 s): el portero legado acuña su propio id al confirmar. */
  GoogleDriveAdapter.prototype._sameComment = function (a, b) {
    return !!a && !!b && (a.id === b.id ||
      (a.author === b.author && a.text === b.text &&
       Math.abs((a.ts || 0) - (b.ts || 0)) < 30000));
  };
  /* v0.9.4 build 18 — fusiona en cada post las fuentes de
   * comentarios que NO viven en su documento: los de la
   * subcolección de Firestore ya escuchados y los legados
   * confirmados en este aparato. La lista resultante es un array
   * NUEVO ordenado por ts (estable): la copia cacheada del post
   * nunca se contamina y ningún comentario se duplica ni se
   * pierde — los viejos del array `comments` se siguen viendo. */
  GoogleDriveAdapter.prototype._mergeExtraComments = function (posts) {
    var self = this;
    (posts || []).forEach(function (p) {
      var extra = (self._postComments[p.id] || []).concat(self._localComments[p.id] || []);
      if (!extra.length) return;
      var merged = (p.comments || []).slice();
      extra.forEach(function (c) {
        var dup = merged.some(function (b) { return self._sameComment(b, c); });
        if (!dup) merged.push(c);
      });
      var indexed = merged.map(function (c, i) { return { c: c, i: i }; });
      indexed.sort(function (x, y) {
        return ((x.c.ts || 0) - (y.c.ts || 0)) || (x.i - y.i);
      });
      p.comments = indexed.map(function (x) { return x.c; });
    });
    return posts;
  };
  /* v0.9.4 build 18 — listener de la subcolección de comentarios
   * de UN post: lo que llega se guarda y se emite como evento de
   * feed; la app parchea SOLO la zona de comentarios de esa
   * tarjeta (el rótulo «Enviando» cae aquí, no en una
   * reconstrucción global). Sin transporte nuevo (build mezclado
   * en la suite), no hay suscripción y manda el array de siempre. */
  GoogleDriveAdapter.prototype._ensurePostComments = function (postId) {
    if (!this._rt || !postId || this._postCommentSubs[postId]) return;
    var tr = this._rt.transport;
    if (!tr || typeof tr.onPostComments !== "function") return;
    var self = this;
    try {
      this._postCommentSubs[postId] = tr.onPostComments(postId, function (comments) {
        self._postComments[postId] = comments || [];
        self._emit({ kind: "feed" });
      });
    } catch (e) { /* post ilegible para mí: sin listener */ }
  };
  GoogleDriveAdapter.prototype._ensureCommentsForPosts = function (list) {
    var self = this;
    (list || []).forEach(function (d) { if (d && d.id) self._ensurePostComments(d.id); });
  };
  /* v0.9.4 build 18 — el post en forma de app desde CUALQUIER
   * caché conocida (feed, muros, panel, legados del portero), con
   * los comentarios extra y mis ecos ya fusionados: es la copia
   * que la app usa para parchear la zona de comentarios de una
   * tarjeta sin reconstruir la vista. */
  GoogleDriveAdapter.prototype.getPostCached = function (postId) {
    var doc = this._fsPost(postId);
    if (doc) return this._withEchoComments([this._fsToAppPost(doc)])[0];
    var pools = [this._feedCacheGk].concat(
      Object.keys(this._wallGkCache).map(function (k) { return this._wallGkCache[k]; }),
      [this._allPostsGkCache]);
    for (var i = 0; i < pools.length; i++) {
      var list = pools[i] || [];
      for (var j = 0; j < list.length; j++) {
        if (list[j] && list[j].id === postId) {
          var cp = Object.assign({}, list[j]);
          cp.comments = (list[j].comments || []).slice();
          return this._withEchoComments(this._mergeExtraComments([cp]))[0];
        }
      }
    }
    return null;
  };
  /* El muro y el panel de posts fusionan los posts de Firestore
   * con los LEGADOS (pre-Firestore), cuya ÚNICA fuente sigue
   * siendo el almacén del portero — por eso «wall»/«allPosts» se
   * quedan como excepción declarada (c). v0.9.2: la lectura legada
   * se hace UNA vez por sesión y dueño (caché), no en cada
   * pintado; la parte viva sigue llegando por los listeners. */
  GoogleDriveAdapter.prototype._legacyWall = function (owner) {
    var self = this;
    if (this._wallGkCache[owner] !== undefined) {
      return Promise.resolve(this._wallGkCache[owner]);
    }
    return this._gatekeeper("wall", { email: owner }).then(function (res) {
      var gkPosts = res.posts === undefined ? [] : res.posts;
      self._wallGkCache[owner] = gkPosts;
      /* Build 19 (A7): al llegar la parte legada se avisa (la
       * vista abierta de ese muro corrige su sección, candado
       * de privacidad incluido). */
      self._emit({ kind: "wall", email: owner });
      return gkPosts;
    });
  };
  GoogleDriveAdapter.prototype.getWall = function (me, owner) {
    var self = this;
    if (!this._rt) return this._legacyWall(owner);
    this._ensureWallListener(owner);
    /* Build 19 (A7): el muro ya NO espera al portero en serie —
     * antes getWall aguardaba la vuelta legada (1,5–2,6 s) antes
     * de fusionar lo que Firestore ya tenía, y la fusión leía la
     * caché de muro recién suscrita (aún fría): el perfil pintaba
     * el muro vacío o tarde. Ahora las dos fuentes corren a la
     * vez y manda la PRIMERA que llega con datos: si Firestore
     * entrega primero, se fusiona con lo legado que haya (o sin
     * ello); si el portero llega primero y dice «candado»
     * (null), el candado manda al instante. Cuando el portero
     * llega DESPUÉS de haberse resuelto, su respuesta queda en
     * la caché y el evento «wall» deja que la vista corrija
     * (candado incluido) sin esperar a nadie. */
    if (Object.prototype.hasOwnProperty.call(this._wallCache, owner) &&
        this._wallGkCache[owner] !== undefined) {
      return Promise.resolve(this._wallGkCache[owner] === null ? null
        : this._mergePosts(this._wallGkCache[owner] || [], this._wallCache[owner] || []));
    }
    var legacyP = this._legacyWall(owner);
    var fsP = Object.prototype.hasOwnProperty.call(this._wallCache, owner)
      ? Promise.resolve()
      : new Promise(function (resolve) {
          (self._wallWaiters = self._wallWaiters || {});
          (self._wallWaiters[owner] = self._wallWaiters[owner] || []).push(resolve);
          setTimeout(resolve, 4000);
        });
    return Promise.race([legacyP, fsP]).then(function () {
      var gk = self._wallGkCache[owner];
      if (gk === null) return null;   /* candado por privacidad: manda el portero */
      return self._mergePosts(gk || [], self._wallCache[owner] || []);
    });
  };
  /* v0.9.4 b17 (espec de rendimiento, reglas 1 y 4): pintado al
   * instante del muro SIN esperar al portero — fusión síncrona de
   * lo ya conocido: la caché legada si ya llegó y los posts vivos
   * de Firestore. Si el portero aún no ha dicho nada del dueño, se
   * pinta la parte viva y el refresco en segundo plano corrige
   * (incluido el candado de privacidad, que manda al llegar). */
  GoogleDriveAdapter.prototype.getWallCached = function (me, owner) {
    var gk = this._wallGkCache[owner];
    if (gk === null) return null;
    return this._mergePosts(gk || [], this._wallCache[owner] || []);
  };
  GoogleDriveAdapter.prototype.getAllPostsCached = function () {
    return this._mergePosts(this._allPostsGkCache || [], this._allPostsCache || []);
  };
  GoogleDriveAdapter.prototype._legacyAllPosts = function () {
    var self = this;
    if (this._allPostsGkCache !== null) return Promise.resolve(this._allPostsGkCache);
    return this._gatekeeper("allPosts", {}).then(function (res) {
      self._allPostsGkCache = res.posts || [];
      return self._allPostsGkCache;
    }, function () { return []; });
  };
  GoogleDriveAdapter.prototype.getAllPosts = function () {
    var self = this;
    var gk = this._legacyAllPosts();
    if (!this._rt) return gk;
    this._ensureAllPostsListener();
    return gk.then(function (gkPosts) {
      return self._mergePosts(gkPosts, self._allPostsCache || []);
    });
  };
  /* Aplica una mutación a TODAS las copias en caché de un post de
   * Firestore (feed, muros, panel): es lo que pinta la UI optimista
   * antes de que el transporte confirme. */
  GoogleDriveAdapter.prototype._mutatePools = function (postId, fn) {
    var self = this;
    var pools = [this._feedCache, this._allPostsCache].concat(
      Object.keys(this._wallCache).map(function (k) { return self._wallCache[k]; }));
    pools.forEach(function (list) {
      (list || []).forEach(function (d) { if (d.id === postId) fn(d); });
    });
  };
  /* Interacciones OPTIMISTAS (v0.6): si el post vive en Firestore,
   * la mutación se pinta YA en las cachés (la app repinta al
   * instante, < 300 ms) y el transporte confirma en segundo plano;
   * si la confirmación falla, se revierte y se avisa. Si es un post
   * heredado de la v0.4 (solo existe en Drive), va por el portero
   * como hasta ahora y la app pinta su copia local mientras tanto. */
  GoogleDriveAdapter.prototype.toggleLike = function (me, postId) {
    var self = this;
    if (this._rt && this._fsPost(postId)) {
      var flip = function (doc) {
        var i = doc.likes.indexOf(me);
        if (i < 0) doc.likes.push(me);
        else doc.likes.splice(i, 1);
        return doc;
      };
      this._mutatePools(postId, flip);
      this._emit({ kind: "feed" });
      return this._rt.transport.mutatePost(postId, flip).then(function (doc) {
        var added = doc.likes.indexOf(me) >= 0;
        if (added && doc.author !== me) self._rtNotify(doc.author, { type: "like", from: me, postId: postId });
        return self._fsToAppPost(doc);
      }).catch(function (err) {
        self._mutatePools(postId, flip);
        self._emit({ kind: "feed" });
        /* v0.9.2 (Frente 3): el aviso enseña el código REAL del
         * error, no un genérico. */
        self._actionError(String((err && (err.code || err.message)) || "ACTION_FAILED"));
        throw err;
      });
    }
    return this._gatekeeper("toggleLike", { postId: postId }).then(function (res) { return res.post; });
  };
  GoogleDriveAdapter.prototype.toggleReaction = function (me, postId, emoji) {
    var self = this;
    if (this._rt && this._fsPost(postId)) {
      var flip = function (doc) {
        doc.reactions[emoji] = doc.reactions[emoji] || [];
        var i = doc.reactions[emoji].indexOf(me);
        if (i < 0) doc.reactions[emoji].push(me); else doc.reactions[emoji].splice(i, 1);
        if (!doc.reactions[emoji].length) delete doc.reactions[emoji];
        return doc;
      };
      this._mutatePools(postId, flip);
      this._emit({ kind: "feed" });
      return this._rt.transport.mutatePost(postId, flip).then(function (doc) {
        var added = ((doc.reactions[emoji] || []).indexOf(me) >= 0);
        if (added && doc.author !== me) {
          self._rtNotify(doc.author, { type: "reaction", from: me, postId: postId, text: emoji });
        }
        return self._fsToAppPost(doc);
      }).catch(function (err) {
        self._mutatePools(postId, flip);
        self._emit({ kind: "feed" });
        self._actionError(String((err && (err.code || err.message)) || "ACTION_FAILED"));
        throw err;
      });
    }
    return this._gatekeeper("toggleReaction", { postId: postId, emoji: emoji })
      .then(function (res) { return res.post; });
  };
  GoogleDriveAdapter.prototype.canComment = function (me, postId) {
    if (this._rt) {
      var doc = this._fsPost(postId);
      if (doc) {
        /* La amistad es simétrica: si el autor está entre MIS amigos,
         * yo estoy entre los suyos. El transporte vuelve a exigir la
         * regla al mutar (doble y reglas de Firestore). */
        return Promise.resolve(me === doc.author ||
          (this._friendsCache || []).indexOf(doc.author) >= 0);
      }
    }
    return this._gatekeeper("canComment", { postId: postId }).then(function (res) { return !!res.can; });
  };
  /* Comentar OPTIMISTA (v0.6): el comentario nace como eco local
   * (se pinta al instante, marcado «enviando») y la escritura real
   * va en segundo plano — por el transporte si el post vive en
   * Firestore, por el portero si es heredado. Si falla, el eco queda
   * marcado como fallido con reintento (retryComment); si confirma,
   * el eco se retira solo al fusionar (mismo id). */
  GoogleDriveAdapter.prototype.addComment = function (me, postId, text, opts) {
    opts = opts || {};
    var comment = { id: uid("c"), author: me, text: (text || "").trim(),
                    photo: opts.photo || null, parentId: opts.parentId || null,
                    ts: Date.now(), _echo: true, pending: true };
    if (!comment.text && !comment.photo) return Promise.reject(new Error("EMPTY_COMMENT"));
    (this._echoComments[postId] = this._echoComments[postId] || []).push(comment);
    this._emit({ kind: "feed" });
    return this._writeComment(me, postId, comment);
  };
  GoogleDriveAdapter.prototype._writeComment = function (me, postId, comment) {
    var self = this;
    var fail = function (err) {
      if (String(err && err.message).indexOf("COMMENT_NOT_ALLOWED") >= 0) {
        /* No reintentable: el eco se retira en vez de quedar fallido. */
        var pool = self._echoComments[postId] || [];
        self._echoComments[postId] = pool.filter(function (c) { return c.id !== comment.id; });
        self._emit({ kind: "feed" });
        throw err;
      }
      comment.failed = true; comment.pending = false;
      self._emit({ kind: "feed" });
      throw err;
    };
    if (this._rt && this._fsPost(postId)) {
      /* v0.9.4 build 18: el comentario se escribe como documento
       * de la subcolección posts/{id}/comments — confirmar ya NO
       * lee ni reescribe el documento entero del post. La
       * notificación al autor sale en segundo plano (ya era
       * «fire-and-forget» por dentro): no espera en serie tras la
       * escritura. Si la escritura se DENIEGA (las reglas de la
       * subcolección están escritas en el repo pero aún no
       * publicadas), se cae al array `comments` de siempre, que
       * las reglas publicadas sí permiten: el comentario llega
       * igual y la fusión al pintar desduplica por id. */
      var author = this._fsPost(postId).author;
      var cdoc = { id: comment.id, author: me, text: comment.text,
                   photo: comment.photo, parentId: comment.parentId, ts: comment.ts };
      this._ensurePostComments(postId);
      var tr = this._rt.transport;
      var write = (typeof tr.addPostComment === "function")
        ? tr.addPostComment(postId, cdoc)
        : Promise.reject(new Error("PERMISSION_DENIED"));
      return write.catch(function (err) {
        var denied = /permission|denied/i.test(String((err && (err.code || err.message)) || err));
        if (!denied) throw err;
        return tr.mutatePost(postId, function (doc) {
          if (!doc.comments.some(function (c) { return c.id === cdoc.id; })) doc.comments.push(cdoc);
          return doc;
        }).then(function () { return cdoc; });
      }).then(function () {
        if (author !== me) {
          self._rtNotify(author, { type: "comment", from: me, postId: postId, text: comment.text.slice(0, 80) });
        }
        var cur = self._fsPost(postId);
        return cur ? self._fsToAppPost(cur) : null;
      }).catch(fail);
    }
    return this._gatekeeper("addComment", { postId: postId, text: comment.text,
      parentId: comment.parentId || null, photo: comment.photo || null })
      .then(function (res) {
        /* Build 18: la respuesta del portero es pesada (el post
         * entero con las fotos re-codificadas) y NO hace falta
         * para confirmar en pantalla: de ella solo se toma la
         * lista de comentarios, se jubila el eco en local y la app
         * parchea la zona de comentarios de la tarjeta — la foto
         * ni se toca. El eco y su resolución de estado funcionan
         * como en los posts de Firestore. */
        self._confirmLegacyComment(postId, comment, res && res.post);
        return res && res.post;
      }).catch(fail);
  };
  /* v0.9.4 build 18 — confirmación LOCAL de un comentario legado:
   * el comentario real que el portero guardó (su id puede ser otro:
   * lo acuña el servidor) entra en _localComments y el eco se
   * retira al momento; cuando una lectura posterior del portero
   * traiga el post con ese comentario, la fusión lo desduplica.
   * Si la respuesta no trajera el post, el propio eco confirmado
   * (sin marcas) hace de copia local: el rótulo cae igual. */
  GoogleDriveAdapter.prototype._confirmLegacyComment = function (postId, echo, serverPost) {
    var real = null;
    if (serverPost && serverPost.comments) {
      var cands = serverPost.comments.filter(function (c) { return this._sameComment(c, echo); }.bind(this));
      cands.sort(function (a, b) {
        return Math.abs((a.ts || 0) - echo.ts) - Math.abs((b.ts || 0) - echo.ts);
      });
      real = cands[0] || null;
    }
    if (!real) {
      real = { id: echo.id, author: echo.author, text: echo.text,
               photo: echo.photo, parentId: echo.parentId, ts: echo.ts };
    }
    var pool = this._echoComments[postId] || [];
    this._echoComments[postId] = pool.filter(function (c) { return c.id !== echo.id; });
    var local = this._localComments[postId] = this._localComments[postId] || [];
    if (!local.some(function (c) { return this._sameComment(c, real); }.bind(this))) local.push(real);
    this._emit({ kind: "feed" });
  };
  GoogleDriveAdapter.prototype.retryComment = function (me, postId, commentId) {
    var echoes = this._echoComments[postId] || [];
    var ec = echoes.filter(function (c) { return c.id === commentId; })[0];
    if (!ec) return Promise.resolve(false);
    ec.failed = false; ec.pending = true;
    this._emit({ kind: "feed" });
    return this._writeComment(me, postId, ec);
  };
  /* Conversaciones (v0.9.2): la lista sale SOLO del listener de
   * Firestore. Hasta la v0.9.1, cada repintado de «Mensajes»
   * disparaba además la llamada «conversations» del portero y su
   * respuesta emitía el evento que volvía a repintar: un ciclo
   * emit→render→fetch→emit con el canal lento (Apps Script) en el
   * medio. Ese ciclo y la llamada se eliminan; el histórico legado
   * entra UNA vez por la importación de getMessages. */
  GoogleDriveAdapter.prototype.getConversations = function (me) {
    return Promise.resolve(this.getConversationsCached());
  };
  GoogleDriveAdapter.prototype.getConversationsCached = function () {
    var self = this;
    var byWith = {};
    /* v0.9.2 (Frente 5): la lista sembrada por la foto local se
     * sirve también antes de que conecte la sesión. */
    (this._convCache || []).forEach(function (c) {
      var member = self._memberCache[c["with"]] ||
        { email: c["with"], name: c["with"], photo: avatarURI("?", 262), phrase: "" };
      byWith[c["with"]] = { "with": c["with"], member: member, last: c.last, unread: c.unread };
    });
    return Object.keys(byWith).map(function (k) { return byWith[k]; })
      .sort(function (a, b) { return (b.last.ts || 0) - (a.last.ts || 0); });
  };
  /* ---- v0.9.2: importación ÚNICA del historial legado ----
   * El historial de la v0.4 vive solo en el portero (acción
   * «messages»). Al abrir una conversación por primera vez con la
   * v0.9.2, se trae UNA vez y se importa a la subcolección de
   * Firestore de la conversación: este teléfono solo puede crear
   * los mensajes con from == mi correo (la regla de creación lo
   * exige), con su id y su ts originales; los del otro los importa
   * SU teléfono cuando abra la v0.9.2 — mientras tanto se guardan
   * en una caché persistente de ESTE aparato para seguir
   * pintándolos sin volver a llamar. La marca de importación es
   * persistente por conversación: tras importar, abrir un chat
   * hace CERO llamadas al portero. Si la traída falla (red), no se
   * marca y se reintenta en la próxima apertura. */
  GoogleDriveAdapter.prototype._legacyImportKey = function () {
    return "js_v092_imported_" + (this._me || "");
  };
  GoogleDriveAdapter.prototype._legacyImportedMap = function () {
    if (this._legacyImportedLoaded) return this._legacyImported;
    this._legacyImportedLoaded = true;
    try {
      var saved = JSON.parse(localStorage.getItem(this._legacyImportKey()) || "{}");
      for (var k in saved) this._legacyImported[k] = true;
    } catch (e) {}
    return this._legacyImported;
  };
  GoogleDriveAdapter.prototype._legacyImportDone = function (convId) {
    return !!this._legacyImportedMap()[convId];
  };
  GoogleDriveAdapter.prototype._markLegacyImported = function (convId) {
    this._legacyImportedMap()[convId] = true;
    try { localStorage.setItem(this._legacyImportKey(), JSON.stringify(this._legacyImported)); } catch (e) {}
  };
  GoogleDriveAdapter.prototype._seedLegacyRemoteCache = function (convId) {
    if (this._gkMsgCache[convId] !== undefined) return;
    try {
      var saved = JSON.parse(localStorage.getItem("js_v092_remote_" + (this._me || "") + "_" + convId) || "null");
      if (saved) this._gkMsgCache[convId] = saved;
    } catch (e) {}
  };
  GoogleDriveAdapter.prototype._saveLegacyRemoteCache = function (convId, theirs) {
    try { localStorage.setItem("js_v092_remote_" + (this._me || "") + "_" + convId, JSON.stringify(theirs)); } catch (e) {}
  };
  GoogleDriveAdapter.prototype._importLegacyHistory = function (me, other) {
    var self = this;
    var convId = window.JSRealtime.convId(me, other);
    if (this._legacyImportDone(convId)) return Promise.resolve(null);
    if (this._legacyImporting[convId]) return this._legacyImporting[convId];
    var job = this._gatekeeper("messages", { "with": other }).then(function (res) {
      var raw = res.messages || [];
      var docs = [], theirs = [];
      raw.forEach(function (m) {
        if (!m || !m.id || !m.from || !m.to) return;
        var doc = { id: m.id, from: m.from, to: m.to, text: m.text || "",
                    photo: m.photo || null, audio: m.audio || null,
                    call: m.call || null, ts: m.ts || 0, seen: !!m.seen,
                    participants: [m.from, m.to] };
        if (m.media) doc.media = m.media;
        docs.push(doc);
        if (m.from !== me) theirs.push(doc);
      });
      /* Los del otro no los puedo crear yo: quedan en la caché
       * legada persistente de este aparato (se pintan igual). */
      self._gkMsgCache[convId] = theirs;
      self._saveLegacyRemoteCache(convId, theirs);
      var tr = self._rt && self._rt.transport;
      if (!tr || typeof tr.importMessages !== "function") {
        /* Transporte sin importación (dobles viejos): todo el
         * historial queda en la caché legada para pintarlo. */
        self._gkMsgCache[convId] = docs;
        self._markLegacyImported(convId);
        return { imported: 0, foreign: theirs.length, denied: [], localOnly: true };
      }
      return tr.importMessages(convId, docs).then(function (rep) {
        self._legacyImportReport[convId] = rep;
        /* Los rechazos por doc son denegaciones de regla
         * (permanentes): la conversación se marca igualmente para
         * no reintentar en bucle; el informe queda en memoria. */
        self._markLegacyImported(convId);
        return rep;
      });
    });
    this._legacyImporting[convId] = job;
    var clear = function () { delete self._legacyImporting[convId]; };
    job.then(clear, clear);
    return job;
  };
  /* Abrir una conversación: se registra el listener de su convId,
   * la primera vez se importa el historial legado (una sola
   * llamada al portero en la vida de la conversación en este
   * aparato) y se fusiona vivo (Firestore) + legado (caché) +
   * pendientes de mi bandeja de salida. El «visto» respeta mi
   * ajuste de Ajustes (chatPrefs.readReceipts): si lo apagué, mi
   * app no marca leído y el otro no ve el «visto». */
  GoogleDriveAdapter.prototype.getMessages = function (me, other) {
    var self = this;
    var convId = window.JSRealtime.convId(me, other);
    if (!this._rt) {
      /* Sin tiempo real: solo cachés locales (lo ya importado o
       * pintado en esta sesión); el portero ya no es la fuente. */
      return Promise.resolve(this._mergeMessagesGk(me, other));
    }
    this._openConv = convId;
    this._ensureMsgListener(convId);
    this._seedLegacyRemoteCache(convId);
    var job = this._legacyImportDone(convId)
      ? Promise.resolve(null)
      : this._importLegacyHistory(me, other).catch(function () { return null; });
    return job.then(function () {
      if (self._readReceiptsOn()) self._rt.transport.markSeen(convId, me).catch(function () {});
      return self._mergeMessages(me, other, []);
    });
  };
  GoogleDriveAdapter.prototype._readReceiptsOn = function () {
    var mine = this._me && this._memberCache[this._me];
    return !mine || !mine.chatPrefs || mine.chatPrefs.readReceipts !== false;
  };
  /* Sin tiempo real: histórico cacheado del portero + mis ecos en
   * vuelo (lo que la vista pinta sin esperar a la red). */
  GoogleDriveAdapter.prototype._mergeMessagesGk = function (me, other) {
    var convId = window.JSRealtime.convId(me, other);
    var byId = {};
    (this._gkMsgCache[convId] || []).forEach(function (m) { byId[m.id] = m; });
    var out = Object.keys(byId).map(function (k) { return byId[k]; });
    var echoes = this._echoMsgs[convId] || [];
    var kept = echoes.filter(function (ec) {
      return !out.some(function (m) {
        return m.from === ec.from && m.text === ec.text &&
               !!m.audio === !!ec.audio && !!m.photo === !!ec.photo &&
               Math.abs((m.ts || 0) - ec.ts) < 30000;
      });
    });
    if (kept.length !== echoes.length) this._echoMsgs[convId] = kept;
    return out.concat(kept).sort(function (a, b) { return a.ts - b.ts; });
  };
  /* Lo vivo sin tocar el portero: es lo que repinta el chat cuando
   * llega un mensaje por el listener (nada de peticiones por aviso:
   * esa era la enfermedad de la v0.4). */
  GoogleDriveAdapter.prototype.getMessagesLive = function (me, other) {
    if (!this._rt) return Promise.resolve(this._mergeMessagesGk(me, other));
    return Promise.resolve(this._mergeMessages(me, other, []));
  };
  GoogleDriveAdapter.prototype.getPendingMessages = function (me, other) {
    if (!this._rt) return [];
    var out = this._loadOutbox(me).filter(function (e) {
      return e.msg.to === other;
    }).map(function (e) {
      var m = JSON.parse(JSON.stringify(e.msg));
      m.pending = true;
      if (e.failed) m.failed = true;
      return m;
    });
    /* Build 19 (A4): los adjuntos AÚN SUBIENDO también son
     * mensajes pendientes: su burbuja existe desde el toque, con
     * el progreso de la subida, antes de entrar en la bandeja. */
    var self = this;
    Object.keys(this._uploadPending || {}).forEach(function (id) {
      var e = self._uploadPending[id];
      if (!e || e.msg.to !== other) return;
      if (out.some(function (m) { return m.id === id; })) return;
      var m = JSON.parse(JSON.stringify(e.msg));
      m.pending = true;
      m.progress = e.progress || 0;
      if (e.failed) { m.failed = true; m.pending = false; }
      out.push(m);
    });
    return out.sort(function (a, b) { return a.ts - b.ts; });
  };
  /* Envío OPTIMISTA con bandeja de salida: el mensaje se devuelve
   * al instante (la app lo pinta ya como «enviando») y se confirma
   * por detrás. Con tiempo real, la bandeja FIFO de la v0.5 (con la
   * v0.6: un fallo PERMANENTE — sin amistad, bloqueado, denegado —
   * marca la entrada como fallida y NO bloquea la cola; la burbuja
   * queda visible con «Reintentar», nunca desaparece en silencio).
   * Sin tiempo real (v0.9.2) ya no hay envío: el eco nace marcado
   * fallido, sin prometer un canal que la orden del dueño retiró. */
  GoogleDriveAdapter.prototype.sendMessage = function (me, to, text, opts) {
    opts = opts || {};
    var self = this;
    if (!this._rt) {
      /* v0.9.2: sin tiempo real ya no hay vía del portero para
       * enviar (la acción «sendMessage» sale de la ruta): el eco
       * nace marcado FALLIDO — honesto desde el primer instante,
       * nunca colgado en «Sending...» — y al volver el tiempo real
       * el usuario puede descartarlo. Declarado en el informe como
       * parte del modo degradado sin RT. */
      var convId0 = window.JSRealtime.convId(me, to);
      var echo = { id: uid("m"), from: me, to: to, text: text || "",
                   photo: opts.photo || null, audio: opts.audio || null,
                   call: opts.call || null, quote: opts.quote || null,
                   ts: Date.now(), seen: false, pending: false, failed: true, _echo: true };
      (this._echoMsgs[convId0] = this._echoMsgs[convId0] || []).push(echo);
      this._emit({ kind: "messages", convId: convId0 });
      return Promise.resolve(JSON.parse(JSON.stringify(echo)));
    }
    var msg = { id: uid("m"), from: me, to: to, text: text || "",
                photo: opts.photo || null, audio: opts.audio || null,
                call: opts.call || null,
                /* v0.9.4: cita al responder — campo extra del mensaje;
                 * el transporte lo escribe entero y la regla de
                 * creación no restringe campos (verificado). */
                quote: opts.quote || null,
                ts: Date.now(), seen: false,
                participants: [me, to] };
    if (opts.photo || opts.video) {
      /* v0.8: el adjunto vive en MI Mensajes/<destinatario> (solo
       * él lo lee); el mensaje lleva la miniatura/portada y la
       * referencia.
       * Build 19 (A4 de la auditoría): la burbuja nace AL INSTANTE
       * con la miniatura local y el progreso de la subida dentro
       * (el patrón del editor de reels, llevado al chat) — hasta
       * el build 18 el mensaje NO EXISTÍA hasta que la subida
       * entera terminaba: ni burbuja, ni progreso, ni rastro. La
       * subida corre en segundo plano; al completar, el mensaje
       * entra en la bandeja con el mismo id (la burbuja no salta
       * ni se duplica) y la confirmación sigue su camino normal.
       * Si la subida falla, la burbuja queda «fallido» con
       * reintento mientras viva la sesión (el adjunto nunca salió
       * del teléfono: no hay nada que persistir). */
      var self2 = this;
      var thumbSrc = opts.video ? (opts.video.poster || null) : opts.photo;
      var thumbJob = thumbSrc
        ? self2._makeThumb(thumbSrc).catch(function () { return thumbSrc; })
        : Promise.resolve(null);
      return thumbJob.then(function (th) {
        msg.photo = th || thumbSrc || null;
        var entry = { msg: msg, opts: opts, progress: 0, failed: false, _bucket: -1 };
        self2._uploadPending[msg.id] = entry;
        self2._emit({ kind: "messages", convId: window.JSRealtime.convId(me, to) });
        /* La burbuja vive de los eventos desde este instante, pero
         * la PROMESA conserva el contrato de siempre (build ≤18):
         * se resuelve con el mensaje CONFIRMADO, con su media y su
         * fileId, y se rechaza si la subida falla — quien la espera
         * (la suite Fase M, flujos que encadenan tras enviar) no
         * recibe una copia pendiente sin media. */
        return self2._runMsgUpload(me, entry);
      });
    }
    this._enqueueMessage(msg);
    var shown = JSON.parse(JSON.stringify(msg));
    shown.pending = true;
    return Promise.resolve(shown);
  };
  /* Build 19 (A4): la subida del adjunto, en segundo plano. El
   * progreso se emite por cubos de 5 % (la vista parchea solo esa
   * burbuja); al completar, el mensaje pasa a la bandeja con su
   * referencia de Drive y la entrada en vuelo se retira. */
  GoogleDriveAdapter.prototype._runMsgUpload = function (me, entry) {
    var self = this;
    var msg = entry.msg, opts = entry.opts, to = msg.to;
    var convId = window.JSRealtime.convId(me, to);
    var done = new Promise(function (res, rej) { entry._res = res; entry._rej = rej; });
    /* Quien reintenta sin esperar la promesa no debe dejar un
     * rechazo sin manejar; quien SÍ la espera (sendMessage) sigue
     * viendo el rechazo igualmente. */
    done.catch(function () {});
    var onProgress = function (frac) {
      entry.progress = frac;
      var bucket = Math.round(frac * 20);
      if (bucket !== entry._bucket) {
        entry._bucket = bucket;
        self._emit({ kind: "messages", convId: convId });
      }
    };
    this._msgFolderFor(to).then(function (folderId) {
      if (opts.video) {
        var blob = opts.video.blob || self._dataUriToBlob(opts.video.dataUri || "");
        return self._uploadBlob(folderId, msg.id + "-video.mp4", blob, onProgress)
          .then(function (up) { return { up: up, kind: "video" }; });
      }
      return self._uploadDataUri(folderId, msg.id + ".jpg", opts.photo, onProgress)
        .then(function (up) { return { up: up, kind: "photo" }; });
    }).then(function (r) {
      msg.media = { kind: r.kind, fileId: r.up.id, owner: me,
                    duration: opts.video ? (opts.video.duration || 0) : 0 };
      delete self._uploadPending[msg.id];
      self._enqueueMessage(msg);
      self._emit({ kind: "messages", convId: convId });
      if (entry._res) entry._res(JSON.parse(JSON.stringify(msg)));
    }).catch(function (err) {
      entry.failed = true;
      entry.progress = 0;
      self._emit({ kind: "messages", convId: convId });
      if (entry._rej) entry._rej(err instanceof Error ? err : new Error("UPLOAD_FAILED"));
    });
    return done;
  };
  /* Reintento manual de un mensaje marcado fallido. */
  GoogleDriveAdapter.prototype.retryMessage = function (me, other, msgId) {
    var self = this;
    if (this._rt) {
      /* Build 19 (A4): si el «fallido» es un adjunto cuya SUBIDA
       * falló (nunca entró en la bandeja), se reintenta la subida
       * con los datos que aún viven en esta sesión. */
      var up = this._uploadPending[msgId];
      if (up && up.failed) {
        up.failed = false; up.progress = 0; up._bucket = -1;
        this._emit({ kind: "messages", convId: window.JSRealtime.convId(me, other) });
        this._runMsgUpload(me, up);
        return Promise.resolve(true);
      }
      var list = this._loadOutbox(me);
      var found = false;
      list.forEach(function (e) {
        if (e.msg.id === msgId) { e.failed = false; e.attempts = 0; e.nextTry = 0; found = true; }
      });
      if (found) {
        this._saveOutbox(me, list);
        this._flushOutbox();
        this._emit({ kind: "messages", convId: window.JSRealtime.convId(me, other) });
      }
      return Promise.resolve(found);
    }
    var convId = window.JSRealtime.convId(me, other);
    var echoes = this._echoMsgs[convId] || [];
    var ec = echoes.filter(function (x) { return x.id === msgId; })[0];
    if (!ec) return Promise.resolve(false);
    /* v0.9.2: sin tiempo real no hay canal de envío (ver
     * sendMessage): el reintento no promete lo que no puede — el
     * eco se queda fallido y se repinta tal cual. */
    ec.failed = true; ec.pending = false;
    this._emit({ kind: "messages", convId: convId });
    return Promise.resolve(true);
  };
  /* v0.9.4 build 19 (A3 de la auditoría completa) — Ajustes,
   * Privacidad y Perfil dejan de esperar al portero: el cambio se
   * aplica PRIMERO en local (mi caché de miembro + el espejo de
   * Firestore, que es lo que la red lee) y se devuelve al instante;
   * el portero queda como ESPEJO en segundo plano — el patrón que
   * ya usan las solicitudes de amistad. Su respuesta, cuando
   * llega, corrige mi caché; si el espejo FALLA, se avisa por
   * _actionError (nada de fallos tragados en silencio). */
  GoogleDriveAdapter.prototype._localMember = function (me, patch) {
    var cur = this._memberCache[me];
    if (!cur) return null;
    var next = Object.assign({}, cur);
    Object.keys(patch || {}).forEach(function (k) {
      if (patch[k] !== undefined) next[k] = patch[k];
    });
    this._memberCache[me] = next;
    return next;
  };
  GoogleDriveAdapter.prototype._gkMirror = function (action, payload, me) {
    var self = this;
    return this._gatekeeper(action, payload).then(function (res) {
      if (res && res.member) {
        self._memberCache[me] = res.member;
        self._mirrorMember();
        self._emit({ kind: "directory" });
      }
      return res;
    }).catch(function (err) {
      self._actionError(String((err && err.message) || "GK_MIRROR"));
      return null;
    });
  };
  GoogleDriveAdapter.prototype.updateProfile = function (me, data) {
    data = data || {};
    var self = this;
    var patch = {};
    ["name", "phrase", "photo", "cover"].forEach(function (k) {
      if (data[k] !== undefined) patch[k] = data[k];
    });
    var local = this._localMember(me, patch);
    if (!local) {
      /* Sin miembro cacheado no hay local que pintar: el camino
       * de siempre, con su promesa y su error a la vista. */
      return this._gatekeeper("updateProfile", { name: data.name, phrase: data.phrase, photo: data.photo, cover: data.cover })
        .then(function (res) {
          if (res.member) self._memberCache[me] = res.member;
          self._mirrorMember();
          return res.member;
        });
    }
    this._mirrorMember();
    /* v0.8: el original de mi foto de perfil vive en MI
     * Publicado/perfil (la miniatura sigue en el directorio). */
    if (data.photo) {
      this._myFolders().then(function (ids) {
        return self._uploadDataUri(ids.perfil, "perfil-" + Date.now() + ".jpg", data.photo);
      }).catch(function () {});
    }
    this._gkMirror("updateProfile", { name: data.name, phrase: data.phrase, photo: data.photo, cover: data.cover }, me);
    return Promise.resolve(local);
  };
  GoogleDriveAdapter.prototype.updatePrivacy = function (me, privacy) {
    var self = this;
    var local = this._localMember(me, { privacy: privacy || {} });
    if (!local) {
      return this._gatekeeper("updatePrivacy", { privacy: privacy || {} })
        .then(function (res) {
          if (res.member) self._memberCache[me] = res.member;
          self._mirrorMember();
          self.touchPresence(me);
          return res.member;
        });
    }
    this._mirrorMember();
    /* Si mi presencia pasa a «nadie», el latido la retira. */
    this.touchPresence(me);
    this._gkMirror("updatePrivacy", { privacy: privacy || {} }, me);
    return Promise.resolve(local);
  };
  /* v0.8: los álbumes NUEVOS viven en Firestore + mi Drive; los
   * LEGADOS (del portero) se siguen listando fusionados para que
   * nadie pierda los suyos (solo lectura: el portero v6 ya no
   * acepta fotos nuevas). La forma devuelta es la de siempre:
   * photos: [{src, privacy, idx, fileId?}], coverIndex, privacy. */
  GoogleDriveAdapter.prototype._fsAlbumToApp = function (doc) {
    var photos = (doc.photos || []).map(function (p, i) {
      return { src: p.thumb, privacy: p.privacy || "inherit", idx: i, fileId: p.fileId || null };
    });
    /* Build 19 (A9): mis fotos de álbum AÚN SUBIENDO se funden al
     * final con su estado (subiendo/fallida): hasta el build 18
     * añadir una foto no pintaba nada hasta que la subida y la
     * transacción volvían. El eco se jubila al confirmar la
     * transacción (la foto real entra con su fileId). */
    var echoes = (doc.owner === this._me) ? ((this._echoAlbumPhotos || {})[doc.id] || []) : [];
    var self = this;
    echoes.forEach(function (e) {
      if (photos.some(function (p) { return p.fileId && p.fileId === e.fileId; })) return;
      photos.push({ src: e.thumb, privacy: "inherit", idx: photos.length, fileId: e.fileId || null,
                    pending: !!e.pending, failed: !!e.failed, _echo: true });
    });
    return { id: doc.id, owner: doc.owner, name: doc.name || "",
             privacy: doc.privacy || "friends",
             coverIndex: (doc.cover == null ? 0 : doc.cover),
             photos: photos,
             _fs: true };
  };
  /* v0.9 («todo reparado»): privacidad POR ÁLBUM y POR FOTO también
   * al servir álbumes de Firestore. Hasta la v0.8.1 el adaptador real
   * entregaba el álbum completo a cualquier miembro: las reglas de
   * Firestore dejan leer el documento a toda la red y _fsAlbumToApp
   * no filtraba (la regla solo existía en MockDrive y en el portero
   * legado). Aquí se aplica la MISMA semántica que MockDrive: la
   * privacidad efectiva del álbum = la suya o el ajuste global del
   * perfil del dueño; la de la foto = la suya o la efectiva del
   * álbum; el dueño y el admin lo ven todo; 'network' lo ve toda la
   * red; 'friends' solo los amigos del dueño (campo friends de SU
   * documento de miembro). Devuelve null si el álbum entero no es
   * visible para este visitante. */
  GoogleDriveAdapter.prototype._fsAlbumForViewer = function (doc, me, owner) {
    var app = this._fsAlbumToApp(doc);
    if (me === owner || me === window.JS_CONFIG.ADMIN_EMAIL) return app;
    var ownerDoc = (this._membersRt || {})[owner] || {};
    var globalSetting = (ownerDoc.privacy && ownerDoc.privacy.albums) || "friends";
    var friends = ownerDoc.friends || [];
    var allows = function (setting) {
      if (setting === "network") return true;
      if (setting === "onlyme" || setting === "nobody") return false;
      return friends.indexOf(me) >= 0; // 'friends'
    };
    var effAlbum = doc.privacy || globalSetting;
    if (!allows(effAlbum)) return null;
    app.photos = app.photos.filter(function (ph) {
      var effPhoto = (ph.privacy && ph.privacy !== "inherit") ? ph.privacy : effAlbum;
      return allows(effPhoto);
    });
    return app;
  };
  GoogleDriveAdapter.prototype._legacyAlbums = function (owner) {
    var self = this;
    if (this._albumsGkCache[owner] !== undefined) {
      return Promise.resolve(this._albumsGkCache[owner]);
    }
    return this._gatekeeper("albums", { email: owner })
      .then(function (res) {
        self._albumsGkCache[owner] = res.albums || [];
        return self._albumsGkCache[owner];
      })
      .catch(function () { return []; });
  };
  GoogleDriveAdapter.prototype.getAlbums = function (me, owner, opts) {
    var self = this;
    if (!this._rt) return this._legacyAlbums(owner);
    /* Build 19 (A7): los álbumes ya NO esperan la vuelta legada
     * al portero cuando Firestore tiene algo que enseñar: si el
     * listener ya cubre a este dueño, se sirve la fusión de
     * cachés al instante; si aún no entregó, corre una CARRERA
     * entre su primera entrega y el portero — si Firestore llega
     * primero CON álbumes, se sirve sin esperar al portero
     * (1,5–2,6 s medidos en la auditoría); si llega vacío, se
     * espera al legado por si los suyos viven ahí. Solo la
     * exportación (opts.awaitLegacy) espera siempre a ambos. */
    var covered = !!(this._albumsCache &&
      Object.prototype.hasOwnProperty.call(this._albumsCache, owner));
    if (covered && !(opts && opts.awaitLegacy)) {
      return Promise.resolve(this.getAlbumsCached(me, owner));
    }
    var merge = function (legacy, fsAlbums) {
      var byId = {};
      (legacy || []).forEach(function (a) { byId[a.id] = a; });
      (fsAlbums || []).forEach(function (d) {
        var app = self._fsAlbumForViewer(d, me, owner);
        if (app) byId[d.id] = app;
      });
      return Object.keys(byId).map(function (k) { return byId[k]; });
    };
    var fsJob = this._albumsFor(owner);
    var legacyJob = this._legacyAlbums(owner);
    if (opts && opts.awaitLegacy) {
      return Promise.all([legacyJob, fsJob]).then(function (res) { return merge(res[0], res[1]); });
    }
    return Promise.race([
      fsJob.then(function (fs) { return { src: "fs", fs: fs }; }),
      legacyJob.then(function (l) { return { src: "legacy", legacy: l }; })
    ]).then(function (r) {
      if (r.src === "fs" && r.fs && r.fs.length) {
        return merge(self._albumsGkCache[owner] || [], r.fs);
      }
      return Promise.all([legacyJob, fsJob]).then(function (res) { return merge(res[0], res[1]); });
    });
  };
  /* v0.9.4 b17: versión SÍNCRONA de getAlbums para el pintado al
   * instante (caché legada ya llegada + documentos de Firestore ya
   * escuchados, con el mismo filtro de privacidad del visor). */
  GoogleDriveAdapter.prototype.getAlbumsCached = function (me, owner) {
    var self = this;
    var byId = {};
    (this._albumsGkCache[owner] || []).forEach(function (a) { byId[a.id] = a; });
    ((this._albumsCache || {})[owner] || []).forEach(function (d) {
      var app = self._fsAlbumForViewer(d, me, owner);
      if (app) byId[d.id] = app;
    });
    return Object.keys(byId).map(function (k) { return byId[k]; });
  };
  GoogleDriveAdapter.prototype.createAlbum = function (me, name) {
    if (this._rt) return this.createAlbumFs(me, name).then(function (a) {
      return { id: a.id, name: a.name, photos: [], privacy: a.privacy, coverIndex: 0, _fs: true };
    });
    /* v0.9.2: crear álbumes es escritura de Firestore+Drive; sin
     * tiempo real no hay canal y no se cae al portero. */
    return Promise.reject(new Error("NO_RT"));
  };
  GoogleDriveAdapter.prototype._albumIsFs = function (albumId) {
    var cache = this._albumsCache || {};
    return Object.keys(cache).some(function (owner) {
      return (cache[owner] || []).some(function (d) { return d.id === albumId; });
    });
  };
  /* v0.9.2: las mutaciones de álbumes son SOLO de Firestore. Los
   * álbumes legados quedan de SOLO LECTURA (el portero v6 ya
   * rechazaba las fotos nuevas con USE_OWN_DRIVE; portada y
   * privacidad de un álbum legado ya no se editan — declarado en
   * el informe). Sin tiempo real, NO_RT. */
  GoogleDriveAdapter.prototype.addPhotoToAlbum = function (me, albumId, photo) {
    if (this._rt) return this.addPhotoToAlbumFs(me, albumId, photo);
    return Promise.reject(new Error("NO_RT"));
  };
  GoogleDriveAdapter.prototype.setAlbumCover = function (me, albumId, index) {
    if (this._rt && this._albumIsFs(albumId)) {
      return this.mutateAlbumFs(albumId, function (doc, by) {
        if (doc.owner !== by) return null; doc.cover = index; return doc;
      }).then(function () { return true; });
    }
    return Promise.reject(new Error("NO_RT"));
  };
  GoogleDriveAdapter.prototype.setAlbumPrivacy = function (me, albumId, value) {
    if (this._rt && this._albumIsFs(albumId)) {
      return this.mutateAlbumFs(albumId, function (doc, by) {
        if (doc.owner !== by) return null; doc.privacy = value; return doc;
      }).then(function () { return true; });
    }
    return Promise.reject(new Error("NO_RT"));
  };
  GoogleDriveAdapter.prototype.setPhotoPrivacy = function (me, albumId, index, value) {
    if (this._rt && this._albumIsFs(albumId)) {
      return this.mutateAlbumFs(albumId, function (doc, by) {
        if (doc.owner !== by) return null;
        if (doc.photos && doc.photos[index]) doc.photos[index].privacy = value;
        return doc;
      }).then(function () { return true; });
    }
    return Promise.reject(new Error("NO_RT"));
  };
  /* Historias (v0.6): con tiempo real, la fuente viva es Firestore
   * (documento con miniatura; el original queda en Drive vía el
   * archivo asíncrono del portero, con el mismo id) y la vista se
   * pinta desde la caché del listener. Sin tiempo real, el portero
   * de siempre, también cacheado para pintar al instante. */
  GoogleDriveAdapter.prototype.getStories = function (me) {
    var self = this;
    if (this._rt) {
      this._ensureStoriesListener();
      return Promise.resolve(this.getStoriesCached());
    }
    /* v0.9.2: sin tiempo real, las historias se quedan con la
     * caché local; el portero ya no es su fuente. Build 19: los
     * ecos locales se fusionan igual que en getStoriesCached. */
    return Promise.resolve(this._withEchoStories((this._storiesCache || []).slice()));
  };
  GoogleDriveAdapter.prototype.getStoriesCached = function () {
    /* v0.9.2 (Frente 5): las historias sembradas por la foto local
     * se sirven también antes de que conecte la sesión. */
    if (!this._rt && !this._storiesDocs) {
      var base = (this._storiesCache || []).slice();
      return this._withEchoStories(base);
    }
    var byAuthor = {};
    (this._storiesDocs || []).forEach(function (s) {
      (byAuthor[s.author] = byAuthor[s.author] || []).push(s);
    });
    var groups = Object.keys(byAuthor).map(function (email) {
      var items = byAuthor[email].slice().sort(function (a, b) { return b.ts - a.ts; });
      return { email: email, latest: items[0].ts,
               items: items.map(function (s) {
                 return { id: s.id, author: s.author, photo: s.thumb, ts: s.ts, _thumbs: true, media: s.media || null,
                          audience: s.audience || "friends" };
               }) };
    }).sort(function (a, b) { return b.latest - a.latest; });
    return this._withEchoStories(groups);
  };
  /* Build 19 (A2): mis historias en vuelo (o fallidas) se funden
   * en MI grupo: se ven al instante con su estado, y cuando el
   * documento real llega por el listener el eco ya se jubiló al
   * confirmar — si quedara alguno con el mismo id, manda el
   * documento (no se duplica). */
  GoogleDriveAdapter.prototype._withEchoStories = function (groups) {
    var self = this;
    var echoes = (this._echoStories || []).filter(function (e) { return e.author === self._me; });
    if (!echoes.length) return groups;
    var mine = null;
    (groups || []).forEach(function (g) { if (g.email === self._me) mine = g; });
    if (!mine) {
      mine = { email: this._me, latest: 0, items: [] };
      groups = (groups || []).concat([mine]);
    }
    echoes.forEach(function (e) {
      if (mine.items.some(function (s) { return s.id === e.id; })) return;
      mine.items.push({ id: e.id, author: e.author, photo: e.photo, ts: e.ts, _thumbs: false,
                        media: null, audience: e.audience, pending: !!e.pending,
                        failed: !!e.failed, _echo: true });
    });
    mine.items.sort(function (a, b) { return b.ts - a.ts; });
    mine.latest = mine.items.length ? mine.items[0].ts : mine.latest;
    groups.sort(function (a, b) { return b.latest - a.latest; });
    return groups;
  };
  GoogleDriveAdapter.prototype._ensureStoriesListener = function () {
    if (!this._rt || !this._me) return;
    var authors = [this._me].concat(this._friendsCache || []);
    /* Build 16: la lista de mejores amigos de cada autor es
     * PRIVADA (memberPrivate): ya no se puede calcular desde el
     * directorio quién me tiene en la suya. El transporte pide
     * las historias 'close' con UNA subconsulta por amigo: la
     * regla deja pasar las de los autores que sí me tienen y
     * deniega en silencio las demás (ver realtime.js). La clave
     * del listener es solo la lista de autores. */
    var key = authors.slice().sort().join(",");
    if (key === this._storiesKey && this._storiesDocs !== null) return;
    this._storiesKey = key;
    var self = this;
    try {
      this._rt.transport.onStories(authors, function (docs2) {
        self._storiesDocs = docs2 || [];
        self._emit({ kind: "feed" });
      });
    } catch (e) {}
  };
  /* v0.9.4 build 19 (A2 de la auditoría completa) — publicar una
   * historia nace como ECO local al instante (marcada «enviando»
   * en mi grupo, como los posts y los mensajes) y la subida va
   * detrás. Si la subida FALLA, el eco queda marcado fallido — a
   * la vista, con reintento — y la promesa RECHAZA: fuera el
   * `.catch(function () {})` que fingía éxito y la historia jamás
   * existía (medido en la auditoría: resolvía como éxito con la
   * subida rota). */
  GoogleDriveAdapter.prototype.addStory = function (me, photo, opts) {
    var audience = (opts && opts.audience === "close") ? "close" : "friends";
    var story = { id: uid("story"), author: me, photo: photo, ts: Date.now(), audience: audience };
    if (!this._rt) {
      /* Sin tiempo real no hay dónde publicar: la historia queda
       * como eco local de este aparato (la caché sin RT es la
       * fuente declarada de ese modo degradado). */
      this._echoStories.push({ id: story.id, author: me, photo: photo, ts: story.ts,
                               audience: audience, pending: false, failed: false, _echo: true });
      this._emit({ kind: "feed" });
      return Promise.resolve(story);
    }
    var echo = { id: story.id, author: me, photo: photo, ts: story.ts,
                 audience: audience, pending: true, failed: false, _echo: true };
    this._echoStories.push(echo);
    this._emit({ kind: "feed" });
    return this._uploadStory(story, photo, echo);
  };
  GoogleDriveAdapter.prototype._uploadStory = function (story, photo, echo) {
    var self = this;
    /* v0.8: el original sube a MI Publicado/historias y el
     * documento lleva la referencia; el portero ya no archiva.
     * build 15: el documento lleva la audiencia elegida; la
     * regla de lectura la aplica en el servidor. */
    return this._myFolders().then(function (ids) {
      return self._uploadDataUri(ids.historias, story.id + ".jpg", photo);
    }).then(function (up) {
      story.media = { kind: "photo", fileId: up.id, owner: story.author };
      return self._makeThumb(photo);
    }).then(function (thumb) {
      return self._rt.transport.putStory({ id: story.id, author: story.author, thumb: thumb, ts: story.ts,
                                           media: story.media || null, audience: story.audience });
    }).then(function () {
      /* Confirmada: el eco se jubila (el listener trae el
       * documento real con el mismo id y la fusión no duplica). */
      self._echoStories = self._echoStories.filter(function (e) { return e.id !== story.id; });
      self._emit({ kind: "feed" });
      return story;
    }).catch(function (err) {
      echo.pending = false; echo.failed = true;
      self._emit({ kind: "feed" });
      throw err;
    });
  };
  /* Reintento de una historia fallida: la foto sigue en el eco
   * (este aparato); se vuelve a subir con el mismo id. */
  GoogleDriveAdapter.prototype.retryStory = function (me, storyId) {
    var echo = (this._echoStories || []).filter(function (e) { return e.id === storyId; })[0];
    if (!echo || !this._rt) return Promise.resolve(false);
    echo.failed = false; echo.pending = true;
    this._emit({ kind: "feed" });
    var story = { id: echo.id, author: me, photo: echo.photo, ts: echo.ts, audience: echo.audience };
    return this._uploadStory(story, echo.photo, echo).then(function () { return true; });
  };
  /* La foto ORIGINAL de una historia: v0.8 la lee del Drive de su
   * autor (media.fileId). v0.9.2: la rama «storyPhoto» del portero
   * se elimina — el portero v6 la rechaza en producción
   * (USE_OWN_DRIVE): era código muerto que solo añadía una llamada
   * condenada; sin referencia en Drive se sirve la miniatura. */
  GoogleDriveAdapter.prototype.getOriginalStory = function (story) {
    if (story && story.media && story.media.fileId) {
      return this.fetchDriveFile(story.author, story.media.fileId)
        .catch(function () { return story.photo; });
    }
    return Promise.resolve(story ? story.photo : null);
  };
  /* Avisos internos (Batería 2 §F): con tiempo real activo se leen
   * de la caché del listener de Firestore (llegan al instante, sin
   * sondeo); sin él, del portero como en la v0.4. En ambos casos se
   * aplican MIS preferencias por tipo (Ajustes → Avisos): lo que
   * apagué no aparece ni cuenta en la campana. */
  GoogleDriveAdapter.prototype.getNotifications = function (me) {
    var self = this;
    /* v0.9.2 (Frente 5): la caché de avisos sembrada por la foto
     * local se sirve también antes de que conecte la sesión. */
    if (this._notifCache) {
      var items = this._filterNotifs(me, this._notifCache.items || [])
        .slice().sort(function (a, b) { return b.ts - a.ts; });
      return Promise.resolve({ notifications: items,
        unread: items.filter(function (n) { return !n.read; }).length });
    }
    /* v0.9.2: sin la caché del listener no hay avisos que servir
     * (viven en Firestore); no se cae al portero. */
    return Promise.resolve({ notifications: [], unread: 0 });
  };
  /* Mapa tipo de aviso → preferencia de Ajustes que lo gobierna. */
  var NOTIF_TYPE_PREF = { message: "messages", call: "calls", friend_post: "friendPosts",
    request: "requests", request_accepted: "requests", like: "likesComments",
    reaction: "likesComments", comment: "likesComments", announcement: "adminAnnouncements",
    birthday: "birthdays" };
  GoogleDriveAdapter.prototype._filterNotifs = function (me, items) {
    var prefs = this._myNotifPrefs() || {};
    return (items || []).filter(function (n) {
      var key = NOTIF_TYPE_PREF[n.type];
      return !key || prefs[key] !== false;
    });
  };
  /* Preferencias de Ajustes (v0.6): avisos por tipo y chat
   * («visto», tono). Las guarda el portero en mi registro; el espejo
   * de Firestore las lleva para que las reglas y otros clientes las
   * respeten. */
  GoogleDriveAdapter.prototype.updatePrefs = function (me, prefs) {
    var self = this;
    prefs = prefs || {};
    /* Build 19 (A3): LOCAL primero. Las preferencias se fusionan
     * sobre las conocidas (la app manda parches de una clave: el
     * resto no se pierde), quedan en MI documento privado y en mi
     * caché de miembro al instante, y la promesa se resuelve sin
     * esperar al portero, que queda como espejo en segundo plano. */
    var priv = {};
    if (prefs.notifPrefs) priv.notifPrefs = Object.assign({}, this._myNotifPrefs() || {}, prefs.notifPrefs);
    if (prefs.chatPrefs) priv.chatPrefs = Object.assign({}, this._myChatPrefs() || {}, prefs.chatPrefs);
    if (Object.keys(priv).length) {
      if (!this._myPrivateRt) this._myPrivateRt = {};
      Object.keys(priv).forEach(function (k) { self._myPrivateRt[k] = priv[k]; });
      if (this._rt && typeof this._rt.transport.putMyPrivate === "function") {
        this._rt.transport.putMyPrivate(priv).catch(function () {});
      }
    }
    var local = this._localMember(me, priv);
    this._mirrorMember();
    this._gkMirror("updatePrefs", { prefs: prefs }, me);
    return Promise.resolve(local || this._memberCache[me] || null);
  };
  /* ================= v0.9.4: mis datos propios =================
   * Build 16 (P1): viven en MI documento PRIVADO memberPrivate
   * (merge sobre mi propio doc privado: las reglas solo dejan
   * leerlo a su dueño) y se reflejan al instante en las copias
   * locales (_myExtrasRt, _myPrivateRt y una caché localStorage
   * de arranque). El espejo público ya NO los lleva: su única
   * huella pública es bdayMD («MM-DD») derivado de mi fecha.
   * Migración: los documentos públicos anteriores al build 16
   * aún pueden traer los campos; _extrasKnown los adopta de mi
   * PROPIO documento público mientras existan (ventana de
   * transición) y el primer espejo nuevo los retira de ahí. */
  GoogleDriveAdapter.prototype._extrasLsKey = function () {
    return "js_myextras_v1_" + (this._me || "");
  };
  GoogleDriveAdapter.prototype._extrasKnown = function () {
    if (this._myExtrasRt) return this._myExtrasRt;
    if (this._myPrivateRt && (this._myPrivateRt.savedPosts || this._myPrivateRt.chatLists ||
        this._myPrivateRt.pollVotes || this._myPrivateRt.birthdate || this._myPrivateRt.closeFriends)) {
      this._myExtrasRt = extrasFrom(this._myPrivateRt);
      return this._myExtrasRt;
    }
    var raw = (this._membersRt || {})[this._me || ""];
    if (raw && (raw.savedPosts || raw.chatLists || raw.pollVotes || raw.birthdate || raw.closeFriends)) {
      this._myExtrasRt = extrasFrom(raw);
      return this._myExtrasRt;
    }
    try {
      var ls = JSON.parse(localStorage.getItem(this._extrasLsKey()) || "null");
      if (ls) { this._myExtrasRt = extrasFrom(ls); return this._myExtrasRt; }
    } catch (e) {}
    return null;
  };
  GoogleDriveAdapter.prototype._stashExtras = function (ex) {
    this._myExtrasRt = ex;
    try { localStorage.setItem(this._extrasLsKey(), JSON.stringify(ex)); } catch (e) {}
    if (!this._myPrivateRt) this._myPrivateRt = {};
    this._myPrivateRt.birthdate = ex.birthdate; this._myPrivateRt.savedPosts = ex.savedPosts;
    this._myPrivateRt.chatLists = ex.chatLists; this._myPrivateRt.pollVotes = ex.pollVotes;
    this._myPrivateRt.closeFriends = ex.closeFriends;
  };
  GoogleDriveAdapter.prototype.getMyExtras = function (me) {
    var ex = this._extrasKnown();
    if (ex) return Promise.resolve(extrasFrom(ex));
    /* Aún no conocidos (primer arranque sin caché): se sirven los
     * valores por defecto SIN fijarlos; en cuanto el directorio
     * hable, _extrasKnown los lee de mi documento real. */
    return Promise.resolve(emptyExtras());
  };
  GoogleDriveAdapter.prototype.updateMyExtras = function (me, patch) {
    var cur = this._extrasKnown() || emptyExtras();
    var next = extrasFrom(cur);
    patch = patch || {};
    var keys = ["birthdate", "savedPosts", "chatLists", "pollVotes", "closeFriends"];
    keys.forEach(function (k) { if (patch[k] !== undefined) next[k] = patch[k]; });
    next = extrasFrom(next);
    this._stashExtras(next);
    if (this._rt && typeof this._rt.transport.putMyPrivate === "function") {
      var write = {};
      keys.forEach(function (k) { if (patch[k] !== undefined) write[k] = next[k]; });
      /* La copia local ya manda (optimismo); si la escritura falla,
       * el espejo posterior lleva igualmente los valores locales. */
      return this._rt.transport.putMyPrivate(write).then(function () { return next; },
        function () { return next; });
    }
    return Promise.resolve(next);
  };
  /* Build 16: resultados de una encuesta SIN leer los votos de
   * nadie: el documento del post lleva los conteos agregados
   * (pollCounts, que cada voto ajusta con mutatePost) y MI voto
   * sale de mis extras privados. Los posts legados sin pollCounts
   * se cuentan una última vez desde los documentos del directorio
   * que aún traigan pollVotes (ventana de transición pre-build
   * 16); en cuanto el post recibe un voto nuevo, nace su
   * pollCounts y manda él. */
  GoogleDriveAdapter.prototype.getPollResults = function (postId) {
    var post = this._fsPost(postId);
    var ex = this._extrasKnown();
    var mine = (ex && typeof ex.pollVotes[postId] === "number") ? ex.pollVotes[postId] : null;
    if (post && Array.isArray(post.pollCounts)) {
      var counts = post.pollCounts.slice(), total = 0;
      counts.forEach(function (n) { total += (n || 0); });
      return { counts: counts, mine: mine, total: total };
    }
    var counts2 = [], total2 = 0, me = this._me;
    var docs = this._membersRt || {};
    Object.keys(docs).forEach(function (e) {
      var v = ((docs[e] || {}).pollVotes || {})[postId];
      if (typeof v === "number") {
        counts2[v] = (counts2[v] || 0) + 1; total2++;
        if (e === me && mine === null) mine = v;
      }
    });
    return { counts: counts2, mine: mine, total: total2 };
  };
  GoogleDriveAdapter.prototype.votePoll = function (me, postId, idx) {
    var cur = this._extrasKnown() || emptyExtras();
    var prev = (typeof cur.pollVotes[postId] === "number") ? cur.pollVotes[postId] : null;
    var votes = {};
    Object.keys(cur.pollVotes).forEach(function (k) { votes[k] = cur.pollVotes[k]; });
    votes[postId] = idx;
    var self = this;
    /* Build 16: mi voto queda en MIS extras privados y el CONTEO
     * agregado vive en el post (pollCounts). Los posts legados sin
     * pollCounts nacen su conteo con el primer voto nuevo: se
     * siembra desde el conteo de transición y se ajusta.
     * Build 19 (A11 de la auditoría): votar es OPTIMISTA como los
     * likes — mi voto y los conteos se pintan AL INSTANTE sobre la
     * copia cacheada del post y mis extras, y la transacción que
     * ajusta pollCounts confirma DETRÁS; si falla, se revierte
     * todo (conteo y voto) y se emite para que el bloque se
     * repinte con el estado real. Hasta el build 18 la interfaz
     * esperaba a que la transacción (que reescribe el documento
     * entero) volviera para marcar el voto. */
    var post = this._fsPost(postId);
    var prevCounts = (post && Array.isArray(post.pollCounts)) ? post.pollCounts.slice() : null;
    var hadCounts = !!(post && Array.isArray(post.pollCounts));
    var seedBase = null;
    if (post && post.poll) {
      var base = hadCounts ? prevCounts.slice()
        : (function () {
            var r = self.getPollResults(postId);
            var arr = [];
            (post.poll.options || []).forEach(function (_, i) { arr[i] = r.counts[i] || 0; });
            return arr;
          })();
      seedBase = base.slice();
      var optimistic = base.slice();
      (post.poll.options || []).forEach(function (_, i) { if (typeof optimistic[i] !== "number") optimistic[i] = 0; });
      if (prev !== null && prev !== idx && optimistic[prev] > 0) optimistic[prev] = optimistic[prev] - 1;
      if (prev !== idx) optimistic[idx] = (optimistic[idx] || 0) + 1;
      post.pollCounts = optimistic;
    }
    var extrasJob = this.updateMyExtras(me, { pollVotes: votes });
    if (this._rt && post && post.poll) {
      this._rt.transport.mutatePost(postId, function (doc, by) {
        if (!doc.poll) return null;
        var c = Array.isArray(doc.pollCounts) ? doc.pollCounts.slice()
          : (seedBase || []).slice();
        (doc.poll.options || []).forEach(function (_, i) { if (typeof c[i] !== "number") c[i] = 0; });
        if (prev !== null && prev !== idx && c[prev] > 0) c[prev] = c[prev] - 1;
        if (prev !== idx) c[idx] = (c[idx] || 0) + 1;
        doc.pollCounts = c;
        return doc;
      }).then(function (doc) {
        if (doc) post.pollCounts = doc.pollCounts;
      }).catch(function () {
        /* Reversión verdadera: el conteo cacheado y MI voto
         * vuelven al estado anterior y se avisa a la vista (el
         * evento de directorio parchea los bloques de encuesta). */
        if (hadCounts) post.pollCounts = prevCounts;
        else delete post.pollCounts;
        var back = {};
        Object.keys(cur.pollVotes).forEach(function (k) { back[k] = cur.pollVotes[k]; });
        self.updateMyExtras(me, { pollVotes: back });
        self._emit({ kind: "directory" });
        self._emit({ kind: "feed" });
      });
    }
    return extrasJob.then(function () {
      return self.getPollResults(postId);
    });
  };
  /* v0.9.4 (build 15): mis MEJORES AMIGOS. La lista vive en MI
   * documento (closeFriends, vía datos propios) y solo contiene
   * amigos actuales: al leer se cruza con mis amistades vivas y
   * al guardar se poda igual. La regla de lectura de historias la
   * lee de mi documento — la privacidad la aplica el servidor. */
  GoogleDriveAdapter.prototype.getCloseFriends = function (me) {
    var ex = this._extrasKnown();
    var friends = this._friendsRt();
    var list = (ex && ex.closeFriends) ||
      (((this._membersRt || {})[me] || {}).closeFriends) || [];
    return Promise.resolve(list.filter(function (e) { return friends.indexOf(e) >= 0; }));
  };
  GoogleDriveAdapter.prototype.setCloseFriends = function (me, list) {
    var friends = this._friendsRt();
    var clean = (list || []).filter(function (e) { return friends.indexOf(e) >= 0; });
    return this.updateMyExtras(me, { closeFriends: clean }).then(function (ex) { return ex.closeFriends; });
  };
  /* v0.9.4 (build 15): reacciones sobre MENSAJES. Optimismo como
   * en posts: la caché de la conversación se parchea EN EL SITIO
   * (sin _emit: la app parchea su burbuja en el mismo tick y el
   * listener reconcilia cuando el servidor confirma) y la
   * escritura es SOLO el campo reactions del documento — la
   * regla nueva lo admite a cualquier participante y jamás toca
   * el «seen» ajeno. Si la escritura falla, se revierte la caché.
   * Sin tiempo real no hay documento que tocar: se rechaza y la
   * app revierte su parche (declarado, como el envío sin RT). */
  GoogleDriveAdapter.prototype.toggleMessageReaction = function (me, other, msgId, emoji) {
    var self = this;
    var convId = window.JSRealtime.convId(me, other);
    var list = this._msgCache[convId] || [];
    var cur = null;
    for (var i = 0; i < list.length; i++) { if (list[i].id === msgId) { cur = list[i]; break; } }
    if (!cur) return Promise.reject(new Error("MSG_NOT_FOUND"));
    if (cur.from !== me && cur.to !== me) return Promise.reject(new Error("PERMISSION_DENIED"));
    var prev = cur.reactions || {};
    var next = toggledReactions(prev, me, emoji);
    cur.reactions = next;
    if (!this._rt) { cur.reactions = prev; return Promise.reject(new Error("UNAVAILABLE")); }
    return this._rt.transport.updateMessage(convId, msgId, { reactions: next })
      .then(function () { return JSON.parse(JSON.stringify(cur)); })
      .catch(function (err) { cur.reactions = prev; throw err; });
  };
  /* v0.9.4: posts guardados resueltos desde las cachés de posts que
   * ya conozco (feed, muro, todos): un guardado es siempre un post
   * que pude ver, así que su tarjeta está en alguna de ellas. */
  GoogleDriveAdapter.prototype.getSavedPosts = function (me, ids) {
    var out = [];
    var self = this;
    var missing = [];
    (ids || []).forEach(function (id) {
      var p = self._fsPost(id);
      if (p && !p.deleted) out.push(p);
      else if (!p) missing.push(id);
    });
    /* Build 19 (A15): un guardado cuyo autor ya no está en las
     * piscinas cargadas (dejó de ser amigo, su muro no se cargó)
     * se resuelve pidiendo ESE documento suelto — antes Guardados
     * lo daba por perdido en silencio. La regla de lectura sigue
     * mandando: si no puedo verlo, la petición se deniega y el
     * guardado simplemente no aparece. */
    if (!missing.length || !this._rt || !this._rt.transport ||
        typeof this._rt.transport.getPost !== "function") {
      return Promise.resolve(out);
    }
    return Promise.all(missing.map(function (id) {
      return self._rt.transport.getPost(id).then(function (doc) {
        if (doc && !doc.deleted) out.push(self._fsToAppPost(doc));
      }).catch(function () {});
    })).then(function () {
      var order = {};
      (ids || []).forEach(function (id, i) { order[id] = i; });
      out.sort(function (a, b) { return (order[a.id] || 0) - (order[b.id] || 0); });
      return out;
    });
  };
  /* v0.9.4: cumpleaños de MIS amigos. Build 16: la fecha COMPLETA
   * es privada (memberPrivate de cada uno); el documento público
   * solo lleva bdayMD («MM-DD») — día y mes bastan para felicitar
   * sin exponer la fecha entera. La forma devuelta conserva
   * «birthdate» con un año neutro (2000) para la capa de app.
   * Los documentos de transición que aún traigan la fecha entera
   * se aceptan tal cual. */
  GoogleDriveAdapter.prototype.getFriendBirthdays = function (me) {
    var docs = this._membersRt || {};
    var mine = docs[me] || {};
    var friends = mine.friends || this._friendsCache || [];
    var out = [];
    (friends || []).forEach(function (e) {
      var d = docs[e];
      if (!d) return;
      if (d.bdayMD) out.push({ email: e, birthdate: "2000-" + d.bdayMD });
      else if (d.birthdate) out.push({ email: e, birthdate: d.birthdate });
    });
    return Promise.resolve(out);
  };
  /* v0.9.4: aviso de cumpleaños en MI buzón con id determinista
   * (bday_<amigo>_<año>): una vez por amigo y año aunque lo pidan
   * dos aparatos, y respetando mi preferencia «birthdays». */
  GoogleDriveAdapter.prototype.notifyBirthday = function (me, friendEmail) {
    var prefs = this._myNotifPrefs();
    if (prefs && prefs.birthdays === false) return Promise.resolve(false);
    if (!this._rt) return Promise.resolve(false);
    var id = "bday_" + String(friendEmail).replace(/[^a-z0-9]/gi, "_") + "_" + new Date().getFullYear();
    var items = (this._notifCache && this._notifCache.items) || [];
    if (items.some(function (n) { return n.id === id; })) return Promise.resolve(false);
    return this._rt.transport.addNotification(me, {
      id: id, type: "birthday", from: friendEmail, postId: null,
      text: "", ts: Date.now(), read: false
    }).then(function () { return true; }, function () { return false; });
  };
  GoogleDriveAdapter.prototype.markNotificationsRead = function (me) {
    /* v0.9.2: marcar leídos es SOLO Firestore (la pata del portero
     * era un espejo del mismo dato: eliminada). Sin tiempo real no
     * hay nada que marcar. */
    if (this._rt) return this._rt.transport.markNotificationsRead(me);
    return Promise.resolve(true);
  };
  GoogleDriveAdapter.prototype.adminGetMembers = function (me) {
    /* v0.9.4 b17: caché POR SESIÓN (antes, cada apertura del panel
     * era un viaje completo al portero). Se invalida al expulsar. */
    var self = this;
    if (this._adminMembersCache) return Promise.resolve(this._adminMembersCache);
    return this._gatekeeper("adminMembers", {}).then(function (res) {
      self._adminMembersCache = res.members || [];
      return self._adminMembersCache;
    });
  };
  GoogleDriveAdapter.prototype.adminGetMembersCached = function (me) {
    if (this._adminMembersCache) return this._adminMembersCache;
    /* Respaldo síncrono: el directorio vivo de Firestore, si ya
     * llegó, también sirve para pintar la lista al instante. */
    var dir = this._membersRt || {};
    return Object.keys(dir).map(function (e) { return dir[e]; });
  };
  /* v0.9.4 b17 — moderación de historias (piso sin servidor): la
   * regla de Firestore deja al admin LEER y BORRAR cualquier
   * historia (canSeeStory incluye isAdmin; delete isAdmin). El
   * listener normal solo escucha a mis amigos; el del panel escucha
   * a TODO el directorio conocido. */
  GoogleDriveAdapter.prototype.adminEnsureStories = function () {
    if (!this._rt || !this._me) return;
    var authors = Object.keys(this._membersRt || {});
    if (authors.indexOf(this._me) < 0) authors.push(this._me);
    var key = authors.slice().sort().join(",");
    if (key === this._adminStoriesKey) return;
    this._adminStoriesKey = key;
    var self = this;
    try {
      this._rt.transport.onStories(authors, function (docs) {
        self._adminStoriesDocs = docs || [];
        self._emit({ kind: "admin-stories" });
      });
    } catch (e) {}
  };
  GoogleDriveAdapter.prototype.adminGetStoriesCached = function (me) {
    var byAuthor = {};
    (this._adminStoriesDocs || this._storiesDocs || []).forEach(function (s) {
      (byAuthor[s.author] = byAuthor[s.author] || []).push(s);
    });
    return Object.keys(byAuthor).map(function (email) {
      var items = byAuthor[email].slice().sort(function (a, b) { return b.ts - a.ts; });
      return { email: email, latest: items[0].ts,
               items: items.map(function (s) {
                 return { id: s.id, author: s.author, photo: s.thumb, ts: s.ts, _thumbs: true, media: s.media || null,
                          audience: s.audience || "friends" };
               }) };
    }).sort(function (a, b) { return b.latest - a.latest; });
  };
  GoogleDriveAdapter.prototype.adminGetStories = function (me) {
    this.adminEnsureStories();
    return Promise.resolve(this.adminGetStoriesCached(me));
  };
  GoogleDriveAdapter.prototype.adminDeleteStory = function (me, storyId) {
    var self = this;
    if (!this._rt) return Promise.reject(new Error("NO_RT"));
    return this._rt.transport.deleteStory(storyId).then(function () {
      var drop = function (list) {
        return (list || []).filter(function (s) { return s.id !== storyId; });
      };
      self._adminStoriesDocs = drop(self._adminStoriesDocs);
      if (self._storiesDocs) self._storiesDocs = drop(self._storiesDocs);
      self._emit({ kind: "stories" });
      return true;
    });
  };
  /* v0.9.4 b17 — moderación de álbumes (piso sin servidor): la
   * regla deja leer los metadatos a todo miembro y BORRAR al admin.
   * El panel escucha los álbumes de cada miembro del directorio.
   * OJO: borrar aquí borra el DOCUMENTO de metadatos; los archivos
   * originales viven en el Drive del dueño y no se tocan. */
  GoogleDriveAdapter.prototype.adminEnsureAlbums = function () {
    if (!this._rt) return;
    var self = this;
    Object.keys(this._membersRt || {}).forEach(function (owner) {
      self._albumsFor(owner);
    });
  };
  GoogleDriveAdapter.prototype.adminGetAlbumsCached = function (me) {
    var self = this;
    var out = [];
    Object.keys(this._albumsCache || {}).forEach(function (owner) {
      (self._albumsCache[owner] || []).forEach(function (d) {
        out.push({ owner: owner, album: self._fsAlbumToApp(d) });
      });
    });
    return out;
  };
  GoogleDriveAdapter.prototype.adminGetAlbums = function (me) {
    this.adminEnsureAlbums();
    var self = this;
    return new Promise(function (resolve) {
      setTimeout(function () { resolve(self.adminGetAlbumsCached(me)); }, 600);
    });
  };
  GoogleDriveAdapter.prototype.adminDeleteAlbum = function (me, owner, albumId) {
    var self = this;
    if (!this._rt) return Promise.reject(new Error("NO_RT"));
    return this._rt.transport.deleteAlbumDoc(albumId).then(function () {
      if (self._albumsCache && self._albumsCache[owner]) {
        self._albumsCache[owner] = self._albumsCache[owner].filter(function (d) { return d.id !== albumId; });
      }
      self._emit({ kind: "albums", owner: owner });
      return true;
    });
  };
  GoogleDriveAdapter.prototype.adminExpel = function (me, target) {
    var self = this;
    this._adminMembersCache = null;
    return this._gatekeeper("adminExpel", { email: target }).then(function () {
      /* Borrado total también en Firestore (miembro, presencia,
       * avisos y posts), como manda la decisión nº 44. */
      if (self._rt) self._rt.transport.deleteMemberDeep(target).catch(function () {});
      delete self._memberCache[target];
      return true;
    });
  };

  /* ==================== v0.5: motor de tiempo real ====================
   * Se enciende con startRealtime(email) cuando la app entra. Si la
   * configuración de Firebase no se resuelve o Firebase Auth rechaza
   * la credencial, queda apagado y todo sigue por el portero (v0.4).
   * Los listeners alimentan cachés y avisan a la app por
   * onRealtimeEvent: la UI se repinta desde la caché, sin peticiones
   * por cada aviso — eso era la enfermedad de la v0.4. */
  GoogleDriveAdapter.prototype._emit = function (evt) {
    if (typeof this.onRealtimeEvent === "function") {
      try { this.onRealtimeEvent(evt); } catch (e) {}
    }
  };
  GoogleDriveAdapter.prototype.realtimeActive = function () { return !!this._rt; };
  GoogleDriveAdapter.prototype.startRealtime = function (email) {
    var self = this;
    email = String(email || "").toLowerCase();
    if (this._rt && this._rt.email === email) return Promise.resolve(true);
    if (this._rtStarting) return this._rtStarting;
    this._me = email;
    var p = this._tokenBundle().then(function (bundle) {
      return window.JSRealtime.connect({ email: email, idToken: bundle.idToken });
    }).then(function (session) {
      self._rtStarting = null;
      if (!session) return false;
      self._rt = session;
      var tr = session.transport;
      /* Avisos y conversaciones: listeners de por vida de la sesión. */
      try {
        tr.onNotifications(email, function (n) {
          self._notifCache = { items: n.items || [], unread: n.unread || 0 };
          self._emit({ kind: "notifications" });
        });
      } catch (e) {}
      try {
        tr.onConversations(email, function (list) {
          self._convCache = list || [];
          self._emit({ kind: "conversations" });
        });
      } catch (e) {}
      try {
        tr.onPresence(function (map) {
          var before = JSON.stringify(self._presenceCache);
          self._presenceCache = map || {};
          if (JSON.stringify(self._presenceCache) !== before) self._emit({ kind: "presence" });
        });
      } catch (e) {}
      /* v0.7: directorio y solicitudes desde Firestore. Los
       * listeners alimentan las cachés que sirven getDirectory /
       * getFriends / getProfileFriends / getIncomingRequests sin
       * tocar el portero, y avisan a la app (kind 'directory') para
       * repintar desde caché. Reconciliación de amistades: si una
       * solicitud MÍA aparece aceptada y el otro aún no está en mi
       * lista, actualizo MI documento (cada lado escribe el suyo). */
      try {
        tr.onMembers(function (docs) {
          var map = {};
          (docs || []).forEach(function (d) { if (d && d.email) map[d.email] = d; });
          /* v0.9.4: el directorio ya habló una vez (el espejo puede
           * escribir sin miedo a pisar datos propios desconocidos) y
           * mis datos propios se adoptan del documento real si aún
           * no los conocía este aparato. */
          var firstDelivery = !self._membersRtSeen;
          self._membersRtSeen = true;
          var myRawDoc = map[email];
          if (myRawDoc && !self._myExtrasRt &&
              (myRawDoc.savedPosts || myRawDoc.chatLists || myRawDoc.pollVotes || myRawDoc.birthdate || myRawDoc.closeFriends)) {
            self._stashExtras(extrasFrom(myRawDoc));
          }
          /* Build 16: la PRIMERA entrega siembra la caché de
           * amigos desde mi documento REAL y la marca sembrada:
           * es la fuente que el espejo tiene permitida. Las
           * entregas siguientes no la pisan (las escrituras
           * deliberadas la mantienen; el eco llega por el doc). */
          if (firstDelivery && myRawDoc && Array.isArray(myRawDoc.friends)) {
            self._friendsCache = myRawDoc.friends.slice();
            self._friendsSeeded = true;
          }
          var changed = JSON.stringify(Object.keys(map).sort()) !==
                        JSON.stringify(Object.keys(self._membersRt || {}).sort()) ||
                        JSON.stringify(map) !== JSON.stringify(self._membersRt || {});
          self._membersRt = map;
          /* v0.9.2 (Frente 5): con el directorio ya en mano, se
           * enganchan de una vez TODOS los listeners vivos. */
          self._ensureLiveListeners();
          if (firstDelivery) {
            /* Recién ahora el espejo puede escribir (regla dura
             * nº 1) y corre la restauración de amistades. */
            self._mirrorMember();
            self._repairFriendsFromMaster();
          }
          if (changed) {
            self._emit({ kind: "directory" });
            /* v0.8: si el directorio cambió (altas/bajas/expulsiones),
             * mi lista de acceso se resincroniza en segundo plano. */
            self.syncPublishedAcl().catch(function () {});
          }
        });
      } catch (e) {}
      try {
        tr.onRequests(email, function (list) {
          self._requestsRt = list || [];
          (self._requestsRt || []).forEach(function (r) {
            /* Reconciliación en AMBOS sentidos (build 16): una
             * solicitud aceptada — la haya enviado yo o me la
             * hayan enviado — garantiza la amistad en MI
             * documento; si el espejo la borró, aquí se sana sola
             * en cuanto el listener habla. */
            var other = null;
            if (r.status === "accepted") {
              if (r.from === email) other = r.to;
              else if (r.to === email) other = r.from;
            }
            if (other) {
              var mine = self._friendsRt();
              if (mine.indexOf(other) < 0) {
                mine.push(other);
                self._friendsCache = mine;
                self._friendsSeeded = true;
                tr.updateMyMember({ friends: mine }).catch(function () {});
                self._ensureFeedListener();
                self._mirrorMember();
              }
            }
          });
          self._emit({ kind: "directory" });
        });
      } catch (e) {}
      /* Build 16: MI documento privado — mis extras, mis
       * bloqueados y mis preferencias viven aquí y solo yo los
       * leo. Al llegar, se adoptan como fuente local (sin pisar
       * lo que este aparato ya hubiera cambiado en caliente). */
      try {
        tr.onMyPrivate(function (doc) {
          self._privSeen = true;
          if (!doc) { self._myPrivateRt = self._myPrivateRt || {}; return; }
          var hadExtras = !!self._myExtrasRt;
          self._myPrivateRt = doc;
          if (!hadExtras && (doc.savedPosts || doc.chatLists || doc.pollVotes || doc.birthdate || doc.closeFriends)) {
            self._stashExtras(extrasFrom(doc));
          }
          if (!self._myBlocked && Array.isArray(doc.blocked)) self._myBlocked = doc.blocked.slice();
        });
      } catch (e) {}
      self._mirrorMember();
      /* v0.9.2: aquí vivía el refresco legado de solicitudes (al
       * arrancar y cada 60 s, acción «incomingRequests»): eliminado
       * — las solicitudes son de Firestore desde la v0.7 y su
       * listener ya avisa de cada cambio. */
      /* v0.8: mi espacio propio — si aún no publiqué mi carpeta,
       * la creo y la comparto (registro/migración); la lista de
       * acceso se sincroniza contra el directorio al arrancar, con
       * cada cambio del directorio y cada 5 min. La migración de
       * contenido legado corre una sola vez (marca al completar). */
      var myDoc = (self._membersRt || {})[email] || {};
      if (myDoc.pubFolderId) self._pubFolderId = myDoc.pubFolderId;
      if (!self._pubFolderId) {
        self.setupMyDrive().then(function () { return self.maybeMigrateV8(); }).catch(function () {});
      } else {
        self.syncPublishedAcl().catch(function () {});
        self.maybeMigrateV8().catch(function () {});
      }
      if (self._aclTimer) clearInterval(self._aclTimer);
      self._aclTimer = setInterval(function () {
        /* v0.9.4 b17 (espec, idea 4 — carriles de prioridad): el
         * trabajo de fondo se SALTA su ciclo si el usuario acaba de
         * interactuar; el carril interactivo nunca espera por él. */
        if (self.bgPaused && self.bgPaused()) return;
        self.syncPublishedAcl().catch(function () {});
      }, 300000);
      self.touchPresence(email);
      self._flushOutbox();
      if (self._friendsCache) self._ensureFeedListener();
      /* v0.6: mis llamadas (timbre entrante) y mi lista de
       * bloqueados (el espejo la necesita para las reglas). */
      try { self.watchMyCalls(function () {}); } catch (e) {}
      self.getBlocked(email).then(function () {
        /* Con los bloqueados ya conocidos, el espejo los lleva a
         * mi documento privado (build 16). */
        self._mirrorMember();
      }).catch(function () {});
      return true;
    }).catch(function () { self._rtStarting = null; return false; });
    this._rtStarting = p;
    return p;
  };
  GoogleDriveAdapter.prototype._stopRealtime = function () {
    if (this._outboxTimer) { clearTimeout(this._outboxTimer); this._outboxTimer = null; }
    if (this._aclTimer) { clearInterval(this._aclTimer); this._aclTimer = null; }
    this._rt = null;
    /* v0.9.4: los datos propios son de ESTA sesión y cuenta. */
    this._myExtrasRt = null; this._membersRtSeen = false;
    /* Build 16: el documento privado y la siembra de amigos
     * también son de esta sesión y cuenta. */
    this._myPrivateRt = null; this._privSeen = false; this._friendsSeeded = false;
    this._msgCache = {}; this._msgListeners = {}; this._openConv = null;
    this._convCache = null; this._notifCache = null; this._feedCache = null;
    this._wallCache = {}; this._wallListeners = {}; this._allPostsCache = null;
    this._feedCacheGk = null; this._storiesCache = null;
    this._storiesDocs = null; this._storiesKey = ""; this._gkMsgCache = {};
    this._echoMsgs = {}; this._echoComments = {}; this._callCache = {};
    /* Build 18: las suscripciones de comentarios se sueltan con la
     * sesión (el close() del transporte ya mató los listeners; aquí
     * se olvida el registro para resuscribir al volver a entrar). */
    this._postComments = {}; this._postCommentSubs = {}; this._localComments = {};
    /* Build 19: los ecos y suscripciones nuevos, con la sesión. */
    this._reelComments = {}; this._reelCommentSubs = {}; this._echoReelComments = {};
    this._echoStories = []; this._uploadPending = {}; this._echoAlbumPhotos = {};
    this._blockedRefreshDone = false; this._wallWaiters = {};
    this._membersRt = null; this._requestsRt = null;
    this._reelsDocs = null; this._reelsListening = false;
    /* v0.9.2: las cachés de sesión de la fuente legada se reinician
     * con la sesión; la marca de importación NO (es persistente). */
    this._wallGkCache = {}; this._albumsGkCache = {}; this._allPostsGkCache = null;
    this._legacyImporting = {};
    this._setupP = null;
    window.JSRealtime.close();
  };
  /* ================= v0.9.2 (Frente 5): FOTO LOCAL persistente ====
   * Stale-while-revalidate: la app guarda una foto ACOTADA de su
   * estado (últimos posts del feed, conversaciones con no leídos,
   * avisos, directorio, historias y reels conocidos) y al abrir la
   * PRIMERA pintura sale de ella al instante; los listeners
   * corrigen encima. Almacén: IndexedDB si está disponible y, en
   * espejo, localStorage con guarda de tamaño (la lectura síncrona
   * es la que permite pintar sin esperar ni una promesa). Si no
   * cabe, se guarda MENOS (escalera de recorte); jamás se rompe ni
   * se bloquea el arranque por guardarla: todo va en try/catch y
   * en segundo plano. */
  var SNAP_LS_KEY = "js_snapshot_v1";
  var SNAP_BUDGET = 1800000; /* caracteres: holgura bajo la cuota */
  GoogleDriveAdapter.prototype._snapshotBuild = function (level) {
    var feedN = [30, 15, 8, 0][level], reelN = [20, 10, 6, 0][level],
        storyN = [40, 20, 10, 0][level];
    var members = this._membersRt || {};
    if (level >= 3) {
      var lite = {};
      Object.keys(members).forEach(function (e) {
        var d = members[e] || {};
        lite[e] = { email: d.email, name: d.name, lastName: d.lastName || "",
                    username: d.username || "", phrase: d.phrase || "", photo: "",
                    cover: null, since: d.since || 0, expelled: !!d.expelled,
                    hasPassword: !!d.hasPassword, privacy: d.privacy || {},
                    friends: d.friends || [], blocked: d.blocked || [],
                    notifPrefs: d.notifPrefs || {}, chatPrefs: d.chatPrefs || {},
                    pubFolderId: d.pubFolderId || "", migratedV8: !!d.migratedV8,
                    legacyMedia: d.legacyMedia || {} };
      });
      members = lite;
    }
    return {
      v: 1, email: this._me || "", savedAt: Date.now(),
      feed: (this._feedCache || []).slice(0, feedN),
      convs: (this._convCache || []).slice(0, 30),
      notif: this._notifCache ? { items: (this._notifCache.items || []).slice(0, 50),
                                  unread: this._notifCache.unread || 0 } : null,
      members: members,
      friends: (this._friendsCache || []).slice(),
      stories: (this._storiesDocs || []).slice(0, storyN),
      reels: (this._reelsDocs || []).slice(0, reelN)
    };
  };
  GoogleDriveAdapter.prototype._snapshotSeed = function (snap) {
    if (!snap || snap.email !== (this._me || "")) {
      /* La app puede restaurar antes de fijar _me (enterApp pasa el
       * correo de la sesión): se acepta si coincide con el pedido. */
      if (!snap || !this._snapWanted || snap.email !== this._snapWanted) return false;
    }
    if (snap.feed && snap.feed.length && !this._feedCache) this._feedCache = snap.feed;
    if (snap.convs && snap.convs.length && !this._convCache) this._convCache = snap.convs;
    if (snap.notif && !this._notifCache) this._notifCache = snap.notif;
    if (snap.members && Object.keys(snap.members).length && !this._membersRt) {
      this._membersRt = snap.members;
      var self = this;
      Object.keys(snap.members).forEach(function (e) {
        self._memberCache[e] = self._projFromDoc(snap.members[e]);
      });
    }
    if (snap.friends && snap.friends.length && !this._friendsCache) this._friendsCache = snap.friends;
    if (snap.stories && snap.stories.length && !this._storiesDocs) this._storiesDocs = snap.stories;
    if (snap.reels && snap.reels.length && !this._reelsDocs) this._reelsDocs = snap.reels;
    return true;
  };
  GoogleDriveAdapter.prototype.snapshotSave = function () {
    if (!this._me) return;
    var self = this;
    try {
      var snap = null, json = "";
      for (var level = 0; level <= 3; level++) {
        snap = this._snapshotBuild(level);
        json = JSON.stringify(snap);
        if (json.length <= SNAP_BUDGET) break;
      }
      if (json.length <= SNAP_BUDGET) {
        try { localStorage.setItem(SNAP_LS_KEY, json); } catch (e) {}
      }
      this._idbPut(snap);
    } catch (e) {}
  };
  /* Lectura SÍNCRONA (localStorage): siembra las cachés antes de
   * la primera pintura. Devuelve si sembró. */
  GoogleDriveAdapter.prototype.restoreSnapshotSync = function (email) {
    this._me = this._me || String(email || "").toLowerCase();
    this._snapWanted = String(email || "").toLowerCase();
    try {
      var raw = localStorage.getItem(SNAP_LS_KEY);
      if (!raw) return false;
      return this._snapshotSeed(JSON.parse(raw));
    } catch (e) { return false; }
  };
  /* Lectura completa: si el espejo síncrono no sembró, se intenta
   * IndexedDB (la copia íntegra puede vivir solo ahí). */
  GoogleDriveAdapter.prototype.snapshotRestore = function (email) {
    var self = this;
    this._snapWanted = String(email || "").toLowerCase();
    if (this._feedCache || this._membersRt) return Promise.resolve(true);
    return this._idbGet().then(function (snap) {
      if (!snap) return false;
      return self._snapshotSeed(snap);
    }).catch(function () { return false; });
  };
  GoogleDriveAdapter.prototype._idbOpen = function () {
    return new Promise(function (resolve) {
      try {
        if (!window.indexedDB) { resolve(null); return; }
        var req = window.indexedDB.open("js-snapshot-db", 1);
        req.onupgradeneeded = function () {
          try { req.result.createObjectStore("kv"); } catch (e) {}
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
  };
  GoogleDriveAdapter.prototype._idbPut = function (snap) {
    this._idbOpen().then(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction("kv", "readwrite");
        tx.objectStore("kv").put(snap, "state");
        tx.oncomplete = function () { try { db.close(); } catch (e) {} };
      } catch (e) {}
    }).catch(function () {});
  };
  GoogleDriveAdapter.prototype._idbGet = function () {
    var self = this;
    return this._idbOpen().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var req = db.transaction("kv", "readonly").objectStore("kv").get("state");
          req.onsuccess = function () { try { db.close(); } catch (e) {} resolve(req.result || null); };
          req.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    });
  };
  /* Mi proyección pública en Firestore: las reglas la necesitan para
   * saber quién es miembro y quién es amigo de quién. Se espeja tras
   * cada cambio (registro lo hace el portero; aquí va la copia de
   * lectura rápida para reglas y presencia). */
  GoogleDriveAdapter.prototype._mirrorMember = function () {
    if (!this._rt || !this._me) return;
    /* ARREGLO build 16 (bug de la amistad + P1) — dos reglas duras:
     *  1. NUNCA se espeja antes de la primera entrega del
     *     directorio: sin el documento real delante, cualquier
     *     lista que se escriba es una invención de la caché fría.
     *  2. «friends» SOLO sale de una caché sembrada desde fuente
     *     real (_friendsSeeded) o del documento real del
     *     directorio — jamás de «(_friendsCache || [])» a secas:
     *     esa expresión, con la caché fría, escribió friends: []
     *     sobre la amistad real de Erislandy con Jared.
     * Y el documento PÚBLICO ya no lleva ningún dato privado: los
     * privados viajan a memberPrivate con merge (putMyPrivate) y
     * solo con los campos conocidos en ese momento. */
    if (!this._membersRtSeen) return;
    var self = this;
    var me = this._me;
    var known = this._memberCache[me];
    var build = function (m) {
      if (!m) return;
      var rawDoc = (self._membersRt || {})[me] || {};
      var ex = self._extrasKnown();
      var friendsVal;
      if (self._friendsSeeded && self._friendsCache) friendsVal = self._friendsCache.slice();
      else if (Array.isArray(rawDoc.friends)) friendsVal = rawDoc.friends.slice();
      else if (self._friendsCache) friendsVal = self._friendsCache.slice();
      else friendsVal = [];
      /* Cumpleaños público: solo «MM-DD», derivado de mi fecha
       * privada si la conozco; si no, se conserva el del doc. */
      var bday = (ex && ex.birthdate) || (self._myPrivateRt && self._myPrivateRt.birthdate) || null;
      var bdayMD = bday ? String(bday).slice(5) : (rawDoc.bdayMD || "");
      self._rt.transport.putMember({
        email: m.email, name: m.name, lastName: m.lastName || "",
        username: m.username || "", phrase: m.phrase || "", photo: m.photo,
        cover: m.cover || null,
        since: m.since, expelled: !!m.expelled, isAdmin: m.email === window.JS_CONFIG.ADMIN_EMAIL,
        privacy: m.privacy || {}, friends: friendsVal,
        bdayMD: bdayMD,
        /* v0.7: el directorio de Firestore enseña si el miembro ya
         * fijó su contraseña (para la migración), jamás el hash. */
        hasPassword: !!m.hasPassword,
        /* v0.8: el ID de MI carpeta publicada (directorio público
         * entre miembros: así me localizan) y mi marca de migración. */
        pubFolderId: m.pubFolderId || self._pubFolderId || "",
        migratedV8: !!m.migratedV8,
        /* v0.8: mapa de originales legados (postId → [fileId…] en
         * MI Publicado/legado/posts/<id>/), tras la migración. */
        legacyMedia: m.legacyMedia || {}
      }).catch(function () {});
      /* Mi documento PRIVADO (merge: solo campos conocidos; un
       * campo aún desconocido no borra el guardado). */
      var priv = {};
      if (ex) {
        priv.birthdate = ex.birthdate || null;
        priv.savedPosts = ex.savedPosts; priv.chatLists = ex.chatLists;
        priv.pollVotes = ex.pollVotes; priv.closeFriends = ex.closeFriends;
      }
      var blocked = self._myBlockedList();
      if (blocked) priv.blocked = blocked.slice();
      var np = self._myNotifPrefs(); if (np) priv.notifPrefs = np;
      var cp = self._myChatPrefs(); if (cp) priv.chatPrefs = cp;
      if (Object.keys(priv).length &&
          typeof self._rt.transport.putMyPrivate === "function") {
        self._rt.transport.putMyPrivate(priv).catch(function () {});
      }
    };
    if (known) build(known);
    else this.getMember(me).then(build).catch(function () {});
  };
  /* ARREGLO build 16: restauración de amistades desde el registro
   * maestro del portero. Si mi documento de Firestore perdió
   * amigos que el maestro SÍ tiene (el daño del espejo con caché
   * fría), se reunifican UNA vez: la marca persistente solo se
   * fija cuando la comprobación tuvo éxito (si la red falla, se
   * reintenta en el siguiente arranque en frío). Es la excepción
   * declarada de «registro maestro» de la espec de rendimiento:
   * una lectura por aparato hasta quedar sanado, nunca sondeo.
   * La sanación es SOLO de mi propio documento — el espejo jamás
   * pudo tocar el de otro (putMember exige doc.email === el mío),
   * y el mismo arreglo corre en el teléfono de cada miembro. */
  GoogleDriveAdapter.prototype._repairFriendsFromMaster = function () {
    if (!this._rt || !this._me || !this._membersRtSeen) return;
    var self = this, me = this._me;
    var flagKey = "js_friends_repair_v1_" + me;
    try { if (localStorage.getItem(flagKey) === "1") return; } catch (e) {}
    this._gatekeeper("friends", {}).then(function (res) {
      var master = (res.friends || []).map(function (f) { return f.email; })
        .filter(function (e) { return e && e !== me; });
      var mine = self._friendsRt();
      var missing = master.filter(function (e) { return mine.indexOf(e) < 0; });
      var done = function () {
        try { localStorage.setItem(flagKey, "1"); } catch (e) {}
      };
      if (!missing.length) { done(); return; }
      var union = mine.concat(missing);
      self._friendsCache = union; self._friendsSeeded = true;
      return self._rt.transport.updateMyMember({ friends: union }).then(function () {
        done();
        self._ensureFeedListener();
        self._mirrorMember();
      });
    }).catch(function () { /* sin red: se reintenta al próximo arranque */ });
  };
  /* Aviso espejo en Firestore (el portero guarda el suyo en Drive;
   * con tiempo real activo la app lee los de Firestore). Build
   * 16: las preferencias del destinatario son PRIVADAS (ya no se
   * pueden consultar desde su documento público): el aviso se
   * crea y es el cliente del destinatario quien lo filtra al
   * listar con SUS preferencias (_filterNotifs) — ni se enseña
   * ni cuenta en su campana. */
  GoogleDriveAdapter.prototype._rtNotify = function (email, evt) {
    if (!this._rt) return;
    this._rt.transport.addNotification(email, {
      id: uid("n"), type: evt.type, from: evt.from, postId: evt.postId || null,
      text: evt.text || "", ts: Date.now(), read: false
    }).catch(function () {});
  };
  /* Aviso para MÍ (p. ej. llamada perdida): lo crea mi propio
   * cliente, que conoce mis preferencias de primera mano. */
  GoogleDriveAdapter.prototype.notifySelf = function (me, evt) {
    var prefs = this._myNotifPrefs();
    var key = NOTIF_TYPE_PREF[evt.type];
    if (prefs && key && prefs[key] === false) {
      return Promise.resolve(false);
    }
    if (this._rt) {
      return this._rt.transport.addNotification(me, {
        id: uid("n"), type: evt.type, from: evt.from, postId: null,
        text: evt.text || "", ts: Date.now(), read: false
      }).then(function () { return true; }, function () { return false; });
    }
    return Promise.resolve(false);
  };
  /* v0.9.2 (hallazgo de la puerta de diagnóstico): el «visto»
   * automático solo procede mientras el chat está EN PANTALLA.
   * Antes, _openConv quedaba fijado tras abrir un chat y todo
   * mensaje posterior de esa conversación se marcaba visto sin
   * ser visto (y nunca contaba como no leído). La app limpia la
   * marca al salir del área de chats (showTab). */
  GoogleDriveAdapter.prototype.setOpenConv = function (convId) {
    this._openConv = convId || null;
  };
  /* ------------------------- listeners por vista ------------------------- */
  GoogleDriveAdapter.prototype._ensureMsgListener = function (convId) {
    if (!this._rt || this._msgListeners[convId]) return;
    var self = this;
    try {
      this._msgListeners[convId] = this._rt.transport.onMessages(convId, function (msgs) {
        self._msgCache[convId] = msgs || [];
        if (self._openConv === convId && self._me && self._readReceiptsOn()) {
          self._rt.transport.markSeen(convId, self._me).catch(function () {});
        }
        self._emit({ kind: "messages", convId: convId });
      });
    } catch (e) { /* PERMISSION_DENIED: no soy participante; sin listener */ }
  };
  GoogleDriveAdapter.prototype._ensureFeedListener = function () {
    if (!this._rt || !this._me) return;
    this._ensureStoriesListener();
    var authors = [this._me].concat(this._friendsCache || []);
    var key = authors.slice().sort().join(",");
    if (key === this._feedAuthorsKey && this._feedCache !== null) return;
    this._feedAuthorsKey = key;
    var self = this;
    try {
      this._rt.transport.onPosts({ authors: authors }, function (posts) {
        self._feedCache = posts || [];
        self._ensureCommentsForPosts(self._feedCache);
        self._emit({ kind: "feed" });
      });
    } catch (e) {}
  };
  GoogleDriveAdapter.prototype._ensureWallListener = function (owner) {
    if (!this._rt || this._wallListeners[owner]) return;
    var self = this;
    try {
      this._wallListeners[owner] = this._rt.transport.onPosts({ author: owner }, function (posts) {
        self._wallCache[owner] = posts || [];
        self._ensureCommentsForPosts(self._wallCache[owner]);
        /* Build 19 (A7): la primera entrega despierta a quien
         * esperaba el muro sin querer esperar al portero. */
        var ws = self._wallWaiters && self._wallWaiters[owner];
        if (ws) { delete self._wallWaiters[owner]; ws.forEach(function (f) { f(); }); }
        self._emit({ kind: "wall", email: owner });
      });
    } catch (e) {}
  };
  GoogleDriveAdapter.prototype._ensureAllPostsListener = function () {
    if (!this._rt || this._allPostsCache !== null) return;
    var self = this;
    try {
      this._rt.transport.onPosts({ all: true }, function (posts) {
        self._allPostsCache = posts || [];
        self._ensureCommentsForPosts(self._allPostsCache);
        self._emit({ kind: "feed" });
      });
    } catch (e) {}
  };
  /* ------------------------- posts: formas y fusión ------------------------- */
  GoogleDriveAdapter.prototype._fsPost = function (postId) {
    var pools = [this._feedCache, this._allPostsCache].concat(Object.keys(this._wallCache).map(function (k) {
      return this._wallCache[k];
    }.bind(this)));
    for (var i = 0; i < pools.length; i++) {
      var list = pools[i] || [];
      for (var j = 0; j < list.length; j++) if (list[j].id === postId) return list[j];
    }
    return null;
  };
  /* Documento de Firestore → forma de la app: photos = miniaturas
   * (la original se trae al abrirla, getOriginalPhoto). */
  GoogleDriveAdapter.prototype._fsToAppPost = function (doc) {
    var out = { id: doc.id, author: doc.author, text: doc.text || "",
             location: doc.location || null, ts: doc.ts,
             photos: (doc.thumbs || []).slice(), photoCount: doc.photoCount || (doc.thumbs || []).length,
             media: doc.media || null, videoPoster: doc.videoPoster || null,
             poll: doc.poll || null, pollCounts: doc.pollCounts || null,
             likes: doc.likes || [], reactions: doc.reactions || {},
             comments: doc.comments || [], edited: !!doc.edited, deleted: !!doc.deleted,
             _thumbs: true };
    /* Build 18: la forma de app SIEMPRE lleva fusionados los
     * comentarios de la subcolección (y los legados confirmados
     * localmente) junto a los viejos del array del documento. */
    return this._mergeExtraComments([out])[0];
  };
  GoogleDriveAdapter.prototype._mergePosts = function (gkPosts, fsDocs) {
    var byId = {};
    (gkPosts || []).forEach(function (p) { byId[p.id] = p; });
    (fsDocs || []).forEach(function (d) {
      if (d.deleted) { delete byId[d.id]; return; }
      byId[d.id] = this._fsToAppPost(d);
    }.bind(this));
    var out = Object.keys(byId).map(function (k) { return byId[k]; })
      .filter(function (p) { return !p.deleted; })
      .sort(function (a, b) { return b.ts - a.ts; });
    /* Build 18: el muro y el panel fusionan igual que el feed —
     * comentarios extra y mis ecos en vuelo también aquí. */
    return this._withEchoComments(this._mergeExtraComments(out));
  };
  GoogleDriveAdapter.prototype._mergeMessages = function (me, other, gkMsgs) {
    var convId = window.JSRealtime.convId(me, other);
    var byId = {};
    /* v0.9.1: el histórico del portero CACHEADO entra SIEMPRE en la
     * fusión, también cuando el llamante pasa [] (getMessagesLive,
     * que es lo que pinta paintChatMessages al repintar en vivo):
     * antes el repintado descartaba el histórico y los mensajes
     * anteriores «desaparecían» de la vista aunque seguían guardados
     * en el portero. El argumento, si viene, manda sobre la caché
     * (es la copia fresca recién traída); la deduplicación es por
     * id, como ya hacía la fusión. */
    (this._gkMsgCache[convId] || []).forEach(function (m) { byId[m.id] = m; });
    (gkMsgs || []).forEach(function (m) { byId[m.id] = m; });
    (this._msgCache[convId] || []).forEach(function (m) { byId[m.id] = m; });
    var out = Object.keys(byId).map(function (k) { return byId[k]; });
    this.getPendingMessages(me, other).forEach(function (m) {
      if (!byId[m.id]) out.push(m);
    });
    return out.sort(function (a, b) { return a.ts - b.ts; });
  };
  /* ------------------------- bandeja de salida ------------------------- */
  GoogleDriveAdapter.prototype._outboxKey = function (email) { return "js_outbox_v1_" + email; };
  GoogleDriveAdapter.prototype._loadOutbox = function (email) {
    try { return JSON.parse(localStorage.getItem(this._outboxKey(email)) || "[]"); } catch (e) { return []; }
  };
  GoogleDriveAdapter.prototype._saveOutbox = function (email, list) {
    try { localStorage.setItem(this._outboxKey(email), JSON.stringify(list)); } catch (e) {}
  };
  GoogleDriveAdapter.prototype._enqueueMessage = function (msg) {
    var list = this._loadOutbox(msg.from);
    list.push({ msg: msg, attempts: 0, nextTry: 0 });
    this._saveOutbox(msg.from, list);
    this._flushOutbox();
  };
  /* Vaciado FIFO estricto: se intenta SOLO la cabeza de la cola.
   * Si confirma, sale de la bandeja y se sigue con la siguiente; si
   * falla (o aún no le toca tras un fallo), las demás ESPERAN detrás
   * con su espera creciente (1,2,4… máx. 30 s). Con el vaciado por
   * entradas anterior, un segundo mensaje podía adelantar al primero
   * si la espera de este era más larga, y la conversación recibía
   * «dos» antes que «uno» al volver la conexión — el desorden de la
   * v0.4 que esta bandeja viene a curar (ejercido en la suite de
   * acceso, Fase G). Al confirmar, el aviso externo por correo sale
   * por el portero (acción notifyMail, con su tope de 1/hora) y el
   * listener trae el mensaje «oficial». */
  /* v0.9.4 build 19 (A10 de la auditoría completa) — la bandeja
   * deja de ser UNA fila global: el orden FIFO se conserva DENTRO
   * de cada conversación (eso es lo que protege: que «dos» no
   * llegue antes que «uno» a la MISMA persona), pero una cabeza
   * atascada ya no clava los mensajes a las DEMÁS personas. Y los
   * errores transitorios tienen TOPE: a los MAX_OUTBOX_ATTEMPTS
   * intentos la entrada pasa a «fallido» con su burbuja de
   * reintento — antes reintentaba para siempre y la burbuja se
   * quedaba en «Sending...» eternamente. */
  var MAX_OUTBOX_ATTEMPTS = 6;
  /* Las «cabezas» de la bandeja: la primera entrada no fallida de
   * cada conversación, en el orden de la lista. Solo una cabeza
   * por conversación puede estar en vuelo (el orden interno). */
  GoogleDriveAdapter.prototype._outboxHeads = function (list) {
    var seen = {}, heads = [];
    (list || []).forEach(function (e) {
      if (e.failed) return;
      var conv = window.JSRealtime.convId(e.msg.from, e.msg.to);
      if (seen[conv]) return;
      seen[conv] = true;
      heads.push(e);
    });
    return heads;
  };
  GoogleDriveAdapter.prototype._flushOutbox = function () {
    if (!this._rt || !this._me || this._flushing) return;
    var self = this;
    var list = this._loadOutbox(this._me);
    if (!list.length) { this._scheduleOutbox(list); return; }
    /* La candidata: la primera cabeza VENCIDA (su turno llegó).
     * Una cabeza en espera (nextTry futuro) no bloquea a las
     * cabezas de otras conversaciones. */
    var now = Date.now();
    var heads = this._outboxHeads(list);
    var head = null;
    for (var i = 0; i < heads.length; i++) {
      if (!heads[i].nextTry || heads[i].nextTry <= now) { head = heads[i]; break; }
    }
    if (!head) { this._scheduleOutbox(list); return; }
    this._flushing = true;
    var convId = window.JSRealtime.convId(head.msg.from, head.msg.to);
    this._rt.transport.sendMessage(convId, head.msg).then(function () {
      var cur = self._loadOutbox(self._me).filter(function (e) { return e.msg.id !== head.msg.id; });
      self._saveOutbox(self._me, cur);
      /* Aviso interno espejo + correo externo por el portero
       * (acción notifyMail, con su tope de 1/hora). */
      self._rtNotify(head.msg.to, { type: "message", from: head.msg.from,
                                    text: (head.msg.text || "").slice(0, 80) });
      self._gatekeeper("notifyMail", { to: head.msg.to, kind: "message" }).catch(function () {});
      self._emit({ kind: "messages", convId: convId });
      self._flushing = false;
      self._flushOutbox();
    }).catch(function (err) {
      var code = String((err && err.message) || "");
      /* v0.9.1: el SDK real de Firestore NUNCA pone «PERMISSION_DENIED»
       * en err.message (dice «Missing or insufficient permissions»);
       * la señal fiable es err.code. Sin clasificar por code, una
       * denegación real se trataba como transitoria: reintento con
       * espera creciente PARA SIEMPRE y la burbuja clavada en
       * «Sending...». Permanentes por code: permission-denied (las
       * reglas no van a cambiar reintentando), not-found e
       * invalid-argument (el documento/la petición no se arreglan
       * solos). Se conservan los textos propios del adaptador y del
       * doble (PERMISSION_DENIED, NOT_FRIENDS, MEMBER_NOT_FOUND,
       * BLOCKED), que llegan en err.message. */
      var sdkCode = String((err && err.code) || "");
      var permanent = ["PERMISSION_DENIED", "NOT_FRIENDS", "MEMBER_NOT_FOUND", "BLOCKED"]
        .indexOf(code) >= 0 ||
        ["permission-denied", "not-found", "invalid-argument"].indexOf(sdkCode) >= 0;
      var capped = false;
      var cur = self._loadOutbox(self._me);
      cur.forEach(function (e) {
        if (e.msg.id === head.msg.id) {
          if (permanent) { e.failed = true; }
          else {
            e.attempts = (e.attempts || 0) + 1;
            /* Build 19 (A10): tope de reintentos transitorios —
             * al llegar, la entrada se aparca como fallida (su
             * burbuja ofrece reintentar) y deja de bloquear. */
            if (e.attempts >= MAX_OUTBOX_ATTEMPTS) { e.failed = true; capped = true; }
            else e.nextTry = Date.now() + Math.min(1000 * Math.pow(2, e.attempts), 30000);
          }
        }
      });
      self._saveOutbox(self._me, cur);
      self._emit({ kind: "messages", convId: convId });
      self._flushing = false;
      /* Sea permanente, topado o transitorio, el vaciado SIGUE
       * con las demás conversaciones; el temporizador se rearma
       * solo si quedan cabezas en espera. */
      self._flushOutbox();
      if (!self._flushing) self._scheduleOutbox(self._loadOutbox(self._me));
    });
  };
  GoogleDriveAdapter.prototype._scheduleOutbox = function (list) {
    if (this._outboxTimer) { clearTimeout(this._outboxTimer); this._outboxTimer = null; }
    var heads = this._outboxHeads(list || []);
    if (!heads.length) return;
    var now = Date.now(), wait = null;
    heads.forEach(function (e) {
      var w = Math.max(250, (e.nextTry || 0) - now);
      if (wait === null || w < wait) wait = w;
    });
    var self = this;
    this._outboxTimer = setTimeout(function () { self._flushOutbox(); }, wait);
  };
  /* ------------------------- fotos: miniatura y original ------------------------- */
  GoogleDriveAdapter.prototype._makeThumb = function (dataUri) {
    return new Promise(function (resolve) {
      if (!dataUri || typeof dataUri !== "string" || dataUri.indexOf("data:image") !== 0) {
        resolve(dataUri);
        return;
      }
      var img = new Image();
      img.onload = function () {
        try {
          var max = 400, w = img.width, h = img.height;
          var scale = Math.min(1, max / Math.max(w, h));
          if (scale >= 1) { resolve(dataUri); return; }
          var cv = document.createElement("canvas");
          cv.width = Math.round(w * scale); cv.height = Math.round(h * scale);
          cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
          resolve(cv.toDataURL("image/jpeg", 0.72));
        } catch (e) { resolve(dataUri); }
      };
      img.onerror = function () { resolve(dataUri); };
      img.src = dataUri;
    });
  };
  /* La foto ORIGINAL de un post: v0.8 — si el post trae referencia
   * a un archivo del Drive de su autor (media[].fileId), se lee de
   * SU carpeta publicada con MI token; los legados la traen del
   * mapa legacyMedia del autor. Si algo falla, la miniatura. */
  GoogleDriveAdapter.prototype.getOriginalPhoto = function (post, idx) {
    var self = this;
    var media = post && post.media && post.media[idx];
    if (media && media.fileId) {
      return this.fetchDriveFile(post.author, media.fileId)
        .catch(function () { return (post.photos || [])[idx] || null; });
    }
    if (post && post._thumbs) {
      /* v0.8: un post LEGADO (sin media) trae su original del mapa
       * legacyMedia del AUTOR (su documento de miembro): el archivo
       * vive en SU Publicado/legado/posts/<id>/. El portero v6 ya no
       * sirve originales ajenos (USE_OWN_DRIVE). */
      var authorDoc = (this._memberCache || {})[post.author] || {};
      var legacyId = authorDoc.legacyMedia && authorDoc.legacyMedia[post.id] &&
                     authorDoc.legacyMedia[post.id][idx];
      if (legacyId) {
        return this.fetchDriveFile(post.author, legacyId)
          .catch(function () { return (post.photos || [])[idx] || null; });
      }
      /* v0.9.2: sin mapa legado no hay original que traer — la
       * rama «postPhoto» del portero se elimina (el portero v6 la
       * rechaza en producción, USE_OWN_DRIVE: era código muerto) y
       * se sirve la miniatura. */
      return Promise.resolve((post.photos || [])[idx] || null);
    }
    return Promise.resolve((post && post.photos || [])[idx] || null);
  };
  /* ================= v0.8: MI PROPIO DRIVE =================
   * Modelo nuevo (orden del dueño): cada miembro guarda SU contenido
   * en SU Google Drive. Estructura dentro de la carpeta de la app
   * «Jared's Scrolling» (creada con mi token, scope drive.file):
   *   Publicado/  — compartido SOLO con los correos del directorio
   *                 (rol lector; jamás «cualquiera con el enlace»):
   *                 posts/ albumes/ historias/ reels/ perfil/ legado/
   *   Mensajes/   — sin compartir en bloque; cada subcarpeta
   *                 Mensajes/<correo> se comparte SOLO con ese
   *                 destinatario.
   *   Privado/    — jamás compartido: borradores y originales sin
   *                 postear. Nada sin postear entra en Publicado.
   * La lista de acceso de Publicado se sincroniza contra el
   * directorio (Firestore) en segundo plano: altas entran, bajas y
   * expulsados salen, en silencio. Los demás leen mi contenido con
   * SU token (scope drive.readonly) por el ID de carpeta que el
   * directorio publica (pubFolderId). */
  var DRIVE_API = "https://www.googleapis.com/drive/v3";
  var DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3";
  GoogleDriveAdapter.prototype._driveApi = function (method, path, opts) {
    opts = opts || {};
    var self = this;
    return this._token().then(function (token) {
      var headers = { "Authorization": "Bearer " + token };
      var init = { method: method, headers: headers };
      if (opts.json !== undefined) {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(opts.json);
      }
      if (opts.body !== undefined) init.body = opts.body;
      return fetch(DRIVE_API + path, init).then(function (r) {
        if (!r.ok) {
          var err = new Error("DRIVE_HTTP_" + r.status);
          err.status = r.status;
          throw err;
        }
        if (opts.raw) return r;
        return r.status === 204 ? {} : r.json();
      });
    });
  };
  GoogleDriveAdapter.prototype._dataUriToBlob = function (dataUri) {
    var m = /^data:([^;,]+)?(;base64)?,(.*)$/.exec(dataUri || "");
    if (!m) return new Blob([dataUri || ""], { type: "application/octet-stream" });
    var mime = m[1] || "application/octet-stream";
    if (m[2]) {
      var bin = atob(m[3]);
      var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return new Blob([arr], { type: mime });
    }
    return new Blob([decodeURIComponent(m[3])], { type: mime });
  };
  GoogleDriveAdapter.prototype._driveList = function (q) {
    return this._driveApi("GET", "/files?q=" + encodeURIComponent(q) +
      "&fields=" + encodeURIComponent("files(id,name,mimeType,size)") + "&pageSize=100")
      .then(function (res) { return res.files || []; });
  };
  GoogleDriveAdapter.prototype._findOrCreateFolder = function (name, parentId) {
    var self = this;
    var q = "name = '" + name.replace(/'/g, "\\'") + "' and '" + parentId +
            "' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false";
    return this._driveList(q).then(function (files) {
      if (files.length) return files[0].id;
      return self._driveApi("POST", "/files", { json: {
        name: name, mimeType: "application/vnd.google-apps.folder",
        parents: [parentId]
      } }).then(function (f) { return f.id; });
    });
  };
  GoogleDriveAdapter.prototype._myFolders = function () {
    if (this._foldersP) return this._foldersP;
    var self = this;
    var me = this._me;
    var stored = null;
    try { stored = JSON.parse(localStorage.getItem("js_v08_folders_" + me) || "null"); } catch (e) {}
    var build = function () {
      return self._findOrCreateFolder("Jared's Scrolling", "root").then(function (root) {
        return Promise.all([
          self._findOrCreateFolder("Publicado", root),
          self._findOrCreateFolder("Mensajes", root),
          self._findOrCreateFolder("Privado", root)
        ]).then(function (tops) {
          var pub = tops[0];
          return Promise.all([
            self._findOrCreateFolder("posts", pub),
            self._findOrCreateFolder("albumes", pub),
            self._findOrCreateFolder("historias", pub),
            self._findOrCreateFolder("reels", pub),
            self._findOrCreateFolder("perfil", pub),
            self._findOrCreateFolder("legado", pub)
          ]).then(function (subs) {
            var ids = { root: root, pub: pub, msg: tops[1], priv: tops[2],
                        posts: subs[0], albumes: subs[1], historias: subs[2],
                        reels: subs[3], perfil: subs[4], legado: subs[5] };
            self._folderIds = ids;
            self._pubFolderId = pub;
            try { localStorage.setItem("js_v08_folders_" + me, JSON.stringify(ids)); } catch (e) {}
            return ids;
          });
        });
      });
    };
    /* Si ya los creé una vez, verifico que la carpeta publicada
     * sigue existiendo (pudo borrarse); si no, reconstruyo. */
    this._foldersP = (stored && stored.pub)
      ? this._driveApi("GET", "/files/" + stored.pub + "?fields=id,trashed")
          .then(function (f) {
            if (f && !f.trashed) { self._folderIds = stored; self._pubFolderId = stored.pub; return stored; }
            return build();
          }).catch(function () { return build(); })
      : build();
    return this._foldersP;
  };
  /* Alta de mi espacio: carpetas + publicar mi pubFolderId en el
   * directorio (portero y espejo de Firestore) + primera sync de ACL. */
  GoogleDriveAdapter.prototype.setupMyDrive = function () {
    /* v0.9.2 (puerta de acceso): el alta de mi espacio se hace UNA
     * vez por sesión aunque la pidan dos caminos a la vez (antes
     * setPubFolder se llamaba dos veces en la misma entrada). Si
     * falla, se libera la promesa para poder reintentar. */
    if (this._setupP) return this._setupP;
    var self = this;
    this._setupP = this._myFolders().then(function (ids) {
      var jobs = [];
      jobs.push(self._gatekeeper("setPubFolder", { pubFolderId: ids.pub }).catch(function () {}));
      if (self._rt && self._rt.transport && self._rt.transport.updateMyMember) {
        jobs.push(self._rt.transport.updateMyMember({ pubFolderId: ids.pub }).catch(function () {}));
      }
      return Promise.all(jobs).then(function () {
        return self.syncPublishedAcl(true).then(function () { return ids; });
      });
    }).catch(function (err) { self._setupP = null; throw err; });
    return this._setupP;
  };
  GoogleDriveAdapter.prototype._directoryEmails = function () {
    var out = [];
    var map = this._membersRt || {};
    var me = this._me;
    Object.keys(map).forEach(function (email) {
      var m = map[email];
      if (email !== me && m && !m.expelled) out.push(email);
    });
    return out;
  };
  /* Sincronización de la lista de acceso de mi carpeta publicada
   * contra el directorio: entran los miembros actuales, salen los
   * que ya no están (bajas y EXPULSADOS). En silencio, en segundo
   * plano, con el consentimiento único del registro. Jamás se crea
   * un permiso «anyone»: solo usuarios concretos con rol lector. */
  GoogleDriveAdapter.prototype.syncPublishedAcl = function (force) {
    var self = this;
    var now = Date.now();
    if (this._aclSyncing) return this._aclSyncing;
    if (!force && this._aclAt && now - this._aclAt < 30000) return Promise.resolve(false);
    this._aclAt = now;
    var run = this._myFolders().then(function (ids) {
      return self._driveApi("GET", "/files/" + ids.pub +
        "/permissions?fields=" + encodeURIComponent("permissions(id,emailAddress,role,type)"))
        .then(function (res) {
          var current = res.permissions || [];
          var wanted = {};
          self._directoryEmails().forEach(function (e) { wanted[e.toLowerCase()] = e; });
          var have = {};
          var jobs = [];
          current.forEach(function (p) {
            if (p.role === "owner") return;
            var em = (p.emailAddress || "").toLowerCase();
            if (p.type === "anyone" || p.type === "domain") {
              /* Nunca debió existir: se retira siempre. */
              jobs.push(self._driveApi("DELETE", "/files/" + ids.pub + "/permissions/" + p.id).catch(function () {}));
              return;
            }
            if (em && wanted[em]) { have[em] = true; return; }
            /* Ya no es miembro (baja o expulsión): fuera. */
            jobs.push(self._driveApi("DELETE", "/files/" + ids.pub + "/permissions/" + p.id).catch(function () {}));
          });
          Object.keys(wanted).forEach(function (em) {
            if (have[em]) return;
            jobs.push(self._driveApi("POST", "/files/" + ids.pub +
              "/permissions?sendNotificationEmail=false",
              { json: { type: "user", role: "reader", emailAddress: wanted[em] } }).catch(function () {}));
          });
          return Promise.all(jobs).then(function () { return true; });
        });
    }).catch(function () { return false; });
    this._aclSyncing = run.then(function (r) { self._aclSyncing = null; return r; });
    return this._aclSyncing;
  };
  /* Subcarpeta de mensajes con UN destinatario: vive bajo Mensajes/
   * (fuera del árbol publicado) y se comparte solo con él. */
  GoogleDriveAdapter.prototype._msgFolderFor = function (peer) {
    var self = this;
    this._msgFolders = this._msgFolders || {};
    if (this._msgFolders[peer]) return this._msgFolders[peer];
    var p = this._myFolders().then(function (ids) {
      return self._findOrCreateFolder(peer, ids.msg).then(function (fid) {
        return self._driveApi("GET", "/files/" + fid +
          "/permissions?fields=" + encodeURIComponent("permissions(id,emailAddress,role,type)"))
          .then(function (res) {
            var has = (res.permissions || []).some(function (x) {
              return (x.emailAddress || "").toLowerCase() === peer.toLowerCase() && x.role !== "owner";
            });
            if (has) return fid;
            return self._driveApi("POST", "/files/" + fid +
              "/permissions?sendNotificationEmail=false",
              { json: { type: "user", role: "reader", emailAddress: peer } })
              .then(function () { return fid; });
          }).catch(function () { return fid; });
      });
    });
    this._msgFolders[peer] = p;
    return p;
  };
  /* Subida multipart a Drive. v0.9.2 (Frente 4): con onProgress se
   * usa XMLHttpRequest, que SÍ reporta el progreso de subida
   * (fetch no lo expone): la subida de un reel enseña su avance en
   * vez de una espera silenciosa. Sin callback, el camino fetch de
   * siempre, intacto. onProgress recibe la fracción 0..1. */
  GoogleDriveAdapter.prototype._uploadBlob = function (folderId, name, blob, onProgress) {
    var self = this;
    return this._token().then(function (token) {
      var meta = new Blob([JSON.stringify({ name: name, parents: [folderId] })],
                          { type: "application/json" });
      var form = new FormData();
      form.append("metadata", meta);
      form.append("file", blob);
      var url = DRIVE_UPLOAD + "/files?uploadType=multipart&fields=id,size,name";
      if (typeof onProgress === "function") {
        return new Promise(function (resolve, reject) {
          var xhr = new XMLHttpRequest();
          xhr.open("POST", url);
          xhr.setRequestHeader("Authorization", "Bearer " + token);
          xhr.upload.onprogress = function (ev) {
            if (ev && ev.total > 0) {
              try { onProgress(Math.min(1, ev.loaded / ev.total)); } catch (e) {}
            }
          };
          xhr.onload = function () {
            if (xhr.status >= 200 && xhr.status < 300) {
              try { resolve(JSON.parse(xhr.responseText || "{}")); }
              catch (e) { reject(new Error("DRIVE_UPLOAD_PARSE")); }
            } else {
              var err = new Error("DRIVE_UPLOAD_" + xhr.status);
              err.status = xhr.status;
              reject(err);
            }
          };
          xhr.onerror = function () { reject(new Error("DRIVE_UPLOAD_NETWORK")); };
          xhr.send(form);
        });
      }
      return fetch(url, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token },
        body: form
      }).then(function (r) {
        if (!r.ok) { var e = new Error("DRIVE_UPLOAD_" + r.status); e.status = r.status; throw e; }
        return r.json();
      });
    });
  };
  GoogleDriveAdapter.prototype._uploadDataUri = function (folderId, name, dataUri, onProgress) {
    return this._uploadBlob(folderId, name, this._dataUriToBlob(dataUri), onProgress);
  };
  /* Leer un archivo del Drive de otro miembro (o el mío) con MI
   * token: devuelve una URL de objeto lista para <img>/<video>.
   * Si el dueño no me compartió su carpeta (o me expulsaron y su
   * app ya sincronizó), Drive responde 403/404 → DRIVE_DENIED. */
  /* Build 19 (A13): la caché de URLs de objeto tiene TOPE (40):
   * cada URL retiene su Blob entero en memoria — sin tope, una
   * sesión larga de fotos y videos la hacía crecer sin límite
   * (medido en la auditoría). Al pasar del tope se revocan las
   * más viejas (LRU por orden de inserción/acceso). */
  var FILE_URL_CACHE_MAX = 40;
  GoogleDriveAdapter.prototype._fileUrlPut = function (fileId, url) {
    this._fileUrlCache = this._fileUrlCache || {};
    this._fileUrlCache[fileId] = url;
    var keys = Object.keys(this._fileUrlCache);
    while (keys.length > FILE_URL_CACHE_MAX) {
      var oldest = keys.shift();
      try { URL.revokeObjectURL(this._fileUrlCache[oldest]); } catch (e) {}
      delete this._fileUrlCache[oldest];
    }
  };
  GoogleDriveAdapter.prototype.fetchDriveFile = function (owner, fileId) {
    var self = this;
    this._fileUrlCache = this._fileUrlCache || {};
    if (this._fileUrlCache[fileId]) {
      /* Acceso reciente: se re-inserta al final (LRU real). */
      var hit = this._fileUrlCache[fileId];
      delete this._fileUrlCache[fileId];
      this._fileUrlCache[fileId] = hit;
      return Promise.resolve(hit);
    }
    return this._driveApi("GET", "/files/" + fileId + "?alt=media", { raw: true })
      .then(function (r) { return r.blob(); })
      .then(function (blob) {
        var url = URL.createObjectURL(blob);
        self._fileUrlPut(fileId, url);
        return url;
      })
      .catch(function (e) {
        var denied = !!e && (e.status === 403 || e.status === 404);
        var err = new Error(denied ? "DRIVE_DENIED" : "DRIVE_READ_FAILED");
        err.status = e && e.status;
        throw err;
      });
  };
  /* Build 19 (A14): «Limpiar caché» limpia DE VERDAD las cachés
   * locales de contenido (instantáneas y extras servidos, URLs de
   * objeto de medios). NO toca la sesión, la configuración, la
   * bóveda, la bandeja de salida ni las marcas de migración: son
   * estado, no caché. */
  GoogleDriveAdapter.prototype.clearLocalCaches = function () {
    var self = this;
    try {
      Object.keys(this._fileUrlCache || {}).forEach(function (k) {
        try { URL.revokeObjectURL(self._fileUrlCache[k]); } catch (e) {}
      });
    } catch (e) {}
    this._fileUrlCache = {};
    try {
      var drop = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k === "js_snapshot_v1" || (k && k.indexOf("js_myextras_v1_") === 0)) drop.push(k);
      }
      drop.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    } catch (e) {}
    try {
      if (window.indexedDB) {
        var req = window.indexedDB.open("js-snapshot-db", 1);
        req.onsuccess = function () {
          try {
            var db = req.result;
            var tx = db.transaction("kv", "readwrite");
            tx.objectStore("kv").delete("snapshot");
            tx.oncomplete = function () { try { db.close(); } catch (e) {} };
          } catch (e) {}
        };
      }
    } catch (e) {}
    return Promise.resolve(true);
  };
  /* Azúcar para las vistas: resuelve la URL reproducible de un
   * medio (post/mensaje/reel) desde el Drive de su autor. */
  GoogleDriveAdapter.prototype.resolveMediaSrc = function (owner, media) {
    if (!media || !media.fileId) return Promise.resolve(null);
    /* v0.9: video + carcasa con handler jsstream → URL de streaming
     * directa, sin descargar el archivo entero como Blob. */
    var stream = streamUrlFor(media);
    if (stream) return Promise.resolve(stream);
    return this.fetchDriveFile(owner, media.fileId);
  };
  /* v0.9: la vista marca un fileId cuyo <video> jsstream falló, para
   * que no se le vuelva a entregar la URL de streaming (ver app.js). */
  GoogleDriveAdapter.prototype.disableStreaming = function (fileId) {
    if (fileId) _streamOff[fileId] = true;
  };
  /* Migración v0.8 (los 2 miembros actuales): al primer arranque,
   * la app crea mi carpeta, la comparte según el directorio y COPIA
   * mi contenido legado desde la raíz del admin (el portero lo
   * exporta: lista + bytes, solo lo MÍO) a mi Publicado/legado (y a
   * Publicado/posts enlazando los posts cuyo id venga en el
   * nombre). Cada archivo se VERIFICA por tamaño tras subirlo.
   * Nada se borra de la raíz: la limpieza es un paso posterior del
   * admin, con la copia ya verificada. Sin re-registro ni duplicar:
   * soy el mismo miembro; si algo falla, se reintenta en el
   * siguiente arranque (la marca solo se pone al completar). */
  GoogleDriveAdapter.prototype.maybeMigrateV8 = function () {
    var self = this;
    var me = this._me;
    if (!me) return Promise.resolve(false);
    var flag = "js_v08_migrated_" + me;
    try { if (localStorage.getItem(flag)) return Promise.resolve(false); } catch (e) {}
    return this.setupMyDrive().then(function (ids) {
      return self._gatekeeper("migrationExport", {}).then(function (res) {
        var files = (res && res.files) || [];
        /* v0.8: la copia PRESERVA la ruta (posts/<id>/photo-N.jpg,
         * albums/<id>/…) en subcarpetas de Publicado/legado, y con
         * ella se construye el mapa de originales legados
         * (legacyMedia: postId → [fileId…]) que se publica en MI
         * documento de miembro: cualquier lector trae el original
         * de un post legado desde MI carpeta publicada. */
        var subCache = { "": ids.legado };
        var legacyMedia = {};
        var folderForPath = function (path) {
          var parts = path.split("/").slice(0, -1);
          var chain = Promise.resolve(ids.legado);
          var key = "";
          parts.forEach(function (part) {
            var myKey = (key ? key + "/" : "") + part;
            key = myKey;
            chain = chain.then(function (parentId) {
              if (subCache[myKey]) return subCache[myKey];
              return self._findOrCreateFolder(part, parentId).then(function (id) {
                subCache[myKey] = id;
                return id;
              });
            });
          });
          return chain;
        };
        var chain = Promise.resolve(0);
        files.forEach(function (f) {
          chain = chain.then(function (done) {
            return self._gatekeeper("migrationFile", { fileId: f.id }).then(function (fr) {
              if (!fr || !fr.file || !fr.file.b64) return done;
              var dataUri = "data:" + (fr.file.mime || "application/octet-stream") +
                            ";base64," + fr.file.b64;
              var relPath = f.path || fr.file.name || f.name;
              return folderForPath(relPath).then(function (destId) {
                return self._uploadDataUri(destId, fr.file.name || f.name, dataUri)
                  .then(function (up) {
                    if (Number(up.size) !== Number(f.size)) return done;
                    var pm = /^posts\/([^/]+)\/photo-(\d+)\.jpg$/.exec(relPath);
                    if (pm && up.id) {
                      legacyMedia[pm[1]] = legacyMedia[pm[1]] || [];
                      legacyMedia[pm[1]][parseInt(pm[2], 10) - 1] = up.id;
                    }
                    return done + 1;
                  });
              });
            }).catch(function () { return done; });
          });
        });
        return chain.then(function (verified) {
          if (verified < files.length) return false; /* reintento al próximo arranque */
          try { localStorage.setItem(flag, String(Date.now())); } catch (e) {}
          if (self._rt && self._rt.transport && self._rt.transport.updateMyMember) {
            var patch = { migratedV8: true };
            if (Object.keys(legacyMedia).length) patch.legacyMedia = legacyMedia;
            self._rt.transport.updateMyMember(patch).catch(function () {});
          }
          return true;
        });
      }).catch(function () { return false; });
    }).catch(function () { return false; });
  };
  /* ================= v0.8: REELS =================
   * El video vive en MI Publicado/reels; el documento de Firestore
   * lleva metadatos + fileId + portada en miniatura. Los reels son
   * PÚBLICOS para todos los miembros (excepción del dueño): el
   * listener trae la colección entera y las interacciones reusan
   * las formas de los posts (likes [], reactions {}, comments []). */
  /* data.onProgress (v0.9.2, Frente 4): fracción 0..1 de la subida
   * del video — la app la pinta; nada de espera silenciosa. */
  GoogleDriveAdapter.prototype.createReel = function (me, data) {
    var self = this;
    return this._myFolders().then(function (ids) {
      var videoBlob = data.videoBlob || self._dataUriToBlob(data.videoDataUri || "");
      return self._uploadBlob(ids.reels, "reel-" + Date.now() + ".mp4", videoBlob,
                              typeof data.onProgress === "function" ? data.onProgress : null)
        .then(function (up) {
          var reel = { id: uid("reel"), author: me, fileId: up.id,
            coverFileId: null, coverThumb: null,
            caption: data.caption || "", ts: Date.now(),
            duration: data.duration || 0,
            sound: data.sound || { kind: "original", title: "" },
            templateId: data.templateId || null,
            subtitles: data.subtitles || [],
            likes: [], reactions: {}, comments: [], deleted: false };
          var coverJob = data.coverDataUri
            ? self._uploadDataUri(ids.reels, "cover-" + Date.now() + ".jpg", data.coverDataUri)
                .then(function (cup) { reel.coverFileId = cup.id; })
                .catch(function () {})
            : Promise.resolve();
          return coverJob.then(function () {
            var thumbJob = data.coverDataUri
              ? self._makeThumb(data.coverDataUri).then(function (th) { reel.coverThumb = th; }).catch(function () {})
              : Promise.resolve();
            return thumbJob.then(function () {
              if (self._rt) return self._rt.transport.putReel(reel).then(function () { return reel; });
              return reel;
            });
          });
        });
    });
  };
  GoogleDriveAdapter.prototype._ensureReelsListener = function () {
    /* v0.9.2: la guarda es una bandera propia — la caché puede
     * venir SEMBRADA por la foto local (Frente 5) y eso no debe
     * impedir enganchar el listener vivo. */
    if (!this._rt || this._reelsListening) return;
    this._reelsListening = true;
    var self = this;
    if (!this._reelsDocs) this._reelsDocs = [];
    try {
      this._rt.transport.onReels(function (docs) {
        self._reelsDocs = docs || [];
        /* Build 19 (A5): los comentarios en subcolección de los
         * reels que ya tengo se escuchan también (tope prudente:
         * los 25 más recientes; el resto se suscribe al abrir). */
        (docs || []).slice(0, 25).forEach(function (d) { self._ensureReelComments(d.id); });
        self._emit({ kind: "reels" });
      });
    } catch (e) {}
  };
  /* v0.9.2 (Frente 5): puesta al día completa al arrancar — en
   * cuanto el directorio vivo está, se enganchan TAMBIÉN los
   * listeners de feed, historias y reels (antes nacían perezosos
   * al visitar cada pestaña): todo lo ocurrido mientras la app
   * estaba cerrada aterriza en los primeros segundos y los
   * contadores lo reflejan sin visitar cada pestaña. */
  GoogleDriveAdapter.prototype._ensureLiveListeners = function () {
    if (!this._rt) return;
    if (this._membersRt && !this._friendsCache) {
      try {
        this._friendsCache = this._friendsRt();
        this._friendsSeeded = true; /* nació de mi documento real */
      } catch (e) {}
    }
    this._ensureFeedListener();
    this._ensureStoriesListener();
    this._ensureReelsListener();
  };
  GoogleDriveAdapter.prototype.getReels = function () {
    this._ensureReelsListener();
    return Promise.resolve(this.getReelsCached());
  };
  GoogleDriveAdapter.prototype.getReelsCached = function () {
    var docs = (this._reelsDocs || []).filter(function (r) { return !r.deleted; })
      .slice().sort(function (a, b) { return b.ts - a.ts; });
    /* Build 19 (A5): los comentarios que NO viven en el documento
     * del reel (subcolección + mis ecos en vuelo) se funden en una
     * COPIA — el documento cacheado nunca se contamina, como en
     * los posts del build 18. */
    var self = this;
    return docs.map(function (d) {
      var extra = (self._reelComments[d.id] || []).concat(self._echoReelComments[d.id] || []);
      if (!extra.length) return d;
      var merged = (d.comments || []).slice();
      extra.forEach(function (c) {
        var dup = merged.some(function (b) { return self._sameComment(b, c); });
        if (!dup) merged.push(c);
      });
      var indexed = merged.map(function (c, i) { return { c: c, i: i }; });
      indexed.sort(function (x, y) {
        return ((x.c.ts || 0) - (y.c.ts || 0)) || (x.i - y.i);
      });
      var copy = Object.assign({}, d);
      copy.comments = indexed.map(function (x) { return x.c; });
      return copy;
    });
  };
  /* Build 19 (A5): listener de la subcolección de comentarios de
   * UN reel (gemelo del de posts): lo que llega se guarda y se
   * emite; la app parchea SOLO la zona de comentarios de esa
   * tarjeta. Se suscribe al entrar el reel en la caché (con un
   * tope prudente) y cuando la vista abre sus comentarios. */
  GoogleDriveAdapter.prototype._ensureReelComments = function (reelId) {
    if (!this._rt || !reelId || this._reelCommentSubs[reelId]) return;
    var tr = this._rt.transport;
    if (!tr || typeof tr.onReelComments !== "function") return;
    var self = this;
    try {
      this._reelCommentSubs[reelId] = tr.onReelComments(reelId, function (comments) {
        self._reelComments[reelId] = comments || [];
        self._emit({ kind: "reels" });
      });
    } catch (e) { /* reel ilegible para mí: sin listener */ }
  };
  GoogleDriveAdapter.prototype.ensureReelComments = function (reelId) {
    this._ensureReelComments(reelId);
  };
  GoogleDriveAdapter.prototype.mutateReel = function (reelId, fn) {
    if (!this._rt) return Promise.reject(new Error("NO_RT"));
    return this._rt.transport.mutateReel(reelId, fn);
  };
  GoogleDriveAdapter.prototype.deleteReel = function (me, reelId) {
    return this.mutateReel(reelId, function (doc, by) {
      if (doc.author !== by && by !== window.JS_CONFIG.ADMIN_EMAIL) return null;
      doc.deleted = true;
      return doc;
    }).then(function () { return true; });
  };
  /* Interacciones de reels (v0.8): las mismas de los posts, pero
   * abiertas a TODO miembro (los reels son públicos en la red). El
   * eco local pinta al instante; el transporte confirma. */
  GoogleDriveAdapter.prototype._reelLocalFlip = function (reelId, flip) {
    this._reelsDocs = (this._reelsDocs || []).map(function (d) {
      if (d.id !== reelId) return d;
      var copy = JSON.parse(JSON.stringify(d));
      return flip(copy) || copy;
    });
    this._emit({ kind: "reels" });
  };
  /* Build 19 (A5): foto del estado previo de un reel para la
   * reversión VERDADERA — si la transacción falla, el documento
   * cacheado vuelve a ser exactamente el de antes del volteo
   * (hasta el build 18 el volteo local se quedaba puesto aunque
   * el transporte rechazara: la «reversión» leía el documento ya
   * volteado). */
  GoogleDriveAdapter.prototype._reelSnapshot = function (reelId) {
    var cur = (this._reelsDocs || []).filter(function (r) { return r.id === reelId; })[0];
    return cur ? JSON.parse(JSON.stringify(cur)) : null;
  };
  GoogleDriveAdapter.prototype._reelRestore = function (reelId, snap) {
    if (!snap) return;
    this._reelsDocs = (this._reelsDocs || []).map(function (d) {
      return d.id === reelId ? snap : d;
    });
    this._emit({ kind: "reels" });
  };
  GoogleDriveAdapter.prototype.toggleLikeReel = function (me, reelId) {
    var self = this;
    var snap = this._reelSnapshot(reelId);
    var flip = function (doc) {
      doc.likes = doc.likes || [];
      var i = doc.likes.indexOf(me);
      if (i < 0) doc.likes.push(me); else doc.likes.splice(i, 1);
      return doc;
    };
    this._reelLocalFlip(reelId, flip);
    if (!this._rt) { this._reelRestore(reelId, snap); return Promise.reject(new Error("NO_RT")); }
    return this._rt.transport.mutateReel(reelId, flip).then(function (doc) {
      if (doc.author !== me && doc.likes.indexOf(me) >= 0) {
        self._rtNotify(doc.author, { type: "like", from: me, postId: reelId });
      }
      return doc;
    }).catch(function (err) {
      self._reelRestore(reelId, snap);
      throw err;
    });
  };
  GoogleDriveAdapter.prototype.toggleReactionReel = function (me, reelId, emoji) {
    var self = this;
    var snap = this._reelSnapshot(reelId);
    var flip = function (doc) {
      doc.reactions = doc.reactions || {};
      doc.reactions[emoji] = doc.reactions[emoji] || [];
      var i = doc.reactions[emoji].indexOf(me);
      if (i < 0) doc.reactions[emoji].push(me); else doc.reactions[emoji].splice(i, 1);
      if (!doc.reactions[emoji].length) delete doc.reactions[emoji];
      return doc;
    };
    this._reelLocalFlip(reelId, flip);
    if (!this._rt) { this._reelRestore(reelId, snap); return Promise.reject(new Error("NO_RT")); }
    return this._rt.transport.mutateReel(reelId, flip).then(function (doc) {
      if (doc.author !== me && (doc.reactions[emoji] || []).indexOf(me) >= 0) {
        self._rtNotify(doc.author, { type: "reaction", from: me, postId: reelId, text: emoji });
      }
      return doc;
    }).catch(function (err) {
      self._reelRestore(reelId, snap);
      throw err;
    });
  };
  /* v0.9.4 build 19 (A5) — comentar un reel recibe el tratamiento
   * del build 18 en posts: ECO optimista al instante y escritura
   * en la SUBCOLECCIÓN reels/{id}/comments (fuera del documento
   * del reel: confirmar ya no lo lee ni lo reescribe entero).
   * Respaldo compatible: si el transporte no conoce la
   * subcolección o la escritura se deniega (reglas sin publicar),
   * se cae a la transacción sobre el array de siempre — lo que
   * ven los builds ≤18 no cambia. Si AMBOS caminos fallan, el eco
   * se retira y la promesa rechaza: el comentario no se finge. */
  GoogleDriveAdapter.prototype.addReelComment = function (me, reelId, text) {
    var self = this;
    var comment = { id: uid("c"), author: me, text: (text || "").trim(), ts: Date.now() };
    if (!comment.text) return Promise.reject(new Error("EMPTY_COMMENT"));
    if (!this._rt) return Promise.reject(new Error("NO_RT"));
    var tr = this._rt.transport;
    var echo = Object.assign({}, comment, { pending: true });
    (this._echoReelComments[reelId] = this._echoReelComments[reelId] || []).push(echo);
    this._emit({ kind: "reels" });
    var reel = (this._reelsDocs || []).filter(function (r) { return r.id === reelId; })[0];
    var notify = function () {
      if (reel && reel.author !== me) {
        self._rtNotify(reel.author, { type: "comment", from: me, postId: reelId, text: comment.text.slice(0, 80) });
      }
    };
    var dropEcho = function () {
      self._echoReelComments[reelId] = (self._echoReelComments[reelId] || [])
        .filter(function (c) { return c.id !== comment.id; });
    };
    var viaArray = function () {
      return tr.mutateReel(reelId, function (doc) {
        doc.comments = doc.comments || [];
        if (!doc.comments.some(function (c) { return c.id === comment.id; })) doc.comments.push(comment);
        return doc;
      }).then(function (doc) {
        dropEcho();
        self._emit({ kind: "reels" });
        notify();
        return doc;
      });
    };
    if (!tr || typeof tr.addReelComment !== "function") return viaArray();
    this._ensureReelComments(reelId);
    return tr.addReelComment(reelId, comment).then(function () {
      dropEcho();
      self._emit({ kind: "reels" });
      notify();
      return comment;
    }).catch(function () {
      return viaArray();
    }).catch(function (err) {
      dropEcho();
      self._emit({ kind: "reels" });
      throw err;
    });
  };
  /* ================= v0.8: ÁLBUMES EN FIRESTORE =================
   * Los metadatos del álbum viven en Firestore (colección albums);
   * los originales, en MI Publicado/albumes/<albumId>/. La
   * privacidad fina (álbum/foto) se aplica en la app sobre los
   * metadatos, como manda la Batería 2. */
  GoogleDriveAdapter.prototype._albumsFor = function (owner) {
    var self = this;
    this._albumsCache = this._albumsCache || {};
    this._albumsWaiters = this._albumsWaiters || {};
    if (!this._rt) return Promise.resolve(null);
    if (this._albumsCache[owner]) return Promise.resolve(this._albumsCache[owner]);
    if (this._albumsWaiters[owner]) return this._albumsWaiters[owner];
    var p = new Promise(function (resolve) {
      var done = false;
      try {
        self._rt.transport.onAlbums(owner, function (docs) {
          self._albumsCache[owner] = docs || [];
          self._emit({ kind: "albums", owner: owner });
          if (!done) { done = true; resolve(self._albumsCache[owner]); }
        });
      } catch (e) { resolve(null); }
      setTimeout(function () { if (!done) { done = true; resolve(self._albumsCache[owner] || null); } }, 4000);
    });
    this._albumsWaiters[owner] = p;
    return p;
  };
  GoogleDriveAdapter.prototype.getAlbumsFs = function (me, owner) {
    return this._albumsFor(owner);
  };
  GoogleDriveAdapter.prototype.createAlbumFs = function (me, name) {
    var album = { id: uid("album"), owner: me, name: name || "",
                  privacy: "friends", cover: null, photos: [], ts: Date.now() };
    if (!this._rt) return Promise.reject(new Error("NO_RT"));
    return this._rt.transport.putAlbum(album).then(function () { return album; });
  };
  GoogleDriveAdapter.prototype.addPhotoToAlbumFs = function (me, albumId, photoDataUri) {
    var self = this;
    /* Build 19 (A9): eco al instante — la miniatura se calcula
     * primero y la foto aparece en el álbum como «subiendo»
     * mientras el original viaja; si algo falla, el eco queda
     * marcado fallido (visible) y la promesa rechaza. */
    return this._makeThumb(photoDataUri).catch(function () { return photoDataUri; })
      .then(function (thumb) {
        var echo = { thumb: thumb, fileId: null, pending: true, failed: false };
        (self._echoAlbumPhotos[albumId] = self._echoAlbumPhotos[albumId] || []).push(echo);
        self._emit({ kind: "albums", owner: me });
        var drop = function () {
          self._echoAlbumPhotos[albumId] = (self._echoAlbumPhotos[albumId] || [])
            .filter(function (e) { return e !== echo; });
        };
        return self._myFolders().then(function (ids) {
          return self._findOrCreateFolder(albumId, ids.albumes).then(function (folderId) {
            return self._uploadDataUri(folderId, "foto-" + Date.now() + ".jpg", photoDataUri)
              .then(function (up) {
                echo.fileId = up.id;
                return self._rt.transport.mutateAlbum(albumId, function (doc, by) {
                  if (doc.owner !== by) return null;
                  doc.photos = doc.photos || [];
                  doc.photos.push({ fileId: up.id, thumb: thumb, privacy: "inherit", ts: Date.now() });
                  return doc;
                }).then(function (doc) {
                  drop();
                  self._emit({ kind: "albums", owner: me });
                  return (doc.photos || []).length;
                });
              });
          });
        }).catch(function (err) {
          echo.pending = false; echo.failed = true;
          self._emit({ kind: "albums", owner: me });
          throw err;
        });
      });
  };
  GoogleDriveAdapter.prototype.mutateAlbumFs = function (albumId, fn) {
    if (!this._rt) return Promise.reject(new Error("NO_RT"));
    return this._rt.transport.mutateAlbum(albumId, fn);
  };
  /* ------------------------- presencia -------------------------
   * BOMBILLO (v0.6, especificación del dueño): verde si está en
   * línea, rojo si está fuera, NADA si su ajuste presenceVis no me
   * deja verlo. Para que el cambio se vea en segundos y no en
   * minutos: latido cada ~45 s (lo marca la app; v0.9.2 — antes
   * ~25 s), ventana de «en línea» de ~100 s (v0.9.2 — antes 60 s;
   * ampliada en proporción al latido para que el bombillo no
   * parpadee entre latidos), marca de salida inmediata al
   * ocultar/cerrar la app (clearPresence) y listener que empuja
   * cada cambio. */
  var PRESENCE_WINDOW_MS = 100e3;
  GoogleDriveAdapter.prototype.touchPresence = function (me) {
    if (!this._rt) return Promise.resolve(false);
    var mine = this._memberCache[me];
    var vis = (mine && mine.privacy && mine.privacy.presenceVis) || "friends";
    if (vis === "nobody") {
      return this._rt.transport.deletePresence(me).then(function () { return true; },
                                                        function () { return false; });
    }
    return this._rt.transport.setPresence(me, Date.now()).then(function () { return true; },
                                                               function () { return false; });
  };
  /* Salida limpia: al pasar la app a segundo plano o cerrarse, mi
   * documento de presencia se retira en el acto (best-effort) y el
   * bombillo de mis amigos pasa a rojo en cuanto llega el listener. */
  GoogleDriveAdapter.prototype.clearPresence = function (me) {
    if (!this._rt) return Promise.resolve(false);
    var who = me || this._me;
    if (!who) return Promise.resolve(false);
    return this._rt.transport.deletePresence(who).then(function () { return true; },
                                                       function () { return false; });
  };
  GoogleDriveAdapter.prototype.getPresence = function (emails) {
    var states = this.getPresenceState(emails);
    var out = {};
    Object.keys(states).forEach(function (e) { out[e] = states[e] === "online"; });
    return out;
  };
  /* Estado por persona para el bombillo: 'online' | 'offline' |
   * 'hidden' (su ajuste no me deja verlo: sin bombillo). */
  GoogleDriveAdapter.prototype.getPresenceState = function (emails) {
    var out = {};
    if (!this._rt || !this._me) return out;
    var now = Date.now();
    (emails || []).forEach(function (email) {
      var target = this._memberCache[email];
      var vis = (target && target.privacy && target.privacy.presenceVis) || "friends";
      if (email === this._me) { out[email] = "online"; return; }
      if (vis === "nobody") { out[email] = "hidden"; return; }
      if (vis === "friends" && (this._friendsCache || []).indexOf(email) < 0) {
        out[email] = "hidden"; return;
      }
      var ts = this._presenceCache[email] || 0;
      out[email] = (ts && now - ts <= PRESENCE_WINDOW_MS) ? "online" : "offline";
    }.bind(this));
    return out;
  };
  /* ==================== v0.6: llamadas (señalización) ====================
   * El documento de llamada vive en Firestore (colección calls) y
   * lo gobiernan las reglas: solo amigos (o el canal del admin),
   * solo los dos participantes lo leen/tocan — ni el admin entra en
   * llamadas ajenas. El medio va por LiveKit (calls.js) con el token
   * que acuña el portero. Sin tiempo real no hay llamadas. */
  GoogleDriveAdapter.prototype.createCall = function (me, other, type) {
    if (!this._rt) return Promise.reject(new Error("CALLS_NEED_REALTIME"));
    var mine = this._memberCache[me] || {};
    var call = { id: uid("call"), from: me, to: other,
                 fromName: mine.name || "", fromHandle: mine.username || "",
                 type: type === "video" ? "video" : "voice",
                 state: "ringing", createdAt: Date.now(),
                 answeredAt: null, endedAt: null, endedBy: null,
                 participants: [me, other] };
    var self = this;
    return this._rt.transport.createCall(call).then(function () {
      self._callCache[call.id] = call;
      return call;
    });
  };
  GoogleDriveAdapter.prototype.updateCallState = function (callId, patch) {
    if (!this._rt) return Promise.reject(new Error("CALLS_NEED_REALTIME"));
    return this._rt.transport.updateCallState(callId, patch);
  };
  GoogleDriveAdapter.prototype.watchCall = function (callId, cb) {
    if (!this._rt) return Promise.resolve(function () {});
    var self = this;
    var r = this._rt.transport.onCall(callId, function (doc) {
      if (doc) self._callCache[callId] = doc;
      cb(doc);
    });
    return (r && typeof r.then === "function") ? r : Promise.resolve(r);
  };
  /* Mis llamadas (entrantes y salientes): alimenta el timbre. */
  GoogleDriveAdapter.prototype.watchMyCalls = function (cb) {
    if (!this._rt || !this._me) return function () {};
    var self = this;
    try {
      return this._rt.transport.onCalls(this._me, function (list) {
        (list || []).forEach(function (c) { self._callCache[c.id] = c; });
        cb(list || []);
        self._emit({ kind: "calls", calls: list || [] });
      });
    } catch (e) { return function () {}; }
  };
  /* El token de LiveKit lo acuña el portero (la secret vive solo en
   * sus Script Properties): verifica mi identidad, que el destino
   * es miembro y que somos amigos (o el canal del admin). */
  GoogleDriveAdapter.prototype.getLiveKitToken = function (me, other, callId) {
    return this._gatekeeper("livekitToken", { callId: callId, "with": other })
      .then(function (res) {
        return { token: res.token, wsUrl: res.wsUrl, room: res.room, identity: res.identity };
      });
  };

  /* ==================== v0.6: bloqueo total (Batería 2) ====================
   * Bloquear rompe la amistad, cancela solicitudes y cierra
   * mensajes/llamadas en las dos direcciones (lo aplican el portero
   * en su vía y las reglas de Firestore con la lista espejada en mi
   * proyección). Desbloquear NO restaura la amistad. */
  GoogleDriveAdapter.prototype.blockUser = function (me, email) {
    var self = this;
    /* Build 19 (A3): LOCAL primero — la lista queda en mi caché y
     * en mi documento privado (vía el espejo) al instante, que es
     * lo que las reglas de Firestore consultan; el portero queda
     * como espejo en segundo plano y su lista manda al llegar. */
    var list = (this._myBlockedList() || []).slice();
    if (list.indexOf(email) < 0) list.push(email);
    this._myBlocked = list;
    /* Build 16: bloquear quita la amistad EN EL SITIO sobre la
     * caché (sin anularla): el viejo «_friendsCache = null» era
     * el segundo agujero de la misma forma que el bug de la
     * amistad — el espejo siguiente escribía desde una caché
     * fría. El documento real también pierde la amistad: el
     * espejo escribe la lista ya filtrada (o la del documento
     * si la caché no estaba sembrada). */
    if (this._friendsCache) {
      this._friendsCache = this._friendsCache.filter(function (e) { return e !== email; });
    }
    if (this._rt && this._membersRtSeen) {
      var mine = this._friendsRt().filter(function (e) { return e !== email; });
      this._friendsCache = mine;
      this._friendsSeeded = true;
      this._rt.transport.updateMyMember({ friends: mine }).catch(function () {});
    }
    this._mirrorMember();
    this._gatekeeper("blockUser", { email: email }).then(function (res) {
      self._myBlocked = res.blocked || self._myBlocked;
      self._mirrorMember();
    }).catch(function (err) {
      self._actionError(String((err && err.message) || "GK_MIRROR"));
    });
    return Promise.resolve(this._myBlocked.slice());
  };
  GoogleDriveAdapter.prototype.unblockUser = function (me, email) {
    var self = this;
    /* Build 19 (A3): local primero, portero espejo detrás. */
    this._myBlocked = (this._myBlockedList() || []).filter(function (e) { return e !== email; });
    this._mirrorMember();
    this._gatekeeper("unblockUser", { email: email }).then(function (res) {
      self._myBlocked = res.blocked || self._myBlocked;
      self._mirrorMember();
    }).catch(function (err) {
      self._actionError(String((err && err.message) || "GK_MIRROR"));
    });
    return Promise.resolve(this._myBlocked.slice());
  };
  /* Build 19 (A3): la lista de bloqueados se sirve de la CACHÉ
   * (mi espejo local o mi documento privado) sin viajar al
   * portero en cada apertura de Ajustes; el portero refresca en
   * segundo plano UNA vez por sesión y corrige al llegar. Solo
   * la primera vez de la historia (sin ninguna copia local) se
   * espera su respuesta. */
  GoogleDriveAdapter.prototype._blockedMemberOf = function (email) {
    return this._memberCache[email] || (this._membersRt || {})[email] ||
      { email: email, name: email, photo: avatarURI("?", 262) };
  };
  GoogleDriveAdapter.prototype.getBlocked = function (me) {
    var self = this;
    var known = this._myBlockedList();
    if (known) {
      if (!this._blockedRefreshDone) {
        this._blockedRefreshDone = true;
        this._gatekeeper("blockedList", {}).then(function (res) {
          self._myBlocked = (res.members || []).map(function (m) { return m.email; });
          self._mirrorMember();
          self._emit({ kind: "directory" });
        }).catch(function () {});
      }
      return Promise.resolve(known.map(function (e) { return self._blockedMemberOf(e); }));
    }
    return this._gatekeeper("blockedList", {}).then(function (res) {
      self._blockedRefreshDone = true;
      self._myBlocked = (res.members || []).map(function (m) { return m.email; });
      return res.members || [];
    });
  };

  /* ==================== v0.6: mis datos (Ajustes) ==================== */
  /* Exportar lo propio (Batería 2): un JSON con mi registro, mis
   * publicaciones, álbumes, amigos, conversaciones con sus mensajes
   * y mis avisos — armado con las lecturas que la app ya puede hacer. */
  GoogleDriveAdapter.prototype.exportMyData = function (me) {
    var self = this;
    return Promise.all([
      this.getMember(me), this.getWall(me, me), this.getAlbums(me, me, { awaitLegacy: true }),
      this.getFriends(me), this.getConversations(me), this.getNotifications(me)
    ]).then(function (res) {
      var convs = res[4] || [];
      return Promise.all(convs.map(function (c) {
        return self.getMessages(me, c["with"]).then(function (msgs) {
          return { "with": c["with"], messages: msgs };
        }, function () { return { "with": c["with"], messages: [] }; });
      })).then(function (fullConvs) {
        return { app: "Jared's Scrolling", version: "0.6",
                 exportedAt: new Date().toISOString(),
                 member: res[0], posts: res[1] || [], albums: res[2] || [],
                 friends: res[3] || [], conversations: fullConvs,
                 notifications: (res[5] && res[5].notifications) || [] };
      });
    });
  };
  /* Borrar MI cuenta (nº 44: borrado total): el portero elimina mi
   * registro y todo mi contenido de Drive; Firestore pierde mi
   * proyección, presencia, avisos e historias y mis posts quedan
   * marcados borrados. Después la app cierra la sesión. */
  GoogleDriveAdapter.prototype.deleteMyAccount = function (me) {
    var self = this;
    return this._gatekeeper("deleteMyAccount", {}).then(function () {
      if (self._rt) {
        return self._rt.transport.deleteOwnAccount(me)
          .then(function () { return true; }, function () { return true; });
      }
      return true;
    });
  };
  /* Anuncio del admin (Batería 2). v0.9.2 — SIN PORTERO: hasta la
   * v0.9.1 el reparto dependía de que la acción «adminAnnounce»
   * del portero respondiera bien, y su error se tragaba tras el
   * toast genérico (el fallo que el dueño vio en su pantalla). El
   * anuncio es un dato de Firestore de nacimiento: se reparte SOLO
   * por _rtNotify a cada miembro del directorio vivo — que ya
   * excluye expulsados y bloqueos — y _rtNotify respeta la
   * preferencia «anuncios del admin» de cada destinatario. La
   * regla de notifications permite create/update a cualquier
   * miembro (verificado en firestore.rules). Sin tiempo real no
   * hay reparto posible: NO_RT, con el código a la vista. */
  GoogleDriveAdapter.prototype.adminAnnounce = function (me, text) {
    var self = this;
    var clean = String(text || "").trim();
    if (!clean) return Promise.reject(new Error("REQUIRED_FIELDS"));
    if (me !== window.JS_CONFIG.ADMIN_EMAIL) return Promise.reject(new Error("NOT_ADMIN"));
    if (!this._rt) return Promise.reject(new Error("NO_RT"));
    return this.getDirectory(me).then(function (list) {
      list.forEach(function (m) {
        self._rtNotify(m.email, { type: "announcement", from: me, text: clean.slice(0, 120) });
      });
      return list.length;
    });
  };

  /* ------------------------- notas de voz (carcasa) -------------------------
   * Grabación DENTRO de la app (Fase 2): la carcasa graba con
   * AVAudioRecorder vía el puente (getUserMedia no es fiable en
   * WKWebView). Sin puente o sin micrófono, la app cae al selector
   * de archivos de la v0.4. */
  GoogleDriveAdapter.prototype.voiceRecordStart = function () {
    if (!window.__NativeBridge.available()) return Promise.reject(new Error("VOICE_UNAVAILABLE"));
    return window.__NativeBridge.call("voiceStart").then(function (res) {
      if (!res || res.error) throw new Error((res && res.error) || "VOICE_FAILED");
      return true;
    });
  };
  GoogleDriveAdapter.prototype.voiceRecordStop = function () {
    if (!window.__NativeBridge.available()) return Promise.reject(new Error("VOICE_UNAVAILABLE"));
    return window.__NativeBridge.call("voiceStop").then(function (res) {
      if (!res || res.error || !res.audio) throw new Error((res && res.error) || "VOICE_FAILED");
      return res;
    });
  };
  GoogleDriveAdapter.prototype.voiceRecordCancel = function () {
    if (!window.__NativeBridge.available()) return Promise.resolve(true);
    return window.__NativeBridge.call("voiceCancel").then(function () { return true; },
                                                          function () { return true; });
  };

  /* ============================ fábrica ===============================
   * Con la configuración de Google presente (desde el 2026-11-29), la
   * app arranca con el GoogleDriveAdapter ACTIVO. El modo demo se
   * fuerza solo para pruebas con window.JS_FORCE_DEMO = true antes de
   * cargar la página (lo usa la suite automática). */
  window.JS_IS_DEMO = !(window.JS_CONFIG.GOOGLE_CLIENT_ID && window.JS_CONFIG.NETWORK_ROOT_FOLDER_ID) ||
                      window.JS_FORCE_DEMO === true;
  window.Drive = window.JS_IS_DEMO ? new MockDrive() : new GoogleDriveAdapter(window.JS_CONFIG);
  /* v0.9.4 b17 (espec de rendimiento, idea aprobada 4 — CARRILES DE
   * PRIORIDAD): árbitro interno compartido por ambos adaptadores.
   * La app marca cada gesto (toque de pestaña, enviar, reaccionar,
   * publicar, llamada) con noteInteraction(); el trabajo de fondo
   * DE VERDAD (sync de ACL, foto local) consulta bgPaused() y se
   * aparta mientras el usuario interactúa o hay un envío/llamada en
   * curso (markBusy). OJO: el latido de PRESENCIA no se aparta
   * nunca — es tráfico social del carril rápido (la puerta lo
   * rompía: test-access, fase J, lo destapó en el build 17). */
  (function () {
    var lastTouch = 0, busy = 0;
    window.Drive.noteInteraction = function () { lastTouch = Date.now(); };
    window.Drive.markBusy = function (on) { busy = Math.max(0, busy + (on ? 1 : -1)); };
    window.Drive.bgPaused = function () {
      return busy > 0 || (Date.now() - lastTouch) < 1500;
    };
  })();
  window.JS_AVATAR = avatarURI;
  window.JS_PHOTO = photoURI;
})();
