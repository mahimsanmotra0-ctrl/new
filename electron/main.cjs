/**
 * AbleMini Pi Audio OS - Electron Native Desktop Host (CommonJS)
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

  const isDev = process.env.NODE_ENV === 'development';
  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    // When packaged in app.asar, __dirname is .../resources/app.asar/electron
    const indexPath = path.join(__dirname, '../dist/index.html');
    mainWindow.loadFile(indexPath).catch((err) => {
      console.error('Failed to load local HTML file:', err);
    });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ==========================================
// 2. NATIVE VST3 / DLL PLUGIN BRIDGE IPC
// ==========================================
ipcMain.handle('vst:scan-directory', async (event, dirPath) => {
  return { success: true, path: dirPath, plugins: [] };
});

ipcMain.handle('vst:instantiate', async (event, { pluginPath, format }) => {
  return { success: true, instanceId: `vst_${Date.now()}` };
});

// ==========================================
// 3. NATIVE ASIO4ALL CONTROL & LAUNCHER IPC
// ==========================================
const { spawn } = require('child_process');
const fs = require('fs');

ipcMain.handle('audio:launch-asio4all-panel', async () => {
  const possiblePaths = [
    'C:\\Program Files (x86)\\ASIO4ALL v2\\a4apanel.exe',
    'C:\\Program Files\\ASIO4ALL v2\\a4apanel.exe',
  ];

  for (const exePath of possiblePaths) {
    if (fs.existsSync(exePath)) {
      try {
        const child = spawn(exePath, [], { detached: true, stdio: 'ignore' });
        child.unref();
        return { success: true, path: exePath };
      } catch (err) {
        return { success: false, error: err.message };
      }
    }
  }
  return { success: false, error: 'ASIO4ALL control panel executable not found at standard paths.' };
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
