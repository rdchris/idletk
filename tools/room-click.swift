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

    // Chrome's canvas can return an AX child without an AXWindow attribute.
    // Check the front-to-back window order in global display coordinates instead.
    func obstruction(at point: CGPoint, banner: CGRect) -> String? {
        var pid: pid_t = 0
        guard AXUIElementGetPid(window, &pid) == .success,
              let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                                       kCGNullWindowID) as? [[String: Any]]
        else { return "Cannot verify visible windows." }
        for info in windows {
            guard info[kCGWindowLayer as String] as? Int != Int(CGWindowLevelForKey(.cursorWindow)),
                  let bounds = info[kCGWindowBounds as String] as? [String: Any],
                  let rect = CGRect(dictionaryRepresentation: bounds as CFDictionary),
                  (info[kCGWindowAlpha as String] as? Double ?? 1) > 0 else { continue }
            if info[kCGWindowOwnerPID as String] as? pid_t == pid,
               info[kCGWindowLayer as String] as? Int == 0,
               abs(rect.midX-frame.midX) < 3, abs(rect.midY-frame.midY) < 3,
               abs(rect.width-frame.width) < 4, abs(rect.height-frame.height) < 4 {
                return rect.contains(point) && rect.contains(banner) ? nil : "Target or banner outside game window."
            }
            if rect.contains(point) { return "Click position covered by another window." }
            if rect.intersects(banner) { return "Room banner covered by another window." }
        }
        return "Cannot locate IdleTK window on screen."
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

func toggle() {
    if timer != nil { stop("Stopped by shortcut."); return }
    guard let game = GameWindow.current(), game.title.hasPrefix("IdleTK"),
          let point = CGEvent(source: nil)?.location, game.frame.contains(point) else {
        print("Focus IdleTK and put the pointer inside its window.")
        NSSound.beep()
        return
    }
    guard let rect = manualBanner?.0 == game ? manualBanner?.1 : banner(in: game) else {
        print("Hover over the center of the room name and press Option+Shift+2 to mark it.")
        return
    }
    var route = Route()
    var blocked = 0
    print("ON at \(point). Banner \(rect). Shift+2 to stop.")
    timer = Timer.scheduledTimer(withTimeInterval: 0.75, repeats: true) { _ in
        guard let current = GameWindow.current(), current.window == game.window,
              current.title == game.title else { stop("IdleTK lost focus or the tab changed."); return }
        guard current.frame == game.frame else { stop("Game window moved or resized."); return }
        if let obstruction = game.obstruction(at: point, banner: rect) {
            blocked += 1
            route.clicked = nil
            if blocked >= 5 { stop(obstruction) }
            else { print("Paused — \(obstruction)") }
            return
        }
        blocked = 0
        let flags = CGEventSource.flagsState(.combinedSessionState)
        guard flags.intersection([.maskShift, .maskAlternate, .maskControl, .maskCommand]).isEmpty
        else { print("Paused — release modifier keys."); return }
        guard let image = CGWindowListCreateImage(rect, .optionOnScreenOnly, kCGNullWindowID, .bestResolution)
        else { stop("Cannot read banner. Check Terminal Screen Recording permission."); return }
        let label = recognize(image)
        guard GameWindow.current() == game else { stop("Game lost focus during capture."); return }
        switch route.next(Room.parse(label)) {
        case .click:
            print("\(label) → click")
            click(point)
        case .move(let key):
            print("\(label) → \(key == kVK_ANSI_W ? "W" : "S")")
            move(key)
        case .wait: print("Waiting for the Long Descent 7 or Fire Gate 7 banner.")
        case .stop: stop("Unknown room. Option+Shift+2 over the room name sets its center.")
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
                let point = CGEvent(source: nil)?.location, game.frame.contains(point) {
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
    // Column positions measured from the 174 × 24 Long Descent 7 banner.
    let columns = [11,23,34,46,0,64,79,91,103,115,126,136,0,152]
    let widths = [10,7,8,8,0,12,8,8,8,8,8,8,0,10]
    for name in ["Long Descent 7", "Fire Gate 7", "Fire Gate 6", "Long Descent 6", ""] {
        let ctx = CGContext(data:nil,width:266,height:33,bitsPerComponent:8,bytesPerRow:266,space:CGColorSpaceCreateDeviceGray(),bitmapInfo:0)!
        ctx.setFillColor(gray:1,alpha:1)
        for (i,ch) in name.enumerated() {
            for (row,bits) in (glyphs[ch] ?? []).enumerated() {
                for j in 0..<5 where bits & (16 >> j) != 0 {
                    let base = name.count == 14 ? 46 + columns[i] : 133 - name.count * 6 + i * 12
                    let size = name.count == 14 ? widths[i] : 10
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
for (index, modifiers) in [shiftKey, shiftKey | optionKey].enumerated() {
    var ref: EventHotKeyRef?
    let key = EventHotKeyID(signature: 0x524F4F4D, id: UInt32(index + 1))
    guard RegisterEventHotKey(UInt32(kVK_ANSI_2), UInt32(modifiers), key, target, 0, &ref) == noErr
    else { fail("Shortcut in use. Check for another copy of Room-Click.") }
}
print("""
Room-Click v3 · Pixel detection
OFF — Focus IdleTK, close chat and hover over your click target.
Shift+2 captures your target and starts. Long Descent → S. Fire Gate 7 → W.
If detection fails, hover over the center of the room name and press Option+Shift+2 while stopped.
Shift+2 stops. Control+C in Terminal quits.
Hotkeys work globally. Keep the game visible and unobstructed.
""")
app.run()
