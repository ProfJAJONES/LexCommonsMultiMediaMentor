import { BrowserWindow, Session, shell, desktopCapturer } from 'electron'
import { join } from 'path'
import { grantMediaAccess } from './macPermissions'

const MEDIA_PERMISSIONS = new Set(['media', 'microphone', 'camera', 'audioCapture', 'videoCapture'])

function configureSessionPermissions(session: Session): void {
  // Allow the renderer to use camera and microphone via getUserMedia
  session.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(MEDIA_PERMISSIONS.has(permission))
  })

  // Chromium uses the *check* handler (not the request handler) to decide whether
  // navigator.mediaDevices.enumerateDevices() may expose stable deviceIds and
  // labels. file:// origins (production renderer) are treated as ephemeral and
  // get blank deviceIds without this — which makes
  // getUserMedia({ deviceId: { exact: id } }) impossible for the user-picked
  // camera and silently falls back to the built-in. Dev mode (localhost) has
  // persistent permission storage and works without it.
  session.setPermissionCheckHandler((_wc, permission) => MEDIA_PERMISSIONS.has(permission))

  // Electron 30+ requires setDisplayMediaRequestHandler to be registered or
  // getDisplayMedia() is silently rejected in the renderer.
  // useSystemPicker: true shows the native macOS screen picker. After the user
  // picks a source, Electron calls this handler with request.video set to the
  // selected DesktopCapturerSource — we must pass it through the callback or
  // the request is denied (callback({}) = deny).
  session.setDisplayMediaRequestHandler(async (request, callback) => {
    // Electron 30+ adds request.video/audio after the system picker resolves, but
    // the .d.ts hasn't caught up — cast to read those fields without ts errors.
    const r = request as unknown as { video?: unknown; audio?: unknown }
    if (r.video && typeof r.video === 'object') {
      callback({
        video: r.video as Electron.DesktopCapturerSource,
        audio: r.audio as 'loopback' | 'loopbackWithMute' | undefined
      })
      return
    }
    // request.video is null/undefined or boolean true — fall back to desktopCapturer screen source
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } })
    callback(sources[0] ? { video: sources[0] } : {})
  }, { useSystemPicker: true })
}

export function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: 'Multimedia Mentor by LexCommons',
    backgroundColor: '#0f172a',
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.on('ready-to-show', async () => {
    win.show()
    if (process.platform === 'darwin') {
      // Camera goes through the main-process flow — askForMediaAccess('camera')
      // works reliably and triggers the standard TCC dialog.
      await grantMediaAccess('camera')

      // Microphone is intentionally NOT requested from the main process here.
      // On at least one machine (Joshua, 2026-04-26, signed/notarized DMG with
      // every helper plist + signed entitlement verified correct), calling
      // askForMediaAccess('microphone') from the main process auto-rejects in
      // <50 ms with no TCC dialog and locks the bundle's mic status to
      // 'denied' for the rest of the session — so every later renderer call
      // fails too. macOS short-circuits the request before it reaches tccd.
      // Letting the renderer's getUserMedia({ audio: true }) be the first
      // mic-touching call produces a normal dialog (the request comes from
      // the helper bundle, which is the path TCC actually expects to see for
      // capture). The renderer already does this audio probe on App mount,
      // and the manual "Fix Microphone Access" + "Reset Permissions" +
      // "Aggressive Reset (sudo)" buttons remain available if the renderer
      // path itself fails for a user.
    }
  })

  configureSessionPermissions(win.webContents.session)

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    win.loadURL(devUrl)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}
