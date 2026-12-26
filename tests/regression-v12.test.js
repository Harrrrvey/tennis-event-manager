// v12 回归：评审 v2 修复（P2-a 冻结 / P2-b 续住隔离 / P3-b 转义）
//           + 拖拽满房交换修复 + 异常双打队伍改为待处理 + 看板初始空态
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
// confirm 可切换（拖拽后会询问「是否锁定室友」，需要分别验证确认/取消两条路径）
let confirmAnswer = true;
const confirmLog = [];
global.confirm = (s)=>{ confirmLog.push(String(s)); return confirmAnswer; };
globalThis.__setConfirm = (v)=>{ confirmAnswer = !!v; };
globalThis.__getConfirmLog = ()=>confirmLog;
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
const snapAssign=()=>JSON.stringify(assignments[currentDate]);
const roomOfP=pid=>{ const a=assignments[currentDate]||{}; let r=null; Object.keys(a).forEach(k=>{ if((a[k]||[]).includes(pid)) r=k; }); return r; };
const occ=(rid)=> (assignments[currentDate][rid]||[]).slice();

// ================= A. 初始状态为空（不预置演示数据） =================
R.emptyOnBoot = (players.length===0 && rooms.length===0 && Object.keys(assignments).length===0);
R.emptyStateShown = String(document.getElementById('roomsArea').innerHTML).indexOf('尚未导入选手名单')>=0;
R.emptyNoDiskWrite = (localStorage.getItem(LS_KEY)==null);
switchView('bracket');
R.bracketEmptyShown = String(document.getElementById('bracketArea').innerHTML).indexOf('尚未导入选手名单')>=0;
switchView('housing');

handleImport({target:{files:[{}]}});
R.imported = players.length;
R.importMsgBadTeam = alerts.some(s=>s.indexOf('未自动组队')>=0);
// 清空数据（confirm=true）→ 回到空看板
resetAllData();
R.resetClears = (players.length===0 && rooms.length===0);
R.resetStorageCleared = (localStorage.getItem(LS_KEY)==null);
handleImport({target:{files:[{}]}});   // 重新导入，继续后续用例
R.reimported = players.length;

// ================= B. 异常双打队伍 → 双打待处理（不再取前两人） =================
const badTeamPlayers = players.filter(p=>teamSizeOf(p)!==2 && p.dblTeam);
const badTeamNames = [...new Set(badTeamPlayers.map(p=>p.dblTeam))];
R.badTeamsFound = badTeamNames.length===2;
// 异常队伍成员一律未配对
R.badTeamNotPaired = badTeamPlayers.every(p=>!p.doublesPartner && p.doublesPartnerId==null);
// 3 人队 3 人全部列为待处理
const t3 = badTeamNames.find(n=>players.filter(p=>p.dblTeam===n).length===3);
R.team3AllFlagged = t3 ? players.filter(p=>p.dblTeam===t3 && p.doubles).every(p=>doublesIssue(p).indexOf('人数异常')>=0) : false;
R.issueMentionsTeam = t3 ? players.filter(p=>p.dblTeam===t3)[0].name.length>0 : false;
// 2 人队仍自动结对
const t2 = Object.keys(players.reduce((m,p)=>{ if(p.dblTeam) (m[p.dblTeam]=m[p.dblTeam]||[]).push(p); return m; },{}))
  .find(n=>players.filter(p=>p.dblTeam===n).length===2);
R.team2AutoPaired = t2 ? players.filter(p=>p.dblTeam===t2).every(p=>p.doublesPartnerId!=null) : false;
// 弹窗里每行有「确定」「取消双打」按钮 + 队伍信息
openDoublesModal();
const dblHtml=String(document.getElementById('doublesList').innerHTML);
R.dblRowsHaveConfirm = (dblHtml.match(/确定<\\/button>/g)||[]).length === players.filter(p=>doublesIssue(p)).length;
R.dblRowsHaveCancel = dblHtml.indexOf('取消双打')>=0;
R.dblRowsShowTeam = dblHtml.indexOf('人数异常')>=0 && dblHtml.indexOf('导入队伍')>=0;
// 取消双打 → 该球员移出双打签表，问题消失
const cancelP = players.filter(p=>p.dblTeam===t3)[0];
cancelDoublesRow(cancelP.id);
R.cancelWorks = (!cancelP.doubles && doublesIssue(cancelP)==='' && !players.filter(p=>doublesIssue(p)).some(p=>p.id===cancelP.id));
closeDoublesModal();

// ================= C. 满房对拖 = 交换房间（核心缺陷修复） =================
// 重取数据基线
handleImport({target:{files:[{}]}});
currentDate='10-02';
const a0=assignments['10-02'];
// 找两间满房、且四人同组别（U10-男）
const fullRooms=Object.keys(a0).filter(r=>(a0[r]||[]).length===2 && !roomStates[r] && getPlayer(a0[r][0]).group===getPlayer(a0[r][1]).group);
const rA=fullRooms[0], rB=fullRooms.find(r=>r!==rA && getPlayer(a0[r][0]).group===getPlayer(a0[rA][0]).group);
const [A1,A2]=a0[rA], [B1,B2]=a0[rB];
const beforeOthers={}; Object.keys(a0).forEach(r=>{ if(r!==rA&&r!==rB) beforeOthers[r]=(a0[r]||[]).join(','); });
globalThis.__setConfirm(false);                 // 本次交换不锁定室友
const logBefore=(globalThis.__getConfirmLog()||[]).length;
dragPid=A1;
dropOnPlayer({preventDefault(){},stopPropagation(){},currentTarget:{classList:{remove(){},add(){}}}}, B1);
const askLog=(globalThis.__getConfirmLog()||[]).slice(logBefore);
const a1=assignments['10-02'];
R.swapPositions = (roomOfP(A1)===rB) && (roomOfP(B1)===rA);
R.swapFull = (occ(rA).length===2 && occ(rB).length===2);
R.swapNoEmpty = occ(rA).length>0;
R.swapComposition = (occ(rB).indexOf(A1)>=0 && occ(rB).indexOf(B2)>=0 && occ(rA).indexOf(B1)>=0 && occ(rA).indexOf(A2)>=0);
let othersSame=true; Object.keys(beforeOthers).forEach(r=>{ if((assignments['10-02'][r]||[]).join(',')!==beforeOthers[r]) othersSame=false; });
R.swapOthersUntouched = othersSame;
R.swapNoRoommateLock = (getPlayer(A1).roommateId==null && getPlayer(B1).roommateId==null);
R.askAfterSwap = askLog.some(s=>s.indexOf('是否把两人锁定为室友')>=0);
R.askMentionsNewMate = askLog.some(s=>s.indexOf(getPlayer(B2).name)>=0);
// 全盘不变量：无重复、无跨组
const seen=new Set(); let dup=0, cross=0;
Object.keys(a1).forEach(r=>{ const o=a1[r]||[]; o.forEach(pid=>{ if(seen.has(pid))dup++; seen.add(pid); }); if(o.length===2){ const p1=getPlayer(o[0]),p2=getPlayer(o[1]); if(p1&&p2&&p1.group!==p2.group)cross++; } });
R.noDupAfterSwap = dup===0;
R.noCrossAfterSwap = cross===0;
// 同一场景改为「确认锁定」→ 被交换者应与他新房间的室友互锁
handleImport({target:{files:[{}]}});
currentDate='10-02';
const ay=assignments['10-02'];
const fr2=Object.keys(ay).filter(r=>(ay[r]||[]).length===2 && !roomStates[r] && getPlayer(ay[r][0]).group===getPlayer(ay[r][1]).group);
const rA2=fr2[0], rB2=fr2.find(r=>r!==rA2 && getPlayer(ay[r][0]).group===getPlayer(ay[rA2][0]).group);
const swapA=ay[rA2][0], swapB=ay[rB2][0], newMate=ay[rB2][1];
globalThis.__setConfirm(true);
dragPid=swapA;
dropOnPlayer({preventDefault(){},stopPropagation(){},currentTarget:{classList:{remove(){},add(){}}}}, swapB);
R.confirmLocksNewMate = (getPlayer(swapA).roommateId===newMate && getPlayer(newMate).roommateId===swapA);
globalThis.__setConfirm(true);

// ================= D. 交换打破室友锁定 → 自动解锁 =================
handleImport({target:{files:[{}]}});   // 复位
currentDate='10-02';
const af=assignments['10-02'];
const fr=Object.keys(af).filter(r=>(af[r]||[]).length===2 && !roomStates[r] && getPlayer(af[r][0]).group===getPlayer(af[r][1]).group);
const rr1=fr[0], rr2=fr.find(r=>r!==rr1 && getPlayer(af[r][0]).group===getPlayer(af[rr1][0]).group);
const L1=af[rr1][0], L2=af[rr1][1];
setRoommates(L1,L2);              // 锁定为室友
buildAllAssignments();
R.lockApplied = (roomOfP(L1)===roomOfP(L2) && getPlayer(L1).roommateId===L2);
const target2=af[rr2][0];
globalThis.__setConfirm(false);       // 交换后选择「不锁定」，以便验证旧锁定是否被解除
dragPid=L1;
dropOnPlayer({preventDefault(){},stopPropagation(){},currentTarget:{classList:{remove(){},add(){}}}}, target2);
R.brokenLockCleared = (getPlayer(L1).roommateId==null && getPlayer(L2).roommateId==null);
globalThis.__setConfirm(true);

// ================= E. 续住者（单人独占）不得与免费者同房 =================
handleImport({target:{files:[{}]}});   // 复位
currentDate='10-02';
const ae=assignments['10-02'];
// 先找一间「落单房」（组内奇数被迫单住的那位），续住者取其同组别
const loneRoom=Object.keys(ae).find(r=>(ae[r]||[]).length===1 && !roomStates[r]);
let renewP=null;
if(loneRoom){
  const otherPid=ae[loneRoom][0];
  const g=getPlayer(otherPid).group;
  const fullInGroup=Object.keys(ae).find(r=>(ae[r]||[]).length===2 && !roomStates[r] && getPlayer(ae[r][0]).group===g);
  renewP = fullInGroup ? ae[fullInGroup][0] : null;
}
R.loneRoomFound = !!loneRoom && !!renewP;
if(renewP){
  singlesElim[renewP]='10-01'; doublesElim[renewP]='10-01';   // 模拟已失去免费资格（10-01 已淘汰）
  renewPlayers.add(renewP);
  R.isPayingFlag = (renewPlayers.has(renewP) && !housedFree(renewP,'10-02'));
  R.payingClashDetected = payingClash(renewP, loneRoom, null);
  R.payingCanShareFalse = (canShareWith(renewP, loneRoom, null)===false);
  alerts.length=0;
  dragPid=renewP; dropToRoom(loneRoom);
  R.payingDragBlocked = alerts.some(s=>s.indexOf('单人独占')>=0);
  R.payingDragNoMove = (roomOfP(renewP)!==loneRoom);
  dragPid=null;
  delete singlesElim[renewP]; delete doublesElim[renewP]; renewPlayers.delete(renewP);
}

// ================= F. P2-a 住宿页推进也冻结历史 =================
frozenDays.clear(); finalizedDays.clear();
currentDate='10-04';
finalizePrevAndBuild();
R.finalizeFreezes = (frozenDays.has('10-03') && finalizedDays.has('10-03'));

// ================= G. P3-b 对阵弹窗姓名转义 =================
currentKind='singles';
const anyKey=drawKeysFor('singles')[0];
currentGroup=anyKey;
const bb=brackets.singles[anyKey];
const anyEntId=Number(Object.keys(bb.entrantMap)[0]);
const mm=bb.rounds[0].find(x=>x.p1===anyEntId || x.p2===anyEntId);
if(mm){
  const saved=bb.entrantMap[anyEntId].name;
  bb.entrantMap[anyEntId].name='测试"引号"';
  openDraw(mm);
  const h=String(document.getElementById('drawBody').innerHTML);
  R.drawEscaped = (h.indexOf('&quot;')>=0 && h.indexOf('value="测试"引号""')<0);
  bb.entrantMap[anyEntId].name=saved;
  closeDraw();
}

globalThis.__t=R;
`;

try {
  const fn = new Function('XLSX','FileReader','document','alert','confirm','window','setInterval','clearInterval','URL','Blob','localStorage','alerts',
    code + test + '; return globalThis.__t;');
  const R = fn(XLSX,
    function(){ this.readAsArrayBuffer = function(){ this.onload({ target:{ result:new Uint8Array(buf) } }); }; },
    global.document, global.alert, global.confirm, global.window, ()=>0, ()=>{}, URL, global.Blob || function(){}, global.localStorage, alerts);

  const rows = [
    ['A 初始空态（不预置演示数据）', [
      ['启动后无任何数据', R.emptyOnBoot],
      ['住宿区提示「尚未导入选手名单」', R.emptyStateShown],
      ['空看板不写 localStorage', R.emptyNoDiskWrite],
      ['赛程页同样提示', R.bracketEmptyShown],
      ['导入成功（'+R.imported+' 人）', R.imported>0],
      ['「清空数据」回到空看板并清除本地记录', R.resetClears && R.resetStorageCleared],
    ]],
    ['B 异常双打队伍改为待处理', [
      ['识别出 2 个异常队伍', R.badTeamsFound],
      ['异常队伍成员不再自动配对', R.badTeamNotPaired],
      ['3 人队 3 人全部列为待处理', R.team3AllFlagged],
      ['导入提示说明「未自动组队」', R.importMsgBadTeam],
      ['2 人队仍自动结对', R.team2AutoPaired],
      ['弹窗每行有「确定」', R.dblRowsHaveConfirm],
      ['弹窗每行有「取消双打」', R.dblRowsHaveCancel],
      ['弹窗显示异常队伍与成员', R.dblRowsShowTeam],
      ['「取消双打」可解除该行问题', R.cancelWorks],
    ]],
    ['C 满房对拖 = 交换房间（核心修复）', [
      ['两人位置互换', R.swapPositions],
      ['两间房仍各 2 人（无空房）', R.swapFull && R.swapNoEmpty],
      ['房间构成正确（旁人留在原房）', R.swapComposition],
      ['其它房间完全未受影响', R.swapOthersUntouched],
      ['交换不会建立室友锁定（选「不锁定」）', R.swapNoRoommateLock],
      ['交换后询问是否锁定室友', R.askAfterSwap],
      ['询问对象是新房间的那位室友', R.askMentionsNewMate],
      ['选「确定」→ 与新室友互锁', R.confirmLocksNewMate],
      ['无重复占用', R.noDupAfterSwap],
      ['无跨组同住', R.noCrossAfterSwap],
    ]],
    ['D 交换打破锁定 → 自动解锁', [
      ['锁定后同房', R.lockApplied],
      ['交换后双方锁定解除', R.brokenLockCleared],
    ]],
    ['E 续住者不得与免费者同房（P2-b）', [
      ['找到落单房与同组续住者样本', R.loneRoomFound],
      ['续住身份判定正确', R.isPayingFlag],
      ['拖入时检测到冲突', R.payingClashDetected],
      ['canShareWith 拦截', R.payingCanShareFalse],
      ['拖拽被拒并提示「单人独占」', R.payingDragBlocked],
      ['球员未被搬入', R.payingDragNoMove],
    ]],
    ['F 住宿页推进冻结历史（P2-a）', [
      ['推进日期同时冻结历史', R.finalizeFreezes],
    ]],
    ['G 对阵弹窗转义（P3-b）', [
      ['姓名中的引号已转义', R.drawEscaped],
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
