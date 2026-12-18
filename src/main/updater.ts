import { dialog } from 'electron'
import { autoUpdater } from 'electron-updater'

const INITIAL_CHECK_DELAY_MS = 5000

export function initAutoUpdater({ checkForUpdates }: { checkForUpdates: boolean }): void {
  autoUpdater.on('update-available', (info) => {
    dialog.showMessageBox({
      type: 'info',
      title: 'Update Available',
      message: `Version ${info.version} is available.`,
      detail: 'It will be downloaded in the background and installed when you restart the app.',
      buttons: ['OK']
    })
  })

  autoUpdater.on('update-downloaded', () => {
    dialog.showMessageBox({
      type: 'info',
      title: 'Update Ready',
      message: 'Update downloaded.',
      detail: 'Restart the app to apply the update.',
      buttons: ['Restart Now', 'Later']
    }).then(({ response }) => {
      if (response === 0) autoUpdater.quitAndInstall()
    })
  })

  if (checkForUpdates) {
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch(() => {})
    }, INITIAL_CHECK_DELAY_MS)
  }
}
