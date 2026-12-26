// 针对本轮 9 项需求的自动化验证（真实源码 + 假 DOM）
const fs = require('fs');
const { XLSX, readApp, readTestData } = require('./_helpers');
const html = readApp();
const code = html.match(/<script>([\s\S]*?)<\/script>/g).map(s=>s.slice(8,-9)).reduce((a,b)=>a.length>=b.length?a:b,'');
const buf = readTestData();

const store = {};
function mk(id){
  const cl = new Set();
  return { id, innerHTML:'', textContent:'', value:'', checked:false, disabled:false,
    style:{}, dataset:{}, className:'', onclick:null, ondragstart:null, ondragend:null,
    appendChild(){}, setAttribute(){}, querySelectorAll:()=>[], closest:()=>null,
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
const txt=(id)=>String(document.getElementById(id).textContent||'');

// ========== 1. 性别列为空 → 弹窗补全 ==========
handleImport({target:{files:[{}]}});
R.genderQueue = genderQueue.map(id=>getPlayer(id).name);
R.genderModalShown = document.getElementById('genderModal').classList.contains('show');
R.saveBtnDisabledAtFirst = document.getElementById('genderSaveBtn').disabled === true;
genderQueue.forEach(id=>setGenderSel(id,'女'));
R.saveBtnEnabled = document.getElementById('genderSaveBtn').disabled !== true;
saveGenders();
const zhu = players.find(p=>p.name==='朱一诺');
R.zhuGender = zhu.gender;
R.zhuGroup = zhu.group;
R.noPendingLeft = players.filter(p=>!p.gender).length;
R.genderModalClosed = !document.getElementById('genderModal').classList.contains('show');

// ========== 2. 身份证后四位掩码 ==========
const p0 = players[0];
const th = tailHtml(p0);
R.tailMasked = th.indexOf('••••')>=0 && th.indexOf(p0.idNumber.slice(-4))<0;
const fakeEl = { textContent:'••••', title:'' };
toggleTail(fakeEl, p0.id);
R.tailReveal = fakeEl.textContent === p0.idNumber.slice(-4);
toggleTail(fakeEl, p0.id);
R.tailHide = fakeEl.textContent === '••••';

// ========== 3. 重名规则：同组别才需区分 ==========
const A=players[0], B=players[1];
const saveName=B.name, saveGroup=B.group, saveGender=B.gender;
B.name=A.name; B.group=A.group; B.gender=A.gender;
R.dupSameGroup = dupInGroup(A)===true;
R.dupTailShown = tailHtml(A).indexOf(A.idNumber.slice(-4))>=0;
B.group = (A.group==='U10-男' ? 'U12-女' : 'U10-男');
R.dupDiffGroup = dupInGroup(A)===false;
R.dupTailMasked = tailHtml(A).indexOf('••••')>=0;
B.name=saveName; B.group=saveGroup; B.gender=saveGender;

// ========== 4/5. 点击球员弹出标记浮层 ==========
const pid = players.find(p=>!p.parentStay).id;
openPlayerPop(pid, {clientX:300, clientY:200});
const popEl = document.getElementById('playerPop');
const popHtml = popEl.innerHTML;
R.popShown = popEl.style.display==='block';
R.popTitle = popHtml.indexOf(getPlayer(pid).name)>=0;
R.popSections = popHtml.indexOf('比赛情况')>=0 && popHtml.indexOf('住房安排')>=0;   // P3-c：浮层分区已由「操作标记」改名
R.popMatch = ['单打','双打','安慰赛','住房'].every(s=>popHtml.indexOf(s)>=0);
R.popOpts = ['家长单间','付费续住'].every(s=>popHtml.indexOf(s)>=0);
closePlayerPop();
R.popClosed = popEl.style.display==='none';

// ========== 6/7/8/9. 淘汰、家长单间、续住 ==========
finalizedDays.add('10-03');
currentDate='10-04';
setMatchDate('10-04');                 // v13：比赛日与住宿生成日分离 —— 这里模拟「比赛日已推进到 10-04」
buildAllAssignments();
const zhao = players.find(p=>p.name==='赵子轩');   // U10-男，单打+双打
const qian = players.find(p=>p.name==='钱昊然');   // 同上，双打搭档
const peng = players.find(p=>p.name==='彭梦洁');   // U12-女，仅单打
// 注意：recomputeEliminations()（在勾选双打等操作中触发）会依据签表重算淘汰，
// 因此测试中每次断言前用 kill() 直接置入淘汰状态。
const kill=(pid)=>{ singlesElim[pid]='10-03'; doublesElim[pid]='10-03'; buildAllAssignments(); };

// 家长单间 → 淘汰后自动取消
zhao.parentStay = true; syncLockedRooms(); buildAllAssignments();
R.parentRoomCreated = Object.keys(roomStates).filter(r=>roomStates[r].type==='locked').length===1;
kill(zhao.id);
R.parentAutoCleared = zhao.parentStay===false;
R.parentRoomCleared = Object.keys(roomStates).filter(r=>roomStates[r].type==='locked').length===0;

// 淘汰后不能再选家长单间（拒绝分支不触发重算，不影响淘汰状态）
alerts.length=0; toggleParent(zhao.id, true);
R.parentRejected = alerts.some(s=>s.indexOf('不能再选家长单间')>=0) && zhao.parentStay===false;

// 淘汰后不能再新增双打
kill(peng.id);
alerts.length=0; toggleDoubles(peng.id, true);
R.doublesRejected = alerts.some(s=>s.indexOf('不能再新增双打报名')>=0) && !peng.doubles;

// 淘汰者出现在侧栏且不占房间
R.elimNotHoused = !isHoused(zhao.id,'10-04') && !isHoused(peng.id,'10-04');
renderElimList();
const elimHtml = document.getElementById('elimList').innerHTML;
R.elimListed = elimHtml.indexOf(zhao.name)>=0 && elimHtml.indexOf(peng.name)>=0;
R.elimNotInAnyRoom = !Object.keys(assignments['10-04']).some(r=>(assignments['10-04'][r]||[]).includes(zhao.id));

// 续住：按间计费，单人单间，不与他人拼房（同组别两人也不拼）
kill(qian.id);
toggleRenew(zhao.id, true); toggleRenew(qian.id, true);
const a4b = assignments['10-04'];
const rz = Object.keys(a4b).find(r=>(a4b[r]||[]).includes(zhao.id));
const rq = Object.keys(a4b).find(r=>(a4b[r]||[]).includes(qian.id));
R.renewSameGroupSeparateRooms = (!!rz && !!rq && rz!==rq);
R.renewEachSingle = !!rz && !!rq && (a4b[rz]||[]).length===1 && (a4b[rq]||[]).length===1;
const fee = calcFeeBreakdown();
R.renewRoomNights = fee.renewDays;
R.renewRoomCount = fee.renewRooms;

// ========== 12. 安慰赛资格：仅「单打第一轮失利」者 ==========
R.consolImportedNone = players.filter(p=>p.consol).length===0;   // 表格里的安慰赛名单一律忽略
const cb=brackets.singles['U10橙球单打(不分性别)'];
const m1=cb.rounds[0].find(x=>x.p1!=null && x.p2!=null && !x.bye);
R.eligBeforeResult = !consolEligible(m1.p1) && !consolEligible(m1.p2);   // 第一轮未打完 → 无资格
const cw=m1.p1, cl=m1.p2;
m1.sets=[[4,1]]; m1.winner=cw; m1.date='10-03'; m1.bye=false;
recomputeEliminations();
R.eligWinner = consolEligible(cw)===false;
R.eligLoser  = consolEligible(cl)===true;
let byePid=null;
for(const k of Object.keys(brackets.singles)){
  const b=brackets.singles[k];
  const bm=(b.rounds[0]||[]).find(x=>x.bye && (x.p1!=null||x.p2!=null));
  if(bm){ byePid=(bm.p1!=null?bm.p1:bm.p2); break; }
}
R.eligBye = (byePid!=null) ? consolEligible(byePid)===false : true;      // 轮空晋级 → 无资格
alerts.length=0; toggleConsol(cw, true);
R.consolWinnerRejected = alerts.some(s=>s.indexOf('第一轮失利')>=0) && !getPlayer(cw).consol;
toggleConsol(cl, true);
R.consolLoserSigned = getPlayer(cl).consol===true;
R.consolBracketHasLoser = entrantList('consol', getPlayer(cl).consolProject).some(e=>e.id===cl);
toggleConsol(cl,false); signAllConsol();
R.consolSignAll = getPlayer(cl).consol===true;
// 撤销第一轮结果 → 资格与报名自动消失
m1.sets=[]; m1.winner=null; m1.date=null;
recomputeEliminations();
R.consolRevokedOnEdit = consolEligible(cl)===false && getPlayer(cl).consol===false;

// ========== 10. 抢七录入 ==========
currentDate='10-03'; currentKind='singles'; currentGroup='U10橙球单打(不分性别)';
const b=brackets.singles[currentGroup];
const m=b.rounds[0].find(x=>x.p1!=null && x.p2!=null && !x.bye);
function attempt(a,c,ta,tc){
  openScore(m);
  document.getElementById('score_err').textContent='';   // 模拟 openScore 重建 DOM 后错误区为空
  setV('score_format','one'); setV('score_game','4');
  setV('s_0_0',a); setV('s_0_1',c); setV('s_0_2',ta); setV('s_0_3',tc);
  setV('s_1_0',''); setV('s_1_1',''); setV('s_2_0',''); setV('s_2_1','');
  onScoreInput(0);
  saveScore();
  return txt('score_err');
}
R.tbRowVisibleAt54 = (attempt('5','4','',''), !document.getElementById('stb_0').classList.contains('hide'));
R.errNeedTb = attempt('5','4','','');  R.errNeedTbHas = R.errNeedTb.indexOf('请录入抢七比分')>=0;
R.errMismatch = attempt('5','4','5','7'); R.errMismatchHas = R.errMismatch.indexOf('不一致')>=0;
R.errBadTb = attempt('5','4','7','6');   R.errBadTbHas = R.errBadTb.indexOf('不合法')>=0;
R.errIllegalSet = attempt('4','3','',''); R.errIllegalSetHas = R.errIllegalSet.indexOf('不符合 4 局平局决胜制')>=0;
const eOK = attempt('5','4','7','5');
R.tbAccepted = (eOK==='' && m.winner!=null && m.sets.length===1 && m.sets[0][2]===7 && m.sets[0][3]===5);
R.tbNoTbOnNormalSet = (attempt('4','0','',''), m.sets.length===1 && m.sets[0].length===2);

// 6 局制：7-6 也需抢七
currentGroup='U12男子单打';
const b2=brackets.singles['U12男子单打'];
const m2=b2.rounds[0].find(x=>x.p1!=null && x.p2!=null && !x.bye);
openScore(m2); setV('score_format','one'); setV('score_game','6');
setV('s_0_0','7'); setV('s_0_1','6');
onScoreInput(0);
R.tbVisible76 = !document.getElementById('stb_0').classList.contains('hide');
setV('s_0_2',''); setV('s_0_3','');
saveScore();
R.err76NeedsTb = txt('score_err').indexOf('请录入抢七比分')>=0;

// ========== 11. 比分弹窗列对齐 ==========
openScore(m2);
const body2 = document.getElementById('scoreBody').innerHTML;
R.hasGridHead = body2.indexOf('sc-head')>=0;
R.hasGridRow  = body2.indexOf('sc-row')>=0;
R.headHasBothNames = body2.indexOf('class="th"')>=0;
closePlayerPop();

globalThis.__t = R;
`;

const fn = new Function('XLSX','FileReader','document','alert','confirm','window','setInterval','clearInterval','URL','Blob','localStorage','alerts',
  code + test + '; return globalThis.__t;');

let R;
try {
  R = fn(XLSX,
    function(){ this.readAsArrayBuffer = function(){ this.onload({ target:{ result:new Uint8Array(buf) } }); }; },
    global.document, global.alert, global.confirm, global.window, ()=>0, ()=>{}, URL, global.Blob || function(){}, global.localStorage, alerts);
} catch(e){
  console.log('✗ 运行错误:', e.message);
  console.log(e.stack.split('\n').slice(0,8).join('\n'));
  process.exit(1);
}

// ---------- 静态检查（CSS / 模板结构） ----------
const staticOk = {
  'CSS .sc-head grid':      html.indexOf('.sc-head{display:grid')>=0,
  'CSS .sc-row grid':       html.indexOf('.sc-row{display:grid')>=0,
  'CSS tick 固定宽度':       html.indexOf('.bp .tick{flex:0 0 13px')>=0,
  'CSS 编辑按钮上移':        html.indexOf('.bedit{position:absolute;right:4px;top:-10px')>=0,
  'CSS 身份证掩码':          html.indexOf('.id-tail{')>=0,
  'CSS 浮层':                html.indexOf('.popover{position:fixed')>=0,
  '胜方打勾始终占位':        html.indexOf('class="tick">${isW?\'✓\':\'\'}')>=0,
  '打印隐藏浮层':            html.indexOf('.no-print,.popover{display:none!important}')>=0,
  '旧 .srow 已移除':         html.indexOf('class="srow"')<0,
};

const rows = [
  ['1 性别为空→弹窗补全', [
    ['识别到待补全选手：'+R.genderQueue.join('、'), R.genderQueue.length>=1 && R.genderQueue.indexOf('朱一诺')>=0],
    ['弹窗自动打开', R.genderModalShown],
    ['未选完不能提交', R.saveBtnDisabledAtFirst],
    ['选完可提交', R.saveBtnEnabled],
    ['保存后性别生效', R.zhuGender==='女'],
    ['保存后组别更新', R.zhuGroup==='U10-女'],
    ['无遗留待补全', R.noPendingLeft===0],
  ]],
  ['2 身份证后四位掩码', [
    ['默认掩码不含明文', R.tailMasked],
    ['点击显示', R.tailReveal],
    ['再点隐藏', R.tailHide],
  ]],
  ['3 重名规则', [
    ['同名同组别→需区分', R.dupSameGroup],
    ['同名同组别直接显示后四位', R.dupTailShown],
    ['同名不同组别→无需区分', R.dupDiffGroup],
    ['同名不同组别仍掩码', R.dupTailMasked],
  ]],
  ['4/5 点击球员弹浮层', [
    ['浮层打开', R.popShown],
    ['含姓名', R.popTitle],
    ['含比赛情况/操作标记', R.popSections],
    ['含单打/双打/安慰赛/住房', R.popMatch],
    ['含标记项', R.popOpts],
    ['可关闭', R.popClosed],
  ]],
  ['7 淘汰自动取消家长单间', [
    ['家长单间已建', R.parentRoomCreated],
    ['淘汰后 parentStay 自动清空', R.parentAutoCleared],
    ['锁定房已回收', R.parentRoomCleared],
    ['淘汰后禁止再选家长单间', R.parentRejected],
    ['淘汰后禁止新增双打', R.doublesRejected],
  ]],
  ['6 已淘汰球员显示', [
    ['已淘汰=无住房且未续住', R.elimNotHoused],
    ['侧栏列出已淘汰球员', R.elimListed],
    ['不占任何房间', R.elimNotInAnyRoom],
  ]],
  ['7 续住按间/不拼房', [
    ['同组别两人分住两间', R.renewSameGroupSeparateRooms],
    ['每人单人间', R.renewEachSingle],
    ['续住间夜=2（2人2间×1天）', R.renewRoomNights===2],
    ['续住房间数=2', R.renewRoomCount===2],
  ]],
  ['12 安慰赛资格（仅第一轮负者）', [
    ['导入的安慰赛名单被忽略（0 人报名）', R.consolImportedNone],
    ['第一轮未打完 → 无资格', R.eligBeforeResult],
    ['第一轮胜者 → 无资格', R.eligWinner],
    ['第一轮负者 → 有资格', R.eligLoser],
    ['第一轮轮空晋级 → 无资格', R.eligBye],
    ['无资格者报名被拒', R.consolWinnerRejected],
    ['有资格者可报名', R.consolLoserSigned],
    ['报名后进入安慰赛签表', R.consolBracketHasLoser],
    ['一键全部报名', R.consolSignAll],
    ['改动第一轮结果后资格与报名自动失效', R.consolRevokedOnEdit],
  ]],
  ['8 抢七录入 + 校验', [
    ['5:4 时抢七行显示', R.tbRowVisibleAt54],
    ['5:4 缺抢七→拦截', R.errNeedTbHas],
    ['抢七胜方与盘分不一致→拦截', R.errMismatchHas],
    ['抢七 7:6→拦截', R.errBadTbHas],
    ['4:3→拦截', R.errIllegalSetHas],
    ['5:4 + 抢七7:5→通过', R.tbAccepted],
    ['非抢七盘不保留抢七字段', R.tbNoTbOnNormalSet],
    ['6局制 7:6 也需抢七', R.tbVisible76 && R.err76NeedsTb],
  ]],
  ['8b 比分列对齐结构', [
    ['弹窗使用表头网格', R.hasGridHead],
    ['弹窗使用行网格', R.hasGridRow],
    ['表头含双方姓名列', R.headHasBothNames],
  ]],
];

let pass=0, fail=0;
rows.forEach(([title, items])=>{
  console.log('\n【'+title+'】');
  items.forEach(([name, val])=>{
    const good = (typeof val==='object') ? !!val : (val===true);
    console.log('   '+(good?'✓':'✗')+' '+name+(typeof val==='string' ? ' → '+val : ''));
    good?pass++:fail++;
  });
});

console.log('\n【静态检查】');
Object.entries(staticOk).forEach(([k,v])=>{ console.log('   '+(v?'✓':'✗')+' '+k); v?pass++:fail++; });

console.log('\n===== 通过 '+pass+' / 失败 '+fail+' =====');
