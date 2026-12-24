import Photos

// Only the app's local top-level document gets a PhotoKit bridge. No write APIs.
final class PicFinderController: CAPBridgeViewController {
    private let photos = PhotoLibraryBridge()
    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        configuration.userContentController.addScriptMessageHandler(photos, contentWorld: .page, name: "photoLibrary")
        configuration.setURLSchemeHandler(photos, forURLScheme: "pf-photo")
        return super.webView(with: frame, configuration: configuration)
    }
}

final class PhotoLibraryBridge: NSObject, WKScriptMessageHandlerWithReply, WKURLSchemeHandler, PHPhotoLibraryChangeObserver {
    private weak var page: WKWebView?
    private var library: PHFetchResult<PHAsset>?
    private var token = ""
    private var cloud = false
    private var observing = false
    private let images = PHImageManager.default()
    private var requests = [ObjectIdentifier: PHImageRequestID]()
    private var analysisRequest: PHImageRequestID?
    private var access: String {
        switch PHPhotoLibrary.authorizationStatus(for: .readWrite) {
        case .authorized: return "full"
        case .limited: return "limited"
        case .notDetermined: return "ask"
        default: return "denied"
        }
    }
    private var readable: Bool { access == "full" || access == "limited" }
    private func local(_ url: URL?) -> Bool {
        url?.scheme == "capacitor" && url?.host == "localhost"
    }
    private func reset() {
        token = ""
        library = nil
        if let id = analysisRequest { images.cancelImageRequest(id); analysisRequest = nil }
        for id in requests.values { images.cancelImageRequest(id) }
        if observing { PHPhotoLibrary.shared().unregisterChangeObserver(self); observing = false }
    }
    func photoLibraryDidChange(_ change: PHChange) {
        DispatchQueue.main.async { [weak self] in
            guard let self, let result = self.library, let page = self.page, self.local(page.url),
                  !self.readable || change.changeDetails(for: result) != nil else { return }
            page.evaluateJavaScript("window.dispatchEvent(new Event('pf-library-change'))", completionHandler: nil)
        }
    }
    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, local(message.webView?.url),
              let args = message.body as? [String: Any], let action = args["action"] as? String else {
            reply(nil, "Invalid source"); return
        }
        page = message.webView
        switch action {
        case "access":
            guard access == "ask", args["request"] as? Bool == true else { reply(access, nil); return }
            PHPhotoLibrary.requestAuthorization(for: .readWrite) { _ in
                DispatchQueue.main.async { reply(self.access, nil) }
            }
        case "settings":
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            reply(true, nil)
        case "stop":
            reset()
            reply(true, nil)
        case "start":
            reset()
            guard readable else { reply(nil, "Permission required"); return }
            let options = PHFetchOptions()
            options.includeHiddenAssets = false
            options.includeAllBurstAssets = true
            options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
            library = PHAsset.fetchAssets(with: .image, options: options)
            token = UUID().uuidString.lowercased()
            cloud = args["cloud"] as? Bool == true
            PHPhotoLibrary.shared().register(self)
            observing = true
            reply(["token": token, "count": library?.count ?? 0], nil)
        case "page", "analyze":
            guard readable, args["token"] as? String == token, let library,
                  let slot = args["slot"] as? Int, slot >= 0, slot < library.count else {
                reply(nil, "Snapshot expired"); return
            }
            if action == "page" {
                let rows: [[String: Any]] = (slot..<min(slot + 100, library.count)).map { i in
                    let a = library.object(at: i)
                    return ["id": a.localIdentifier, "slot": i, "width": a.pixelWidth, "height": a.pixelHeight,
                            "created": a.creationDate?.timeIntervalSince1970 ?? 0,
                            "modified": a.modificationDate?.timeIntervalSince1970 ?? 0]
                }
                reply(rows, nil)
            } else {
                let session = token
                analysisRequest = request(library.object(at: slot), size: 360) { [weak self] data in
                    guard let self, self.token == session, self.readable else { reply(nil, "Cancelled"); return }
                    self.analysisRequest = nil
                    if let data { reply("data:image/jpeg;base64," + data.base64EncodedString(), nil) }
                    else { reply(nil, "Photo unavailable") }
                }
            }
        default: reply(nil, "Unknown operation")
        }
    }
    private func request(_ asset: PHAsset, size: CGFloat, done: @escaping (Data?) -> Void) -> PHImageRequestID {
        let options = PHImageRequestOptions()
        options.deliveryMode = .highQualityFormat
        options.resizeMode = .exact
        options.isNetworkAccessAllowed = cloud
        let ratio = min(1, size / CGFloat(max(1, max(asset.pixelWidth, asset.pixelHeight))))
        let dimensions = CGSize(width: max(1, CGFloat(asset.pixelWidth) * ratio),
                                height: max(1, CGFloat(asset.pixelHeight) * ratio))
        var delivered = false
        var timer: Timer?
        let id = images.requestImage(for: asset, targetSize: dimensions, contentMode: .aspectFit, options: options) { image, info in
            if (info?[PHImageResultIsDegradedKey] as? Bool) == true && image != nil { return }
            DispatchQueue.main.async {
                guard !delivered else { return }
                delivered = true
                timer?.invalidate()
                timer = nil
                done(image?.jpegData(compressionQuality: 0.88))
            }
        }
        timer = Timer.scheduledTimer(withTimeInterval: cloud ? 60 : 15, repeats: false) { [weak self] _ in
            guard !delivered else { return }
            delivered = true
            self?.images.cancelImageRequest(id)
            done(nil)
        }
        return id
    }
    // Opaque per-scan URLs allow lazy loading. No originals or file paths cross the bridge.
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard local(webView.url), readable, let library, let url = task.request.url,
              url.host == token, let slot = Int(url.lastPathComponent), slot >= 0, slot < library.count else {
            task.didFailWithError(URLError(.noPermissionsToReadFile)); return
        }
        let key = ObjectIdentifier(task as AnyObject)
        requests[key] = request(library.object(at: slot), size: url.query == "large" ? 1600 : 460) { [weak self] data in
            guard let self, self.requests.removeValue(forKey: key) != nil else { return }
            guard let data, self.readable, self.token == url.host else {
                task.didFailWithError(URLError(.resourceUnavailable)); return
            }
            task.didReceive(URLResponse(url: url, mimeType: "image/jpeg", expectedContentLength: data.count, textEncodingName: nil))
            task.didReceive(data)
            task.didFinish()
        }
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        if let id = requests.removeValue(forKey: ObjectIdentifier(task as AnyObject)) { images.cancelImageRequest(id) }
    }
}
