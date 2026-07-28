import { clipboard } from 'electron'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const MAX_RETRIES = 3
const PASTE_SCRIPT = `
tell application "System Events"
  delay 0.2
  try
    keystroke "v" using command down
    delay 0.1
  on error
    activate
    delay 0.1
    keystroke "v" using command down
  end try
end tell
`

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function verifyClipboard(expected: string): boolean {
  return clipboard.readText().trim().includes(expected.trim())
}

async function runPasteScript(): Promise<boolean> {
  try {
    await execFileAsync('osascript', ['-e', PASTE_SCRIPT], { timeout: 8000 })
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.toLowerCase().includes('not allowed') || message.toLowerCase().includes('authorized')) {
      console.error('检测到权限问题，请检查辅助功能权限')
    }
    return false
  }
}

export async function pasteToCursor(text: string): Promise<boolean> {
  clipboard.writeText(text)

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    if (!verifyClipboard(text)) {
      clipboard.writeText(text)
      await sleep(200)
    }

    if (await runPasteScript()) {
      await sleep(300)
      return true
    }

    if (attempt < MAX_RETRIES - 1) {
      await sleep(800 + attempt * 300)
    }
  }

  clipboard.clear()
  return false
}
