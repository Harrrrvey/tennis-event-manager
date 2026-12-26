'use strict';
/**
 * 冒烟验证：直接把打包产物 dist/win-unpacked/resources/app.asar 里的页面跑起来，
 * 确认「打进包里的那份代码」能正常加载、能离线解析 Excel、能算出正确结果。
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const ASAR = path.join(ROOT, 'dist', 'win-unpacked', 'resources', 'app.asar');
const DATA = path.join(ROOT, '..', 'test-data', 'synthetic-players.xlsx');
const SHOT = path.join(ROOT, 'shots', '_包内验证-导入结果.png');

app.setPath('userData', path.join(os.tmpdir(), 'tennis-pack-verify'));
const guard = setTimeout(() => { console.error('超时'); process.exit(3); }, 90000);
guard.unref && guard.unref();

app.whenReady().then(async () => {
  if (!fs.existsSync(ASAR)) { console.error('找不到 app.asar：' + ASAR); app.exit(1); return; }

  const win = new BrowserWindow({
    width: 1580, height: 980, useContentSize: true, show: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });

  await win.loadURL('file:///' + ASAR.replace(/\\/g, '/') + '/app/index.html');
  await new Promise(r => setTimeout(r, 1200));

  // 1) 本地 SheetJS 是否随包可用（不能依赖网络）
  const xlsxOk = await win.webContents.executeJavaScript('typeof XLSX === "object" && typeof XLSX.read === "function"');
  console.log('① 包内本地 SheetJS 可用：', xlsxOk);

  // 2) localStorage 是否可写（桌面版数据落地的前提）
  const lsOk = await win.webContents.executeJavaScript(
    '(function(){ try { localStorage.setItem("__t","1"); const v=localStorage.getItem("__t")==="1"; localStorage.removeItem("__t"); return v; } catch(e){ return false; } })()'
  );
  console.log('② 本地存储可用：', lsOk);

  // 3) 导入真实名单并核对结果
  await win.webContents.executeJavaScript(`
    (function () {
      window.__alerts = [];
      window.alert = function (m) { window.__alerts.push(String(m)); };
      window.confirm = function () { return true; };
      return true;
    })()
  `);
  const b64 = fs.readFileSync(DATA).toString('base64');
  await win.webContents.executeJavaScript(`
    (function () {
      const bin = atob(${JSON.stringify(b64)});
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      handleImport({ target: { files: [new File([arr], '名单.xlsx')], value: '' } });
      return true;
    })()
  `);
  await new Promise(r => setTimeout(r, 2500));

  const stat = await win.webContents.executeJavaScript(`
    (function () {
      const cards = document.querySelectorAll('#roomsGrid > *').length;
      const txt = document.getElementById('statsBar').innerText.replace(/\\n/g, ' ');
      return { 球员总数: players.length, 房间总数: rooms.length, 房间卡片: cards, 统计栏: txt };
    })()
  `);
  console.log('③ 导入结果：', JSON.stringify(stat, null, 0));

  const alerts = await win.webContents.executeJavaScript('window.__alerts.join(" || ")');
  console.log('④ 导入提示：', alerts.slice(0, 220));

  await win.webContents.executeJavaScript(
    `(function () { closeGenderModal(); closeDoublesModal(); switchView('housing'); render(); return true; })()`
  );
  await new Promise(r => setTimeout(r, 800));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(SHOT, img.toPNG());
  console.log('⑤ 已截图 →', SHOT);

  const pass = xlsxOk && lsOk && stat.球员总数 === 257 && stat.房间总数 === 130;
  console.log(pass ? '===== 冒烟验证通过 =====' : '===== 冒烟验证失败 =====');
  win.destroy();
  app.exit(pass ? 0 : 1);
});
