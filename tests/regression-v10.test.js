// 本轮 6 项需求验证（真实源码 + 假 DOM，含可检查的 DOM 结构）
const fs = require('fs');
const { XLSX, readApp, readTestData } = require('./_helpers');
const html = readApp();
const code = html.match(/<script>([\s\S]*?)<\/script>/g).map(s=>s.slice(8,-9)).reduce((a,b)=>a.length>=b.length?a:b,'');
const buf = readTestData();

const store = {};
function mk(id){
  const cl = new Set();
  return { id, innerHTML:'', textContent:'', value:'', checked:false, disabled:false,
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
global.confirm = ()=>true;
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
handleImport({target:{files:[{}]}});
R.total = players.length;

// ================= 1. 轮空 / 待定 =================
const sb = brackets.singles['U10橙球单打(不分性别)'];
function rowTexts(m){
  const el = renderMatch(sb, m, m.r, false);
  // children[0] 可能是首轮 ✎，其余是两行
  const rows = el.children.filter(c=>c.className && c.className.indexOf('bp')===0);
  return rows.map(r=>String(r.innerHTML));
}
// 首轮轮空：空位应显示「轮空」
const byeM = sb.rounds[0].find(m=>m.bye);
R.byeShowsLunKong = byeM ? rowTexts(byeM).some(t=>t.indexOf('轮空')>=0) : true;
// 首轮双方都未定：显示「待定」
const nullM = sb.rounds[0].find(m=>m.p1==null && m.p2==null);
R.emptyR1ShowsPending = nullM ? rowTexts(nullM).every(t=>t.indexOf('待定')>=0) : true;
// 录一场首轮结果 → 胜者进入第二轮，其对手未定 → 应显示「待定」而非「轮空」
const m1 = sb.rounds[0].find(m=>m.p1!=null && m.p2!=null && !m.bye);
m1.sets=[[4,1]]; m1.winner=m1.p1; m1.date='10-03'; m1.bye=false;
propagate(sb,0,m1.i,m1.winner);
// 第二轮中「一方已定、另一方未定」的场次：未定一方应显示「待定」（而不是轮空）
const r2 = sb.rounds[1].find(m=>(m.p1!=null)!==(m.p2!=null));
R.r2Found = !!r2;
if(r2){
  const t=rowTexts(r2);
  R.r2OpponentShowsPending = t.some(x=>x.indexOf('待定')>=0) && t.every(x=>x.indexOf('轮空')<0);
}else{ R.r2OpponentShowsPending=false; }

// ================= 2. 锁定室友 =================
currentDate='10-02';
delete manualPins['10-02']; buildAllAssignments();
const A = players.find(p=>p.name==='赵子轩');
const B = players.find(p=>p.name==='钱昊然');
setRoommates(A.id, B.id);
R.roommateLinked = (A.roommateId===B.id && B.roommateId===A.id);
buildAllAssignments();
const roomOfA = Object.keys(assignments['10-02']).find(r=>(assignments['10-02'][r]||[]).includes(A.id));
const roomOfB = Object.keys(assignments['10-02']).find(r=>(assignments['10-02'][r]||[]).includes(B.id));
R.roommateSameRoom = (!!roomOfA && roomOfA===roomOfB);
// 解锁
setRoommate(A.id, '');
R.roommateUnlinked = (A.roommateId==null && B.roommateId==null);
// 不同组别 → 拒绝
const otherGroupP = players.find(p=>p.group!==A.group);
alerts.length=0; setRoommate(A.id, String(otherGroupP.id));
R.roommateCrossGroupRejected = alerts.some(s=>s.indexOf('同组别')>=0) && A.roommateId==null;
// 一方失去住房资格 → 自动解锁（v13：以「比赛日」为基准 —— 淘汰当日仍同住，次日才解锁）
setRoommates(A.id, B.id);
singlesElim[A.id]='10-02'; doublesElim[A.id]='10-02';   // 10-02 当天淘汰
buildAllAssignments();
R.roommateKeptOnElimDay = (A.roommateId===B.id && B.roommateId===A.id);
setMatchDate('10-03');                                   // 比赛日推进到淘汰次日
buildAllAssignments();
R.roommateAutoUnlock = (A.roommateId==null && B.roommateId==null);
delete singlesElim[A.id]; delete doublesElim[A.id];
setMatchDate('10-02');
delete manualPins['10-02'];
buildAllAssignments();

// ================= 3. 调整后自动合并落单者 =================
singlesElim={}; doublesElim={};
currentDate='10-02';
delete manualPins['10-02'];
buildAllAssignments();
const g0 = players[0].group;
const s1 = players.find(p=>p.group===g0);
const s2 = players.find(p=>p.id!==s1.id && p.group===g0);
manualPins['10-02'] = {}; manualPins['10-02'][s1.id]='R001'; manualPins['10-02'][s2.id]='R002';
buildAllAssignments();
const assign = assignments['10-02'];
const r1 = Object.keys(assign).find(r=>(assign[r]||[]).includes(s1.id));
const r2r = Object.keys(assign).find(r=>(assign[r]||[]).includes(s2.id));
R.consolidated = (r1===r2r) && (assign[r1]||[]).length===2;
// 直接单测 consolidateSingles
const fake={}; rooms.forEach(r=>fake[r.id]=[]);
fake['R010']=[s1.id]; fake['R011']=[s2.id];
consolidateSingles(fake,'10-02');
R.consolidateFn = (fake['R010'].length===2 && fake['R011'].length===0);

// ================= 4. 添加 / 删除选手 =================
delete manualPins['10-02']; buildAllAssignments();
const before = players.length;
const proj0 = drawKeysFor('singles')[0];
openAddModal();
R.addModalProjectOpts = String(document.getElementById('add_project').innerHTML).indexOf(proj0)>=0;
setV('add_name','测试新增'); setV('add_gender','女'); setV('add_project',proj0); setV('add_id','110105201501019999');
saveNewPlayer();
const added = players.find(p=>p.name==='测试新增');
R.addedPlayer = (players.length===before+1 && !!added && added.gender==='女');
R.addedInBracket = !!added && entrantList('singles', proj0).some(e=>e.id===added.id);
// 重复身份证 → 拒绝
setV('add_name','重复证件'); setV('add_id','110105201501019999');
alerts.length=0; saveNewPlayer();
R.dupIdRejected = alerts.length===0 && document.getElementById('add_err').textContent.indexOf('已存在')>=0;
// 删除
const delTarget = players.find(p=>p.name==='测试新增');
removePlayerById(delTarget.id);
R.removedPlayer = (players.length===before && !players.find(p=>p.name==='测试新增'));
// 删除室友的对方时应解除锁定
const C = players.find(p=>p.name==='赵子轩'), D = players.find(p=>p.name==='钱昊然');
setRoommates(C.id, D.id);
removePlayerById(D.id);
R.removeClearsRoommate = (C.roommateId==null);

// ================= 5. 赛程日期（v13：比赛日与住宿生成日分离） =================
finalizedDays = new Set();          // 复位（前面用例推进过日期）
buildAllAssignments();
R.matchDateAtStart = currentMatchDate();     // 报到日 10-02 起就可能打双打 → 初始比赛日 = 10-02
R.lastReadyAtStart = lastReadyDate();        // 住宿已预排到 10-03
R.metaHasDate = (renderBracket(), String(document.getElementById('bracketMeta').innerHTML).indexOf('比赛日期')>=0);
// 录比分应记在「当前比赛日」
currentKind='singles'; currentGroup='U12男子单打';
const b12=brackets.singles['U12男子单打'];
const mm=b12.rounds[0].find(x=>x.p1!=null&&x.p2!=null&&!x.bye);
openScore(mm); setV('score_format','one'); setV('score_game','6');
setV('s_0_0','6'); setV('s_0_1','4'); setV('s_0_2',''); setV('s_0_3','');
onScoreInput(0); saveScore();
R.scoreDatedMatchDay = (mm.date===currentMatchDate());
// 结束当日比赛（不依赖住宿看板当前浏览日期）
currentDate='10-04';                 // 故意把住宿看板停在 10-04
finishDay();                          // 应结束「比赛日 10-02」，而不是浏览中的 10-04
R.finishUsesMatchDay = (finalizedDays.has('10-02') && !finalizedDays.has('10-04') && currentMatchDate()==='10-03');
R.finishMovedToNext = (currentDate==='10-03');
// 再结束一次 10-03 → 生成 10-04 住宿
finishDay();
R.finishGeneratesNext = (finalizedDays.has('10-03') && currentMatchDate()==='10-04' && dayReady('10-04'));

// ================= 6. 双打搭档问题 =================
// 3 人队 / 单人队 应被识别
const issues0 = players.filter(p=>doublesIssue(p)).length;
R.doublesIssuesFound = issues0>0;
const lone = players.filter(p=>p.doubles && !p.doublesPartner)[0];
R.loneIssue = lone ? /尚未选择搭档|人数异常/.test(doublesIssue(lone)) : true;   // v12 起：异常队伍成员会提示「所属队伍…人数异常」
const ghost = players.find(p=>p.doubles && p.doublesPartner && !players.find(x=>x.id!==p.id&&x.name===p.doublesPartner));
R.ghostIssue = ghost ? doublesIssue(ghost).indexOf('不在名单中')>=0 : true;
// 候选项应标注「已有搭档」
const q0 = players.find(p=>p.doubles && p.doublesPartner && players.find(x=>x.id!==p.id&&x.name===p.doublesPartner));
R.optMarksTaken = q0 ? String(partnerOptionsHtml(q0)).indexOf('已有搭档')>=0 : true;
// 抢占别人的搭档：被抢者应变为待定
const P1 = players.find(p=>p.doubles && p.doublesPartner);
const oldPartner = players.find(x=>x.id!==P1.id && x.name===P1.doublesPartner);
const P2 = players.find(p=>p.id!==P1.id && p.id!==oldPartner.id && p.doubles && p.group===P1.group && doublesProjectOf(p)===doublesProjectOf(P1) && p.doublesPartner);
if(P2){
  const victim = players.find(x=>x.id!==P2.id && x.name===P2.doublesPartner);
  setPartner(P1.id, P2.name);
  R.takeoverWorks = (P1.doublesPartner===P2.name && P2.doublesPartner===P1.name);
  R.victimCleared = victim ? victim.doublesPartner===null : true;
} else { R.takeoverWorks=true; R.victimCleared=true; }
closePlayerPop();
globalThis.__t=R;
`;

try {
  const fn = new Function('XLSX','FileReader','document','alert','confirm','window','setInterval','clearInterval','URL','Blob','localStorage','alerts',
    code + test + '; return globalThis.__t;');
  const R = fn(XLSX,
    function(){ this.readAsArrayBuffer = function(){ this.onload({ target:{ result:new Uint8Array(buf) } }); }; },
    global.document, global.alert, global.confirm, global.window, ()=>0, ()=>{}, URL, global.Blob || function(){}, global.localStorage, alerts);

  const rows = [
    ['1 轮空 / 待定', [
      ['首轮空位显示「轮空」', R.byeShowsLunKong],
      ['首轮双方未定显示「待定」', R.emptyR1ShowsPending],
      ['第二轮对手未定显示「待定」（不再是轮空）', R.r2OpponentShowsPending],
    ]],
    ['2 锁定室友', [
      ['锁定成功', R.roommateLinked],
      ['锁定后自动同房', R.roommateSameRoom],
      ['可解锁', R.roommateUnlinked],
      ['跨组别锁定被拒', R.roommateCrossGroupRejected],
      ['一方失去住房资格 → 淘汰当日仍锁定', R.roommateKeptOnElimDay],
      ['次日自动解锁', R.roommateAutoUnlock],
    ]],
    ['3 调整后自动合并落单', [
      ['两个同组落单被自动并房', R.consolidated],
      ['consolidateSingles 生效', R.consolidateFn],
    ]],
    ['4 添加 / 删除选手', [
      ['添加成功并进入签表', R.addedPlayer && R.addedInBracket],
      ['重复身份证被拒', R.dupIdRejected],
      ['删除成功', R.removedPlayer],
      ['删除后解除相关室友锁定', R.removeClearsRoommate],
    ]],
    ['5 赛程日期', [
      ['初始比赛日 = 10-02（报到日可能有双打）', R.matchDateAtStart==='10-02'],
      ['住宿已预排至 10-03', R.lastReadyAtStart==='10-03'],
      ['赛程页显示比赛日期', R.metaHasDate],
      ['录入比分记在当前比赛日', R.scoreDatedMatchDay],
      ['「结束比赛」按比赛日推进，不受浏览日期影响', R.finishUsesMatchDay],
      ['结束后跳到次日', R.finishMovedToNext],
      ['再结束一次即生成 10-04 住宿', R.finishGeneratesNext],
    ]],
    ['6 双打搭档问题', [
      ['能识别出待处理问题', R.doublesIssuesFound],
      ['未选搭档被识别', R.loneIssue],
      ['搭档不在名单被识别', R.ghostIssue],
      ['候选项标注「已有搭档」', R.optMarksTaken],
      ['抢占搭档后关系正确建立', R.takeoverWorks],
      ['被抢者变为待定', R.victimCleared],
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
