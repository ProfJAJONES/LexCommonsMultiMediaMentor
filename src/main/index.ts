import { app, BrowserWindow, ipcMain, dialog } from 'electron'
import { registerIpcHandlers } from './ipcHandlers'
import { registerMediaScheme, handleMediaProtocol } from './mediaProtocol'
import { primeScreenRecordingPrompt } from './macPermissions'
import { createWindow } from './window'
import { initAutoUpdater } from './updater'

const isDev = Boolean(process.env['ELECTRON_RENDERER_URL'])

// --- Pre-ready setup (must run before app 'ready') ---
registerMediaScheme()
registerIpcHandlers(ipcMain, dialog)

app.whenReady().then(() => {
  handleMediaProtocol()
  createWindow()

  if (process.platform === 'darwin') primeScreenRecordingPrompt()

  initAutoUpdater({ checkForUpdates: !isDev })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
