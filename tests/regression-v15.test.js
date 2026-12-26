// v15 回归：① 球员浮层定位/滚动 ② 双打三人队「一次解决两项」的即时反馈 ③ 点击球员名框不响应
const fs = require('fs');
const { XLSX, readApp, readTestData } = require('./_helpers');
const html = readApp();
const code = html.match(/<script>([\s\S]*?)<\/script>/g).map(s => s.slice(8, -9)).reduce((a, b) => a.length >= b.length ? a : b, '');

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (detail !== undefined ? '   → ' + JSON.stringify(detail) : '')); }
}

/* ---------------- 可捕获事件的 DOM 替身 ---------------- */
const elements = {};
function makeEl(id) {
  return { id, innerHTML: '', textContent: '', className: '', style: {}, value: '', checked: false, disabled: false, dataset: {},
    offsetWidth: undefined, offsetHeight: undefined, scrollTop: 0,
    onclick: null, appendChild() {}, setAttribute() {}, querySelectorAll: () => [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false } }, closest: () => null, click() {} };
}
let listeners = {};
const documentStub = {
  getElementById: id => { if (!elements[id]) elements[id] = makeEl(id); return elements[id]; },
  createElement: () => makeEl(''), body: makeEl('body'),
  addEventListener: (t, fn) => { (listeners[t] = listeners[t] || []).push(fn); },
  querySelectorAll: () => []
};
const fire = (t, ev) => (listeners[t] || []).forEach(fn => fn(ev));

const disk = {};
const ls = { getItem: k => (k in disk ? disk[k] : null), setItem: (k, v) => { disk[k] = String(v); }, removeItem: k => { delete disk[k]; } };
const alerts = [];
const WINDOW = { print() {}, scrollBy() {}, innerWidth: 1400, innerHeight: 800 };

function run(extra) {
  listeners = {};
  const fn = new Function('XLSX', 'FileReader', 'document', 'alert', 'confirm', 'window', 'setInterval', 'clearInterval', 'URL', 'Blob', 'localStorage', 'setTimeout', '__alerts', '__fire',
    code + '\n' + extra + '; return globalThis.__t;');
  return fn({}, function () {}, documentStub, s => alerts.push(s), () => true,
    WINDOW, () => 0, () => {}, URL, function () {}, ls,
    f => { try { f(); } catch (e) {} }, alerts, fire);
}

// 注意：事件对象必须在 vm 内部构造 —— 用 JSON 传进去会丢掉 dataTransfer 的方法
const EV_DEF = `const EV=(x,y)=>({ clientX:x, clientY:y, dataTransfer:{ setData(){}, effectAllowed:'' }, target:{ closest:()=>null }, stopPropagation(){} });`;

/* ==================================================================
   A. 球员浮层：位置必须夹在视口内，超高时贴顶并允许内部滚动
   ================================================================== */
console.log('A. 球员浮层定位');
{
  elements.playerPop = Object.assign(makeEl('playerPop'), { offsetWidth: 312, offsetHeight: 600 });

  const R = run(`
    loadDemoData();
    openPlayerPop(players[0].id, { clientX: 200, clientY: 780, type: 'click' });
    const el = document.getElementById('playerPop');
    globalThis.__t = { left: parseInt(el.style.left,10), top: parseInt(el.style.top,10), display: el.style.display, vis: el.style.visibility };
  `);
  ok('浮层已打开', R.display === 'block', R);
  ok('定位基于真实高度测量（不是固定 410px 估算）', Number.isFinite(R.top), R);
  ok('底边不越出视口（600 高 / 视口 800）', R.top + 600 <= 800, { top: R.top, bottom: R.top + 600 });
  ok('左侧也在视口内', R.left >= 8 && R.left + 312 <= 1400, R.left);

  elements.playerPop.offsetHeight = 900;      // 比整个视口还高
  const R2 = run(`
    loadDemoData();
    openPlayerPop(players[0].id, { clientX: 200, clientY: 780, type: 'click' });
    globalThis.__t = { top: parseInt(document.getElementById('playerPop').style.top,10) };
  `);
  ok('浮层高于视口时贴顶显示（top=8）', R2.top === 8, R2);

  const cssOk = /\.popover\{[^}]*max-height:calc\(100vh - 16px\)[^}]*overflow-y:auto/.test(html);
  ok('CSS 给浮层加了 max-height + overflow-y:auto（否则贴顶也看不到底部）', cssOk);
}

/* ==================================================================
   B. 双打三人队：给 A 选了同队的 B 之后，B 不应再被要求选搭档
   ================================================================== */
console.log('B. 双打三人队（一次解决两项）');
{
  const R = run(`
    const out={};
    loadDemoData();
    const keys = drawKeysFor('doubles');
    let cands=null;
    keys.forEach(k=>{ const l=players.filter(p=>doublesProjectOf(p)===k); if(!cands && l.length>=3) cands=l.slice(0,3); });
    cands.forEach(p=>{ p.doubles=true; p.dblTeam='测试三人队'; p.doublesPartner=null; p.doublesPartnerId=null; });
    rebuildKind('doubles');
    const p0=cands[0], p1=cands[1], p2=cands[2];
    out.names=[p0.name,p1.name,p2.name];
    out.before = players.filter(p=>doublesIssue(p)).length;

    stagePartner(p0.id, String(p1.id));                       // 给第一个人选同队的第二个人（暂存）
    const el = document.getElementById('doublesList');
    out.cntStaged = document.getElementById('doublesCount').textContent;
    out.hasSolvedRow = /mark-row solved/.test(el.innerHTML);
    const s = el.innerHTML, i = s.indexOf('mark-row solved'), j = s.indexOf('<div class="mark-row', i);
    out.solvedBlock = s.slice(i, j < 0 ? undefined : j);       // 只取「已解决」那一行，避免把下一行也算进来

    applyDoublesRow(p0.id);                                    // 点「确定」
    out.after = players.filter(p=>doublesIssue(p)).map(p=>p.name);
    out.symmetric = getPlayer(p1.id).doublesPartnerId===p0.id && getPlayer(p0.id).doublesPartnerId===p1.id;
    out.draftLeft = JSON.stringify(draftPartners);
    out.cntAfter = document.getElementById('doublesCount').textContent;
    out.p2Name = p2.name;
    globalThis.__t = out;
  `);

  ok('处理前 3 项', R.before === 3, R.before);
  ok('暂存后：被选中的那一行整行标记为「已解决」', R.hasSolvedRow === true, R.cntStaged);
  ok('暂存后：计数提示「另有 1 项已被选定，待确定」', /已被选定/.test(R.cntStaged || ''), R.cntStaged);
  ok('暂存后：该行不再出现搭档下拉（不需要重复选）', !/stagePartner/.test(R.solvedBlock || 'x'), R.solvedBlock);
  ok('暂存后：该行给出明确说明', /不需要再选搭档/.test(R.solvedBlock || ''), R.solvedBlock);
  ok('点确定后：A、B 同时解决，只剩第三人', R.after.length === 1 && R.after[0] === R.p2Name, R.after);
  ok('两人双向配对', R.symmetric === true);
  ok('已解决的暂存项被清理（不留过期「待确定」）', R.draftLeft === '{}', R.draftLeft);
  ok('计数恢复为 待处理 1 项', /待处理 1 项/.test(R.cntAfter || ''), R.cntAfter);
}

/* ==================================================================
   C. 点击球员名框：拖拽状态不能残留、微动不能吃掉点击
   ================================================================== */
console.log('C. 点击球员名框的响应');
{
  // C1. 轻微抖动被识别成拖拽（没有位移）→ 不能写 lastDragEndAt，否则后续点击被吞
  const R1 = run(`
    loadDemoData();
    ${EV_DEF}
    const pid = players[0].id;
    dragStart(EV(100,100), pid);
    const during = dragPid;
    dragEnd(EV(100,100));
    globalThis.__t = { during, after: dragPid, at: lastDragEndAt };
  `);
  ok('拖拽开始时记录 dragPid', R1.during != null, R1);
  ok('拖拽结束时 dragPid 被清空', R1.after === null, R1);
  ok('「未真正移动」的拖拽不写 lastDragEndAt（不会吃掉后续点击）', R1.at === 0, R1.at);

  // C2. 真正移动过 → 记一笔（用于避免落位后立刻误弹面板）
  const R2 = run(`
    loadDemoData();
    ${EV_DEF}
    dragStart(EV(100,100), players[0].id);
    __fire('dragover', { clientX: 220, clientY: 300 });
    const moved = dragMoved;
    dragEnd(EV(220,300));
    globalThis.__t = { moved, at: lastDragEndAt };
  `);
  ok('真实拖动会被识别为「移动过」', R2.moved === true, R2);
  ok('真实拖拽结束后写入 lastDragEndAt', R2.at > 0, R2.at);

  // C3. 残留 dragPid（模拟 dragend 未派发）→ 一次真实按下即被兜底清理
  const R3 = run(`
    loadDemoData();
    const pid = players[0].id;
    ${EV_DEF}
    dragStart(EV(100,100), pid);
    const stale = dragPid;
    const t = { dataset:{ pid: pid } }; t.closest = () => t;
    __fire('mousedown', { target: t });
    globalThis.__t = { stale, after: dragPid, down: downPlayerPid };
  `);
  ok('残留 dragPid 会在一次真实按下时被清理', R3.stale != null && R3.after === null, R3);
  ok('按下时记录名框 pid（供 mouseup 判定）', R3.down != null, R3.down);

  // C4. 点击被浏览器吞掉时，mouseup 仍能打开浮层
  elements.playerPop = Object.assign(makeEl('playerPop'), { offsetWidth: 312, offsetHeight: 400 });
  const R4 = run(`
    loadDemoData();
    const pid = players[0].id;
    const t = { dataset:{ pid: pid } }; t.closest = () => t;
    __fire('mousedown', { target: t });
    openPlayerPopOnUp(pid, { clientX: 300, clientY: 300, button: 0, type: 'mouseup' });
    const el = document.getElementById('playerPop');
    globalThis.__t = { opened: el.style.display, top: parseInt(el.style.top,10) };
  `);
  ok('mouseup 能打开浮层（点击被吞时的补救路径）', R4.opened === 'block', R4);
  ok('打开的浮层位置同样夹在视口内', R4.top >= 8 && R4.top + 400 <= 800, R4.top);

  // C5. 必须在同一个名框上按下再松开，避免误弹
  elements.playerPop = Object.assign(makeEl('playerPop'), { offsetWidth: 312, offsetHeight: 400 });
  const R5 = run(`
    loadDemoData();
    const el = document.getElementById('playerPop'); el.offsetWidth=312; el.offsetHeight=400;
    downPlayerPid = players[1].id;
    openPlayerPopOnUp(players[0].id, { clientX: 300, clientY: 300, button: 0, type: 'mouseup' });
    globalThis.__t = { opened: el.style.display };
  `);
  ok('在别的名框上按下、在这个名框松开 → 不误弹', R5.opened !== 'block', R5);

  // C6. 落位完成后的 250ms 内不弹面板（避免刚落位就误触）
  elements.playerPop = Object.assign(makeEl('playerPop'), { offsetWidth: 312, offsetHeight: 400 });
  const R6 = run(`
    loadDemoData();
    const el = document.getElementById('playerPop'); el.offsetWidth=312; el.offsetHeight=400;
    lastDragEndAt = Date.now();
    openPlayerPop(players[0].id, { clientX: 300, clientY: 300, type: 'click' });
    globalThis.__t = { opened: el.style.display };
  `);
  ok('真实拖拽刚结束的 250ms 内不弹面板', R6.opened !== 'block', R6);
}

console.log('\n通过 ' + pass + ' / 失败 ' + fail);
if (fail) process.exitCode = 1;
