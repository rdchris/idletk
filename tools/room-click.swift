// Build on macOS with swiftc tools/room-click.swift -o outputs/Room-Click.command
import AppKit
import Carbon

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

struct GameWindow: Equatable {
    let window: AXUIElement
    let frame: CGRect
    let title: String
    let pid: pid_t
    let number: CGWindowID

    static func current() -> GameWindow? {
        guard let pid = NSWorkspace.shared.frontmostApplication?.processIdentifier,
              NSRunningApplication(processIdentifier: pid)?.bundleIdentifier == "com.google.Chrome"
        else { return nil }
        func read(_ element: AXUIElement, _ key: String) -> CFTypeRef? {
            var value: CFTypeRef?
            guard AXUIElementCopyAttributeValue(element, key as CFString, &value) == .success else { return nil }
            return value
        }
        let app = AXUIElementCreateApplication(pid)
        guard let focused = read(app, kAXFocusedWindowAttribute) ?? read(app, kAXMainWindowAttribute),
              CFGetTypeID(focused) == AXUIElementGetTypeID() else { return nil }
        let window = focused as! AXUIElement
        var frame = CGRect.zero
        guard let title = read(window, kAXTitleAttribute) as? String, title.hasPrefix("IdleTK"),
              let origin = read(window, kAXPositionAttribute),
              let size = read(window, kAXSizeAttribute),
              AXValueGetValue(origin as! AXValue, .cgPoint, &frame.origin),
              AXValueGetValue(size as! AXValue, .cgSize, &frame.size) else { return nil }
        if let field = read(app, kAXFocusedUIElementAttribute), CFGetTypeID(field) == AXUIElementGetTypeID(),
           let role = read(field as! AXUIElement, kAXRoleAttribute) as? String,
           ["AXTextField", "AXTextArea", "AXComboBox", "AXSearchField"].contains(role) { return nil }
        guard let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                                      kCGNullWindowID) as? [[String: Any]] else { return nil }
        for info in windows {
            guard info[kCGWindowOwnerPID as String] as? pid_t == pid,
                  info[kCGWindowLayer as String] as? Int == 0,
                  let number = info[kCGWindowNumber as String] as? CGWindowID,
                  let bounds = info[kCGWindowBounds as String] as? [String: Any],
                  let rect = CGRect(dictionaryRepresentation: bounds as CFDictionary),
                  abs(rect.midX-frame.midX) < 3, abs(rect.midY-frame.midY) < 3,
                  abs(rect.width-frame.width) < 4, abs(rect.height-frame.height) < 4 else { continue }
            return GameWindow(window: window, frame: frame, title: title, pid: pid, number: number)
        }
        return nil
    }

    var ready: Bool { GameWindow.current() == self }
}

// System clicks follow the same input path as Shift+1. Let macOS route the
// events to the window under the pointer instead of supplying a window ID.
func systemMouseEvent(_ type: CGEventType, at point: CGPoint) -> CGEvent {
    guard let event = CGEvent(mouseEventSource: nil, mouseType: type,
                              mouseCursorPosition: point, mouseButton: .left) else { fail("Click unavailable.") }
    event.flags = []
    if type != .mouseMoved { event.setIntegerValueField(.mouseEventClickState, value: 1) }
    return event
}

func targetExposed(_ point: CGPoint, game: GameWindow) -> Bool {
    // A Chrome canvas may lack AXWindow. Check the window stack directly.
    guard game.frame.contains(point), GameWindow.current() == game,
          let above = CGWindowListCopyWindowInfo([.optionOnScreenAboveWindow, .excludeDesktopElements],
                                                 game.number) as? [[String: Any]] else { return false }
    return !above.contains { info in
        guard info[kCGWindowLayer as String] as? Int != Int(CGWindowLevelForKey(.cursorWindow)),
              (info[kCGWindowAlpha as String] as? Double ?? 1) > 0,
              let bounds = info[kCGWindowBounds as String] as? [String:Any],
              let rect = CGRect(dictionaryRepresentation: bounds as CFDictionary) else { return false }
        return rect.contains(point)
    }
}

func foregroundClick(_ point: CGPoint, in game: GameWindow) -> Bool {
    guard let original = CGEvent(source: nil)?.location,
          !CGEventSource.buttonState(.combinedSessionState, button: .left) else { return false }
    func near(_ position: CGPoint) -> Bool {
        hypot(position.x - point.x, position.y - point.y) < 2
    }
    let displaced = !near(original)
    if displaced {
        guard targetExposed(point, game: game), CGWarpMouseCursorPosition(point) == .success else { return false }
        systemMouseEvent(.mouseMoved, at: point).post(tap: .cghidEventTap)
        usleep(25000)
    }
    defer {
        if displaced, let current = CGEvent(source: nil)?.location, near(current) {
            CGWarpMouseCursorPosition(original)
        }
    }
    guard targetExposed(point, game: game), let actual = CGEvent(source: nil)?.location,
          near(actual), !CGEventSource.buttonState(.combinedSessionState, button: .left) else { return false }
    let down = systemMouseEvent(.leftMouseDown, at: point)
    down.post(tap: .cghidEventTap)
    usleep(45000)
    let up = systemMouseEvent(.leftMouseUp, at: point)
    up.setIntegerValueField(.mouseEventNumber, value: down.getIntegerValueField(.mouseEventNumber))
    up.post(tap: .cghidEventTap)
    if displaced { usleep(15000) }
    return true
}

enum Shortcut: UInt32 {
    case systemClicks = 1, markBanner, markTarget
    var modifiers: Int {
        switch self {
        case .systemClicks: return shiftKey
        case .markBanner: return shiftKey | optionKey
        case .markTarget: return shiftKey | controlKey
        }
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
struct Layout {
    let canvas: CGRect
    init(view: CGRect) {
        let width = min(view.width, view.height * 4 / 3)
        canvas = CGRect(x: view.midX - width/2, y: view.midY - width * 0.375,
                        width: width, height: width * 0.75)
    }
    var banner: CGRect {
        CGRect(x: canvas.midX - canvas.width * 0.265, y: canvas.minY,
               width: canvas.width * 0.21, height: canvas.width * 0.026).integral
    }
}

// Keep the exact Quartz point. Do not infer a click coordinate from the
// in-game cursor sprite or scale a previous mark to a different layout.
struct ClickTarget {
    let point: CGPoint
    let canvas: CGRect

    func resolved(in current: CGRect) -> CGPoint? {
        current == canvas && current.contains(point) ? point : nil
    }
}
var selectedTarget: (game: GameWindow, target: ClickTarget)?

func layout(in game: GameWindow) -> Layout? {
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
            let layout = Layout(view: view)
            return layout.canvas.width > 300 ? layout : nil
        }
        guard let parent = read(kAXParentAttribute) else { break }
        element = (parent as! AXUIElement)
    }
    return nil
}

// Match the bitmap lettering in the game banner at native display scale.
// Work in image coordinates so secondary displays and negative origins are valid.
func recognize(_ image: CGImage) -> String {
    let w = image.width, h = image.height
    guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8,
        bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0),
        let pixels = ctx.data?.assumingMemoryBound(to: UInt8.self) else { return "" }
    ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    for threshold in [200, 165, 225] {
        func ink(_ x: Int, _ y: Int) -> Bool { pixels[y*w+x] >= threshold }
        var spans: [Range<Int>] = []
        var start: Int?
        for x in 0...w {
            if x < w && (0..<h).contains(where: { ink(x,$0) }) {
                if start == nil { start = x }
            } else if let left = start {
                spans.append(left..<x)
                start = nil
            }
        }
        // "Fire Gate 7" has 4+4+1 glyphs, "Long Descent 7" has 4+7+1.
        guard [9,12].contains(spans.count) else { continue }
        let gate = spans.count == 9
        let first = spans[0], last = spans[spans.count-1]
        func rows(_ span: Range<Int>) -> [Int] {
            (0..<h).filter { y in span.contains { ink($0,y) } }
        }
        let cap = rows(first)
        guard let top = cap.first, let bottom = cap.last else { continue }
        let height = bottom-top+1
        guard height >= 7, height < h, cap.count == height,
              abs(first.lowerBound+last.upperBound-w) < w/5,
              abs(last.count-first.count) <= height/3 else { continue }
        func wide(_ span: Range<Int>, _ y: Int) -> Bool {
            span.filter { ink($0,y) }.count * 3 >= span.count * 2
        }
        // Distinguish the top bar of F from the bottom bar of L.
        guard wide(first,top) == gate, wide(first,bottom) != gate,
              first.count * 2 >= height, first.count <= height else { continue }
        let gaps = zip(spans,spans.dropFirst()).map { $1.lowerBound - $0.upperBound }
        guard gaps[3]*2 >= height, gaps.last!*2 >= height,
              gaps.enumerated().allSatisfy({ i,g in i == 3 || i == gaps.count-1 || g*2 < height }) else { continue }
        // Both words start with capitals. Require a 7, including its sloping
        // stroke, so a different tier cannot trigger a movement key.
        let second = rows(spans[4]), digit = rows(last)
        guard let y = second.first, abs(y-top) <= 1,
              let a = digit.first, let b = digit.last, abs(a-top) <= 1, abs(b-bottom) <= 1,
              wide(last,a), !wide(last,b) else { continue }
        let upper = last.filter { ink($0,a+height/4) }
        let lower = last.filter { ink($0,b) }
        guard let left = upper.first, let right = lower.last,
              left >= last.lowerBound + last.count/2, right < last.upperBound - last.count/5,
              upper.count*2 <= last.count, lower.count*2 <= last.count else { continue }
        return gate ? "Fire Gate 7" : "Long Descent 7"
    }
    return ""
}

enum Action: Equatable { case click, move(Int), wait, stop }

struct Route {
    // The demonstration had 17 room transitions in 20 seconds. Six clicks
    // and one movement tick give a nominal 1.155 s between movements.
    static let interval: TimeInterval = 0.165
    static let clicksPerVisit = 6
    private var current: Room?
    private(set) var clicks = 0

    private var pendingMove: (from: Room, deadline: TimeInterval)?

    mutating func next(_ detected: Room?, now: TimeInterval = ProcessInfo.processInfo.systemUptime) -> Action {
        if let pending = pendingMove {
            if now >= pending.deadline { return .stop }
            guard let detected, detected != pending.from else { return .wait }
            pendingMove = nil
        }
        guard let room = detected else { return .wait }
        if current != room {
            current = room
            clicks = 0
        }
        if clicks < Self.clicksPerVisit {
            clicks += 1
            return .click
        }
        clicks = 0
        pendingMove = (room, now + 2)
        return .move(room.key)
    }
}

func move(_ key: Int, to pid: pid_t) {
    guard let down = CGEvent(keyboardEventSource: nil, virtualKey: CGKeyCode(key), keyDown: true),
          let up = CGEvent(keyboardEventSource: nil, virtualKey: CGKeyCode(key), keyDown: false)
    else { fail("Keystroke unavailable.") }
    down.flags = []
    up.flags = []
    down.postToPid(pid)
    usleep(50000)
    up.postToPid(pid)
}

var timer: Timer?
func stop(_ reason: String) {
    timer?.invalidate()
    timer = nil
    print("OFF — \(reason)")
}

var manualBanner: (GameWindow, CGRect)?

func toggle() {
    if timer != nil { stop("Stopped by shortcut."); return }
    guard let game = GameWindow.current(), let view = layout(in: game) else {
        print("Focus the IdleTK game in Chrome and close chat.")
        NSSound.beep()
        return
    }
    guard let mark = selectedTarget, mark.game == game,
          let point = mark.target.resolved(in: view.canvas) else {
        selectedTarget = nil
        print("No target for this layout. Hover over the exact click spot and press Control+Shift+2.")
        NSSound.beep()
        return
    }
    let rect = (manualBanner?.0 == game ? manualBanner?.1 : nil) ?? view.banner
    var route = Route()
    var paused: String?
    func pause(_ reason: String) {
        if paused != reason { print("Paused — \(reason) Will retry automatically.") }
        paused = reason
    }
    print("System clicks — keep IdleTK in front.")
    print("ON at \(point). Chrome window \(game.number). Shift+2 to stop.")
    timer = Timer.scheduledTimer(withTimeInterval: Route.interval, repeats: true) { _ in
        guard let app = NSRunningApplication(processIdentifier: game.pid), !app.isTerminated
        else { stop("Chrome closed."); return }
        if !CGEventSource.flagsState(.combinedSessionState)
            .intersection([.maskShift, .maskControl, .maskAlternate, .maskCommand]).isEmpty {
            pause("Release modifier keys.")
            return
        }
        guard game.ready, layout(in: game)?.canvas == view.canvas else {
            selectedTarget = nil
            stop("Window, focus or layout changed. Mark the target again.")
            return
        }
        // Capture just this window's banner, even when another app covers it.
        guard let image = CGWindowListCreateImage(rect, .optionIncludingWindow, game.number, .bestResolution)
        else { stop("Window capture unavailable. Check Screen Recording access."); return }
        let label = recognize(image)
        guard game.ready else { stop("Chrome selection changed."); return }
        let room = Room.parse(label)
        let action = route.next(room)
        switch action {
        case .wait:
            pause(room == nil ? "Waiting for a readable level 7 banner." : "Waiting for room change.")
        case .stop:
            selectedTarget = nil
            stop("Room change unconfirmed after 2 seconds. Check your position and mark the target again.")
        case .click:
            paused = nil
            let sent = foregroundClick(point, in: game)
            guard sent else { stop("Target covered or cursor moved during click. Check the target before restarting."); return }
            if route.clicks == 1 { print("\(label) → clicking at \(point)") }
        case .move(let key):
            paused = nil
            print("\(label) → \(key == kVK_ANSI_W ? "W" : "S")")
            move(key, to: game.pid)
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
        guard let shortcut = Shortcut(rawValue: key.id) else { return noErr }
        if shortcut == .systemClicks || timer != nil { toggle() }
        else if let game = GameWindow.current(),
                let point = CGEvent(source: nil)?.location, game.frame.contains(point) {
            if shortcut == .markTarget {
                selectedTarget = nil
                guard let view = layout(in: game), view.canvas.contains(point), targetExposed(point, game: game) else {
                    print("Place the pointer inside the uncovered game canvas.")
                    return noErr
                }
                selectedTarget = (game, ClickTarget(point: point, canvas: view.canvas))
                print("Marked exact target \(point). No click sent. Press Shift+2 to start.")
                return noErr
            }
            manualBanner = (game, CGRect(x: point.x - 114, y: point.y - 16, width: 228, height: 32))
            print("Room name marked. Press Shift+2 to start.")
        }
    }
    return noErr
}

if CommandLine.arguments.contains("--self-test") {
    precondition(Shortcut.systemClicks.modifiers == shiftKey)
    precondition(Shortcut.markTarget.modifiers == (shiftKey | controlKey))
    var route = Route()
    for label in ["Fire Gate 7", "Long Descent", "FireGate7", "Long Descent 7", "Fire Gate 7"] {
        for _ in 0..<6 { precondition(route.next(Room.parse(label)!) == .click) }
        let key = label.hasPrefix("Fire") ? kVK_ANSI_W : kVK_ANSI_S
        precondition(route.next(Room.parse(label)!) == .move(key))
    }
    for _ in 0..<5 { precondition(route.next(.descent) == .click) }
    for _ in 0..<6 { precondition(route.next(.gate) == .click) }
    precondition(route.next(.gate) == .move(kVK_ANSI_W))
    var stalled = Route()
    for _ in 0..<6 { precondition(stalled.next(.gate, now: 0) == .click) }
    precondition(stalled.next(.gate, now: 1) == .move(kVK_ANSI_W))
    precondition(stalled.next(nil, now: 1.1) == .wait)
    precondition(stalled.next(.gate, now: 2.9) == .wait)
    precondition(stalled.next(.gate, now: 3) == .stop)
    print("Stalled Fire Gate 7 transition blocks all further clicks and keys.")
    var simulation = Route()
    var location = Room.gate
    var moves = 0
    for tick in 0..<Int(20 / Route.interval) {
        if case .move(let key) = simulation.next(location, now: Double(tick) * Route.interval) {
            precondition(key == (location == .gate ? kVK_ANSI_W : kVK_ANSI_S))
            location = location == .gate ? .descent : .gate
            moves += 1
        }
    }
    precondition(moves == 17)
    print("20-second simulation: 17 moves with six left clicks before each move.")
    for label in ["Fire Gate 6", "Fire Gate 77", "Fire Gate", "", "Long Descent 8"] {
        precondition(Room.parse(label) == nil)
    }
    let saved = CGPoint(x: 4516.375, y: -579.375)
    for kind in [CGEventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
        let system = systemMouseEvent(kind, at: saved)
        precondition(system.type == kind && system.location == saved && system.flags.isEmpty)
        precondition(system.getIntegerValueField(.mouseEventButtonNumber) == 0)
        if kind != .mouseMoved { precondition(system.getIntegerValueField(.mouseEventClickState) == 1) }
    }
    let external = Layout(view: CGRect(x: 3500, y: -1100, width: 1728, height: 942))
    let mark = ClickTarget(point: saved, canvas: external.canvas)
    precondition(selectedTarget == nil)
    precondition(mark.resolved(in: external.canvas) == saved)
    precondition(mark.resolved(in: external.canvas.offsetBy(dx: 1, dy: 0)) == nil)
    precondition(mark.resolved(in: external.canvas.insetBy(dx: 10, dy: 10)) == nil)
    print("Exact marked position and rejection of moved or resized layouts passed.")
    let glyphs: [Character:[Int]] = [
        "L":[16,16,16,16,16,16,31,0], "o":[0,0,14,17,17,17,14,0],
        "n":[0,0,30,17,17,17,17,0], "g":[0,0,15,17,17,15,1,14],
        "D":[30,17,17,17,17,17,30,0], "e":[0,0,14,17,31,16,14,0],
        "s":[0,0,15,16,14,1,30,0], "c":[0,0,14,17,16,17,14,0],
        "t":[0,8,30,8,8,8,6,0], "7":[31,1,2,2,4,4,4,0], "6":[14,16,16,30,17,17,14,0],
        "F":[31,16,16,30,16,16,16,0], "i":[4,0,4,4,4,4,4,0],
        "r":[0,0,22,25,16,16,16,0], "G":[14,17,16,23,17,17,14,0],
        "a":[0,0,14,1,15,17,15,0]
    ]
    // Column positions from the two room banners, including the narrow i.
    let columns = [11,23,34,46,0,64,79,91,103,115,126,136,0,152]
    let widths = [10,7,8,8,0,12,8,8,8,8,8,8,0,10]
    let fireColumns = [50,62,68,76,0,93,109,119,129,0,146]
    let fireWidths = [10,2,6,8,0,12,8,8,8,0,10]
    for name in ["Long Descent 7", "Fire Gate 7", "Fire Gate 6", "Long Descent 6", ""] {
        let ctx = CGContext(data:nil,width:266,height:33,bitsPerComponent:8,bytesPerRow:266,space:CGColorSpaceCreateDeviceGray(),bitmapInfo:0)!
        ctx.setFillColor(gray:1,alpha:1)
        for (i,ch) in name.enumerated() {
            for (row,bits) in (glyphs[ch] ?? []).enumerated() {
                for j in 0..<5 where bits & (16 >> j) != 0 {
                    let base = name.count == 14 ? 46 + columns[i] : 31 + fireColumns[i]
                    let size = name.count == 14 ? widths[i] : fireWidths[i]
                    let x = base + j * size / 5
                    ctx.fill(CGRect(x:x,y:23-row*2,width:base+(j+1)*size/5-x,height:2))
                }
            }
        }
        for scale in [1,2] {
            let width = 266 * scale, height = 33 * scale
            let scaled = CGContext(data:nil,width:width,height:height,bitsPerComponent:8,
                bytesPerRow:width,space:CGColorSpaceCreateDeviceGray(),bitmapInfo:0)!
            scaled.interpolationQuality = .none
            scaled.draw(ctx.makeImage()!, in: CGRect(x:0,y:0,width:width,height:height))
            let result = recognize(scaled.makeImage()!)
            print("Bitmap",scale,name,result)
            precondition(Room.parse(result) == Room.parse(name))
        }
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
for shortcut in [Shortcut.systemClicks, .markBanner, .markTarget] {
    var ref: EventHotKeyRef?
    let key = EventHotKeyID(signature: 0x524F4F4D, id: shortcut.rawValue)
    guard RegisterEventHotKey(UInt32(kVK_ANSI_2), UInt32(shortcut.modifiers), key, target, 0, &ref) == noErr
    else { fail("Shortcut in use. Check for another copy of Room-Click.") }
}
print("""
Room-Click v7 · Six left clicks per move, about 1.16 seconds between moves
OFF — Keep IdleTK in front with chat closed. Shift+2 starts or stops.
First hover over your exact click spot and press Control+Shift+2 to mark it.
Shift+2 uses that point and returns the pointer after each click. No default target.
Option+Shift+2 marks the room name if automatic detection fails.
Long Descent → S. Fire Gate 7 → W. Control+C in Terminal quits.
""")
app.run()
