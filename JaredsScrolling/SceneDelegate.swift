import UIKit

/// Build 16 (reconstrucción) — Adopción del ciclo de vida por escenas
/// (UIScene), el mismo arreglo que Armas Meta MW4 v1.3.1.
///
/// iOS enlazado contra el SDK iphoneos27.2 mata al arrancar
/// (EXC_BREAKPOINT en
/// `___UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption_block_invoke`)
/// las apps que no declaran `UIApplicationSceneManifest` ni delegado de
/// escena. La ventana pasa a crearse aquí, con el mismo comportamiento
/// de siempre: el `ViewController` (WebView a pantalla completa) como
/// raíz.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene,
               willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = ViewController()
        window?.makeKeyAndVisible()
    }
}
