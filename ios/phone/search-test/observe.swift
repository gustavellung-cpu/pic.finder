// Compiled into the disposable test app, never the shipping app.
#if targetEnvironment(simulator)
extension SceneDelegate {
    func observeTest() {
        if ProcessInfo.processInfo.arguments.contains("--read-access-status") {
            let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("authorization.txt")
            let access = PHPhotoLibrary.authorizationStatus(for: .readWrite)
            let value = access == .authorized ? "authorized" : "needs-dialog"
            try? value.write(to: file, atomically: true, encoding: .utf8)
            return
        }
        if ProcessInfo.processInfo.arguments.contains("--photo-authorization-check") {
            // Dedicated launch on a clean simulator. The next launch exercises the app's own controls.
            let controller = UIViewController()
            let label = UILabel()
            controller.view = label
            window?.rootViewController = controller
            PHPhotoLibrary.requestAuthorization(for: .readWrite) { status in
                DispatchQueue.main.async {
                    label.text = status == .authorized ? "Photos authorized" : "Access unavailable"
                }
            }
            return
        }
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let target = folder.appendingPathComponent("search.json")
        let native = ["bundle": Bundle.main.bundleIdentifier ?? "",
                      "system": UIDevice.current.systemVersion,
                      "device": ProcessInfo.processInfo.environment["SIMULATOR_DEVICE_NAME"] ?? "iPhone",
                      "pid": String(ProcessInfo.processInfo.processIdentifier)]
        func save(_ snapshot: [String: Any]) {
            var report = snapshot
            report["native"] = native
            do {
                let data = try JSONSerialization.data(withJSONObject: report, options: [.sortedKeys])
                try data.write(to: target, options: .atomic)
            } catch { NSLog("PicFinder test report: %@", error.localizedDescription) }
        }
        save(["phase": "scene"])
        var pending = false
        Timer.scheduledTimer(withTimeInterval: 0.4, repeats: true) { [weak self] timer in
            guard let scene = self else { timer.invalidate(); return }
            guard !pending, let vc = scene.window?.rootViewController as? CAPBridgeViewController,
                  let view = vc.webView else { return }
            pending = true
            view.evaluateJavaScript("JSON.stringify(window.picFinderTest || {phase:'startup', ready:document.readyState, scheme:location.protocol})") { value, error in
                defer { pending = false }
                guard let string = value as? String, string.utf8.count < 65536,
                      let report = (try? JSONSerialization.jsonObject(with: Data(string.utf8))) as? [String: Any],
                      let phase = report["phase"] as? String else {
                    save(["phase": "webview", "error": error?.localizedDescription ?? "Invalid report"])
                    return
                }
                save(report)
                if phase == "passed" || phase == "failed" { timer.invalidate(); return }
                if ["access", "gallery", "animals", "laptop", "three", "group", "results", "perspectives"].contains(phase),
                   FileManager.default.fileExists(atPath: folder.appendingPathComponent(phase + ".ack").path) {
                    view.evaluateJavaScript("window.picFinderCaptured = '\(phase)'", completionHandler: nil)
                }
            }
        }
    }
}
#else
#error("This harness is only for a disposable iPhone simulator")
#endif
