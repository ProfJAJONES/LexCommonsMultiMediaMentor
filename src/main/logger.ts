import { app } from 'electron'
import { join } from 'path'
import { appendFileSync } from 'fs'

// File logger — main-process console.log is invisible in a packaged DMG.
// Anything written here lands at ~/Library/Application Support/<productName>/main.log
// so we can ask the user to send the log when something goes wrong.
export function mainLogPath(): string {
  return join(app.getPath('userData'), 'main.log')
}

export function logLine(msg: string): void {
  try {
    appendFileSync(mainLogPath(), `[${new Date().toISOString()}] ${msg}\n`)
  } catch { /* userData may not be ready yet — first calls are fine to drop */ }
}
