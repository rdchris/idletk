// Run in Terminal with: swift tools/auto-click.swift
import AppKit
import Carbon
import CoreGraphics
import Foundation

func stop(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

func clickAtPointer() {
    guard let position = CGEvent(source: nil)?.location,
          let down = CGEvent(mouseEventSource: nil, mouseType: .leftMouseDown,
                             mouseCursorPosition: position, mouseButton: .left),
          let up = CGEvent(mouseEventSource: nil, mouseType: .leftMouseUp,
                           mouseCursorPosition: position, mouseButton: .left) else {
        stop("Could not create the mouse click.")
    }
    down.flags = []
    up.flags = []
    down.post(tap: .cghidEventTap)
    up.post(tap: .cghidEventTap)
}

var timer: Timer?
var hotKeyHeld = false
var eventTypes = [UInt32(kEventHotKeyPressed), UInt32(kEventHotKeyReleased)].map {
    EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: $0)
}

func handleHotKey(_ call: EventHandlerCallRef?, _ event: EventRef?,
                  _ context: UnsafeMutableRawPointer?) -> OSStatus {
    if GetEventKind(event) == UInt32(kEventHotKeyReleased) {
        hotKeyHeld = false
        return noErr
    }
    guard !hotKeyHeld else { return noErr }
    hotKeyHeld = true
    if let activeTimer = timer {
        activeTimer.invalidate()
        timer = nil
        print("Clicking OFF")
    } else {
        timer = Timer.scheduledTimer(withTimeInterval: 0.150, repeats: true) { _ in
            clickAtPointer()
        }
        print("Clicking ON")
    }
    return noErr
}

guard CGPreflightPostEventAccess() || CGRequestPostEventAccess() else {
    stop("Enable Terminal under System Settings → Privacy & Security → Accessibility, then reopen Terminal and run again.")
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let target = GetApplicationEventTarget()
guard InstallEventHandler(target, handleHotKey, eventTypes.count, &eventTypes, nil, nil) == noErr else {
    stop("Could not install the hotkey handler.")
}
var hotKey: EventHotKeyRef?
let status = RegisterEventHotKey(UInt32(kVK_ANSI_1), UInt32(shiftKey),
                                 EventHotKeyID(signature: 0x434C494B, id: 1),
                                 target, 0, &hotKey)
guard status == noErr else { stop("Could not register Shift+1 (error \(status)).") }

print("Clicking OFF. Press Shift+1 to toggle. Press Control+C in this Terminal to quit.")
app.run()
