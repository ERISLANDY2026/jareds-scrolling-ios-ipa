/* Jared's Scrolling — LLAMADAS de voz y video 1:1 (v0.6, Batería 3 nº 17).
 *
 * Medio: LiveKit Cloud (plan Build gratuito elegido por el dueño:
 * 5.000 min WebRTC/mes con tope duro, sin tarjeta). La señalización
 * (quién llama a quién, estado ringing/accepted/declined/ended/
 * missed) vive en Firestore vía el transporte de realtime.js; el
 * medio (audio/video) va directo entre los dos teléfonos y el SFU
 * de LiveKit, nunca por el portero ni por Drive.
 *
 * DECISIÓN DE CLIENTE (verificada el 2026-11-30, documentada en el
 * informe §v0.6): el SDK JS de LiveKit corre DENTRO del WKWebView.
 * WebKit expone getUserMedia a WKWebView desde iOS 14.3 cuando la
 * app embebida puede capturar (blog oficial de WebKit), y el bug
 * 220184 — que lo bloqueaba para contenido del paquete de la app —
 * se resolvió en iOS 14.5 (r271229). La carcasa (ViewController.swift)
 * aporta lo que el WebView no puede hacer solo: concede el permiso
 * de captura (WKUIDelegate), pone la sesión de audio en modo llamada
 * (AVAudioSession .playAndRecord/.voiceChat, altavoz por
 * overrideOutputAudioPort) y levanta la restricción de autoplay con
 * sonido. La limitación conocida de las PWA/Home Screen (bug 185448)
 * NO aplica: esto es una carcasa nativa, no una PWA.
 *
 * Tokens: los acuña el PORTERO (acción livekitToken) porque la API
 * secret de LiveKit vive SOLO en sus Script Properties. La app pide
 * el token con su credencial de miembro de siempre; el portero
 * verifica identidad, membresía y AMISTAD antes de firmar. La URL
 * wss y la API key (identificadores públicos del proyecto) llegan
 * por la config publicada docs/livekit.json — mismo patrón que
 * firebase.json/gatekeeper.json: caché 6 h, el vacío NO se cachea —
 * para poder activar sin nueva versión.
 *
 * Contrato de sala (lo implementan el SDK real, el LoopbackRoom de
 * la demo y el doble de la suite vía window.__JSLiveKitMakeRoom):
 *   connect(wsUrl, token) -> Promise
 *   setMic(on) / setCam(on) -> Promise<bool resultante>
 *   switchCamera() -> Promise<'front'|'back'>
 *   disconnect() -> Promise
 *   onRemoteTrack(cb(kind, track, identity))  track.attach(el)/detach()
 *   onParticipantLeft(cb(identity))
 *   onDisconnected(cb())
 *   localState() -> {mic, cam, facing}
 */
(function () {
  "use strict";

  var LS_CFG = "js_livekit_config";
  var SDK_VER = "2.15.0";
  var SDK_URL = "https://cdn.jsdelivr.net/npm/livekit-client@" + SDK_VER + "/dist/livekit-client.umd.js";

  /* ---------------- resolución de la configuración ---------------- */
  function resolveConfig() {
    var bundled = (window.JS_CONFIG && window.JS_CONFIG.LIVEKIT_CONFIG) || null;
    if (bundled && bundled.wsUrl) return Promise.resolve(bundled);
    try {
      var c = JSON.parse(localStorage.getItem(LS_CFG) || "null");
      if (c && c.config && c.config.wsUrl && (Date.now() - c.ts) < 6 * 3600e3) {
        return Promise.resolve(c.config);
      }
    } catch (e) {}
    var url = (window.JS_CONFIG && window.JS_CONFIG.LIVEKIT_CONFIG_URL) || "";
    if (!url) return Promise.resolve(null);
    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 6000) : null;
    return fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (timer) clearTimeout(timer);
        var cfg = (j && j.livekit && j.livekit.wsUrl) ? j.livekit : null;
        if (cfg) {
          try { localStorage.setItem(LS_CFG, JSON.stringify({ config: cfg, ts: Date.now() })); } catch (e) {}
        }
        return cfg;
      })
      .catch(function () { if (timer) clearTimeout(timer); return null; });
  }

  /* ---------------- carga del SDK de LiveKit ---------------- */
  var sdkPromise = null;
  function loadSdk() {
    if (window.LivekitClient && window.LivekitClient.Room) return Promise.resolve(window.LivekitClient);
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = SDK_URL;
      s.onload = function () {
        if (window.LivekitClient && window.LivekitClient.Room) resolve(window.LivekitClient);
        else reject(new Error("LIVEKIT_SDK_MISSING"));
      };
      s.onerror = function () { reject(new Error("LIVEKIT_SDK_LOAD_FAILED")); };
      document.head.appendChild(s);
    });
    sdkPromise.catch(function () { sdkPromise = null; });
    return sdkPromise;
  }

  /* ¿Puede este WebView capturar y conectar WebRTC? Si no, la UI lo
   * dice (toast) en vez de colgar una llamada muda. */
  function probe() {
    try {
      return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia &&
                window.RTCPeerConnection);
    } catch (e) { return false; }
  }

  /* ================= sala con el SDK real ================= */
  function LiveKitRoom(LK) {
    this._room = new LK.Room({ adaptiveStream: true, dynacast: true });
    this._mic = false; this._cam = false; this._facing = "front";
    this._onRemoteTrack = null; this._onLeft = null; this._onDisc = null;
    var self = this;
    this._room.on(LK.RoomEvent.TrackSubscribed, function (track, pub, participant) {
      if (self._onRemoteTrack) {
        self._onRemoteTrack(track.kind === "video" ? "video" : "audio", track, participant.identity);
      }
    });
    this._room.on(LK.RoomEvent.ParticipantDisconnected, function (participant) {
      if (self._onLeft) self._onLeft(participant.identity);
    });
    this._room.on(LK.RoomEvent.Disconnected, function () {
      if (self._onDisc) self._onDisc();
    });
  }
  LiveKitRoom.prototype.connect = function (url, token) {
    return this._room.connect(url, token).then(function () { return true; });
  };
  LiveKitRoom.prototype.setMic = function (on) {
    var self = this;
    return this._room.localParticipant.setMicrophoneEnabled(!!on).then(function () {
      self._mic = !!on; return self._mic;
    });
  };
  LiveKitRoom.prototype.setCam = function (on) {
    var self = this;
    return this._room.localParticipant.setCameraEnabled(!!on, {
      facingMode: self._facing === "back" ? "environment" : "user"
    }).then(function () { self._cam = !!on; return self._cam; });
  };
  LiveKitRoom.prototype.switchCamera = function () {
    var self = this;
    this._facing = this._facing === "front" ? "back" : "front";
    if (!this._cam) return Promise.resolve(this._facing);
    return this._room.localParticipant.setCameraEnabled(true, {
      facingMode: self._facing === "back" ? "environment" : "user"
    }).then(function () { return self._facing; }, function () { return self._facing; });
  };
  /* La pista de video LOCAL para el recuadro propio (PiP). */
  LiveKitRoom.prototype.localVideoTrack = function () {
    try {
      var pubs = this._room.localParticipant.videoTrackPublications;
      var first = pubs && pubs.values().next().value;
      return (first && first.track) || null;
    } catch (e) { return null; }
  };
  LiveKitRoom.prototype.disconnect = function () {
    try { return Promise.resolve(this._room.disconnect()); }
    catch (e) { return Promise.resolve(false); }
  };
  LiveKitRoom.prototype.onRemoteTrack = function (cb) { this._onRemoteTrack = cb; };
  LiveKitRoom.prototype.onParticipantLeft = function (cb) { this._onLeft = cb; };
  LiveKitRoom.prototype.onDisconnected = function (cb) { this._onDisc = cb; };
  LiveKitRoom.prototype.localState = function () {
    return { mic: this._mic, cam: this._cam, facing: this._facing };
  };

  /* ================= sala de la DEMO (loopback) =================
   * Sin LiveKit real: la «otra parte» es la propia app (el doble del
   * demo auto-acepta). Sirve para ejercer la UI completa sin red. */
  function LoopbackRoom() {
    this._mic = false; this._cam = false; this._facing = "front";
    this._onRemoteTrack = null; this._stream = null;
  }
  LoopbackRoom.prototype.connect = function () {
    var self = this;
    return Promise.resolve(true).then(function () {
      /* El «remoto» de la demo es un lienzo animado: hay pista de
       * video remota en cuanto la sala conecta, como en una llamada
       * de video real aceptada. */
      setTimeout(function () {
        if (!self._onRemoteTrack) return;
        var cv = document.createElement("canvas");
        cv.width = 320; cv.height = 240;
        var ctx = cv.getContext("2d");
        var hue = 265;
        var iv = setInterval(function () {
          hue = (hue + 2) % 360;
          ctx.fillStyle = "hsl(" + hue + ",60%,32%)";
          ctx.fillRect(0, 0, 320, 240);
          ctx.fillStyle = "rgba(255,255,255,.85)";
          ctx.font = "700 22px sans-serif";
          ctx.fillText("DEMO", 118, 128);
        }, 120);
        self._iv = iv;
        var stream = cv.captureStream ? cv.captureStream(10) : null;
        self._onRemoteTrack("video", {
          kind: "video",
          attach: function (el) { if (stream) { el.srcObject = stream; el.play && el.play(); } el.dataset.attached = "1"; },
          detach: function (el) { if (el) el.srcObject = null; }
        }, "demo-peer");
        /* La demo también emite la pista de AUDIO remota (v0.8.1):
         * en una llamada real el audio llega como pista aparte y,
         * si la app no la adjunta a su <audio>, no se oye nada — el
         * loopback solo con video dejaba ese camino sin ejercer y
         * el hueco llegó a producción. attach/detach espiables con
         * la misma marca que la de video. */
        self._onRemoteTrack("audio", {
          kind: "audio",
          attach: function (el) { el.dataset.attached = "1"; },
          detach: function (el) { if (el) delete el.dataset.attached; }
        }, "demo-peer");
      }, 350);
      return true;
    });
  };
  LoopbackRoom.prototype.setMic = function (on) { this._mic = !!on; return Promise.resolve(this._mic); };
  LoopbackRoom.prototype.setCam = function (on) { this._cam = !!on; return Promise.resolve(this._cam); };
  LoopbackRoom.prototype.switchCamera = function () {
    this._facing = this._facing === "front" ? "back" : "front";
    return Promise.resolve(this._facing);
  };
  LoopbackRoom.prototype.localVideoTrack = function () { return null; };
  LoopbackRoom.prototype.disconnect = function () {
    if (this._iv) clearInterval(this._iv);
    return Promise.resolve(true);
  };
  LoopbackRoom.prototype.onRemoteTrack = function (cb) { this._onRemoteTrack = cb; };
  LoopbackRoom.prototype.onParticipantLeft = function (cb) { this._onLeft = cb; };
  LoopbackRoom.prototype.onDisconnected = function (cb) { this._onDisc = cb; };
  LoopbackRoom.prototype.localState = function () {
    return { mic: this._mic, cam: this._cam, facing: this._facing };
  };

  /* Fábrica de salas: el doble de la suite manda; «demo://local» es
   * el loopback de la demo; si no, el SDK real cargado de la CDN. */
  function createRoom() {
    if (typeof window.__JSLiveKitMakeRoom === "function") {
      return Promise.resolve(window.__JSLiveKitMakeRoom());
    }
    return loadSdk().then(function (LK) { return new LiveKitRoom(LK); });
  }
  function createRoomFor(wsUrl) {
    if (wsUrl === "demo://local") return Promise.resolve(new LoopbackRoom());
    return createRoom();
  }

  window.JSCalls = {
    resolveConfig: resolveConfig,
    probe: probe,
    createRoom: createRoom,
    createRoomFor: createRoomFor,
    SDK_URL: SDK_URL
  };
})();
