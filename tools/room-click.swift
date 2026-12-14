// Build on macOS with swiftc tools/room-click.swift -o outputs/Room-Click.command
import AppKit
import Carbon
import Vision

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

struct GameWindow: Equatable {
    let window: AXUIElement
    let frame: CGRect
    let title: String

    func covers(_ point: CGPoint) -> Bool {
        var element: AXUIElement?
        var owner: CFTypeRef?
        guard frame.contains(point),
              AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(point.x),
                                              Float(point.y), &element) == .success,
              let element else { return false }
        if CFEqual(element, window) { return true }
        return AXUIElementCopyAttributeValue(element, kAXWindowAttribute as CFString, &owner) == .success
            && CFEqual(owner, window)
    }

    static func current() -> GameWindow? {
        guard let pid = NSWorkspace.shared.frontmostApplication?.processIdentifier else { return nil }
        func read(_ element: AXUIElement, _ key: String) -> CFTypeRef? {
            var value: CFTypeRef?
            guard AXUIElementCopyAttributeValue(element, key as CFString, &value) == .success else { return nil }
            return value
        }
        guard let focused = read(AXUIElementCreateApplication(pid), kAXFocusedWindowAttribute),
              CFGetTypeID(focused) == AXUIElementGetTypeID() else { return nil }
        let window = focused as! AXUIElement
        var frame = CGRect.zero
        guard let title = read(window, kAXTitleAttribute) as? String,
              !title.isEmpty,
              let origin = read(window, kAXPositionAttribute),
              let size = read(window, kAXSizeAttribute),
              AXValueGetValue(origin as! AXValue, .cgPoint, &frame.origin),
              AXValueGetValue(size as! AXValue, .cgSize, &frame.size) else { return nil }
        return GameWindow(window: window, frame: frame, title: title)
    }
}

func click(_ point: CGPoint) {
    guard let down = CGEvent(mouseEventSource: nil, mouseType: .leftMouseDown,
                             mouseCursorPosition: point, mouseButton: .left),
          let up = CGEvent(mouseEventSource: nil, mouseType: .leftMouseUp,
                           mouseCursorPosition: point, mouseButton: .left) else { fail("Click unavailable.") }
    for event in [down, up] {
        event.flags = []
        event.setIntegerValueField(.mouseEventClickState, value: 1)
        event.post(tap: .cghidEventTap)
    }
}

enum Room: String {
    case descent = "Long Descent"
    case gate = "Fire Gate 7"

    static func parse(_ label: String) -> Room? {
        switch label.lowercased().filter({ !$0.isWhitespace }) {
        case "longdescent", "longdescent7": return .descent
        case "firegate7": return .gate
        default: return nil
        }
    }

    var key: Int { self == .descent ? kVK_ANSI_S : kVK_ANSI_W }
}

// The game draws its title inside a centered 4:3 canvas, outside the AX text tree.
func banner(in game: GameWindow) -> CGRect? {
    var element: AXUIElement?
    guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(),
        Float(game.frame.midX), Float(game.frame.midY), &element) == .success else { return nil }
    for _ in 0..<24 {
        guard let node = element else { break }
        func read(_ key: String) -> CFTypeRef? {
            var value: CFTypeRef?
            AXUIElementCopyAttributeValue(node, key as CFString, &value)
            return value
        }
        if read(kAXRoleAttribute) as? String == "AXWebArea" {
            var view = CGRect.zero
            guard let origin = read(kAXPositionAttribute), let size = read(kAXSizeAttribute),
                  AXValueGetValue(origin as! AXValue, .cgPoint, &view.origin),
                  AXValueGetValue(size as! AXValue, .cgSize, &view.size) else { return nil }
            let width = min(view.width, view.height * 4 / 3)
            guard width > 300 else { return nil }
            return CGRect(x: view.midX - width * 0.265, y: view.midY - width * 0.375,
                          width: width * 0.21, height: width * 0.026).integral
        }
        guard let parent = read(kAXParentAttribute) else { break }
        element = (parent as! AXUIElement)
    }
    return nil
}

func recognize(_ image: CGImage) -> String {
    // Enlarge the small white bitmap lettering before running on-device OCR.
    let width = 1000, height = max(1, image.height * width / image.width)
    guard let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
        bytesPerRow: width, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0),
        let pixels = context.data?.assumingMemoryBound(to: UInt8.self) else { return "" }
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    for i in 0..<(width * height) {
        pixels[i] = UInt8(clamping: (190 - Int(pixels[i])) * 3)
    }
    guard let prepared = context.makeImage() else { return "" }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-US"]
    request.usesLanguageCorrection = false
    do { try VNImageRequestHandler(cgImage: prepared).perform([request]) }
    catch { print(error); return "" }
    return (request.results ?? []).sorted { $0.boundingBox.minX < $1.boundingBox.minX }
        .compactMap { $0.topCandidates(1).first?.string }.joined(separator: " ")
}

enum Action: Equatable { case click, move(Int), wait, stop }

struct Route {
    var clicked: Room?
    var misses = 0

    mutating func next(_ room: Room?) -> Action {
        guard let room else {
            misses += 1
            clicked = nil
            return misses >= 5 ? .stop : .wait
        }
        misses = 0
        guard room == clicked else {
            clicked = room
            return .click
        }
        clicked = nil
        return .move(room.key)
    }
}

func move(_ key: Int) {
    guard let down = CGEvent(keyboardEventSource: nil, virtualKey: CGKeyCode(key), keyDown: true),
          let up = CGEvent(keyboardEventSource: nil, virtualKey: CGKeyCode(key), keyDown: false)
    else { fail("Keystroke unavailable.") }
    down.flags = []
    up.flags = []
    down.post(tap: .cghidEventTap)
    usleep(50000)
    up.post(tap: .cghidEventTap)
}

var timer: Timer?
func stop(_ reason: String) {
    timer?.invalidate()
    timer = nil
    print("OFF — \(reason)")
}

var manualBanner: (GameWindow, CGRect)?
var reading = false
var runID = UUID()

func toggle() {
    if timer != nil { stop("Stopped by shortcut."); return }
    guard let game = GameWindow.current(), game.title.hasPrefix("IdleTK"),
          let point = CGEvent(source: nil)?.location, game.covers(point) else {
        print("Focus IdleTK and put the pointer inside its window.")
        NSSound.beep()
        return
    }
    guard let rect = manualBanner?.0 == game ? manualBanner?.1 : banner(in: game) else {
        print("Hover over the center of the room name and press Option+Shift+2 to mark it.")
        return
    }
    let id = UUID()
    runID = id
    var route = Route()
    print("ON at \(point). Shift+2 to stop.")
    timer = Timer.scheduledTimer(withTimeInterval: 0.75, repeats: true) { _ in
        guard !reading else { return }
        guard GameWindow.current() == game, game.covers(point), game.covers(CGPoint(x: rect.midX, y: rect.midY))
        else { stop("Game window changed or covered."); return }
        guard let image = CGWindowListCreateImage(rect, .optionOnScreenOnly, kCGNullWindowID, .bestResolution)
        else { stop("Cannot read banner. Check Terminal Screen Recording permission."); return }
        reading = true
        let started = ProcessInfo.processInfo.systemUptime
        DispatchQueue.global(qos: .userInitiated).async {
            let label = recognize(image)
            DispatchQueue.main.async {
                reading = false
                guard timer != nil, runID == id else { return }
                guard GameWindow.current() == game, game.covers(point)
                else { stop("Game window changed or covered."); return }
                let flags = CGEventSource.flagsState(.combinedSessionState)
                guard flags.intersection([.maskShift, .maskAlternate, .maskControl, .maskCommand]).isEmpty,
                      ProcessInfo.processInfo.systemUptime - started < 0.75 else { return }
                let room = Room.parse(label)
                switch route.next(room) {
                case .click: click(point)
                case .move(let key):
                    print("\(label) → \(key == kVK_ANSI_W ? "W" : "S")")
                    move(key)
                case .wait: print("Waiting for room label (read “\(label)”).")
                case .stop: stop("Unknown room. Option+Shift+2 over the room name sets its center.")
                }
            }
        }
    }
}

var held = Set<UInt32>()
func handleHotKey(_ call: EventHandlerCallRef?, _ event: EventRef?,
                  _ context: UnsafeMutableRawPointer?) -> OSStatus {
    var key = EventHotKeyID()
    guard GetEventParameter(event, EventParamName(kEventParamDirectObject),
                            EventParamType(typeEventHotKeyID), nil,
                            MemoryLayout<EventHotKeyID>.size, nil, &key) == noErr
    else { return OSStatus(eventNotHandledErr) }
    if GetEventKind(event) == UInt32(kEventHotKeyReleased) {
        held.remove(key.id)
    } else if held.insert(key.id).inserted {
        if key.id == 1 || timer != nil { toggle() }
        else if let game = GameWindow.current(), game.title.hasPrefix("IdleTK"),
                let point = CGEvent(source: nil)?.location, game.covers(point) {
            manualBanner = (game, CGRect(x: point.x - 114, y: point.y - 16, width: 228, height: 32))
            print("Room name marked. Hover over the click target and press Shift+2.")
        }
    }
    return noErr
}

if CommandLine.arguments.contains("--self-test") {
    var route = Route()
    for label in ["Fire Gate 7", "Fire Gate 7", "Long Descent", "Long Descent 7", "FireGate7"] {
        precondition(route.next(Room.parse(label)) == .click)
        let key = label.hasPrefix("Fire") ? kVK_ANSI_W : kVK_ANSI_S
        precondition(route.next(Room.parse(label)) == .move(key))
    }
    precondition(route.next(.descent) == .click)
    precondition(route.next(.gate) == .click)
    for label in ["Fire Gate 6", "Fire Gate 77", "Fire Gate", "", "Long Descent 8"] {
        precondition(route.next(Room.parse(label)) == (label == "Long Descent 8" ? .stop : .wait))
    }
    for name in ["Fire Gate 7", "Long Descent", "Long Descent 7", "Fire Gate 6"] {
        let context = CGContext(data: nil, width: 260, height: 32, bitsPerComponent: 8,
            bytesPerRow: 260, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0)!
        context.setFillColor(gray: 0.05, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: 260, height: 32))
        let line = CTLineCreateWithAttributedString(NSAttributedString(string: name, attributes: [
            .font: NSFont.monospacedSystemFont(ofSize: 17, weight: .medium), .foregroundColor: NSColor.white
        ]))
        context.textPosition = CGPoint(x: 60, y: 10)
        CTLineDraw(line, context)
        let result = recognize(context.makeImage()!)
        print("OCR: \(name) → \(result)")
        if Room.parse(result) != Room.parse(name) { fail("OCR mismatch.") }
    }
    print("Directions, missed moves, changed rooms and unknown labels passed.")
    exit(0)
}

guard AXIsProcessTrusted() && CGPreflightPostEventAccess() else {
    _ = CGRequestPostEventAccess()
    fail("Enable Terminal in System Settings → Privacy & Security → Accessibility, then quit Terminal and reopen Room-Click.command.")
}
guard CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess() else {
    fail("Allow Terminal in Privacy & Security → Screen & System Audio Recording, then quit Terminal and reopen Room-Click.command.")
}
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let target = GetApplicationEventTarget()
var events = [kEventHotKeyPressed, kEventHotKeyReleased].map {
    EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32($0))
}
guard InstallEventHandler(target, handleHotKey, events.count, &events, nil, nil) == noErr
else { fail("Could not install hotkeys.") }
for (index, modifiers) in [shiftKey, shiftKey | optionKey].enumerated() {
    var ref: EventHotKeyRef?
    let key = EventHotKeyID(signature: 0x524F4F4D, id: UInt32(index + 1))
    guard RegisterEventHotKey(UInt32(kVK_ANSI_2), UInt32(modifiers), key, target, 0, &ref) == noErr
    else { fail("Shortcut in use. Check for another copy of Room-Click.") }
}
print("""
OFF — Focus IdleTK, close chat and hover over your click target.
Shift+2 captures your target and starts. Long Descent → S. Fire Gate 7 → W.
If detection fails, hover over the center of the room name and press Option+Shift+2 while stopped.
Shift+2 stops. Control+C in Terminal quits.
Hotkeys work globally. Keep the game visible and unobstructed.
""")
app.run()
