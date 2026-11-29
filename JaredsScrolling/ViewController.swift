import UIKit
import WebKit

/// Carcasa de «Jared's Scrolling»: un WKWebView a pantalla completa con la
/// aplicación web local (carpeta `web`) sobre el fondo oscuro de la marca.
///
/// Puente JS → nativo (window.webkit.messageHandlers.bridge):
///   bridge.postMessage({action:"open", url}) → abre el enlace fuera de la
///   app (p. ej. la ayuda de Google). Las navegaciones http(s) de marco
///   principal dentro del WebView se presentan en una vista modal con
///   botón «Done» para que el usuario nunca pierda el estado de la app.
///
/// El inicio de sesión real con Google (cuando el administrador complete
/// su configuración en Google Cloud) correrá en el navegador del sistema
/// vía ASWebAuthenticationSession, como exige Google; el esqueleto v0.1
/// funciona en modo demostración contra la capa MockDrive.
class ViewController: UIViewController, WKNavigationDelegate, WKScriptMessageHandler {

    private var webView: WKWebView!
    static let ink = UIColor(red: 0.043, green: 0.047, blue: 0.059, alpha: 1) // #0B0C0F

    override func loadView() {
        let container = UIView()
        container.backgroundColor = ViewController.ink
        view = container

        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        let content = WKUserContentController()
        content.add(self, name: "bridge")
        config.userContentController = content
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
        if action == "open", let s = body["url"] as? String, let url = URL(string: s) {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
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
