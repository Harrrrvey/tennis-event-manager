// ============================================================================
// 投产前最终测试：全流程全场景（Node 无头 harness，驱动 index.html 真实代码）
// 覆盖：S 初始空板 / A 导入 / B 性别补全 / C 双打待处理 / D 首轮对阵 / E 比分校验
//       F 淘汰与住房 / G 安慰赛 / H 家长单间 / I 付费续住 / J 锁定室友 / K 拖拽换房
//       L 日期推进冻结 / M 增删选手 / N 持久化 / O CSV导出 / P 重名隐私 / Q 完整赛事模拟
//       R 工具函数与边缘 / T 双打标记与签表合并
// 运行：node tests/e2e.test.js
// ============================================================================
const fs = require('fs');
const { XLSX, readApp, readTestData } = require('./_helpers');
const html = readApp();
const code = html.match(/<script>([\s\S]*?)<\/script>/g).map(s=>s.slice(8,-9)).reduce((a,b)=>a.length>=b.length?a:b,'');
const buf = readTestData();
globalThis.__fileBuf = buf;
globalThis.__origBuf = buf;
globalThis.__blobs = [];

const store = {};
function mk(id){
  const cl = new Set();
  return { id, innerHTML:'', textContent:'', value:'', checked:false, disabled:false, scrollTop:0,
    style:{}, dataset:{}, className:'', children:[], title:'',
    appendChild(c){ this.children.push(c); }, setAttribute(){}, querySelectorAll:()=>[], closest:()=>null,
    click(){}, blur(){}, focus(){},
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
// appAlert/appConfirm 在测试环境下走同步通道（不再弹自绘 modal，命中已有的 alert/confirm 旧 stub）
globalThis.__appSync = true;
let confirmAnswer = true;
const confirmLog = [];
global.confirm = (s)=>{ confirmLog.push(String(s)); return confirmAnswer; };
globalThis.__setConfirm = (v)=>{ confirmAnswer = !!v; };
globalThis.__getConfirmLog = ()=>confirmLog;
globalThis.__setConfirmLog = ()=>{ confirmLog.length = 0; };
global.window = { print:()=>{}, scrollBy:()=>{}, innerWidth:1400, innerHeight:900 };
global.URL = { createObjectURL:()=>'' };
global.Blob = function(parts,opts){ globalThis.__blobs.push({parts:parts, opts:opts}); };
global.FileReader = function(){
  this.readAsArrayBuffer = function(){ this.onload({ target:{ result:new Uint8Array(globalThis.__fileBuf) } }); };
  this.readAsText = function(){ this.onload({ target:{ result: String(globalThis.__text||'') } }); };
};
global.setInterval = ()=>0;
global.clearInterval = ()=>{};
// 立即执行回调：代码里有些收尾动作会延到下一个宏任务（避免在 drop 回调里同步重绘而弄丢 dragend），
// 测试里同步跑掉它，等价于浏览器紧接着执行。
global.setTimeout = f => { try { if (typeof f === 'function') f(); } catch (e) {} return 0; };
const lsStore = {};
global.localStorage = { getItem:k=>(k in lsStore?lsStore[k]:null), setItem:(k,v)=>{lsStore[k]=String(v)}, removeItem:k=>{delete lsStore[k]} };

const test = `
const RES=[];
const ck=(sec,name,val)=>{ RES.push([sec,name,val===true]); };
const setV=(id,v)=>{ document.getElementById(id).value=String(v); };
const resetAlerts=()=>{ alerts.length=0; };
const alertHas=s=>alerts.some(a=>a.indexOf(s)>=0);
const roomOfP=(pid,date)=>{ const a=assignments[date||currentDate]||{}; let r=null; Object.keys(a).forEach(k=>{ if((a[k]||[]).includes(pid)) r=k; }); return r; };
const occOf=(rid,date)=>(assignments[date||currentDate]||{})[rid]||[];
const evt=()=>({preventDefault(){},stopPropagation(){},currentTarget:{classList:{remove(){},add(){}}}});
const P=id=>getPlayer(id);
const fresh=()=>{ alerts.length=0; globalThis.__setConfirm(true); globalThis.__setConfirmLog(); handleImport({target:{files:[{}]}}); currentDate='10-02'; };
const findMatch=(kind,key,pred)=>{ const b=brackets[kind][key]; if(!b) return null;
  for(let r=0;r<b.rounds.length;r++){ const m=b.rounds[r].find(x=>!x.bye && x.p1!=null && x.p2!=null && !x.winner && (!pred||pred(x))); if(m) return m; }
  return null; };
// 比分录入驱动（无头：直接写输入框值后保存）
const scoreDrive=(m,kind,group,opt)=>{
  currentKind=kind; currentGroup=group;
  for(let si=0;si<3;si++) for(let sj=0;sj<4;sj++) setV('s_'+si+'_'+sj,'');
  document.getElementById('score_err').textContent='';
  document.getElementById('score_wo').checked=false;
  setV('score_wo_winner','1');
  openScore(m);
  setV('score_format', opt.fmt||'one');
  setV('score_game', String(opt.G));
  if(opt.wo){ document.getElementById('score_wo').checked=true; setV('score_wo_winner', String(opt.woWinner||1)); onScoreOpt(); }
  else if(opt.sets){ opt.sets.forEach((s,i)=>{ s.forEach((v,j)=>{ if(v!=null && v!=='') setV('s_'+i+'_'+j, v); }); }); }
  saveScore();
  return { err: document.getElementById('score_err').textContent };
};

// ==================== S. 初始空板 =================
ck('S 初始状态','启动为空看板（无演示数据）', players.length===0);
ck('S 初始状态','空看板不写本地快照', localStorage.getItem(LS_KEY)===null);

// ==================== A. 导入与首日拼房 =================
fresh();
ck('A 导入','提示：成功导入 257 名选手', alertHas('成功导入 257 名选手'));
ck('A 导入','提示：双打报名 192 人次', alertHas('双打报名：192 人次'));
ck('A 导入','提示：列出 5 张空表（均为安慰赛表）', alertHas('以下表格为空') && alertHas('U12女子单打安慰赛'));
ck('A 导入','提示：2 名性别为空', alertHas('2 名选手「性别」列为空'));
ck('A 导入','提示：2 个异常双打队伍（点名）', alertHas('2 个双打队伍人数异常（U10绿球双24队、U10标球双01队）'));
ck('A 导入','提示：3 个重名（刘洋、王梓萱、张伟）', alertHas('3 个重名（刘洋、王梓萱、张伟）'));
ck('A 导入','提示：4 名球员双打搭档需确认', alertHas('4 名球员的双打搭档需要确认'));
ck('A 导入','球员总数 257', players.length===257);
const grpCnt={}; players.forEach(p=>{ grpCnt[p.group]=(grpCnt[p.group]||0)+1; });
ck('A 导入','住宿分组 96/47/63/51', grpCnt['U10-男']===96 && grpCnt['U10-女']===47 && grpCnt['U12-男']===63 && grpCnt['U12-女']===51);
ck('A 导入','房间数 130（Σ⌈组/2⌉）', rooms.length===130);
(function(){ const a=assignments['10-02']; let paired=0,single=0,occ=0,dup=0,cross=0; const seen=new Set();
  Object.keys(a).forEach(r=>{ const o=a[r]||[]; occ+=o.length;
    o.forEach(pid=>{ if(seen.has(pid)) dup++; seen.add(pid); });
    if(o.length===2) paired++; else if(o.length===1) single++;
    if(o.length===2 && P(o[0]).group!==P(o[1]).group) cross++; });
  ck('A 首日拼房','已配对 127 间', paired===127);
  ck('A 首日拼房','落单 3 间', single===3);
  ck('A 首日拼房','入住 257 人、无重复占用', occ===257 && dup===0);
  ck('A 首日拼房','跨组/跨性别同住 = 0', cross===0);
  const lg=[]; Object.keys(a).forEach(r=>{ const o=a[r]||[]; if(o.length===1 && !roomStates[r]) lg.push(P(o[0]).group); });
  ck('A 首日拼房','落单来自 U10-女/U12-男/U12-女', lg.sort().join(',')==='U10-女,U12-女,U12-男');
})();
ck('A 日期','10-02/10-03 就绪，10-04~10-07 待生成', dayReady('10-02')&&dayReady('10-03')&&!dayReady('10-04')&&!dayReady('10-07'));
ck('A 日期','比赛日=10-02，住宿已生成至 10-03', currentMatchDate()==='10-02' && lastReadyDate()==='10-03');
const expEnt={'U10橙球单打(不分性别)':44,'U10绿球单打(不分性别)':64,'U10标球单打(不分性别)':35,'U12男子单打':63,'U12女子单打':51};
const expBye={'U10橙球单打(不分性别)':20,'U10绿球单打(不分性别)':0,'U10标球单打(不分性别)':29,'U12男子单打':1,'U12女子单打':13};
ck('A 签表','单打 5 个项目签表', Object.keys(brackets.singles).length===5);
ck('A 签表','单打人数 44/64/35/63/51', Object.keys(expEnt).every(k=>entrantList('singles',k).length===expEnt[k]));
ck('A 签表','全部 64 签位', Object.keys(expEnt).every(k=>brackets.singles[k].size===64));
ck('A 签表','轮空数 20/0/29/1/13', Object.keys(expBye).every(k=>brackets.singles[k].rounds[0].filter(m=>m.bye).length===expBye[k]));
ck('A 签表','首轮轮空场已自动晋级', Object.keys(expBye).every(k=>brackets.singles[k].rounds[0].filter(m=>m.bye).every(m=>m.winner!=null)));
ck('A 签表','第二轮空位为「待定」而非轮空（bye=false）', Object.keys(brackets.singles).every(k=>brackets.singles[k].rounds[1].every(m=>!m.bye)));
const expDT={'U10橙球双打(不分性别)':16,'U10绿球双打(不分性别)':24,'U10标球双打(不分性别)':14,'U12男子双打':24,'U12女子双打':20};
ck('A 签表','双打队伍 16/24/14/24/20', Object.keys(expDT).every(k=>entrantList('doubles',k).length===expDT[k]));
ck('A 签表','异常队伍显示「待定」', entrantList('doubles','U10绿球双打(不分性别)').some(e=>e.name.indexOf('待定')>=0||e.members.length<2)
  && entrantList('doubles','U10标球双打(不分性别)').some(e=>e.name.indexOf('待定')>=0||e.members.length<2));
ck('A 签表','安慰赛 5 个项目均 0 人（签表为空）', Object.keys(brackets.consol).length===5 && Object.keys(brackets.consol).every(k=>!brackets.consol[k]));
ck('A 性别','性别待定 2 人（陈思远#10、朱一诺#45）', !P(10).gender && !P(45).gender);
ck('A 性别','导入后自动弹出补全性别窗口', document.getElementById('genderModal').classList.contains('show'));
ck('A 性别','页头按钮：补全性别(2) / 双打待处理(4)', document.getElementById('genderBtn').textContent==='补全性别(2)' && document.getElementById('doublesBtn').textContent==='双打待处理(4)');
ck('A 费用','累计费用 ¥0', calcFeeBreakdown().total===0);
const cnt0=players.length; handleImport({target:{files:[{}]}});
ck('A 导入','连续导入同一文件两次结果不变', players.length===257 && players.length===cnt0);
ck('A 空表','全空工作簿导入被拒', (function(){
  const wb2=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb2, XLSX.utils.aoa_to_sheet([['标题'],['姓名','证件号']]), '空表');
  globalThis.__fileBuf=XLSX.write(wb2,{type:'array',bookType:'xlsx'});
  resetAlerts(); handleImport({target:{files:[{}]}});
  const ok=alertHas('未识别到有效球员数据') && players.length===257;
  globalThis.__fileBuf=globalThis.__origBuf; return ok; })());

// ==================== B. 性别补全 =================
fresh();
ck('B 性别','未选完时「确认」按钮禁用', document.getElementById('genderSaveBtn').disabled===true);
setGenderSel(10,'男');
ck('B 性别','只选 1 人时按钮仍禁用', document.getElementById('genderSaveBtn').disabled===true);
setGenderSel(45,'女');
ck('B 性别','全部选完按钮可用且文案变化', document.getElementById('genderSaveBtn').disabled===false && document.getElementById('genderSaveBtn').textContent.indexOf('确认')>=0);
resetAlerts(); saveGenders();
ck('B 性别','提示已补全 2 名', alertHas('已为 2 名选手补全性别'));
ck('B 性别','朱一诺→U10-女、陈思远→U10-男', P(45).group==='U10-女' && P(10).group==='U10-男');
ck('B 性别','分组变为 95/48/63/51，房间仍 130', players.filter(p=>p.group==='U10-男').length===95 && players.filter(p=>p.group==='U10-女').length===48 && rooms.length===130);
(function(){ const a=assignments['10-02']; const lg=[]; let cross=0;
  Object.keys(a).forEach(r=>{ const o=a[r]||[]; if(o.length===1 && !roomStates[r]) lg.push(P(o[0]).group);
    if(o.length===2 && P(o[0]).group!==P(o[1]).group) cross++; });
  ck('B 性别','重算后落单 3 间（U10-男/U12-男/U12-女）且无跨组', lg.length===3 && lg.indexOf('U10-男')>=0 && lg.indexOf('U12-男')>=0 && lg.indexOf('U12-女')>=0 && cross===0);
})();
ck('B 性别','补全后自动接续打开双打待处理', document.getElementById('doublesModal').classList.contains('show'));

// ==================== C. 双打待处理 =================
fresh();
ck('C 双打','待处理 4 人且文案含人数异常', players.filter(p=>doublesIssue(p)).length===4 && doublesIssue(P(95)).indexOf('1 人')>=0 && doublesIssue(P(121)).indexOf('3 人')>=0);
resetAlerts(); ck('C 双打','未选搭档点确定被拦', applyDoublesRow(95)===false && alertHas('请先在上方为「刘子萱」选择搭档'));
resetAlerts(); applyAllDoubles(); ck('C 双打','全部确定为空时被拦', alertHas('尚未选择任何搭档'));
stagePartner(121,'125');
ck('C 双打','确定后两人结为搭档（id 互指）', applyDoublesRow(121)===true && P(121).doublesPartnerId===125 && P(125).doublesPartnerId===121);
ck('C 双打','待处理减为 2 人（95、137）', players.filter(p=>doublesIssue(p)).map(p=>p.id).sort().join(',')==='137,95'.split(',').map(Number).sort().join(','));
globalThis.__setConfirm(false); cancelDoublesRow(137);
ck('C 双打','取消双打未确认时不生效', P(137).doubles===true && !!doublesIssue(P(137)));
globalThis.__setConfirm(true); cancelDoublesRow(137);
ck('C 双打','确认取消双打后移出签表', P(137).doubles===false && !doublesIssue(P(137)));
const stealFrom=P(48).doublesPartnerId;   // 王梓萱#48 的现任搭档（绿球双02队）
stagePartner(95, String(stealFrom));
ck('C 双打','抢占已有搭档者（确认）成功', applyDoublesRow(95)===true && P(95).doublesPartnerId===stealFrom && P(stealFrom).doublesPartnerId===95);
const displaced=players.find(p=>p.doubles && p.doublesPartnerId==null && p.dblTeam==='U10绿球双02队');
ck('C 双打','被抢者变「待定」并进入待处理', !!displaced && !!doublesIssue(displaced));
if(displaced){ globalThis.__setConfirm(true); cancelDoublesRow(displaced.id); }
ck('C 双打','全部处理完毕（待处理=0）', players.filter(p=>doublesIssue(p)).length===0);

// ==================== D. 首轮对阵录入 =================
fresh();
currentKind='singles'; currentGroup='U10橙球单打(不分性别)';
const db0=brackets.singles[currentGroup];
const dm0=db0.rounds[0].find(m=>!m.bye&&m.p1!=null&&m.p2!=null);
const dm1=db0.rounds[0].find(m=>m!==dm0&&!m.bye&&m.p1!=null&&m.p2!=null);
const oP1=dm0.p1, oP2=dm0.p2;
openDraw(dm0); drawSel.p1=oP1; drawSel.p2=oP1; resetAlerts(); saveDraw();
ck('D 对阵','上下两位选同一人被拦', alertHas('同一位球员不能同时占据上下两个位置') && dm0.p2===oP2);
openDraw(dm0); drawSel.p1=dm1.p1; drawSel.p2=oP2; resetAlerts(); saveDraw();
ck('D 对阵','一人放进两场比赛被拦', alertHas('不能出现在多场对阵') && dm0.p1===oP1);
openDraw(dm0); drawSel.p1=oP1; drawSel.p2=null; resetAlerts(); saveDraw();
ck('D 对阵','留空=轮空，对手自动晋级', dm0.bye===true && dm0.winner===oP1);
(function(){ const nx=db0.rounds[1][Math.floor(dm0.i/2)]; const side=(dm0.i%2===0)?'p1':'p2';
  ck('D 对阵','轮空晋级者进入第二轮', nx[side]===oP1); })();
openDraw(dm0); drawSel.p1=oP1; drawSel.p2=oP2; resetAlerts(); saveDraw();
ck('D 对阵','恢复对阵后轮空解除、胜方清空', dm0.bye===false && dm0.winner===null);
// G6：改对阵只重置本场，其他首轮比分保留
const mA=findMatch('singles',currentGroup), mB=findMatch('singles',currentGroup,x=>x!==mA);
scoreDrive(mA,'singles',currentGroup,{G:4,sets:[[4,2]]});
scoreDrive(mB,'singles',currentGroup,{G:4,sets:[[4,2]]});
const wA=mA.winner, wB=mB.winner;
openDraw(mA); resetAlerts(); saveDraw();   // 保持原对阵直接保存
ck('D 对阵','重新保存对阵清除本场旧比分', mA.winner===null && mA.sets.length===0);
ck('D 对阵','同签表其他首轮比分保留', mB.winner===wB);

// ==================== E. 比分录入与规则校验 =================
fresh();
const eKey4='U10橙球单打(不分性别)', eKey6='U12男子单打';
// —— 4 局制 ——
(function(){
  let m=findMatch('singles',eKey4); let r=scoreDrive(m,'singles',eKey4,{G:4,sets:[[4,0]]});
  ck('E 比分(4局)','4-0 通过', r.err===''&&m.winner===m.p1 && m.sets.length===1);
  m=findMatch('singles',eKey4); r=scoreDrive(m,'singles',eKey4,{G:4,sets:[[4,2]]});
  ck('E 比分(4局)','4-2 通过，记在 10-02', r.err===''&&m.winner===m.p1&&m.date==='10-02');
  m=findMatch('singles',eKey4); r=scoreDrive(m,'singles',eKey4,{G:4,sets:[[3,5]]});
  ck('E 比分(4局)','3-5（负方视角）通过，胜方正确', r.err===''&&m.winner===m.p2);
  m=findMatch('singles',eKey4); r=scoreDrive(m,'singles',eKey4,{G:4,sets:[[5,4,7,5]]});
  ck('E 比分(4局)','5-4+抢七7-5 通过并保留抢七', r.err===''&&m.sets[0].length===4&&m.sets[0][2]===7&&m.sets[0][3]===5);
  m=findMatch('singles',eKey4); r=scoreDrive(m,'singles',eKey4,{G:4,sets:[[4,3]]});
  ck('E 比分(4局)','4-3 拦截', r.err.indexOf('不符合')>=0&&m.winner===null);
  m=findMatch('singles',eKey4); r=scoreDrive(m,'singles',eKey4,{G:4,sets:[[5,4]]});
  ck('E 比分(4局)','5-4 缺抢七拦截', r.err.indexOf('请录入抢七')>=0&&m.winner===null);
  r=scoreDrive(m,'singles',eKey4,{G:4,sets:[[5,4,7,6]]});
  ck('E 比分(4局)','抢七 7-6（未净胜2）拦截', r.err.indexOf('净胜 2 分')>=0&&m.winner===null);
  r=scoreDrive(m,'singles',eKey4,{G:4,sets:[[5,4,5,7]]});
  ck('E 比分(4局)','抢七胜方与盘分不一致拦截', r.err.indexOf('不一致')>=0&&m.winner===null);
})();
// —— 6 局制 ——
(function(){
  let m=findMatch('singles',eKey6); let r=scoreDrive(m,'singles',eKey6,{G:6,sets:[[6,0]]});
  ck('E 比分(6局)','6-0 通过', r.err===''&&m.winner===m.p1);
  m=findMatch('singles',eKey6); r=scoreDrive(m,'singles',eKey6,{G:6,sets:[[4,6]]});
  ck('E 比分(6局)','4-6 通过', r.err===''&&m.winner===m.p2);
  m=findMatch('singles',eKey6); r=scoreDrive(m,'singles',eKey6,{G:6,sets:[[7,5]]});
  ck('E 比分(6局)','7-5 通过（非抢七不保留抢七字段）', r.err===''&&m.sets[0].length===2);
  m=findMatch('singles',eKey6); r=scoreDrive(m,'singles',eKey6,{G:6,sets:[[7,6,8,6]]});
  ck('E 比分(6局)','7-6+抢七8-6 通过', r.err===''&&m.winner===m.p1);
  m=findMatch('singles',eKey6); r=scoreDrive(m,'singles',eKey6,{G:6,sets:[[6,5]]});
  ck('E 比分(6局)','6-5 拦截', r.err.indexOf('不符合')>=0&&m.winner===null);
  r=scoreDrive(m,'singles',eKey6,{G:6,sets:[[5,4]]});
  ck('E 比分(6局)','5-4（6局制）拦截', r.err.indexOf('不符合')>=0&&m.winner===null);
  r=scoreDrive(m,'singles',eKey6,{G:6,sets:[[7,6]]});
  ck('E 比分(6局)','7-6 缺抢七拦截', r.err.indexOf('请录入抢七')>=0&&m.winner===null);
})();
// —— 赛制 ——
(function(){
  let m=findMatch('singles',eKey6); let r=scoreDrive(m,'singles',eKey6,{fmt:'one',G:6,sets:[[6,4],[6,3]]});
  ck('E 赛制','一盘决胜填第2盘拦截', r.err.indexOf('一盘决胜只需填写第 1 盘')>=0&&m.winner===null);
  r=scoreDrive(m,'singles',eKey6,{fmt:'three',G:6,sets:[[6,4]]});
  ck('E 赛制','三盘两胜只填1盘拦截', r.err.indexOf('至少填写前 2 盘')>=0&&m.winner===null);
  r=scoreDrive(m,'singles',eKey6,{fmt:'three',G:6,sets:[[6,4],[4,6]]});
  ck('E 赛制','1:1 不填第3盘拦截', r.err.indexOf('请补录第 3 盘')>=0&&m.winner===null);
  r=scoreDrive(m,'singles',eKey6,{fmt:'three',G:6,sets:[[6,4],[6,3],[6,2]]});
  ck('E 赛制','前两盘同人胜出却有第3盘拦截', r.err.indexOf('不应有第 3 盘')>=0&&m.winner===null);
  r=scoreDrive(m,'singles',eKey6,{fmt:'three',G:6,sets:[[6,4],[4,6],[6,2]]});
  ck('E 赛制','三盘两胜 2:1 通过', r.err===''&&m.winner===m.p1&&m.format==='three');
  r=scoreDrive(m,'singles',eKey6,{fmt:'three',G:6,sets:[[6,null],[4,6],[6,2]]});
  ck('E 赛制','单盘填写不完整拦截', r.err.indexOf('不完整')>=0);
})();
// —— 弃权 / 晋级 / 清除 ——
(function(){
  const m=findMatch('singles',eKey6);
  const r=scoreDrive(m,'singles',eKey6,{wo:true,woWinner:2});
  ck('E 弃权','一方退赛直接指定胜方', r.err===''&&m.walkover===true&&m.winner===m.p2&&m.woWinner===2);
  ck('E 弃权','弃权比分记在比赛日', m.date==='10-02');
  const nx=brackets.singles[eKey6].rounds[1][Math.floor(m.i/2)]; const side=(m.i%2===0)?'p1':'p2';
  ck('E 晋级','胜方自动进入下一轮', nx[side]===m.winner);
  const loser=(m.winner===m.p1)?m.p2:m.p1;
  ck('E 晋级','负方记入淘汰表', singlesElim[loser]==='10-02');
  openScore(m); clearScore();
  ck('E 清除','清除结果后胜方与比分清空', m.winner===null&&m.sets.length===0);
  ck('E 清除','下游轮次与淘汰记录一并清除', nx[side]===null && singlesElim[loser]===undefined);
})();
// —— 弹窗守卫 ——
(function(){
  const byeM=brackets.singles[eKey4].rounds[0].find(x=>x.bye);
  openScore(byeM);
  ck('E 守卫','轮空场次提示无需录入', document.getElementById('scoreBody').innerHTML.indexOf('轮空')>=0);
  const w0=byeM.winner; saveScore();
  ck('E 守卫','轮空场次保存为空操作', byeM.winner===w0&&byeM.sets.length===0);
  const pend=brackets.singles[eKey4].rounds[1][0];
  resetAlerts(); openScore(pend); saveScore();
  ck('E 守卫','双方未定场次拦截', document.getElementById('scoreBody').innerHTML.indexOf('尚未确定')>=0||alertHas('双方尚未确定'));
  closeScore();
})();

// ==================== F. 双线淘汰与住房资格 =================
fresh();
(function(){
  const key='U12女子单打';
  const m=brackets.singles[key].rounds[0].find(x=>!x.bye&&x.p1!=null&&x.p2!=null&&!P(x.p2).doubles);
  const loser=m.p2, winner=m.p1;
  const mate=(function(){ const r=roomOfP(loser,'10-02'); const o=occOf(r,'10-02'); return o.find(x=>x!==loser); })();
  scoreDrive(m,'singles',key,{G:6,sets:[[6,4]]});
  ck('F 淘汰','单打负方记入淘汰表（10-02）', singlesElim[loser]==='10-02');
  ck('F 淘汰','淘汰当日仍住', housedFree(loser,'10-02')===true && roomOfP(loser,'10-02')!==null);
  ck('F 淘汰','次日失去住房资格并退房', housedFree(loser,'10-03')===false && roomOfP(loser,'10-03')===null);
  ck('F 淘汰','原室友次日仍被妥善安排（同组）', mate==null || (roomOfP(mate,'10-03')!==null && occOf(roomOfP(mate,'10-03'),'10-03').every(x=>P(x).group===P(mate).group)));
})();
(function(){
  // 双线：单打输→仍住；双打也输→退房；双打淘汰作用于两名队员
  const cand=players.find(p=>p.doubles && p.doublesPartnerId && (function(){
    const r1=round1MatchOf(p.id); if(!r1||r1.m.bye||r1.m.p1==null||r1.m.p2==null) return false;
    const dk=doublesProjectOf(p); const db2=brackets.doubles[dk]; if(!db2) return false;
    const tid=Object.values(db2.entrantMap).find(e=>e.members.includes(p.id));
    if(!tid) return false;
    return db2.rounds[0].some(m=>!m.bye&&m.p1!=null&&m.p2!=null&&(m.p1===tid.id||m.p2===tid.id));
  })());
  ck('F 双线','找到单双打均非轮空的样本球员', !!cand);
  if(cand){
    const pid=cand.id, partner=cand.doublesPartnerId;
    const sKey=P(pid).project, sm=round1MatchOf(pid).m;
    const G=gameRuleForKey(sKey);
    const pidIsP1=(sm.p1===pid);
    scoreDrive(sm,'singles',sKey,{G:G,sets: pidIsP1?[[0,G]]:[[G,0]]});   // 让他输
    ck('F 双线','单打负+双打未打 → 次日仍住', housedFree(pid,'10-03')===true && roomOfP(pid,'10-03')!==null);
    const dk=doublesProjectOf(P(pid)); const db2=brackets.doubles[dk];
    const tid=Object.values(db2.entrantMap).find(e=>e.members.includes(pid)).id;
    const dm=db2.rounds[0].find(m=>!m.bye&&m.p1!=null&&m.p2!=null&&(m.p1===tid||m.p2===tid));
    const teamIsP1=(dm.p1===tid); const GD=gameRuleForKey(dk);
    scoreDrive(dm,'doubles',dk,{G:GD,sets: teamIsP1?[[0,GD]]:[[GD,0]]});   // 让他的队伍输
    ck('F 双线','双打淘汰同时作用于两名队员', doublesElim[pid]==='10-02' && doublesElim[partner]==='10-02');
    ck('F 双线','单双均出局 → 次日退房', housedFree(pid,'10-03')===false && roomOfP(pid,'10-03')===null);
    ck('F 双线','搭档仅双打出局、单打仍在 → 保留住房资格', housedFree(partner,'10-03')===true);
  }
})();

// ==================== G. 安慰赛资格 =================
fresh();
ck('G 安慰赛','首轮未打：无人有资格', consolEligibleList().length===0);
(function(){
  const key='U10橙球单打(不分性别)';
  const m1=findMatch('singles',key), m2=findMatch('singles',key,x=>x!==m1&&!P(x.p2).doubles);
  const loser1=m1.p2, winner1=m1.p1, loser2=m2.p2;
  scoreDrive(m1,'singles',key,{G:4,sets:[[4,2]]});
  ck('G 安慰赛','第一轮负方立即获得资格', consolEligible(loser1)===true);
  ck('G 安慰赛','胜方无资格', consolEligible(winner1)===false && consolHint(P(winner1)).indexOf('仅')>=0);
  const byeM=brackets.singles[key].rounds[0].find(x=>x.bye);
  ck('G 安慰赛','轮空晋级者无资格', consolEligible(byeM.winner)===false && consolHint(P(byeM.winner)).indexOf('轮空')>=0);
  const pending=players.find(p=>{ const r=round1MatchOf(p.id); return r&&!r.m.bye&&!r.m.winner; });
  ck('G 安慰赛','首轮未结束者资格待定', pending && consolEligible(pending.id)===false && consolHint(pending).indexOf('待定')>=0);
  resetAlerts(); toggleConsol(winner1,true);
  ck('G 安慰赛','无资格者报名被拦', P(winner1).consol===false && alertHas('仅限「单打第一轮失利」'));
  toggleConsol(loser1,true);
  ck('G 安慰赛','负方报名成功并进入安慰赛签表', P(loser1).consol===true && brackets.consol['U10橙球单打安慰赛'] && entrantList('consol','U10橙球单打安慰赛').some(e=>e.id===loser1));
  scoreDrive(m2,'singles',key,{G:4,sets:[[4,2]]});
  signAllConsol();
  ck('G 安慰赛','全部报名：所有有资格者入签', P(loser1).consol===true && P(loser2).consol===true);
  openScore(m1); clearScore();
  ck('G 安慰赛','撤销第一轮结果 → 资格与报名自动失效', consolEligible(loser1)===false && P(loser1).consol===false);
  ck('G 安慰赛','参加安慰赛不恢复住房资格', housedFree(loser2,'10-03')===false && P(loser2).consol===true);
})();

// ==================== H. 家长单间 =================
fresh();
toggleParent(1,true);
ck('H 家长','生成 P001 独立锁房', !!roomStates['P001'] && roomStates['P001'].type==='locked' && roomStates['P001'].occupantIds[0]===1);
ck('H 家长','家长独占 P001，离开原房', occOf('P001','10-02').join(',')==='1');
ck('H 家长','费用 +¥600（1 间夜）', (function(){ const f=calcFeeBreakdown(); return f.parentRooms===1&&f.parentDays===1&&f.parentFee===600&&f.total===600; })());
resetAlerts(); dragPid=7; dropToRoom('P001');
ck('H 家长','他人拖入 P001 被拦', alertHas('家长单间') && occOf('P001','10-02').length===1);
resetAlerts(); const h7t=players.find(p=>p.id!==1&&housedFree(p.id,'10-02')&&roomOfP(p.id,'10-02')&&roomStates[roomOfP(p.id,'10-02')]===undefined); dragPid=1; dropOnPlayer(evt(),h7t.id);
ck('H 家长','家长房里的人不能参与调换', alertHas('不能参与调换'));
toggleParent(7,true);
ck('H 家长','多名家长生成 P001/P002 顺序稳定', !!roomStates['P001'] && !!roomStates['P002']);
toggleParent(1,false); toggleParent(7,false);
ck('H 家长','取消后 P 房回收、费用归零', Object.keys(roomStates).length===0 && calcFeeBreakdown().total===0 && roomOfP(1,'10-02')!==null && roomOfP(1,'10-02')!=='P001');
// 淘汰自动取消（以比赛日为基准）
toggleParent(1,true);
singlesElim[1]='10-02'; doublesElim[1]='10-02'; buildAllAssignments();
ck('H 家长','淘汰当日仍保留家长单间', P(1).parentStay===true && occOf('P001','10-02').join(',')==='1');
setMatchDate('10-03'); buildAllAssignments();
ck('H 家长','比赛日推进次日 → 自动取消并回收 P 房', P(1).parentStay===false && !roomStates['P001']);
resetAlerts(); currentDate='10-03'; toggleParent(1,true);
ck('H 家长','已失去资格者不可再选家长单间', P(1).parentStay===false && alertHas('不能再选家长单间'));

// ==================== I. 付费续住 =================
fresh();
(function(){
  const pid=207;   // 彭梦洁（仅单打）
  const qid=players.find(p=>p.group==='U12-女'&&p.id!==207&&!p.doubles).id;
  singlesElim[pid]='10-02'; singlesElim[qid]='10-02';
  setMatchDate('10-03'); currentDate='10-03'; buildAllAssignments();
  ck('I 续住','双双淘汰后次日无房', roomOfP(pid,'10-03')===null);
  toggleRenew(pid,true);
  ck('I 续住','续住后重新有房且单人独占', occOf(roomOfP(pid,'10-03'),'10-03').join(',')===String(pid) && isPaying(pid,'10-03'));
  toggleRenew(qid,true);
  const r1=roomOfP(pid,'10-03'), r2=roomOfP(qid,'10-03');
  ck('I 续住','两名续住者各占一间（不拼房）', r1!==r2 && occOf(r1,'10-03').length===1 && occOf(r2,'10-03').length===1);
  const f=calcFeeBreakdown();
  ck('I 续住','费用 2 间 × 800 = ¥1600（淘汰日不计）', f.renewRooms===2 && f.renewDays===2 && f.renewFee===1600);
  const freeP=players.find(p=>p.group==='U12-女'&&housedFree(p.id,'10-03')&&!isPaying(p.id,'10-03'));
  resetAlerts(); dragPid=freeP.id; dropToRoom(r1);
  ck('I 续住','免费者拖入续住单间被拦', alertHas('单人独占') && occOf(r1,'10-03').length===1);
  resetAlerts(); dragPid=pid; dropOnPlayer(evt(),freeP.id);
  ck('I 续住','续住者拖向免费者被拦', alertHas('单人独占'));
  toggleRenew(pid,false);
  ck('I 续住','取消续住 → 再次退房', roomOfP(pid,'10-03')===null);
  const fp2=players.find(p=>housedFree(p.id,'10-03')&&p.id!==qid&&p.id!==freeP.id);
  const fpRoom=roomOfP(fp2.id,'10-03');
  toggleRenew(fp2.id,true);
  ck('I 续住','仍有免费资格时勾续住不重复计费、不拆房', occOf(roomOfP(fp2.id,'10-03'),'10-03').includes(fp2.id) && calcFeeBreakdown().renewFee===800);
  toggleRenew(fp2.id,false);
})();

// ==================== J. 锁定室友 =================
fresh();
(function(){
  const cross=players.find(p=>p.group==='U12-女');
  resetAlerts(); setRoommate(1,String(cross.id));
  ck('J 室友','跨组锁定被拦', P(1).roommateId===null && alertHas('只能与「同组别、同性别」的球员锁定室友'));
  setRoommate(1,'9');
  ck('J 室友','同组锁定成功（id 互指）并同房', P(1).roommateId===9 && P(9).roommateId===1 && roomOfP(1,'10-02')===roomOfP(9,'10-02'));
  globalThis.__setConfirm(true); setRoommate(7,'1');
  ck('J 室友','抢占锁定：原室友自动解锁', P(7).roommateId===1 && P(1).roommateId===7 && P(9).roommateId===null);
  setRoommate(7,'');
  ck('J 室友','解除锁定', P(7).roommateId===null && P(1).roommateId===null);
  setRoommate(1,'7');
  singlesElim[1]='10-02'; doublesElim[1]='10-02'; buildAllAssignments();
  ck('J 室友','淘汰当日锁定保留', P(1).roommateId===7 && P(7).roommateId===1);
  setMatchDate('10-03'); buildAllAssignments();
  ck('J 室友','次日自动解锁', P(1).roommateId===null && P(7).roommateId===null);
  ck('J 室友','留存者自动补同组新队友', (function(){ const r=roomOfP(7,'10-03'); return r && occOf(r,'10-03').every(x=>P(x).group==='U10-男'); })());
  resetAlerts(); currentDate='10-03'; setRoommate(1,'7');
  ck('J 室友','一方失资格后锁定被拦', P(7).roommateId===null && alertHas('已失去住房资格'));
})();

// ==================== K. 拖拽调房 / 交换 / 合并 =================
fresh();
(function(){
  const a=assignments['10-02'];
  const lone=Object.keys(a).find(r=>(a[r]||[]).length===1 && !roomStates[r] && P(a[r][0]).group==='U12-男');
  const lonePid=a[lone][0];
  const donor=Object.keys(a).find(r=>(a[r]||[]).length===2 && !roomStates[r] && P(a[r][0]).group==='U12-男');
  const mover=a[donor][0];
  globalThis.__setConfirm(false); globalThis.__setConfirmLog();
  dragPid=mover; dropToRoom(lone);
  const lg=globalThis.__getConfirmLog();
  ck('K 拖拽','拖到落单房：搬入并询问锁定室友', roomOfP(mover)===lone && occOf(lone).length===2 && lg.some(s=>s.indexOf('是否把两人锁定为室友')>=0));
  ck('K 拖拽','选「取消」：不锁定但保留同房（pin）', P(mover).roommateId===null && roomOfP(mover)===lone && manualPins['10-02'][mover]===lone);
})();
fresh();
(function(){
  const a=assignments['10-02'];
  const lone=Object.keys(a).find(r=>(a[r]||[]).length===1 && !roomStates[r] && P(a[r][0]).group==='U12-男');
  const lonePid=a[lone][0];
  const donor=Object.keys(a).find(r=>(a[r]||[]).length===2 && !roomStates[r] && P(a[r][0]).group==='U12-男');
  const mover=a[donor][0];
  globalThis.__setConfirm(true);
  dragPid=mover; dropToRoom(lone);
  ck('K 拖拽','选「确定」：两人互锁', P(mover).roommateId===lonePid && P(lonePid).roommateId===mover);
})();
fresh();
(function(){
  const a=assignments['10-02'];
  const mPid=players.find(p=>p.group==='U10-男').id;
  const fRoom=Object.keys(a).find(r=>(a[r]||[]).length===2 && !roomStates[r] && P(a[r][0]).group==='U12-女');
  const origRoom=roomOfP(mPid);
  resetAlerts(); dragPid=mPid; dropToRoom(fRoom);
  ck('K 拖拽','跨组拖拽被拦（同组同性别规则）', alertHas('同组别、同性别') && roomOfP(mPid)===origRoom);
  resetAlerts(); dragPid=mPid; dropToRoom(fRoom);
  const fullRoom=Object.keys(a).find(r=>(a[r]||[]).length===2 && !roomStates[r] && P(a[r][0]).group==='U10-男' && r!==origRoom);
  resetAlerts(); dragPid=mPid; dropToRoom(fullRoom);
  ck('K 拖拽','拖到已满房间空白处被拦', alertHas('该房间已满') && roomOfP(mPid)===origRoom);
})();
fresh();
(function(){
  const a=assignments['10-02'];
  const r1=Object.keys(a).find(r=>(a[r]||[]).length===2 && !roomStates[r] && P(a[r][0]).group==='U10-男');
  const r2=Object.keys(a).find(r=>r!==r1 && (a[r]||[]).length===2 && !roomStates[r] && P(a[r][0]).group==='U10-男');
  const A=a[r1][0], B=a[r2][0], mateA=a[r1][1], mateB=a[r2][1];
  globalThis.__setConfirm(false);
  dragPid=A; dropOnPlayer(evt(),B);
  const now=assignments['10-02'];
  ck('K 交换','满房对拖=交换：两房人员正确互换', now[r1].includes(B)&&now[r1].includes(mateA)&&now[r2].includes(A)&&now[r2].includes(mateB));
  ck('K 交换','交换不产生空房/三人间', occOf(r1).length===2 && occOf(r2).length===2);
  const pins=manualPins['10-02']||{};
  ck('K 交换','两间房全部住户被 pin（防并房缺陷）', [A,B,mateA,mateB].every(x=>pins[x]!==undefined));
  ck('K 交换','交换不建立室友锁定', P(A).roommateId===null && P(B).roommateId===null);
})();
fresh();
(function(){
  const a=assignments['10-02'];
  const r1=Object.keys(a).find(r=>(a[r]||[]).length===2 && !roomStates[r] && P(a[r][0]).group==='U10-男');
  const r2=Object.keys(a).find(r=>(a[r]||[]).length===2 && !roomStates[r] && P(a[r][0]).group==='U12-男');
  const A=a[r1][0], B=a[r2][0];
  resetAlerts(); dragPid=A; dropOnPlayer(evt(),B);
  ck('K 交换','跨组交换被拦', alertHas('同组别、同性别') && roomOfP(A)===r1 && roomOfP(B)===r2);
})();
(function(){
  const p1=players.find(p=>p.group==='U12-男').id, p2=players.find(p=>p.group==='U12-男'&&p.id!==p1).id;
  const res={}; rooms.forEach(r=>res[r.id]=[]);
  res['R001']=[p1]; res['R002']=[p2];
  consolidateSingles(res,'10-02');
  ck('K 合并','同组两名落单者自动并房', res['R001'].length===2 && res['R002'].length===0);
})();
fresh();
(function(){
  addRoom();
  const newR=rooms[rooms.length-1].id;
  ck('K 空房','添加房间生效且初始为空', rooms.length===131 && occOf(newR,'10-02').length===0);
  const a=assignments['10-02'];
  const lone=Object.keys(a).find(r=>(a[r]||[]).length===1 && !roomStates[r]);
  const lonePid=a[lone][0];
  globalThis.__setConfirm(false);
  dragPid=lonePid; dropToRoom(newR);
  ck('K 空房','唯一落单者拖入空房可保留（无第二落单可并）', occOf(newR).join(',')===String(lonePid));
})();

// ==================== L. 按日生成 / 历史冻结 =================
fresh();
finishDay();
ck('L 日期','结束 10-02：冻结+比赛日推进', frozenDays.has('10-02') && finalizedDays.has('10-02') && currentMatchDate()==='10-03');
ck('L 日期','10-04 仍未生成', !dayReady('10-04'));
finishDay();
ck('L 日期','结束 10-03：生成 10-04 住宿', dayReady('10-04') && !!assignments['10-04'] && currentMatchDate()==='10-04');
const snap02=JSON.stringify(assignments['10-02']);
toggleParent(1,true); buildAllAssignments();
ck('L 冻结','冻结日分配不被后续重算改写', JSON.stringify(assignments['10-02'])===snap02);
ck('L 冻结','新变化体现在未冻结日', occOf('P001','10-04').join(',')==='1');
currentDate='10-02'; resetAlerts(); autoAssignToday();
ck('L 冻结','冻结日「重跑今日拼房」被阻止', alertHas('已锁定'));
currentDate='10-04';
(function(){ const a=assignments['10-04'];
  const lone=Object.keys(a).find(r=>(a[r]||[]).length===1 && !roomStates[r]);
  if(lone){ const g=P(a[lone][0]).group; const donor=Object.keys(a).find(r=>(a[r]||[]).length===2 && !roomStates[r] && P(a[r][0]).group===g);
    if(donor){ globalThis.__setConfirm(false); dragPid=a[donor][0]; dropToRoom(lone); } }
})();
ck('L 重跑','调房产生本日手工 pin', !!(manualPins['10-04'] && Object.keys(manualPins['10-04']).length>0));
globalThis.__setConfirm(true); autoAssignToday();
ck('L 重跑','重跑今日拼房清除手工 pin', !manualPins['10-04'] || Object.keys(manualPins['10-04']).length===0);
unfreezeDay('10-02');
ck('L 解冻','解除锁定后 10-02 可重算（家长房生效）', !frozenDays.has('10-02') && occOf('P001','10-02').join(',')==='1');
fresh();
currentDate='10-04'; finalizePrevAndBuild();
ck('L 推进','住宿页推进同样冻结前一日并同步比赛日', finalizedDays.has('10-03') && frozenDays.has('10-03') && currentMatchDate()==='10-04' && !!assignments['10-04']);
fresh();
for(let i=0;i<5;i++) finishDay();
ck('L 推进','连推 5 天：10-02~10-07 全部生成', DATES.every(d=>dayReady(d)&&!!assignments[d]));
ck('L 推进','前 6 天全部冻结，比赛日=10-07', ['10-02','10-03','10-04','10-05','10-06'].every(d=>frozenDays.has(d)) && currentMatchDate()==='10-07');
finishDay();
ck('L 推进','最后一天结束不越界、不报错', currentMatchDate()==='10-07' && frozenDays.has('10-07'));
fresh();
setMatchDate('10-07');
ck('L 日期','比赛日钳制在已生成住宿范围内', currentMatchDate()==='10-03');

// ==================== M. 添加 / 删除选手 =================
fresh();
setV('add_name',''); setV('add_gender','男'); setV('add_project','U10橙球单打(不分性别)'); setV('add_id',''); setV('add_phone','');
saveNewPlayer();
ck('M 添加','姓名为空被拦', document.getElementById('add_err').textContent.indexOf('请填写姓名')>=0);
setV('add_name','测试甲'); setV('add_id', P(1).idNumber);
saveNewPlayer();
ck('M 添加','重复身份证被拦', document.getElementById('add_err').textContent.indexOf('已存在')>=0);
setV('add_id','TEST9990001'); setV('add_phone','13800000000');
resetAlerts(); saveNewPlayer();
ck('M 添加','添加成功并提示', players.length===258 && alertHas('已添加选手：测试甲'));
ck('M 添加','新选手进入签表与住宿', entrantList('singles','U10橙球单打(不分性别)').length===45 && roomOfP(258,'10-02')!==null);
ck('M 添加','组内奇数 → 自动新增房间（130→131）', rooms.length===131);
globalThis.__setConfirm(false); deletePlayer(258);
ck('M 删除','未确认不删除', players.length===258);
globalThis.__setConfirm(true); deletePlayer(258);
ck('M 删除','确认后删除，名单签表同步', players.length===257 && entrantList('singles','U10橙球单打(不分性别)').length===44 && !getPlayer(258));
fresh();
deletePlayer(1);
ck('M 删除','删除后搭档关系双向解除', P(7).doublesPartner===null && P(7).doublesPartnerId===null);
ck('M 删除','住宿与签表不再含被删者', roomOfP(1,'10-02')===null && !entrantList('singles','U10橙球单打(不分性别)').some(e=>e.id===1));

// ==================== N. 持久化与备份 =================
fresh();
toggleParent(1,true); setRoommate(7,'9');
(function(){ const key='U12男子单打'; const m=findMatch('singles',key); scoreDrive(m,'singles',key,{G:6,sets:[[6,4]]}); })();
finishDay();
const s1=snapshot(); delete s1.savedAt;
applyState(JSON.parse(JSON.stringify(s1)));
const s2=snapshot(); delete s2.savedAt;
ck('N 持久化','快照往返恢复完全一致', JSON.stringify(s1)===JSON.stringify(s2));
ck('N 持久化','恢复后比分/标记/锁定都在', P(7).roommateId===9 && P(1).parentStay===true && Object.keys(singlesElim).length===1);
render();
ck('N 持久化','渲染后自动写盘', (localStorage.getItem(LS_KEY)||'').indexOf('"players"')>=0);
players=[]; brackets={singles:{},doubles:{},consol:{}};
ck('N 持久化','loadState 从快照恢复', loadState()===true && players.length===257 && Object.keys(brackets.singles).length===5);
globalThis.__setConfirm(true); resetAllData();
ck('N 持久化','清空数据后快照被清除', players.length===0 && localStorage.getItem(LS_KEY)===null);
localStorage.setItem(LS_KEY,'not-json'); ck('N 持久化','损坏快照被拒', loadState()===false);
localStorage.setItem(LS_KEY,'{"v":1,"players":[]}'); ck('N 持久化','空名单快照被拒', loadState()===false);
localStorage.removeItem(LS_KEY);
fresh();
(function(){ const s=snapshot(); delete s.matchDate; s.finalized=['10-02','10-03'];
  applyState(s); ck('N 兼容','旧快照无 matchDate → 按已结束日推断', currentMatchDate()==='10-04'); })();
(function(){ applyState({ v:1, players:[
    {id:901,name:'测试甲',gender:'男',ageGroup:'U10',group:'U10-男',project:'U10橙球单打(不分性别)',specialPartner:'测试乙'},
    {id:902,name:'测试乙',gender:'男',ageGroup:'U10',group:'U10-男',project:'U10橙球单打(不分性别)',specialPartner:'测试甲'} ],
    rooms:[],roomStates:{},assignments:{},singlesElim:{},doublesElim:{},renew:[],finalized:[],frozen:[],pins:{},brackets:{},currentDate:'10-02' });
  ck('N 兼容','旧版 specialPartner(姓名) 自动迁移为 roommateId', P(901).roommateId===902 && P(902).roommateId===901 && P(901).specialPartner===undefined); })();
fresh();
const snapForImport=JSON.stringify(snapshot());
globalThis.__text='not a json'; resetAlerts(); importProgress({target:{files:[{}],value:''}});
ck('N 备份','非法备份文件被拒', alertHas('导入进度失败'));
globalThis.__text=snapForImport; globalThis.__setConfirm(true); resetAlerts(); importProgress({target:{files:[{}],value:''}});
ck('N 备份','合法备份恢复成功', alertHas('已恢复进度') && players.length===257);

// ==================== O. CSV 导出 =================
ck('O CSV','公式注入防护（= + - @ 加前缀）', (function(){ const Q=String.fromCharCode(39);
  return csvCell('=1+1')==='"'+Q+'=1+1"' && csvCell('-5')==='"'+Q+'-5"' && csvCell('+x')==='"'+Q+'+x"' && csvCell('@x')==='"'+Q+'@x"'; })());
ck('O CSV','引号加倍转义', csvCell('a"b')==='"a""b"');
fresh();
toggleParent(1,true);
globalThis.__blobs.length=0; exportCSV();
const csv1=globalThis.__blobs[globalThis.__blobs.length-1].parts[0];
ck('O CSV','含 BOM 与完整表头', csv1.charCodeAt(0)===0xFEFF && csv1.indexOf('房间号,球员1,组别1,性别1,身份证1,电话1,球员2')>=0);
ck('O CSV','行数=房间数+表头', csv1.trim().split('\\n').length===rooms.length+1);
ck('O CSV','状态列含 家长单间/落单/正常', csv1.indexOf('家长单间')>=0 && csv1.indexOf('落单')>=0 && csv1.indexOf('正常')>=0);
singlesElim[207]='10-02'; setMatchDate('10-03'); currentDate='10-03'; buildAllAssignments(); toggleRenew(207,true);
globalThis.__blobs.length=0; exportCSV();
ck('O CSV','状态列含 付费续住', globalThis.__blobs[globalThis.__blobs.length-1].parts[0].indexOf('付费续住')>=0);
currentDate='10-06'; resetAlerts(); exportCSV();
ck('O CSV','待生成日期导出被拦', alertHas('本日住宿尚未生成'));

// ==================== P. 重名与隐私 =================
fresh();
ck('P 重名','同组别重名判定（王梓萱×2）', dupInGroup(P(46))===true && dupInGroup(P(48))===true);
ck('P 重名','跨组别重名不判定（张伟×2）', dupInGroup(P(109))===false && dupInGroup(P(144))===false);
ck('P 隐私','非同组重名默认掩码 ••••', tailHtml(P(109)).indexOf('••••')>=0);
ck('P 隐私','同组重名直接显示后四位', tailHtml(P(46)).indexOf(P(46).idNumber.slice(-4))>=0 && tailHtml(P(46)).indexOf('••••')<0);
resetAlerts(); setPartner(144,'张伟');
ck('P 重名','按姓名选搭档解析到跨项目者被拦', alertHas('同一双打项目'));
resetAlerts(); setPartner(109,'不存在的人');
ck('P 重名','找不到搭档被拦', alertHas('找不到搭档'));
resetAlerts(); setPartner(109,'109');
ck('P 重名','不能选自己作搭档', alertHas('不能选择自己'));
resetAlerts(); setPartner(109,'121');
ck('P 重名','按 id 精确选定搭档', P(109).doublesPartnerId===121 && P(121).doublesPartnerId===109 && doublesIssue(P(109))==='' && doublesIssue(P(121))==='');
ck('P 重名','搭档下拉以 id 取值并标注已有搭档', (function(){ const h=partnerOptionsHtml(P(137),''); return h.indexOf('value="121"')>=0 && h.indexOf('已有搭档')>=0; })());
setRoommate(46,'48');
ck('P 重名','同组同名者按 id 互锁不串人', P(46).roommateId===48 && P(48).roommateId===46);

// ==================== Q. 完整赛事模拟（64 签打到底） =================
fresh();
(function(){
  const key='U10绿球单打(不分性别)';
  const gb=brackets.singles[key];
  ck('Q 模拟','64 签 6 轮', gb.size===64 && gb.rounds.length===6);
  for(let r=0;r<gb.rounds.length;r++){
    gb.rounds[r].forEach(m=>{ if(m.bye||m.p1==null||m.p2==null||m.winner) return;
      scoreDrive(m,'singles',key,{G:4,sets:[[4,2]]}); });
  }
  const finalM=gb.rounds[5][0];
  const champ=finalM.winner;
  const runner=(champ===finalM.p1)?finalM.p2:finalM.p1;
  ck('Q 模拟','全部 63 场都有胜方', gb.rounds.every(rd=>rd.every(m=>m.winner!=null)));
  ck('Q 模拟','产生 63 名淘汰者', Object.keys(singlesElim).length===63);
  ck('Q 模拟','冠军全程在赛（含决赛日）', champ!=null && singlesElim[champ]===undefined && housedFree(champ,'10-07')===true);
  ck('Q 模拟','亚军记入淘汰表', singlesElim[runner]!=null);
  ck('Q 模拟','安慰赛资格=32 名首轮负者', consolEligibleList().length===32);
  signAllConsol();
  const cb=brackets.consol['U10绿球单打安慰赛'];
  ck('Q 模拟','安慰赛签表 32 人/32 签', cb && entrantList('consol','U10绿球单打安慰赛').length===32 && cb.size===32);
  const cm=findMatch('consol','U10绿球单打安慰赛');
  if(cm){ scoreDrive(cm,'consol','U10绿球单打安慰赛',{G:4,sets:[[4,1]]});
    ck('Q 模拟','安慰赛可正常录比分晋级', cm.winner===cm.p1); }
  else ck('Q 模拟','安慰赛可正常录比分晋级', false);
})();

// ==================== R. 工具函数 =================
ck('R 函数','validSet 6 局合法域', [0,1,2,3,4].every(l=>validSet(6,l,6)) && validSet(7,5,6) && validSet(7,6,6) && validSet(5,7,6));
ck('R 函数','validSet 6 局非法域', !validSet(6,5,6) && !validSet(5,4,6) && !validSet(8,6,6) && !validSet(6,6,6) && !validSet(3,3,6));
ck('R 函数','validSet 4 局合法域', [0,1,2].every(l=>validSet(4,l,4)) && validSet(5,3,4) && validSet(5,4,4));
ck('R 函数','validSet 4 局非法域', !validSet(4,3,4) && !validSet(5,2,4) && !validSet(6,4,4));
ck('R 函数','isTiebreakSet 判定', isTiebreakSet(7,6,6) && isTiebreakSet(6,7,6) && isTiebreakSet(5,4,4) && !isTiebreakSet(7,5,6) && !isTiebreakSet(4,4,4));
ck('R 函数','nextPow2', nextPow2(44)===64 && nextPow2(64)===64 && nextPow2(2)===2 && nextPow2(33)===64);
ck('R 函数','seedOrder 覆盖 1..64 不重复', (function(){ const o=seedOrder(64); return o.length===64 && new Set(o).size===64 && Math.min.apply(null,o)===1 && Math.max.apply(null,o)===64; })());
ck('R 函数','计分局数按项目判定', gameRuleForKey('U10橙球单打(不分性别)')===4 && gameRuleForKey('U10绿球双打(不分性别)')===4 && gameRuleForKey('U10标球单打(不分性别)')===6 && gameRuleForKey('U12女子单打')===6);
ck('R 函数','项目名解析', (function(){ const a=parseProjectName('U10橙球单打(不分性别)'); const b=parseProjectName('U12女子双打'); const c=parseProjectName('U10标球单打安慰赛(不分性别)');
  return a.ball==='橙球'&&a.age==='U10'&&!a.doubles&&!c.doubles&&b.gender==='女'&&b.doubles&&c.consol&&c.ball==='标球'; })());
ck('R 函数','esc 转义', esc('<a>&"')==='&lt;a&gt;&amp;&quot;');
ck('R 函数','房间号修改与回落', (function(){ renameRoom('R001','8001'); const ok1=rooms.find(r=>r.id==='R001').label==='8001';
  renameRoom('R001','   '); const ok2=rooms.find(r=>r.id==='R001').label==='R001'; return ok1&&ok2; })());
ck('R 函数','打印入口不报错', (function(){ try{ printAssign(); return true; }catch(e){ return false; } })());

// ==================== T. 双打标记与签表合并（mergeResults） =================
fresh();
(function(){
  const key='U10橙球双打(不分性别)';
  const dm=findMatch('doubles',key);
  scoreDrive(dm,'doubles',key,{G:4,sets:[[4,2]]});
  const w0=dm.winner;
  const n0=entrantList('doubles','U12女子双打').length;
  toggleDoubles(207,true);
  ck('T 双打','新增双打报名后签表+1 队', entrantList('doubles','U12女子双打').length===n0+1);
  const dm2=brackets.doubles[key].rounds[0][dm.i];
  ck('T 双打','重建签表后已录比分保留（按对阵对迁移）', dm2.winner===w0 && dm2.sets.length===1);
  toggleDoubles(207,false);
  ck('T 双打','取消双打后签表还原', entrantList('doubles','U12女子双打').length===n0 && P(207).doubles===false);
  singlesElim[207]='10-02'; setMatchDate('10-03'); currentDate='10-03'; buildAllAssignments();
  resetAlerts(); toggleDoubles(207,true);
  ck('T 双打','已失资格者不可新增双打', P(207).doubles===false && alertHas('已失去住房资格'));
})();

globalThis.__RES=RES;
`;

try {
  const fn = new Function('XLSX','FileReader','document','alert','confirm','window','setInterval','clearInterval','URL','Blob','localStorage','alerts',
    code + test + '; return globalThis.__RES;');
  const RES = fn(XLSX,
    function(){ this.readAsArrayBuffer = function(){ this.onload({ target:{ result:new Uint8Array(globalThis.__fileBuf) } }); };
      this.readAsText = function(){ this.onload({ target:{ result: String(globalThis.__text||'') } }); }; },
    global.document, global.alert, global.confirm, global.window, ()=>0, ()=>{}, URL, global.Blob, global.localStorage, alerts);

  let pass=0, fail=0, curSec='';
  const fails=[];
  RES.forEach(([sec,name,v])=>{
    if(sec!==curSec){ console.log('\n【'+sec+'】'); curSec=sec; }
    const ok=v===true; ok?pass++:fail++;
    if(!ok) fails.push(sec+' | '+name);
    console.log('   '+(ok?'✓':'✗')+' '+name);
  });
  console.log('\n========================================');
  console.log('  总计 '+(pass+fail)+' 项：通过 '+pass+' / 失败 '+fail);
  console.log('========================================');
  if(fail){ console.log('\n失败项：'); fails.forEach(f=>console.log('  ✗ '+f)); process.exitCode=1; }
} catch(e){
  console.log('✗ 运行错误:', e.message);
  console.log(e.stack.split('\n').slice(0,10).join('\n'));
  process.exit(1);
}
