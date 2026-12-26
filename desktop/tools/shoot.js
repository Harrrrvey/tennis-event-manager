'use strict';
/**
 * 说明书素材截取脚本
 * ---------------------------------------------------------------
 * 用 Electron 打开真实看板，导入合成选手测试数据，
 * 逐个界面截图，输出到 desktop/shots/。
 *
 * 说明：测试数据只用于生成说明书插图，不会进入安装包。
 * 运行： npx electron tools/shoot.js
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(ROOT, 'shots');
const DATA = path.join(ROOT, '..', 'test-data', 'synthetic-players.xlsx');

// 隔离的用户目录：不污染正式程序数据
app.setPath('userData', path.join(os.tmpdir(), 'tennis-shots-profile'));

const guard = setTimeout(() => bailout(3, '超时退出（窗口已销毁）'), 180000);
guard.unref && guard.unref();

let win = null;
let dpr = 1;

const log = (...a) => console.log('[shoot]', ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** 兜底收尾：无论超时还是异常，都必须先销毁窗口再退出，否则窗口会留在用户屏幕上 */
function bailout(code, reason) {
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (e) {}
  console.error('[shoot] ' + reason);
  process.exit(code);
}
process.on('uncaughtException', e => bailout(4, '异常：' + (e && e.message)));
process.on('unhandledRejection', e => bailout(4, '未处理的拒绝：' + (e && e.message)));

async function js(code) {
  return win.webContents.executeJavaScript(`(async () => { ${code} })()`);
}

async function snap(name) {
  const img = await win.webContents.capturePage();
  const p = path.join(SHOTS, name);
  fs.writeFileSync(p, img.toPNG());
  log('✓', name, JSON.stringify(img.getSize()));
}

/** 裁剪整屏截图中某个元素所在区域 */
async function snapOf(name, expr, pad = 18) {
  const box = await js(`
    const el = ${expr};
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    await new Promise(r => setTimeout(r, 120));
    const b = el.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  `);
  if (!box) { log('✗ 未找到元素：' + expr); return; }
  await sleep(180);
  const img = await win.webContents.capturePage();
  const size = img.getSize();
  const x = Math.max(0, Math.round((box.x - pad) * dpr));
  const y = Math.max(0, Math.round((box.y - pad) * dpr));
  const w = Math.min(size.width - x, Math.round((box.w + pad * 2) * dpr));
  const h = Math.min(size.height - y, Math.round((box.h + pad * 2) * dpr));
  if (w <= 8 || h <= 8) { log('✗ 裁剪区域过小：' + expr); return; }
  const out = img.crop({ x, y, width: w, height: h });
  fs.writeFileSync(path.join(SHOTS, name), out.toPNG());
  log('✓', name, JSON.stringify(out.getSize()));
}

/* ------------------------------------------------------------------ */

async function main() {
  fs.rmSync(SHOTS, { recursive: true, force: true });
  fs.mkdirSync(SHOTS, { recursive: true });

  win = new BrowserWindow({
    width: 1580,
    height: 980,
    useContentSize: true,
    show: true,
    x: 20,
    y: 20,
    backgroundColor: '#f5f6f8',
    title: '网球赛事住宿动态拼房管理系统',
    webPreferences: { contextIsolation: true, nodeIntegration: false, spellcheck: false }
  });

  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await sleep(900);

  // 拦掉原生弹窗（原生框无法截图，且会阻塞脚本）
  await js(`
    window.__alerts = [];
    window.alert = function (m) { window.__alerts.push(String(m)); };
    window.confirm = function (m) { window.__alerts.push('[confirm] ' + m); return true; };
    return true;
  `);
  dpr = await js('return window.devicePixelRatio;');
  log('devicePixelRatio =', dpr);

  /* ---------- 1. 首次打开：空看板 ---------- */
  await snap('01-首次打开-空看板.png');

  /* ---------- 2. 导入名单 ---------- */
  const b64 = fs.readFileSync(DATA).toString('base64');
  await js(`
    const bin = atob(${JSON.stringify(b64)});
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const f = new File([arr], '参赛名单.xlsx',
      { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    handleImport({ target: { files: [f], value: '' } });
    return true;
  `);
  await sleep(2200);
  log('导入完成，弹窗记录：', await js('return window.__alerts.length;'));

  /* ---------- 3. 补全性别弹窗 ---------- */
  await js(`closeMarkModal(); closeDoublesModal();
    if (!document.getElementById('genderModal').classList.contains('show')) openGenderModal(); return true;`);
  await sleep(500);
  await snap('02-补全性别弹窗.png');
  await js(`closeGenderModal(); return true;`);
  await sleep(300);

  /* ---------- 4. 住宿分配主界面 ---------- */
  await js(`switchView('housing'); currentDate = '10-02'; setMatchDate('10-02'); render(); return true;`);
  await sleep(700);
  await snap('03-住宿分配-总览.png');

  await snapOf('04-统计栏.png', `document.getElementById('statsBar')`);
  await snapOf('05-房间卡片.png', `document.getElementById('roomsGrid').children[0]`);
  await snapOf('06-侧栏-费用与落单.png',
    `document.querySelector('.sidebar')`);
  await snapOf('07-工具栏-调房按钮.png', `document.querySelector('.toolbar')`);

  /* ---------- 5. 选手标记弹窗 ---------- */
  await js(`openMarkModal(); return true;`);
  await sleep(500);
  await snap('08-选手标记弹窗.png');
  await js(`closeMarkModal(); return true;`);
  await sleep(300);

  /* ---------- 6. 双打待处理弹窗 ---------- */
  await js(`openDoublesModal(); return true;`);
  await sleep(500);
  await snap('09-双打待处理弹窗.png');
  await js(`closeDoublesModal(); return true;`);
  await sleep(300);

  /* ---------- 7. 比赛赛程：先录首轮对阵，再录两场比分 ---------- */
  await js(`
    switchView('bracket');
    currentKind = 'singles';
    currentGroup = 'U12男子单打';
    renderBracket();
    const b = brackets['singles']['U12男子单打'];
    const ids = Object.keys(b.entrantMap).map(Number);
    for (let i = 0; i < 4; i++) {
      const m = b.rounds[0][i];
      if (!m) continue;
      openDraw(m);
      drawSel.p1 = ids[i * 2];
      drawSel.p2 = ids[i * 2 + 1];
      saveDraw();
      closeDraw();
    }
    currentKind = 'singles'; currentGroup = 'U12男子单打';
    renderBracket();
    return true;
  `);
  await sleep(600);

  // 录入两场比分，让签表出现「胜方打勾 / 晋级」
  await js(`
    const b = brackets['singles']['U12男子单打'];
    function play(i, a, c) {
      const m = b.rounds[0][i];
      openScore(m);
      document.getElementById('score_format').value = 'one';
      document.getElementById('score_game').value = '6';
      onScoreOpt();
      document.getElementById('s_0_0').value = String(a);
      document.getElementById('s_0_1').value = String(c);
      saveScore();
      closeScore();
    }
    play(0, 6, 4);
    play(1, 6, 3);
    currentKind = 'singles'; currentGroup = 'U12男子单打';
    renderBracket();
    return true;
  `);
  await sleep(900);
  await snap('10-比赛赛程-单打签表.png');

  /* ---------- 8. 比分录入弹窗（含抢七行） ---------- */
  const scoreModalState = await js(`
    closeDraw(); closeScore();
    const b = brackets['singles']['U12男子单打'];
    openScore(b.rounds[0][2]);
    document.getElementById('score_format').value = 'one';
    document.getElementById('score_game').value = '6';
    onScoreOpt();
    document.getElementById('s_0_0').value = '7';
    document.getElementById('s_0_1').value = '6';
    onScoreInput(0);
    return document.getElementById('scoreModal').classList.contains('show');
  `);
  log('比分弹窗已展开 =', scoreModalState);
  await sleep(600);
  await snap('11-比分录入弹窗.png');
  await js(`closeScore(); return true;`);
  await sleep(300);

  /* ---------- 9. 首轮对阵录入弹窗 ---------- */
  const drawInputValue = await js(`
    closeDraw();
    const b = brackets['singles']['U12男子单打'];
    openDraw(b.rounds[0][5]);
    const inp = document.getElementById('draw_i_p1');
    inp.value = '王';
    drawFilter('p1');
    return inp.value;
  `);
  log('对阵弹窗搜索框 =', drawInputValue);
  await sleep(500);
  await snap('12-首轮对阵录入弹窗.png');
  await js(`closeDraw(); return true;`);
  await sleep(300);

  /* ---------- 10. 推进一天：历史锁定 ---------- */
  await js(`
    switchView('bracket');
    renderBracket();
    finishDay();
    return true;
  `);
  await sleep(1200);
  await js(`switchView('bracket'); renderBracket(); return true;`);
  await sleep(600);
  await snap('13-比赛日期推进.png');

  await js(`currentDate = '10-03'; switchView('housing'); render(); return true;`);
  await sleep(700);
  await snap('14-历史日锁定.png');

  /* ---------- 11. 双打签表 ---------- */
  await js(`
    switchView('bracket');
    currentKind = 'doubles';
    currentGroup = drawKeysFor('doubles')[0];
    renderBracket();
    return true;
  `);
  await sleep(700);
  await snap('15-双打签表.png');

  /* ---------- 12. 待生成日期 ---------- */
  await js(`
    currentDate = '10-06';
    switchView('housing');
    render();
    return true;
  `);
  await sleep(600);
  await snap('16-住宿待生成日.png');

  log('全部截图完成');
  win.destroy();
  app.exit(0);
}

app.whenReady().then(() => {
  main().catch(err => {
    console.error('[shoot] 失败：', err && err.stack || err);
    app.exit(1);
  });
});
