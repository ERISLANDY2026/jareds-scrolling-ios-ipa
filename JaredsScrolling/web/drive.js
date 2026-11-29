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
 *      El token de acceso lo aportará el flujo de «Entrar con Google»
 *      (window.__googleTokenProvider) cuando el administrador complete su
 *      paso único en Google Cloud; sin token, sus métodos devuelven el
 *      error GOOGLE_AUTH_PENDING y la app lo muestra tal cual.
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
                   privacy: { posts: "friends", albums: "friends", friendsList: "friends", requests: "all", emailVis: "friends" } };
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
  MockDrive.prototype._publicMember = function (m) {
    return { email: m.email, name: m.name, lastName: m.lastName || "", username: m.username || "",
             phrase: m.phrase, photo: m.photo, since: m.since,
             expelled: !!m.expelled,
             privacy: JSON.parse(JSON.stringify(m.privacy || { posts: "friends", albums: "friends", friendsList: "friends", requests: "all", emailVis: "friends" })) };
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
              privacy: { posts: "friends", albums: "friends", friendsList: "friends", requests: "all", emailVis: "friends" } };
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
      .filter(function (e) { return e !== me && !self.state.members[e].expelled; })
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
    if (target.privacy && target.privacy.requests === "none") {
      return Promise.reject(new Error("REQUESTS_PAUSED"));
    }
    this.state.requests.push({ id: uid("req"), from: from, to: to, status: "pending", ts: Date.now() });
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
    if (accept) this.state.friendships.push([r.from, r.to]);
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
    if (i >= 0) p.likes.splice(i, 1); else p.likes.push(me);
    this._save();
    return Promise.resolve(p);
  };
  MockDrive.prototype.toggleReaction = function (me, postId, emoji) {
    var p = null;
    this.state.posts.forEach(function (x) { if (x.id === postId) p = x; });
    if (!p) return Promise.reject(new Error("POST_NOT_FOUND"));
    p.reactions[emoji] = p.reactions[emoji] || [];
    var i = p.reactions[emoji].indexOf(me);
    if (i >= 0) p.reactions[emoji].splice(i, 1); else p.reactions[emoji].push(me);
    if (!p.reactions[emoji].length) delete p.reactions[emoji];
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
    this._save();
    return Promise.resolve(p);
  };

  /* mensajes */
  MockDrive.prototype.getConversations = function (me) {
    var last = {};
    this.state.messages.forEach(function (m) {
      var other = m.from === me ? m.to : (m.to === me ? m.from : null);
      if (!other) return;
      if (!last[other] || last[other].ts < m.ts) last[other] = m;
    });
    var self = this;
    var list = Object.keys(last).map(function (other) {
      return { with: other, member: self._publicMember(self.state.members[other]), last: last[other] };
    }).sort(function (a, b) { return b.last.ts - a.last.ts; });
    return Promise.resolve(list);
  };
  MockDrive.prototype.getMessages = function (me, other) {
    return Promise.resolve(this.state.messages
      .filter(function (m) {
        return (m.from === me && m.to === other) || (m.from === other && m.to === me);
      })
      .sort(function (a, b) { return a.ts - b.ts; }));
  };
  MockDrive.prototype.sendMessage = function (me, to, text) {
    var msg = { id: uid("m"), from: me, to: to, text: text, ts: Date.now() };
    this.state.messages.push(msg);
    this._save();
    return Promise.resolve(msg);
  };

  /* perfil */
  MockDrive.prototype.updateProfile = function (me, data) {
    var m = this.state.members[me];
    if (!m) return Promise.reject(new Error("MEMBER_NOT_FOUND"));
    if (typeof data.name === "string" && data.name.trim()) m.name = data.name.trim();
    if (typeof data.phrase === "string") m.phrase = data.phrase.trim();
    if (data.photo) m.photo = data.photo;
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
  MockDrive.prototype.getStories = function (me) {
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
    return Promise.resolve(Object.keys(byAuthor).map(function (email) {
      var items = byAuthor[email].sort(function (a, b) { return b.ts - a.ts; });
      return { email: email, items: items, latest: items[0].ts };
    }).sort(function (a, b) { return b.latest - a.latest; }));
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
                  emailVis: ["nobody", "friends", "network"] };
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

  /* ====================== GoogleDriveAdapter ==========================
   * Código real contra la Drive API v3 (https://www.googleapis.com/drive/v3).
   * Solo se instancia si config.js trae cliente y carpeta raíz. El token
   * sale de window.__googleTokenProvider (flujo «Entrar con Google» con
   * Google Identity Services, scope https://www.googleapis.com/auth/drive.file
   * + acceso a la carpeta raíz compartida). Sin proveedor de token, todo
   * método rechaza con GOOGLE_AUTH_PENDING: es el estado actual hasta que
   * el administrador complete su paso en Google Cloud. */
  function GoogleDriveAdapter(config) {
    this.clientId = config.GOOGLE_CLIENT_ID;
    this.rootId = config.NETWORK_ROOT_FOLDER_ID;
    this.apiBase = "https://www.googleapis.com/drive/v3";
    this.uploadBase = "https://www.googleapis.com/upload/drive/v3";
  }
  GoogleDriveAdapter.prototype._token = function () {
    if (window.__googleTokenProvider) return window.__googleTokenProvider();
    return Promise.reject(new Error("GOOGLE_AUTH_PENDING"));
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
  /* La sesión real la crea el flujo de Google Identity Services: guarda el
   * correo verificado del usuario; aquí solo se expone el contrato. */
  GoogleDriveAdapter.prototype.getSession = function () {
    var email = null;
    try { email = localStorage.getItem("js_google_email"); } catch (e) {}
    if (!email) return Promise.resolve(null);
    return this.getMember(email);
  };
  GoogleDriveAdapter.prototype.demoIdentities = function () { return Promise.resolve([]); };
  GoogleDriveAdapter.prototype.signInDemo = function () { return Promise.reject(new Error("GOOGLE_AUTH_PENDING")); };
  GoogleDriveAdapter.prototype.signOut = function () {
    try { localStorage.removeItem("js_google_email"); } catch (e) {}
    if (window.__googleTokenProvider) window.__googleTokenProvider(null);
    return Promise.resolve(true);
  };
  GoogleDriveAdapter.prototype.getMember = function (email) {
    var self = this;
    return this._findChild(this.rootId, "directory").then(function (dir) {
      if (!dir) throw new Error("NETWORK_NOT_INITIALIZED");
      return self._findChild(dir.id, "members.json");
    }).then(function (f) { return self._readJson(f.id); }).then(function (members) {
      return members[email] || null;
    });
  };
  /* El resto de métodos sigue el mismo patrón (buscar la carpeta del
   * miembro → leer/escribir sus JSON y fotos) según el modelo documentado
   * en ESPECIFICACION.md §3; quedan como esqueleto tipado hasta conectar
   * la cuenta real, para no fingir un backend que aún no existe. */
  function pending(name) {
    return function () { return Promise.reject(new Error("GOOGLE_ADAPTER_PENDING:" + name)); };
  }
  ["getDirectory", "getFriends", "getProfileFriends", "sendRequest", "getIncomingRequests",
   "respondRequest", "getFeed", "getWall", "getAllPosts", "createPost", "editPost", "deletePost",
   "toggleLike", "toggleReaction", "addComment", "canComment", "getConversations", "getMessages",
   "sendMessage", "updateProfile", "updatePrivacy", "getAlbums", "createAlbum",
   "addPhotoToAlbum", "setAlbumCover", "setAlbumPrivacy", "setPhotoPrivacy",
   "getStories", "addStory", "registerMember",
   "adminGetMembers", "adminExpel"].forEach(function (name) {
    GoogleDriveAdapter.prototype[name] = pending(name);
  });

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
