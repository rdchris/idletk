// Build on macOS: swiftc tools/room-click.swift -o outputs/Room-Click.command
import AppKit
import Carbon
import Vision

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

func nowMS() -> UInt64 { DispatchTime.now().uptimeNanoseconds / 1_000_000 }

enum Room {
    case descent, gate
    var key: Int { self == .descent ? kVK_ANSI_S : kVK_ANSI_W }

    static func parse(_ text: String, bitmap: String = "") -> Room? {
        func matches(_ pattern: String) -> Bool {
            text.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil
        }
        let south = matches(#"\blong\s+[do]escent\b"#) || bitmap == "Long Descent 7"
        let north = matches(#"\b(?:fire|first)\s+gate\b"#)
            || matches(#"(?m)^[ \t]*fire[ \t]+[0-9]+[ \t]*\r?$"#) || bitmap == "Fire Gate 7"
        guard north != south else { return nil }
        return north ? .gate : .descent
    }
}

// W heads into Long Descent. Check sooner on arrival and while waiting
// to retry S. Only add an occasional pause on the return trip to Fire Gate.
func checkDelay(afterMove from: Room? = nil, observed: Room? = nil,
                pause: Bool = Int.random(in: 1...16) == 1) -> Int {
    if from == .gate || observed == .descent { return .random(in: 350...450) }
    let normal = Int.random(in: 450...600)
    return from == .descent && pause ? normal + Int.random(in: 200...350) : normal
}

// Only successful key-downs advance this state. A delayed camera or OCR result
// cannot turn a frame captured during cooldown into an eligible move.
struct Recovery {
    private var last: Room?
    private var deadline: UInt64 = 0

    func eligible(_ room: Room?, captured: UInt64) -> Room? {
        guard let room, room != last || captured >= deadline else { return nil }
        return room
    }

    mutating func sent(_ room: Room, at time: UInt64, delay: UInt64? = nil) {
        let base = delay ?? UInt64.random(in: room == .descent ? 850...1050 : 1400...1700)
        deadline = time + (room == last ? 2 * base : base)
        last = room
    }
}

func read(_ node: AXUIElement, _ key: String) -> CFTypeRef? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(node, key as CFString, &value) == .success else { return nil }
    return value
}

func element(_ node: AXUIElement, _ key: String) -> AXUIElement? {
    guard let item = read(node, key), CFGetTypeID(item) == AXUIElementGetTypeID() else { return nil }
    return (item as! AXUIElement)
}

func bounds(_ node: AXUIElement) -> CGRect? {
    var rect = CGRect.zero
    guard let p = read(node, kAXPositionAttribute), let s = read(node, kAXSizeAttribute),
          CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID(),
          AXValueGetValue(p as! AXValue, .cgPoint, &rect.origin),
          AXValueGetValue(s as! AXValue, .cgSize, &rect.size), !rect.isEmpty else { return nil }
    return rect
}

struct Anchor {
    let offset: CGPoint
    let viewport: CGRect

    init?(point: CGPoint, window: CGRect, page: CGRect) {
        guard window.contains(point), page.contains(point) else { return nil }
        offset = CGPoint(x: point.x - window.minX, y: point.y - window.minY)
        viewport = page.offsetBy(dx: -window.minX, dy: -window.minY)
    }

    func resolve(window: CGRect, page: CGRect) -> CGPoint? {
        let point = CGPoint(x: window.minX + offset.x, y: window.minY + offset.y)
        guard page.offsetBy(dx: -window.minX, dy: -window.minY) == viewport,
              window.contains(point), page.contains(point) else { return nil }
        return point
    }
}

func pageURL(_ page: AXUIElement) -> URL? {
    let value = read(page, kAXURLAttribute)
    if let url = value as? URL { return url }
    return (value as? String).flatMap { URL(string: $0) }
}

struct Game {
    let app: AXUIElement
    let window: AXUIElement
    let page: AXUIElement
    let pid: pid_t
    let number: CGWindowID
    let anchor: Anchor

    static func select(at point: CGPoint) -> Game? {
        guard let front = NSWorkspace.shared.frontmostApplication,
              front.bundleIdentifier == "com.google.Chrome" else { return nil }
        let pid = front.processIdentifier
        let app = AXUIElementCreateApplication(pid)
        guard let window = element(app, kAXFocusedWindowAttribute), let frame = bounds(window) else { return nil }
        var hit: AXUIElement?
        guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(),
            Float(point.x), Float(point.y), &hit) == .success else { return nil }
        for _ in 0..<32 {
            guard let node = hit else { return nil }
            if read(node, kAXRoleAttribute) as? String == "AXWebArea" { break }
            hit = element(node, kAXParentAttribute)
        }
        var owner: pid_t = 0
        guard let page = hit, read(page, kAXRoleAttribute) as? String == "AXWebArea",
              AXUIElementGetPid(page, &owner) == .success, owner == pid,
              let view = bounds(page), let anchor = Anchor(point: point, window: frame, page: view),
              let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                                       kCGNullWindowID) as? [[String: Any]] else { return nil }
        for info in windows {
            guard info[kCGWindowOwnerPID as String] as? pid_t == pid,
                  info[kCGWindowLayer as String] as? Int == 0,
                  let id = info[kCGWindowNumber as String] as? CGWindowID,
                  let box = info[kCGWindowBounds as String] as? [String:Any],
                  let rect = CGRect(dictionaryRepresentation: box as CFDictionary),
                  abs(rect.midX-frame.midX) < 3, abs(rect.midY-frame.midY) < 3,
                  abs(rect.width-frame.width) < 4, abs(rect.height-frame.height) < 4 else { continue }
            let game = Game(app: app, window: window, page: page, pid: pid, number: id, anchor: anchor)
            return game.position() == nil ? nil : game
        }
        return nil
    }

    // Inspect the selected Chrome process, never the app covering it.
    func position() -> (point: CGPoint, view: CGRect)? {
        guard let active = element(app, kAXFocusedWindowAttribute) ?? element(app, kAXMainWindowAttribute),
              active == window, read(window, kAXMinimizedAttribute) as? Bool == false,
              let title = read(window, kAXTitleAttribute) as? String,
              title.localizedCaseInsensitiveContains("IdleTK"),
              let url = pageURL(page),
              url.scheme == "https", url.host == "play.idletk.com",
              let frame = bounds(window), let view = bounds(page),
              let point = anchor.resolve(window: frame, page: view) else { return nil }
        if let field = element(app, kAXFocusedUIElementAttribute),
           let role = read(field, kAXRoleAttribute) as? String,
           ["AXTextField", "AXTextArea", "AXComboBox", "AXSearchField"].contains(role) { return nil }
        return (point, view)
    }
}

// Send through the system input path only when Chrome owns the exposed point.
// The old process-only events could post successfully without reaching the canvas.
func doubleClickEvents(point: CGPoint, sequence: Int) -> [CGEvent]? {
    var events: [CGEvent] = []
    for count in 1...2 {
        for type in [CGEventType.leftMouseDown, .leftMouseUp] {
            guard let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: point,
                                      mouseButton: .left) else { return nil }
            event.flags = []
            event.setIntegerValueField(.mouseEventNumber, value: Int64(sequence + count))
            event.setIntegerValueField(.mouseEventClickState, value: Int64(count))
            event.setDoubleValueField(.mouseEventPressure, value: type == .leftMouseDown ? 1 : 0)
            events.append(event)
        }
    }
    return events
}

func exposed(_ point: CGPoint, game: Game) -> Bool {
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == game.pid else { return false }
    var hit: AXUIElement?
    guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(),
        Float(point.x), Float(point.y), &hit) == .success else { return false }
    for _ in 0..<32 {
        guard let node = hit else { return false }
        if node == game.page { return true }
        hit = element(node, kAXParentAttribute)
    }
    return false
}

func postClicks(_ events: [CGEvent], point: CGPoint, game: Game) -> Bool {
    guard exposed(point, game: game), !modifiersHeld(),
          !CGEventSource.buttonState(.combinedSessionState, button: .left),
          let original = CGEvent(source: nil)?.location else { return false }
    func near(_ p: CGPoint) -> Bool { hypot(p.x - point.x, p.y - point.y) < 2 }
    let displaced = !near(original)
    if displaced {
        guard let hover = CGEvent(mouseEventSource: nil, mouseType: .mouseMoved,
            mouseCursorPosition: point, mouseButton: .left),
            CGWarpMouseCursorPosition(point) == .success else { return false }
        hover.flags = []
        hover.post(tap: .cghidEventTap)
        usleep(12000)
    }
    defer {
        if displaced, let location = CGEvent(source: nil)?.location, near(location) {
            CGWarpMouseCursorPosition(original)
        }
    }
    guard let location = CGEvent(source: nil)?.location, near(location),
          !displaced || exposed(point, game: game) else { return false }
    for event in events { event.post(tap: .cghidEventTap) }
    return true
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

enum CaptureError: Error { case empty }

func readHeader(_ image: CGImage, viewSize: CGSize) throws -> Room? {
    let scale = CGFloat(image.width) / viewSize.width
    let width = min(viewSize.width, viewSize.height * 4 / 3)
    let banner = CGRect(x: viewSize.width/2 - width * 0.265, y: viewSize.height/2 - width * 0.375,
                        width: width * 0.21, height: width * 0.026)
        .applying(CGAffineTransform(scaleX: scale, y: scale)).integral
    let bitmap = image.cropping(to: banner).map(recognize) ?? ""
    if let match = Room.parse(bitmap) { return match }
    var input = image
    if image.width <= 1800 {
        let w = image.width * 2, h = image.height * 2
        guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8,
            bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { throw CaptureError.empty }
        ctx.interpolationQuality = .high
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        guard let doubled = ctx.makeImage() else { throw CaptureError.empty }
        input = doubled
    }
    let request = VNRecognizeTextRequest()
    request.recognitionLanguages = ["en-US"]
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    try VNImageRequestHandler(cgImage: input).perform([request])
    let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    return Room.parse(lines.joined(separator: "\n"), bitmap: bitmap)
}

func after(_ milliseconds: Int, _ body: @escaping () -> Void) -> Timer {
    Timer.scheduledTimer(withTimeInterval: Double(milliseconds)/1000, repeats: false) { _ in body() }
}

func modifiersHeld() -> Bool {
    !CGEventSource.flagsState(.combinedSessionState)
        .intersection([.maskControl, .maskCommand, .maskAlternate, .maskShift]).isEmpty
}

final class Run {
    let game: Game
    var clickTimer: Timer?
    var walkTimer: Timer?
    var releaseTimer: Timer?
    var release: CGEvent?
    var recovery = Recovery()
    var generation = 0
    var sequence = 0
    var walking = false

    init(_ game: Game) { self.game = game }

    func start() {
        guard let pos = game.position() else { stop("Reselect the IdleTK page."); return }
        print("ON — window \(game.number), target \(pos.point). Shift+2 stops.")
        scheduleClick()
        setWalking(walkingEnabled)
    }

    func scheduleClick() {
        clickTimer = after(.random(in: 90...110)) { [weak self] in self?.click() }
    }

    func click() {
        guard CGPreflightPostEventAccess(), let pos = game.position(),
              let events = doubleClickEvents(point: pos.point, sequence: sequence)
        else { stop("Lost the selected game page, layout or click access. Select again."); return }
        sequence = (sequence + 2) % 32000
        if modifiersHeld() { scheduleClick(); return }
        guard postClicks(events, point: pos.point, game: game) else {
            stop("Keep IdleTK in front with the selected point uncovered and release the mouse button.")
            return
        }
        if sequence % 100 == 2 { print("System double-click at \(pos.point)") }
        scheduleClick()
    }

    func releaseKey() {
        releaseTimer?.invalidate()
        releaseTimer = nil
        release?.postToPid(game.pid)
        release = nil
    }

    func setWalking(_ enabled: Bool) {
        generation += 1
        walkTimer?.invalidate()
        walkTimer = nil
        releaseKey()
        recovery = Recovery()
        walking = enabled
        print(enabled ? "Walking ON" : "Walking OFF")
        if enabled { scheduleCheck() }
    }

    func cancel() {
        clickTimer?.invalidate()
        clickTimer = nil
        setWalking(false)
    }

    func scheduleCheck(afterMove from: Room? = nil, observed: Room? = nil) {
        guard walking else { return }
        walkTimer = after(checkDelay(afterMove: from, observed: observed)) { [weak self] in self?.check() }
    }

    func check() {
        guard walking, release == nil else { return }
        guard NSWorkspace.shared.frontmostApplication?.processIdentifier == game.pid else { stop("Chrome lost focus."); return }
        guard !modifiersHeld() else { scheduleCheck(); return }
        guard let pos = game.position() else { stop("Selected page changed."); return }
        let view = pos.view
        let crop = CGRect(x: view.minX, y: view.minY, width: view.width, height: min(220, view.height/3))
        let token = generation
        let number = game.number
        // Keep Vision and window capture off the click and key-release timers.
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let captured = nowMS()
            let result = Result<Room?,Error> {
                guard let image = CGWindowListCreateImage(crop, .optionIncludingWindow, number, .bestResolution)
                else { throw CaptureError.empty }
                return try readHeader(image, viewSize: view.size)
            }
            DispatchQueue.main.async { [weak self] in
                guard let self, self.walking, self.generation == token else { return }
                switch result {
                case .failure(let error):
                    self.setWalking(false)
                    walkingEnabled = false
                    print("Room read failed (\(error)). Clicks continue. Option+Shift+2 retries walking.")
                case .success(let detected):
                    self.finishCheck(detected, captured: captured, view: view)
                }
            }
        }
    }

    func finishCheck(_ room: Room?, captured: UInt64, view: CGRect) {
        guard let pos = game.position() else { stop("Selected game page changed."); return }
        guard NSWorkspace.shared.frontmostApplication?.processIdentifier == game.pid, pos.view == view, nowMS() - captured < 1400, !modifiersHeld(), release == nil,
              let next = recovery.eligible(room, captured: captured) else { scheduleCheck(observed: room); return }
        let key = CGKeyCode(next.key)
        guard !CGEventSource.keyState(.combinedSessionState, key: CGKeyCode(kVK_ANSI_W)),
              !CGEventSource.keyState(.combinedSessionState, key: CGKeyCode(kVK_ANSI_S))
        else { scheduleCheck(); return }
        guard CGPreflightPostEventAccess(),
              let down = CGEvent(keyboardEventSource: nil, virtualKey: key, keyDown: true),
              let up = CGEvent(keyboardEventSource: nil, virtualKey: key, keyDown: false)
        else { stop("Movement input unavailable."); return }
        down.flags = []
        up.flags = []
        release = up
        down.postToPid(game.pid)
        recovery.sent(next, at: nowMS())
        releaseTimer = after(85) { [weak self] in
            self?.releaseKey()
            self?.scheduleCheck(afterMove: next)
        }
        print(next == .gate ? "Fire Gate → W" : "Long Descent → S")
    }
}

var walkingEnabled = true
var run: Run?
var selection: Any?
var marked: Game?

func cancelSelection() {
    if let selection { NSEvent.removeMonitor(selection) }
    selection = nil
}

func stop(_ reason: String) {
    cancelSelection()
    run?.cancel()
    run = nil
    marked = nil
    print("OFF — \(reason)")
}

func start(_ game: Game) {
    cancelSelection()
    marked = nil
    run = Run(game)
    run?.start()
}

func toggle() {
    if run != nil || selection != nil { stop("Stopped by shortcut."); return }
    if let marked { start(marked); return }
    selection = NSEvent.addGlobalMonitorForEvents(matching: .leftMouseUp) { event in
        guard selection != nil else { return }
        cancelSelection()
        guard let point = event.cgEvent?.location, let game = Game.select(at: point)
        else { stop("Selection outside the IdleTK page or page unavailable."); return }
        start(game)
    }
    if selection == nil { stop("Could not monitor mouse release. Check Accessibility access."); return }
    print("Armed — left-click the exact IdleTK target. Shift+2 cancels.")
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
        switch key.id {
        case 1: toggle()
        case 2:
            walkingEnabled.toggle()
            if let run { run.setWalking(walkingEnabled) }
            else { print("Walking \(walkingEnabled ? "enabled" : "disabled") for next start.") }
        case 3:
            if run != nil { stop("Stopped. Mark while idle."); return noErr }
            cancelSelection()
            marked = CGEvent(source: nil).flatMap { Game.select(at: $0.location) }
            print(marked == nil ? "Hover inside the IdleTK page." : "Marked. Shift+2 starts at that point.")
        default: break
        }
    }
    return noErr
}

if CommandLine.arguments.contains("--ocr-test") {
    for scale in [1,2] {
        for name in ["Long Descent 7", "Fire Gate 7", "Unrelated room"] {
            let size = CGSize(width: 1024, height: 768)
            let ctx = CGContext(data: nil, width: 1024*scale, height: 220*scale, bitsPerComponent: 8,
                bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
            ctx.scaleBy(x: CGFloat(scale), y: CGFloat(scale))
            ctx.setFillColor(gray: 0.03, alpha: 1)
            ctx.fill(CGRect(x: 0, y: 0, width: 1024, height: 220))
            let line = CTLineCreateWithAttributedString(NSAttributedString(string: name, attributes: [
                .font: NSFont.monospacedSystemFont(ofSize: 18, weight: .medium), .foregroundColor: NSColor.white
            ]))
            ctx.textPosition = CGPoint(x: 300, y: 195)
            CTLineDraw(line, ctx)
            do {
                let room = try readHeader(ctx.makeImage()!, viewSize: size)
                guard room == Room.parse(name) else { fail("OCR mismatch: \(name)") }
                print("OCR \(scale)x \(name) passed")
            } catch { fail("OCR error: \(error)") }
        }
    }
    exit(0)
}

if CommandLine.arguments.contains("--self-test") {
    for _ in 0..<100 {
        precondition((350...450).contains(checkDelay(afterMove: .gate, pause: true)))
        precondition((350...450).contains(checkDelay(observed: .descent)))
        precondition((450...600).contains(checkDelay(afterMove: .descent, pause: false)))
        precondition((650...950).contains(checkDelay(afterMove: .descent, pause: true)))
        var retry = Recovery()
        retry.sent(.descent, at: 0)
        precondition(retry.eligible(.descent, captured: 849) == nil)
        precondition(retry.eligible(.descent, captured: 1050) == .descent)
        retry.sent(.descent, at: 1050)
        precondition(retry.eligible(.descent, captured: 2749) == nil)
        precondition(retry.eligible(.descent, captured: 3150) == .descent)
        precondition(retry.eligible(.gate, captured: 1051) == .gate)
    }
    print("Long Descent timing, return pauses and retry bounds passed.")
    var recovery = Recovery()
    let timeline: [(UInt64,String,Room?)] = [
        (0,"Fire Gate 7",.gate), (600,"Fire 7",nil), (1500,"Fire Gate 7",.gate),
        (2100,"Unreadable",nil), (4499,"First Gate",nil), (4500,"Fire Gate 7",.gate),
        (7500,"Fire Gate 7",.gate), (8100,"Long Descent",.descent),
        (8700,"Long Descent and Fire Gate",nil), (9600,"Long Oescent",.descent)
    ]
    for (time,text,expected) in timeline {
        let move = recovery.eligible(Room.parse(text), captured: time)
        precondition(move == expected)
        if let move { recovery.sent(move, at: time, delay: 1500) }
        print(time, text, move.map { $0 == .gate ? "W" : "S" } ?? "wait")
    }
    recovery.sent(.gate, at: 10000, delay: 1500)
    precondition(recovery.eligible(.gate, captured: 11499) == nil)
    precondition(recovery.eligible(.gate, captured: 11500) == .gate)
    precondition(Recovery().eligible(.gate, captured: 0) == .gate)
    for text in ["bonfire 7", "Fire 7 now", "first gates", "Fire\n7", "Long DescentX", "Long Descent\nFire 7"] {
        precondition(Room.parse(text) == nil)
    }
    precondition(Room.parse("entry\n  FiRe\t27  \nexit") == .gate)
    precondition(Room.parse("LONG   Oescent 7") == .descent)
    precondition(Room.parse("Fire Gate", bitmap: "Long Descent 7") == nil)
    let point = CGPoint(x: 4516.375, y: -579.375)
    let frame = CGRect(x: 3500, y: -1100, width: 1728, height: 1050)
    let view = CGRect(x: 3500, y: -1000, width: 1728, height: 950)
    let anchor = Anchor(point: point, window: frame, page: view)!
    precondition(anchor.resolve(window: frame, page: view) == point)
    precondition(anchor.resolve(window: frame.offsetBy(dx: 5, dy: 10), page: view.offsetBy(dx: 5, dy: 10))
                 == CGPoint(x: point.x + 5, y: point.y + 10))
    precondition(anchor.resolve(window: frame, page: view.insetBy(dx: 2, dy: 0)) == nil)
    precondition(Anchor(point: frame.origin, window: frame, page: view) == nil)
    let events = doubleClickEvents(point: point, sequence: 4)!
    precondition(events.count == 4)
    for (i,e) in events.enumerated() {
        precondition(e.location == point && e.type == (i%2 == 0 ? .leftMouseDown : .leftMouseUp))
        precondition(e.getIntegerValueField(.mouseEventClickState) == Int64(i/2+1))
        precondition(e.getIntegerValueField(.mouseEventNumber) == Int64(5+i/2))
    }
    print("Window-relative points, page bounds, paired mouse events and double clicks passed.")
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
            precondition(result == (name.hasSuffix(" 7") ? name : ""))
        }
    }
    print("All simulated checks passed. No input sent.")
    exit(0)
}

guard AXIsProcessTrusted() && CGPreflightPostEventAccess() else {
    _ = CGRequestPostEventAccess()
    fail("Enable Terminal in Privacy & Security → Accessibility, quit Terminal and reopen Room-Click.command.")
}
if !(CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess()) {
    walkingEnabled = false
    print("Clicks only. Enable Terminal in Privacy & Security → Screen & System Audio Recording and restart Terminal for walking.")
}
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let target = GetApplicationEventTarget()
var events = [kEventHotKeyPressed, kEventHotKeyReleased].map {
    EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32($0))
}
guard InstallEventHandler(target, handleHotKey, events.count, &events, nil, nil) == noErr
else { fail("Could not install hotkeys.") }
for (i,mods) in [shiftKey, shiftKey | optionKey, shiftKey | controlKey].enumerated() {
    var ref: EventHotKeyRef?
    let key = EventHotKeyID(signature: 0x524F4F4D, id: UInt32(i+1))
    guard RegisterEventHotKey(UInt32(kVK_ANSI_2), UInt32(mods), key, target, 0, &ref) == noErr
    else { fail("Shortcut in use. Check for another copy of Room-Click.") }
}
let signals = [SIGINT, SIGTERM, SIGHUP].map { sig -> DispatchSourceSignal in
    signal(sig, SIG_IGN)
    let source = DispatchSource.makeSignalSource(signal: sig, queue: .main)
    source.setEventHandler { stop("Quitting."); exit(0) }
    source.resume()
    return source
}
let termination = NotificationCenter.default.addObserver(forName: NSApplication.willTerminateNotification,
    object: nil, queue: .main) { _ in stop("Quitting.") }
print("""
Room-Click v9.1 · Shift+2 arms selection. Left-click inside IdleTK to start.
Shift+2 cancels or stops. Control+Shift+2 marks without clicking while stopped.
Option+Shift+2 toggles walking. Double clicks continue in unknown rooms.
Keep IdleTK in front, with chat closed. The pointer briefly returns to the selected point. Control+C quits.
""")
app.run()
