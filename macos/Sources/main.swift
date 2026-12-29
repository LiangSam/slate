import AppKit
import UniformTypeIdentifiers
import WebKit
import zlib

// MARK: - PNG iTXt Metadata Codec (让 .scapflow 既是全屏高清可预览 PNG，又无损内嵌完整画布数据)

enum ScapflowPngCodec {
    private static let pngSignature: [UInt8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]
    private static let chunkKeyword = "slate-svg"
    private static let legacyKeywords: Set<String> = ["slate-svg", "scapflow-svg"]

    static func isPng(_ data: Data) -> Bool {
        guard data.count >= 8 else { return false }
        return Array(data.prefix(8)) == pngSignature
    }

    /// 把标准 SVG 渲染为 2x Retina 高清 PNG，并把完整 SVG（含 <metadata> JSON）无损嵌入 PNG iTXt 块
    static func encode(svgString: String) -> Data? {
        guard let svgData = svgString.data(using: .utf8),
              let image = NSImage(data: svgData) else { return nil }

        let size = image.size
        let rawW = size.width > 0 ? size.width : 1200
        let rawH = size.height > 0 ? size.height : 800
        // 控制默认 Quick Look 弹窗在舒适的 ~860pt 宽（类似 Scapple 默认大小），写入 144 DPI pHYs 保持 2x 锐利
        let fitScale = min(1.0, 860.0 / max(rawW, rawH))
        let logicalW = max(360, Int((rawW * fitScale).rounded()))
        let logicalH = max(240, Int((rawH * fitScale).rounded()))
        let pixelW = logicalW * 2
        let pixelH = logicalH * 2

        guard let rep = NSBitmapImageRep(
            bitmapDataPlanes: nil,
            pixelsWide: pixelW,
            pixelsHigh: pixelH,
            bitsPerSample: 8,
            samplesPerPixel: 4,
            hasAlpha: true,
            isPlanar: false,
            colorSpaceName: .deviceRGB,
            bytesPerRow: 0,
            bitsPerPixel: 0
        ) else { return nil }
        // 关键：size 设为 1x 逻辑点尺寸，让 macOS Quick Look 按舒适大小开窗且保持 2x Retina 清晰度
        rep.size = NSSize(width: logicalW, height: logicalH)

        NSGraphicsContext.saveGraphicsState()
        if let ctx = NSGraphicsContext(bitmapImageRep: rep) {
            NSGraphicsContext.current = ctx
            ctx.imageInterpolation = .high
            NSColor(calibratedRed: 1.0, green: 0.988, blue: 0.96, alpha: 1.0).setFill()
            NSRect(x: 0, y: 0, width: logicalW, height: logicalH).fill()
            image.draw(in: NSRect(x: 0, y: 0, width: logicalW, height: logicalH), from: .zero, operation: .sourceOver, fraction: 1.0)
        }
        NSGraphicsContext.restoreGraphicsState()

        guard let rawPng = rep.representation(using: .png, properties: [:]) else { return nil }
        let retinaPng = injectPHYs144DPI(into: rawPng)
        return injectITXtChunk(into: retinaPng, keyword: chunkKeyword, text: svgString)
    }

    /// 写入标准 PNG pHYs 块（5669 px/m = 144 DPI），让 macOS Quick Look 按 1x 舒适尺寸开窗、同时保留 2x 高清像素
    private static func injectPHYs144DPI(into pngData: Data) -> Data {
        // IHDR 固定占 8(sig) + 25(IHDR) = 33 字节，在其后插入 pHYs 块
        guard pngData.count > 33 else { return pngData }
        var chunkData = Data()
        var ppm = UInt32(5669).bigEndian // 144 DPI
        chunkData.append(Data(bytes: &ppm, count: 4))
        chunkData.append(Data(bytes: &ppm, count: 4))
        chunkData.append(1) // unit = meter

        let typeBytes = Array("pHYs".utf8)
        var crcInput = Data(typeBytes)
        crcInput.append(chunkData)
        let crcVal = crcInput.withUnsafeBytes { ptr -> UInt32 in
            guard let base = ptr.baseAddress?.assumingMemoryBound(to: Bytef.self) else { return 0 }
            return UInt32(zlib.crc32(0, base, uInt(crcInput.count)))
        }

        var chunk = Data()
        var lenBE = UInt32(chunkData.count).bigEndian
        chunk.append(Data(bytes: &lenBE, count: 4))
        chunk.append(contentsOf: typeBytes)
        chunk.append(chunkData)
        var crcBE = crcVal.bigEndian
        chunk.append(Data(bytes: &crcBE, count: 4))

        var out = Data()
        out.append(pngData.prefix(33))
        out.append(chunk)
        out.append(pngData.dropFirst(33))
        return out
    }

    /// 从 PNG 的 iTXt 块中无损提取回内嵌的 SVG/JSON
    static func extractSvg(from pngData: Data) -> String? {
        guard isPng(pngData) else { return nil }
        let bytes = [UInt8](pngData)
        var offset = 8
        while offset + 12 <= bytes.count {
            let length = Int(UInt32(bytes[offset]) << 24 | UInt32(bytes[offset+1]) << 16 | UInt32(bytes[offset+2]) << 8 | UInt32(bytes[offset+3]))
            let typeStart = offset + 4
            let dataStart = offset + 8
            let nextOffset = dataStart + length + 4
            guard nextOffset <= bytes.count else { break }

            let chunkType = String(bytes: bytes[typeStart..<typeStart+4], encoding: .ascii)
            if chunkType == "iTXt" {
                let chunkBytes = Array(bytes[dataStart..<(dataStart + length)])
                if let nulIdx = chunkBytes.firstIndex(of: 0) {
                    let key = String(bytes: chunkBytes[0..<nulIdx], encoding: .utf8) ?? ""
                    if legacyKeywords.contains(key) {
                        // iTXt layout: keyword\0 compFlag(1) compMethod(1) langTag\0 translatedKey\0 text
                        var p = nulIdx + 3
                        while p < chunkBytes.count && chunkBytes[p] != 0 { p += 1 } // skip langTag
                        p += 1
                        while p < chunkBytes.count && chunkBytes[p] != 0 { p += 1 } // skip translatedKey
                        p += 1
                        if p <= chunkBytes.count {
                            return String(bytes: chunkBytes[p..<chunkBytes.count], encoding: .utf8)
                        }
                    }
                }
            }
            offset = nextOffset
        }
        return nil
    }

    private static func injectITXtChunk(into pngData: Data, keyword: String, text: String) -> Data {
        // 找到 IEND 块（最后 12 字节）在其前插入标准 iTXt 块
        guard pngData.count > 12 else { return pngData }
        var chunkData = Data()
        chunkData.append(contentsOf: keyword.utf8)
        chunkData.append(contentsOf: [0, 0, 0, 0, 0]) // nul + compFlag=0 + compMethod=0 + empty lang\0 + empty trans\0
        chunkData.append(contentsOf: text.utf8)

        let typeBytes = Array("iTXt".utf8)
        var crcInput = Data(typeBytes)
        crcInput.append(chunkData)
        let crcVal = crcInput.withUnsafeBytes { ptr -> UInt32 in
            guard let base = ptr.baseAddress?.assumingMemoryBound(to: Bytef.self) else { return 0 }
            return UInt32(zlib.crc32(0, base, uInt(crcInput.count)))
        }

        var chunk = Data()
        var lenBE = UInt32(chunkData.count).bigEndian
        chunk.append(Data(bytes: &lenBE, count: 4))
        chunk.append(contentsOf: typeBytes)
        chunk.append(chunkData)
        var crcBE = crcVal.bigEndian
        chunk.append(Data(bytes: &crcBE, count: 4))

        var out = Data()
        out.append(pngData.prefix(pngData.count - 12))
        out.append(chunk)
        out.append(pngData.suffix(12))
        return out
    }
}

// MARK: - Local Bundle Scheme Handler (scapflow://app/...)

final class AppSchemeHandler: NSObject, WKURLSchemeHandler {
    private let webRoot: URL

    init(webRoot: URL) {
        self.webRoot = webRoot
        super.init()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(NSError(domain: "ScapFlow", code: 400))
            return
        }

        var relativePath = url.path
        if relativePath.isEmpty || relativePath == "/" {
            relativePath = "/index.html"
        }
        let cleanRel = String(relativePath.dropFirst())
        let fileURL = webRoot.appendingPathComponent(cleanRel)

        guard let data = try? Data(contentsOf: fileURL) else {
            urlSchemeTask.didFailWithError(NSError(domain: "ScapFlow", code: 404))
            return
        }

        let mimeType = Self.mimeType(for: fileURL.pathExtension)
        let response = HTTPURLResponse(
            url: url,
            statusCode: 200,
            httpVersion: "HTTP/1.1",
            headerFields: [
                "Content-Type": mimeType,
                "Content-Length": "\(data.count)",
                "Cache-Control": "no-cache"
            ]
        )!

        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    private static func mimeType(for ext: String) -> String {
        switch ext.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "application/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "svg": return "image/svg+xml; charset=utf-8"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "json": return "application/json; charset=utf-8"
        case "woff2": return "font/woff2"
        default: return "application/octet-stream"
        }
    }
}

// MARK: - Native macOS NSDocument

@objc(Slate_CanvasDocument)
final class CanvasDocument: NSDocument, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private var webView: WKWebView?
    private var isWebReady = false
    private var pendingLoad: (name: String, content: String, path: String?)?
    private var latestSvgContent: String = ""

    override init() {
        super.init()
    }

    override class var autosavesInPlace: Bool {
        return true
    }

    override class var readableTypes: [String] {
        return ["com.bob.slate.canvas", "Slate Canvas", "Scapple Document", "public.svg-image", "SVG Canvas"]
    }

    override class var writableTypes: [String] {
        return ["com.bob.slate.canvas"]
    }

    override func fileNameExtension(forType typeName: String, saveOperation: NSDocument.SaveOperationType) -> String? {
        return "slate"
    }

    override func makeWindowControllers() {
        let contentRect = NSRect(x: 0, y: 0, width: 1240, height: 800)
        let window = NSWindow(
            contentRect: contentRect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.minSize = NSSize(width: 760, height: 520)
        window.tabbingIdentifier = "com.bob.slate.document"
        window.center()

        let config = WKWebViewConfiguration()
        let webRoot = Bundle.main.resourceURL!.appendingPathComponent("web")
        config.setURLSchemeHandler(AppSchemeHandler(webRoot: webRoot), forURLScheme: "scapflow")

        let ucc = WKUserContentController()
        ucc.add(self, name: "scapflow")

        // 注入原生壳标记，前端自动隐藏网页自绘标题栏，完全交给 macOS NSDocument 原生标题栏
        let bootstrapScript = WKUserScript(
            source: "window.__SCAPFLOW_NATIVE__ = true;",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        ucc.addUserScript(bootstrapScript)
        config.userContentController = ucc

        let wv = WKWebView(frame: contentRect, configuration: config)
        wv.autoresizingMask = [.width, .height]
        wv.navigationDelegate = self
        wv.uiDelegate = self
        wv.setValue(false, forKey: "drawsBackground")

        window.contentView = wv
        window.makeFirstResponder(wv)
        self.webView = wv

        let wc = NSWindowController(window: window)
        self.addWindowController(wc)

        if let startURL = URL(string: "scapflow://app/index.html") {
            wv.load(URLRequest(url: startURL))
        }
    }

    // 直接覆写 read(from url:) 确保在读取阶段就能拿到真实文件名与路径（兼容 PNG 内嵌 .scapflow、纯 .svg、.scap）
    override func read(from url: URL, ofType typeName: String) throws {
        let data = try Data(contentsOf: url)
        let text: String
        if ScapflowPngCodec.isPng(data) {
            guard let extracted = ScapflowPngCodec.extractSvg(from: data) else {
                throw NSError(domain: "ScapFlow", code: 2, userInfo: [NSLocalizedDescriptionKey: "该文件不包含 ScapFlow 画布数据"])
            }
            text = extracted
        } else {
            guard let utf8 = String(data: data, encoding: .utf8) else {
                throw NSError(domain: "ScapFlow", code: 1, userInfo: [NSLocalizedDescriptionKey: "无法以 UTF-8 读取文件"])
            }
            text = utf8
        }

        let name = url.lastPathComponent
        let path = url.path
        let lower = name.lowercased()
        if lower.hasSuffix(".slate") || lower.hasSuffix(".scapflow") || lower.hasSuffix(".svg") {
            self.latestSvgContent = text
        }
        self.pendingLoad = (name: name, content: text, path: path)
        if isWebReady {
            deliverPendingLoad()
        }
    }

    // 写入纯净轻巧的矢量 .slate（SVG + <metadata> JSON，由内置 SlateQuickLook.appex 全屏矢量预览）
    override func data(ofType typeName: String) throws -> Data {
        let svgToSave = latestSvgContent.isEmpty
            ? """
            <?xml version="1.0" encoding="UTF-8"?>
            <svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
              <rect x="0" y="0" width="800" height="500" fill="#fffcf5"/>
            </svg>
            """
            : latestSvgContent
        return svgToSave.data(using: .utf8)!
    }

    // MARK: - WebKit Bridge

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // 等待前端 React 挂载完监听器后主动发送 { type: "ready" } 握手，避免异步模块竞态丢消息
    }

    private func handleWebReady() {
        guard !isWebReady else { return }
        isWebReady = true
        pushRecentFiles()
        if pendingLoad != nil {
            deliverPendingLoad()
        } else {
            webView?.evaluateJavaScript("window.__scapflowNativeReceive?.({ type: 'init-blank', title: \(jsonLiteral(self.displayName ?? "未命名画布")) })", completionHandler: nil)
        }
    }

    private func pushRecentFiles() {
        let urls = NSDocumentController.shared.recentDocumentURLs.filter {
            FileManager.default.fileExists(atPath: $0.path)
        }.prefix(6)
        let items: [[String: String]] = urls.map { url in
            [
                "name": url.lastPathComponent,
                "path": url.path,
                "folder": url.deletingLastPathComponent().lastPathComponent
            ]
        }
        let payload: [String: Any] = ["type": "recent-files", "files": items]
        if let data = try? JSONSerialization.data(withJSONObject: payload),
           let json = String(data: data, encoding: .utf8) {
            webView?.evaluateJavaScript("window.__scapflowNativeReceive?.(\(json))", completionHandler: nil)
        }
    }

    private func deliverPendingLoad() {
        guard let payload = pendingLoad, let wv = webView else { return }
        pendingLoad = nil
        let dict: [String: Any] = [
            "type": "load-file",
            "name": payload.name,
            "content": payload.content,
            "path": payload.path ?? ""
        ]
        if let jsonData = try? JSONSerialization.data(withJSONObject: dict),
           let jsonStr = String(data: jsonData, encoding: .utf8) {
            wv.evaluateJavaScript("window.__scapflowNativeReceive?.(\(jsonStr))", completionHandler: nil)
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "scapflow",
              let body = message.body as? [String: Any],
              let type = body["type"] as? String else { return }

        switch type {
        case "ready":
            handleWebReady()
        case "sync-svg":
            if let svg = body["svg"] as? String {
                let dirty = (body["dirty"] as? Bool) ?? false
                guard dirty || latestSvgContent.isEmpty else { return }
                let changed = (svg != latestSvgContent)
                latestSvgContent = svg
                if dirty && changed {
                    self.updateChangeCount(.changeDone)
                }
            }
        case "pick-vault-folder":
            pickVaultFolder()
        case "read-md":
            handleReadMd(body: body)
        case "open-recent":
            if let path = body["path"] as? String {
                let url = URL(fileURLWithPath: path)
                let shouldCloseBlank = (self.fileURL == nil && !self.isDocumentEdited)
                NSDocumentController.shared.openDocument(withContentsOf: url, display: true) { _, _, _ in
                    if shouldCloseBlank {
                        DispatchQueue.main.async {
                            self.close()
                        }
                    }
                }
            }
        case "trigger-open-dialog":
            let shouldCloseBlank = (self.fileURL == nil && !self.isDocumentEdited)
            let panel = NSOpenPanel()
            panel.canChooseFiles = true
            panel.canChooseDirectories = false
            panel.allowsMultipleSelection = true
            NSDocumentController.shared.beginOpenPanel(panel, forTypes: CanvasDocument.readableTypes) { result in
                guard result == NSApplication.ModalResponse.OK.rawValue else { return }
                let urls = panel.urls
                guard !urls.isEmpty else { return }
                for url in urls {
                    NSDocumentController.shared.openDocument(withContentsOf: url, display: true) { _, _, _ in }
                }
                if shouldCloseBlank {
                    DispatchQueue.main.async {
                        self.close()
                    }
                }
            }
        case "open-external":
            if let urlStr = body["url"] as? String, let url = URL(string: urlStr) {
                NSWorkspace.shared.open(url)
            }
        default:
            break
        }
    }

    // WKWebView 拦截 target="_blank" 超链接，直接用默认浏览器打开
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url {
            NSWorkspace.shared.open(url)
        }
        return nil
    }

    // 原生挂载本地笔记库目录（如 /Users/bob/myObsidian），递归扫描 .md 文件传给前端
    private func pickVaultFolder() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.allowsMultipleSelection = false
        panel.prompt = "挂载笔记库"
        panel.message = "选择你的 FSNotes / Obsidian 笔记目录"
        guard panel.runModal() == .OK, let folderURL = panel.url else { return }

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            var entries: [[String: String]] = []
            let fm = FileManager.default
            if let enumerator = fm.enumerator(
                at: folderURL,
                includingPropertiesForKeys: [.isRegularFileKey],
                options: [.skipsHiddenFiles]
            ) {
                let basePath = folderURL.path.hasSuffix("/") ? folderURL.path : folderURL.path + "/"
                for case let fileURL as URL in enumerator {
                    if fileURL.path.contains("/node_modules/") { continue }
                    if fileURL.pathExtension.lowercased() == "md" {
                        let rel = fileURL.path.replacingOccurrences(of: basePath, with: "")
                        entries.append([
                            "name": fileURL.lastPathComponent,
                            "relativePath": rel,
                            "fullPath": fileURL.path
                        ])
                    }
                }
            }
            entries.sort { ($0["name"] ?? "").localizedStandardCompare($1["name"] ?? "") == .orderedAscending }

            let payload: [String: Any] = [
                "type": "vault-loaded",
                "vaultName": folderURL.lastPathComponent,
                "files": entries
            ]
            DispatchQueue.main.async {
                guard let wv = self?.webView,
                      let data = try? JSONSerialization.data(withJSONObject: payload),
                      let json = String(data: data, encoding: .utf8) else { return }
                wv.evaluateJavaScript("window.__scapflowNativeReceive?.(\(json))", completionHandler: nil)
            }
        }
    }

    // 读取单篇笔记库 .md 内容（供前端点击插入或 [[双链]] 展开）
    func readLocalMarkdown(path: String, requestId: String) {
        let content = (try? String(contentsOfFile: path, encoding: .utf8)) ?? ""
        let payload: [String: Any] = [
            "type": "md-content",
            "requestId": requestId,
            "content": content
        ]
        if let data = try? JSONSerialization.data(withJSONObject: payload),
           let json = String(data: data, encoding: .utf8) {
            webView?.evaluateJavaScript("window.__scapflowNativeReceive?.(\(json))", completionHandler: nil)
        }
    }

    func sendMenuAction(_ action: String) {
        webView?.evaluateJavaScript("window.__scapflowNativeReceive?.({ type: 'menu-action', action: \(jsonLiteral(action)) })", completionHandler: nil)
    }

    private func jsonLiteral(_ str: String) -> String {
        if let data = try? JSONSerialization.data(withJSONObject: [str]),
           let arr = String(data: data, encoding: .utf8),
           arr.count >= 2 {
            return String(arr.dropFirst().dropLast())
        }
        return "\"\""
    }
}

// 扩展消息处理：支持前端按需读取某篇本地 .md 文件
extension CanvasDocument {
    func handleReadMd(body: [String: Any]) {
        if let path = body["path"] as? String, let reqId = body["requestId"] as? String {
            readLocalMarkdown(path: path, requestId: reqId)
        }
    }
}

// MARK: - AppDelegate & Native macOS Menus

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMainMenu()
    }

    func applicationShouldOpenUntitledFile(_ sender: NSApplication) -> Bool {
        return true
    }

    @objc func forwardCanvasAction(_ sender: NSMenuItem) {
        guard let action = sender.representedObject as? String else { return }
        // 语言切换广播到所有打开的 Slate 窗口
        if action == "lang-zh" || action == "lang-en" {
            for doc in NSDocumentController.shared.documents {
                (doc as? CanvasDocument)?.sendMenuAction(action)
            }
            return
        }
        guard let doc = NSDocumentController.shared.currentDocument as? CanvasDocument else { return }
        doc.sendMenuAction(action)
    }

    private func buildMainMenu() {
        let mainMenu = NSMenu()

        // 1. App Menu
        let appMenuItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "关于 Slate", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        let langMenuItem = NSMenuItem(title: "语言 / Language", action: nil, keyEquivalent: "")
        let langMenu = NSMenu(title: "语言 / Language")
        let zhItem = langMenu.addItem(withTitle: "简体中文", action: #selector(forwardCanvasAction(_:)), keyEquivalent: "")
        zhItem.representedObject = "lang-zh"
        let enItem = langMenu.addItem(withTitle: "English", action: #selector(forwardCanvasAction(_:)), keyEquivalent: "")
        enItem.representedObject = "lang-en"
        langMenuItem.submenu = langMenu
        appMenu.addItem(langMenuItem)
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "隐藏 Slate", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let hideOthers = appMenu.addItem(withTitle: "隐藏其他", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(withTitle: "显示全部", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "退出 Slate", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu
        mainMenu.addItem(appMenuItem)

        // 2. File Menu (原生 NSDocument 全套生命周期 + 打开最近使用的文件)
        let fileMenuItem = NSMenuItem()
        let fileMenu = NSMenu(title: "文件")
        fileMenu.addItem(withTitle: "新建", action: #selector(NSDocumentController.newDocument(_:)), keyEquivalent: "n")
        fileMenu.addItem(withTitle: "打开...", action: #selector(NSDocumentController.openDocument(_:)), keyEquivalent: "o")

        let recentMenuItem = NSMenuItem(title: "打开最近使用的文件", action: nil, keyEquivalent: "")
        let recentMenu = NSMenu(title: "打开最近使用的文件")
        recentMenu.perform(Selector(("_setMenuName:")), with: "NSRecentDocumentsMenu")
        recentMenu.addItem(withTitle: "清除菜单", action: #selector(NSDocumentController.clearRecentDocuments(_:)), keyEquivalent: "")
        recentMenuItem.submenu = recentMenu
        fileMenu.addItem(recentMenuItem)

        fileMenu.addItem(.separator())
        fileMenu.addItem(withTitle: "关闭", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        fileMenu.addItem(withTitle: "保存", action: #selector(NSDocument.save(_:)), keyEquivalent: "s")
        let saveAs = fileMenu.addItem(withTitle: "另存为...", action: #selector(NSDocument.saveAs(_:)), keyEquivalent: "S")
        saveAs.keyEquivalentModifierMask = [.command, .shift]
        fileMenu.addItem(.separator())
        let exportMd = fileMenu.addItem(withTitle: "复制为 Markdown 大纲", action: #selector(forwardCanvasAction(_:)), keyEquivalent: "M")
        exportMd.keyEquivalentModifierMask = [.command, .shift]
        exportMd.representedObject = "export-md"
        fileMenuItem.submenu = fileMenu
        mainMenu.addItem(fileMenuItem)

        // 3. Edit Menu
        let editMenuItem = NSMenuItem()
        let editMenu = NSMenu(title: "编辑")
        let undoItem = editMenu.addItem(withTitle: "撤销", action: #selector(forwardCanvasAction(_:)), keyEquivalent: "z")
        undoItem.representedObject = "undo"
        let redoItem = editMenu.addItem(withTitle: "重做", action: #selector(forwardCanvasAction(_:)), keyEquivalent: "Z")
        redoItem.keyEquivalentModifierMask = [.command, .shift]
        redoItem.representedObject = "redo"
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "复制", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        let selectAll = editMenu.addItem(withTitle: "全选", action: #selector(forwardCanvasAction(_:)), keyEquivalent: "a")
        selectAll.representedObject = "select-all"
        editMenuItem.submenu = editMenu
        mainMenu.addItem(editMenuItem)

        // 4. View Menu
        let viewMenuItem = NSMenuItem()
        let viewMenu = NSMenu(title: "视图")
        let vaultItem = viewMenu.addItem(withTitle: "显示 / 隐藏笔记库", action: #selector(forwardCanvasAction(_:)), keyEquivalent: "B")
        vaultItem.keyEquivalentModifierMask = [.command, .shift]
        vaultItem.representedObject = "toggle-vault"
        viewMenu.addItem(.separator())
        let fs = viewMenu.addItem(withTitle: "进入全屏幕", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fs.keyEquivalentModifierMask = [.command, .control]
        viewMenuItem.submenu = viewMenu
        mainMenu.addItem(viewMenuItem)

        // 5. Window Menu (支持 macOS 原生合并所有窗口！)
        let windowMenuItem = NSMenuItem()
        let windowMenu = NSMenu(title: "窗口")
        windowMenu.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "缩放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        windowMenu.addItem(.separator())
        windowMenu.addItem(withTitle: "合并所有窗口", action: #selector(NSWindow.mergeAllWindows(_:)), keyEquivalent: "")
        windowMenu.addItem(.separator())
        windowMenu.addItem(withTitle: "前置全部窗口", action: #selector(NSApplication.arrangeInFront(_:)), keyEquivalent: "")
        windowMenuItem.submenu = windowMenu
        mainMenu.addItem(windowMenuItem)

        NSApp.mainMenu = mainMenu
        NSApp.windowsMenu = windowMenu
    }
}

// MARK: - Entry Point

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
