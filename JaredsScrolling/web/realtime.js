/* Jared's Scrolling — capa de TIEMPO REAL (v0.5).
 *
 * El problema que cura: hasta la v0.4 TODO pasaba por el portero
 * (Apps Script), que serializa con LockService y lee/escribe archivos
 * de Drive en cada acción: al enviar o recibir mensajes y avisos la
 * app se trababa, y al liberarse la cola salía todo de golpe.
 *
 * Desde la v0.5, los datos «vivos» (mensajes, avisos internos,
 * presencia y documentos del feed) viven en Firebase Firestore con
 * listeners en tiempo real: llegan al instante con la app abierta y
 * la interfaz nunca espera a un envío para pintarse (la bandeja de
 * salida vive en drive.js). Drive y el portero se quedan con lo que
 * es suyo: registro de miembros (members.json manda), originales de
 * fotos, acciones de admin y correo externo (MailApp).
 *
 * Autenticación: Firebase Auth con la credencial de Google (idToken)
 * que el inicio de sesión nativo ya obtiene, para que las reglas de
 * Firestore (firestore.rules, en el proyecto) puedan exigir identidad
 * por correo: solo miembros registrados, mensajes solo entre
 * participantes de la conversación — ni el admin lee chats ajenos.
 *
 * Configuración: se resuelve en tiempo de ejecución desde
 * docs/firebase.json en GitHub Pages (mismo patrón que
 * gatekeeper.json: caché de 6 h, el vacío NO se cachea, respaldo en
 * config.js). Así el proyecto Firebase se activa SIN nueva versión.
 * Sin config resuelta, connect() devuelve null y la app degrada al
 * comportamiento de la v0.4 por el portero.
 *
 * Transporte: interfaz propia (ver «contrato de transporte» abajo).
 * En producción se carga el SDK compat de Firebase desde gstatic;
 * en la suite de pruebas se inyecta un doble local
 * (window.__JSRealtimeMakeTransport) que implementa el mismo
 * contrato y las mismas reglas sobre localStorage.
 *
 * Contrato de transporte (ambas implementaciones):
 *   connect({email, idToken}) -> Promise<transport>
 *   close()
 *   convId(a, b)                       id estable de la conversación
 *   onMessages(convId, cb) -> unsub    cb(msgs ordenados por ts)
 *   sendMessage(convId, msg) -> Promise  (msg trae participants[])
 *   markSeen(convId, email) -> Promise
 *   importMessages(convId, docs) -> Promise<{imported, foreign, denied}>
 *     (v0.9.2: importación única del historial legado; solo escribe
 *     los docs con from == mi correo — la regla de creación lo exige)
 *   onConversations(email, cb) -> unsub  cb([{with,last,unread}])
 *   onNotifications(email, cb) -> unsub  cb({items, unread})
 *   addNotification(email, item) -> Promise
 *   markNotificationsRead(email) -> Promise
 *   onPosts(spec, cb) -> unsub   spec {authors:[..]}|{author}|{all:1}
 *   putPost(doc) -> Promise
 *   mutatePost(id, fn) -> Promise<doc>   fn(doc, myEmail) -> doc|null
 *   --- v0.9.4 build 18 ---
 *   addPostComment(postId, comment) -> Promise   comentario como
 *     documento de la subcolección posts/{id}/comments (confirmar
 *     un comentario ya NO reescribe el documento del post)
 *   onPostComments(postId, cb) -> unsub   cb([comentarios por ts])
 *   setPresence(email, ts) / deletePresence(email) -> Promise
 *   onPresence(cb) -> unsub            cb({email: ts})
 *   putMember(doc) / deleteMemberDeep(email) -> Promise
 *   --- v0.7 ---
 *   onMembers(cb) -> unsub             cb([docs de miembros]) (directorio)
 *   onRequests(email, cb) -> unsub     cb([solicitudes mías, de o para mí])
 *   createRequest(doc) -> Promise      doc {id, from, to, parties, status, ts}
 *   updateRequest(id, patch) -> Promise  (responder: solo el destinatario)
 *   updateMyMember(patch) -> Promise   set merge sobre mi propio documento
 *   --- v0.6 ---
 *   putStory(doc) -> Promise           historia (miniatura; el original, en Drive)
 *   onStories(authors, cb) -> unsub    cb([docs de historias vivas])
 *   --- v0.9.4 build 15 ---
 *   setStoryCloseAuthors(list)         autores que me tienen en su
 *     lista de mejores amigos (para la subconsulta 'close')
 *   updateMessage(convId, msgId, patch) -> Promise  (solo reactions)
 *   createCall(doc) -> Promise         señalización de llamada (colección calls)
 *   updateCallState(id, patch) -> Promise
 *   onCall(id, cb) -> unsub            cb(doc|null); DENIEGA a no participantes
 *   onCalls(email, cb) -> unsub        cb([docs donde participo])
 *   deleteOwnAccount(email) -> Promise borrado propio en Firestore (nº 44)
 */
(function () {
  "use strict";

  var LS_CFG = "js_firebase_config";
  var SDK_VER = "10.12.2";
  var SDK_BASE = "https://www.gstatic.com/firebasejs/" + SDK_VER + "/";

  /* ---------------- resolución de la configuración ----------------
   * (1) la fijada en config.js (FIREBASE_CONFIG, hoy null);
   * (2) la cacheada de una resolución remota anterior (TTL 6 h, solo
   * valores no vacíos); (3) el JSON público de FIREBASE_CONFIG_URL.
   * El vacío NO se cachea: en cuanto el JSON exista, la siguiente
   * apertura activa el tiempo real sin reinstalar. */
  function resolveConfig() {
    var bundled = (window.JS_CONFIG && window.JS_CONFIG.FIREBASE_CONFIG) || null;
    if (bundled && bundled.apiKey) return Promise.resolve(bundled);
    try {
      var c = JSON.parse(localStorage.getItem(LS_CFG) || "null");
      if (c && c.config && c.config.apiKey && (Date.now() - c.ts) < 6 * 3600e3) {
        return Promise.resolve(c.config);
      }
    } catch (e) {}
    var url = (window.JS_CONFIG && window.JS_CONFIG.FIREBASE_CONFIG_URL) || "";
    if (!url) return Promise.resolve(null);
    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 6000) : null;
    return fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (timer) clearTimeout(timer);
        var cfg = (j && j.firebaseConfig && j.firebaseConfig.apiKey) ? j.firebaseConfig : null;
        if (cfg) {
          try { localStorage.setItem(LS_CFG, JSON.stringify({ config: cfg, ts: Date.now() })); } catch (e) {}
        }
        return cfg;
      })
      .catch(function () { if (timer) clearTimeout(timer); return null; });
  }

  /* ---------------- carga del SDK de Firebase ---------------- */
  var sdkPromise = null;
  function loadSdk() {
    if (window.firebase && window.firebase.firestore) return Promise.resolve(window.firebase);
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (resolve, reject) {
      var files = ["firebase-app-compat.js", "firebase-auth-compat.js", "firebase-firestore-compat.js"];
      var chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () {
          return new Promise(function (res, rej) {
            var s = document.createElement("script");
            s.src = SDK_BASE + f;
            s.onload = res;
            s.onerror = function () { rej(new Error("FIREBASE_SDK_LOAD_FAILED")); };
            document.head.appendChild(s);
          });
        });
      });
      chain.then(function () {
        if (window.firebase && window.firebase.firestore) resolve(window.firebase);
        else reject(new Error("FIREBASE_SDK_MISSING"));
      }, reject);
    });
    sdkPromise.catch(function () { sdkPromise = null; });
    return sdkPromise;
  }

  function convId(a, b) {
    return [String(a || "").toLowerCase(), String(b || "").toLowerCase()].sort().join("__");
  }

  /* ================= transporte Firestore (producción) ================= */
  function FirestoreTransport(fb, cfg) {
    this.kind = "firestore";
    this.email = null;
    this._unsubs = [];
    if (!fb.apps || !fb.apps.length) fb.initializeApp(cfg);
    this.db = fb.firestore();
    /* v0.9.4 b17 (espec de rendimiento, idea aprobada 2 —
     * PERSISTENCIA LOCAL de Firestore): lo que los listeners ya
     * vieron queda en disco (IndexedDB); la reapertura pinta al
     * instante y los envíos se encolan sin conexión. Se pide ANTES
     * de conectar/escuchar (requisito del SDK). Si el WebView no
     * admite IndexedDB o ya hay otra pestaña dueña, el SDK sigue
     * en memoria como hasta ahora — nunca bloquea la entrada. */
    try {
      var pers = this.db.enablePersistence({ synchronizeTabs: false });
      if (pers && pers.catch) pers.catch(function () {});
    } catch (e) {}
    this.auth = fb.auth();
    this.fb = fb;
  }
  FirestoreTransport.prototype.connect = function (identity) {
    var self = this;
    this.email = String(identity.email || "").toLowerCase();
    if (!identity.idToken) return Promise.reject(new Error("FIREBASE_NO_IDTOKEN"));
    var cred = this.fb.auth.GoogleAuthProvider.credential(identity.idToken);
    return this.auth.signInWithCredential(cred).then(function () { return self; });
  };
  FirestoreTransport.prototype.close = function () {
    this._unsubs.forEach(function (u) { try { u(); } catch (e) {} });
    this._unsubs = [];
    try { this.auth.signOut(); } catch (e) {}
  };
  FirestoreTransport.prototype._track = function (unsub) { this._unsubs.push(unsub); return unsub; };
  FirestoreTransport.prototype._convRef = function (id) {
    return this.db.collection("conversations").doc(id);
  };
  FirestoreTransport.prototype.onMessages = function (id, cb) {
    var self = this;
    var parts = id.split("__");
    if (parts.indexOf(this.email) < 0) throw new Error("PERMISSION_DENIED");
    /* v0.9.1 — LA TRAMPA QUE MATÓ LOS MENSAJES EN PRODUCCIÓN: la
     * regla de lectura de messages exige myEmail() ∈
     * resource.data.participants POR DOCUMENTO, y en Firestore las
     * reglas NO son filtros: una consulta list sin el where que la
     * regla puede probar se deniega ENTERA (permission-denied), el
     * error caía en el callback vacío de onSnapshot y la suscripción
     * moría en silencio → la caché de mensajes quedaba [] para
     * siempre y los mensajes «desaparecían» al enviar. La consulta
     * lleva ahora el where de participants (los documentos YA traen
     * participants[]: la regla de creación lo exige) y SIN orderBy:
     * basta el índice automático de un campo, sin índice compuesto;
     * el orden por ts se hace aquí, en el callback. */
    var un = this._convRef(id).collection("messages")
      .where("participants", "array-contains", this.email)
      .onSnapshot(function (snap) {
        var out = [];
        snap.forEach(function (d) { out.push(d.data()); });
        out.sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
        cb(out);
      }, function () {});
    return this._track(un);
  };
  FirestoreTransport.prototype.sendMessage = function (id, msg) {
    var self = this;
    var convRef = this._convRef(id);
    var msgRef = convRef.collection("messages").doc(msg.id);
    return this.db.runTransaction(function (tx) {
      return tx.get(convRef).then(function (snap) {
        var unread = (snap.exists && snap.data().unread) || {};
        unread[msg.to] = (unread[msg.to] || 0) + 1;
        tx.set(msgRef, msg);
        tx.set(convRef, {
          participants: msg.participants, lastText: msg.text || "",
          lastPhoto: !!msg.photo, lastAudio: !!msg.audio,
          lastCall: msg.call || null,
          lastTs: msg.ts, lastFrom: msg.from, unread: unread
        }, { merge: true });
      });
    }).then(function () { return msg; });
  };
  FirestoreTransport.prototype.markSeen = function (id, email) {
    var self = this;
    var convRef = this._convRef(id);
    /* v0.9.2 — patrón de la v0.9.1 (arreglo 2 de onMessages): la
     * consulta vieja (to == yo && seen == false, SIN el where de
     * participants) no dejaba a las reglas probar que soy
     * participante y Firestore la denegaba ENTERA en silencio: el
     * «visto» nunca se marcaba en producción. Ahora la consulta
     * lleva el where que la regla puede probar y el filtro fino
     * (to == yo && seen == false) se hace en el callback, sin
     * índices compuestos. */
    return convRef.collection("messages")
      .where("participants", "array-contains", email).get()
      .then(function (snap) {
        var batch = self.db.batch();
        snap.forEach(function (d) {
          var v = d.data();
          if (v.to === email && v.seen === false) batch.update(d.ref, { seen: true });
        });
        var unread = {};
        unread[email] = 0;
        batch.set(convRef, { unread: unread }, { merge: true });
        return batch.commit();
      });
  };
  /* v0.9.2 — importación ÚNICA del historial legado del portero a
   * la subcolección de Firestore. La regla de creación de messages
   * exige from == mi correo, así que este teléfono solo puede
   * crear SUS mensajes; los del otro los importa el teléfono del
   * otro cuando abra la v0.9.2 (drive.js guarda además una copia
   * local de esos para seguir pintándolos). Cada doc se escribe
   * con su id y su ts originales y NUNCA pisa uno existente (un
   * seen vivo manda sobre la copia legada). Al final fusiona el
   * last* del documento de conversación desde el mensaje más
   * nuevo del lote (mío o ajeno) solo si supera el lastTs vivo.
   * Los rechazos por doc se COSECHAN en denied[] en vez de
   * tumbar la importación: son permanentes (reglas), no reintentar
   * en bucle — drive.js marca la conversación como importada con
   * el informe resultante. */
  FirestoreTransport.prototype.importMessages = function (id, docs) {
    var self = this;
    var convRef = this._convRef(id);
    var mine = [], foreign = 0, newest = null;
    (docs || []).forEach(function (d) {
      if (!d || !d.id) return;
      if (!newest || (d.ts || 0) > (newest.ts || 0)) newest = d;
      if (d.from === self.email) mine.push(d); else foreign++;
    });
    var imported = 0, denied = [];
    var chain = Promise.resolve();
    mine.forEach(function (d) {
      chain = chain.then(function () {
        var ref = convRef.collection("messages").doc(d.id);
        return ref.get().then(function (snap) {
          if (snap.exists) return null;
          return ref.set(d).then(function () { imported++; });
        }).catch(function (err) {
          denied.push({ id: d.id, code: String((err && (err.code || err.message)) || "DENIED") });
        });
      });
    });
    return chain.then(function () {
      if (!newest) return { imported: imported, foreign: foreign, denied: denied };
      return convRef.get().then(function (snap) {
        var cur = snap.exists ? (snap.data().lastTs || 0) : 0;
        if ((newest.ts || 0) <= cur) return null;
        var parts = [newest.from, newest.to];
        return convRef.set({
          participants: parts,
          lastText: newest.text || "",
          lastPhoto: newest.photo ? "1" : null,
          lastAudio: newest.audio ? "1" : null,
          lastCall: newest.call || null,
          lastTs: newest.ts || 0, lastFrom: newest.from
        }, { merge: true });
      }).then(function () {
        return { imported: imported, foreign: foreign, denied: denied };
      });
    });
  };
  FirestoreTransport.prototype.onConversations = function (email, cb) {
    var self = this;
    if (email !== this.email) throw new Error("PERMISSION_DENIED");
    var un = this.db.collection("conversations")
      .where("participants", "array-contains", email)
      .onSnapshot(function (snap) {
        var out = [];
        snap.forEach(function (d) {
          var v = d.data();
          var other = (v.participants || []).filter(function (e) { return e !== email; })[0];
          if (!other) return;
          out.push({ "with": other,
                     last: { from: v.lastFrom, to: other === v.lastFrom ? email : other,
                             text: v.lastText || "", photo: v.lastPhoto ? "1" : null,
                             audio: v.lastAudio ? "1" : null, call: v.lastCall || null, ts: v.lastTs || 0 },
                     unread: (v.unread && v.unread[email]) || 0 });
        });
        out.sort(function (a, b) { return b.last.ts - a.last.ts; });
        cb(out);
      }, function () {});
    return this._track(un);
  };
  /* v0.9.4 build 19 (A8) — los avisos NUEVOS viven como
   * documentos sueltos de notifications/{email}/items/{id}: un
   * aviso ya no exige reescribir el buzón entero de otro (y la
   * regla nueva, en el repo, ya no lo permite: pendiente de
   * publicar). El buzón-documento sigue existiendo para los
   * avisos viejos y como RESPALDO: si la escritura en la
   * subcolección se deniega (reglas aún sin publicar), se cae a
   * la transacción de siempre. La lectura fusiona ambas fuentes
   * sin duplicar (por id); los builds ≤18 solo leen el
   * documento — ver la nota de compatibilidad en firestore.rules. */
  FirestoreTransport.prototype.onNotifications = function (email, cb) {
    if (email !== this.email) throw new Error("PERMISSION_DENIED");
    var state = { doc: { items: [], unread: 0 }, subs: [] };
    var deliver = function () {
      var byId = {};
      (state.doc.items || []).forEach(function (n) { byId[n.id] = n; });
      state.subs.forEach(function (n) { byId[n.id] = n; });
      var items = Object.keys(byId).map(function (k) { return byId[k]; });
      cb({ items: items,
           unread: items.filter(function (n) { return !n.read; }).length });
    };
    var un1 = this.db.collection("notifications").doc(email)
      .onSnapshot(function (snap) {
        var v = snap.exists ? snap.data() : { items: [], unread: 0 };
        state.doc = { items: v.items || [], unread: v.unread || 0 };
        deliver();
      }, function () {});
    var un2 = this.db.collection("notifications").doc(email).collection("items")
      .onSnapshot(function (snap) {
        var out = [];
        snap.forEach(function (d) { out.push(d.data()); });
        state.subs = out;
        deliver();
      }, function () {});
    var self = this;
    var un = function () { un1(); un2(); };
    self._track(un1); self._track(un2);
    return un;
  };
  FirestoreTransport.prototype.addNotification = function (email, item) {
    var self = this;
    var ref = this.db.collection("notifications").doc(email)
      .collection("items").doc(item.id);
    return ref.set(item).catch(function (err) {
      var denied = /permission|denied/i.test(String((err && (err.code || err.message)) || err));
      if (!denied) throw err;
      /* Respaldo (reglas de la subcolección sin publicar): la
       * transacción sobre el buzón-documento de siempre. */
      var docRef = self.db.collection("notifications").doc(email);
      return self.db.runTransaction(function (tx) {
        return tx.get(docRef).then(function (snap) {
          var v = snap.exists ? snap.data() : { items: [], unread: 0 };
          var items = (v.items || []).concat([item]);
          if (items.length > 100) items = items.slice(items.length - 100);
          tx.set(docRef, { items: items, unread: (v.unread || 0) + 1 });
        });
      });
    });
  };
  FirestoreTransport.prototype.markNotificationsRead = function (email) {
    if (email !== this.email) return Promise.reject(new Error("PERMISSION_DENIED"));
    var self = this;
    var ref = this.db.collection("notifications").doc(email);
    var docJob = this.db.runTransaction(function (tx) {
      return tx.get(ref).then(function (snap) {
        if (!snap.exists) return;
        var items = (snap.data().items || []).map(function (n) {
          var c = {}; Object.keys(n).forEach(function (k) { c[k] = n[k]; }); c.read = true; return c;
        });
        tx.set(ref, { items: items, unread: 0 });
      });
    });
    /* Build 19: los avisos de la subcolección se marcan en su
     * propio documento (solo el campo read, como manda la regla
     * escrita); un fallo aquí no tumba el marcado del buzón. */
    var subsJob = this.db.collection("notifications").doc(email).collection("items")
      .get().then(function (snap) {
        var jobs = [];
        snap.forEach(function (d) {
          if (d.data() && !d.data().read) jobs.push(d.ref.update({ read: true }));
        });
        return Promise.all(jobs);
      }).catch(function () {});
    return Promise.all([docJob, subsJob]).then(function () { return true; });
  };
  FirestoreTransport.prototype.onPosts = function (spec, cb) {
    var q = this.db.collection("posts");
    /* v0.9.1 — la variante {all} (panel del admin) era otra consulta
     * SIN where contra una regla que depende de resource.data
     * (deleted == false y canSeePost): lleva el where de deleted,
     * que es la parte de la regla que un where puede probar (para el
     * admin, canSeePost se cumple por isAdmin()). Las variantes
     * author/authors ya llevaban su where; su resto de regla pasa
     * por areFriends() con get(), fuera de este patrón mínimo. */
    if (spec.all) { q = q.where("deleted", "==", false); }
    else if (spec.author) q = q.where("author", "==", spec.author);
    else if (spec.authors && spec.authors.length) q = q.where("author", "in", spec.authors.slice(0, 30));
    else { cb([]); return function () {}; }
    var un = q.onSnapshot(function (snap) {
      var out = [];
      snap.forEach(function (d) { out.push(d.data()); });
      cb(out);
    }, function () {});
    return this._track(un);
  };
  FirestoreTransport.prototype.putPost = function (doc) {
    return this.db.collection("posts").doc(doc.id).set(doc).then(function () { return doc; });
  };
  FirestoreTransport.prototype.mutatePost = function (id, fn) {
    var ref = this.db.collection("posts").doc(id);
    var email = this.email;
    return this.db.runTransaction(function (tx) {
      return tx.get(ref).then(function (snap) {
        if (!snap.exists) throw new Error("POST_NOT_FOUND");
        var next = fn(snap.data(), email);
        if (!next) throw new Error("MUTATION_ABORTED");
        tx.set(ref, next);
        return next;
      });
    });
  };
  /* ================= v0.9.4 build 18: comentarios FUERA del post ===
   * Los comentarios nuevos viven como documentos de la subcolección
   * posts/{id}/comments: confirmar uno ya no lee ni reescribe el
   * documento entero del post (que crecía con cada comentario y
   * lleva las miniaturas). Los comentarios antiguos siguen dentro
   * del array `comments` del post y el adaptador fusiona ambas
   * fuentes al pintar — ninguno se pierde. Sin orderBy (el orden
   * por ts se hace aquí, sin índices compuestos; misma lección de
   * la v0.9.1). La regla de la subcolección vive en firestore.rules
   * (pendiente de publicar: mientras tanto el adaptador cae al
   * array de siempre si la escritura se deniega). */
  FirestoreTransport.prototype.addPostComment = function (postId, comment) {
    if (!comment || comment.author !== this.email) {
      return Promise.reject(new Error("PERMISSION_DENIED"));
    }
    return this.db.collection("posts").doc(postId).collection("comments")
      .doc(comment.id).set(comment).then(function () { return comment; });
  };
  FirestoreTransport.prototype.onPostComments = function (postId, cb) {
    var un = this.db.collection("posts").doc(postId).collection("comments")
      .onSnapshot(function (snap) {
        var out = [];
        snap.forEach(function (d) { out.push(d.data()); });
        out.sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
        cb(out);
      }, function () {});
    return this._track(un);
  };
  /* ================= v0.8: REELS y ÁLBUMES =================
   * Reels: colección `reels`, PÚBLICA para todos los miembros de la
   * plataforma (excepción expresa del dueño al modelo por amistad):
   * el listener trae la colección entera (red pequeña, tope 100).
   * El video vive en el Drive del autor; el documento lleva solo
   * metadatos + la referencia al archivo (fileId/owner) + portada
   * en miniatura. Interacciones (likes/reactions/comments) con la
   * misma forma y transacción que los posts.
   * Álbumes: colección `albums` por dueño; los originales viven en
   * el Drive del dueño y el documento lleva miniaturas + fileIds. */
  FirestoreTransport.prototype.onReels = function (cb) {
    /* v0.9.1 — misma trampa que onMessages: la regla de lectura de
     * reels exige resource.data.deleted == false y la consulta no
     * llevaba NINGÚN where → denegada entera en producción. Lleva el
     * where de deleted y el orden por ts (desc) se hace en el
     * callback, sin orderBy (sin índice compuesto). */
    var un = this.db.collection("reels").where("deleted", "==", false).limit(100)
      .onSnapshot(function (snap) {
        var out = [];
        snap.forEach(function (d) { out.push(d.data()); });
        out.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
        cb(out);
      }, function () {});
    return this._track(un);
  };
  FirestoreTransport.prototype.putReel = function (doc) {
    return this.db.collection("reels").doc(doc.id).set(doc).then(function () { return doc; });
  };
  FirestoreTransport.prototype.mutateReel = function (id, fn) {
    var ref = this.db.collection("reels").doc(id);
    var email = this.email;
    return this.db.runTransaction(function (tx) {
      return tx.get(ref).then(function (snap) {
        if (!snap.exists) throw new Error("REEL_NOT_FOUND");
        var next = fn(snap.data(), email);
        if (!next) throw new Error("MUTATION_ABORTED");
        tx.set(ref, next);
        return next;
      });
    });
  };
  /* ================= v0.9.4 build 19: comentarios de reel FUERA
   * del documento (A5) — la subcolección reels/{id}/comments,
   * gemela de la de posts del build 18: confirmar un comentario
   * ya no lee ni reescribe el documento entero del reel. Los
   * antiguos quedan en el array `comments` del reel y el
   * adaptador fusiona ambas fuentes. La regla vive en
   * firestore.rules (PENDIENTE DE PUBLICAR: mientras tanto el
   * adaptador cae al array de siempre si la escritura se
   * deniega, igual que en posts). */
  FirestoreTransport.prototype.addReelComment = function (reelId, comment) {
    if (!comment || comment.author !== this.email) {
      return Promise.reject(new Error("PERMISSION_DENIED"));
    }
    return this.db.collection("reels").doc(reelId).collection("comments")
      .doc(comment.id).set(comment).then(function () { return comment; });
  };
  FirestoreTransport.prototype.onReelComments = function (reelId, cb) {
    var un = this.db.collection("reels").doc(reelId).collection("comments")
      .onSnapshot(function (snap) {
        var out = [];
        snap.forEach(function (d) { out.push(d.data()); });
        out.sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
        cb(out);
      }, function () {});
    return this._track(un);
  };
  /* v0.9.4 build 19 (A15): un post suelto por id — para resolver
   * Guardados cuyo autor ya no está en las piscinas cargadas. */
  FirestoreTransport.prototype.getPost = function (id) {
    return this.db.collection("posts").doc(id).get().then(function (snap) {
      return snap.exists ? snap.data() : null;
    });
  };
  FirestoreTransport.prototype.onAlbums = function (owner, cb) {
    var un = this.db.collection("albums").where("owner", "==", owner)
      .onSnapshot(function (snap) {
        var out = [];
        snap.forEach(function (d) { out.push(d.data()); });
        cb(out);
      }, function () {});
    return this._track(un);
  };
  FirestoreTransport.prototype.putAlbum = function (doc) {
    if (doc.owner !== this.email) return Promise.reject(new Error("PERMISSION_DENIED"));
    return this.db.collection("albums").doc(doc.id).set(doc).then(function () { return doc; });
  };
  /* v0.9.4 b17: borrado de documentos para la moderación del admin
   * (las reglas lo permiten: albums delete isAdmin o dueño;
   * stories delete isAdmin o autor). */
  FirestoreTransport.prototype.deleteAlbumDoc = function (id) {
    return this.db.collection("albums").doc(id).delete();
  };
  FirestoreTransport.prototype.deleteStory = function (id) {
    return this.db.collection("stories").doc(id).delete();
  };
  FirestoreTransport.prototype.mutateAlbum = function (id, fn) {
    var ref = this.db.collection("albums").doc(id);
    var email = this.email;
    return this.db.runTransaction(function (tx) {
      return tx.get(ref).then(function (snap) {
        if (!snap.exists) throw new Error("ALBUM_NOT_FOUND");
        var next = fn(snap.data(), email);
        if (!next) throw new Error("MUTATION_ABORTED");
        tx.set(ref, next);
        return next;
      });
    });
  };
  FirestoreTransport.prototype.setPresence = function (email, ts) {
    if (email !== this.email) return Promise.reject(new Error("PERMISSION_DENIED"));
    return this.db.collection("presence").doc(email).set({ ts: ts });
  };
  FirestoreTransport.prototype.deletePresence = function (email) {
    if (email !== this.email) return Promise.reject(new Error("PERMISSION_DENIED"));
    return this.db.collection("presence").doc(email).delete();
  };
  FirestoreTransport.prototype.onPresence = function (cb) {
    var un = this.db.collection("presence").onSnapshot(function (snap) {
      var map = {};
      snap.forEach(function (d) { map[d.id] = (d.data() || {}).ts || 0; });
      cb(map);
    }, function () {});
    return this._track(un);
  };
  /* Arreglo build 16 (P1): el documento PÚBLICO jamás lleva los
   * campos privados — viven en memberPrivate/{email}, legible
   * solo por su dueño. La poda aquí es defensa en profundidad: ni
   * un espejo futuro mal construido puede volver a exponerlos. */
  var MEMBER_PRIVATE_KEYS = ["birthdate", "blocked", "pollVotes", "savedPosts",
                             "chatLists", "closeFriends", "notifPrefs", "chatPrefs"];
  FirestoreTransport.prototype.putMember = function (doc) {
    if (doc.email !== this.email) return Promise.reject(new Error("PERMISSION_DENIED"));
    var clean = {};
    Object.keys(doc || {}).forEach(function (k) {
      if (MEMBER_PRIVATE_KEYS.indexOf(k) < 0) clean[k] = doc[k];
    });
    return this.db.collection("members").doc(doc.email).set(clean);
  };
  /* ================= v0.7: directorio, amigos y solicitudes =================
   * El directorio entero vive en la colección members (las reglas ya
   * dejan leerla a cualquier miembro); las solicitudes viven en su
   * propia colección con from/to/parties: solo las ven los dos
   * implicados y solo el destinatario puede responder (las reglas lo
   * exigen; aquí se refleja la misma disciplina). Las amistades se
   * guardan en el campo friends de MI documento: al aceptar una
   * solicitud actualizo el mío, y el otro lado actualiza el suyo
   * cuando su listener ve la solicitud aceptada (reconciliación). */
  FirestoreTransport.prototype.onMembers = function (cb) {
    var un = this.db.collection("members")
      .onSnapshot(function (snap) {
        var out = [];
        snap.forEach(function (d) { out.push(d.data()); });
        cb(out);
      }, function () {});
    return this._track(un);
  };
  FirestoreTransport.prototype.onRequests = function (email, cb) {
    if (email !== this.email) throw new Error("PERMISSION_DENIED");
    var un = this.db.collection("requests")
      .where("parties", "array-contains", email)
      .onSnapshot(function (snap) {
        var out = [];
        snap.forEach(function (d) { out.push(d.data()); });
        out.sort(function (a, b) { return b.ts - a.ts; });
        cb(out);
      }, function () {});
    return this._track(un);
  };
  FirestoreTransport.prototype.createRequest = function (doc) {
    if (doc.from !== this.email) return Promise.reject(new Error("PERMISSION_DENIED"));
    return this.db.collection("requests").doc(doc.id).set(doc).then(function () { return doc; });
  };
  FirestoreTransport.prototype.updateRequest = function (id, patch) {
    return this.db.collection("requests").doc(id).update(patch).then(function () { return true; });
  };
  FirestoreTransport.prototype.updateMyMember = function (patch) {
    return this.db.collection("members").doc(this.email).set(patch, { merge: true })
      .then(function () { return true; });
  };
  /* ================= arreglo build 16: documento PRIVADO =================
   * memberPrivate/{mi correo}: mis datos que ningún otro miembro
   * puede leer (las reglas lo limitan al dueño): fecha de
   * nacimiento completa, bloqueados, votos, guardados, listas de
   * chat, mejores amigos y preferencias. El documento público
   * members/{email} ya NO los lleva (P1 de la auditoría).
   * putMyPrivate fusiona (merge): un campo desconocido en el
   * momento de escribir jamás borra otro ya guardado — la misma
   * clase de guarda que protege «friends» en el espejo. */
  FirestoreTransport.prototype.onMyPrivate = function (cb) {
    var un = this.db.collection("memberPrivate").doc(this.email)
      .onSnapshot(function (snap) { cb(snap.exists ? snap.data() : null); }, function () {});
    return this._track(un);
  };
  FirestoreTransport.prototype.putMyPrivate = function (patch) {
    return this.db.collection("memberPrivate").doc(this.email).set(patch, { merge: true })
      .then(function () { return true; });
  };
  FirestoreTransport.prototype.deleteMemberDeep = function (email) {
    var self = this;
    if (this.email !== (window.JS_CONFIG && window.JS_CONFIG.ADMIN_EMAIL)) {
      return Promise.reject(new Error("NOT_ADMIN"));
    }
    var batch = this.db.batch();
    batch.delete(this.db.collection("members").doc(email));
    batch.delete(this.db.collection("memberPrivate").doc(email));
    batch.delete(this.db.collection("presence").doc(email));
    batch.delete(this.db.collection("notifications").doc(email));
    return this.db.collection("posts").where("author", "==", email).get().then(function (snap) {
      snap.forEach(function (d) { batch.delete(d.ref); });
      return batch.commit();
    });
  };
  /* ================= v0.6: historias y llamadas =================
   * Historias: el documento lleva la MINIATURA (el original queda en
   * Drive vía portero, como los posts); la caducidad de 24 h se
   * aplica al leer, igual que en el portero. Llamadas: señalización
   * pura (el medio va por LiveKit); las reglas de firestore.rules
   * exigen amistad y participación — ni el admin entra en llamadas
   * ajenas. */
  FirestoreTransport.prototype.putStory = function (doc) {
    return this.db.collection("stories").doc(doc.id).set(doc).then(function () { return doc; });
  };
  /* v0.9.4 (build 15): compatibilidad — el adaptador ya no
   * necesita declarar autores 'close' (build 16: la lista de
   * mejores amigos es PRIVADA y vive en memberPrivate del autor;
   * el cliente no puede saber quién me tiene en la suya). Se
   * mantiene como no-op por si un doble antiguo lo invoca. */
  FirestoreTransport.prototype.setStoryCloseAuthors = function (list) {
    this._storyCloseAuthors = (list || []).slice();
  };
  /* Historias por subconsultas fusionadas en el cliente.
   * ¿Por qué no una sola por autor, como antes? Porque la regla
   * deniega una historia 'close' a quien no esté en la lista del
   * autor, y en Firestore las reglas NO son filtros (la lección
   * de la v0.9.1): una consulta que pudiera devolver UN documento
   * denegado se deniega ENTERA y el listener muere en silencio.
   * Cada subconsulta pide solo documentos que la regla puede
   * probar como legibles para mí:
   *   1. mis historias (author == yo, cualquier audiencia);
   *   2. historias de amigos con audience == 'friends';
   *   3. build 16: UNA subconsulta 'close' POR AMIGO
   *      (author == ese amigo && audience == 'close'): si estoy
   *      en su lista privada, la regla deja pasar TODOS sus
   *      documentos 'close' y la subconsulta vive; si no estoy,
   *      Firestore la deniega y su error se traga en silencio
   *      (bucket vacío). Así la lista de mejores amigos puede ser
   *      privada sin romper la suscripción.
   * Las historias anteriores al build 15 no llevan audience: las
   * de mis amigos no casan con la subconsulta 2 y dejan de
   * servirse por esta vía hasta que caducan (24 h máximo; las
   * mías sí entran por la 1). Declarado en el informe. */
  FirestoreTransport.prototype.onStories = function (authors, cb) {
    if (!authors || !authors.length) { cb([]); return function () {}; }
    var self = this;
    var buckets = { mine: [], friends: [] };
    var closeBuckets = {};
    var unsubs = [];
    function emit() {
      var cutoff = Date.now() - 24 * 3600e3;
      var byId = {};
      ["mine", "friends"].forEach(function (k) {
        buckets[k].forEach(function (v) { if (v && v.ts > cutoff) byId[v.id] = v; });
      });
      Object.keys(closeBuckets).forEach(function (a) {
        closeBuckets[a].forEach(function (v) { if (v && v.ts > cutoff) byId[v.id] = v; });
      });
      var out = Object.keys(byId).map(function (id) { return byId[id]; });
      out.sort(function (a, b) { return b.ts - a.ts; });
      cb(out);
    }
    function sub(query, set) {
      var un = query.onSnapshot(function (snap) {
        var arr = [];
        snap.forEach(function (d) { arr.push(d.data()); });
        set(arr);
        emit();
      }, function () {});
      unsubs.push(un);
      return un;
    }
    sub(this.db.collection("stories").where("author", "==", this.email),
        function (arr) { buckets.mine = arr; });
    var friends = authors.filter(function (a) { return a !== self.email; });
    if (friends.length) {
      sub(this.db.collection("stories")
        .where("author", "in", friends.slice(0, 30))
        .where("audience", "==", "friends"),
        function (arr) { buckets.friends = arr; });
      friends.slice(0, 30).forEach(function (a) {
        closeBuckets[a] = [];
        sub(self.db.collection("stories")
          .where("author", "==", a)
          .where("audience", "==", "close"),
          function (arr) { closeBuckets[a] = arr; });
      });
    }
    var combined = function () { unsubs.forEach(function (u) { try { u(); } catch (e) {} }); };
    return this._track(combined);
  };
  /* v0.9.4 (build 15): escritura acotada de UN mensaje (hoy: solo
   * el campo reactions, que es lo que la regla nueva admite a un
   * participante; el «seen» sigue yendo por markSeen). */
  FirestoreTransport.prototype.updateMessage = function (convId, msgId, patch) {
    return this._convRef(convId).collection("messages").doc(msgId).update(patch)
      .then(function () { return true; });
  };
  FirestoreTransport.prototype.createCall = function (doc) {
    return this.db.collection("calls").doc(doc.id).set(doc).then(function () { return doc; });
  };
  FirestoreTransport.prototype.updateCallState = function (id, patch) {
    return this.db.collection("calls").doc(id).update(patch).then(function () { return true; });
  };
  FirestoreTransport.prototype.onCall = function (id, cb) {
    var self = this;
    var ref = this.db.collection("calls").doc(id);
    return ref.get().then(function (snap) {
      if (!snap.exists) throw new Error("CALL_NOT_FOUND");
      var v = snap.data();
      if ((v.participants || []).indexOf(self.email) < 0) throw new Error("PERMISSION_DENIED");
      var un = ref.onSnapshot(function (s2) {
        cb(s2.exists ? s2.data() : null);
      }, function () {});
      return self._track(un);
    });
  };
  FirestoreTransport.prototype.onCalls = function (email, cb) {
    if (email !== this.email) throw new Error("PERMISSION_DENIED");
    var un = this.db.collection("calls")
      .where("participants", "array-contains", email)
      .onSnapshot(function (snap) {
        var out = [];
        snap.forEach(function (d) { out.push(d.data()); });
        out.sort(function (a, b) { return b.createdAt - a.createdAt; });
        cb(out);
      }, function () {});
    return this._track(un);
  };
  /* Borrado de la PROPIA cuenta en Firestore (nº 44): proyección,
   * presencia, avisos e historias fuera; los posts quedan marcados
   * borrados (las reglas no permiten delete en posts). Los mensajes
   * ya entregados quedan en el historial del otro, como en cualquier
   * red: el borrado total de la vía del portero sí los elimina de
   * Drive. Lo ejerce el propio miembro desde Ajustes. */
  FirestoreTransport.prototype.deleteOwnAccount = function (email) {
    var self = this;
    if (email !== this.email) return Promise.reject(new Error("PERMISSION_DENIED"));
    var batch = this.db.batch();
    batch.delete(this.db.collection("members").doc(email));
    batch.delete(this.db.collection("memberPrivate").doc(email));
    batch.delete(this.db.collection("presence").doc(email));
    batch.delete(this.db.collection("notifications").doc(email));
    return this.db.collection("posts").where("author", "==", email).get()
      .then(function (snap) {
        snap.forEach(function (d) { batch.update(d.ref, { deleted: true }); });
        return self.db.collection("stories").where("author", "==", email).get();
      }).then(function (snap2) {
        snap2.forEach(function (d) { batch.delete(d.ref); });
        return batch.commit();
      });
  };

  /* ============================ sesión ============================ */
  var session = null;
  /* connect({email, idToken}) -> Promise<sesión|null>.
   * Sesión: {email, kind, transport}. Null = sin tiempo real
   * (sin config, sin token o SDK/Auth falló): la app degrada a la
   * vía del portero, como en la v0.4. Con el doble inyectado por la
   * suite (window.__JSRealtimeMakeTransport) se usa ese transporte
   * con la config resuelta (la de prueba), sin cargar el SDK. */
  function connect(identity) {
    if (session && session.email === identity.email) return Promise.resolve(session);
    return resolveConfig().then(function (cfg) {
      if (!cfg) return null;
      var make = window.__JSRealtimeMakeTransport;
      var build = make
        ? Promise.resolve(make(cfg))
        : loadSdk().then(function (fb) { return new FirestoreTransport(fb, cfg); });
      return build.then(function (transport) {
        return transport.connect(identity).then(function () {
          session = { email: identity.email, kind: transport.kind || "firestore", transport: transport };
          return session;
        });
      });
    }).catch(function () { return null; });
  }
  function close() {
    if (session) { try { session.transport.close(); } catch (e) {} session = null; }
  }
  function current() { return session; }
  /* Gancho para la suite: el transporte activo (o null). */
  function debugTransport() { return session ? session.transport : null; }

  window.JSRealtime = {
    resolveConfig: resolveConfig,
    connect: connect,
    close: close,
    current: current,
    convId: convId,
    debugTransport: debugTransport,
    _FirestoreTransport: FirestoreTransport
  };
})();
