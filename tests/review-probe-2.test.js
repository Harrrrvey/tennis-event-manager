// 补充探针：完整模拟 dropToRoom 拖拽路径，验证续住者与免费球员同房
const fs = require('fs');
const assert = require('node:assert/strict');
const { XLSX, readApp, readTestData } = require('./_helpers');
const html = readApp();
const code = html.match(/<script>([\s\S]*?)<\/script>/g).map(s=>s.slice(8,-9)).reduce((a,b)=>a.length>=b.length?a:b,'');

const store = {};
const localStorageStub = { getItem:k=>store[k]||null, setItem:(k,v)=>{store[k]=String(v);}, removeItem:k=>{delete store[k];} };
const elements = {};
function makeEl(id){ return { id, innerHTML:'', textContent:'', className:'', style:{}, value:'', checked:false, dataset:{},
  onclick:null, appendChild(){}, setAttribute(){}, querySelectorAll:()=>[],
  classList:{ add(){}, remove(){}, toggle(){}, contains(){return false} }, closest:()=>null }; }
const documentStub = { getElementById:(id)=>{ if(!elements[id]) elements[id]=makeEl(id); return elements[id]; },
  createElement:()=>makeEl(''), body:makeEl('body'), addEventListener:()=>{}, querySelectorAll:()=>[] };

const test = `
globalThis.__appSync = true;
globalThis.alert = alert;
globalThis.confirm = confirm;
const R={};
loadDemoData();          // 看板已改为「初始无数据」，探针显式载入演示数据作为基线
const roomOf2=(pid,asg)=>{ let r=null; Object.keys(asg||{}).forEach(k=>{ if((asg[k]||[]).includes(pid)) r=k; }); return r; };

// 场景：10-03 打完（finalized），10-04 就绪；X 于 10-03 淘汰并续住 → 10-04 应独占单间
// 再淘汰一名同组球员 Y（不续住）→ 10-04 其原室友 G 落单
singlesElim={}; renewPlayers=new Set(); manualPins={}; frozenDays=new Set();
finalizedDays=new Set(); buildAllBrackets(); buildAllAssignments();
const gm=players.filter(p=>p.group==='U10-男' && !p.parentStay && !p.doubles).sort((a,b)=>a.id-b.id);
const X=gm[0], F=gm[1], Y=gm[2], Y2=gm[3];
singlesElim[X.id]='10-03';
renewPlayers.add(X.id);
// Y、Y2 在 10-03 淘汰、不续住 → 10-04 退房；同组免费池变奇数 → 有落单者 G
singlesElim[Y.id]='10-03';
singlesElim[Y2.id]='10-03';
finalizedDays.add('10-03');
buildAllAssignments();           // 10-04 就绪，X 应独占单间
currentDate='10-04';
const a4=assignments['10-04'];
R.X_before = roomOf2(X.id,a4)+' 内容 '+JSON.stringify(a4[roomOf2(X.id,a4)]);
R.Y_before = roomOf2(Y.id,a4);
// 找一名 10-04 落单的免费者 G（Y 的前室友）
let G=null;
Object.keys(a4).forEach(r=>{ const o=a4[r]||[]; if(!G && o.length===1 && !roomStates[r]?.type && housedFree(o[0],'10-04')) G=getPlayer(o[0]); });
R.G_found = G ? (G.name+' 在 '+roomOf2(G.id,a4)) : '未找到落单者';
if(G){
  // 完整模拟拖拽 X 到落单球员 G 身上（dropOnPlayer 搬入分支）：G 房有空位 → X 搬入 + setRoommates + recordPins
  const fakeEvt = { preventDefault(){}, stopPropagation(){}, currentTarget:{ classList:{ remove(){} } } };
  dragPid = X.id;
  dropOnPlayer(fakeEvt, G.id);
  dragPid = null;
  const a4b=assignments['10-04'];
  const xRoom=roomOf2(X.id,a4b);
  R.X_after = xRoom+' 内容 '+JSON.stringify(a4b[xRoom]||[]);
  R.mixed = (xRoom!=null && (a4b[xRoom]||[]).length===2 && a4b[xRoom].includes(X.id));
  R.roommateLinked = (X.roommateId===G.id || G.roommateId===X.id);
  const fee=calcFeeBreakdown();
  R.fee = '家长'+fee.parentFee+' + 续住'+fee.renewFee+'（续住间夜='+fee.renewDays+'）';
}else{
  R.X_after='(无落单G，跳过)'; R.mixed=false; R.roommateLinked=false; R.fee='(跳过)';
}
globalThis.__t=R;
`;

try{
  const fn = new Function('XLSX','FileReader','document','alert','confirm','window','setInterval','clearInterval','URL','Blob','localStorage','setTimeout',
    code + test + '; return globalThis.__t;');
  const R = fn({}, function(){}, documentStub, (s)=>{}, ()=>true, { print(){}, scrollBy(){} }, ()=>0, ()=>{}, URL, function(){}, localStorageStub, (f)=>{try{f();}catch(e){}});
  console.log('拖拽前 X（续住者）:', R.X_before, '| Y（已退房者）10-04 房:', R.Y_before);
  console.log('落单免费者 G:', R.G_found);
  console.log('拖拽后 X:', R.X_after);
  console.log('X 与免费者混住同一间?', R.mixed ? '→ ❌ 是（违反「续住者独占单间」）' : '→ 否');
  console.log('两人被自动锁定室友?', R.roommateLinked ? '是' : '否');
  console.log('当前费用口径:', R.fee);
  assert.notEqual(R.G_found, '未找到落单者');
  assert.equal(R.Y_before, null);
  assert.equal(R.mixed, false, '续住者不得与免费球员混住');
  assert.equal(R.roommateLinked, false, '拦截后不得建立室友关系');
  assert.match(R.fee, /续住800/);
  console.log('\n===== 通过 5 / 失败 0 =====');
}catch(e){
  console.error('✗ 探针错误或断言失败:', e.message);
  console.error(e.stack.split('\n').slice(0,8).join('\n'));
  process.exitCode=1;
}
