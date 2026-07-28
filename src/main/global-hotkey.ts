import { uIOhook, UiohookKey } from 'uiohook-napi'
import { beginRecording, endRecordingAndProcess } from './pipeline'

let ctrlDown = false
let slashDown = false
let hotkeyActive = false

export function registerGlobalHotkey(): void {
  uIOhook.on('keydown', (event) => {
    if (event.keycode === UiohookKey.Ctrl) ctrlDown = true
    if (event.keycode === UiohookKey.Slash) slashDown = true

    if (ctrlDown && slashDown && !hotkeyActive) {
      hotkeyActive = true
      beginRecording()
    }
  })

  uIOhook.on('keyup', (event) => {
    if (event.keycode === UiohookKey.Ctrl) ctrlDown = false
    if (event.keycode === UiohookKey.Slash) slashDown = false

    if (hotkeyActive && !(ctrlDown && slashDown)) {
      hotkeyActive = false
      void endRecordingAndProcess()
    }
  })

  uIOhook.start()
}

export function unregisterGlobalHotkey(): void {
  uIOhook.stop()
}
