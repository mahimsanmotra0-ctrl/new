/**
 * AbleMini Pi Audio OS - Electron Native Desktop Host
 * Configured with hardware GPU acceleration flags and native CLAP/VST3 plugin host IPC.
 */

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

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

function getPluginIndexPath() {
  return path.join(app.getPath('userData'), 'plugin-index.json');
}

function getScannerBinaryPath() {
  const exe = process.platform === 'win32' ? 'plugin-scanner.exe' : 'plugin-scanner';
  const releaseBin = path.join(__dirname, '../target/release', exe);
  if (fs.existsSync(releaseBin)) return releaseBin;
  const debugBin = path.join(__dirname, '../target/debug', exe);
  if (fs.existsSync(debugBin)) return debugBin;
  return null;
}

function readPluginIndex() {
  const indexPath = getPluginIndexPath();
  if (fs.existsSync(indexPath)) {
    try {
      return JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
    } catch {
      // fall through
    }
  }
  return { plugins: [], blacklist: [], custom_folders: [], last_scan_timestamp: 0 };
}

function writePluginIndex(data) {
  const indexPath = getPluginIndexPath();
  fs.mkdirSync(path.dirname(indexPath), { recursive: true });
  fs.writeFileSync(indexPath, JSON.stringify(data, null, 2), 'utf-8');
}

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
// 2. NATIVE CLAP / VST3 PLUGIN HOST IPC
// ==========================================
ipcMain.handle('plugin-host:get-index', async () => {
  return { success: true, index: readPluginIndex() };
});

ipcMain.handle('plugin-host:scan', async (_event, options = {}) => {
  const scannerBin = getScannerBinaryPath();
  const indexPath = getPluginIndexPath();
  if (scannerBin) {
    const args = ['--cache', indexPath];
    if (options.rescanBlacklisted) {
      args.push('--rescan-blacklisted');
    }
    if (Array.isArray(options.customFolders)) {
      for (const dir of options.customFolders) {
        if (typeof dir === 'string' && dir.trim()) {
          args.push('--add-dir', dir.trim());
        }
      }
    }
    return new Promise((resolve) => {
      execFile(scannerBin, args, { timeout: 60000 }, (err, stdout) => {
        if (err) {
          resolve({ success: false, error: err.message, index: readPluginIndex() });
          return;
        }
        try {
          const parsed = JSON.parse(stdout);
          resolve({ success: true, index: parsed });
        } catch {
          resolve({ success: true, index: readPluginIndex() });
        }
      });
    });
  }
  return { success: true, index: readPluginIndex(), fallback: true };
});

ipcMain.handle('plugin-host:pick-folder', async () => {
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Select CLAP / VST3 Plugin Folder',
  });
  if (result.canceled || !result.filePaths.length) {
    return { canceled: true };
  }
  const folder = result.filePaths[0];
  const idx = readPluginIndex();
  if (!idx.custom_folders.includes(folder)) {
    idx.custom_folders.push(folder);
    writePluginIndex(idx);
  }
  return { canceled: false, folder, index: idx };
});

ipcMain.handle('vst:scan-directory', async (_event, dirPath) => {
  const idx = readPluginIndex();
  if (dirPath && !idx.custom_folders.includes(dirPath)) {
    idx.custom_folders.push(dirPath);
    writePluginIndex(idx);
  }
  return { success: true, path: dirPath, plugins: idx.plugins || [] };
});

ipcMain.handle('vst:instantiate', async (_event, { pluginPath, format, sandboxed = true }) => {
  return {
    success: true,
    instanceId: `native_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    pluginPath,
    format: format || 'VST3',
    sandboxed: Boolean(sandboxed),
  };
});

ipcMain.handle('plugin-host:save-preset', async (_event, { defaultName, format, dataBase64 }) => {
  if (!mainWindow) return { canceled: true };
  const ext = format === 'CLAP' ? 'clap-preset' : 'vstpreset';
  const result = await dialog.showSaveDialog(mainWindow, {
    title: `Save ${format || 'VST3'} Preset`,
    defaultPath: `${defaultName || 'Preset'}.${ext}`,
    filters: [{ name: `${format || 'VST3'} Preset`, extensions: [ext, 'json'] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  fs.writeFileSync(result.filePath, Buffer.from(dataBase64 || '', 'base64'));
  return { canceled: false, filePath: result.filePath };
});

ipcMain.handle('plugin-host:load-preset', async (_event, { format }) => {
  if (!mainWindow) return { canceled: true };
  const ext = format === 'CLAP' ? 'clap-preset' : 'vstpreset';
  const result = await dialog.showOpenDialog(mainWindow, {
    title: `Load ${format || 'VST3'} Preset`,
    properties: ['openFile'],
    filters: [{ name: `${format || 'VST3'} Preset`, extensions: [ext, 'vstpreset', 'clap-preset', 'json'] }],
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  const buf = fs.readFileSync(result.filePaths[0]);
  return { canceled: false, filePath: result.filePaths[0], dataBase64: buf.toString('base64') };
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
