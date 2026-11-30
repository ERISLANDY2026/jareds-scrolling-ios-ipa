import UIKit
import AVFoundation
import PhotosUI
import Speech
import UniformTypeIdentifiers

// =====================================================================
//  Editor de reels nativo (v0.8) — AVFoundation, sin SwiftUI.
//
//  Presentado a pantalla completa por ViewController ante la acción
//  del puente `openReelEditor`. Al terminar llama a `onFinish` con el
//  payload del contrato (ver ViewController.swift).
//
//  Enfoque de composición (documentado):
//  - Se construye UNA AVMutableComposition (clips en orden, con trim
//    y velocidad vía scaleTimeRange; la reversa usa un pre-render).
//  - La imagen pasa por AVVideoComposition(asset:applyingCIFilters
//    WithHandler:): en el handler se aplica, por tiempo de
//    composición, el encuadre al formato (centrado, con rotar/voltear
//    por clip), el filtro elegido con su intensidad, los ajustes
//    manuales y el efecto de transición del tramo.
//  - Las transiciones se resuelven en el handler sobre el cuadro
//    disponible: fundido = oscurecer hasta negro y volver; disolvencia
//    = fundido cruzado aproximado vía negro con curva suave;
//    deslizamiento = desplazamiento horizontal del cuadro saliente /
//    entrante; zoom = escala progresiva. Es el enfoque de «composición
//    por tiempo con el handler» pedido en la especificación; una
//    disolvencia pixel a pixel entre dos pistas exigiría un
//    compositor personalizado (AVVideoCompositing), fuera de alcance.
//  - Textos, stickers, dibujo y subtítulos quemados viajan en la
//    exportación como capas de AVVideoCompositionCoreAnimationTool;
//    en la vista previa se muestran como vistas UIKit sobre el
//    reproductor, en las mismas posiciones normalizadas.
//  - Subtítulos automáticos: se exporta el audio de la composición a
//    un .m4a temporal y se transcribe con SFSpeechRecognizer
//    (SFSpeechURLRecognitionRequest) en el locale del payload.
//  - Reversa: pre-render con AVAssetReader/AVAssetWriter invirtiendo
//    el orden de los sample buffers de video y reasignando tiempos.
//    LÍMITE DOCUMENTADO: se aplica igual a clips de más de 30 s, pero
//    el pre-render guarda los buffers en memoria, así que en clips
//    largos puede consumir mucha RAM; por eso el editor avisa si el
//    clip supera 30 s (la reversa se aplica de todos modos).
// =====================================================================

// MARK: - Modelos

struct ReelClip {
    var id: String = UUID().uuidString
    var url: URL?                 // nil si es imagen fija
    var asset: AVAsset?           // nil si es imagen fija
    var image: UIImage?           // clip de imagen (plantillas/intro)
    var isImage: Bool { return image != nil }
    var sourceDuration: Double = 0
    var startSec: Double = 0      // trim in (segundos de origen)
    var endSec: Double = 0        // trim out
    var speed: Double = 1
    var reversed: Bool = false
    var reversedURL: URL? = nil
    var rotate90: Int = 0         // nº de giros de 90°
    var flipH: Bool = false
    var outputDuration: Double {
        if isImage { return 3.0 }
        return max(0.1, (endSec - startSec) / max(0.05, speed))
    }
}

struct ReelTextOverlay {
    var id: String = UUID().uuidString
    var text: String
    var isSticker: Bool = false
    var color: UIColor = .white
    var fontSize: CGFloat = 28
    var bold: Bool = true
    var center: CGPoint = CGPoint(x: 0.5, y: 0.5) // normalizado 0..1
    var startSec: Double = 0
    var endSec: Double = 9999
    var animation: String = "appear" // appear | slide | zoom
}

struct ReelStroke {
    var points: [CGPoint] = []    // normalizados 0..1
    var color: UIColor = .red
    var width: CGFloat = 4
}

struct ReelSubtitle: Equatable {
    var start: Double
    var end: Double
    var text: String
}

struct ReelAdjustments {
    var brightness: Float = 0     // -1..1
    var contrast: Float = 1       // 0..2
    var saturation: Float = 1     // 0..2
    var temperature: Float = 0    // -1..1 (cálido +)
    var tint: Float = 0           // -1..1
    var sharpness: Float = 0      // 0..1
    var vignette: Float = 0       // 0..1
}

struct ReelTemplate {
    var id: String
    var name: String
    var aspect: String            // 9:16 | 1:1 | 16:9
    var clipCount: Int            // huecos de clip de video
    var imageIntroSec: Double     // >0: primer hueco es imagen fija
    var transition: String
    var filterName: String
    var titleText: String?        // texto hueco de título
    var needsMusic: Bool
}

// MARK: - Vista de dibujo libre

final class ReelDrawView: UIView {
    var strokes: [ReelStroke] = []
    var current: ReelStroke?
    var drawingEnabled = false
    var strokeColor: UIColor = .red
    var strokeWidth: CGFloat = 4

    override func draw(_ rect: CGRect) {
        super.draw(rect)
        for s in strokes + (current.map { [$0] } ?? []) {
            guard s.points.count > 1 else { continue }
            let path = UIBezierPath()
            path.lineWidth = s.width
            path.lineCapStyle = .round
            path.lineJoinStyle = .round
            for (i, p) in s.points.enumerated() {
                let pt = CGPoint(x: p.x * bounds.width, y: p.y * bounds.height)
                if i == 0 { path.move(to: pt) } else { path.addLine(to: pt) }
            }
            s.color.setStroke()
            path.stroke()
        }
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard drawingEnabled, let t = touches.first else { return }
        let p = t.location(in: self)
        current = ReelStroke(points: [CGPoint(x: p.x / max(1, bounds.width),
                                              y: p.y / max(1, bounds.height))],
                             color: strokeColor, width: strokeWidth)
    }
    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard drawingEnabled, let t = touches.first, current != nil else { return }
        let p = t.location(in: self)
        current?.points.append(CGPoint(x: p.x / max(1, bounds.width),
                                       y: p.y / max(1, bounds.height)))
        setNeedsDisplay()
    }
    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
        guard drawingEnabled, let c = current else { return }
        if c.points.count > 1 { strokes.append(c) }
        current = nil
        setNeedsDisplay()
    }
}

// MARK: - Lista editable de subtítulos

final class ReelSubtitleListViewController: UITableViewController {
    var subtitles: [ReelSubtitle] = []
    var onChange: (([ReelSubtitle]) -> Void)?

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Subtítulos / Subtitles"
        tableView.register(UITableViewCell.self, forCellReuseIdentifier: "sub")
        navigationItem.rightBarButtonItem = UIBarButtonItem(
            barButtonSystemItem: .done, target: self, action: #selector(close))
    }
    @objc private func close() { dismiss(animated: true) }
    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        return subtitles.count
    }
    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "sub", for: indexPath)
        let s = subtitles[indexPath.row]
        cell.textLabel?.numberOfLines = 0
        cell.textLabel?.text = String(format: "%.1f–%.1f s  %@", s.start, s.end, s.text)
        return cell
    }
    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        let s = subtitles[indexPath.row]
        let alert = UIAlertController(title: "Editar / Edit", message: nil, preferredStyle: .alert)
        alert.addTextField { tf in tf.text = s.text }
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak self] _ in
            guard let self = self else { return }
            let newText = alert.textFields?.first?.text ?? s.text
            self.subtitles[indexPath.row] = ReelSubtitle(start: s.start, end: s.end, text: newText)
            self.tableView.reloadData()
            self.onChange?(self.subtitles)
        })
        alert.addAction(UIAlertAction(title: "Cancelar / Cancel", style: .cancel))
        present(alert, animated: true)
    }
}

// MARK: - Editor principal

final class ReelEditorViewController: UIViewController,
    PHPickerViewControllerDelegate, UIDocumentPickerDelegate,
    AVAudioRecorderDelegate {

    // Entrada del puente (la fija ViewController).
    var reelMode: String = "create"          // create | template | reel
    var reelTemplateId: String?
    var reelSoundFilePath: String?
    var reelSoundTitle: String?
    var reelLocale: String = "es"
    var onFinish: (([String: Any]) -> Void)?

    // Estado del proyecto.
    private var clips: [ReelClip] = []
    private var selectedClip = 0
    private var aspect: String = "9:16"
    private var transitionKind: String = "none" // none|fade|dissolve|slide|zoom
    private let transitionDuration = 0.5
    private var filterName: String = "Original"
    private var filterIntensity: Float = 1
    private var adjustments = ReelAdjustments()
    private var overlays: [ReelTextOverlay] = []
    private var subtitles: [ReelSubtitle] = []
    private var appliedTemplateId: String?

    // Audio.
    private var originalVolume: Float = 1
    private var musicURL: URL?
    private var musicTitle: String?
    private var musicKind: String = "none"   // library|user|reel (del payload)
    private var musicVolume: Float = 0.8
    private var voiceURL: URL?
    private var voiceVolume: Float = 1
    private var voiceEffect: String = "normal" // normal|high|low
    private var voiceRecorder: AVAudioRecorder?
    private var isRecordingVoice = false

    private var coverImage: UIImage?
    private var finished = false

    // UI.
    private let player = AVPlayer()
    private var playerLayer: AVPlayerLayer!
    private var previewView: UIView!
    private var overlayView: UIView!
    private var drawView: ReelDrawView!
    private var timelineStack: UIStackView!
    private var timelineScroll: UIScrollView!
    private var statusLabel: UILabel!
    private var playheadLabel: UILabel!
    private var panelStack: UIStackView!
    private var timeObserver: Any?
    private var pickerPurpose = "video" // video | imageClip | cover

    private var isES: Bool { return reelLocale != "en" }
    private func t(_ es: String, _ en: String) -> String { return isES ? es : en }

    private var renderSize: CGSize {
        switch aspect {
        case "1:1": return CGSize(width: 1080, height: 1080)
        case "16:9": return CGSize(width: 1920, height: 1080)
        default: return CGSize(width: 1080, height: 1920)
        }
    }
    private var totalDuration: Double { return clips.reduce(0) { $0 + $1.outputDuration } }

    // MARK: Plantillas (JSON incluido en el código)

    private static let templatesJSON = """
    [
      {"id":"rapida3","name":"Rápida 3 clips","aspect":"9:16","clipCount":3,
       "imageIntroSec":0,"transition":"dissolve","filterName":"Vívido",
       "titleText":null,"needsMusic":true},
      {"id":"retrato","name":"Retrato","aspect":"9:16","clipCount":1,
       "imageIntroSec":0,"transition":"fade","filterName":"Cine",
       "titleText":"Título / Title","needsMusic":false},
      {"id":"collage","name":"Collage portada","aspect":"9:16","clipCount":2,
       "imageIntroSec":2,"transition":"slide","filterName":"Original",
       "titleText":null,"needsMusic":true}
    ]
    """

    private func loadTemplates() -> [ReelTemplate] {
        guard let data = ReelEditorViewController.templatesJSON.data(using: .utf8),
              let arr = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else { return [] }
        return arr.compactMap { d in
            guard let id = d["id"] as? String, let name = d["name"] as? String else { return nil }
            return ReelTemplate(
                id: id, name: name,
                aspect: (d["aspect"] as? String) ?? "9:16",
                clipCount: (d["clipCount"] as? NSNumber)?.intValue ?? 1,
                imageIntroSec: (d["imageIntroSec"] as? NSNumber)?.doubleValue ?? 0,
                transition: (d["transition"] as? String) ?? "none",
                filterName: (d["filterName"] as? String) ?? "Original",
                titleText: d["titleText"] as? String,
                needsMusic: (d["needsMusic"] as? Bool) ?? false)
        }
    }

    private func applyTemplate(_ tpl: ReelTemplate) {
        appliedTemplateId = tpl.id
        aspect = tpl.aspect
        transitionKind = tpl.transition
        filterName = tpl.filterName
        if let title = tpl.titleText {
            overlays.append(ReelTextOverlay(text: title, fontSize: 40,
                                            center: CGPoint(x: 0.5, y: 0.18)))
        }
        setStatus(t("Plantilla aplicada: ", "Template applied: ") + tpl.name)
    }

    // MARK: - Ciclo de vida

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.043, green: 0.047, blue: 0.059, alpha: 1)
        buildUI()
        if let path = reelSoundFilePath {
            musicURL = URL(fileURLWithPath: path)
            musicTitle = reelSoundTitle ?? t("Sonido del reel", "Reel sound")
            musicKind = "reel"
        }
        if reelMode == "template", let tid = reelTemplateId,
           let tpl = loadTemplates().first(where: { $0.id == tid }) {
            applyTemplate(tpl)
        }
        refreshTimeline()
        refreshOverlays()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        playerLayer?.frame = previewView.bounds
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        player.pause()
        if let obs = timeObserver { player.removeTimeObserver(obs); timeObserver = nil }
    }

    private func finish(_ payload: [String: Any]) {
        guard !finished else { return }
        finished = true
        let cb = onFinish
        dismiss(animated: true) { cb?(payload) }
    }

    @objc private func cancelTapped() {
        finish(["ok": false, "error": "CANCELLED"])
    }

    private func setStatus(_ s: String) {
        DispatchQueue.main.async { [weak self] in self?.statusLabel?.text = s }
    }

    // MARK: - Construcción de la UI

    private func buildUI() {
        // Barra superior.
        let topBar = UIView()
        topBar.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(topBar)
        let cancelBtn = makeButton(t("Cancelar", "Cancel"), action: #selector(cancelTapped))
        let titleLbl = UILabel()
        titleLbl.text = t("Editor de reels", "Reel editor")
        titleLbl.textColor = .white
        titleLbl.font = UIFont.systemFont(ofSize: 17, weight: .bold)
        let exportBtn = makeButton(t("Exportar", "Export"), action: #selector(exportTapped))
        exportBtn.setTitleColor(UIColor(red: 0.369, green: 0.918, blue: 0.831, alpha: 1), for: .normal)
        for v in [cancelBtn, titleLbl, exportBtn] {
            v.translatesAutoresizingMaskIntoConstraints = false
            topBar.addSubview(v)
        }

        // Vista previa.
        previewView = UIView()
        previewView.backgroundColor = .black
        previewView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(previewView)
        playerLayer = AVPlayerLayer(player: player)
        playerLayer.videoGravity = .resizeAspect
        previewView.layer.addSublayer(playerLayer)
        overlayView = UIView()
        overlayView.translatesAutoresizingMaskIntoConstraints = false
        previewView.addSubview(overlayView)
        drawView = ReelDrawView()
        drawView.backgroundColor = .clear
        drawView.isUserInteractionEnabled = false // solo intercepta al dibujar
        drawView.translatesAutoresizingMaskIntoConstraints = false
        previewView.addSubview(drawView)
        let tapPlay = UITapGestureRecognizer(target: self, action: #selector(togglePlay))
        previewView.addGestureRecognizer(tapPlay)

        playheadLabel = UILabel()
        playheadLabel.textColor = .white
        playheadLabel.font = UIFont.monospacedDigitSystemFont(ofSize: 12, weight: .regular)
        playheadLabel.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(playheadLabel)

        // Línea de tiempo.
        timelineScroll = UIScrollView()
        timelineScroll.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(timelineScroll)
        timelineStack = UIStackView()
        timelineStack.axis = .horizontal
        timelineStack.spacing = 6
        timelineStack.translatesAutoresizingMaskIntoConstraints = false
        timelineScroll.addSubview(timelineStack)

        // Barra de herramientas (desplazable).
        let toolsScroll = UIScrollView()
        toolsScroll.translatesAutoresizingMaskIntoConstraints = false
        toolsScroll.showsHorizontalScrollIndicator = false
        view.addSubview(toolsScroll)
        let tools = UIStackView()
        tools.axis = .horizontal
        tools.spacing = 8
        tools.translatesAutoresizingMaskIntoConstraints = false
        toolsScroll.addSubview(tools)
        let toolDefs: [(String, Selector)] = [
            (t("+ Video", "+ Video"), #selector(pickVideo)),
            (t("+ Imagen", "+ Image"), #selector(pickImageClip)),
            (t("Recortar", "Trim"), #selector(showTrimPanel)),
            (t("Dividir", "Split"), #selector(splitTapped)),
            ("◀", #selector(moveLeft)), ("▶", #selector(moveRight)),
            (t("Borrar clip", "Delete"), #selector(deleteClipTapped)),
            (t("Velocidad", "Speed"), #selector(showSpeedPanel)),
            (t("Reversa", "Reverse"), #selector(reverseTapped)),
            (t("Girar", "Rotate"), #selector(rotateTapped)),
            (t("Voltear", "Flip"), #selector(flipTapped)),
            (t("Formato", "Format"), #selector(showFormatPanel)),
            (t("Filtros", "Filters"), #selector(showFilterPanel)),
            (t("Ajustes", "Adjust"), #selector(showAdjustPanel)),
            (t("Transición", "Transition"), #selector(showTransitionPanel)),
            (t("Texto", "Text"), #selector(addTextTapped)),
            (t("Sticker", "Sticker"), #selector(showStickers)),
            (t("Dibujo", "Draw"), #selector(toggleDraw)),
            (t("Deshacer trazo", "Undo stroke"), #selector(undoStroke)),
            (t("Portada", "Cover"), #selector(showCoverPanel)),
            (t("Sonido", "Sound"), #selector(showSoundPanel)),
            (t("Plantillas", "Templates"), #selector(showTemplates)),
            (t("Subtítulos", "Subtitles"), #selector(subtitlesTapped)),
        ]
        for (label, sel) in toolDefs {
            let b = makeButton(label, action: sel)
            b.backgroundColor = UIColor(white: 1, alpha: 0.12)
            b.layer.cornerRadius = 8
            b.contentEdgeInsets = UIEdgeInsets(top: 6, left: 10, bottom: 6, right: 10)
            tools.addArrangedSubview(b)
        }

        // Panel contextual (trim, filtros, ajustes…).
        let panelScroll = UIScrollView()
        panelScroll.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(panelScroll)
        panelStack = UIStackView()
        panelStack.axis = .vertical
        panelStack.spacing = 8
        panelStack.translatesAutoresizingMaskIntoConstraints = false
        panelScroll.addSubview(panelStack)

        statusLabel = UILabel()
        statusLabel.textColor = UIColor(white: 1, alpha: 0.75)
        statusLabel.font = UIFont.systemFont(ofSize: 12)
        statusLabel.numberOfLines = 2
        statusLabel.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(statusLabel)

        NSLayoutConstraint.activate([
            topBar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            topBar.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 8),
            topBar.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -8),
            topBar.heightAnchor.constraint(equalToConstant: 44),
            cancelBtn.leadingAnchor.constraint(equalTo: topBar.leadingAnchor),
            cancelBtn.centerYAnchor.constraint(equalTo: topBar.centerYAnchor),
            titleLbl.centerXAnchor.constraint(equalTo: topBar.centerXAnchor),
            titleLbl.centerYAnchor.constraint(equalTo: topBar.centerYAnchor),
            exportBtn.trailingAnchor.constraint(equalTo: topBar.trailingAnchor),
            exportBtn.centerYAnchor.constraint(equalTo: topBar.centerYAnchor),

            previewView.topAnchor.constraint(equalTo: topBar.bottomAnchor, constant: 4),
            previewView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            previewView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            previewView.heightAnchor.constraint(equalTo: view.heightAnchor, multiplier: 0.36),
            overlayView.topAnchor.constraint(equalTo: previewView.topAnchor),
            overlayView.bottomAnchor.constraint(equalTo: previewView.bottomAnchor),
            overlayView.leadingAnchor.constraint(equalTo: previewView.leadingAnchor),
            overlayView.trailingAnchor.constraint(equalTo: previewView.trailingAnchor),
            drawView.topAnchor.constraint(equalTo: previewView.topAnchor),
            drawView.bottomAnchor.constraint(equalTo: previewView.bottomAnchor),
            drawView.leadingAnchor.constraint(equalTo: previewView.leadingAnchor),
            drawView.trailingAnchor.constraint(equalTo: previewView.trailingAnchor),

            playheadLabel.topAnchor.constraint(equalTo: previewView.bottomAnchor, constant: 2),
            playheadLabel.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
            timelineScroll.topAnchor.constraint(equalTo: playheadLabel.bottomAnchor, constant: 2),
            timelineScroll.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 8),
            timelineScroll.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -8),
            timelineScroll.heightAnchor.constraint(equalToConstant: 62),
            timelineStack.topAnchor.constraint(equalTo: timelineScroll.topAnchor),
            timelineStack.bottomAnchor.constraint(equalTo: timelineScroll.bottomAnchor),
            timelineStack.leadingAnchor.constraint(equalTo: timelineScroll.leadingAnchor),
            timelineStack.trailingAnchor.constraint(equalTo: timelineScroll.trailingAnchor),
            timelineStack.heightAnchor.constraint(equalToConstant: 62),

            toolsScroll.topAnchor.constraint(equalTo: timelineScroll.bottomAnchor, constant: 6),
            toolsScroll.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 8),
            toolsScroll.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -8),
            toolsScroll.heightAnchor.constraint(equalToConstant: 40),
            tools.topAnchor.constraint(equalTo: toolsScroll.topAnchor),
            tools.bottomAnchor.constraint(equalTo: toolsScroll.bottomAnchor),
            tools.leadingAnchor.constraint(equalTo: toolsScroll.leadingAnchor),
            tools.trailingAnchor.constraint(equalTo: toolsScroll.trailingAnchor),

            panelScroll.topAnchor.constraint(equalTo: toolsScroll.bottomAnchor, constant: 6),
            panelScroll.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
            panelScroll.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),
            panelScroll.bottomAnchor.constraint(equalTo: statusLabel.topAnchor, constant: -4),
            panelStack.topAnchor.constraint(equalTo: panelScroll.topAnchor),
            panelStack.leadingAnchor.constraint(equalTo: panelScroll.leadingAnchor),
            panelStack.trailingAnchor.constraint(equalTo: panelScroll.trailingAnchor),
            panelStack.widthAnchor.constraint(equalTo: panelScroll.widthAnchor),

            statusLabel.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
            statusLabel.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),
            statusLabel.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -4),
        ])

        timeObserver = player.addPeriodicTimeObserver(
            forInterval: CMTime(seconds: 0.2, preferredTimescale: 600), queue: .main) { [weak self] time in
            guard let self = self else { return }
            let cur = CMTimeGetSeconds(time)
            self.playheadLabel.text = String(format: "%.1f / %.1f s", cur, self.totalDuration)
            self.refreshOverlayVisibility(at: cur)
        }
    }

    private func makeButton(_ title: String, action: Selector) -> UIButton {
        let b = UIButton(type: .system)
        b.setTitle(title, for: .normal)
        b.setTitleColor(.white, for: .normal)
        b.titleLabel?.font = UIFont.systemFont(ofSize: 14, weight: .semibold)
        b.addTarget(self, action: action, for: .touchUpInside)
        return b
    }

    private func clearPanel() {
        for v in panelStack.arrangedSubviews {
            panelStack.removeArrangedSubview(v)
            v.removeFromSuperview()
        }
    }

    private func panelLabel(_ s: String) -> UILabel {
        let l = UILabel()
        l.text = s
        l.textColor = .white
        l.font = UIFont.systemFont(ofSize: 14, weight: .semibold)
        return l
    }

    private func panelSlider(value: Float, min: Float, max: Float, action: Selector) -> UISlider {
        let s = UISlider()
        s.minimumValue = min
        s.maximumValue = max
        s.value = value
        s.addTarget(self, action: action, for: .valueChanged)
        return s
    }

    @objc private func togglePlay() {
        if player.rate > 0 { player.pause() } else { player.play() }
    }

    // MARK: - Importación (PHPicker / documentos)

    @objc private func pickVideo() {
        pickerPurpose = "video"
        var cfg = PHPickerConfiguration()
        cfg.filter = .videos
        cfg.selectionLimit = 0
        let picker = PHPickerViewController(configuration: cfg)
        picker.delegate = self
        present(picker, animated: true)
    }

    @objc private func pickImageClip() {
        pickerPurpose = "imageClip"
        var cfg = PHPickerConfiguration()
        cfg.filter = .images
        cfg.selectionLimit = 0
        let picker = PHPickerViewController(configuration: cfg)
        picker.delegate = self
        present(picker, animated: true)
    }

    private func pickCoverImage() {
        pickerPurpose = "cover"
        var cfg = PHPickerConfiguration()
        cfg.filter = .images
        cfg.selectionLimit = 1
        let picker = PHPickerViewController(configuration: cfg)
        picker.delegate = self
        present(picker, animated: true)
    }

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard !results.isEmpty else { return }
        if pickerPurpose == "cover" {
            if let provider = results.first?.itemProvider,
               provider.canLoadObject(ofClass: UIImage.self) {
                provider.loadObject(ofClass: UIImage.self) { [weak self] obj, _ in
                    if let img = obj as? UIImage {
                        DispatchQueue.main.async {
                            self?.coverImage = img
                            self?.setStatus(self?.t("Portada fijada desde imagen.", "Cover set from image.") ?? "")
                        }
                    }
                }
            }
            return
        }
        for result in results {
            let provider = result.itemProvider
            if pickerPurpose == "video",
               provider.hasItemConformingToTypeIdentifier(UTType.movie.identifier) {
                provider.loadFileRepresentation(forTypeIdentifier: UTType.movie.identifier) { [weak self] url, _ in
                    guard let self = self, let url = url else { return }
                    let dest = FileManager.default.temporaryDirectory
                        .appendingPathComponent("reel-src-\(UUID().uuidString).mov")
                    try? FileManager.default.removeItem(at: dest)
                    do {
                        try FileManager.default.copyItem(at: url, to: dest)
                        let asset = AVAsset(url: dest)
                        let dur = CMTimeGetSeconds(asset.duration)
                        var clip = ReelClip()
                        clip.url = dest
                        clip.asset = asset
                        clip.sourceDuration = dur
                        clip.startSec = 0
                        clip.endSec = dur
                        DispatchQueue.main.async {
                            self.clips.append(clip)
                            self.selectedClip = self.clips.count - 1
                            self.refreshTimeline()
                            self.rebuildPreview()
                        }
                    } catch {
                        self.setStatus(self.t("No se pudo importar un video.", "A video could not be imported."))
                    }
                }
            } else if provider.canLoadObject(ofClass: UIImage.self) {
                provider.loadObject(ofClass: UIImage.self) { [weak self] obj, _ in
                    guard let self = self, let img = obj as? UIImage else { return }
                    var clip = ReelClip()
                    clip.image = img
                    clip.sourceDuration = 3
                    clip.startSec = 0
                    clip.endSec = 3
                    DispatchQueue.main.async {
                        self.clips.append(clip)
                        self.selectedClip = self.clips.count - 1
                        self.refreshTimeline()
                        self.rebuildPreview()
                    }
                }
            }
        }
    }

    // MARK: - Línea de tiempo

    private func refreshTimeline() {
        for v in timelineStack.arrangedSubviews {
            timelineStack.removeArrangedSubview(v)
            v.removeFromSuperview()
        }
        for (i, clip) in clips.enumerated() {
            let btn = UIButton(type: .custom)
            btn.tag = i
            btn.frame = CGRect(x: 0, y: 0, width: 84, height: 62)
            btn.layer.cornerRadius = 8
            btn.clipsToBounds = true
            btn.layer.borderWidth = (i == selectedClip) ? 3 : 1
            btn.layer.borderColor = (i == selectedClip)
                ? UIColor(red: 0.369, green: 0.918, blue: 0.831, alpha: 1).cgColor
                : UIColor(white: 1, alpha: 0.3).cgColor
            btn.widthAnchor.constraint(equalToConstant: 84).isActive = true
            btn.heightAnchor.constraint(equalToConstant: 62).isActive = true
            btn.addTarget(self, action: #selector(timelineClipTapped(_:)), for: .touchUpInside)
            let label = UILabel(frame: btn.bounds)
            label.textColor = .white
            label.font = UIFont.systemFont(ofSize: 10, weight: .bold)
            label.textAlignment = .center
            label.numberOfLines = 2
            label.text = String(format: "%d · %.1fs", i + 1, clip.outputDuration)
            label.backgroundColor = UIColor(white: 0, alpha: 0.35)
            if let img = clip.image {
                btn.setBackgroundImage(img, for: .normal)
                btn.addSubview(label)
            } else if let asset = clip.asset {
                btn.addSubview(label)
                let gen = AVAssetImageGenerator(asset: asset)
                gen.appliesPreferredTrackTransform = true
                gen.maximumSize = CGSize(width: 168, height: 124)
                let time = CMTime(seconds: min(clip.startSec + 0.1, max(0, clip.endSec - 0.05)),
                                  preferredTimescale: 600)
                gen.generateCGImagesAsynchronously(forTimes: [NSValue(time: time)]) { _, cg, _, _, _ in
                    if let cg = cg {
                        DispatchQueue.main.async { btn.setBackgroundImage(UIImage(cgImage: cg), for: .normal) }
                    }
                }
            }
            timelineStack.addArrangedSubview(btn)
        }
        updatePlayheadLabel()
    }

    private func updatePlayheadLabel() {
        playheadLabel?.text = String(format: "%.1f / %.1f s",
                                     CMTimeGetSeconds(player.currentTime()), totalDuration)
    }

    @objc private func timelineClipTapped(_ sender: UIButton) {
        selectedClip = sender.tag
        refreshTimeline()
    }

    private func selectedClipRef() -> ReelClip? {
        guard clips.indices.contains(selectedClip) else { return nil }
        return clips[selectedClip]
    }

    // MARK: - Operaciones de clip

    @objc private func deleteClipTapped() {
        guard clips.indices.contains(selectedClip) else { return }
        clips.remove(at: selectedClip)
        selectedClip = max(0, min(selectedClip, clips.count - 1))
        refreshTimeline()
        rebuildPreview()
    }

    @objc private func moveLeft() {
        guard selectedClip > 0 else { return }
        clips.swapAt(selectedClip, selectedClip - 1)
        selectedClip -= 1
        refreshTimeline()
        rebuildPreview()
    }

    @objc private func moveRight() {
        guard selectedClip < clips.count - 1 else { return }
        clips.swapAt(selectedClip, selectedClip + 1)
        selectedClip += 1
        refreshTimeline()
        rebuildPreview()
    }

    /// Divide el clip seleccionado en el cabezal de reproducción.
    @objc private func splitTapped() {
        guard let clip = selectedClipRef(), !clip.isImage, let asset = clip.asset, let url = clip.url else { return }
        var offset = 0.0
        for c in clips[..<selectedClip] { offset += c.outputDuration }
        let playhead = CMTimeGetSeconds(player.currentTime())
        let local = (playhead - offset) * clip.speed + clip.startSec
        guard local > clip.startSec + 0.1, local < clip.endSec - 0.1 else {
            setStatus(t("Mueve el cabezal dentro del clip para dividir.",
                        "Move the playhead inside the clip to split."))
            return
        }
        var first = clip
        first.endSec = local
        var second = clip
        second.id = UUID().uuidString
        second.startSec = local
        _ = asset
        clips[selectedClip] = first
        clips.insert(second, at: selectedClip + 1)
        selectedClip += 1
        refreshTimeline()
        rebuildPreview()
    }

    @objc private func rotateTapped() {
        guard clips.indices.contains(selectedClip) else { return }
        clips[selectedClip].rotate90 = (clips[selectedClip].rotate90 + 1) % 4
        rebuildPreview()
    }

    @objc private func flipTapped() {
        guard clips.indices.contains(selectedClip) else { return }
        clips[selectedClip].flipH.toggle()
        rebuildPreview()
    }

    // Panel TRIM: dos deslizadores (inicio / fin) sobre el clip elegido.
    private var trimStartSlider: UISlider?
    private var trimEndSlider: UISlider?
    @objc private func showTrimPanel() {
        clearPanel()
        guard let clip = selectedClipRef(), !clip.isImage else {
            panelStack.addArrangedSubview(panelLabel(t("Elige un clip de video para recortar.",
                                                       "Pick a video clip to trim.")))
            return
        }
        panelStack.addArrangedSubview(panelLabel(
            String(format: t("Recortar clip %d (origen %.1fs)", "Trim clip %d (source %.1fs)"),
                   selectedClip + 1, clip.sourceDuration)))
        let s = panelSlider(value: Float(clip.startSec), min: 0, max: Float(clip.sourceDuration),
                            action: #selector(trimStartChanged))
        let e = panelSlider(value: Float(clip.endSec), min: 0, max: Float(clip.sourceDuration),
                            action: #selector(trimEndChanged))
        trimStartSlider = s
        trimEndSlider = e
        panelStack.addArrangedSubview(panelLabel(t("Inicio", "Start")))
        panelStack.addArrangedSubview(s)
        panelStack.addArrangedSubview(panelLabel(t("Fin", "End")))
        panelStack.addArrangedSubview(e)
    }
    @objc private func trimStartChanged(_ s: UISlider) {
        guard clips.indices.contains(selectedClip) else { return }
        clips[selectedClip].startSec = min(Double(s.value),
                                           clips[selectedClip].endSec - 0.1)
        refreshTimeline()
        rebuildPreview()
    }
    @objc private func trimEndChanged(_ s: UISlider) {
        guard clips.indices.contains(selectedClip) else { return }
        clips[selectedClip].endSec = max(Double(s.value),
                                         clips[selectedClip].startSec + 0.1)
        refreshTimeline()
        rebuildPreview()
    }

    // Panel VELOCIDAD.
    @objc private func showSpeedPanel() {
        clearPanel()
        panelStack.addArrangedSubview(panelLabel(t("Velocidad del clip", "Clip speed")))
        let row = UIStackView()
        row.axis = .horizontal
        row.spacing = 8
        for v in [0.25, 0.5, 1.0, 2.0, 4.0] {
            let b = makeButton(v == 1 ? "1×" : "\(v)×", action: #selector(speedChosen(_:)))
            b.tag = Int(v * 100)
            b.backgroundColor = UIColor(white: 1, alpha: 0.12)
            b.layer.cornerRadius = 8
            row.addArrangedSubview(b)
        }
        panelStack.addArrangedSubview(row)
    }
    @objc private func speedChosen(_ sender: UIButton) {
        guard clips.indices.contains(selectedClip) else { return }
        clips[selectedClip].speed = Double(sender.tag) / 100.0
        refreshTimeline()
        rebuildPreview()
    }

    // Panel FORMATO.
    @objc private func showFormatPanel() {
        clearPanel()
        panelStack.addArrangedSubview(panelLabel(t("Formato del reel", "Reel format")))
        let seg = UISegmentedControl(items: ["9:16", "1:1", "16:9"])
        seg.selectedSegmentIndex = ["9:16", "1:1", "16:9"].firstIndex(of: aspect) ?? 0
        seg.addTarget(self, action: #selector(formatChanged(_:)), for: .valueChanged)
        panelStack.addArrangedSubview(seg)
    }
    @objc private func formatChanged(_ seg: UISegmentedControl) {
        aspect = ["9:16", "1:1", "16:9"][seg.selectedSegmentIndex]
        rebuildPreview()
    }

    // MARK: - Filtros y ajustes

    static let filterNames = ["Original", "Noir", "Vívido", "Cálido", "Frío", "Cine",
                              "Desvanecido", "Cromo", "Instantánea", "Proceso", "Tonal", "Mono"]

    @objc private func showFilterPanel() {
        clearPanel()
        panelStack.addArrangedSubview(panelLabel(t("Filtros", "Filters")))
        let scroll = UIScrollView()
        scroll.heightAnchor.constraint(equalToConstant: 40).isActive = true
        let row = UIStackView()
        row.axis = .horizontal
        row.spacing = 8
        row.translatesAutoresizingMaskIntoConstraints = false
        scroll.addSubview(row)
        for name in ReelEditorViewController.filterNames {
            let b = makeButton(name, action: #selector(filterChosen(_:)))
            b.backgroundColor = (name == filterName)
                ? UIColor(red: 0.369, green: 0.918, blue: 0.831, alpha: 0.35)
                : UIColor(white: 1, alpha: 0.12)
            b.layer.cornerRadius = 8
            b.contentEdgeInsets = UIEdgeInsets(top: 6, left: 10, bottom: 6, right: 10)
            row.addArrangedSubview(b)
        }
        panelStack.addArrangedSubview(scroll)
        NSLayoutConstraint.activate([
            row.topAnchor.constraint(equalTo: scroll.topAnchor),
            row.bottomAnchor.constraint(equalTo: scroll.bottomAnchor),
            row.leadingAnchor.constraint(equalTo: scroll.leadingAnchor),
            row.trailingAnchor.constraint(equalTo: scroll.trailingAnchor),
        ])
        panelStack.addArrangedSubview(panelLabel(t("Intensidad", "Intensity")))
        panelStack.addArrangedSubview(panelSlider(value: filterIntensity, min: 0, max: 1,
                                                  action: #selector(filterIntensityChanged)))
    }
    @objc private func filterChosen(_ sender: UIButton) {
        filterName = sender.title(for: .normal) ?? "Original"
        showFilterPanel()
        rebuildPreview()
    }
    @objc private func filterIntensityChanged(_ s: UISlider) {
        filterIntensity = s.value
        rebuildPreview()
    }

    @objc private func showAdjustPanel() {
        clearPanel()
        panelStack.addArrangedSubview(panelLabel(t("Ajustes", "Adjustments")))
        let defs: [(String, Float, Float, Float, Selector)] = [
            (t("Brillo", "Brightness"), adjustments.brightness, -1, 1, #selector(adjBrightness)),
            (t("Contraste", "Contrast"), adjustments.contrast, 0, 2, #selector(adjContrast)),
            (t("Saturación", "Saturation"), adjustments.saturation, 0, 2, #selector(adjSaturation)),
            (t("Temperatura", "Temperature"), adjustments.temperature, -1, 1, #selector(adjTemperature)),
            (t("Tinte", "Tint"), adjustments.tint, -1, 1, #selector(adjTint)),
            (t("Nitidez", "Sharpness"), adjustments.sharpness, 0, 1, #selector(adjSharpness)),
            (t("Viñeta", "Vignette"), adjustments.vignette, 0, 1, #selector(adjVignette)),
        ]
        for (name, value, lo, hi, sel) in defs {
            panelStack.addArrangedSubview(panelLabel(name))
            panelStack.addArrangedSubview(panelSlider(value: value, min: lo, max: hi, action: sel))
        }
    }
    @objc private func adjBrightness(_ s: UISlider) { adjustments.brightness = s.value; rebuildPreview() }
    @objc private func adjContrast(_ s: UISlider) { adjustments.contrast = s.value; rebuildPreview() }
    @objc private func adjSaturation(_ s: UISlider) { adjustments.saturation = s.value; rebuildPreview() }
    @objc private func adjTemperature(_ s: UISlider) { adjustments.temperature = s.value; rebuildPreview() }
    @objc private func adjTint(_ s: UISlider) { adjustments.tint = s.value; rebuildPreview() }
    @objc private func adjSharpness(_ s: UISlider) { adjustments.sharpness = s.value; rebuildPreview() }
    @objc private func adjVignette(_ s: UISlider) { adjustments.vignette = s.value; rebuildPreview() }

    // Panel TRANSICIÓN.
    @objc private func showTransitionPanel() {
        clearPanel()
        panelStack.addArrangedSubview(panelLabel(t("Transición entre clips", "Transition between clips")))
        let row = UIStackView()
        row.axis = .horizontal
        row.spacing = 8
        let kinds: [(String, String)] = [
            ("none", t("Ninguna", "None")), ("fade", t("Fundido", "Fade")),
            ("dissolve", t("Disolvencia", "Dissolve")), ("slide", t("Deslizar", "Slide")),
            ("zoom", "Zoom"),
        ]
        for (kind, label) in kinds {
            let b = makeButton(label, action: #selector(transitionChosen(_:)))
            b.accessibilityIdentifier = kind
            b.backgroundColor = (kind == transitionKind)
                ? UIColor(red: 0.369, green: 0.918, blue: 0.831, alpha: 0.35)
                : UIColor(white: 1, alpha: 0.12)
            b.layer.cornerRadius = 8
            row.addArrangedSubview(b)
        }
        panelStack.addArrangedSubview(row)
    }
    @objc private func transitionChosen(_ sender: UIButton) {
        transitionKind = sender.accessibilityIdentifier ?? "none"
        showTransitionPanel()
        rebuildPreview()
    }

    // MARK: - Textos y stickers (vista previa como vistas UIKit)

    private func refreshOverlays() {
        for v in overlayView.subviews { v.removeFromSuperview() }
        let cur = CMTimeGetSeconds(player.currentTime())
        for ov in overlays {
            guard cur >= ov.startSec, cur <= ov.endSec else { continue }
            let label = UILabel()
            label.text = ov.text
            label.textColor = ov.color
            label.font = ov.isSticker
                ? UIFont.systemFont(ofSize: ov.fontSize)
                : UIFont.systemFont(ofSize: ov.fontSize, weight: ov.bold ? .bold : .regular)
            label.sizeToFit()
            label.center = CGPoint(x: ov.center.x * overlayView.bounds.width,
                                   y: ov.center.y * overlayView.bounds.height)
            label.isUserInteractionEnabled = true
            label.tag = ov.id.hashValue
            let pan = UIPanGestureRecognizer(target: self, action: #selector(overlayDragged(_:)))
            label.addGestureRecognizer(pan)
            let tap = UITapGestureRecognizer(target: self, action: #selector(overlayTapped(_:)))
            label.addGestureRecognizer(tap)
            overlayView.addSubview(label)
        }
    }

    private func refreshOverlayVisibility(at time: Double) {
        // Reconstruye solo si cambia el conjunto visible.
        let visible = overlays.filter { time >= $0.startSec && time <= $0.endSec }.map { $0.id }
        let current = overlayView.subviews.compactMap { v -> String? in
            return overlays.first(where: { $0.id.hashValue == v.tag })?.id
        }
        if visible != current { refreshOverlays() }
    }

    private func overlay(for view: UIView) -> ReelTextOverlay? {
        return overlays.first(where: { $0.id.hashValue == view.tag })
    }

    @objc private func overlayDragged(_ g: UIPanGestureRecognizer) {
        guard let v = g.view, let ov = overlay(for: v) else { return }
        let p = g.location(in: overlayView)
        v.center = p
        if let idx = overlays.firstIndex(where: { $0.id == ov.id }) {
            overlays[idx].center = CGPoint(
                x: min(1, max(0, p.x / max(1, overlayView.bounds.width))),
                y: min(1, max(0, p.y / max(1, overlayView.bounds.height))))
        }
    }

    @objc private func overlayTapped(_ g: UITapGestureRecognizer) {
        guard let v = g.view, let ov = overlay(for: v) else { return }
        let alert = UIAlertController(title: ov.text, message: nil, preferredStyle: .actionSheet)
        alert.addAction(UIAlertAction(title: t("Editar texto", "Edit text"), style: .default) { [weak self] _ in
            self?.editOverlayText(ov)
        })
        alert.addAction(UIAlertAction(title: t("Tamaño +", "Size +"), style: .default) { [weak self] _ in
            guard let self = self, let i = self.overlays.firstIndex(where: { $0.id == ov.id }) else { return }
            self.overlays[i].fontSize += 6
            self.refreshOverlays()
        })
        alert.addAction(UIAlertAction(title: t("Tamaño −", "Size −"), style: .default) { [weak self] _ in
            guard let self = self, let i = self.overlays.firstIndex(where: { $0.id == ov.id }) else { return }
            self.overlays[i].fontSize = max(10, self.overlays[i].fontSize - 6)
            self.refreshOverlays()
        })
        alert.addAction(UIAlertAction(title: t("Borrar", "Delete"), style: .destructive) { [weak self] _ in
            self?.overlays.removeAll(where: { $0.id == ov.id })
            self?.refreshOverlays()
        })
        alert.addAction(UIAlertAction(title: t("Cancelar", "Cancel"), style: .cancel))
        present(alert, animated: true)
    }

    private func editOverlayText(_ ov: ReelTextOverlay) {
        let alert = UIAlertController(title: t("Texto", "Text"), message: nil, preferredStyle: .alert)
        alert.addTextField { tf in tf.text = ov.text }
        // Color: ciclo por la paleta al aceptar con el botón de color.
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak self] _ in
            guard let self = self, let i = self.overlays.firstIndex(where: { $0.id == ov.id }) else { return }
            self.overlays[i].text = alert.textFields?.first?.text ?? ov.text
            self.refreshOverlays()
        })
        alert.addAction(UIAlertAction(title: t("Color", "Color"), style: .default) { [weak self] _ in
            guard let self = self, let i = self.overlays.firstIndex(where: { $0.id == ov.id }) else { return }
            let palette: [UIColor] = [.white, .yellow, .cyan, .green, .magenta, .orange, .red, .black]
            let cur = self.overlays[i].color
            let next = palette.firstIndex(of: cur).map { palette[($0 + 1) % palette.count] } ?? .white
            self.overlays[i].color = next
            if let txt = alert.textFields?.first?.text { self.overlays[i].text = txt }
            self.refreshOverlays()
        })
        alert.addAction(UIAlertAction(title: t("Cancelar", "Cancel"), style: .cancel))
        present(alert, animated: true)
    }

    @objc private func addTextTapped() {
        let alert = UIAlertController(title: t("Nuevo texto", "New text"), message: nil, preferredStyle: .alert)
        alert.addTextField { tf in tf.placeholder = "…" }
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak self] _ in
            guard let self = self else { return }
            let text = alert.textFields?.first?.text ?? ""
            guard !text.isEmpty else { return }
            let now = CMTimeGetSeconds(self.player.currentTime())
            var ov = ReelTextOverlay(text: text)
            ov.startSec = now
            ov.endSec = self.totalDuration > 0 ? self.totalDuration : 9999
            // Animación de entrada elegida por ciclo simple: aparecer.
            ov.animation = ["appear", "slide", "zoom"][self.overlays.count % 3]
            self.overlays.append(ov)
            self.refreshOverlays()
        })
        alert.addAction(UIAlertAction(title: t("Cancelar", "Cancel"), style: .cancel))
        present(alert, animated: true)
    }

    @objc private func showStickers() {
        clearPanel()
        panelStack.addArrangedSubview(panelLabel(t("Stickers / emoji (toca para añadir; arrastra y usa Tamaño en el texto)",
                                                   "Stickers / emoji (tap to add; drag, size via tap)")))
        let emojis = ["😀", "😂", "😍", "🔥", "🎉", "❤️", "⭐️", "👍", "🎵", "🌈", "🚀", "💯",
                      "😎", "🥳", "🐶", "🌸", "⚽️", "🍕", "🎂", "✨"]
        var row = UIStackView()
        row.axis = .horizontal
        row.spacing = 6
        panelStack.addArrangedSubview(row)
        for (i, e) in emojis.enumerated() {
            let b = makeButton(e, action: #selector(stickerChosen(_:)))
            b.titleLabel?.font = UIFont.systemFont(ofSize: 26)
            b.accessibilityIdentifier = e
            row.addArrangedSubview(b)
            if i % 7 == 6 {
                row = UIStackView()
                row.axis = .horizontal
                row.spacing = 6
                panelStack.addArrangedSubview(row)
            }
        }
    }
    @objc private func stickerChosen(_ sender: UIButton) {
        guard let e = sender.accessibilityIdentifier else { return }
        let now = CMTimeGetSeconds(player.currentTime())
        var ov = ReelTextOverlay(text: e, isSticker: true, fontSize: 54, bold: false)
        ov.startSec = now
        ov.endSec = totalDuration > 0 ? totalDuration : 9999
        overlays.append(ov)
        refreshOverlays()
    }

    // MARK: - Dibujo libre

    @objc private func toggleDraw() {
        drawView.drawingEnabled.toggle()
        drawView.isUserInteractionEnabled = drawView.drawingEnabled
        if drawView.drawingEnabled {
            // Color del trazo por ciclo.
            let palette: [UIColor] = [.red, .yellow, .cyan, .white, .green]
            let idx = palette.firstIndex(of: drawView.strokeColor) ?? 0
            drawView.strokeColor = palette[(idx + 1) % palette.count]
            setStatus(t("Dibujo activo: traza sobre la vista previa. Toca «Dibujo» otra vez para salir (y cambiar color).",
                        "Drawing on: draw over the preview. Tap Draw again to exit (and cycle color)."))
        } else {
            setStatus(t("Dibujo desactivado.", "Drawing off."))
        }
    }
    @objc private func undoStroke() {
        if !drawView.strokes.isEmpty {
            drawView.strokes.removeLast()
            drawView.setNeedsDisplay()
        }
    }

    // MARK: - Portada

    @objc private func showCoverPanel() {
        clearPanel()
        panelStack.addArrangedSubview(panelLabel(t("Portada del reel", "Reel cover")))
        let row = UIStackView()
        row.axis = .horizontal
        row.spacing = 8
        let b1 = makeButton(t("Usar cuadro actual", "Use current frame"), action: #selector(coverFromFrame))
        let b2 = makeButton(t("Subir imagen", "Upload image"), action: #selector(coverFromPicker))
        for b in [b1, b2] {
            b.backgroundColor = UIColor(white: 1, alpha: 0.12)
            b.layer.cornerRadius = 8
            row.addArrangedSubview(b)
        }
        panelStack.addArrangedSubview(row)
    }
    @objc private func coverFromPicker() { pickCoverImage() }
    @objc private func coverFromFrame() {
        guard let built = buildComposition() else {
            setStatus(t("Añade clips primero.", "Add clips first."))
            return
        }
        let gen = AVAssetImageGenerator(asset: built.composition)
        gen.videoComposition = built.videoComposition
        gen.appliesPreferredTrackTransform = true
        let time = player.currentTime()
        gen.generateCGImagesAsynchronously(forTimes: [NSValue(time: time)]) { [weak self] _, cg, _, _, _ in
            if let cg = cg {
                DispatchQueue.main.async {
                    self?.coverImage = UIImage(cgImage: cg)
                    self?.setStatus(self?.t("Portada fijada desde el cuadro actual.",
                                            "Cover set from the current frame.") ?? "")
                }
            }
        }
    }

    // MARK: - Plantillas

    @objc private func showTemplates() {
        clearPanel()
        panelStack.addArrangedSubview(panelLabel(t("Plantillas", "Templates")))
        for tpl in loadTemplates() {
            let b = makeButton("\(tpl.name) · \(tpl.aspect) · \(tpl.clipCount) clips",
                               action: #selector(templateChosen(_:)))
            b.accessibilityIdentifier = tpl.id
            b.backgroundColor = UIColor(white: 1, alpha: 0.12)
            b.layer.cornerRadius = 8
            panelStack.addArrangedSubview(b)
        }
    }
    @objc private func templateChosen(_ sender: UIButton) {
        guard let id = sender.accessibilityIdentifier,
              let tpl = loadTemplates().first(where: { $0.id == id }) else { return }
        applyTemplate(tpl)
        rebuildPreview()
    }

    // MARK: - Sonido

    @objc private func showSoundPanel() {
        clearPanel()
        panelStack.addArrangedSubview(panelLabel(t("Sonido (solo libre de derechos o tuyo)",
                                                   "Sound (royalty-free or yours only)")))
        if let title = musicTitle {
            panelStack.addArrangedSubview(panelLabel("♪ " + title))
        }
        let row = UIStackView()
        row.axis = .horizontal
        row.spacing = 8
        let b1 = makeButton(t("Mi audio", "My audio"), action: #selector(pickMyAudio))
        let b2 = makeButton(isRecordingVoice ? t("Parar voz", "Stop voice") : t("Voz en off", "Voiceover"),
                            action: #selector(toggleVoiceRecord))
        for b in [b1, b2] {
            b.backgroundColor = UIColor(white: 1, alpha: 0.12)
            b.layer.cornerRadius = 8
            row.addArrangedSubview(b)
        }
        panelStack.addArrangedSubview(row)
        let fxRow = UIStackView()
        fxRow.axis = .horizontal
        fxRow.spacing = 8
        for (kind, label) in [("normal", t("Voz normal", "Normal")), ("high", t("Agudo", "High")),
                              ("low", t("Grave", "Low"))] {
            let b = makeButton(label, action: #selector(voiceEffectChosen(_:)))
            b.accessibilityIdentifier = kind
            b.backgroundColor = UIColor(white: 1, alpha: 0.12)
            b.layer.cornerRadius = 8
            fxRow.addArrangedSubview(b)
        }
        panelStack.addArrangedSubview(fxRow)
        panelStack.addArrangedSubview(panelLabel(t("Volumen original", "Original volume")))
        panelStack.addArrangedSubview(panelSlider(value: originalVolume, min: 0, max: 1,
                                                  action: #selector(originalVolumeChanged)))
        panelStack.addArrangedSubview(panelLabel(t("Volumen música", "Music volume")))
        panelStack.addArrangedSubview(panelSlider(value: musicVolume, min: 0, max: 1,
                                                  action: #selector(musicVolumeChanged)))
        panelStack.addArrangedSubview(panelLabel(t("Volumen voz", "Voice volume")))
        panelStack.addArrangedSubview(panelSlider(value: voiceVolume, min: 0, max: 1,
                                                  action: #selector(voiceVolumeChanged)))
    }
    @objc private func originalVolumeChanged(_ s: UISlider) { originalVolume = s.value; rebuildPreview() }
    @objc private func musicVolumeChanged(_ s: UISlider) { musicVolume = s.value; rebuildPreview() }
    @objc private func voiceVolumeChanged(_ s: UISlider) { voiceVolume = s.value; rebuildPreview() }
    @objc private func voiceEffectChosen(_ sender: UIButton) {
        voiceEffect = sender.accessibilityIdentifier ?? "normal"
        if voiceURL != nil { applyVoiceEffect() }
    }

    @objc private func pickMyAudio() {
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.audio])
        picker.delegate = self
        picker.allowsMultipleSelection = false
        present(picker, animated: true)
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let url = urls.first else { return }
        let dest = FileManager.default.temporaryDirectory
            .appendingPathComponent("reel-music-\(UUID().uuidString).\(url.pathExtension)")
        let scoped = url.startAccessingSecurityScopedResource()
        try? FileManager.default.removeItem(at: dest)
        do {
            try FileManager.default.copyItem(at: url, to: dest)
            musicURL = dest
            musicTitle = url.lastPathComponent
            musicKind = "user"
        } catch {
            if scoped { /* el original puede usarse tal cual en esta sesión */ }
            musicURL = url
            musicTitle = url.lastPathComponent
            musicKind = "user"
        }
        if scoped { url.stopAccessingSecurityScopedResource() }
        showSoundPanel()
        rebuildPreview()
    }

    @objc private func toggleVoiceRecord() {
        if isRecordingVoice {
            voiceRecorder?.stop()
            voiceRecorder = nil
            isRecordingVoice = false
            try? AVAudioSession.sharedInstance().setActive(false)
            showSoundPanel()
            rebuildPreview()
            return
        }
        let session = AVAudioSession.sharedInstance()
        session.requestRecordPermission { [weak self] granted in
            guard let self = self else { return }
            guard granted else {
                self.setStatus(self.t("Sin permiso de micrófono.", "No microphone permission."))
                return
            }
            do {
                try session.setCategory(.playAndRecord, mode: .default)
                try session.setActive(true)
                let url = FileManager.default.temporaryDirectory
                    .appendingPathComponent("reel-voice-\(UUID().uuidString).m4a")
                let settings: [String: Any] = [
                    AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
                    AVSampleRateKey: 44100,
                    AVNumberOfChannelsKey: 1,
                    AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue,
                ]
                let rec = try AVAudioRecorder(url: url, settings: settings)
                rec.delegate = self
                rec.prepareToRecord()
                guard rec.record() else { return }
                self.voiceRecorder = rec
                self.voiceURL = url
                self.isRecordingVoice = true
                DispatchQueue.main.async { self.showSoundPanel() }
            } catch {
                self.setStatus(self.t("No se pudo grabar la voz.", "Voice recording failed."))
            }
        }
    }

    /// Efecto de voz offline (AVAudioEngine + AVAudioUnitTimePitch):
    /// renderiza la voz en off a un archivo nuevo y lo sustituye.
    private func applyVoiceEffect() {
        guard let src = voiceURL, voiceEffect != "normal" else { return }
        let pitch: Float = (voiceEffect == "high") ? 800 : -800
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            guard let file = try? AVAudioFile(forReading: src) else { return }
            let engine = AVAudioEngine()
            let playerNode = AVAudioPlayerNode()
            let timePitch = AVAudioUnitTimePitch()
            timePitch.pitch = pitch
            engine.attach(playerNode)
            engine.attach(timePitch)
            let format = file.processingFormat
            engine.connect(playerNode, to: timePitch, format: format)
            engine.connect(timePitch, to: engine.mainMixerNode, format: format)
            let outURL = FileManager.default.temporaryDirectory
                .appendingPathComponent("reel-voice-fx-\(UUID().uuidString).m4a")
            do {
                try engine.enableManualRenderingMode(.offline, format: format,
                                                     maximumFrameCount: 4096)
                try engine.start()
                playerNode.scheduleFile(file, at: nil)
                playerNode.play()
                guard let outFile = try? AVAudioFile(forWriting: outURL, settings: [
                    AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
                    AVSampleRateKey: format.sampleRate,
                    AVNumberOfChannelsKey: 1,
                ]) else { return }
                let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat,
                                              frameCapacity: 4096)!
                while engine.manualRenderingSampleTime < file.length {
                    let frames = file.length - engine.manualRenderingSampleTime
                    let toRender = AVAudioFrameCount(min(4096, frames))
                    let status = try engine.renderOffline(toRender, to: buffer)
                    if status == .success {
                        try outFile.write(from: buffer)
                    } else { break }
                }
                playerNode.stop()
                engine.stop()
                self.voiceURL = outURL
                DispatchQueue.main.async { self.rebuildPreview() }
            } catch {
                self.setStatus(self.t("Efecto de voz no aplicado.", "Voice effect not applied."))
            }
        }
    }

    // MARK: - Reversa (pre-render)

    @objc private func reverseTapped() {
        guard let clip = selectedClipRef(), !clip.isImage, let asset = clip.asset else { return }
        if clip.sourceDuration > 30 {
            setStatus(t("Clip de más de 30 s: la reversa se aplica igual, pero el pre-render usa mucha memoria.",
                        "Clip over 30 s: reverse still applies, but the pre-render is memory-heavy."))
        }
        if clip.reversed, clip.reversedURL != nil {
            // Deshacer reversa.
            clips[selectedClip].reversed = false
            rebuildPreview()
            return
        }
        setStatus(t("Generando reversa…", "Rendering reverse…"))
        reverseRender(asset: asset, startSec: clip.startSec, endSec: clip.endSec) { [weak self] url in
            guard let self = self else { return }
            DispatchQueue.main.async {
                guard let url = url, self.clips.indices.contains(self.selectedClip) else {
                    self.setStatus(self.t("La reversa falló.", "Reverse failed."))
                    return
                }
                self.clips[self.selectedClip].reversed = true
                self.clips[self.selectedClip].reversedURL = url
                self.setStatus(self.t("Reversa lista.", "Reverse ready."))
                self.rebuildPreview()
            }
        }
    }

    /// Invierte un tramo de video: lee los sample buffers con
    /// AVAssetReader, los escribe en orden inverso con tiempos
    /// reasignados usando AVAssetWriter (solo pista de video; el
    /// audio del clip revertido se descarta, como en los editores
    /// habituales al invertir).
    private func reverseRender(asset: AVAsset, startSec: Double, endSec: Double,
                               completion: @escaping (URL?) -> Void) {
        DispatchQueue.global(qos: .userInitiated).async {
            guard let track = asset.tracks(withMediaType: .video).first else { completion(nil); return }
            let range = CMTimeRange(start: CMTime(seconds: startSec, preferredTimescale: 600),
                                    end: CMTime(seconds: endSec, preferredTimescale: 600))
            guard let reader = try? AVAssetReader(asset: asset) else { completion(nil); return }
            reader.timeRange = range
            let readerOutput = AVAssetReaderTrackOutput(track: track, outputSettings: nil)
            readerOutput.alwaysCopiesSampleData = false
            guard reader.canAdd(readerOutput) else { completion(nil); return }
            reader.add(readerOutput)
            guard reader.startReading() else { completion(nil); return }
            var samples: [CMSampleBuffer] = []
            while let sb = readerOutput.copyNextSampleBuffer() { samples.append(sb) }
            guard !samples.isEmpty else { completion(nil); return }

            let outURL = FileManager.default.temporaryDirectory
                .appendingPathComponent("reel-rev-\(UUID().uuidString).mp4")
            try? FileManager.default.removeItem(at: outURL)
            guard let writer = try? AVAssetWriter(outputURL: outURL, fileType: .mp4) else {
                completion(nil); return
            }
            let natural = track.naturalSize
            let settings: [String: Any] = [
                AVVideoCodecKey: AVVideoCodecType.h264,
                AVVideoWidthKey: abs(Int(natural.width)),
                AVVideoHeightKey: abs(Int(natural.height)),
            ]
            let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
            input.transform = track.preferredTransform
            guard writer.canAdd(input) else { completion(nil); return }
            writer.add(input)
            guard writer.startWriting() else { completion(nil); return }
            writer.startSession(atSourceTime: .zero)

            // Duraciones por muestra para reasignar PTS en orden inverso.
            let total = samples.count
            var ok = true
            var pts = CMTime.zero
            for i in stride(from: total - 1, through: 0, by: -1) {
                let sb = samples[i]
                let dur = CMSampleBufferGetDuration(sb)
                let step = (dur.isValid && dur > .zero)
                    ? dur
                    : CMTime(value: 1, timescale: 30)
                guard let copy = self.copySampleBuffer(sb, newPTS: pts) else { ok = false; break }
                while !input.isReadyForMoreMediaData {
                    Thread.sleep(forTimeInterval: 0.005)
                    if writer.status != .writing { break }
                }
                if !input.append(copy) { ok = false; break }
                pts = CMTimeAdd(pts, step)
            }
            input.markAsFinished()
            let sem = DispatchSemaphore(value: 0)
            writer.finishWriting { sem.signal() }
            sem.wait()
            completion(ok && writer.status == .completed ? outURL : nil)
        }
    }

    private func copySampleBuffer(_ sb: CMSampleBuffer, newPTS: CMTime) -> CMSampleBuffer? {
        var timing = CMSampleTimingInfo(duration: CMSampleBufferGetDuration(sb),
                                        presentationTimeStamp: newPTS,
                                        decodeTimeStamp: .invalid)
        var copy: CMSampleBuffer?
        let status = CMSampleBufferCreateCopyWithNewTiming(allocator: kCFAllocatorDefault,
                                                           sampleBuffer: sb,
                                                           sampleTimingEntryCount: 1,
                                                           sampleTimingArray: &timing,
                                                           sampleBufferOut: &copy)
        return status == noErr ? copy : nil
    }

    // MARK: - Construcción de la composición

    private struct BuiltReel {
        var composition: AVMutableComposition
        var videoComposition: AVVideoComposition
        var audioMix: AVMutableAudioMix
        var duration: Double
    }

    private struct SegmentInfo {
        var clipIndex: Int
        var start: Double
        var end: Double
        var rotate90: Int
        var flipH: Bool
    }

    private var imageVideoCache: [String: URL] = [:]

    /// Video temporal a partir de una imagen fija (para plantillas e
    /// intros): 10 fps, duración = outputDuration del clip (3 s).
    private func makeImageVideo(_ clip: ReelClip) -> URL? {
        if let cached = imageVideoCache[clip.id] { return cached }
        guard let image = clip.image else { return nil }
        let size = renderSize
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("reel-img-\(clip.id).mp4")
        try? FileManager.default.removeItem(at: url)
        guard let writer = try? AVAssetWriter(outputURL: url, fileType: .mp4) else { return nil }
        let settings: [String: Any] = [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: Int(size.width),
            AVVideoHeightKey: Int(size.height),
        ]
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
        let attrs: [String: Any] = [
            kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32BGRA),
            kCVPixelBufferWidthKey as String: Int(size.width),
            kCVPixelBufferHeightKey as String: Int(size.height),
        ]
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input,
                                                           sourcePixelBufferAttributes: attrs)
        guard writer.canAdd(input) else { return nil }
        writer.add(input)
        guard writer.startWriting() else { return nil }
        writer.startSession(atSourceTime: .zero)
        // Buffer de píxeles con la imagen encuadrada (cover).
        guard let pool = adaptor.pixelBufferPool else { return nil }
        var pb: CVPixelBuffer?
        CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, pool, &pb)
        guard let buffer = pb else { return nil }
        CVPixelBufferLockBaseAddress(buffer, [])
        let ctx = CGContext(data: CVPixelBufferGetBaseAddress(buffer),
                            width: Int(size.width), height: Int(size.height),
                            bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
                            space: CGColorSpaceCreateDeviceRGB(),
                            bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue
                                | CGBitmapInfo.byteOrder32Little.rawValue)
        ctx?.setFillColor(UIColor.black.cgColor)
        ctx?.fill(CGRect(origin: .zero, size: size))
        if let cg = image.cgImage {
            let iw = CGFloat(cg.width), ih = CGFloat(cg.height)
            let scale = max(size.width / iw, size.height / ih)
            let rect = CGRect(x: (size.width - iw * scale) / 2, y: (size.height - ih * scale) / 2,
                              width: iw * scale, height: ih * scale)
            ctx?.draw(cg, in: rect)
        }
        CVPixelBufferUnlockBaseAddress(buffer, [])
        let fps = 10
        let frames = Int(clip.outputDuration * Double(fps))
        for i in 0...frames {
            while !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.005) }
            adaptor.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(i), timescale: CMTimeScale(fps)))
        }
        input.markAsFinished()
        let sem = DispatchSemaphore(value: 0)
        writer.finishWriting { sem.signal() }
        sem.wait()
        guard writer.status == .completed else { return nil }
        imageVideoCache[clip.id] = url
        return url
    }

    private func buildComposition(withAnimationTool: Bool = false) -> BuiltReel? {
        guard !clips.isEmpty else { return nil }
        let comp = AVMutableComposition()
        guard let vTrack = comp.addMutableTrack(withMediaType: .video,
                                                preferredTrackID: kCMPersistentTrackID_Invalid) else { return nil }
        let aTrack = comp.addMutableTrack(withMediaType: .audio,
                                          preferredTrackID: kCMPersistentTrackID_Invalid)
        var cursor = CMTime.zero
        var segments: [SegmentInfo] = []
        var originalParams: AVMutableAudioMixInputParameters?

        for (idx, clip) in clips.enumerated() {
            let segStart = CMTimeGetSeconds(cursor)
            var sourceAsset: AVAsset?
            var range = CMTimeRange.zero
            if clip.isImage {
                if let url = makeImageVideo(clip) {
                    sourceAsset = AVAsset(url: url)
                    range = CMTimeRange(start: .zero,
                                        duration: CMTime(seconds: clip.outputDuration, preferredTimescale: 600))
                }
            } else if clip.reversed, let rurl = clip.reversedURL {
                sourceAsset = AVAsset(url: rurl)
                let d = CMTimeGetSeconds(sourceAsset!.duration)
                range = CMTimeRange(start: .zero, duration: CMTime(seconds: d, preferredTimescale: 600))
            } else if let asset = clip.asset {
                sourceAsset = asset
                range = CMTimeRange(start: CMTime(seconds: clip.startSec, preferredTimescale: 600),
                                    duration: CMTime(seconds: clip.endSec - clip.startSec,
                                                     preferredTimescale: 600))
            }
            guard let asset = sourceAsset,
                  let srcVideo = asset.tracks(withMediaType: .video).first else { continue }
            do {
                try vTrack.insertTimeRange(range, of: srcVideo, at: cursor)
            } catch { continue }
            let scaledDuration = CMTime(seconds: clip.isImage ? clip.outputDuration
                                        : range.duration.seconds / max(0.05, clip.speed),
                                        preferredTimescale: 600)
            if !clip.isImage && abs(clip.speed - 1) > 0.001 {
                vTrack.scaleTimeRange(CMTimeRange(start: cursor, duration: range.duration),
                                      toDuration: scaledDuration)
            }
            // Audio original del clip (no en imágenes ni en reversa).
            if !clip.isImage && !clip.reversed, let aTrack = aTrack,
               let srcAudio = asset.tracks(withMediaType: .audio).first {
                do {
                    try aTrack.insertTimeRange(range, of: srcAudio, at: cursor)
                    if abs(clip.speed - 1) > 0.001 {
                        aTrack.scaleTimeRange(CMTimeRange(start: cursor, duration: range.duration),
                                              toDuration: scaledDuration)
                    }
                } catch { /* clip sin audio usable */ }
            }
            cursor = CMTimeAdd(cursor, scaledDuration)
            segments.append(SegmentInfo(clipIndex: idx, start: segStart,
                                        end: CMTimeGetSeconds(cursor),
                                        rotate90: clip.rotate90, flipH: clip.flipH))
        }
        let total = CMTimeGetSeconds(cursor)
        guard total > 0 else { return nil }

        // Pistas extra: música y voz en off.
        var mixParams: [AVAudioMixInputParameters] = []
        if let aTrack = aTrack {
            let p = AVMutableAudioMixInputParameters(track: aTrack)
            p.setVolume(originalVolume, at: .zero)
            if total > 1 {
                p.setVolumeRamp(fromStartVolume: 0, toEndVolume: originalVolume,
                                timeRange: CMTimeRange(start: .zero,
                                                       duration: CMTime(seconds: 0.5, preferredTimescale: 600)))
                p.setVolumeRamp(fromStartVolume: originalVolume, toEndVolume: 0,
                                timeRange: CMTimeRange(
                                    start: CMTime(seconds: total - 0.5, preferredTimescale: 600),
                                    duration: CMTime(seconds: 0.5, preferredTimescale: 600)))
            }
            mixParams.append(p)
            originalParams = p
        }
        if let musicURL = musicURL, let aTrack2 = comp.addMutableTrack(
            withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
            let asset = AVAsset(url: musicURL)
            if let src = asset.tracks(withMediaType: .audio).first {
                let d = min(CMTimeGetSeconds(asset.duration), total)
                try? aTrack2.insertTimeRange(
                    CMTimeRange(start: .zero, duration: CMTime(seconds: d, preferredTimescale: 600)),
                    of: src, at: .zero)
                let p = AVMutableAudioMixInputParameters(track: aTrack2)
                p.setVolume(musicVolume, at: .zero)
                // Fundidos de audio de 0,5 s.
                if total > 1 {
                    p.setVolumeRamp(fromStartVolume: 0, toEndVolume: musicVolume,
                                    timeRange: CMTimeRange(start: .zero,
                                                           duration: CMTime(seconds: 0.5, preferredTimescale: 600)))
                    p.setVolumeRamp(fromStartVolume: musicVolume, toEndVolume: 0,
                                    timeRange: CMTimeRange(
                                        start: CMTime(seconds: total - 0.5, preferredTimescale: 600),
                                        duration: CMTime(seconds: 0.5, preferredTimescale: 600)))
                }
                mixParams.append(p)
            }
        }
        if let voiceURL = voiceURL, let aTrack3 = comp.addMutableTrack(
            withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
            let asset = AVAsset(url: voiceURL)
            if let src = asset.tracks(withMediaType: .audio).first {
                let d = min(CMTimeGetSeconds(asset.duration), total)
                try? aTrack3.insertTimeRange(
                    CMTimeRange(start: .zero, duration: CMTime(seconds: d, preferredTimescale: 600)),
                    of: src, at: .zero)
                let p = AVMutableAudioMixInputParameters(track: aTrack3)
                p.setVolume(voiceVolume, at: .zero)
                if total > 1 {
                    p.setVolumeRamp(fromStartVolume: 0, toEndVolume: voiceVolume,
                                    timeRange: CMTimeRange(start: .zero,
                                                           duration: CMTime(seconds: 0.5, preferredTimescale: 600)))
                }
                mixParams.append(p)
            }
        }
        _ = originalParams
        let audioMix = AVMutableAudioMix()
        audioMix.inputParameters = mixParams

        // Composición de video con handler CIFilter.
        let snapFilter = filterName
        let snapIntensity = filterIntensity
        let snapAdj = adjustments
        let snapTransition = transitionKind
        let snapTD = transitionDuration
        let snapSize = renderSize
        let snapSegments = segments
        // Composición MUTABLE creada directamente con el handler
        // CIFilter (el inicializador es de clase y devuelve la
        // subclase pedida): así se puede fijar el tamaño de render
        // y, al exportar, el animation tool, conservando el
        // compositor CIFilter. (La copia con propertiesOf: espera un
        // AVAsset y perdería el handler: no compila y no serviría.)
        let videoComp = AVMutableVideoComposition(
            asset: comp,
            applyingCIFiltersWithHandler: { request in
                let out = ReelEditorViewController.processFrame(
                    source: request.sourceImage,
                    time: CMTimeGetSeconds(request.compositionTime),
                    segments: snapSegments, renderSize: snapSize,
                    filterName: snapFilter, intensity: snapIntensity,
                    adjustments: snapAdj, transition: snapTransition,
                    transitionDuration: snapTD)
                request.finish(with: out, context: nil)
            })
        videoComp.renderSize = snapSize
        videoComp.frameDuration = CMTime(value: 1, timescale: 30)
        if withAnimationTool {
            videoComp.animationTool = makeAnimationTool()
        }
        return BuiltReel(composition: comp, videoComposition: videoComp,
                         audioMix: audioMix, duration: total)
    }

    // MARK: Procesado de cuadro (CIFilter)

    private static func processFrame(source: CIImage, time: Double,
                                     segments: [SegmentInfo], renderSize: CGSize,
                                     filterName: String, intensity: Float,
                                     adjustments: ReelAdjustments,
                                     transition: String, transitionDuration: Double) -> CIImage {
        let renderRect = CGRect(origin: .zero, size: renderSize)
        var img = source
        let seg = segments.first(where: { time >= $0.start && time < $0.end }) ?? segments.last
        // Rotar / voltear por clip.
        if let seg = seg {
            if seg.rotate90 % 4 != 0 {
                let angle = -CGFloat(seg.rotate90) * CGFloat.pi / 2
                img = img.transformed(by: CGAffineTransform(rotationAngle: angle))
                img = img.transformed(by: CGAffineTransform(translationX: -img.extent.origin.x,
                                                            y: -img.extent.origin.y))
            }
            if seg.flipH {
                img = img.transformed(by: CGAffineTransform(scaleX: -1, y: 1))
                img = img.transformed(by: CGAffineTransform(translationX: -img.extent.origin.x,
                                                            y: -img.extent.origin.y))
            }
        }
        // Encuadre «cover» centrado al formato.
        let ext = img.extent
        if ext.width > 0, ext.height > 0 {
            let scale = max(renderSize.width / ext.width, renderSize.height / ext.height)
            img = img.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
            let se = img.extent
            img = img.transformed(by: CGAffineTransform(
                translationX: -se.origin.x - (se.width - renderSize.width) / 2,
                y: -se.origin.y - (se.height - renderSize.height) / 2))
            img = img.cropped(to: renderRect)
        }
        // Filtro + intensidad (mezcla con el original vía disolvencia).
        let filtered = applyFilter(name: filterName, image: img)
        if filterName != "Original", intensity < 0.999 {
            if let mix = CIFilter(name: "CIDissolveTransition") {
                mix.setValue(img, forKey: kCIInputImageKey)
                mix.setValue(filtered, forKey: "inputTargetImage")
                mix.setValue(intensity, forKey: "inputTime")
                if let out = mix.outputImage { img = out.cropped(to: renderRect) }
            }
        } else {
            img = filtered
        }
        // Ajustes manuales.
        img = applyAdjustments(adjustments, image: img, renderRect: renderRect)
        // Transición en los bordes del segmento.
        if let seg = seg, transition != "none", segments.count > 1 {
            let td = transitionDuration
            var p: Float = -1 // -1 = sin efecto; si no, 0..1 saliente o entrante
            var outgoing = true
            if seg.end - time < td, seg.clipIndex != (segments.last?.clipIndex ?? -1) {
                p = Float(1 - (seg.end - time) / td)
                outgoing = true
            } else if time - seg.start < td, seg.clipIndex != (segments.first?.clipIndex ?? -1) {
                p = Float((time - seg.start) / td)
                outgoing = false
            }
            if p >= 0 {
                switch transition {
                case "fade":
                    let b = outgoing ? -0.5 * p : -0.5 * (1 - p)
                    img = applyColorControls(img, brightness: b, contrast: 1, saturation: 1)
                case "dissolve":
                    let b = outgoing ? -0.35 * p : -0.35 * (1 - p)
                    let s = outgoing ? 1 - 0.3 * p : 0.7 + 0.3 * p
                    img = applyColorControls(img, brightness: b, contrast: 1, saturation: s)
                case "slide":
                    let dx = outgoing ? -renderSize.width * CGFloat(p)
                                      : renderSize.width * CGFloat(1 - p)
                    img = img.transformed(by: CGAffineTransform(translationX: dx, y: 0))
                case "zoom":
                    let f = outgoing ? 1 + 0.25 * CGFloat(p) : 1.25 - 0.25 * CGFloat(p)
                    var tr = CGAffineTransform(translationX: renderSize.width / 2, y: renderSize.height / 2)
                    tr = tr.concatenating(CGAffineTransform(scaleX: f, y: f))
                    tr = tr.concatenating(CGAffineTransform(translationX: -renderSize.width / 2,
                                                            y: -renderSize.height / 2))
                    img = img.transformed(by: tr)
                default:
                    break
                }
                let black = CIImage(color: CIColor(red: 0, green: 0, blue: 0)).cropped(to: renderRect)
                img = img.cropped(to: renderRect).composited(over: black)
            }
        }
        let black = CIImage(color: CIColor(red: 0, green: 0, blue: 0)).cropped(to: renderRect)
        return img.cropped(to: renderRect).composited(over: black)
    }

    private static func applyColorControls(_ image: CIImage, brightness: Float,
                                           contrast: Float, saturation: Float) -> CIImage {
        guard let f = CIFilter(name: "CIColorControls") else { return image }
        f.setValue(image, forKey: kCIInputImageKey)
        f.setValue(brightness, forKey: "inputBrightness")
        f.setValue(contrast, forKey: "inputContrast")
        f.setValue(saturation, forKey: "inputSaturation")
        return f.outputImage ?? image
    }

    private static func applyFilter(name: String, image: CIImage) -> CIImage {
        func photoEffect(_ effect: String) -> CIImage {
            guard let f = CIFilter(name: effect) else { return image }
            f.setValue(image, forKey: kCIInputImageKey)
            return f.outputImage ?? image
        }
        switch name {
        case "Noir": return photoEffect("CIPhotoEffectNoir")
        case "Desvanecido": return photoEffect("CIPhotoEffectFade")
        case "Cromo": return photoEffect("CIPhotoEffectChrome")
        case "Instantánea": return photoEffect("CIPhotoEffectInstant")
        case "Proceso": return photoEffect("CIPhotoEffectProcess")
        case "Tonal": return photoEffect("CIPhotoEffectTonal")
        case "Mono": return photoEffect("CIPhotoEffectMono")
        case "Vívido":
            return applyColorControls(image, brightness: 0, contrast: 1.1, saturation: 1.45)
        case "Cálido", "Frío":
            guard let f = CIFilter(name: "CITemperatureAndTint") else { return image }
            f.setValue(image, forKey: kCIInputImageKey)
            f.setValue(CIVector(x: 6500, y: 0), forKey: "inputNeutral")
            f.setValue(CIVector(x: name == "Cálido" ? 5200 : 8000, y: 0), forKey: "inputTargetNeutral")
            return f.outputImage ?? image
        case "Cine":
            var out = applyColorControls(image, brightness: 0, contrast: 1.18, saturation: 0.85)
            if let v = CIFilter(name: "CIVignette") {
                v.setValue(out, forKey: kCIInputImageKey)
                v.setValue(0.7, forKey: "inputIntensity")
                v.setValue(1.6, forKey: "inputRadius")
                out = v.outputImage ?? out
            }
            return out
        default:
            return image
        }
    }

    private static func applyAdjustments(_ adj: ReelAdjustments, image: CIImage,
                                         renderRect: CGRect) -> CIImage {
        var img = applyColorControls(image, brightness: adj.brightness,
                                     contrast: adj.contrast, saturation: adj.saturation)
        if adj.temperature != 0 || adj.tint != 0 {
            if let f = CIFilter(name: "CITemperatureAndTint") {
                f.setValue(img, forKey: kCIInputImageKey)
                f.setValue(CIVector(x: 6500, y: 0), forKey: "inputNeutral")
                f.setValue(CIVector(x: 6500 - CGFloat(adj.temperature) * 1500,
                                    y: CGFloat(adj.tint) * 80), forKey: "inputTargetNeutral")
                img = f.outputImage ?? img
            }
        }
        if adj.sharpness > 0 {
            if let f = CIFilter(name: "CISharpenLuminance") {
                f.setValue(img, forKey: kCIInputImageKey)
                f.setValue(adj.sharpness, forKey: "inputSharpness")
                img = f.outputImage ?? img
            }
        }
        if adj.vignette > 0 {
            if let f = CIFilter(name: "CIVignette") {
                f.setValue(img, forKey: kCIInputImageKey)
                f.setValue(adj.vignette, forKey: "inputIntensity")
                f.setValue(1.6, forKey: "inputRadius")
                img = f.outputImage ?? img
            }
        }
        return img.cropped(to: renderRect)
    }

    // MARK: - Capas para la exportación (textos / stickers / dibujo / subtítulos)

    private func makeAnimationTool() -> AVVideoCompositionCoreAnimationTool {
        let size = renderSize
        let parent = CALayer()
        parent.frame = CGRect(origin: .zero, size: size)
        let videoLayer = CALayer()
        videoLayer.frame = CGRect(origin: .zero, size: size)
        parent.addSublayer(videoLayer)
        let previewW = max(overlayView.bounds.width, 1)
        let scale = size.width / previewW

        func addTextLayer(text: String, fontSize: CGFloat, bold: Bool, color: UIColor,
                          center: CGPoint, start: Double, end: Double,
                          animation: String, background: Bool) {
            let font = UIFont.systemFont(ofSize: fontSize * scale, weight: bold ? .bold : .regular)
            let textSize = (text as NSString).size(withAttributes: [.font: font])
            let layer = CATextLayer()
            layer.string = text
            layer.font = font
            layer.fontSize = fontSize * scale
            layer.foregroundColor = color.cgColor
            layer.alignmentMode = .center
            layer.contentsScale = 2
            if background {
                layer.backgroundColor = UIColor(white: 0, alpha: 0.55).cgColor
                layer.cornerRadius = 6 * scale
            }
            layer.frame = CGRect(x: center.x * size.width - textSize.width / 2,
                                 y: size.height - (center.y * size.height) - textSize.height / 2,
                                 width: textSize.width, height: textSize.height)
            layer.opacity = 0
            let dur = max(0.1, end - start)
            let fade = CAKeyframeAnimation(keyPath: "opacity")
            fade.values = [0, 1, 1, 0]
            fade.keyTimes = [NSNumber(value: 0), NSNumber(value: 0.05),
                             NSNumber(value: 0.95), NSNumber(value: 1)]
            fade.beginTime = AVCoreAnimationBeginTimeAtZero + start
            fade.duration = dur
            fade.isRemovedOnCompletion = false
            fade.fillMode = .forwards
            layer.add(fade, forKey: "reelVisible")
            if animation == "zoom" {
                let z = CABasicAnimation(keyPath: "transform.scale")
                z.fromValue = 0.3
                z.toValue = 1.0
                z.beginTime = AVCoreAnimationBeginTimeAtZero + start
                z.duration = 0.35
                layer.add(z, forKey: "reelZoomIn")
            } else if animation == "slide" {
                let s = CABasicAnimation(keyPath: "position.x")
                s.fromValue = layer.position.x - 120 * scale
                s.toValue = layer.position.x
                s.beginTime = AVCoreAnimationBeginTimeAtZero + start
                s.duration = 0.35
                layer.add(s, forKey: "reelSlideIn")
            }
            parent.addSublayer(layer)
        }

        for ov in overlays {
            addTextLayer(text: ov.text, fontSize: ov.fontSize, bold: ov.bold, color: ov.color,
                         center: ov.center, start: ov.startSec,
                         end: min(ov.endSec, totalDuration), animation: ov.animation,
                         background: false)
        }
        for sub in subtitles {
            addTextLayer(text: sub.text, fontSize: 17, bold: true, color: .white,
                         center: CGPoint(x: 0.5, y: 0.93), start: sub.start, end: sub.end,
                         animation: "appear", background: true)
        }
        // Dibujo libre quemado.
        for stroke in drawView.strokes {
            guard stroke.points.count > 1 else { continue }
            let path = UIBezierPath()
            for (i, p) in stroke.points.enumerated() {
                let pt = CGPoint(x: p.x * size.width, y: (1 - p.y) * size.height)
                if i == 0 { path.move(to: pt) } else { path.addLine(to: pt) }
            }
            let shape = CAShapeLayer()
            shape.path = path.cgPath
            shape.strokeColor = stroke.color.cgColor
            shape.fillColor = nil
            shape.lineWidth = stroke.width * scale
            shape.lineCap = .round
            shape.lineJoin = .round
            shape.frame = CGRect(origin: .zero, size: size)
            parent.addSublayer(shape)
        }
        return AVVideoCompositionCoreAnimationTool(postProcessingAsVideoLayer: videoLayer, in: parent)
    }

    // MARK: - Vista previa en vivo

    private func rebuildPreview() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            guard let built = self.buildComposition() else {
                self.player.replaceCurrentItem(with: nil)
                return
            }
            let item = AVPlayerItem(asset: built.composition)
            item.videoComposition = built.videoComposition
            item.audioMix = built.audioMix
            self.player.replaceCurrentItem(with: item)
            self.updatePlayheadLabel()
            self.refreshOverlays()
        }
    }

    // MARK: - Subtítulos automáticos (SFSpeechRecognizer)

    @objc private func subtitlesTapped() {
        guard !clips.isEmpty else {
            setStatus(t("Añade clips primero.", "Add clips first."))
            return
        }
        SFSpeechRecognizer.requestAuthorization { [weak self] status in
            guard let self = self else { return }
            guard status == .authorized else {
                self.setStatus(self.t("Reconocimiento de voz no autorizado.",
                                      "Speech recognition not authorized."))
                return
            }
            DispatchQueue.main.async { self.generateSubtitles() }
        }
    }

    private func generateSubtitles() {
        guard let built = buildComposition() else { return }
        setStatus(t("Extrayendo audio para subtítulos…", "Extracting audio for subtitles…"))
        let audioURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("reel-subs-\(UUID().uuidString).m4a")
        guard let session = AVAssetExportSession(asset: built.composition,
                                                 presetName: AVAssetExportPresetAppleM4A) else { return }
        session.outputURL = audioURL
        session.outputFileType = .m4a
        session.audioMix = built.audioMix
        session.exportAsynchronously { [weak self] in
            guard let self = self else { return }
            guard session.status == .completed else {
                self.setStatus(self.t("No se pudo extraer el audio.", "Audio extraction failed."))
                return
            }
            let localeId = self.isES ? "es-ES" : "en-US"
            guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: localeId)),
                  recognizer.isAvailable else {
                self.setStatus(self.t("Reconocedor no disponible para este idioma.",
                                      "Recognizer unavailable for this language."))
                return
            }
            let request = SFSpeechURLRecognitionRequest(url: audioURL)
            request.shouldReportPartialResults = false
            recognizer.recognitionTask(with: request) { [weak self] result, _ in
                guard let self = self else { return }
                if let result = result, result.isFinal {
                    var subs: [ReelSubtitle] = []
                    for seg in result.bestTranscription.segments {
                        let start = seg.timestamp
                        let end = seg.timestamp + seg.duration
                        let text = seg.substring.trimmingCharacters(in: .whitespaces)
                        if !text.isEmpty { subs.append(ReelSubtitle(start: start, end: end, text: text)) }
                    }
                    // Agrupa palabras en frases por pausas > 0,6 s.
                    var grouped: [ReelSubtitle] = []
                    for s in subs {
                        if var last = grouped.last, s.start - last.end < 0.6 {
                            last.end = s.end
                            last.text += " " + s.text
                            grouped[grouped.count - 1] = last
                        } else {
                            grouped.append(s)
                        }
                    }
                    DispatchQueue.main.async {
                        self.subtitles = grouped
                        self.setStatus(String(format: self.t("%d subtítulos generados.",
                                                             "%d subtitles generated."), grouped.count))
                        self.showSubtitleList()
                    }
                }
            }
        }
    }

    private func showSubtitleList() {
        let list = ReelSubtitleListViewController(style: .plain)
        list.subtitles = subtitles
        list.onChange = { [weak self] newSubs in self?.subtitles = newSubs }
        let nav = UINavigationController(rootViewController: list)
        present(nav, animated: true)
    }

    // MARK: - Exportación

    @objc private func exportTapped() {
        guard !clips.isEmpty else {
            setStatus(t("Añade al menos un clip.", "Add at least one clip."))
            return
        }
        guard totalDuration <= 60 else {
            finish(["ok": false, "error": "REEL_TOO_LONG"])
            return
        }
        guard let built = buildComposition(withAnimationTool: true) else {
            finish(["ok": false, "error": "EXPORT_FAILED"])
            return
        }
        setStatus(t("Exportando…", "Exporting…"))
        player.pause()
        let outURL = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("reel-\(UUID().uuidString).mp4")
        guard let session = AVAssetExportSession(asset: built.composition,
                                                 presetName: AVAssetExportPresetHighestQuality) else {
            finish(["ok": false, "error": "EXPORT_FAILED"])
            return
        }
        session.outputURL = outURL
        session.outputFileType = .mp4
        session.videoComposition = built.videoComposition
        session.audioMix = built.audioMix
        session.shouldOptimizeForNetworkUse = true
        session.exportAsynchronously { [weak self] in
            guard let self = self else { return }
            DispatchQueue.main.async {
                guard session.status == .completed else {
                    self.finish(["ok": false, "error": "EXPORT_FAILED"])
                    return
                }
                let attrs = try? FileManager.default.attributesOfItem(atPath: outURL.path)
                let sizeBytes = (attrs?[.size] as? NSNumber)?.intValue ?? 0
                guard sizeBytes <= 25 * 1024 * 1024 else {
                    try? FileManager.default.removeItem(at: outURL)
                    self.finish(["ok": false, "error": "REEL_TOO_BIG"])
                    return
                }
                self.writeCover(built: built) { coverPath in
                    let sound = self.soundSummary()
                    let subs: [[String: Any]] = self.subtitles.map {
                        ["start": $0.start, "end": $0.end, "text": $0.text]
                    }
                    self.finish([
                        "ok": true,
                        "videoPath": outURL.path,
                        "coverPath": coverPath ?? "",
                        "durationSec": built.duration,
                        "sizeBytes": sizeBytes,
                        "width": Int(self.renderSize.width),
                        "height": Int(self.renderSize.height),
                        "aspect": self.aspect,
                        "templateId": self.appliedTemplateId ?? NSNull(),
                        "sound": ["kind": sound.0, "title": sound.1],
                        "subtitles": subs,
                    ])
                }
            }
        }
    }

    private func soundSummary() -> (String, String) {
        if voiceURL != nil && musicURL != nil { return ("mixed", musicTitle ?? "") }
        if voiceURL != nil { return ("voiceover", t("Voz en off", "Voiceover")) }
        if musicURL != nil {
            let kind = (musicKind == "user") ? "user" : (musicKind == "reel" ? "reel" : "library")
            return (kind, musicTitle ?? "")
        }
        let hasAudio = clips.contains { !$0.isImage && !$0.reversed && originalVolume > 0 }
        return hasAudio ? ("original", t("Audio original", "Original audio")) : ("none", "")
    }

    private func writeCover(built: BuiltReel, completion: @escaping (String?) -> Void) {
        let coverURL = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("reel-cover-\(UUID().uuidString).jpg")
        if let img = coverImage, let data = img.jpegData(compressionQuality: 0.85) {
            do {
                try data.write(to: coverURL)
                completion(coverURL.path)
            } catch { completion(nil) }
            return
        }
        let gen = AVAssetImageGenerator(asset: built.composition)
        gen.videoComposition = built.videoComposition
        gen.appliesPreferredTrackTransform = true
        let time = CMTime(seconds: min(0.5, built.duration / 2), preferredTimescale: 600)
        gen.generateCGImagesAsynchronously(forTimes: [NSValue(time: time)]) { _, cg, _, _, _ in
            guard let cg = cg, let data = UIImage(cgImage: cg).jpegData(compressionQuality: 0.85) else {
                completion(nil)
                return
            }
            do {
                try data.write(to: coverURL)
                completion(coverURL.path)
            } catch { completion(nil) }
        }
    }
}
