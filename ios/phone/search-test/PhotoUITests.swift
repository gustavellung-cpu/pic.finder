import XCTest

#if targetEnvironment(simulator)
final class PhotoUITests: XCTestCase {
    func testPhotosAccess() {
        let app = XCUIApplication()
        app.launchArguments = ["--photo-authorization-check"]
        app.launch()
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let approve = springboard.buttons["Allow Full Access"].firstMatch
        guard approve.waitForExistence(timeout: 90) else {
            XCTFail("No full access button on the simulator")
            return
        }
        approve.tap()
        XCTAssertTrue(app.staticTexts["Photos authorized"].waitForExistence(timeout: 45))
        app.terminate()
    }
}
#else
#error("Simulator-only UI test")
#endif
