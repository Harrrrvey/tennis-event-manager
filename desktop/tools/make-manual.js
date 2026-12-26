'use strict';
/**
 * 生成图文版 PDF 使用说明
 * ---------------------------------------------------------------
 * 1. 读取 tools/manual.template.html，把 {{IMG:xxx.png}} 换成 base64 内嵌图片
 * 2. 用 Chromium 排版后 printToPDF 输出 A4 横向 PDF
 * 3. 同时输出到：
 *      desktop/extra/manual.pdf           （随安装包一起分发）
 *      工作区根目录/网球赛事住宿分配系统_使用说明.pdf（独立交付物）
 *
 * 运行： npx electron tools/make-manual.js
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(ROOT, 'shots');
const BUILD = path.join(ROOT, 'build');
const EXTRA = path.join(ROOT, 'extra');
const OUT_MAIN = path.join(ROOT, '..', '网球赛事住宿分配系统_使用说明.pdf');

app.setPath('userData', path.join(os.tmpdir(), 'tennis-manual-profile'));

const guard = setTimeout(() => { console.error('[manual] 超时退出'); process.exit(3); }, 120000);
guard.unref && guard.unref();

function dataUri(file) {
  const buf = fs.readFileSync(file);
  return 'data:image/png;base64,' + buf.toString('base64');
}

app.whenReady().then(async () => {
  fs.mkdirSync(EXTRA, { recursive: true });

  let html = fs.readFileSync(path.join(__dirname, 'manual.template.html'), 'utf8');

  const missing = [];
  html = html.replace(/\{\{IMG:([^}]+)\}\}/g, (m, name) => {
    const f = path.join(SHOTS, name.trim());
    if (!fs.existsSync(f)) {
      const g = path.join(BUILD, name.trim());
      if (fs.existsSync(g)) return dataUri(g);
      missing.push(name.trim());
      return '';
    }
    return dataUri(f);
  });

  if (missing.length) {
    console.error('[manual] 缺少图片：', missing.join('、'));
    app.exit(1);
    return;
  }
  if (/\{\{IMG:/.test(html)) {
    console.error('[manual] 仍有未替换的图片占位符');
    app.exit(1);
    return;
  }

  const tmpHtml = path.join(os.tmpdir(), 'tennis-manual.html');
  fs.writeFileSync(tmpHtml, html, 'utf8');

  const win = new BrowserWindow({
    width: 1400, height: 900, show: false,
    webPreferences: { offscreen: false, backgroundThrottling: false }
  });
  await win.loadFile(tmpHtml);
  await new Promise(r => setTimeout(r, 1500));

  const pdf = await win.webContents.printToPDF({
    pageSize: 'A4',
    landscape: true,
    printBackground: true,
    margins: { top: 0.42, bottom: 0.5, left: 0.46, right: 0.46 },
    displayHeaderFooter: true,
    headerTemplate: '<div></div>',
    footerTemplate:
      '<div style="width:100%;font-size:8px;color:#9ca3af;text-align:center;font-family:Arial,sans-serif;">' +
      '第 <span class="pageNumber"></span> / <span class="totalPages"></span> 页　·　' +
      '网球赛事住宿分配系统 使用说明 v1.0.0</div>'
  });

  fs.writeFileSync(path.join(EXTRA, 'manual.pdf'), pdf);
  fs.writeFileSync(OUT_MAIN, pdf);

  console.log('[manual] PDF 已生成，大小 ' + (pdf.length / 1024).toFixed(0) + ' KB');
  console.log('[manual] →', path.join(EXTRA, 'manual.pdf'));
  console.log('[manual] →', OUT_MAIN);

  win.destroy();
  app.exit(0);
});
