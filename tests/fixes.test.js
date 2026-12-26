// 代码评审问题修复验证（对应 docs/CODE_REVIEW_1.md）
const fs = require('fs');
const assert = require('node:assert/strict');
const { XLSX, readApp, readTestData } = require('./_helpers');
const html = readApp();
const code = html.match(/<script>([\s\S]*?)<\/script>/g).map(s=>s.slice(8,-9)).reduce((a,b)=>a.length>=b.length?a:b,'');

const store = {};
const localStorageStub = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; }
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

const test = `
globalThis.__appSync = true;
globalThis.alert = alert;
globalThis.confirm = confirm;
const R={};
loadDemoData();          // 看板已改为「初始无数据」，本脚本显式载入演示数据作为基线
function roomOf2(pid, asg){ let r=null; Object.keys(asg||{}).forEach(k=>{ if((asg[k]||[]).includes(pid)) r=k; }); return r; }

// ---------- P0-1 淘汰传导 ----------
let found=null, fkey=null;
Object.keys(brackets.singles).forEach(k=>{
  if(found) return;
  const b=brackets.singles[k]; if(!b) return;
  const m=b.rounds[0].find(x=>x.p1!=null && x.p2!=null && !x.bye && !getPlayer(x.p1).doubles && !getPlayer(x.p2).doubles);
  if(m){ found=m; fkey=k; }
});
const W=found.p1, L=found.p2;
found.sets=[[6,4],[6,3]]; found.winner=W; found.date='10-03'; found.bye=false;
propagate(brackets.singles[fkey], 0, found.i, W);
recomputeEliminations();
R['P0-1 单打淘汰记录数'] = Object.keys(singlesElim).length;
R['P0-1 负方已记录淘汰'] = (singlesElim[L]==='10-03');
R['P0-1 负方失去住房资格'] = !housedFree(L,'10-04');
finalizedDays.add('10-03');
buildAllAssignments();
const placedOn=(pid,d)=>{ const a=assignments[d]||{}; return Object.keys(a).some(r=>(a[r]||[]).includes(pid)); };
R['P0-1 淘汰者10-04已退房'] = !placedOn(L,'10-04');
R['P0-1 胜方10-04仍在住'] = placedOn(W,'10-04');

// ---------- P2-2 保房（未淘汰者保留原房原队友） ----------
const a3=assignments['10-03'];
let keepRid=null, kA=null, kB=null;
Object.keys(a3).forEach(r=>{
  const o=a3[r]||[];
  if(keepRid) return;
  if(o.length===2 && !roomStates[r]?.type && [W].every(x=>o.includes(x))===false){
    const [u,v]=o;
    if(u!==W && v!==W && u!==L && v!==L && !singlesElim[u] && !singlesElim[v]){ keepRid=r; kA=u; kB=v; }
  }
});
buildAllAssignments();
const a3b=assignments['10-03'];
const sameRoom = !!keepRid && (a3b[keepRid]||[]).includes(kA) && (a3b[keepRid]||[]).includes(kB);
R['P2-2 幸存者保持原房原队友'] = sameRoom;

// ---------- P1-1 同房续住者不被挤出 ----------
renewPlayers.clear();
singlesElim={};  // 清空后单独构造
const a3c=assignments['10-03'];
let rrid=null;
Object.keys(a3c).forEach(r=>{
  const o=a3c[r]||[];
  if(rrid) return;
  if(o.length===2 && !roomStates[r]?.type && !getPlayer(o[0]).doubles && !getPlayer(o[1]).doubles){ rrid=r; }
});
const RX=a3c[rrid][0], RY=a3c[rrid][1];
singlesElim[RX]='10-03'; singlesElim[RY]='10-03';
renewPlayers.add(RX); renewPlayers.add(RY);
buildAllAssignments();
const a4=assignments['10-04'];
R['P1-1 同房续住者均落位'] = placedOn(RX,'10-04') && placedOn(RY,'10-04');

// ---------- P2-6 续住费按间·夜（2026-09-11 起：续住不再拼房，每人独占一间） ----------
currentDate='10-04';
const fee=calcFeeBreakdown();
R['P2-6 续住间夜数(2人各一间=2)'] = fee.renewDays;
R['P2-6 续住房间数(2人各一间=2)'] = fee.renewRooms;

// ---------- P1-3 手工调房锁定（拼房场景） ----------
// 业务规则（2026-09-12 用户澄清）：球员不允许单独住（单人房仅限家长单间/续住独占/被迫落单）。
// 因此合法的手工调整是拼房型（拖到球员身上）：锁定室友 + 双人 pin，重算后两人应保持同房。
// 拖到空房造成的单独住会被 consolidateSingles 自动并房，属期望行为，不再作为断言。
currentDate='10-03';
const a3d=assignments['10-03'];
// 找一间同组双人房 [A,B]（两人在次日仍存活，避免室友自动解锁干扰）
let srcRid=null, PA=null, PB=null;
Object.keys(a3d).forEach(r=>{
  if(srcRid) return;
  const o=a3d[r]||[];
  if(o.length===2 && !roomStates[r]?.type && housedFree(o[0],'10-04') && housedFree(o[1],'10-04') && getPlayer(o[0]).group===getPlayer(o[1]).group){
    srcRid=r; PA=o[0]; PB=o[1];
  }
});
if(srcRid){
  // 新增一间房，把这对室友整体 pin 过去（等价于「拖 A 到 B 身上 + 换到新房」的调房）
  addRoom();
  const newRid=rooms[rooms.length-1].id;
  a3d[srcRid]=[];
  a3d[newRid]=[PA,PB];
  setRoommates(PA,PB);            // dropOnPlayer 路径会自动锁定室友
  recordPins([PA,PB]);
  buildAllAssignments();
  const r2a=roomOf2(PA, assignments['10-03']), r2b=roomOf2(PB, assignments['10-03']);
  R['P1-3 手工调房经重算后保留'] = (r2a===newRid && r2b===newRid);
  R['P1-3 室友锁定生效'] = (getPlayer(PA).roommateId===PB && getPlayer(PB).roommateId===PA);
}else{
  R['P1-3 手工调房经重算后保留'] = 'no-source-room';
  R['P1-3 室友锁定生效'] = 'skip';
}

// ---------- P2-4 历史冻结 ----------
frozenDays.add('10-03');
const snap=JSON.stringify(assignments['10-03']);
const probeP=(()=>{ const a=assignments['10-03']||{};
  for(const r of Object.keys(a)) for(const pid of (a[r]||[])){ const p=getPlayer(pid); if(p && !p.parentStay && !p.doubles) return pid; }
  return players[3].id; })();
const probeIn = Object.keys(assignments['10-03']||{}).some(r=>(assignments['10-03'][r]||[]).includes(probeP));
singlesElim[probeP]='10-02';   // 制造一个会改变 10-03 的变化
buildAllAssignments();
R['P2-4 探针球员原在10-03'] = probeIn;
R['P2-4 探针球员为家长/双打'] = (getPlayer(probeP).parentStay?'家长':'')+(getPlayer(probeP).doubles?'双打':'');
R['P2-4 已冻结日期不被改写'] = (JSON.stringify(assignments['10-03'])===snap);
unfreezeDay('10-03');
buildAllAssignments();
R['P2-4 解除锁定后可重算'] = (JSON.stringify(assignments['10-03'])!==snap);

// ---------- P2-1 编辑对阵不清空同签表其它比分 ----------
singlesElim={}; renewPlayers.clear(); frozenDays.clear(); manualPins={};
buildAllBrackets(); buildAllAssignments();
const b2=brackets.singles[fkey];
const m1=b2.rounds[0].find(x=>x.p1!=null&&x.p2!=null&&!x.bye);
const keep1=m1.p1;
m1.sets=[[6,1],[6,2]]; m1.winner=keep1; m1.date='10-03'; m1.bye=false;
const before=m1.sets.length;
refreshRound0(b2);
R['P2-1 其它场次比分保留'] = (m1.winner===keep1 && m1.sets.length===before);

// ---------- P2-3 重建签表迁移比分 ----------
const b3=brackets.singles[fkey];
const mv=b3.rounds[0].find(x=>x.p1!=null&&x.p2!=null&&!x.bye&&x!==m1);
mv.sets=[[6,0],[6,1]]; mv.winner=mv.p2; mv.date='10-03'; mv.bye=false;
const pairKey=[String(mv.p1),String(mv.p2)].sort().join('|');
rebuildKind('singles');
const nb=brackets.singles[fkey];
const moved=nb.rounds[0].find(x=>x.p1!=null&&x.p2!=null&&[String(x.p1),String(x.p2)].sort().join('|')===pairKey);
R['P2-3 重建后比分迁移'] = !!(moved && moved.winner===mv.winner && moved.sets.length===2);

// ---------- P1-2 首轮对阵查重 ----------
currentKind='singles'; currentGroup=fkey;
const b4=brackets.singles[fkey];
const m2=b4.rounds[0].find(x=>x.p1!=null&&x.p2!=null&&!x.bye);
openDraw(m2);
const other=b4.rounds[0].find(x=>x!==m2 && x.p1!=null);
drawSel={p1:other.p1, p2:(m2.p1===other.p1? (m2.p2===other.p1?null:m2.p2) : m2.p1)};
// 构造：把 other.p1 放进 m2 → 应被拦截
drawSel={p1:other.p1, p2:null};
const alertsBefore=(window.__alerts||[]).length;
saveDraw();
R['P1-2 重复球员被拦截'] = ((window.__alerts||[]).length>alertsBefore) && m2.p1!==other.p1;

// ---------- P1-4 本地持久化 ----------
saveState();
const raw=localStorage.getItem(LS_KEY);
let ok=false, n=0;
try{ const s=JSON.parse(raw); ok=(s && s.v===1 && Array.isArray(s.players)); n=s?s.players.length:0; }catch(e){}
R['P1-4 状态已写入localStorage'] = ok && n===players.length;

// ---------- 住房不变量（跨组混住 / 重复占用） ----------
let cross=0, dupCnt=0;
['10-02','10-03'].forEach(d=>{
  const a=assignments[d]; if(!a) return;
  const seen=new Set();
  Object.keys(a).forEach(r=>{
    (a[r]||[]).forEach(pid=>{ if(seen.has(pid)) dupCnt++; seen.add(pid); });
    const o=a[r]||[];
    if(o.length===2 && !roomStates[r]?.type){ const p1=getPlayer(o[0]),p2=getPlayer(o[1]); if(p1.group!==p2.group) cross++; }
  });
});
R['不变量 跨组混住数'] = cross;
R['不变量 重复占用数'] = dupCnt;

globalThis.__t=R;
`;

const alerts=[];
try{
  const fn = new Function('XLSX','FileReader','document','alert','confirm','window','setInterval','clearInterval','URL','Blob','localStorage','setTimeout',
    code + test + '; return globalThis.__t;');
  const R = fn(
    {}, function(){}, documentStub,
    (s)=>{ alerts.push(s); }, ()=>true,
    { print(){}, scrollBy(){}, __alerts: alerts },
    ()=>0, ()=>{}, URL, function(){}, localStorageStub,
    (f)=>{ try{ f(); }catch(e){} }
  );
  console.log('===== 修复验证结果 =====');
  Object.keys(R).forEach(k=>{
    const v=R[k];
    console.log(`${k}: ${v}`.trimEnd());
  });
  const expected = {
    'P0-1 单打淘汰记录数': 1,
    'P0-1 负方已记录淘汰': true,
    'P0-1 负方失去住房资格': true,
    'P0-1 淘汰者10-04已退房': true,
    'P0-1 胜方10-04仍在住': true,
    'P2-2 幸存者保持原房原队友': true,
    'P1-1 同房续住者均落位': true,
    'P2-6 续住间夜数(2人各一间=2)': 2,
    'P2-6 续住房间数(2人各一间=2)': 2,
    'P1-3 手工调房经重算后保留': true,
    'P1-3 室友锁定生效': true,
    'P2-4 探针球员原在10-03': true,
    'P2-4 已冻结日期不被改写': true,
    'P2-4 解除锁定后可重算': true,
    'P2-1 其它场次比分保留': true,
    'P2-3 重建后比分迁移': true,
    'P1-2 重复球员被拦截': true,
    'P1-4 状态已写入localStorage': true,
    '不变量 跨组混住数': 0,
    '不变量 重复占用数': 0,
  };
  Object.entries(expected).forEach(([name, value])=>{
    assert.deepStrictEqual(R[name], value, name);
    console.log(`  ✓ ${name}`);
  });
  console.log(`\n===== 通过 ${Object.keys(expected).length} / 失败 0 =====`);
}catch(e){
  console.error('✗ 运行错误或断言失败:', e.message);
  console.error(e.stack.split('\n').slice(0,8).join('\n'));
  process.exitCode=1;
}
