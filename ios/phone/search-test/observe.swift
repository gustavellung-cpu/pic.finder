// Compiled into the disposable test app, never the shipping app.
#if targetEnvironment(simulator)
extension AppDelegate {
    func observeTest() {
        let target = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("search.json")
        Timer.scheduledTimer(withTimeInterval: 0.6, repeats: true) { [weak self] _ in
            guard let vc = self?.window?.rootViewController as? CAPBridgeViewController, let view = vc.webView else {return}
            view.evaluateJavaScript("JSON.stringify(window.picFinderTest || {phase:'startup',ready:document.readyState})") { value, _ in
                guard let string = value as? String, string.utf8.count < 65536 else { return }
                try? Data(string.utf8).write(to: target, options: .atomic)
            }
        }
    }
}
#else
#error("This harness is only for a disposable iPhone simulator")
#endif
