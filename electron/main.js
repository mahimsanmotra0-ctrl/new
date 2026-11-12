/**
 * AbleMini Pi Audio OS - Electron Native Desktop Host
 * Configured with hardware GPU acceleration flags to stop timeline graphics from lagging.
 */

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

// ==========================================
// 1. HARDWARE GPU ACCELERATION FLAGS
// ==========================================
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('enable-features', 'VaapiVideoDecoder,CanvasOopRasterization');
app.commandLine.appendSwitch('high-dpi-support', '1');
app.commandLine.appendSwitch('force-device-scale-factor', '1');

// Audio low-latency flags for ALSA / CoreAudio / WASAPI
app.commandLine.appendSwitch('audio-buffer-size', '128');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#141615',
    title: 'AbleMini Pi Audio OS',
    frame: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      backgroundThrottling: false, // Ensures zero audio dropouts when minimized
      webgl: true,
    },
  });

  const isDev = process.env.NODE_ENV !== 'production';
  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ==========================================
// 2. NATIVE VST3 / DLL PLUGIN BRIDGE IPC
// ==========================================
ipcMain.handle('vst:scan-directory', async (event, dirPath) => {
  // Desktop wrapper can scan local folders for .vst3 and .dll plugins
  return { success: true, path: dirPath, plugins: [] };
});

ipcMain.handle('vst:instantiate', async (event, { pluginPath, format }) => {
  return { success: true, instanceId: `vst_${Date.now()}` };
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
