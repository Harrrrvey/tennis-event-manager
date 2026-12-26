// 本轮验证：双打待处理「确定」按钮 + 搭档按 id 精确选择（重名也可解决）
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
const btnCount=(htmlStr)=> (String(htmlStr).match(/确定<\\/button>/g)||[]).length;
const disBtnCount=(htmlStr)=> (String(htmlStr).match(/确定<\\/button>/g)||[]).length;

handleImport({target:{files:[{}]}});
R.total=players.length;
R.issuesAfterImport=players.filter(p=>doublesIssue(p)).length;

// ---------- A. 弹窗结构与「确定」按钮 ----------
openDoublesModal();
const wrap=document.getElementById('doublesList');
const htmlA=String(wrap.innerHTML);
R.hasConfirmBtns = btnCount(htmlA)===R.issuesAfterImport && R.issuesAfterImport>0;
R.allDisabledAtFirst = (String(htmlA).match(/<button class="btn btn-sm" disabled/g)||[]).length===R.issuesAfterImport;
R.applyAllDisabled = document.getElementById('doublesApplyAll').disabled===true;
R.countText = document.getElementById('doublesCount').textContent;

// ---------- B. 暂存选择 → 确定应用 ----------
// 找一个「尚未选择搭档」的球员
const lone=players.find(p=>p.doubles && !p.doublesPartner && !p.doublesPartnerId);
R.loneFound = !!lone;
if(lone){
  const cand=players.find(x=>x.id!==lone.id && doublesProjectOf(x)===doublesProjectOf(lone));
  stagePartner(lone.id, cand.id);
  R.stagedStored = String(draftPartners[String(lone.id)])===String(cand.id);
  R.stagedRowDirty = String(document.getElementById('doublesList').innerHTML).indexOf('mark-row dirty')>=0;
  R.stagedHintShown = String(document.getElementById('doublesList').innerHTML).indexOf('点击「确定」应用')>=0;
  R.applyAllEnabled = document.getElementById('doublesApplyAll').disabled===false;
  R.applyAllLabel = document.getElementById('doublesApplyAll').textContent;
  // 该行确定按钮应已启用
  const rowHtml=String(document.getElementById('doublesList').innerHTML);
  R.rowBtnEnabled = rowHtml.indexOf('btn btn-sm btn-primary" onclick="applyDoublesRow('+lone.id+')"')>=0;
  // 点确定
  const ok=applyDoublesRow(lone.id);
  R.applyResolved = ok===true;
  R.issueGone = doublesIssue(getPlayer(lone.id))==='';
  R.partnerLinked = getPlayer(lone.id).doublesPartnerId===cand.id && getPlayer(lone.id).doublesPartner===cand.name;
  R.mutualLinked = cand.doublesPartnerId===lone.id;
  R.draftCleared = !Object.prototype.hasOwnProperty.call(draftPartners,String(lone.id));
}
// 未选择就点「确定」→ 提示
alerts.length=0;
const anyP=players.find(p=>doublesIssue(p));
if(anyP){ applyDoublesRow(anyP.id); R.confirmWithoutPickAlerts = alerts.some(s=>s.indexOf('请先在上方')>=0); }
else R.confirmWithoutPickAlerts=true;
// 无草稿点「全部确定」→ 提示
alerts.length=0; applyAllDoubles();
R.applyAllNoDraftAlerts = alerts.some(s=>s.indexOf('尚未选择任何搭档')>=0);

// ---------- C. 重名歧义（新逻辑可用 pid 精确解决） ----------
// 取「同名且同组别」的一组（测试数据里是 王梓萱 ×2，同在 U10-女）
const nameGroups={};
players.forEach(p=>{ (nameGroups[p.name]=nameGroups[p.name]||[]).push(p); });
const dupName=Object.keys(nameGroups).find(n=>nameGroups[n].length>1 && nameGroups[n].every(p=>p.group===nameGroups[n][0].group));
const twins=dupName?nameGroups[dupName]:[];
R.dupName = dupName||'';
R.twinGroupSame = twins.length>1;
if(twins.length>1){
  // 找一个同项目、且不是这两位同名者的第三人做 A
  const proj=doublesProjectOf(twins[0]);
  const A=players.find(p=>p.doubles && doublesProjectOf(p)===proj && p.id!==twins[0].id && p.id!==twins[1].id);
  R.hasCandidateA = !!A;
  if(A){
    A.doubles=true; A.doublesPartner=dupName; A.doublesPartnerId=null;   // 只有姓名 → 歧义
    R.ambiguousIssue = doublesIssue(A).indexOf('重名')>=0;
    // 旧行为：按姓名设置会被拒绝
    alerts.length=0; setPartner(A.id, dupName);
    R.nameSetRejected = alerts.some(s=>s.indexOf('重名')>=0||s.indexOf('无法确定')>=0||s.indexOf('位「')>=0);
    // 新行为：按 pid 精确选择 → 弹窗内「确定」即可解决
    stagePartner(A.id, twins[1].id);
    const ok2=applyDoublesRow(A.id);
    R.byPidResolved = ok2===true && doublesIssue(getPlayer(A.id))==='';
    R.byPidStored = getPlayer(A.id).doublesPartnerId===twins[1].id;
    R.byPidMutual = twins[1].doublesPartnerId===A.id;
  }
}

// ---------- D. 下拉取值是「球员 id」（重名可区分） ----------
const anyDoubles=players.find(p=>p.doubles && doublesIssue(p)==='');
if(anyDoubles){
  const mate0=players.find(x=>x.id!==anyDoubles.id && doublesProjectOf(x)===doublesProjectOf(anyDoubles));
  R.optValuesAreIds = !!mate0 && String(partnerOptionsHtml(anyDoubles)).indexOf('value="'+mate0.id+'"')>=0;
}
// 清除搭档：选空 + 确定 → 双向清空
const pre=players.find(p=>p.doubles && p.doublesPartnerId!=null);
if(pre){
  const ex=pre.doublesPartnerId, exP=getPlayer(ex);
  stagePartner(pre.id,'');
  applyDoublesRow(pre.id);
  R.clearWorks = (pre.doublesPartner===null && pre.doublesPartnerId===null && exP.doublesPartnerId===null && exP.doublesPartner===null);
}

// ---------- E. 全部确定 ----------
openDoublesModal();
const rest=players.filter(p=>doublesIssue(p));
const beforeN=rest.length;
rest.forEach(p=>{
  const mate=players.find(x=>x.id!==p.id && doublesProjectOf(x)===doublesProjectOf(p) && !partnerPlayerOf(x))
          || players.find(x=>x.id!==p.id && doublesProjectOf(x)===doublesProjectOf(p));
  if(mate) draftPartners[String(p.id)]=String(mate.id);
});
R.stagedAll = Object.keys(draftPartners).length === beforeN && beforeN>0;
alerts.length=0;
let ranOk=true;
try{ applyAllDoubles(); }catch(e){ ranOk=false; }
const afterN=players.filter(p=>doublesIssue(p)).length;
R.applyAllRan = ranOk;
R.applyAllProgressed = afterN < beforeN || afterN===0;
R.applyAllClosesWhenDone = afterN===0 ? (document.getElementById('doublesModal').classList.contains('show')===false) : true;
R.applyAllReported = alerts.length>0;
closeDoublesModal();
R.draftResetOnClose = Object.keys(draftPartners).length===0;

// ---------- F. 组队正确性（同一双打项目） ----------
let teamBad=0;
Object.keys(brackets.doubles).forEach(k=>{
  brackets.doubles[k].rounds[0].forEach(m=>{
    [m.p1,m.p2].forEach(tid=>{
      if(tid==null||m.bye) return;
      const e=brackets.doubles[k].entrantMap[tid];
      if(!e||!e.members) return;
      const a=getPlayer(e.members[0]), b=e.members[1]!=null?getPlayer(e.members[1]):null;
      if(b && doublesProjectOf(a)!==doublesProjectOf(b)) teamBad++;
    });
  });
});
R.teamsAllSameProject = teamBad===0;

globalThis.__t=R;
`;

try {
  const fn = new Function('XLSX','FileReader','document','alert','confirm','window','setInterval','clearInterval','URL','Blob','localStorage','alerts',
    code + test + '; return globalThis.__t;');
  const R = fn(XLSX,
    function(){ this.readAsArrayBuffer = function(){ this.onload({ target:{ result:new Uint8Array(buf) } }); }; },
    global.document, global.alert, global.confirm, global.window, ()=>0, ()=>{}, URL, global.Blob || function(){}, global.localStorage, alerts);

  const rows = [
    ['A 弹窗有「确定」按钮', [
      ['每行都有「确定」按钮', R.hasConfirmBtns],
      ['未选择时按钮为禁用态', R.allDisabledAtFirst],
      ['底部「全部确定」初始禁用', R.applyAllDisabled],
      ['显示待处理数量：'+String(R.countText||''), String(R.countText||'').indexOf('待处理')>=0],
    ]],
    ['B 选择→确定 应用', [
      ['找到「尚未选择搭档」的球员', R.loneFound],
      ['选择被暂存', R.stagedStored],
      ['该行标红（dirty）', R.stagedRowDirty],
      ['显示「点击确定应用」提示', R.stagedHintShown],
      ['该行「确定」变为可点', R.rowBtnEnabled],
      ['底部「全部确定」启用并计数', R.applyAllEnabled && String(R.applyAllLabel||'').indexOf('全部确定(1)')>=0],
      ['点「确定」后问题消除', R.applyResolved && R.issueGone],
      ['搭档双向绑定（含 id）', R.partnerLinked && R.mutualLinked],
      ['暂存被清除', R.draftCleared],
      ['未选择就点确定 → 提示', R.confirmWithoutPickAlerts],
      ['无草稿点「全部确定」→ 提示', R.applyAllNoDraftAlerts],
    ]],
    ['C 重名歧义可解决', [
      ['存在同组别同名球员（'+String(R.dupName||'')+'×2）', R.twinGroupSame],
      ['找到可测试的第三名球员', R.hasCandidateA],
      ['仅按姓名 → 报「重名」', R.ambiguousIssue],
      ['仅按姓名设置 → 被拒绝', R.nameSetRejected],
      ['按下拉选具体球员 + 确定 → 解决', R.byPidResolved],
      ['id 正确写入', R.byPidStored && R.byPidMutual],
    ]],
    ['D 下拉/清除', [
      ['下拉取值是球员 id', R.optValuesAreIds],
      ['选空 + 确定 → 双向解除', R.clearWorks],
    ]],
    ['E 全部确定 / 关闭', [
      ['全部行都能暂存选择', R.stagedAll],
      ['「全部确定」执行无异常', R.applyAllRan],
      ['处理后待处理数下降', R.applyAllProgressed],
      ['全部解决后自动关闭弹窗', R.applyAllClosesWhenDone],
      ['有结果反馈提示', R.applyAllReported],
      ['关闭后清空暂存', R.draftResetOnClose],
    ]],
    ['F 组队不变量', [
      ['所有双打队伍同属一个双打项目', R.teamsAllSameProject],
    ]],
  ];
  let pass=0, fail=0;
  rows.forEach(([t,items])=>{
    console.log('\n【'+t+'】');
    items.forEach(([n,v])=>{ const ok=v===true; console.log('   '+(ok?'✓':'✗')+' '+n); ok?pass++:fail++; });
  });
  console.log('\n===== 通过 '+pass+' / 失败 '+fail+' =====');
  console.log('（导入后双打待处理项：'+R.issuesAfterImport+'，总人数：'+R.total+'）');
} catch(e){
  console.log('✗ 运行错误:', e.message);
  console.log(e.stack.split('\n').slice(0,8).join('\n'));
  process.exit(1);
}
