// 本地数据「读不出来时不删除」的回归测试
// 覆盖：正常重启 / JSON 损坏 / 结构不对 / 版本号变化 / 显式清空
const fs = require('fs');
const { XLSX, readApp, readTestData } = require('./_helpers');
const html = readApp();
const code = html.match(/<script>([\s\S]*?)<\/script>/g).map(s => s.slice(8, -9)).reduce((a, b) => a.length >= b.length ? a : b, '');

const KEY = 'tennis_housing_state_v1';
const BAK = 'tennis_housing_state_v1.rescue';

// 模拟磁盘：跨会话共享
let disk = {};
const ls = {
  getItem: k => (k in disk ? disk[k] : null),
  setItem: (k, v) => { disk[k] = String(v); },
  removeItem: k => { delete disk[k]; }
};

const elements = {};
function makeEl(id) {
  return { id, innerHTML: '', textContent: '', className: '', style: {}, value: '', checked: false, dataset: {},
    onclick: null, appendChild() {}, setAttribute() {}, querySelectorAll: () => [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false } }, closest: () => null, click() {} };
}
const documentStub = {
  getElementById: id => { if (!elements[id]) elements[id] = makeEl(id); return elements[id]; },
  createElement: () => makeEl(''), body: makeEl('body'), addEventListener: () => {}
};

let alerts = [];
let confirmAnswer = true;

// 可用的 FileReader 替身：readAsText 会立即回调 onload，用于测试「恢复进度」
function FakeFileReader() {
  this.result = null;
  this.readAsText = file => {
    this.result = typeof file === 'string' ? file : file.__text;
    if (this.onload) this.onload({ target: { result: this.result } });
  };
}

/** 跑一个「会话」（页面加载一次） */
function run(extra) {
  const fn = new Function('XLSX', 'FileReader', 'document', 'alert', 'confirm', 'window', 'setInterval', 'clearInterval', 'URL', 'Blob', 'localStorage', 'setTimeout', '__alerts',
    'globalThis.__appSync = true; globalThis.alert = alert; globalThis.confirm = confirm;\n' + code + '\n' + extra + '; return globalThis.__t;');
  return fn({}, FakeFileReader, documentStub, s => alerts.push(s), () => confirmAnswer,
    { print() {}, scrollBy() {} }, () => 0, () => {}, URL, function () {}, ls,
    f => { try { f(); } catch (e) {} }, alerts);
}

let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (detail !== undefined ? '   → ' + JSON.stringify(detail) : '')); }
}

/* ============ 会话 1：正常使用并落盘 ============ */
disk = {}; alerts = []; confirmAnswer = false;
const A = run(`
  loadDemoData();
  render();
  globalThis.__t = { players: players.length, hasKey: !!localStorage.getItem(LS_KEY) };
`);
console.log('会话1 正常使用并落盘');
ok('数据已写入 localStorage', A.hasKey && A.players > 0, A);

/* ============ 会话 2：正常重启 —— 数据应完整回来，不触发抢救 ============ */
alerts = []; confirmAnswer = false;
const B = run(`
  globalThis.__t = { players: players.length, rescued: !!rescuedRawAt, hasBak: !!localStorage.getItem(LS_BAK) };
`);
console.log('会话2 正常重启（关机再开机）');
ok('名单被正确读回', B.players === A.players, B);
ok('未触发抢救留档', B.rescued === false, B);
ok('未产生多余保险位', B.hasBak === false, B);

/* ============ 会话 3：JSON 损坏 —— 必须留档而不是删除 ============ */
const corrupted = '{"v":1,"savedAt":"2026-09-12","players":[{"id":1,"name":"张';
disk = { [KEY]: corrupted };
alerts = []; confirmAnswer = false;
const C = run(`
  globalThis.__t = { players: players.length, rescued: !!rescuedRawAt,
    bakEqualsRaw: localStorage.getItem(LS_BAK) === ${JSON.stringify(corrupted)},
    bakLen: (localStorage.getItem(LS_BAK) || '').length };
`);
console.log('会话3 快照损坏（JSON 截断）');
ok('进入空看板而不是崩溃', C.players === 0, C);
ok('原始内容被原样留档', C.bakEqualsRaw === true, C);
ok('留档长度与原文一致', C.bakLen === corrupted.length, C);
ok('标记了「已抢救」用于提示用户', C.rescued === true, C);

/* ============ 会话 4：结构不对（players 为空数组）—— 同样留档 ============ */
const emptyArr = '{"v":1,"players":[]}';
disk = { [KEY]: emptyArr };
confirmAnswer = false;
const D = run(`
  globalThis.__t = { players: players.length, rescued: !!rescuedRawAt,
    bakEqualsRaw: localStorage.getItem(LS_BAK) === ${JSON.stringify(emptyArr)} };
`);
console.log('会话4 快照结构不对（players 为空）');
ok('进入空看板', D.players === 0, D);
ok('同样原样留档', D.bakEqualsRaw === true, D);
ok('标记了「已抢救」', D.rescued === true, D);

/* ============ 会话 5：版本号变化 —— 改进点：应尽力读取而不是当作无数据 ============ */
disk = { [KEY]: JSON.stringify({ v: 99, savedAt: new Date().toISOString(), players: [{ id: 7, name: '版本测试', group: 'U10-男', gender: '男', project: 'U10橙球单打(不分性别)' }], rooms: [], assignments: {} }) };
confirmAnswer = false;
const E = run(`
  globalThis.__t = { players: players.length, name: (players[0]||{}).name, rescued: !!rescuedRawAt };
`);
console.log('会话5 快照版本号变化（v:99）');
ok('仍能读回名单（不再误判为无数据）', E.players === 1 && E.name === '版本测试', E);
ok('未触发抢救', E.rescued === false, E);

/* ============ 会话 6：用户显式「清空数据」 —— 两个键都清干净 ============ */
disk = { [KEY]: '{"v":1,"players":[{"id":1,"name":"x","group":"U10-男","gender":"男","project":"U10橙球单打(不分性别)"}]}', [BAK]: '{坏数据}' };
confirmAnswer = true;      // resetAllData 里的确认框
const F = run(`
  resetAllData();
  globalThis.__t = { key: localStorage.getItem(LS_KEY), bak: localStorage.getItem(LS_BAK), players: players.length };
`);
console.log('会话6 用户主动「清空数据」');
ok('主键已清除', F.key === null, F);
ok('保险位也一并清除（不再提示可抢救）', F.bak === null, F);
ok('看板回到空态', F.players === 0, F);

/* ============ 会话 7：抢救导出不抛异常 ============ */
disk = { [KEY]: '{坏', };
alerts = []; confirmAnswer = true;   // 让启动提示选择「导出」
const G = run(`
  exportRescueSnapshot();
  globalThis.__t = { bak: (localStorage.getItem(LS_BAK) || '').length };
`);
console.log('会话7 抢救导出路径');
ok('调用导出不抛异常', true);
ok('留档内容仍在', G.bak === 2, G);

/* ============ 会话 8：「恢复进度」也要能吃下版本号不同的备份 ============ */
const backupV99 = JSON.stringify({
  v: 99, savedAt: new Date().toISOString(),
  players: [{ id: 3, name: '备份球员', group: 'U12-女', gender: '女', project: 'U12女子单打' }]
});
disk = {}; alerts = []; confirmAnswer = true;
const H = run(`
  importProgress({ target: { files: [{ __text: ${JSON.stringify(backupV99)} }], value: '' } });
  globalThis.__t = { players: players.length, name: (players[0]||{}).name, alerts: __alerts.join(' | ') };
`);
console.log('会话8 恢复版本号不同的备份文件（v:99）');
ok('备份能正常恢复（不再被版本号拦下）', H.players === 1 && H.name === '备份球员', H);
ok('没有弹出「导入进度失败」', !/导入进度失败/.test(H.alerts), H.alerts);

/* ============ 会话 9：明显不是本系统的文件必须被拒绝 ============ */
disk = {}; alerts = []; confirmAnswer = true;
const I = run(`
  importProgress({ target: { files: [{ __text: '{"foo":[1,2,3]}' }], value: '' } });
  globalThis.__t = { players: players.length, alerts: __alerts.join(' | ') };
`);
console.log('会话9 恢复一个不相干的文件');
ok('被正确拒绝并提示', /导入进度失败/.test(I.alerts), I.alerts);
ok('没有污染当前数据', I.players === 0, I);

console.log('\n通过 ' + pass + ' / 失败 ' + fail);
if (fail) process.exitCode = 1;
