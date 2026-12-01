import UIKit
import WebKit
import AuthenticationServices
import CryptoKit
import Security
import AVFoundation
import LocalAuthentication

/// Carcasa de «Jared's Scrolling»: un WKWebView a pantalla completa con la
/// aplicación web local (carpeta `web`) sobre el fondo oscuro de la marca.
///
/// Puente JS → nativo (window.webkit.messageHandlers.bridge):
///   {action:"open", url}              → abre el enlace fuera de la app.
///   {action:"googleSignIn", requestId}        → OAuth 2.0 + PKCE real.
///   {action:"googleRestoreSession", requestId} → renueva desde Keychain.
///   {action:"googleAccessToken", requestId}    → token vigente/renovado.
///   {action:"googleSignOut", requestId}        → borra la sesión nativa.
///   {action:"capabilities", requestId}         → {voice: true, calls: true}.
///   {action:"voiceStart", requestId}           → graba nota de voz.
///   {action:"voiceStop", requestId}            → {audio: dataURI m4a}.
///   {action:"voiceCancel", requestId}          → descarta la grabación.
///   {action:"callAudioStart", requestId}       → sesión de audio de
///                             llamada (playAndRecord/voiceChat, v0.6).
///   {action:"callSpeaker", requestId}          → altavoz encendido.
///   {action:"callAudioEnd", requestId}         → cierra la sesión.
///   {action:"vaultStatus", requestId}          → bóveda de acceso (v0.7):
///                             {available, hasPin, pinLength, faceId,
///                              hasRemembered, autoEnter}.
///   {action:"vaultSetPin", requestId, pin}     → fija el PIN (4 o 6
///                             dígitos); {ok} o {ok:false,error:"PIN_INVALID"}.
///   {action:"vaultVerifyPin", requestId, pin}  → verifica el PIN con
///                             bloqueo tras 5 fallos; {ok} / {ok:false,...}.
///   {action:"vaultClearPin", requestId}        → borra PIN y fallos.
///   {action:"vaultSetFaceId", requestId, enabled} → activa/desactiva
///                             Face ID (con prueba biométrica al activar).
///   {action:"vaultUnlockFaceId", requestId}    → desbloqueo con Face ID.
///   {action:"vaultSetRemembered", requestId, username, password, auto}
///                             → guarda las credenciales recordadas.
///   {action:"vaultGetRemembered", requestId}   → {ok, username,
///                             password, auto} o {ok:false,error:"NONE"}.
///   {action:"vaultClearRemembered", requestId} → borra lo recordado.
///   {action:"vaultClearAll", requestId}        → borra toda la bóveda.
///   {action:"openReelEditor", requestId, mode, templateId?,
///                             soundFilePath?, soundTitle?, locale}
///                             → editor de reels nativo (v0.8,
///                             ReelEditor.swift); al cerrar despacha
///                             {ok:true, videoPath, coverPath, ...} o
///                             {ok:false, error:"CANCELLED"|"<CODIGO>"}.
///   {action:"readEditedReel", requestId, path} → {ok:true, base64} del
///                             archivo editado (video o portada) para
///                             que la capa web lo suba a Drive.
/// El medio de las llamadas (v0.6) corre en el propio WebView:
/// WebRTC + getUserMedia del WKWebView (iOS 14.3+ permite la
/// captura cuando la app la autoriza; esta carcasa concede el
/// permiso de captura a su propio contenido vía WKUIDelegate y el
/// sistema pide cámara/micrófono con los textos del Info.plist).
/// Las respuestas de tokens incluyen también el idToken (v0.5): la
/// capa web lo usa como credencial de Google para Firebase Auth.
/// Nativo → JS: window.__nativeDispatch(requestId, base64delJSON), que
/// resuelve la promesa que la capa web abrió con ese requestId.
///
/// El inicio de sesión con Google (v0.2) corre en el navegador del
/// sistema vía ASWebAuthenticationSession, como exige Google: la app
/// nunca ve la contraseña. El refresh token vive en el Keychain; el
/// token de acceso se entrega a la capa web por el puente. Las
/// navegaciones http(s) de marco principal dentro del WebView se
/// presentan en una vista modal con botón «Done».
class ViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler,
                      ASWebAuthenticationPresentationContextProviding {

    private var webView: WKWebView!
    /// v0.9: handler del esquema «jsstream» (streaming de video por
    /// rangos desde Drive). Vive lo que vive la carcasa; se registra
    /// en la configuración del WebView en loadView.
    private var streamHandler: JSStreamSchemeHandler!
    static let ink = UIColor(red: 0.043, green: 0.047, blue: 0.059, alpha: 1) // #0B0C0F

    // MARK: - Configuración de Google Sign-In (espejo de web/config.js)

    private var googleClientID: String {
        return (Bundle.main.object(forInfoDictionaryKey: "GoogleClientID") as? String)
            ?? "782123277941-b2vi3gh4bbc28cgh0inh51ghk64mp484.apps.googleusercontent.com"
    }
    /// Esquema de retorno DERIVADO (client ID invertido; ver CONFIG-GOOGLE.md).
    private let googleRedirectScheme = "com.googleusercontent.apps.782123277941-b2vi3gh4bbc28cgh0inh51ghk64mp484"
    private var googleRedirectURI: String { return googleRedirectScheme + ":/oauth2redirect" }
    /// Los mismos scopes que declara web/config.js (GOOGLE_SCOPES).
    private let googleScopes = ["openid", "email", "profile",
                                "https://www.googleapis.com/auth/drive.file",
                                "https://www.googleapis.com/auth/drive.readonly"]

    private var authSession: ASWebAuthenticationSession?
    private var pendingVerifier: String?
    private var pendingState: String?
    private var accessToken: String?
    private var accessTokenExpiry: Date?
    private var idToken: String?

    // MARK: - Notas de voz (v0.5)

    private var voiceRecorder: AVAudioRecorder?
    private var voiceFileURL: URL?
    private var voiceStartedAt: Date?

    override func loadView() {
        let container = UIView()
        container.backgroundColor = ViewController.ink
        view = container

        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        /* v0.6: el video de las llamadas se reproduce sin gesto
         * previo (la llamada entrante se acepta con un toque, pero
         * el video remoto llega después, sin interacción nueva). */
        config.mediaTypesRequiringUserActionForPlayback = []
        let content = WKUserContentController()
        content.add(self, name: "bridge")
        config.userContentController = content
        /* v0.9: streaming de video por rangos. El handler sirve
         * jsstream://file/<fileId> desde Drive con el token vigente
         * (lo pide a ESTA clase, que ya sabe renovarlo), reenviando
         * la cabecera Range del WebView. Solo si el handler quedó
         * registrado se anuncia a la web con window.__JS_STREAM__:
         * sin la bandera, drive.js sigue por el camino Blob. */
        streamHandler = JSStreamSchemeHandler(tokenProvider: { [weak self] completion in
            self?.streamAccessToken(completion: completion)
        })
        config.setURLSchemeHandler(streamHandler, forURLScheme: JSStreamSchemeHandler.scheme)
        content.addUserScript(WKUserScript(source: "window.__JS_STREAM__ = true;",
                                           injectionTime: .atDocumentStart,
                                           forMainFrameOnly: false))
        webView = WKWebView(frame: .zero, configuration: config)
        webView.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: container.safeAreaLayoutGuide.topAnchor),
            webView.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: container.bottomAnchor),
        ])
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = ViewController.ink
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.scrollView.bounces = false
        webView.isOpaque = false
        webView.backgroundColor = ViewController.ink

        if let url = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web") {
            webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { return .lightContent }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { return .allButUpsideDown }

    // MARK: - Puente JS → nativo

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard message.name == "bridge",
              let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }
        switch action {
        case "open":
            if let s = body["url"] as? String, let url = URL(string: s) {
                UIApplication.shared.open(url, options: [:], completionHandler: nil)
            }
        case "googleSignIn":
            if let rid = body["requestId"] as? String { startGoogleSignIn(requestId: rid) }
        case "googleRestoreSession":
            if let rid = body["requestId"] as? String { restoreGoogleSession(requestId: rid) }
        case "googleAccessToken":
            if let rid = body["requestId"] as? String { provideAccessToken(requestId: rid) }
        case "googleSignOut":
            deleteRefreshToken()
            accessToken = nil
            accessTokenExpiry = nil
            idToken = nil
            if let rid = body["requestId"] as? String {
                dispatch(requestId: rid, payload: ["ok": true])
            }
        case "capabilities":
            if let rid = body["requestId"] as? String {
                dispatch(requestId: rid, payload: ["voice": true, "calls": true])
            }
        case "callAudioStart":
            startCallAudio()
            if let rid = body["requestId"] as? String {
                dispatch(requestId: rid, payload: ["ok": true])
            }
        case "callSpeaker":
            try? AVAudioSession.sharedInstance().overrideOutputAudioPort(.speaker)
            if let rid = body["requestId"] as? String {
                dispatch(requestId: rid, payload: ["ok": true])
            }
        case "callAudioEnd":
            endCallAudio()
            if let rid = body["requestId"] as? String {
                dispatch(requestId: rid, payload: ["ok": true])
            }
        case "voiceStart":
            if let rid = body["requestId"] as? String { startVoiceRecording(requestId: rid) }
        case "voiceStop":
            if let rid = body["requestId"] as? String { stopVoiceRecording(requestId: rid) }
        case "voiceCancel":
            cancelVoiceRecording()
            if let rid = body["requestId"] as? String {
                dispatch(requestId: rid, payload: ["ok": true])
            }
        case "haptic":
            /* v0.9.4: háptica sutil pedida por la web (like, enviar).
             * UIImpactFeedbackGenerator respeta por diseño los
             * ajustes del sistema (sonidos/háptica de iOS): si el
             * usuario los apagó, esto no vibra. Sin respuesta
             * elaborada: solo se confirma para cerrar la promesa. */
            let style = body["style"] as? String
            if style == "selection" {
                let gen = UISelectionFeedbackGenerator()
                gen.prepare()
                gen.selectionChanged()
            } else {
                let gen = UIImpactFeedbackGenerator(style: style == "medium" ? .medium : .light)
                gen.prepare()
                gen.impactOccurred()
            }
            if let rid = body["requestId"] as? String {
                dispatch(requestId: rid, payload: ["ok": true])
            }
        case "vaultStatus":
            if let rid = body["requestId"] as? String { vaultStatus(requestId: rid) }
        case "vaultSetPin":
            if let rid = body["requestId"] as? String { vaultSetPin(requestId: rid, body: body) }
        case "vaultVerifyPin":
            if let rid = body["requestId"] as? String { vaultVerifyPin(requestId: rid, body: body) }
        case "vaultClearPin":
            vaultDelete(account: "pin")
            vaultDelete(account: "pin_fails")
            if let rid = body["requestId"] as? String {
                dispatch(requestId: rid, payload: ["ok": true])
            }
        case "vaultSetFaceId":
            if let rid = body["requestId"] as? String { vaultSetFaceId(requestId: rid, body: body) }
        case "vaultUnlockFaceId":
            if let rid = body["requestId"] as? String { vaultUnlockFaceId(requestId: rid) }
        case "vaultSetRemembered":
            if let rid = body["requestId"] as? String { vaultSetRemembered(requestId: rid, body: body) }
        case "vaultGetRemembered":
            if let rid = body["requestId"] as? String { vaultGetRemembered(requestId: rid) }
        case "vaultClearRemembered":
            vaultDelete(account: "remembered")
            if let rid = body["requestId"] as? String {
                dispatch(requestId: rid, payload: ["ok": true])
            }
        case "vaultClearAll":
            vaultDelete(account: "pin")
            vaultDelete(account: "pin_fails")
            vaultDelete(account: "faceid")
            vaultDelete(account: "remembered")
            if let rid = body["requestId"] as? String {
                dispatch(requestId: rid, payload: ["ok": true])
            }
        case "openReelEditor":
            if let rid = body["requestId"] as? String { openReelEditor(requestId: rid, body: body) }
        case "readEditedReel":
            if let rid = body["requestId"] as? String { readEditedReel(requestId: rid, body: body) }
        case "stashFile":
            if let rid = body["requestId"] as? String { stashFile(requestId: rid, body: body) }
        default:
            break
        }
    }

    // MARK: - Llamadas (v0.6): permiso de captura y sesión de audio

    /// El contenido propio (la app empaquetada) puede usar cámara y
    /// micrófono dentro del WebView: sin esta concesión, WebKit
    /// deniega getUserMedia aunque el sistema haya dado el permiso.
    /// El permiso del SISTEMA lo sigue pidiendo iOS con los textos
    /// de NSCameraUsageDescription / NSMicrophoneUsageDescription.
    @available(iOS 15.0, *)
    func webView(_ webView: WKWebView,
                 requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo,
                 type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(.grant)
    }

    /// Sesión de audio para llamadas: dúplex con supresión de eco
    /// (.voiceChat) y Bluetooth manos libres si está disponible.
    private func startCallAudio() {
        let session = AVAudioSession.sharedInstance()
        do {
            if #available(iOS 17.0, *) {
                try session.setCategory(.playAndRecord, mode: .voiceChat,
                                        options: [.allowBluetoothHFP, .defaultToSpeaker])
            } else {
                try session.setCategory(.playAndRecord, mode: .voiceChat,
                                        options: [.allowBluetooth, .defaultToSpeaker])
            }
            try session.setActive(true)
        } catch {
            /* Si la sesión falla, el medio del WebView sigue su curso
             * con la configuración por defecto del sistema. */
        }
    }

    private func endCallAudio() {
        let session = AVAudioSession.sharedInstance()
        try? session.overrideOutputAudioPort(.none)
        try? session.setActive(false, options: [.notifyOthersOnDeactivation])
    }

    // MARK: - Grabación de notas de voz (AVAudioRecorder)

    /// Empieza a grabar en un temporal .m4a (AAC, mono, 22,05 kHz):
    /// tamaño pequeño y reproducción directa en el <audio> del chat.
    /// El permiso de micrófono lo pide el sistema la primera vez
    /// (NSMicrophoneUsageDescription está en el Info.plist).
    private func startVoiceRecording(requestId: String) {
        cancelVoiceRecording()
        let session = AVAudioSession.sharedInstance()
        session.requestRecordPermission { [weak self] granted in
            guard let self = self else { return }
            guard granted else {
                self.dispatch(requestId: requestId, payload: ["error": "MIC_DENIED"])
                return
            }
            do {
                try session.setCategory(.playAndRecord, mode: .default)
                try session.setActive(true)
                let url = FileManager.default.temporaryDirectory
                    .appendingPathComponent("voice-\(UUID().uuidString).m4a")
                let settings: [String: Any] = [
                    AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
                    AVSampleRateKey: 22050,
                    AVNumberOfChannelsKey: 1,
                    AVEncoderAudioQualityKey: AVAudioQuality.medium.rawValue,
                ]
                let recorder = try AVAudioRecorder(url: url, settings: settings)
                recorder.prepareToRecord()
                guard recorder.record() else {
                    self.dispatch(requestId: requestId, payload: ["error": "VOICE_FAILED"])
                    return
                }
                self.voiceRecorder = recorder
                self.voiceFileURL = url
                self.voiceStartedAt = Date()
                self.dispatch(requestId: requestId, payload: ["ok": true])
            } catch {
                self.dispatch(requestId: requestId, payload: ["error": "VOICE_FAILED"])
            }
        }
    }

    /// Para la grabación y entrega el audio como data URI base64.
    private func stopVoiceRecording(requestId: String) {
        guard let recorder = voiceRecorder, let url = voiceFileURL else {
            dispatch(requestId: requestId, payload: ["error": "VOICE_FAILED"])
            return
        }
        let elapsed = voiceStartedAt.map { Date().timeIntervalSince($0) } ?? 0
        recorder.stop()
        voiceRecorder = nil
        voiceFileURL = nil
        voiceStartedAt = nil
        try? AVAudioSession.sharedInstance().setActive(false)
        guard let data = try? Data(contentsOf: url) else {
            dispatch(requestId: requestId, payload: ["error": "VOICE_FAILED"])
            return
        }
        try? FileManager.default.removeItem(at: url)
        dispatch(requestId: requestId, payload: [
            "audio": "data:audio/mp4;base64," + data.base64EncodedString(),
            "durationMs": Int(elapsed * 1000),
        ])
    }

    private func cancelVoiceRecording() {
        if let recorder = voiceRecorder {
            recorder.stop()
            voiceRecorder = nil
        }
        if let url = voiceFileURL {
            try? FileManager.default.removeItem(at: url)
            voiceFileURL = nil
        }
        voiceStartedAt = nil
    }

    /// Nativo → JS: entrega el resultado a la promesa del requestId.
    private func dispatch(requestId: String, payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload) else { return }
        let b64 = data.base64EncodedString()
        let js = "window.__nativeDispatch && window.__nativeDispatch('\(requestId)', '\(b64)')"
        DispatchQueue.main.async { [weak self] in
            self?.webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    // MARK: - Google Sign-In (OAuth 2.0 + PKCE)

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return view.window ?? ASPresentationAnchor()
    }

    private func startGoogleSignIn(requestId: String) {
        let verifier = ViewController.randomString(64)
        pendingVerifier = verifier
        let challenge = ViewController.base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
        let state = UUID().uuidString
        pendingState = state

        var comps = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        comps.queryItems = [
            URLQueryItem(name: "client_id", value: googleClientID),
            URLQueryItem(name: "redirect_uri", value: googleRedirectURI),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: googleScopes.joined(separator: " ")),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "access_type", value: "offline"),
        ]
        guard let url = comps.url else {
            dispatch(requestId: requestId, payload: ["error": "SIGN_IN_FAILED"])
            return
        }
        let session = ASWebAuthenticationSession(url: url, callbackURLScheme: googleRedirectScheme) {
            [weak self] callbackURL, error in
            guard let self = self else { return }
            self.authSession = nil
            if let error = error {
                let cancelled = (error as NSError).code == ASWebAuthenticationSessionError.canceledLogin.rawValue
                self.dispatch(requestId: requestId,
                              payload: ["error": cancelled ? "SIGN_IN_CANCELLED" : "SIGN_IN_FAILED"])
                return
            }
            guard let callbackURL = callbackURL,
                  let items = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false)?.queryItems else {
                self.dispatch(requestId: requestId, payload: ["error": "SIGN_IN_FAILED"])
                return
            }
            func q(_ name: String) -> String? { return items.first(where: { $0.name == name })?.value }
            guard q("error") == nil, q("state") == self.pendingState, let code = q("code") else {
                self.dispatch(requestId: requestId, payload: ["error": "SIGN_IN_FAILED"])
                return
            }
            self.tokenRequest(params: [
                "client_id": self.googleClientID,
                "code": code,
                "code_verifier": verifier,
                "grant_type": "authorization_code",
                "redirect_uri": self.googleRedirectURI,
            ]) { obj in
                self.handleTokenResponse(obj, requestId: requestId, failureError: "SIGN_IN_FAILED", withProfile: true)
            }
        }
        session.presentationContextProvider = self
        session.prefersEphemeralWebBrowserSession = false
        authSession = session
        if !session.start() {
            authSession = nil
            dispatch(requestId: requestId, payload: ["error": "SIGN_IN_FAILED"])
        }
    }

    /// Restaurar: con el refresh token del Keychain se pide un token de
    /// acceso nuevo y el perfil; sin token guardado → NO_SESSION.
    private func restoreGoogleSession(requestId: String) {
        guard let rt = loadRefreshToken() else {
            dispatch(requestId: requestId, payload: ["error": "NO_SESSION"])
            return
        }
        tokenRequest(params: [
            "client_id": googleClientID,
            "refresh_token": rt,
            "grant_type": "refresh_token",
        ]) { [weak self] obj in
            self?.handleTokenResponse(obj, requestId: requestId, failureError: "NO_SESSION", withProfile: true)
        }
    }

    /// Token vigente si no caduca; si caducó, se renueva con el refresh token.
    private func provideAccessToken(requestId: String) {
        if let token = accessToken, let expiry = accessTokenExpiry,
           expiry.timeIntervalSinceNow > 60 {
            var payload: [String: Any] = [
                "accessToken": token,
                "expiresAt": Int64(expiry.timeIntervalSince1970 * 1000),
            ]
            if let idt = idToken { payload["idToken"] = idt }
            dispatch(requestId: requestId, payload: payload)
            return
        }
        guard let rt = loadRefreshToken() else {
            dispatch(requestId: requestId, payload: ["error": "NO_SESSION"])
            return
        }
        tokenRequest(params: [
            "client_id": googleClientID,
            "refresh_token": rt,
            "grant_type": "refresh_token",
        ]) { [weak self] obj in
            self?.handleTokenResponse(obj, requestId: requestId, failureError: "NO_SESSION", withProfile: false)
        }
    }

    /// v0.9: token vigente para el handler jsstream. Misma maquinaria
    /// que provideAccessToken (caché en memoria + renovación con el
    /// refresh token del Keychain), pero entrega el token por closure
    /// en vez de despacharlo a la capa web. Si no hay sesión posible,
    /// completion(nil) y el handler falla la petición: el <video>
    /// cae entonces al camino Blob de la web, que renueva por el
    /// puente como siempre.
    private func streamAccessToken(completion: @escaping (String?) -> Void) {
        if let token = accessToken, let expiry = accessTokenExpiry,
           expiry.timeIntervalSinceNow > 60 {
            completion(token)
            return
        }
        guard let rt = loadRefreshToken() else {
            completion(nil)
            return
        }
        tokenRequest(params: [
            "client_id": googleClientID,
            "refresh_token": rt,
            "grant_type": "refresh_token",
        ]) { [weak self] obj in
            guard let self = self, let obj = obj,
                  let token = obj["access_token"] as? String else {
                completion(nil)
                return
            }
            let expiresIn = (obj["expires_in"] as? NSNumber)?.doubleValue ?? 3600
            self.accessToken = token
            self.accessTokenExpiry = Date().addingTimeInterval(expiresIn)
            if let idt = obj["id_token"] as? String { self.idToken = idt }
            if let newRt = obj["refresh_token"] as? String { self.saveRefreshToken(newRt) }
            completion(token)
        }
    }

    private func tokenRequest(params: [String: String], completion: @escaping ([String: Any]?) -> Void) {
        var req = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        req.httpMethod = "POST"
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        let body = params.map { "\(ViewController.formEncode($0.key))=\(ViewController.formEncode($0.value))" }
                         .joined(separator: "&")
        req.httpBody = body.data(using: .utf8)
        URLSession.shared.dataTask(with: req) { data, _, _ in
            guard let data = data,
                  let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
                completion(nil)
                return
            }
            completion(obj)
        }.resume()
    }

    private func handleTokenResponse(_ obj: [String: Any]?, requestId: String,
                                     failureError: String, withProfile: Bool) {
        guard let obj = obj, let token = obj["access_token"] as? String else {
            dispatch(requestId: requestId, payload: ["error": failureError])
            return
        }
        let expiresIn = (obj["expires_in"] as? NSNumber)?.doubleValue ?? 3600
        let expiry = Date().addingTimeInterval(expiresIn)
        accessToken = token
        accessTokenExpiry = expiry
        /* El id_token viaja con cada respuesta de tokens (también al
         * refrescar): es la credencial de Google para Firebase Auth. */
        if let idt = obj["id_token"] as? String { idToken = idt }
        if let rt = obj["refresh_token"] as? String { saveRefreshToken(rt) }
        let expiresAtMs = Int64(expiry.timeIntervalSince1970 * 1000)
        if !withProfile {
            var payload: [String: Any] = ["accessToken": token, "expiresAt": expiresAtMs]
            if let idt = idToken { payload["idToken"] = idt }
            dispatch(requestId: requestId, payload: payload)
            return
        }
        fetchUserInfo(accessToken: token) { [weak self] info in
            guard let self = self, let info = info, let email = info["email"] as? String else {
                self?.dispatch(requestId: requestId, payload: ["error": failureError])
                return
            }
            let profile: [String: Any] = [
                "email": email,
                "name": (info["name"] as? String) ?? "",
                "givenName": (info["given_name"] as? String) ?? "",
                "familyName": (info["family_name"] as? String) ?? "",
                "picture": (info["picture"] as? String) ?? "",
            ]
            var payload: [String: Any] = [
                "profile": profile, "accessToken": token, "expiresAt": expiresAtMs,
            ]
            if let idt = self.idToken { payload["idToken"] = idt }
            self.dispatch(requestId: requestId, payload: payload)
        }
    }

    private func fetchUserInfo(accessToken: String, completion: @escaping ([String: Any]?) -> Void) {
        var req = URLRequest(url: URL(string: "https://openidconnect.googleapis.com/v1/userinfo")!)
        req.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        URLSession.shared.dataTask(with: req) { data, _, _ in
            guard let data = data,
                  let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
                completion(nil)
                return
            }
            completion(obj)
        }.resume()
    }

    // MARK: - Bóveda de acceso (v0.7): PIN, Face ID y credenciales recordadas

    private let vaultService = "com.erislandy.jaredsscrolling.vault"

    /// Helpers genéricos de Keychain de la bóveda: Data por cuenta,
    /// siempre kSecAttrAccessibleWhenUnlockedThisDeviceOnly.
    private func vaultSave(account: String, data: Data) {
        let base: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: vaultService,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(base as CFDictionary)
        var attrs = base
        attrs[kSecValueData as String] = data
        attrs[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        SecItemAdd(attrs as CFDictionary, nil)
    }

    private func vaultLoad(account: String) -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: vaultService,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return data
    }

    private func vaultDelete(account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: vaultService,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
    }

    private func vaultSaveString(account: String, value: String) {
        vaultSave(account: account, data: Data(value.utf8))
    }

    private func vaultLoadString(account: String) -> String? {
        guard let data = vaultLoad(account: account) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private func vaultLoadJSON(account: String) -> [String: Any]? {
        guard let data = vaultLoad(account: account),
              let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
            return nil
        }
        return obj
    }

    private func vaultSaveJSON(account: String, value: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: value) else { return }
        vaultSave(account: account, data: data)
    }

    /// SHA256 en hex de salt + "::" + pin.
    private func vaultPinHash(salt: String, pin: String) -> String {
        let digest = SHA256.hash(data: Data((salt + "::" + pin).utf8))
        return digest.map { String(format: "%02x", $0) }.joined()
    }

    /// 16 bytes aleatorios en hex (32 caracteres).
    private func vaultRandomSalt() -> String {
        var bytes = [UInt8](repeating: 0, count: 16)
        if SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) != errSecSuccess {
            var rng = SystemRandomNumberGenerator()
            for i in bytes.indices { bytes[i] = UInt8(rng.next() % 256) }
        }
        return bytes.map { String(format: "%02x", $0) }.joined()
    }

    private func vaultPinFails() -> Int {
        return Int(vaultLoadString(account: "pin_fails") ?? "0") ?? 0
    }

    private func vaultStatus(requestId: String) {
        let pinRecord = vaultLoadJSON(account: "pin")
        let hasPin = pinRecord != nil
        var pinLength = 0
        if let len = pinRecord?["len"] as? NSNumber { pinLength = len.intValue }
        let faceId = vaultLoadString(account: "faceid") == "1"
        let remembered = vaultLoadJSON(account: "remembered")
        let hasRemembered = remembered != nil
        var autoEnter = false
        if let auto = remembered?["auto"] as? Bool { autoEnter = auto }
        dispatch(requestId: requestId, payload: [
            "available": true,
            "hasPin": hasPin,
            "pinLength": pinLength,
            "faceId": faceId,
            "hasRemembered": hasRemembered,
            "autoEnter": autoEnter,
        ])
    }

    private func vaultSetPin(requestId: String, body: [String: Any]) {
        let pin = (body["pin"] as? String) ?? ""
        let validLength = pin.count == 4 || pin.count == 6
        let allDigits = !pin.isEmpty && pin.allSatisfy { $0.isNumber && $0.isASCII }
        guard validLength && allDigits else {
            dispatch(requestId: requestId, payload: ["ok": false, "error": "PIN_INVALID"])
            return
        }
        let salt = vaultRandomSalt()
        let hash = vaultPinHash(salt: salt, pin: pin)
        vaultSaveJSON(account: "pin", value: ["salt": salt, "hash": hash, "len": pin.count])
        vaultSaveString(account: "pin_fails", value: "0")
        dispatch(requestId: requestId, payload: ["ok": true])
    }

    private func vaultVerifyPin(requestId: String, body: [String: Any]) {
        guard let record = vaultLoadJSON(account: "pin"),
              let salt = record["salt"] as? String,
              let storedHash = record["hash"] as? String else {
            dispatch(requestId: requestId, payload: ["ok": false, "error": "NO_PIN"])
            return
        }
        let fails = vaultPinFails()
        let pin = (body["pin"] as? String) ?? ""
        /* Se compara PRIMERO: el PIN correcto entra siempre y reinicia
         * el contador (el bloqueo tras 5 fallos es de la sesión de
         * desbloqueo en la capa web, que cae a contraseña; la bóveda
         * nunca deja al dueño legítimo fuera para siempre). */
        if vaultPinHash(salt: salt, pin: pin) == storedHash {
            vaultSaveString(account: "pin_fails", value: "0")
            dispatch(requestId: requestId, payload: ["ok": true])
            return
        }
        let newFails = fails + 1
        vaultSaveString(account: "pin_fails", value: String(newFails))
        let attemptsLeft = max(0, 5 - newFails)
        dispatch(requestId: requestId, payload: [
            "ok": false,
            "attemptsLeft": attemptsLeft,
            "locked": attemptsLeft == 0,
        ])
    }

    private func vaultSetFaceId(requestId: String, body: [String: Any]) {
        let enabled = (body["enabled"] as? Bool) ?? false
        if !enabled {
            vaultDelete(account: "faceid")
            dispatch(requestId: requestId, payload: ["ok": true])
            return
        }
        let context = LAContext()
        var evalError: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &evalError) else {
            dispatch(requestId: requestId, payload: ["ok": false, "error": "BIOMETRY_UNAVAILABLE"])
            return
        }
        context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics,
                               localizedReason: "Enable Face ID for Jared's Scrolling / Activa Face ID para Jared's Scrolling") {
            [weak self] success, _ in
            guard let self = self else { return }
            if success {
                self.vaultSaveString(account: "faceid", value: "1")
                self.dispatch(requestId: requestId, payload: ["ok": true])
            } else {
                self.dispatch(requestId: requestId, payload: ["ok": false, "error": "BIOMETRY_FAILED"])
            }
        }
    }

    private func vaultUnlockFaceId(requestId: String) {
        guard vaultLoadString(account: "faceid") == "1" else {
            dispatch(requestId: requestId, payload: ["ok": false, "error": "FACEID_NOT_ENABLED"])
            return
        }
        let context = LAContext()
        var evalError: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &evalError) else {
            dispatch(requestId: requestId, payload: ["ok": false, "error": "BIOMETRY_UNAVAILABLE"])
            return
        }
        context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics,
                               localizedReason: "Sign in to Jared's Scrolling / Entra a Jared's Scrolling") {
            [weak self] success, error in
            guard let self = self else { return }
            if success {
                self.dispatch(requestId: requestId, payload: ["ok": true])
                return
            }
            if let laError = error as? LAError,
               laError.code == .userCancel || laError.code == .systemCancel {
                self.dispatch(requestId: requestId, payload: ["ok": false, "error": "BIOMETRY_CANCELLED"])
            } else {
                self.dispatch(requestId: requestId, payload: ["ok": false, "error": "BIOMETRY_FAILED"])
            }
        }
    }

    private func vaultSetRemembered(requestId: String, body: [String: Any]) {
        let username = (body["username"] as? String) ?? ""
        let password = (body["password"] as? String) ?? ""
        let auto = (body["auto"] as? Bool) ?? false
        vaultSaveJSON(account: "remembered",
                      value: ["username": username, "password": password, "auto": auto])
        dispatch(requestId: requestId, payload: ["ok": true])
    }

    private func vaultGetRemembered(requestId: String) {
        guard let remembered = vaultLoadJSON(account: "remembered"),
              let username = remembered["username"] as? String,
              let password = remembered["password"] as? String else {
            dispatch(requestId: requestId, payload: ["ok": false, "error": "NONE"])
            return
        }
        let auto = (remembered["auto"] as? Bool) ?? false
        dispatch(requestId: requestId, payload: [
            "ok": true,
            "username": username,
            "password": password,
            "auto": auto,
        ])
    }

    // MARK: - Editor de reels (v0.8, ReelEditor.swift)

    private var reelEditor: ReelEditorViewController?

    /// Presenta el editor a pantalla completa y despacha su resultado
    /// por el mismo __nativeDispatch que las demás acciones.
    private func openReelEditor(requestId: String, body: [String: Any]) {
        guard reelEditor == nil else {
            dispatch(requestId: requestId, payload: ["ok": false, "error": "EDITOR_BUSY"])
            return
        }
        let editor = ReelEditorViewController()
        editor.reelMode = (body["mode"] as? String) ?? "create"
        editor.reelTemplateId = body["templateId"] as? String
        editor.reelSoundFilePath = body["soundFilePath"] as? String
        editor.reelSoundTitle = body["soundTitle"] as? String
        editor.reelLocale = (body["locale"] as? String) ?? "es"
        editor.modalPresentationStyle = .fullScreen
        editor.onFinish = { [weak self] result in
            guard let self = self else { return }
            self.reelEditor = nil
            self.dispatch(requestId: requestId, payload: result)
        }
        reelEditor = editor
        present(editor, animated: true)
    }

    /// La capa web recupera el video/portada editados en base64 (los
    /// reels están topados a 25 MB, así que es viable). Solo se leen
    /// archivos dentro del temporal o de Caches de la app.
    /// v0.8: guarda bytes (base64) que trae la capa web en el
    /// directorio temporal y devuelve la ruta. Sirve para «usar
    /// sonido»: la web baja el reel origen de Drive y el editor
    /// nativo lo recibe como archivo local (soundFilePath). El
    /// nombre se sanea: sin rutas ni componentes ajenos.
    private func stashFile(requestId: String, body: [String: Any]) {
        guard let b64 = body["base64"] as? String, !b64.isEmpty,
              let data = Data(base64Encoded: b64) else {
            dispatch(requestId: requestId, payload: ["ok": false, "error": "NO_DATA"])
            return
        }
        let rawName = (body["name"] as? String) ?? "stash.bin"
        let safeName = rawName.components(separatedBy: CharacterSet(charactersIn: "/\\"))
            .last?.filter { $0.isLetter || $0.isNumber || $0 == "." || $0 == "-" || $0 == "_" } ?? "stash.bin"
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("js-stash-" + safeName)
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            do {
                try data.write(to: url, options: .atomic)
                self.dispatch(requestId: requestId, payload: ["ok": true, "path": url.path])
            } catch {
                self.dispatch(requestId: requestId, payload: ["ok": false, "error": "WRITE_FAILED"])
            }
        }
    }

    private func readEditedReel(requestId: String, body: [String: Any]) {
        guard let path = body["path"] as? String, !path.isEmpty else {
            dispatch(requestId: requestId, payload: ["ok": false, "error": "NO_PATH"])
            return
        }
        let url = URL(fileURLWithPath: path)
        let allowed = [FileManager.default.temporaryDirectory,
                       FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first]
            .compactMap { $0?.standardizedFileURL.path }
        let standardized = url.standardizedFileURL.path
        guard allowed.contains(where: { standardized.hasPrefix($0) }) else {
            dispatch(requestId: requestId, payload: ["ok": false, "error": "PATH_NOT_ALLOWED"])
            return
        }
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            guard let data = try? Data(contentsOf: url) else {
                self.dispatch(requestId: requestId, payload: ["ok": false, "error": "READ_FAILED"])
                return
            }
            self.dispatch(requestId: requestId, payload: ["ok": true, "base64": data.base64EncodedString()])
        }
    }

    // MARK: - Keychain (refresh token)

    private let keychainService = "com.erislandy.jaredsscrolling.googleauth"

    private func saveRefreshToken(_ token: String) {
        let base: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: "refresh_token",
        ]
        SecItemDelete(base as CFDictionary)
        var attrs = base
        attrs[kSecValueData as String] = Data(token.utf8)
        SecItemAdd(attrs as CFDictionary, nil)
    }

    private func loadRefreshToken() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: "refresh_token",
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private func deleteRefreshToken() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: "refresh_token",
        ]
        SecItemDelete(query as CFDictionary)
    }

    // MARK: - Utilidades

    private static func randomString(_ length: Int) -> String {
        let charset = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        var rng = SystemRandomNumberGenerator()
        return String((0..<length).map { _ in charset[Int(rng.next() % UInt64(charset.count))] })
    }

    private static func base64URL(_ data: Data) -> String {
        return data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private static func formEncode(_ s: String) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return s.addingPercentEncoding(withAllowedCharacters: allowed) ?? s
    }

    // MARK: - Navegación

    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.allow); return }
        let scheme = url.scheme?.lowercased() ?? ""
        if scheme == "file" || scheme == "about" || scheme == "data" {
            decisionHandler(.allow); return
        }
        if scheme == "tel" || scheme == "mailto" || scheme == "sms" {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
            decisionHandler(.cancel); return
        }
        if (scheme == "http" || scheme == "https"),
           navigationAction.targetFrame?.isMainFrame == true {
            present(WebModalViewController(url: url, title: "Jared's Scrolling"), animated: true)
            decisionHandler(.cancel); return
        }
        decisionHandler(.allow)
    }
}

/// Vista modal sencilla con barra «Done» para páginas externas.
class WebModalViewController: UIViewController, WKNavigationDelegate {

    private let url: URL
    private let navTitle: String
    private var webView: WKWebView!

    init(url: URL, title: String) {
        self.url = url
        self.navTitle = title
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) no usado") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = ViewController.ink

        let bar = UIView()
        bar.backgroundColor = ViewController.ink
        bar.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(bar)

        let titleLabel = UILabel()
        titleLabel.text = navTitle
        titleLabel.textColor = UIColor(red: 0.369, green: 0.918, blue: 0.831, alpha: 1) // menta
        titleLabel.font = UIFont.systemFont(ofSize: 16, weight: .semibold)
        titleLabel.translatesAutoresizingMaskIntoConstraints = false
        bar.addSubview(titleLabel)

        let done = UIButton(type: .system)
        done.setTitle("Done", for: .normal)
        done.setTitleColor(.white, for: .normal)
        done.titleLabel?.font = UIFont.systemFont(ofSize: 16, weight: .semibold)
        done.translatesAutoresizingMaskIntoConstraints = false
        done.addTarget(self, action: #selector(close), for: .touchUpInside)
        bar.addSubview(done)

        webView = WKWebView(frame: .zero)
        webView.navigationDelegate = self
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)

        NSLayoutConstraint.activate([
            bar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            bar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            bar.heightAnchor.constraint(equalToConstant: 48),
            titleLabel.centerYAnchor.constraint(equalTo: bar.centerYAnchor),
            titleLabel.leadingAnchor.constraint(equalTo: bar.leadingAnchor, constant: 16),
            done.centerYAnchor.constraint(equalTo: bar.centerYAnchor),
            done.trailingAnchor.constraint(equalTo: bar.trailingAnchor, constant: -16),
            webView.topAnchor.constraint(equalTo: bar.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])

        webView.load(URLRequest(url: url))
    }

    @objc private func close() { dismiss(animated: true) }
}

/// v0.9 — Streaming de video por rangos: WKURLSchemeHandler del
/// esquema personalizado «jsstream».
///
/// Los <video> de la capa web cargan jsstream://file/<fileId>
/// (drive.js solo entrega esa URL para medios kind == "video" y solo
/// cuando el WKUserScript inyectado fijó window.__JS_STREAM__). Por
/// cada petición:
///   1. Se pide un token de acceso válido al proveedor inyectado
///      (ViewController.streamAccessToken: caché + renovación con el
///      refresh token del Keychain). La petición queda ENCOLADA en su
///      estado hasta que el token llega; si no hay token, falla y el
///      <video> cae al camino Blob de la web.
///   2. GET a Drive /files/<id>?alt=media con Authorization: Bearer y
///      REENVIANDO la cabecera Range que traiga la petición del
///      WebView (si la trae).
///   3. Se responde al WKURLSchemeTask con un HTTPURLResponse que
///      conserva status (200/206), Content-Length, Content-Range,
///      Accept-Ranges: bytes y el Content-Type del origen, y los
///      datos se entregan con didReceive A MEDIDA que URLSession los
///      produce (streaming progresivo real: no se acumula el archivo
///      en memoria).
/// Hilo: TODO el estado y TODAS las llamadas a los scheme tasks
/// pasan por una cola serie propia; los delegados de URLSession y
/// las llamadas del WebView llegan desde hilos distintos. didStop
/// marca el estado, cancela la descarga y libera el estado: sin
/// fugas de tareas. LÍMITE HONESTO: que WebKit envíe Range en
/// peticiones de esquema personalizado depende de WebKit (no se
/// puede forzar desde aquí); si no la envía, Drive responde 200 y
/// el streaming sigue siendo progresivo en orden, sin seek por
/// rangos hasta que el iPhone lo ejercite.
final class JSStreamSchemeHandler: NSObject, WKURLSchemeHandler, URLSessionDataDelegate {

    static let scheme = "jsstream"

    /// Proveedor de token: (completion) -> Void; completion(nil) si
    /// no hay sesión posible.
    typealias TokenProvider = (@escaping (String?) -> Void) -> Void
    private let tokenProvider: TokenProvider

    private let queue = DispatchQueue(label: "com.erislandy.jaredsscrolling.jsstream")

    private final class State {
        let schemeTask: WKURLSchemeTask
        var dataTask: URLSessionDataTask?
        var stopped = false
        var responded = false
        init(_ schemeTask: WKURLSchemeTask) { self.schemeTask = schemeTask }
    }

    private var states: [String: State] = [:]
    private var keyBySchemeTask: [ObjectIdentifier: String] = [:]
    private var keyByDataTask: [ObjectIdentifier: String] = [:]

    private lazy var session: URLSession = {
        let cfg = URLSessionConfiguration.default
        /* Nada de caché: una respuesta 206 cacheada serviría rangos
         * equivocados a otra petición del mismo archivo. */
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        cfg.urlCache = nil
        return URLSession(configuration: cfg, delegate: self, delegateQueue: nil)
    }()

    init(tokenProvider: @escaping TokenProvider) {
        self.tokenProvider = tokenProvider
        super.init()
    }

    private static func isValidFileId(_ s: String) -> Bool {
        if s.isEmpty || s.count > 128 { return false }
        return s.allSatisfy { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" }
    }

    // MARK: - WKURLSchemeHandler

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url,
              url.host == "file",
              let fileId = url.pathComponents.last,
              JSStreamSchemeHandler.isValidFileId(fileId) else {
            urlSchemeTask.didFailWithError(NSError(
                domain: "JSStream", code: 400,
                userInfo: [NSLocalizedDescriptionKey: "BAD_STREAM_URL"]))
            return
        }
        /* La Range se lee AHORA, de la petición original del WebView:
         * es la que pide el reproductor al hacer seek. */
        let range = urlSchemeTask.request.value(forHTTPHeaderField: "Range")
        let key = UUID().uuidString
        let state = State(urlSchemeTask)
        queue.async { [weak self] in
            guard let self = self else { return }
            self.states[key] = state
            self.keyBySchemeTask[ObjectIdentifier(urlSchemeTask as AnyObject)] = key
        }
        tokenProvider { [weak self] token in
            guard let self = self else { return }
            self.queue.async {
                guard let state = self.states[key], !state.stopped else { return }
                guard let token = token else {
                    self.fail(key: key, code: 401, message: "NO_TOKEN")
                    return
                }
                var req = URLRequest(url: URL(
                    string: "https://www.googleapis.com/drive/v3/files/\(fileId)?alt=media")!)
                req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
                if let range = range, !range.isEmpty {
                    req.setValue(range, forHTTPHeaderField: "Range")
                }
                let dataTask = self.session.dataTask(with: req)
                state.dataTask = dataTask
                self.keyByDataTask[ObjectIdentifier(dataTask)] = key
                dataTask.resume()
            }
        }
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        queue.async { [weak self] in
            guard let self = self,
                  let key = self.keyBySchemeTask[ObjectIdentifier(urlSchemeTask as AnyObject)],
                  let state = self.states[key] else { return }
            state.stopped = true
            state.dataTask?.cancel()
            self.remove(key: key)
        }
    }

    // MARK: - URLSessionDataDelegate (todo se reenvía por la cola serie)

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask,
                    didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        queue.async { [weak self] in
            guard let self = self,
                  let key = self.keyByDataTask[ObjectIdentifier(dataTask)],
                  let state = self.states[key], !state.stopped,
                  let http = response as? HTTPURLResponse,
                  let taskURL = state.schemeTask.request.url else {
                completionHandler(.cancel)
                return
            }
            var headers: [String: String] = ["Accept-Ranges": "bytes"]
            headers["Content-Type"] = http.value(forHTTPHeaderField: "Content-Type") ?? "video/mp4"
            if let len = http.value(forHTTPHeaderField: "Content-Length") {
                headers["Content-Length"] = len
            } else if http.expectedContentLength >= 0 {
                headers["Content-Length"] = String(http.expectedContentLength)
            }
            if let cr = http.value(forHTTPHeaderField: "Content-Range") {
                headers["Content-Range"] = cr
            }
            guard let resp = HTTPURLResponse(url: taskURL, statusCode: http.statusCode,
                                             httpVersion: "HTTP/1.1", headerFields: headers) else {
                completionHandler(.cancel)
                return
            }
            state.responded = true
            state.schemeTask.didReceive(resp)
            completionHandler(.allow)
        }
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        queue.async { [weak self] in
            guard let self = self,
                  let key = self.keyByDataTask[ObjectIdentifier(dataTask)],
                  let state = self.states[key], !state.stopped, state.responded else { return }
            /* Streaming de verdad: cada trozo se entrega al WebView
             * en cuanto llega, sin acumular el archivo entero. */
            state.schemeTask.didReceive(data)
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        queue.async { [weak self] in
            guard let self = self,
                  let key = self.keyByDataTask[ObjectIdentifier(task)],
                  let state = self.states[key] else { return }
            let stopped = state.stopped
            self.remove(key: key)
            if stopped { return }
            if let error = error {
                state.schemeTask.didFailWithError(error)
            } else {
                state.schemeTask.didFinish()
            }
        }
    }

    // MARK: - Internos (siempre sobre `queue`)

    private func fail(key: String, code: Int, message: String) {
        guard let state = states[key], !state.stopped else {
            remove(key: key)
            return
        }
        state.stopped = true
        remove(key: key)
        state.schemeTask.didFailWithError(NSError(
            domain: "JSStream", code: code,
            userInfo: [NSLocalizedDescriptionKey: message]))
    }

    private func remove(key: String) {
        if let state = states[key] {
            keyBySchemeTask.removeValue(forKey: ObjectIdentifier(state.schemeTask as AnyObject))
            if let dt = state.dataTask {
                keyByDataTask.removeValue(forKey: ObjectIdentifier(dt))
            }
        }
        states.removeValue(forKey: key)
    }
}
