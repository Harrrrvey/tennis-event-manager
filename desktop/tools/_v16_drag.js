'use strict';
/**
 * v16 回归测试（真实输入事件）：「拖拽后点击球员名框没反应」的根因验证与防回归。
 *
 * 用 CDP 的 Input.setInterceptDrags + Input.dispatchDragEvent 触发**真实** HTML5 拖放
 * （与 Puppeteer/Playwright 的 dragAndDrop 同一套机制），页面会收到真实的拖拽事件链，
 * 因此可以验证「在 drop 回调里同步重绘会不会把 dragend 弄丢」。
 *
 * 覆盖：
 *   A. 基线：点击名框 → 浮层打开
 *   B. 跨房间真实拖拽 → 事件链必须包含 dragend（旧代码在此丢 dragend）
 *   C. 拖拽结束后点击 → 浮层打开，且打开的是被点的球员
 *   D. 对抗性：人为注入 dragPid / dragMoved / dragStartXY 残留 → 点击仍必须打开（旧代码必失败）
 *   E. 落位被拒（校验失败）后 → 点击仍必须打开
 *   F. 防误触：刚落位 250ms 内点击不弹，超过时间窗后恢复
 *
 * 只用于验证，不参与打包。
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, '..', 'test-data', 'synthetic-players.xlsx');
// 默认测 app/index.html；设 V16_PAGE 可指向别的副本（用于「旧代码必须失败」的受控验证）
const PAGE = process.env.V16_PAGE ? path.resolve(ROOT, process.env.V16_PAGE) : path.join(ROOT, 'app', 'index.html');

app.setPath('userData', path.join(os.tmpdir(), 'tennis-v16test'));
let win = null;
// 可见窗口的脚本必须带兜底收尾：任何异常/超时都先销毁窗口再退出，
// 否则中断后台任务只会杀掉 shell，窗口会残留在桌面上（踩过事故）。
function bailout(code) {
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (e) {}
  process.exit(code);
}
const guard = setTimeout(() => { console.error('[v16] 超时，强制收尾'); bailout(3); }, 180000);
guard.unref && guard.unref();
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  (' + extra + ')' : '')); }
  else { fail++; console.log('  ✗ ' + name + (extra ? '  (' + extra + ')' : '')); }
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const js = code => win.webContents.executeJavaScript(`(async () => { ${code} })()`);

app.whenReady().then(async () => {
  win = new BrowserWindow({
    // 必须是可见窗口：隐藏窗口的合成器不会渲染 position:fixed 浮层，
    // capturePage 只会拿到旧帧（截图会缺浮层），检查起来会误判。
    width: 1580, height: 900, useContentSize: true, show: true,
    backgroundColor: '#f5f6f8', webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  await win.loadFile(PAGE);
  await sleep(900);
  await js(`window.__appSync=true; window.alert=function(){}; window.confirm=function(){return true;}; return true;`);

  const b64 = fs.readFileSync(DATA).toString('base64');
  await js(`
    const bin=atob(${JSON.stringify(b64)});
    const arr=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
    handleImport({ target:{ files:[new File([arr],'名单.xlsx')], value:'' } });
    return true;
  `);
  await sleep(2500);
  await js(`closeGenderModal(); closeDoublesModal(); switchView('housing'); render(); return true;`);
  await sleep(600);

  /* ---------- 事件日志（capture，不改变被测逻辑） ---------- */
  await js(`
    window.__log=[];
    ['mousedown','mouseup','click','dragstart','dragend','drop'].forEach(t=>{
      document.addEventListener(t, e=>{
        const g=(e.target && e.target.closest && e.target.closest('.player')) ? e.target.closest('.player').dataset.pid : '';
        window.__log.push(t + (g ? ('#'+g) : ''));
      }, true);
    });
    return true;
  `);

  async function realClick(x, y) {
    win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) });
    await sleep(25);
    win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
    await sleep(35);
    win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
    await sleep(150);
  }
  const popState = () => js(`
    const el=document.getElementById('playerPop');
    return { open: el.style.display==='block' && el.style.visibility!=='hidden' && el.offsetHeight>0,
             popPid, log: window.__log.slice() };
  `);
  // 每次点击前重新取一个「当前确实可见」的名框坐标（拖拽后布局会变）
  const pickClickable = () => js(`
    const els=[...document.querySelectorAll('.rooms-grid .player')].filter(e=>{
      const b=e.getBoundingClientRect();
      return b.top>120 && b.bottom<840 && b.left>340 && b.right<1460 && b.width>20;
    });
    if(!els.length) return null;
    const el=els[els.length-1];
    const b=el.getBoundingClientRect();
    return { pid:Number(el.dataset.pid), x:Math.round(b.left+b.width/2), y:Math.round(b.top+b.height/2) };
  `);
  const injectResidue = code => js(`closePlayerPop(); lastDragEndAt=0; window.__log=[]; ${code} return true;`);

  const dbg = win.webContents.debugger;
  dbg.attach('1.3');
  let dragData = null;
  dbg.on('message', (ev, method, params) => { if (method === 'Input.dragIntercepted') dragData = params.data; });
  async function realDrag(from, to) {
    dragData = null;
    await dbg.sendCommand('Input.setInterceptDrags', { enabled: true });
    await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(from.x), y: Math.round(from.y), button: 'left', clickCount: 1 });
    for (let i = 1; i <= 4; i++) {
      const t = i / 4;
      await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved',
        x: Math.round(from.x + (to.x - from.x) * t), y: Math.round(from.y + (to.y - from.y) * t), button: 'left' });
      await sleep(35);
    }
    await sleep(120);
    const data = dragData || { items: [], dragOperationsMask: 1 };
    const base = { x: Math.round(to.x), y: Math.round(to.y), data };
    await dbg.sendCommand('Input.dispatchDragEvent', Object.assign({ type: 'dragEnter' }, base));
    await sleep(50);
    await dbg.sendCommand('Input.dispatchDragEvent', Object.assign({ type: 'dragOver' }, base));
    await sleep(50);
    await dbg.sendCommand('Input.dispatchDragEvent', Object.assign({ type: 'drop' }, base));
    await sleep(60);
    await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(to.x), y: Math.round(to.y), button: 'left', clickCount: 1 });
    await dbg.sendCommand('Input.setInterceptDrags', { enabled: false });
    await sleep(650);
  }

  /* ---------- 构造场景：两个不同房间、同组别的球员 ---------- */
  const scene = await js(`
    const sel=document.getElementById('filterGroup');
    sel.value='U10-男'; document.getElementById('filterStatus').value=''; document.getElementById('searchBox').value='';
    render(); await new Promise(r=>setTimeout(r,250));
    window.scrollTo(0,0); await new Promise(r=>setTimeout(r,150));
    const cards=[...document.querySelectorAll('.rooms-grid > div')].map(c=>{
      const rn=c.querySelector('.room-no');
      const ps=[...c.querySelectorAll('.player')].map(el=>{
        const b=el.getBoundingClientRect(), pid=Number(el.dataset.pid), g=getPlayer(pid)||{};
        return { pid, x:Math.round(b.left+b.width/2), y:Math.round(b.top+b.height/2), group:g.group, free:housedFree(pid,currentDate) };
      });
      return { label: rn?rn.textContent.trim():'', players: ps };
    }).filter(c=>c.players.length && c.players.every(p=>p.y>120 && p.y<840 && p.x>340 && p.x<1460));
    const flat=[]; for(const c of cards) for(const p of c.players) flat.push(Object.assign({label:c.label},p));
    let src=null, dst=null;
    outer: for(const a of flat) for(const b of flat){
      if(a.pid!==b.pid && a.group===b.group && a.free && b.free && a.label!==b.label){ src=a; dst=b; break outer; }
    }
    return { n:flat.length, src, dst };
  `);
  console.log('场景：可拖拽名框 ' + scene.n + ' 个，U10-男');
  if (!scene.src || !scene.dst) { console.log('无法构造跨房间拖拽场景'); win.destroy(); app.exit(1); return; }
  console.log('  拖拽源 pid=' + scene.src.pid + '（' + scene.src.label + '）→ 目标 pid=' + scene.dst.pid + '（' + scene.dst.label + '）\n');

  /* ================= A. 基线 ================= */
  console.log('A. 基线：未拖拽时点击名框');
  await injectResidue('');
  let c1 = await pickClickable();
  await realClick(c1.x, c1.y);
  const A = await popState();
  ok('点击后浮层打开', A.open, 'popPid=' + A.popPid);
  ok('打开的是被点击的球员', A.popPid === c1.pid, '期望 ' + c1.pid + ' 实际 ' + A.popPid);
  ok('事件链含 mousedown/mouseup/click', ['mousedown', 'mouseup', 'click'].every(t => A.log.join(',').includes(t)));

  /* ================= B. 跨房间真实拖拽 ================= */
  console.log('\nB. 跨房间真实拖拽（旧代码在 drop 里同步重绘 → 丢失 dragend）');
  await injectResidue('');
  await realDrag(scene.src, scene.dst);
  const B = await js(`return { log: window.__log.slice(), dragPid, dragMoved, dragStartXY, popPid,
      dragging: document.querySelectorAll('.player.dragging').length };`);
  const chain = B.log.join(' ');
  console.log('  事件链: ' + chain);
  ok('事件链包含 dragstart', chain.includes('dragstart'));
  ok('事件链包含 drop', chain.includes('drop'));
  ok('事件链包含 dragend（拖拽会话正常收尾）', chain.includes('dragend'), chain);
  ok('结束后 dragPid 已清空', B.dragPid == null, 'dragPid=' + B.dragPid);
  ok('结束后 dragMoved 已复位', B.dragMoved === false);
  ok('结束后 dragStartXY 已复位', B.dragStartXY == null);
  ok('结束后无 .dragging 残留样式', B.dragging === 0, 'dragging=' + B.dragging);
  // 落位后浏览器可能补发一次 mouseup（落在被拖拽的球员上）。若此时把这次 mouseup
  // 当成点击处理，就会为「被拖拽的球员」误弹浮层 —— 浮层正好盖在鼠标附近，
  // 用户紧接着点击别的名框就会被浮层吃掉，表现为「点了没反应」。
  ok('落位后未误弹浮层（popPid 仍为空）', B.popPid == null, 'popPid=' + B.popPid);

  /* ================= C. 拖拽后点击 ================= */
  console.log('\nC. 拖拽结束后点击另一个名框');
  await js(`closePlayerPop(); window.__log=[]; return true;`);
  let c2 = await pickClickable();
  await realClick(c2.x, c2.y);
  const C = await popState();
  ok('拖拽后点击名框能打开浮层', C.open, 'pid=' + c2.pid + ' popPid=' + C.popPid);
  ok('打开的是被点击的那位球员', C.popPid === c2.pid, '期望 ' + c2.pid + ' 实际 ' + C.popPid);

  /* ================= D. 对抗性：残留注入 ================= */
  console.log('\nD. 对抗性：人为注入残留状态后点击（旧代码此处必然点不开）');
  const residues = [
    { name: 'dragPid 残留', code: `dragPid=${scene.src.pid};` },
    { name: 'dragPid + dragMoved 残留', code: `dragPid=${scene.src.pid}; dragMoved=true; dragStartXY={x:10,y:10};` },
    { name: 'dragStartXY 残留', code: `dragPid=${scene.src.pid}; dragStartXY={x:10,y:10};` }
  ];
  for (const r of residues) {
    await injectResidue(r.code);
    let c = await pickClickable();
    await realClick(c.x, c.y);
    const R = await popState();
    ok(r.name + ' → 点击仍能打开浮层', R.open, 'popPid=' + R.popPid);
    const after = await js(`return { dragPid, dragMoved };`);
    ok(r.name + ' → 残留已被自动清理', after.dragPid == null && after.dragMoved === false,
      'dragPid=' + after.dragPid + ' dragMoved=' + after.dragMoved);
  }

  /* ================= E. 落位被拒后仍可点击 ================= */
  console.log('\nE. 落位被拒（校验失败）后点击');
  const ej = await js(`
    closePlayerPop(); lastDragEndAt=0;
    const assign=assignments[currentDate];
    const fullRid=Object.keys(assign).find(rid=>(assign[rid]||[]).length>=2);
    dragPid=${scene.src.pid}; dragMoved=true; dragStartXY={x:5,y:5};
    window.__alerts=[];
    dropToRoom(fullRid);
    return { fullRid, dragPid, dragMoved, alerts: window.__alerts.slice() };
  `);
  ok('被拒落位后 dragPid 已清空', ej.dragPid == null, 'dragPid=' + ej.dragPid + ' 房间=' + ej.fullRid);
  await js(`closePlayerPop(); lastDragEndAt=0; window.__log=[]; return true;`);
  let c3 = await pickClickable();
  await realClick(c3.x, c3.y);
  const E = await popState();
  ok('被拒落位后点击仍能打开浮层', E.open, 'popPid=' + E.popPid);

  /* ================= F. 防误触时间窗 ================= */
  console.log('\nF. 防误触：刚落位后的 250ms 时间窗（确定性断言，不依赖 CDP 往返耗时）');
  const F = await js(`
    const el=document.getElementById('playerPop');
    const isOpen=()=> el.style.display==='block' && el.visibility!=='hidden' && el.offsetHeight>0;
    const pid=players[0].id;
    closePlayerPop(); lastDragEndAt=Date.now();
    let threw=false;
    try{ openPlayerPop(pid,{clientX:600,clientY:400}); }catch(e){ threw=true; }
    const blockedInWindow = !isOpen() && !threw;
    closePlayerPop(); lastDragEndAt=0;
    openPlayerPop(pid,{clientX:600,clientY:400});
    const opensAfterWindow = isOpen();
    closePlayerPop();
    return { blockedInWindow, opensAfterWindow, threw };
  `);
  ok('落位后 250ms 内不弹浮层（防误触）', F.blockedInWindow, 'blocked=' + F.blockedInWindow + ' threw=' + F.threw);
  ok('超出时间窗后正常打开', F.opensAfterWindow);

  /* ---------- G. 真实输入：落位 650ms 后点击（端到端） ---------- */
  console.log('\nG. 真实输入端到端：拖拽落位后再点击');
  await injectResidue('');
  await realDrag(scene.dst, scene.src);
  await js(`closePlayerPop(); window.__log=[]; return true;`);
  let c6 = await pickClickable();
  await realClick(c6.x, c6.y);
  const G = await popState();
  ok('拖拽落位后点击名框能打开浮层', G.open, 'pid=' + c6.pid + ' popPid=' + G.popPid);
  ok('打开的是被点击的那位球员', G.popPid === c6.pid, '期望 ' + c6.pid + ' 实际 ' + G.popPid);
  try {
    // 隐藏窗口的合成器不会自动重绘，capturePage 会拿到旧帧 —— 先强制重绘
    await sleep(200);
    win.webContents.invalidate();
    await sleep(400);
    const shot = await win.webContents.capturePage();
    fs.writeFileSync(path.join(ROOT, 'shots', '_v16-拖拽后点击浮层.png'), shot.toPNG());
    const vis = await js(`const el=document.getElementById('playerPop'); const r=el.getBoundingClientRect();
      return { open: el.style.display==='block', x:Math.round(r.left), y:Math.round(r.top), w:Math.round(r.width), h:Math.round(r.height), vh:window.innerHeight };`);
    console.log('  （截图已保存 shots/_v16-拖拽后点击浮层.png；浮层 ' + JSON.stringify(vis) + '）');
  } catch (e) { console.log('  截图失败：' + e.message); }

  /* ================= I. 兜底路径：mousedown 未被捕获时 mouseup 仍能打开 ================= */
  console.log('\nI. 兜底：mousedown 被吞掉时，mouseup 仍应能打开浮层');
  const I1 = await js(`
    const el=document.getElementById('playerPop');
    const isOpen=()=> el.style.display==='block' && el.visibility!=='hidden' && el.offsetHeight>0;
    const a=players[0].id, b=players[1].id;
    const r={};
    closePlayerPop(); lastDragEndAt=0; downPlayerPid=null;
    openPlayerPopOnUp(a,{button:0});            r.noDown = isOpen();
    closePlayerPop(); downPlayerPid=b;
    openPlayerPopOnUp(a,{button:0});            r.otherBox = isOpen();
    closePlayerPop(); downPlayerPid=a;
    openPlayerPopOnUp(a,{button:0});            r.sameBox = isOpen();
    closePlayerPop(); downPlayerPid=null; lastDragEndAt=Date.now();
    openPlayerPopOnUp(a,{button:0});            r.afterDrag = isOpen();
    closePlayerPop(); downPlayerPid=null; lastDragEndAt=0;
    return r;
  `);
  ok('mousedown 未被捕获时 mouseup 仍能打开', I1.noDown === true);
  ok('按下的是别的名框时不误弹', I1.otherBox === false);
  ok('同一个名框按下→松开能打开', I1.sameBox === true);
  ok('刚拖拽完成的时间窗内 mouseup 不弹', I1.afterDrag === false);

  await js(`closePlayerPop(); lastDragEndAt=0; downPlayerPid=null; window.__log=[]; return true;`);
  let cI = await pickClickable();
  win.webContents.sendInputEvent({ type: 'mouseMove', x: cI.x, y: cI.y });
  await sleep(20);
  win.webContents.sendInputEvent({ type: 'mouseUp', x: cI.x, y: cI.y, button: 'left', clickCount: 1 });
  await sleep(160);
  const I2 = await popState();
  ok('真实 mouseup（无 mousedown）也能打开浮层', I2.open, 'pid=' + cI.pid + ' popPid=' + I2.popPid);

  console.log('\n' + (fail === 0
    ? '===== v16 全部通过：' + pass + ' 项断言 ====='
    : '===== v16 失败 ' + fail + ' 项 / 通过 ' + pass + ' 项 ====='));
  win.destroy();
  app.exit(fail === 0 ? 0 : 1);
});
