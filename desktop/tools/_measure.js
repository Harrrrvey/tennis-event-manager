'use strict';
/**
 * 测量说明书每一章的实际渲染高度，用于判断是否会溢出一页。
 * A4 横向 + 页边距后，单页正文可用尺寸约为 1034 x 705 CSS px（96dpi）。
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(ROOT, 'shots');
const BUILD = path.join(ROOT, 'build');

app.setPath('userData', path.join(os.tmpdir(), 'tennis-measure'));
const guard = setTimeout(() => { console.error('timeout'); process.exit(3); }, 90000);
guard.unref && guard.unref();

app.whenReady().then(async () => {
  let html = fs.readFileSync(path.join(__dirname, 'manual.template.html'), 'utf8');
  html = html.replace(/\{\{IMG:([^}]+)\}\}/g, (m, name) => {
    const f = path.join(SHOTS, name.trim());
    const g = path.join(BUILD, name.trim());
    const src = fs.existsSync(f) ? f : (fs.existsSync(g) ? g : null);
    if (!src) { console.error('缺图', name); return ''; }
    return 'data:image/png;base64,' + fs.readFileSync(src).toString('base64');
  });
  const tmp = path.join(os.tmpdir(), 'tennis-manual-measure.html');
  fs.writeFileSync(tmp, html, 'utf8');

  const win = new BrowserWindow({
    width: 1034, height: 1000, useContentSize: true, show: false,
    webPreferences: { offscreen: false, backgroundThrottling: false }
  });
  await win.loadFile(tmp);
  await new Promise(r => setTimeout(r, 1800));

  const data = await win.webContents.executeJavaScript(`
    Array.from(document.querySelectorAll('body > section')).map((s, i) => {
      const ph = s.querySelector('.ph h2');
      return {
        i: i + 1,
        title: ph ? ph.textContent : '(封面)',
        imgCount: s.querySelectorAll('img').length,
        h: Math.round(s.getBoundingClientRect().height)
      };
    })
  `);

  const LIMIT = 705;
  console.log('单页可用高度参考：' + LIMIT + 'px（正文宽 1034px）');
  console.log('--------------------------------------------------------------');
  data.forEach(d => {
    const flag = d.h > LIMIT ? '  ✗ 溢出 ' + (d.h - LIMIT) + 'px' : (d.h > LIMIT - 25 ? '  ⚠ 接近上限' : '');
    console.log(String(d.i).padStart(2) + '  ' + String(d.h).padStart(4) + 'px  ' + d.title + flag);
  });
  win.destroy();
  app.exit(0);
});
