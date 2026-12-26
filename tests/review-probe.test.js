// 二次评审探针：验证 v11 后新发现的疑点（只读模拟，不修改源文件）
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
  createElement:()=>makeEl(''), body:makeEl('body'), addEventListener:()=>{}, querySelectorAll:()=>[]
};

const test = `
globalThis.__appSync = true;
globalThis.alert = alert;
globalThis.confirm = confirm;
const R={};
loadDemoData();          // 看板已改为「初始无数据」，探针显式载入演示数据作为基线
const roomOf2=(pid,asg)=>{ let r=null; Object.keys(asg||{}).forEach(k=>{ if((asg[k]||[]).includes(pid)) r=k; }); return r; };

// ========== 探针A：住宿页「标记前一日比赛结束」是否冻结历史 ==========
// （赛程页 finishDay 会 frozenDays.add；住宿页 finalizePrevAndBuild 只 finalizedDays.add）
currentDate='10-04';
finalizePrevAndBuild();     // 模拟在 10-04 页点「标记前一日比赛结束并生成本日住宿」
R.A_finalizedHas = finalizedDays.has('10-03');
R.A_frozenHas   = frozenDays.has('10-03');
const snapA = JSON.stringify(assignments['10-03']);
// 制造一个会改变 10-03 的变化：淘汰一名当日仍在住的球员
let probe=null;
Object.keys(assignments['10-03']).forEach(r=>{
  if(probe) return;
  (assignments['10-03'][r]||[]).forEach(pid=>{ const p=getPlayer(pid);
    if(!probe && p && !p.parentStay && !p.doubles) probe=pid; });
});
singlesElim[probe]='10-02';
buildAllAssignments();
R.A_hisRewritten = (JSON.stringify(assignments['10-03'])!==snapA);
singlesElim={};

// ========== 探针B：删除球员后，冻结日历史是否残留幽灵计费 ==========
singlesElim={}; renewPlayers.clear(); manualPins={}; frozenDays=new Set();
finalizedDays=new Set(); buildAllBrackets(); buildAllAssignments();
currentDate='10-03';
// 造一名家长
const gp=players.find(p=>!p.parentStay && !p.doubles);
gp.parentStay=true; syncLockedRooms(); buildAllAssignments();
// 冻结 10-02/10-03（finishDay 语义）
frozenDays.add('10-02'); frozenDays.add('10-03');
const feeBefore=calcFeeBreakdown();
R.B_feeParentDaysBefore = feeBefore.parentDays;
// 删除该家长
removePlayerById(gp.id);
const feeAfter=calcFeeBreakdown();
R.B_feeParentDaysAfter = feeAfter.parentDays;
R.B_ghostFee = (feeAfter.parentDays >= feeBefore.parentDays) ? 1 : 0;   // 删除后间夜数必须下降才正常

// ========== 探针C：续住者能否被手工 pin 进他人房间（违反「独占单间」） ==========
// 注意：淘汰当日仍住（尚未付费），续住身份从「淘汰次日」才开始 → 必须在 10-04 验证
singlesElim={}; renewPlayers=new Set(); manualPins={}; frozenDays=new Set();
finalizedDays=new Set(); buildAllBrackets(); buildAllAssignments();
currentDate='10-03';
// 造一名续住者 X（10-03 淘汰，10-04 起失去免费资格）与同组免费者 F
const gm=players.filter(p=>p.group==='U10-男' && !p.parentStay && !p.doubles).sort((a,b)=>a.id-b.id);
const X=gm[0];
singlesElim[X.id]='10-03';
doublesElim[X.id]='10-03';
renewPlayers.add(X.id);
finalizedDays.add('10-03');       // 10-04 就绪
buildAllAssignments();
currentDate='10-04';
const a4=assignments['10-04'];
R.X_room = roomOf2(X.id, a4);
R.X_roomSize = (a4[R.X_room]||[]).length;   // 预期 1（独占）
R.X_payingProd = isPaying(X.id, '10-04');
// 取一名 10-04 仍在免费住宿的同组球员 F
const F = players.find(p=>p.group===X.group && p.id!==X.id && !p.parentStay && housedFree(p.id,'10-04') && roomOf2(p.id,a4)!==R.X_room);
R.F_room = F ? roomOf2(F.id, a4) : null;
// 手工把 X pin 到 F 的房间（模拟拖拽 pin）
manualPins['10-04']={};
manualPins['10-04'][X.id]=R.F_room;
buildAllAssignments();
const a4b=assignments['10-04'];
R.C_XinFRoom = (roomOf2(X.id, a4b)===R.F_room);
R.C_FRoomContent = JSON.stringify(a4b[R.F_room]||[]);
const feeC=calcFeeBreakdown();
R.C_renewFee = feeC.renewFee;   // 混住后费用口径
singlesElim={}; doublesElim={}; renewPlayers.clear(); manualPins={}; finalizedDays=new Set(); currentDate='10-03';

// ========== 探针D：P1-3 机理 —— pin 单人房被 consolidateSingles 挪走 ==========
frozenDays=new Set(); finalizedDays=new Set(); buildAllBrackets(); buildAllAssignments();
currentDate='10-03';
const a3d=assignments['10-03'];
// 找一名非家长、非双打、有资格的球员 X2 和一间空房
let X2=null;
Object.keys(a3d).forEach(r=>{ if(!X2){ const o=a3d[r]||[]; if(o.length===2 && !roomStates[r]?.type){ const p=getPlayer(o[0]); if(p&&!p.doubles&&!p.parentStay) X2=o[0]; } } });
const oldR=roomOf2(X2, a3d);
let emptyR=null;
Object.keys(a3d).forEach(r=>{ if(!emptyR && (a3d[r]||[]).length===0 && !roomStates[r]?.type) emptyR=r; });
if(X2 && emptyR){
  a3d[oldR]=a3d[oldR].filter(x=>x!==X2);
  a3d[emptyR]=[X2];
  recordPins([X2]);
  buildAllAssignments();
  const r1=roomOf2(X2, assignments['10-03']);
  R.D_after1 = (r1===emptyR)?'仍在pin房':'被挪到 '+r1+'（同住'+((assignments['10-03'][r1]||[]).length)+'人）';
  // 再重算一次，看是否震荡
  buildAllAssignments();
  const r2=roomOf2(X2, assignments['10-03']);
  R.D_after2 = (r2===r1)?'稳定':'又变到 '+r2;
  // pin 记录与实际位置是否脱节
  R.D_pinStill = (manualPins['10-03']&&manualPins['10-03'][X2]) || null;
}

// ========== 探针E：openDraw 的 value 属性未转义（注入面） ==========
currentKind='singles'; currentGroup=drawKeysFor('singles')[0];
const bE=brackets.singles[currentGroup];
const mE=bE.rounds[0].find(x=>x.p1!=null&&x.p2!=null);
openDraw(mE);
const drawHtml=document.getElementById('drawBody').innerHTML;
R.E_attrEscaped = !/" value="[^"]*"/.test(drawHtml);   // 简单检查属性完整性
globalThis.__t=R;
`;

const alerts=[];
try{
  const fn = new Function('XLSX','FileReader','document','alert','confirm','window','setInterval','clearInterval','URL','Blob','localStorage','setTimeout',
    code + test + '; return globalThis.__t;');
  const R = fn(
    {}, function(){}, documentStub,
    (s)=>{ alerts.push(s); }, ()=>true,
    { print(){}, scrollBy(){} },
    ()=>0, ()=>{}, URL, function(){}, localStorageStub,
    (f)=>{ try{ f(); }catch(e){} }
  );
  console.log('== 探针A 住宿页推进是否冻结历史 ==');
  console.log('finalizedDays 含 10-03:', R.A_finalizedHas, '| frozenDays 含 10-03:', R.A_frozenHas);
  console.log('随后淘汰变化 → 10-03 历史被改写?', R.A_hisRewritten ? '→ ❌ 是（该路径下历史保护失效）' : '→ 否');
  console.log('');
  console.log('== 探针B 删除球员后的冻结历史幽灵计费 ==');
  console.log('删除前家长间夜:', R.B_feeParentDaysBefore, '| 删除后家长间夜:', R.B_feeParentDaysAfter);
  console.log(R.B_ghostFee ? '→ ❌ 已删除家长仍被计费（幽灵房）' : '→ ✓ 该家长的计费已随删除移除');
  console.log('');
  console.log('== 探针C 续住者被 pin 进他人房间 ==');
  console.log('续住者 X 在 10-04 的房间:', R.X_room, '入住数:', R.X_roomSize, '| 续住身份:', R.X_payingProd);
  console.log('免费者 F 房间:', R.F_room);
  console.log('pin 后 X 进了 F 的房间?', R.C_XinFRoom ? '→ ❌ 是（违反「续住独占单间」）' : '→ ✓ 否（已被拦截）');
  console.log('F 房内容:', R.C_FRoomContent, '| 续住费:', R.C_renewFee);
  console.log('');
  console.log('== 探针D 手工 pin 单人房的稳定性 ==');
  console.log('pin 后第1次重算:', R.D_after1);
  console.log('第2次重算:', R.D_after2);
  console.log('manualPins 中 X2 记录的房间:', R.D_pinStill, '（若与实际位置脱节 → 每次重算位置可能漂移）');
  console.log('');
  console.log('== 探针E 首轮对阵弹窗 value 属性 ==');
  console.log('属性注入检查:', R.E_attrEscaped ? '✓ 未见破坏' : '存在风险');
  assert.equal(R.A_finalizedHas, true);
  assert.equal(R.A_frozenHas, true);
  assert.equal(R.A_hisRewritten, false);
  assert.ok(R.B_feeParentDaysAfter < R.B_feeParentDaysBefore);
  assert.equal(R.B_ghostFee, 0);
  assert.equal(R.X_roomSize, 1);
  assert.equal(R.X_payingProd, true);
  assert.equal(R.C_XinFRoom, false);
  assert.equal(R.C_renewFee, 800);
  assert.equal(R.D_after1, '仍在pin房');
  assert.equal(R.D_after2, '稳定');
  assert.equal(R.E_attrEscaped, true);
  console.log('\n===== 通过 12 / 失败 0 =====');
}catch(e){
  console.error('✗ 探针错误或断言失败:', e.message);
  console.error(e.stack.split('\n').slice(0,8).join('\n'));
  process.exitCode=1;
}
