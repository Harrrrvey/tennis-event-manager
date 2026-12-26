'use strict';
/**
 * 网球赛事住宿分配系统 · 桌面版主进程
 * ---------------------------------------------------------------
 * 设计要点：
 *  1. 纯本地运行，不联网、不写入任何外部服务；数据保存在本机用户目录。
 *  2. 单实例运行：重复双击图标只聚焦已打开的窗口，不会开出第二个。
 *  3. 导出（CSV / 进度 JSON）统一走系统「另存为」对话框，导出后可直接打开所在文件夹。
 *  4. 首次启动弹出引导，一键打开图文使用说明。
 */

const { app, BrowserWindow, Menu, dialog, shell, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const APP_TITLE = '网球赛事住宿分配系统';

app.setName(APP_TITLE);
app.setAppUserModelId('cn.cts2000.tennis.housing');

/** 让程序只允许开一个窗口 */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow = null;

/* ------------------------------------------------------------------ */
/* 路径与配置文件                                                      */
/* ------------------------------------------------------------------ */

/** 开发态在 desktop/extra 下取，打包后在 resources 下取 */
function extraPath(name) {
  const dev = path.join(__dirname, 'extra', name);
  if (!app.isPackaged && fs.existsSync(dev)) return dev;
  return path.join(process.resourcesPath, name);
}

function iconPath() {
  const dev = path.join(__dirname, 'build', 'icon.ico');
  if (!app.isPackaged && fs.existsSync(dev)) return dev;
  return path.join(process.resourcesPath, 'icon.ico');
}

function settingsFile() {
  return path.join(app.getPath('userData'), 'app-settings.json');
}

function readSettings() {
  try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch (e) { return {}; }
}

function writeSettings(obj) {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(obj, null, 2), 'utf8');
  } catch (e) { /* 配置写入失败不影响主流程 */ }
}

/* ------------------------------------------------------------------ */
/* 功能：打开使用说明 / 打印 / 关于                                    */
/* ------------------------------------------------------------------ */

function openManual() {
  const pdf = extraPath('manual.pdf');
  if (!fs.existsSync(pdf)) {
    dialog.showMessageBox(mainWindow, {
      type: 'warning',
      title: '未找到使用说明',
      message: '安装目录下没有找到使用说明文件（manual.pdf）。',
      detail: '请重新运行安装程序修复安装。',
      buttons: ['知道了']
    });
    return;
  }
  shell.openPath(pdf);
}

function showAbout() {
  dialog.showMessageBox(mainWindow, {
    type: 'info',
    title: '关于本软件',
    message: APP_TITLE + '  v' + app.getVersion(),
    detail: [
      '2026 中国小网球城市之星挑战赛全国年度总决赛',
      '（CTS2000 / CTJ-A1000）  10月2日 — 10月7日 · 大连',
      '',
      '本软件为赛事住宿排房的内部辅助工具，',
      '全部数据仅保存在本机，不上传任何服务器。'
    ].join('\n'),
    buttons: ['知道了']
  });
}

/* ------------------------------------------------------------------ */
/* 主窗口                                                             */
/* ------------------------------------------------------------------ */

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1660,
    height: 1000,
    minWidth: 1080,
    minHeight: 660,
    show: false,
    backgroundColor: '#f5f6f8',
    title: APP_TITLE,
    icon: iconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      devTools: !app.isPackaged
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'app', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.maximize();
    mainWindow.show();
    maybeShowWelcome();
  });

  mainWindow.on('closed', () => { mainWindow = null; });

  /* ---- 导出文件：走系统「另存为」，默认落在「下载」文件夹 ---- */
  mainWindow.webContents.session.on('will-download', (event, item) => {
    const suggested = item.getFilename() || '导出文件';
    item.setSaveDialogOptions({
      title: '保存导出文件',
      defaultPath: path.join(app.getPath('downloads'), suggested)
    });
    item.once('done', (e, state) => {
      if (state === 'completed') {
        const saved = item.getSavePath();
        const idx = dialog.showMessageBoxSync(mainWindow, {
          type: 'info',
          title: '导出完成',
          message: '文件已保存到：',
          detail: saved,
          buttons: ['打开所在文件夹', '知道了'],
          defaultId: 1,
          cancelId: 1
        });
        if (idx === 0) shell.showItemInFolder(saved);
      } else if (state === 'interrupted') {
        dialog.showMessageBox(mainWindow, {
          type: 'error',
          title: '导出失败',
          message: '文件保存失败，请重试或换一个保存位置。',
          buttons: ['知道了']
        });
      }
    });
  });

  /* ---- 外链一律用系统浏览器打开，窗口内不允许跳走 ---- */
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  /* ---- 把页面的 window.print() 接到 Electron 打印，确保「打印分配表」可用 ---- */
  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow.webContents.executeJavaScript(`
      (function () {
        if (window.__printPatched) return;
        window.__printPatched = true;
        window.print = function () {
          try { window.desktop && window.desktop.print(); } catch (e) {}
        };
      })();
    `).catch(() => {});
  });
}

/** 首次启动的引导提示（只出现一次） */
function maybeShowWelcome() {
  const s = readSettings();
  if (s.seenWelcome) return;
  s.seenWelcome = true;
  s.firstRunAt = new Date().toISOString();
  writeSettings(s);

  const idx = dialog.showMessageBoxSync(mainWindow, {
    type: 'info',
    title: '欢迎使用',
    message: '网球赛事住宿分配系统 已就绪',
    detail: [
      '建议先花 3 分钟看一眼图文使用说明，',
      '里面有「导入名单 → 排房 → 录成绩 → 费用结算」的完整步骤。',
      '',
      '打开方式：顶菜单「文件 → 使用说明」（快捷键 F1）'
    ].join('\n'),
    buttons: ['打开使用说明', '直接开始使用'],
    defaultId: 0,
    cancelId: 1
  });
  if (idx === 0) openManual();
}

/* ------------------------------------------------------------------ */
/* 菜单                                                              */
/* ------------------------------------------------------------------ */

function buildMenu() {
  const template = [
    {
      label: '文件',
      submenu: [
        { label: '使用说明（图文手册）', accelerator: 'F1', click: openManual },
        { type: 'separator' },
        { label: '退出', accelerator: 'Alt+F4', role: 'quit' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '重新载入页面', accelerator: 'Ctrl+R', role: 'reload' },
        { type: 'separator' },
        { label: '放大', accelerator: 'Ctrl+Plus', role: 'zoomIn' },
        { label: '缩小', accelerator: 'Ctrl+-', role: 'zoomOut' },
        { label: '恢复默认大小', accelerator: 'Ctrl+0', role: 'resetZoom' },
        { type: 'separator' },
        { label: '全屏显示', accelerator: 'F11', role: 'togglefullscreen' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        { label: '使用说明（图文手册）', click: openManual },
        { label: '关于本软件', click: showAbout }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ------------------------------------------------------------------ */
/* 生命周期                                                           */
/* ------------------------------------------------------------------ */

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  buildMenu();
  createWindow();

  ipcMain.handle('app:print', () => {
    if (!mainWindow) return false;
    mainWindow.webContents.print({ silent: false, printBackground: true }, () => {});
    return true;
  });

  ipcMain.handle('app:open-manual', () => { openManual(); return true; });
});

app.on('window-all-closed', () => { app.quit(); });
