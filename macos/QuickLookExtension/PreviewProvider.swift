import Foundation
import Quartz
import UniformTypeIdentifiers

@objc(SlateQuickLook_PreviewProvider)
final class PreviewProvider: QLPreviewProvider, QLPreviewingController {
    func providePreview(for request: QLFilePreviewRequest) async throws -> QLPreviewReply {
        let svgText = (try? String(contentsOf: request.fileURL, encoding: .utf8)) ?? ""
        let html = """
        <!doctype html>
        <html>
        <head>
        <meta charset="utf-8">
        <style>
          html, body {
            margin: 0;
            padding: 0;
            width: 100%;
            height: 100%;
            background: #fffcf5;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
          }
          svg {
            width: 100%;
            height: 100%;
            max-width: 100vw;
            max-height: 100vh;
            object-fit: contain;
          }
        </style>
        </head>
        <body>\(svgText)</body>
        </html>
        """

        let reply = QLPreviewReply(
            dataOfContentType: .html,
            contentSize: CGSize(width: 920, height: 600)
        ) { _ in
            return html.data(using: .utf8) ?? Data()
        }
        reply.stringEncoding = .utf8
        return reply
    }
}
