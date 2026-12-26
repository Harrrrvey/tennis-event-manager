'use strict';
/**
 * 生成应用图标：tools/icon.html 渲染 -> 多尺寸 PNG -> build/icon.ico + build/icon.png
 * 运行： npx electron tools/make-icon.js
 */
const { app, BrowserWindow, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const BUILD = path.join(ROOT, 'build');
const SIZES = [16, 24, 32, 48, 64, 128, 256];

// 构建工具跑在临时用户目录，不污染正式程序的本地数据
app.setPath('userData', path.join(os.tmpdir(), 'tennis-icon-build'));

let win = null;

/**
 * 兜底收尾：任何情况（超时/异常）都必须销毁窗口再退出。
 * 教训：这个工具的窗口是无边框透明窗，一旦进程被中断而窗口还在，
 * 它就会以 1024px 的大方块永久钉在用户桌面左上角 —— 看起来像中了病毒。
 */
function bailout(code, reason) {
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (e) {}
  console.error('[icon] ' + reason);
  process.exit(code);
}

const guard = setTimeout(() => bailout(3, '超时退出（窗口已销毁）'), 60000);
guard.unref && guard.unref();

process.on('uncaughtException', e => bailout(4, '异常：' + (e && e.message)));
process.on('unhandledRejection', e => bailout(4, '未处理的拒绝：' + (e && e.message)));

function packIco(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  const dir = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  entries.forEach((e, i) => {
    const b = dir.subarray(i * 16, i * 16 + 16);
    b.writeUInt8(e.size >= 256 ? 0 : e.size, 0);  // 宽
    b.writeUInt8(e.size >= 256 ? 0 : e.size, 1);  // 高
    b.writeUInt8(0, 2);                            // 调色板数
    b.writeUInt8(0, 3);                            // 保留
    b.writeUInt16LE(1, 4);                         // 色彩平面
    b.writeUInt16LE(32, 6);                        // 位深
    b.writeUInt32LE(e.buf.length, 8);              // 数据长度
    b.writeUInt32LE(offset, 12);                   // 数据偏移
    offset += e.buf.length;
  });
  return Buffer.concat([header, dir, ...entries.map(e => e.buf)]);
}

app.whenReady().then(async () => {
  fs.mkdirSync(BUILD, { recursive: true });

  // offscreen 渲染：窗口从不显示在屏幕上，即使进程被中断也不会残留可见窗口
  win = new BrowserWindow({
    width: 1024,
    height: 1024,
    useContentSize: true,
    show: false,
    frame: false,
    transparent: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: { offscreen: true, backgroundThrottling: false }
  });

  await win.loadFile(path.join(__dirname, 'icon.html'));
  await new Promise(r => setTimeout(r, 900));

  const shot = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
  const base = nativeImage.createFromBuffer(shot.toPNG());
  const real = base.getSize();
  if (real.width < 256) {
    console.error('[icon] 截图尺寸异常：', JSON.stringify(real));
    app.exit(1);
    return;
  }

  const entries = [];
  for (const size of SIZES) {
    const img = base.resize({ width: size, height: size, quality: 'best' });
    const buf = img.toPNG();
    entries.push({ size, buf });
    fs.writeFileSync(path.join(BUILD, `icon-${size}.png`), buf);
  }

  fs.writeFileSync(path.join(BUILD, 'icon.ico'), packIco(entries));
  fs.writeFileSync(path.join(BUILD, 'icon.png'), base.resize({ width: 512, height: 512, quality: 'best' }).toPNG());
  fs.writeFileSync(path.join(BUILD, 'icon-1024.png'), shot.toPNG());

  console.log('[icon] 已生成 build/icon.ico（' + SIZES.join('/') + '）与 build/icon.png');
  win.destroy();
  app.exit(0);
});
