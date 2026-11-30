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
                   /* Privacidad por usuario (ver ESPECIFICACION.md §4):
                    * posts/albums: 'friends' | 'network'
                    * friendsList:  'friends' | 'network' | 'onlyme'
                    * requests:     'all' | 'none' (pausar solicitudes)
                    * emailVis:     'nobody' | 'friends' | 'network' */
                   privacy: { posts: "friends", albums: "friends", friendsList: "friends", requests: "all", emailVis: "friends", presenceVis: "friends" } };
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
             privacy: JSON.parse(JSON.stringify(m.privacy || { posts: "friends", albums: "friends", friendsList: "friends", requests: "all", emailVis: "friends", presenceVis: "friends" })) };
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
              privacy: { posts: "friends", albums: "friends", friendsList: "friends", requests: "all", emailVis: "friends", presenceVis: "friends" } };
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
                call: opts.call || null, seen: false };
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
  MockDrive.prototype.addStory = function (me, photo) {
    if (!photo) return Promise.reject(new Error("PHOTO_REQUIRED"));
    var story = { id: uid("story"), author: me, photo: photo, ts: Date.now() };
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
  MockDrive.prototype.startRealtime = function () { return Promise.resolve(false); };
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
    this._friendsCache = null;    // [emails] de mis amigos (o null)
    this._outboxTimer = null;
    this._flushing = false;
    this.onRealtimeEvent = null;  // la app pone aquí su manejador
    /* v0.6 — pase de velocidad y llamadas: cachés de pintado al
     * instante (las vistas se pintan desde aquí, sin esperar a la
     * red), ecos locales de lo que está en vuelo, llamadas y
     * preferencias. */
    this._feedCacheGk = null;     // último feed servido por el portero
    this._convCacheGk = null;     // últimas conversaciones del portero
    this._storiesCache = null;    // últimos grupos de historias (portero)
    this._storiesDocs = null;     // historias vivas de Firestore (docs)
    this._storiesKey = "";        // firma de autores del listener de historias
    this._gkMsgCache = {};        // convId -> mensajes del portero (sin RT)
    this._echoMsgs = {};          // convId -> [mensajes míos en vuelo, vía portero]
    this._echoComments = {};      // postId -> [comentarios míos en vuelo]
    this._callCache = {};         // callId -> documento de llamada
    this._myBlocked = null;       // [emails] bloqueados por mí (espejo)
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
    return this._gatekeeperUrl().then(function (url) {
      if (!url) return self._getMemberDirect(email);
      return self._gatekeeper("lookup", { email: email }).then(function (res) {
        return res.member ? JSON.parse(JSON.stringify(res.member)) : null;
      }).catch(function () { return self._getMemberDirect(email); });
    }).then(function (m) {
      if (m) self._memberCache[m.email] = m;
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
        email: email, username: username, photo: data.photo
      } }).then(function (res) {
        try { localStorage.setItem(LS_G_EMAIL, email); } catch (e) {}
        return JSON.parse(JSON.stringify(res.member));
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
                  privacy: { posts: "friends", albums: "friends", friendsList: "friends", requests: "all", emailVis: "friends" } };
        members[email] = m;
        return self._writeJson(r.dir.id, "members.json", members, r.file ? r.file.id : null)
          .then(function () {
            try { localStorage.setItem(LS_G_EMAIL, email); } catch (e) {}
            return JSON.parse(JSON.stringify(m));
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
  GoogleDriveAdapter.prototype.getDirectory = function (me) {
    var self = this;
    return this._gatekeeper("directory", {}).then(function (res) {
      var list = res.members || [];
      list.forEach(function (m) { self._memberCache[m.email] = m; });
      return list;
    });
  };
  GoogleDriveAdapter.prototype.getFriends = function (me) {
    var self = this;
    return this._gatekeeper("friends", {}).then(function (res) {
      var list = res.friends || [];
      list.forEach(function (m) { self._memberCache[m.email] = m; });
      self._friendsCache = list.map(function (m) { return m.email; });
      /* Con el conjunto de amigos conocido, el listener del feed se
       * (re)registra con los autores correctos y mi proyección de
       * miembro (con amigos) se espeja en Firestore. */
      if (self._rt) { self._ensureFeedListener(); self._mirrorMember(); }
      return list;
    });
  };
  GoogleDriveAdapter.prototype.getProfileFriends = function (me, owner) {
    return this._gatekeeper("profileFriends", { email: owner }).then(function (res) {
      return res.friends === undefined ? null : res.friends;
    });
  };
  GoogleDriveAdapter.prototype.sendRequest = function (from, to) {
    var self = this;
    return this._gatekeeper("sendRequest", { to: to }).then(function () {
      /* Espejo del aviso en Firestore (el portero también lo escribe
       * en su notifications.json, que es la vía de la v0.4). */
      self._rtNotify(to, { type: "request", from: from });
      return true;
    });
  };
  GoogleDriveAdapter.prototype.getIncomingRequests = function (me) {
    return this._gatekeeper("incomingRequests", {}).then(function (res) { return res.requests || []; });
  };
  GoogleDriveAdapter.prototype.respondRequest = function (me, requestId, accept) {
    var self = this;
    /* Primero se localiza al solicitante (para el aviso espejo de la
     * aceptación); luego responde el portero, que es quien manda. */
    return this._gatekeeper("incomingRequests", {}).then(function (res) {
      var req = (res.requests || []).filter(function (r) { return r.id === requestId; })[0];
      return self._gatekeeper("respondRequest", { requestId: requestId, accept: !!accept })
        .then(function () {
          if (accept && req) {
            self._rtNotify(req.from, { type: "request_accepted", from: me });
            self._friendsCache = null;
            self.getFriends(me).catch(function () {});
          }
          return true;
        });
    });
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
    var archive = this._gatekeeper("createPost", { post: {
      id: post.id, text: post.text, location: post.location || "", photos: photos
    } }).then(function (res) { return res.post; });
    if (this._rt) {
      archive.catch(function () { /* la custodia puede fallar sin tumbar el post vivo */ });
      Promise.all(photos.map(function (src) { return self._makeThumb(src); }))
        .then(function (thumbs) {
          return self._rt.transport.putPost({
            id: post.id, author: me, text: post.text || "",
            location: post.location || null, ts: post.ts,
            thumbs: thumbs, photoCount: photos.length,
            likes: [], reactions: {}, comments: [],
            edited: false, deleted: false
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
      archive.then(function () {
        self._emit({ kind: "postEcho", id: post.id, status: "confirmed" });
      }, function () {
        self._emit({ kind: "postEcho", id: post.id, status: "failed" });
      });
    }
    return Promise.resolve(post);
  };
  GoogleDriveAdapter.prototype.editPost = function (me, postId, data) {
    var self = this;
    return this._gatekeeper("editPost", { postId: postId, text: (data && data.text) || "" })
      .then(function (res) {
        if (self._rt && self._fsPost(postId)) {
          self._rt.transport.mutatePost(postId, function (doc) {
            doc.text = res.post.text; doc.edited = true; return doc;
          }).catch(function () {});
        }
        return res.post;
      });
  };
  GoogleDriveAdapter.prototype.deletePost = function (me, postId) {
    var self = this;
    return this._gatekeeper("deletePost", { postId: postId }).then(function () {
      if (self._rt && self._fsPost(postId)) {
        self._rt.transport.mutatePost(postId, function (doc) {
          doc.deleted = true; return doc;
        }).catch(function () {});
      }
      return true;
    });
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
    return this._gatekeeper("feed", {}).then(function (res) {
      self._feedCacheGk = res.posts || [];
      return self._withEchoComments(self._feedCacheGk);
    }, function () { return self.getFeedCached(); });
  };
  /* Lo que la vista pinta SIN esperar a la red: la caché viva (con
   * los comentarios míos aún en vuelo fusionados). */
  GoogleDriveAdapter.prototype.getFeedCached = function () {
    if (this._rt) {
      var self = this;
      var posts = (this._feedCache || []).filter(function (d) { return !d.deleted; })
        .map(function (d) { return self._fsToAppPost(d); });
      return this._withEchoComments(posts);
    }
    return this._withEchoComments(this._feedCacheGk || []);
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
  GoogleDriveAdapter.prototype.getWall = function (me, owner) {
    var self = this;
    return this._gatekeeper("wall", { email: owner }).then(function (res) {
      var gkPosts = res.posts === undefined ? [] : res.posts;
      if (gkPosts === null) return null;   /* candado por privacidad: manda el portero */
      if (!self._rt) return gkPosts;
      self._ensureWallListener(owner);
      return self._mergePosts(gkPosts, self._wallCache[owner] || []);
    });
  };
  GoogleDriveAdapter.prototype.getAllPosts = function () {
    var self = this;
    var gk = this._gatekeeper("allPosts", {}).then(function (res) { return res.posts || []; },
                                                function () { return []; });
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
        self._actionError("ACTION_FAILED");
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
        self._actionError("ACTION_FAILED");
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
      return this._rt.transport.mutatePost(postId, function (doc) {
        doc.comments.push({ id: comment.id, author: me, text: comment.text,
                            photo: comment.photo, parentId: comment.parentId, ts: comment.ts });
        return doc;
      }).then(function (doc) {
        if (doc.author !== me) {
          self._rtNotify(doc.author, { type: "comment", from: me, postId: postId, text: comment.text.slice(0, 80) });
        }
        return self._fsToAppPost(doc);
      }).catch(fail);
    }
    return this._gatekeeper("addComment", { postId: postId, text: comment.text,
      parentId: comment.parentId || null, photo: comment.photo || null })
      .then(function (res) { return res.post; }).catch(fail);
  };
  GoogleDriveAdapter.prototype.retryComment = function (me, postId, commentId) {
    var echoes = this._echoComments[postId] || [];
    var ec = echoes.filter(function (c) { return c.id === commentId; })[0];
    if (!ec) return Promise.resolve(false);
    ec.failed = false; ec.pending = true;
    this._emit({ kind: "feed" });
    return this._writeComment(me, postId, ec);
  };
  /* Conversaciones: la vista se pinta AL INSTANTE desde las cachés
   * (la del listener de Firestore manda; la del portero aporta el
   * histórico de la v0.4) y el portero se refresca en segundo plano
   * — abrir «Mensajes» ya no espera ninguna ida y vuelta. */
  GoogleDriveAdapter.prototype.getConversations = function (me) {
    var self = this;
    if (this._rt) {
      this._gatekeeper("conversations", {}).then(function (res) {
        self._convCacheGk = res.conversations || [];
        self._emit({ kind: "conversations" });
      }, function () {});
      return Promise.resolve(this.getConversationsCached());
    }
    return this._gatekeeper("conversations", {}).then(function (res) {
      self._convCacheGk = res.conversations || [];
      return self._convCacheGk;
    }, function () { return self._convCacheGk || []; });
  };
  GoogleDriveAdapter.prototype.getConversationsCached = function () {
    var self = this;
    var byWith = {};
    (this._convCacheGk || []).forEach(function (c) { byWith[c["with"]] = c; });
    if (this._rt) {
      (this._convCache || []).forEach(function (c) {
        var member = self._memberCache[c["with"]] ||
          { email: c["with"], name: c["with"], photo: avatarURI("?", 262), phrase: "" };
        byWith[c["with"]] = { "with": c["with"], member: member, last: c.last, unread: c.unread };
      });
    }
    return Object.keys(byWith).map(function (k) { return byWith[k]; })
      .sort(function (a, b) { return (b.last.ts || 0) - (a.last.ts || 0); });
  };
  /* Abrir una conversación: se registra el listener de su convId,
   * se fusiona histórico (portero) + vivo (Firestore) + pendientes
   * de mi bandeja de salida, y se marca «visto» en ambas vías. El
   * resultado del portero queda cacheado: la próxima apertura (y el
   * pintado al instante de la vista) no espera a la red. El «visto»
   * respeta mi ajuste de Ajustes (chatPrefs.readReceipts): si lo
   * apagué, mi app no marca leído y el otro no ve el «visto». */
  GoogleDriveAdapter.prototype.getMessages = function (me, other) {
    var self = this;
    var convId = window.JSRealtime.convId(me, other);
    if (!this._rt) {
      return this._gatekeeper("messages", { "with": other }).then(function (res) {
        self._gkMsgCache[convId] = res.messages || [];
        return self._mergeMessagesGk(me, other);
      });
    }
    this._openConv = convId;
    this._ensureMsgListener(convId);
    var gk = this._gatekeeper("messages", { "with": other })
      .then(function (res) { return res.messages || []; }, function () { return []; });
    return gk.then(function (gkMsgs) {
      self._gkMsgCache[convId] = gkMsgs;
      if (self._readReceiptsOn()) self._rt.transport.markSeen(convId, me).catch(function () {});
      return self._mergeMessages(me, other, gkMsgs);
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
    return this._loadOutbox(me).filter(function (e) {
      return e.msg.to === other;
    }).map(function (e) {
      var m = JSON.parse(JSON.stringify(e.msg));
      m.pending = true;
      if (e.failed) m.failed = true;
      return m;
    }).sort(function (a, b) { return a.ts - b.ts; });
  };
  /* Envío OPTIMISTA con bandeja de salida: el mensaje se devuelve
   * al instante (la app lo pinta ya como «enviando») y se confirma
   * por detrás. Con tiempo real, la bandeja FIFO de la v0.5 (con la
   * v0.6: un fallo PERMANENTE — sin amistad, bloqueado, denegado —
   * marca la entrada como fallida y NO bloquea la cola; la burbuja
   * queda visible con «Reintentar», nunca desaparece en silencio).
   * Sin tiempo real, la vía del portero también pinta al instante:
   * el mensaje nace como eco local y el portero confirma detrás. */
  GoogleDriveAdapter.prototype.sendMessage = function (me, to, text, opts) {
    opts = opts || {};
    var self = this;
    if (!this._rt) {
      var convId0 = window.JSRealtime.convId(me, to);
      var echo = { id: uid("m"), from: me, to: to, text: text || "",
                   photo: opts.photo || null, audio: opts.audio || null,
                   call: opts.call || null,
                   ts: Date.now(), seen: false, pending: true, _echo: true };
      (this._echoMsgs[convId0] = this._echoMsgs[convId0] || []).push(echo);
      this._sendEchoViaGatekeeper(me, to, echo);
      return Promise.resolve(JSON.parse(JSON.stringify(echo)));
    }
    var msg = { id: uid("m"), from: me, to: to, text: text || "",
                photo: opts.photo || null, audio: opts.audio || null,
                call: opts.call || null,
                ts: Date.now(), seen: false,
                participants: [me, to] };
    this._enqueueMessage(msg);
    var shown = JSON.parse(JSON.stringify(msg));
    shown.pending = true;
    return Promise.resolve(shown);
  };
  GoogleDriveAdapter.prototype._sendEchoViaGatekeeper = function (me, to, echo) {
    var self = this;
    var convId = window.JSRealtime.convId(me, to);
    this._gatekeeper("sendMessage", { to: to, text: echo.text || "",
      photo: echo.photo || null, audio: echo.audio || null })
      .then(function () {
        /* Confirmado: se trae el histórico para fusionar y el eco
         * se retira solo (misma ventana de fusión). */
        self.getMessages(me, to).then(function () {
          self._emit({ kind: "messages", convId: convId });
        }, function () {});
      })
      .catch(function () {
        echo.failed = true; echo.pending = false;
        self._emit({ kind: "messages", convId: convId });
      });
  };
  /* Reintento manual de un mensaje marcado fallido (las dos vías). */
  GoogleDriveAdapter.prototype.retryMessage = function (me, other, msgId) {
    var self = this;
    if (this._rt) {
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
    ec.failed = false; ec.pending = true;
    this._emit({ kind: "messages", convId: convId });
    this._sendEchoViaGatekeeper(me, other, ec);
    return Promise.resolve(true);
  };
  GoogleDriveAdapter.prototype.updateProfile = function (me, data) {
    data = data || {};
    var self = this;
    return this._gatekeeper("updateProfile", { name: data.name, phrase: data.phrase, photo: data.photo, cover: data.cover })
      .then(function (res) {
        if (res.member) self._memberCache[me] = res.member;
        self._mirrorMember();
        return res.member;
      });
  };
  GoogleDriveAdapter.prototype.updatePrivacy = function (me, privacy) {
    var self = this;
    return this._gatekeeper("updatePrivacy", { privacy: privacy || {} })
      .then(function (res) {
        if (res.member) self._memberCache[me] = res.member;
        self._mirrorMember();
        /* Si mi presencia pasa a «nadie», el latido la retira. */
        self.touchPresence(me);
        return res.member;
      });
  };
  GoogleDriveAdapter.prototype.getAlbums = function (me, owner) {
    return this._gatekeeper("albums", { email: owner }).then(function (res) {
      return res.albums === undefined ? null : res.albums;
    });
  };
  GoogleDriveAdapter.prototype.createAlbum = function (me, name) {
    return this._gatekeeper("createAlbum", { name: name }).then(function (res) { return res.album; });
  };
  GoogleDriveAdapter.prototype.addPhotoToAlbum = function (me, albumId, photo) {
    return this._gatekeeper("addPhotoToAlbum", { albumId: albumId, photo: photo })
      .then(function (res) { return res.count; });
  };
  GoogleDriveAdapter.prototype.setAlbumCover = function (me, albumId, index) {
    return this._gatekeeper("setAlbumCover", { albumId: albumId, index: index })
      .then(function () { return true; });
  };
  GoogleDriveAdapter.prototype.setAlbumPrivacy = function (me, albumId, value) {
    return this._gatekeeper("setAlbumPrivacy", { albumId: albumId, value: value })
      .then(function () { return true; });
  };
  GoogleDriveAdapter.prototype.setPhotoPrivacy = function (me, albumId, index, value) {
    return this._gatekeeper("setPhotoPrivacy", { albumId: albumId, index: index, value: value })
      .then(function () { return true; });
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
    return this._gatekeeper("stories", {}).then(function (res) {
      self._storiesCache = res.groups || [];
      return self._storiesCache;
    }, function () { return self._storiesCache || []; });
  };
  GoogleDriveAdapter.prototype.getStoriesCached = function () {
    if (!this._rt) return this._storiesCache || [];
    var byAuthor = {};
    (this._storiesDocs || []).forEach(function (s) {
      (byAuthor[s.author] = byAuthor[s.author] || []).push(s);
    });
    return Object.keys(byAuthor).map(function (email) {
      var items = byAuthor[email].slice().sort(function (a, b) { return b.ts - a.ts; });
      return { email: email, latest: items[0].ts,
               items: items.map(function (s) {
                 return { id: s.id, author: s.author, photo: s.thumb, ts: s.ts, _thumbs: true };
               }) };
    }).sort(function (a, b) { return b.latest - a.latest; });
  };
  GoogleDriveAdapter.prototype._ensureStoriesListener = function () {
    if (!this._rt || !this._me) return;
    var authors = [this._me].concat(this._friendsCache || []);
    var key = authors.slice().sort().join(",");
    if (key === this._storiesKey && this._storiesDocs !== null) return;
    this._storiesKey = key;
    var self = this;
    try {
      this._rt.transport.onStories(authors, function (docs) {
        self._storiesDocs = docs || [];
        self._emit({ kind: "feed" });
      });
    } catch (e) {}
  };
  GoogleDriveAdapter.prototype.addStory = function (me, photo) {
    var self = this;
    var story = { id: uid("story"), author: me, photo: photo, ts: Date.now() };
    var archive = this._gatekeeper("addStory", { photo: photo, id: story.id })
      .then(function (res) { return res.story; });
    if (this._rt) {
      archive.catch(function () {});
      this._makeThumb(photo).then(function (thumb) {
        return self._rt.transport.putStory({ id: story.id, author: me, thumb: thumb, ts: story.ts });
      }).catch(function () {});
    }
    return Promise.resolve(story);
  };
  /* La foto ORIGINAL de una historia pintada con miniatura: se pide
   * al portero (acción storyPhoto, que la lee del archivo en Drive);
   * si algo falla, se muestra la miniatura. */
  GoogleDriveAdapter.prototype.getOriginalStory = function (story) {
    if (story && story._thumbs) {
      return this._gatekeeper("storyPhoto", { storyId: story.id })
        .then(function (res) { return res.photo || story.photo; })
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
    if (this._rt && this._notifCache) {
      var items = this._filterNotifs(me, this._notifCache.items || [])
        .slice().sort(function (a, b) { return b.ts - a.ts; });
      return Promise.resolve({ notifications: items,
        unread: items.filter(function (n) { return !n.read; }).length });
    }
    return this._gatekeeper("notifications", {}).then(function (res) {
      var items = self._filterNotifs(me, res.notifications || []);
      return { notifications: items,
               unread: items.filter(function (n) { return !n.read; }).length };
    });
  };
  /* Mapa tipo de aviso → preferencia de Ajustes que lo gobierna. */
  var NOTIF_TYPE_PREF = { message: "messages", call: "calls", friend_post: "friendPosts",
    request: "requests", request_accepted: "requests", like: "likesComments",
    reaction: "likesComments", comment: "likesComments", announcement: "adminAnnouncements" };
  GoogleDriveAdapter.prototype._filterNotifs = function (me, items) {
    var mine = this._memberCache[me];
    var prefs = (mine && mine.notifPrefs) || {};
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
    return this._gatekeeper("updatePrefs", { prefs: prefs || {} }).then(function (res) {
      if (res.member) self._memberCache[me] = res.member;
      self._mirrorMember();
      return res.member;
    });
  };
  GoogleDriveAdapter.prototype.markNotificationsRead = function (me) {
    var self = this;
    var gkP = this._gatekeeper("markNotificationsRead", {}).then(function () { return true; },
                                                                 function () { return true; });
    if (this._rt) {
      return this._rt.transport.markNotificationsRead(me)
        .then(function () { return gkP; }, function () { return gkP; });
    }
    return gkP;
  };
  GoogleDriveAdapter.prototype.adminGetMembers = function (me) {
    return this._gatekeeper("adminMembers", {}).then(function (res) { return res.members || []; });
  };
  GoogleDriveAdapter.prototype.adminExpel = function (me, target) {
    var self = this;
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
      self._mirrorMember();
      self.touchPresence(email);
      self._flushOutbox();
      if (self._friendsCache) self._ensureFeedListener();
      /* v0.6: mis llamadas (timbre entrante) y mi lista de
       * bloqueados (el espejo la necesita para las reglas). */
      try { self.watchMyCalls(function () {}); } catch (e) {}
      self.getBlocked(email).catch(function () {});
      return true;
    }).catch(function () { self._rtStarting = null; return false; });
    this._rtStarting = p;
    return p;
  };
  GoogleDriveAdapter.prototype._stopRealtime = function () {
    if (this._outboxTimer) { clearTimeout(this._outboxTimer); this._outboxTimer = null; }
    this._rt = null;
    this._msgCache = {}; this._msgListeners = {}; this._openConv = null;
    this._convCache = null; this._notifCache = null; this._feedCache = null;
    this._wallCache = {}; this._wallListeners = {}; this._allPostsCache = null;
    this._feedCacheGk = null; this._convCacheGk = null; this._storiesCache = null;
    this._storiesDocs = null; this._storiesKey = ""; this._gkMsgCache = {};
    this._echoMsgs = {}; this._echoComments = {}; this._callCache = {};
    window.JSRealtime.close();
  };
  /* Mi proyección pública en Firestore: las reglas la necesitan para
   * saber quién es miembro y quién es amigo de quién. Se espeja tras
   * cada cambio (registro lo hace el portero; aquí va la copia de
   * lectura rápida para reglas y presencia). */
  GoogleDriveAdapter.prototype._mirrorMember = function () {
    if (!this._rt || !this._me) return;
    var self = this;
    var me = this._me;
    var known = this._memberCache[me];
    var build = function (m) {
      if (!m) return;
      self._rt.transport.putMember({
        email: m.email, name: m.name, lastName: m.lastName || "",
        username: m.username || "", phrase: m.phrase || "", photo: m.photo,
        cover: m.cover || null,
        since: m.since, expelled: !!m.expelled, isAdmin: m.email === window.JS_CONFIG.ADMIN_EMAIL,
        privacy: m.privacy || {}, friends: (self._friendsCache || []).slice(),
        blocked: (self._myBlocked || []).slice(),
        notifPrefs: m.notifPrefs || {}, chatPrefs: m.chatPrefs || {}
      }).catch(function () {});
    };
    if (known) build(known);
    else this.getMember(me).then(build).catch(function () {});
  };
  /* Aviso espejo en Firestore (el portero guarda el suyo en Drive;
   * con tiempo real activo la app lee los de Firestore). Si el
   * destinatario apagó ese tipo en sus Ajustes y su preferencia me
   * es conocida, ni siquiera se crea. */
  GoogleDriveAdapter.prototype._rtNotify = function (email, evt) {
    if (!this._rt) return;
    var target = this._memberCache[email];
    var key = NOTIF_TYPE_PREF[evt.type];
    if (target && key && target.notifPrefs && target.notifPrefs[key] === false) return;
    this._rt.transport.addNotification(email, {
      id: uid("n"), type: evt.type, from: evt.from, postId: evt.postId || null,
      text: evt.text || "", ts: Date.now(), read: false
    }).catch(function () {});
  };
  /* Aviso para MÍ (p. ej. llamada perdida): lo crea mi propio
   * cliente, que conoce mis preferencias de primera mano. */
  GoogleDriveAdapter.prototype.notifySelf = function (me, evt) {
    var mine = this._memberCache[me];
    var key = NOTIF_TYPE_PREF[evt.type];
    if (mine && key && mine.notifPrefs && mine.notifPrefs[key] === false) {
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
    return { id: doc.id, author: doc.author, text: doc.text || "",
             location: doc.location || null, ts: doc.ts,
             photos: (doc.thumbs || []).slice(), photoCount: doc.photoCount || (doc.thumbs || []).length,
             likes: doc.likes || [], reactions: doc.reactions || {},
             comments: doc.comments || [], edited: !!doc.edited, deleted: !!doc.deleted,
             _thumbs: true };
  };
  GoogleDriveAdapter.prototype._mergePosts = function (gkPosts, fsDocs) {
    var byId = {};
    (gkPosts || []).forEach(function (p) { byId[p.id] = p; });
    (fsDocs || []).forEach(function (d) {
      if (d.deleted) { delete byId[d.id]; return; }
      byId[d.id] = this._fsToAppPost(d);
    }.bind(this));
    return Object.keys(byId).map(function (k) { return byId[k]; })
      .filter(function (p) { return !p.deleted; })
      .sort(function (a, b) { return b.ts - a.ts; });
  };
  GoogleDriveAdapter.prototype._mergeMessages = function (me, other, gkMsgs) {
    var convId = window.JSRealtime.convId(me, other);
    var byId = {};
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
  GoogleDriveAdapter.prototype._flushOutbox = function () {
    if (!this._rt || !this._me || this._flushing) return;
    var self = this;
    var list = this._loadOutbox(this._me);
    if (!list.length) { this._scheduleOutbox(list); return; }
    /* FIFO con fallos marcados: la cabeza es la primera entrada NO
     * fallida (una entrada con fallo permanente queda aparcada con
     * su burbuja «fallido · reintentar» y no bloquea a las demás). */
    var head = null;
    for (var i = 0; i < list.length; i++) { if (!list[i].failed) { head = list[i]; break; } }
    if (!head) { this._scheduleOutbox(list); return; }
    if (head.nextTry && head.nextTry > Date.now()) { this._scheduleOutbox(list); return; }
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
      var permanent = ["PERMISSION_DENIED", "NOT_FRIENDS", "MEMBER_NOT_FOUND", "BLOCKED"]
        .indexOf(code) >= 0;
      var cur = self._loadOutbox(self._me);
      cur.forEach(function (e) {
        if (e.msg.id === head.msg.id) {
          if (permanent) { e.failed = true; }
          else {
            e.attempts = (e.attempts || 0) + 1;
            e.nextTry = Date.now() + Math.min(1000 * Math.pow(2, e.attempts), 30000);
          }
        }
      });
      self._saveOutbox(self._me, cur);
      self._emit({ kind: "messages", convId: convId });
      self._flushing = false;
      if (permanent) self._flushOutbox();
      else self._scheduleOutbox(self._loadOutbox(self._me));
    });
  };
  GoogleDriveAdapter.prototype._scheduleOutbox = function (list) {
    if (this._outboxTimer) { clearTimeout(this._outboxTimer); this._outboxTimer = null; }
    var next = null;
    (list || []).forEach(function (e) { if (!e.failed && !next) next = e; });
    if (!next) return;
    var wait = Math.max(250, (next.nextTry || 0) - Date.now());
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
  /* La foto ORIGINAL de un post: si el post se pintó con miniaturas
   * (Firestore), se pide al portero (acción postPhoto, que la lee de
   * Drive y exige poder ver el post); si no, la que ya trae el post. */
  GoogleDriveAdapter.prototype.getOriginalPhoto = function (post, idx) {
    if (post && post._thumbs) {
      return this._gatekeeper("postPhoto", { postId: post.id, index: idx })
        .then(function (res) { return res.photo || (post.photos || [])[idx] || null; })
        .catch(function () { return (post.photos || [])[idx] || null; });
    }
    return Promise.resolve((post && post.photos || [])[idx] || null);
  };
  /* ------------------------- presencia -------------------------
   * BOMBILLO (v0.6, especificación del dueño): verde si está en
   * línea, rojo si está fuera, NADA si su ajuste presenceVis no me
   * deja verlo. Para que el cambio se vea en segundos y no en
   * minutos: latido cada ~25 s (lo marca la app), ventana de «en
   * línea» de 60 s, marca de salida inmediata al ocultar/cerrar la
   * app (clearPresence) y listener que empuja cada cambio. */
  var PRESENCE_WINDOW_MS = 60e3;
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
    return this._gatekeeper("blockUser", { email: email }).then(function (res) {
      self._myBlocked = res.blocked || [];
      self._friendsCache = null;
      self._mirrorMember();
      return self._myBlocked;
    });
  };
  GoogleDriveAdapter.prototype.unblockUser = function (me, email) {
    var self = this;
    return this._gatekeeper("unblockUser", { email: email }).then(function (res) {
      self._myBlocked = res.blocked || [];
      self._mirrorMember();
      return self._myBlocked;
    });
  };
  GoogleDriveAdapter.prototype.getBlocked = function (me) {
    var self = this;
    return this._gatekeeper("blockedList", {}).then(function (res) {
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
      this.getMember(me), this.getWall(me, me), this.getAlbums(me, me),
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
  /* Anuncio del admin (Batería 2): el portero lo reparte a los
   * avisos de todos los miembros (respetando su preferencia de
   * «anuncios del admin») y el espejo de Firestore lo lleva en vivo. */
  GoogleDriveAdapter.prototype.adminAnnounce = function (me, text) {
    var self = this;
    return this._gatekeeper("adminAnnounce", { text: text || "" }).then(function (res) {
      if (self._rt) {
        self.getDirectory(me).then(function (list) {
          list.forEach(function (m) {
            self._rtNotify(m.email, { type: "announcement", from: me, text: (text || "").slice(0, 120) });
          });
        }).catch(function () {});
      }
      return res.sent || 0;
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
  window.JS_AVATAR = avatarURI;
  window.JS_PHOTO = photoURI;
})();
