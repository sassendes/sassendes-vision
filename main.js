const { app, BrowserWindow, shell, ipcMain } = require('electron')
const path = require('path')
let loudness = null
try { loudness = require('loudness') } catch (e) {}

// renderer can't touch system volume, so it pings us and we do it here.
// skip duplicate values so we're not hammering the audio api every frame.
let lastVol = -1
ipcMain.on('set:volume', (_e, v) => {
  if (!loudness) return
  const vol = Math.max(0, Math.min(100, Math.round(v)))
  if (vol === lastVol) return
  lastVol = vol
  loudness.setVolume(vol).catch(() => {})
})

let win
app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 940,
    minHeight: 620,
    frame: false,
    show: false,
    backgroundColor: '#06060a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  win.loadFile(path.join(__dirname, 'src', 'index.html'))
  win.once('ready-to-show', () => win.show())
})

ipcMain.on('open:url', (_e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url) })
ipcMain.on('window:minimize', () => win?.minimize())
ipcMain.on('window:maximize', () => win?.isMaximized() ? win.unmaximize() : win?.maximize())
ipcMain.on('window:close', () => win?.close())

app.on('window-all-closed', () => app.quit())
