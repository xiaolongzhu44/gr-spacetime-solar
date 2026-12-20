'use strict';

const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  nativeImage,
  shell,
} = require('electron');
const fs = require('fs');
const path = require('path');

const APP_TITLE = '广义相对论时空实验室 — 太阳系弯曲时空与测地线可视化';
const BG_COLOR = '#040711';
const IS_DEV = Boolean(process.env.VITE_DEV_SERVER_URL);
const IS_SMOKE_TEST = process.env.GR_SMOKE_TEST === '1';

// Enable hardware-accelerated WebGL gracefully across Windows GPU drivers
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('enable-accelerated-2d-canvas');

// Optional explicit software-WebGL fallback (never disables hardware WebGL by default)
if (process.env.GR_SOFTWARE_WEBGL === '1') {
  app.commandLine.appendSwitch('use-gl', 'angle');
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-unsafe-swiftshader');
}

// Single-instance guard so relaunching focuses the active 3D viewport
const allowMulti = process.env.GR_ALLOW_MULTI_INSTANCE === '1' || IS_SMOKE_TEST;
if (!allowMulti) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  }
}

let mainWindow = null;
let gpuCrashCount = 0;

function resolveAppIcon() {
  // Prefer PNG for Electron nativeImage (transparently works inside app.asar and unpacked)
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'build', 'icon.png'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'build', 'icon.ico'),
  ];
  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(candidate)) {
        const img = nativeImage.createFromPath(candidate);
        if (!img.isEmpty()) {
          return img;
        }
      }
    } catch {
      // Try next candidate
    }
  }
  return undefined;
}

function buildAppMenu(win) {
  const template = [
    {
      label: '视图',
      submenu: [
        {
          label: '刷新界面',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (win && !win.isDestroyed()) win.webContents.reload();
          },
        },
        {
          label: '强制刷新',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => {
            if (win && !win.isDestroyed()) win.webContents.reloadIgnoringCache();
          },
        },
        { type: 'separator' },
        {
          label: '切换全屏',
          accelerator: 'F11',
          click: () => {
            if (win && !win.isDestroyed()) {
              win.setFullScreen(!win.isFullScreen());
            }
          },
        },
        {
          label: '重置界面缩放',
          accelerator: 'CmdOrCtrl+0',
          role: 'resetZoom',
        },
        {
          label: '放大界面',
          accelerator: 'CmdOrCtrl+Plus',
          role: 'zoomIn',
        },
        {
          label: '缩小界面',
          accelerator: 'CmdOrCtrl+-',
          role: 'zoomOut',
        },
        { type: 'separator' },
        {
          label: '开发者工具',
          accelerator: 'CmdOrCtrl+Shift+I',
          click: () => {
            if (win && !win.isDestroyed()) {
              win.webContents.toggleDevTools();
            }
          },
        },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { label: '最小化', accelerator: 'CmdOrCtrl+M', role: 'minimize' },
        { type: 'separator' },
        { label: '退出应用', accelerator: 'Alt+F4', role: 'quit' },
      ],
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '关于广义相对论时空实验室',
          click: () => {
            if (!win || win.isDestroyed()) return;
            dialog.showMessageBox(win, {
              type: 'info',
              title: '关于广义相对论时空实验室',
              message: APP_TITLE,
              detail: [
                `版本：v${app.getVersion()}`,
                '交互式 3D 广义相对论可视化桌面应用',
                '包含：太阳系弯曲时空模型（2D Flamm 抛物面 + 3D 体积晶格）、水星近日点进动、引力光线偏折、引力时间膨胀、爱因斯坦电梯等效原理、测地线 → 自由落体重力加速度变形实验室及曲面测地线偏差。',
                '',
                '常用快捷键：',
                '• F11 — 切换全屏',
                '• Ctrl+R — 刷新界面',
                '• Ctrl+Shift+I — 打开/关闭开发者工具',
              ].join('\n'),
              buttons: ['确定'],
            });
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function attachSmokeTest(win) {
  const consoleErrors = [];
  const pageErrors = [];

  win.webContents.on('console-message', (_event, level, message) => {
    // level 3 = error
    if (level >= 3) {
      consoleErrors.push(message);
    }
  });

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    pageErrors.push(`did-fail-load(${errorCode}): ${errorDescription} [${validatedURL}]`);
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    pageErrors.push(`render-process-gone: ${details.reason}`);
  });

  const hardTimeout = setTimeout(() => {
    console.error(
      JSON.stringify({
        smokeTest: 'timeout',
        consoleErrors,
        pageErrors,
      })
    );
    app.exit(2);
  }, 20000);

  win.webContents.once('did-finish-load', () => {
    // Wait briefly for React mount & Three.js WebGL initialization
    setTimeout(async () => {
      try {
        const probe = await win.webContents.executeJavaScript(`
          (() => {
            const root = document.getElementById('root');
            const canvases = Array.from(document.querySelectorAll('canvas'));
            const canvasSizes = canvases.map((c) => ({
              w: c.width,
              h: c.height,
              clientW: c.clientWidth,
              clientH: c.clientHeight,
            }));
            let webglAvailable = false;
            try {
              const testCanvas = document.createElement('canvas');
              const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
              webglAvailable = Boolean(gl);
            } catch {}
            return {
              title: document.title,
              rootHtmlLen: root ? root.innerHTML.length : 0,
              textPreview: root ? (root.innerText || '').trim().slice(0, 140) : '',
              canvasCount: canvases.length,
              canvasSizes,
              webglAvailable,
              hasDesktopBridge: Boolean(window.grDesktop && window.grDesktop.isElectron),
            };
          })()
        `);

        clearTimeout(hardTimeout);
        const ok =
          probe.rootHtmlLen > 0 &&
          pageErrors.length === 0 &&
          consoleErrors.length === 0;

        console.log(
          JSON.stringify(
            {
              smokeTest: ok ? 'passed' : 'failed',
              appTitle: win.getTitle(),
              probe,
              consoleErrors,
              pageErrors,
            },
            null,
            2
          )
        );
        app.exit(ok ? 0 : 1);
      } catch (err) {
        clearTimeout(hardTimeout);
        console.error(
          JSON.stringify({
            smokeTest: 'error',
            error: String(err),
            consoleErrors,
            pageErrors,
          })
        );
        app.exit(1);
      }
    }, 1800);
  });
}

function createWindow() {
  const icon = resolveAppIcon();

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    center: true,
    show: false,
    backgroundColor: BG_COLOR,
    title: APP_TITLE,
    icon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webgl: true,
      backgroundThrottling: false,
    },
  });

  mainWindow = win;
  buildAppMenu(win);

  // Keep consistent Chinese window title
  win.on('page-title-updated', (event) => {
    event.preventDefault();
    if (!win.isDestroyed()) {
      win.setTitle(APP_TITLE);
    }
  });

  // Zero white flash: show only when first frame is ready (with safety fallback)
  let shown = false;
  const revealWindow = () => {
    if (shown || win.isDestroyed() || IS_SMOKE_TEST) return;
    shown = true;
    win.show();
    win.focus();
  };

  win.once('ready-to-show', revealWindow);
  setTimeout(revealWindow, 2500);

  // Additional keyboard shortcuts even when menu bar is hidden
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    } else if (input.key === 'F12') {
      event.preventDefault();
      win.webContents.toggleDevTools();
    } else if (input.key === 'F5') {
      event.preventDefault();
      win.webContents.reload();
    }
  });

  // Prevent unintended external navigations inside the app window
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (IS_DEV && process.env.VITE_DEV_SERVER_URL && url.startsWith(process.env.VITE_DEV_SERVER_URL)) {
      return;
    }
    if (url.startsWith('file://')) {
      return;
    }
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
  });

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[Electron] Failed to load (${errorCode}): ${errorDescription} -> ${validatedURL}`);
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('[Electron] Renderer process gone:', details);
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  if (IS_SMOKE_TEST) {
    attachSmokeTest(win);
  }

  if (IS_DEV) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  return win;
}

// IPC handlers for preload bridge
ipcMain.handle('gr:toggle-fullscreen', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('gr:get-app-info', () => ({
  name: app.getName(),
  version: app.getVersion(),
  title: APP_TITLE,
  isPackaged: app.isPackaged,
}));

// Graceful GPU process monitoring
app.on('child-process-gone', (_event, details) => {
  if (details.type === 'GPU') {
    gpuCrashCount += 1;
    console.warn(
      `[Electron] GPU process exited (${details.reason}, count=${gpuCrashCount}). Chromium will attempt automatic recovery / fallback.`
    );
  }
});

app.on('second-instance', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
