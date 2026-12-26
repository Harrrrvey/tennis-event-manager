// 持久化测试：模拟「关闭并重启」——两个独立上下文共享同一 localStorage
const fs = require('fs');
const assert = require('node:assert/strict');
const { XLSX, readApp, readTestData } = require('./_helpers');
const html = readApp();
const code = html.match(/<script>([\s\S]*?)<\/script>/g).map(s=>s.slice(8,-9)).reduce((a,b)=>a.length>=b.length?a:b,'');

// 共享的“磁盘”存储（模拟浏览器把 localStorage 落盘）
const disk = {};
const ls = {
  getItem: k => (k in disk ? disk[k] : null),
  setItem: (k, v) => { disk[k] = String(v); },
  removeItem: k => { delete disk[k]; }
};

const elements = {};
function makeEl(id) {
  return { id, innerHTML:'', textContent:'', className:'', style:{}, value:'', checked:false, dataset:{},
    onclick:null, appendChild(){}, setAttribute(){}, querySelectorAll:()=>[],
    classList:{ add(){}, remove(){}, toggle(){}, contains(){return false} }, closest:()=>null };
}
const documentStub = {
  getElementById:(id)=>{ if(!elements[id]) elements[id]=makeEl(id); return elements[id]; },
  createElement:()=>makeEl(''), body:makeEl('body'), addEventListener:()=>{}
};
const alerts = [];

function run(extra) {
  const fn = new Function('XLSX','FileReader','document','alert','confirm','window','setInterval','clearInterval','URL','Blob','localStorage','setTimeout',
    code + extra + '; return globalThis.__t;');
  return fn({}, function(){}, documentStub, (s)=>alerts.push(s), ()=>true,
    { print(){}, scrollBy(){} }, ()=>0, ()=>{}, URL, function(){}, ls, (f)=>{ try{f();}catch(e){} });
}

// ===== 第一次会话：产生运营数据并落盘 =====
const A = run(`
const R={};
// 0) 看板初始为空（不再预置演示数据），本测试显式载入演示数据作为基线
loadDemoData();
// 1) 录一场单打比分（触发淘汰）
let f=null, fk=null;
Object.keys(brackets.singles).forEach(k=>{ if(f) return; const b=brackets.singles[k]; if(!b) return;
  const m=b.rounds[0].find(x=>x.p1!=null&&x.p2!=null&&!x.bye&&!getPlayer(x.p1).doubles&&!getPlayer(x.p2).doubles);
  if(m){ f=m; fk=k; } });
f.sets=[[6,4],[6,3]]; f.winner=f.p1; f.date='10-03'; f.bye=false;
propagate(brackets.singles[fk],0,f.i,f.winner);
recomputeEliminations();
R.loser = f.p2;
// 2) 标记家长同住
const par = players.find(p=>!p.parentStay && !p.doubles);
par.parentStay = true; syncLockedRooms(); buildAllAssignments();
R.parentId = par.id;
// 3) 手工调房锁定
recordPins([f.p1]);
// 4) 结束当日（冻结）
finishDay();
// 5) 改一个房间号
renameRoom(rooms[0].id, '8888');
render();               // 触发 saveState()
R.players = players.length;
R.singlesElimCount = Object.keys(singlesElim).length;
R.frozen = [...frozenDays].join(',');
R.pins = JSON.stringify(manualPins['10-03']||{});
R.roomLabel = rooms[0].label;
R.curDate = currentDate;
globalThis.__t = R;
`);

// ===== 第二次会话：模拟电脑重启后重新打开 =====
const B = run(`
const R={};
R.loadedFromDisk = !!(localStorage.getItem(LS_KEY));
R.players = players.length;
R.singlesElimCount = Object.keys(singlesElim).length;
R.loserStillOut = (()=>{ const a=assignments['10-04']||{}; return !Object.keys(a).some(r=>(a[r]||[]).includes(A_LOSER)); })();
R.parentKept = players.some(p=>p.id===A_PARENT && p.parentStay);
R.roomLabel = (rooms.find(r=>r.label==='8888')?'8888':'丢失');
R.frozen = [...frozenDays].join(',');
R.curDate = currentDate;
// 备份→恢复 往返验证（模拟「备份进度 / 恢复进度」）
const json = JSON.stringify(snapshot());
loadDemoData();                 // 先清空为演示数据
applyState(JSON.parse(json));   // 再从备份恢复
render();
R.rtPlayers = players.length;
R.rtElim = Object.keys(singlesElim).length;
R.rtRoom = (rooms.find(r=>r.label==='8888') ? '8888' : '丢失');
R.rtFrozen = [...frozenDays].join(',');
globalThis.__t = R;
`.replace('A_LOSER', String(A.loser)).replace('A_PARENT', String(A.parentId)));

console.log('======== 第一次会话（产生数据） ========');
console.log('球员数:', A.players, '| 单打淘汰数:', A.singlesElimCount);
console.log('家长标记球员id:', A.parentId, '| 冻结日:', A.frozen, '| 当前日:', A.curDate);
console.log('房间改名:', A.roomLabel, '| 手工锁定:', A.pins);
console.log('已写入 localStorage 的键:', Object.keys(disk).join(',') || '(无)');
console.log('存储体积:', disk['tennis_housing_state_v1'] ? (disk['tennis_housing_state_v1'].length/1024).toFixed(1)+' KB' : '0');
console.log();
console.log('======== 第二次会话（模拟重启后重新打开） ========');
console.log('从磁盘恢复成功:', B.loadedFromDisk);
console.log('球员数:', B.players);
console.log('单打淘汰数:', B.singlesElimCount);
console.log('淘汰者10-04仍未在房:', B.loserStillOut);
console.log('家长同住标记保留:', B.parentKept);
console.log('房间号改名保留:', B.roomLabel);
console.log('历史冻结日保留:', B.frozen, '| 当前日:', B.curDate);
console.log();
console.log('======== 备份→恢复 往返 ========');
console.log('恢复后球员数:', B.rtPlayers, '| 淘汰数:', B.rtElim);
console.log('恢复后房间号:', B.rtRoom, '| 冻结日:', B.rtFrozen);

assert.ok(A.players > 0, '首次会话应载入球员');
assert.equal(A.singlesElimCount, 1);
assert.ok(disk['tennis_housing_state_v1'], '首次会话应写入快照');
assert.equal(B.loadedFromDisk, true);
assert.equal(B.players, A.players);
assert.equal(B.singlesElimCount, A.singlesElimCount);
assert.equal(B.loserStillOut, true);
assert.equal(B.parentKept, true);
assert.equal(B.roomLabel, '8888');
assert.equal(B.frozen, A.frozen);
assert.equal(B.curDate, A.curDate);
assert.equal(B.rtPlayers, A.players);
assert.equal(B.rtElim, A.singlesElimCount);
assert.equal(B.rtRoom, '8888');
assert.equal(B.rtFrozen, A.frozen);
console.log('\n===== 通过 15 / 失败 0 =====');
