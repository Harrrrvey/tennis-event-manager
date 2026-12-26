// v13 回归：① 拖拽调房后询问是否锁定室友；② 比赛日（matchDate）与住宿生成日分离
const fs = require('fs');
const { XLSX, readApp, readTestData } = require('./_helpers');
const html = readApp();
const code = html.match(/<script>([\s\S]*?)<\/script>/g).map(s=>s.slice(8,-9)).reduce((a,b)=>a.length>=b.length?a:b,'');
const buf = readTestData();

const store = {};
function mk(id){
  const cl = new Set();
  return { id, innerHTML:'', textContent:'', value:'', checked:false, disabled:false, scrollTop:0,
    style:{}, dataset:{}, className:'', children:[], title:'',
    appendChild(c){ this.children.push(c); }, setAttribute(){}, querySelectorAll:()=>[], closest:()=>null,
    classList:{ add(...c){c.forEach(x=>cl.add(x))}, remove(...c){c.forEach(x=>cl.delete(x))},
      toggle(c,f){ if(f===undefined){ cl.has(c)?cl.delete(c):cl.add(c); } else { f?cl.add(c):cl.delete(c); } },
      contains(c){ return cl.has(c); } } };
}
global.document = {
  getElementById:(id)=>{ if(!store[id]) store[id]=mk(id); return store[id]; },
  createElement:()=>mk(''), body:mk('body'), addEventListener:()=>{}, querySelectorAll:()=>[]
};
const alerts=[];
global.alert = (s)=>{ alerts.push(String(s)); };
globalThis.__appSync = true;
let confirmAnswer = true;
const confirmLog = [];
global.confirm = (s)=>{ confirmLog.push(String(s)); return confirmAnswer; };
globalThis.__setConfirm = (v)=>{ confirmAnswer = !!v; };
globalThis.__getConfirmLog = ()=>confirmLog;
globalThis.__setConfirmLog = ()=>{ confirmLog.length = 0; };
global.window = { print:()=>{}, scrollBy:()=>{}, innerWidth:1400, innerHeight:900 };
global.URL = { createObjectURL:()=>'' };
global.Blob = function(){};
global.FileReader = function(){};
global.setInterval = ()=>0;
global.clearInterval = ()=>{};
// 立即执行回调：代码里有些收尾动作会延到下一个宏任务（避免在 drop 回调里同步重绘而弄丢 dragend），
// 测试里同步跑掉它，等价于浏览器紧接着执行。
global.setTimeout = f => { try { if (typeof f === 'function') f(); } catch (e) {} return 0; };
const lsStore = {};
global.localStorage = { getItem:k=>(k in lsStore?lsStore[k]:null), setItem:(k,v)=>{lsStore[k]=String(v)}, removeItem:k=>{delete lsStore[k]} };

const test = `
const R={};
const setV=(id,v)=>{ document.getElementById(id).value=String(v); };
const roomOfP=pid=>{ const a=assignments[currentDate]||{}; let r=null; Object.keys(a).forEach(k=>{ if((a[k]||[]).includes(pid)) r=k; }); return r; };
const logLen=()=> (globalThis.__getConfirmLog()||[]).length;
const logSince=n=> (globalThis.__getConfirmLog()||[]).slice(n);
const evt=()=>({preventDefault(){},stopPropagation(){},currentTarget:{classList:{remove(){},add(){}}}});
handleImport({target:{files:[{}]}});
currentDate='10-02';

// ================= A. 拖拽调房后询问是否锁定室友 =================
// A1. 搬入（拖到落单球员身上）→ 应询问，且问的是两人
const a0=assignments['10-02'];
const lone=Object.keys(a0).find(r=>(a0[r]||[]).length===1 && !roomStates[r]);
R.loneRoomFound=!!lone;
const lonePid=lone?a0[lone][0]:null;
const g=lonePid?getPlayer(lonePid).group:null;
const donor=Object.keys(a0).find(r=>(a0[r]||[]).length===2 && !roomStates[r] && getPlayer(a0[r][0]).group===g);
const moverA=donor?a0[donor][0]:null;
R.moveIntoFound=!!(moverA&&lonePid&&donor!==lone);
if(R.moveIntoFound){
  globalThis.__setConfirm(false);
  globalThis.__setConfirmLog();
  dragPid=moverA; dropToRoom(lone);
  const lg=logSince(0);
  R.askOnMoveIn = lg.some(s=>s.indexOf('是否把两人锁定为室友')>=0);
  R.askNamesOnMoveIn = lg.some(s=>s.indexOf(getPlayer(moverA).name)>=0 && s.indexOf(getPlayer(lonePid).name)>=0);
  R.moveInSameRoom = (roomOfP(moverA)===roomOfP(lonePid));
  R.cancelNoLock = (getPlayer(moverA).roommateId==null && getPlayer(lonePid).roommateId==null);
  R.cancelStillSameRoom = (roomOfP(moverA)===roomOfP(lonePid));
}
// A2. 同一场景选「确定」→ 应互锁
handleImport({target:{files:[{}]}});
currentDate='10-02';
const b0=assignments['10-02'];
const lone2=Object.keys(b0).find(r=>(b0[r]||[]).length===1 && !roomStates[r]);
const lonePid2=lone2?b0[lone2][0]:null;
const g2=lonePid2?getPlayer(lonePid2).group:null;
const donor2=Object.keys(b0).find(r=>(b0[r]||[]).length===2 && !roomStates[r] && getPlayer(b0[r][0]).group===g2);
const moverB=donor2?b0[donor2][0]:null;
if(moverB&&lonePid2){
  globalThis.__setConfirm(true);
  dragPid=moverB; dropToRoom(lone2);
  R.confirmLocksOnMoveIn = (getPlayer(moverB).roommateId===lonePid2 && getPlayer(lonePid2).roommateId===moverB);
  R.lockedSameRoom = (roomOfP(moverB)===roomOfP(lonePid2));
}
// A3. 已互锁的人不再重复询问
if(moverB&&lonePid2){
  globalThis.__setConfirmLog();
  const r=askLockRoommate(moverB);
  R.noAskWhenAlreadyLocked = (r===false && logLen()===0);
}
// A4. 房内没有其他人时不询问（单测分支：把某球员单独放进一间空房后询问）
const tmpRoom=rooms[rooms.length-1].id;
const pidX=players.find(p=>housedFree(p.id,'10-02')).id;
const oldRoom=roomOfP(pidX);
assignments['10-02'][oldRoom]=(assignments['10-02'][oldRoom]||[]).filter(x=>x!==pidX);
assignments['10-02'][tmpRoom]=[pidX];
globalThis.__setConfirmLog();
const aloneRes=askLockRoommate(pidX);
R.noAskWhenAlone = (aloneRes===false && logLen()===0);

// ================= B. 比赛日 = 10-02 起（报到日可能有双打） =================
handleImport({target:{files:[{}]}});     // 复位（resetAllState 会把比赛日重置为 10-02）
R.matchDateAfterImport = currentMatchDate();
R.lastReadyAfterImport = lastReadyDate();
currentKind='singles';
renderBracket();
const metaHtml=String(document.getElementById('bracketMeta').innerHTML);
R.metaShowsMatchDate = metaHtml.indexOf('比赛日期')>=0 && metaHtml.indexOf('10-02')>=0;
R.metaShowsReadyDate = metaHtml.indexOf('住宿已生成至')>=0;
R.btnSaysEnd1002 = metaHtml.indexOf('结束 10-02 比赛')>=0 || metaHtml.indexOf('结束 10-03 比赛')<0;
// 10-02 录单打比分 → 记在 10-02
const sb=brackets.singles[Object.keys(brackets.singles)[0]];
const sm=sb.rounds[0].find(x=>x.p1!=null&&x.p2!=null&&!x.bye);
openScore(sm);
document.getElementById('score_wo').checked=true;
setV('score_wo_winner','1');
onScoreOpt(); saveScore();
R.singlesScoreDated1002 = (sm.date==='10-02');
// 10-02 录双打比分 → 同样记在 10-02
currentKind='doubles';
const dk=Object.keys(brackets.doubles).find(k=>brackets.doubles[k] && brackets.doubles[k].rounds[0].some(x=>x.p1!=null&&x.p2!=null&&!x.bye));
R.doublesKeyFound=!!dk;
if(dk){
  currentGroup=dk;
  const db=brackets.doubles[dk];
  const dm=db.rounds[0].find(x=>x.p1!=null&&x.p2!=null&&!x.bye);
  openScore(dm);
  document.getElementById('score_wo').checked=true;
  setV('score_wo_winner','1');
  onScoreOpt(); saveScore();
  R.doublesScoreDated1002 = (dm.date==='10-02');
}
currentKind='singles';
// 结束 10-02 比赛 → 比赛日推进到 10-03（住宿本就预排到 10-03）
const beforeFrozen=frozenDays.has('10-02');
finishDay();
R.finish1002 = (!beforeFrozen && frozenDays.has('10-02') && finalizedDays.has('10-02') && currentMatchDate()==='10-03');
R.readyStill1003 = (lastReadyDate()==='10-03');       // 未越过预排范围
R.day1004NotReadyYet = !dayReady('10-04');
// 再结束 10-03 → 生成 10-04 住宿
finishDay();
R.finish1003Generates1004 = (frozenDays.has('10-03') && currentMatchDate()==='10-04' && dayReady('10-04') && lastReadyDate()==='10-04');
// 比赛日不会越过「住宿已生成日」
setMatchDate('10-07');
R.matchDateClamped = (currentMatchDate()==='10-04');

// ================= C. 住宿页推进也会同步比赛日 =================
handleImport({target:{files:[{}]}});     // 复位
R.matchBeforeFinalize = currentMatchDate();
currentDate='10-04';                      // 住宿页停在待生成的 10-04
finalizePrevAndBuild();
R.finalizeAdvancesMatchDate = (currentMatchDate()==='10-04' && lastReadyDate()==='10-04');

// ================= D. 淘汰基准 = 比赛日（当日仍住，次日才取消/解锁） =================
handleImport({target:{files:[{}]}});     // 复位
currentDate='10-02';
const c0=assignments['10-02'];
const rp=Object.keys(c0).find(r=>(c0[r]||[]).length===2 && !roomStates[r]);
const P1=c0[rp][0], P2=c0[rp][1];
P1 && (getPlayer(P1).parentStay=true);
syncLockedRooms(); buildAllAssignments();
R.parentRoomBuilt = Object.keys(roomStates).some(r=>roomStates[r].type==='locked' && roomStates[r].occupantIds[0]===P1);
singlesElim[P1]='10-02'; doublesElim[P1]='10-02';    // 10-02 当天淘汰（双打+单打）
buildAllAssignments();
R.parentKeptOnElimDay = (getPlayer(P1).parentStay===true);      // 淘汰当日仍住家长房
setMatchDate('10-03');                                          // 比赛日推进到次日
buildAllAssignments();
R.parentClearedNextDay = (getPlayer(P1).parentStay===false);

// ================= E. 持久化含 matchDate =================
setMatchDate('10-03');
render();                               // 触发 saveState
const snapStr=localStorage.getItem(LS_KEY);
R.snapshotHasMatchDate = (snapStr||'').indexOf('"matchDate":"10-03"')>=0;
// 旧快照（无 matchDate）→ 按已结束日期推断
const legacy={ v:1, savedAt:new Date().toISOString(), players:players, rooms:rooms, roomStates:roomStates,
  assignments:assignments, singlesElim:singlesElim, doublesElim:doublesElim, renew:[], finalized:['10-02','10-03'],
  frozen:[], pins:{}, nextId:nextId, nextRoomNum:nextRoomNum, brackets:brackets, currentDate:'10-02', currentGroup:'U10-男', currentKind:'singles' };
delete legacy.matchDate;
applyState(legacy);
R.legacyGuessMatchDate = (currentMatchDate()==='10-04');
globalThis.__t=R;
`;

try {
  const fn = new Function('XLSX','FileReader','document','alert','confirm','window','setInterval','clearInterval','URL','Blob','localStorage','alerts',
    code + test + '; return globalThis.__t;');
  const R = fn(XLSX,
    function(){ this.readAsArrayBuffer = function(){ this.onload({ target:{ result:new Uint8Array(buf) } }); }; },
    global.document, global.alert, global.confirm, global.window, ()=>0, ()=>{}, URL, global.Blob || function(){}, global.localStorage, alerts);

  const rows = [
    ['A 拖拽后询问是否锁定室友', [
      ['找到「落单房 + 同组搬入者」样本', R.loneRoomFound && R.moveIntoFound],
      ['搬入后弹出询问', R.askOnMoveIn],
      ['询问点名两位球员', R.askNamesOnMoveIn],
      ['选「取消」→ 不建立锁定', R.cancelNoLock],
      ['选「取消」→ 仍同房（pin 保位）', R.cancelStillSameRoom && R.moveInSameRoom],
      ['选「确定」→ 两人互锁并同房', R.confirmLocksOnMoveIn && R.lockedSameRoom],
      ['已互锁时不再重复询问', R.noAskWhenAlreadyLocked],
      ['房内只有他一人时不询问', R.noAskWhenAlone],
    ]],
    ['B 比赛日从 10-02 起（报到日可打双打）', [
      ['导入后比赛日 = 10-02', R.matchDateAfterImport==='10-02'],
      ['住宿仍预排到 10-03', R.lastReadyAfterImport==='10-03'],
      ['赛程页显示「比赛日期 10-02」', R.metaShowsMatchDate],
      ['赛程页显示「住宿已生成至」', R.metaShowsReadyDate],
      ['按钮不再一上来就是「结束 10-03 比赛」', R.btnSaysEnd1002],
      ['单打比分记在 10-02', R.singlesScoreDated1002],
      ['双打比分记在 10-02（10-02 可打双打）', R.doublesKeyFound && R.doublesScoreDated1002],
      ['结束 10-02 → 比赛日推进到 10-03', R.finish1002],
      ['此时 10-04 仍未生成', R.readyStill1003 && R.day1004NotReadyYet],
      ['结束 10-03 → 生成 10-04 住宿', R.finish1003Generates1004],
      ['比赛日不会越过已生成住宿日', R.matchDateClamped],
    ]],
    ['C 住宿页推进同步比赛日', [
      ['「标记前一日比赛结束」也推进比赛日', R.finalizeAdvancesMatchDate],
    ]],
    ['D 淘汰基准 = 比赛日', [
      ['家长单间已建', R.parentRoomBuilt],
      ['淘汰当日仍保留家长单间', R.parentKeptOnElimDay],
      ['比赛日推进到次日 → 自动取消', R.parentClearedNextDay],
    ]],
    ['E 持久化', [
      ['快照含 matchDate', R.snapshotHasMatchDate],
      ['旧快照（无该字段）按已结束日期推断', R.legacyGuessMatchDate],
    ]],
  ];
  let pass=0, fail=0;
  rows.forEach(([t,items])=>{
    console.log('\n【'+t+'】');
    items.forEach(([n,v])=>{ const ok=v===true; console.log('   '+(ok?'✓':'✗')+' '+n); ok?pass++:fail++; });
  });
  console.log('\n===== 通过 '+pass+' / 失败 '+fail+' =====');
} catch(e){
  console.log('✗ 运行错误:', e.message);
  console.log(e.stack.split('\n').slice(0,8).join('\n'));
  process.exit(1);
}
