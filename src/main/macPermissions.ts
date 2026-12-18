import { systemPreferences, desktopCapturer } from 'electron'
import { execFileSync } from 'child_process'
import { logLine } from './logger'

// macOS tracks TCC permissions per bundle, and each Electron helper is its own
// bundle — resetting only the main app leaves the helpers' stale entries intact.
export const HELPER_BUNDLES = [
  'org.lexcommons.multimedia-mentor',
  'org.lexcommons.multimedia-mentor.helper',
  'org.lexcommons.multimedia-mentor.helper.Renderer',
  'org.lexcommons.multimedia-mentor.helper.GPU',
  'org.lexcommons.multimedia-mentor.helper.Plugin',
] as const

// Bundle IDs used when running under `electron-vite dev`.
export const DEV_HELPER_BUNDLES = [
  'com.github.Electron',
  'com.github.Electron.helper',
] as const

export type TccService = 'Camera' | 'Microphone'
type MediaType = 'camera' | 'microphone'

const tccService = (type: MediaType): TccService => (type === 'camera' ? 'Camera' : 'Microphone')

/** Run `tccutil reset <service>` for each bundle; returns how many succeeded. */
export function resetHelperTcc(
  service: TccService,
  bundleIds: readonly string[] = HELPER_BUNDLES
): number {
  let reset = 0
  for (const id of bundleIds) {
    try {
      execFileSync('tccutil', ['reset', service, id], { stdio: 'pipe' })
      reset++
      logLine(`  ✓ tccutil reset ${service} "${id}"`)
    } catch (e) {
      const stderr = (e as { stderr?: Buffer }).stderr?.toString().trim() ?? '(no stderr)'
      const stdout = (e as { stdout?: Buffer }).stdout?.toString().trim() ?? ''
      logLine(`  ✗ tccutil reset ${service} "${id}" — stderr: ${stderr} stdout: ${stdout}`)
    }
  }
  logLine(`tccutil reset ${service}: cleared entries for ${reset}/${bundleIds.length} bundles`)
  return reset
}

async function ask(type: MediaType, label: string): Promise<boolean> {
  const granted = await systemPreferences.askForMediaAccess(type).catch(e => {
    logLine(`grantMediaAccess(${type}): ${label} askForMediaAccess threw: ${e}`)
    return false
  })
  logLine(`grantMediaAccess(${type}): ${label} returned ${granted}, status now = ${systemPreferences.getMediaAccessStatus(type)}`)
  return granted
}

// Request camera or microphone access, auto-resetting stale denied TCC entries.
// macOS silently denies helpers when Electron binaries change between DMG builds —
// the entry shows as "denied" but never appeared in System Settings. Detecting this
// and resetting automatically means users never need terminal commands.
//
// NOTE: do not call this for 'microphone' at startup — see window.ts.
export async function grantMediaAccess(type: MediaType): Promise<void> {
  logLine(`grantMediaAccess(${type}): status before = ${systemPreferences.getMediaAccessStatus(type)}`)
  const granted = await ask(type, 'first')

  // Any non-granted state (denied, restricted, or a granted-but-unusable quirk)
  // gets a full helper reset + retry: clearing it is the only reliable path to a
  // fresh prompt. Gating on === 'denied' alone missed the other variants.
  if (!granted && systemPreferences.getMediaAccessStatus(type) !== 'granted') {
    resetHelperTcc(tccService(type))
    logLine(`grantMediaAccess(${type}): status after reset = ${systemPreferences.getMediaAccessStatus(type)}`)
    await ask(type, 'retry')
  }
}

// Trigger the macOS screen recording TCC prompt on first launch.
// desktopCapturer.getSources() returns empty but causes macOS to show the
// "LexCommons wants to record your screen" banner — so permission is in place
// by the time the user clicks Record Screen.
export function primeScreenRecordingPrompt(): void {
  if (systemPreferences.getMediaAccessStatus('screen') !== 'not-determined') return
  desktopCapturer
    .getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } })
    .catch(() => {})
}
