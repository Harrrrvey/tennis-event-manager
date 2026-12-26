'use strict';
/**
 * 校验 PDF：统计页数，并用 Chromium 内置 PDF 阅读器分屏截图便于目检。
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const PDF = process.env.PDF_PATH;
const OUT = process.env.PDF_SHOT_DIR;

app.setPath('userData', path.join(os.tmpdir(), 'tennis-pdfcheck'));
const guard = setTimeout(() => { console.error('timeout'); process.exit(3); }, 90000);
guard.unref && guard.unref();

app.whenReady().then(async () => {
  const buf = fs.readFileSync(PDF);
  const txt = buf.toString('latin1');
  const counts = [...txt.matchAll(/\/Count\s+(\d+)/g)].map(m => parseInt(m[1], 10));
  console.log('PDF 页数候选值：', counts.join(', '));

  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    width: 1400, height: 1000, useContentSize: true, show: true,
    webPreferences: { plugins: true }
  });
  await win.loadURL('file:///' + PDF.replace(/\\/g, '/'));
  await new Promise(r => setTimeout(r, 3000));

  const shots = [0, 900, 1800, 2700, 3600, 4500];
  for (let i = 0; i < shots.length; i++) {
    await win.webContents.executeJavaScript(
      `(function(){ const all = document.querySelectorAll('embed, #viewer, .scrollable, div');
        const sc = document.querySelector('#viewer .scrollable') || document.scrollingElement;
        if (sc) sc.scrollTop = ${shots[i]};
        window.scrollTo(0, ${shots[i]}); return true; })()`
    ).catch(() => {});
    await new Promise(r => setTimeout(r, 800));
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, 'pdf-' + i + '.png'), img.toPNG());
  }
  console.log('截图完成 →', OUT);
  win.destroy();
  app.exit(0);
});
