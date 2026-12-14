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

enum Action: Equatable {
    case click, up, down
}

struct Route {
    var nextMoveUp: Bool
    var atTarget = true

    mutating func next() -> Action {
        defer { atTarget.toggle() }
        if atTarget { return .click }
        defer { nextMoveUp.toggle() }
        return nextMoveUp ? .up : .down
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

func toggle(upFirst: Bool) {
    if timer != nil { stop("Stopped by shortcut."); return }
    guard let game = GameWindow.current(), let point = CGEvent(source: nil)?.location,
          game.covers(point) else {
        print("Focus the game and put the pointer inside its window.")
        NSSound.beep()
        return
    }
    var route = Route(nextMoveUp: upFirst)
    print("ON at \(point) — first move \(upFirst ? "W" : "S"). Shift+2 to stop.")
    timer = Timer.scheduledTimer(withTimeInterval: 0.75, repeats: true) { _ in
        guard GameWindow.current() == game else { stop("Window or tab changed."); return }
        let flags = CGEventSource.flagsState(.combinedSessionState)
        guard flags.intersection([.maskShift, .maskAlternate, .maskControl, .maskCommand]).isEmpty else { return }
        switch route.next() {
        case .click:
            guard game.covers(point) else { stop("Target covered or unavailable."); return }
            click(point)
        case .up: move(kVK_ANSI_W)
        case .down: move(kVK_ANSI_S)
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
        toggle(upFirst: key.id == 1)
    }
    return noErr
}

if CommandLine.arguments.contains("--self-test") {
    for first in [true, false] {
        var route = Route(nextMoveUp: first)
        let lap: [Action] = first ? [.click, .up, .click, .down] : [.click, .down, .click, .up]
        precondition((0..<12).map { _ in route.next() } == lap + lap + lap)
    }
    print("Both room routes passed.")
    exit(0)
}

guard AXIsProcessTrusted() && CGPreflightPostEventAccess() else {
    _ = CGRequestPostEventAccess()
    fail("Enable Terminal in System Settings → Privacy & Security → Accessibility, then quit Terminal and reopen Room-Click.command.")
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
Shift+2 starts from the lower room. Option+Shift+2 starts from the upper room.
Each start captures the pointer. Click, wait 0.75s, move, wait 0.75s, repeat.
Shift+2 stops. Control+C in Terminal quits.
Hotkeys work globally. Keep the game visible and unobstructed.
""")
app.run()
