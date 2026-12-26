// 用看板真实的导入逻辑跑「test-data/synthetic-players.xlsx」
const fs = require('fs');
const assert = require('node:assert/strict');
const { XLSX, readApp, readTestData } = require('./_helpers');

const html = readApp();
const code = html.match(/<script>([\s\S]*?)<\/script>/g).map(s=>s.slice(8,-9)).reduce((a,b)=>a.length>=b.length?a:b,'');
const buf = readTestData();

const elements = {};
function makeEl(id) {
  return { id, innerHTML:'', textContent:'', className:'', style:{}, value:'', checked:false, dataset:{},
    onclick:null, appendChild(){}, setAttribute(){}, querySelectorAll:()=>[],
    classList:{ add(){}, remove(){}, toggle(){}, contains(){return false} }, closest:()=>null };
}
global.document = {
  getElementById:(id)=>{ if(!elements[id]) elements[id]=makeEl(id); return elements[id]; },
  createElement:()=>makeEl(''), body:makeEl('body'), addEventListener:()=>{}
};
const alerts = [];
global.alert = (s)=>{ alerts.push(s); };
globalThis.__appSync = true;

const test = `
const R = {};
handleImport({ target: { files: [{}] } });
R.total = players.length;
const g = {}; players.forEach(p=>{ g[p.group]=(g[p.group]||0)+1; });
R.groups = g;
const ball = {}; players.forEach(p=>{ const k=p.ballType||'(无)'; ball[k]=(ball[k]||0)+1; });
R.ball = ball;
R.singlesKeys = drawKeysFor('singles');
R.singlesCnt = R.singlesKeys.map(k=>entrantList('singles',k).length);
R.rule = R.singlesKeys.map(k=>k+'→'+gameRuleForKey(k));
R.byes = R.singlesKeys.map(k=>{ const b=brackets.singles[k]; return k+'='+(b?b.size+'签/'+b.rounds[0].filter(m=>m.bye).length+'轮空':'无'); });
R.doublesKeys = drawKeysFor('doubles');
R.doublesTeams = R.doublesKeys.map(k=>{
  const ts = computeDoublesTeams(k);
  return k+'：'+ts.map(t=>{ const a=getPlayer(t.p1), b=t.p2?getPlayer(t.p2):null; return (a?a.name:'')+'/'+(b?b.name:'待定'); }).join(' + ');
});
R.consolKeys = drawKeysFor('consol');
R.consolCnt = R.consolKeys.map(k=>entrantList('consol',k).length);
R.doublesPersons = players.filter(p=>p.doubles).length;
R.consolPersons = players.filter(p=>p.consol).length;
R.dupNames = (()=>{ const c={}; players.forEach(p=>c[p.name]=(c[p.name]||0)+1); return Object.keys(c).filter(n=>c[n]>1); })();
R.blankGender = players.filter(p=>!p.gender).map(p=>p.name+'→'+p.group);
R.rooms = rooms.length;
R.dayReady = DATES.map(d=>d+'='+(dayReady(d)?'就绪':'待生成')).join(' ');
// 首日住宿不变量
const a = assignments['10-02'];
let occ=0, dup=0, cross=0; const seen=new Set();
rooms.forEach(r=>{ (a[r.id]||[]).forEach(pid=>{ if(seen.has(pid))dup++; seen.add(pid); occ++; }); });
rooms.forEach(r=>{ const o=a[r.id]||[]; if(o.length===2 && roomStates[r.id]?.type!=='locked'){ const x=getPlayer(o[0]),y=getPlayer(o[1]); if(x.group!==y.group)cross++; } });
R.occ=occ; R.dup=dup; R.cross=cross;
R.singlesKeys.forEach(k=>{ const b=brackets.singles[k]; if(!b)return; const ids=[]; b.rounds[0].forEach(m=>{ if(m.p1!=null)ids.push(m.p1); if(m.p2!=null)ids.push(m.p2); }); const u=new Set(ids); if(ids.length!==u.size||ids.length!==entrantList('singles',k).length) R.integrityFail=(R.integrityFail||[]).concat(k); });
globalThis.__t = R;
`;

try {
  const fn = new Function('XLSX','FileReader','document','alert','confirm','window','setInterval','clearInterval','URL','Blob',
    code + test + '; return globalThis.__t;');
  const R = fn(
    XLSX,
    function(){ this.readAsArrayBuffer = function(){ this.onload({ target: { result: new Uint8Array(buf) } }); }; },
    global.document, global.alert, ()=>true,
    { print:()=>{}, scrollBy:()=>{} }, ()=>0, ()=>{}, URL, global.Blob || function(){}
  );
  console.log('===== 导入提示 =====');
  console.log(alerts[alerts.length-1]);
  console.log('\n===== 解析结果 =====');
  console.log('球员总数:', R.total);
  console.log('住宿分组:', JSON.stringify(R.groups));
  console.log('球种分布:', JSON.stringify(R.ball));
  console.log('单打签表:', R.singlesKeys.length, '个');
  R.singlesKeys.forEach((k,i)=>console.log('   -', k, '人数='+R.singlesCnt[i], R.byes[i], R.rule[i]+'局'));
  console.log('双打签表:', R.doublesKeys.length, '个');
  R.doublesTeams.forEach(s=>console.log('   -', s));
  console.log('安慰赛签表:', R.consolKeys.length, '个 →', R.consolKeys.join(' / '), '| 人数', R.consolCnt.join('/'));
  console.log('双打报名人次:', R.doublesPersons, '| 安慰赛报名人次:', R.consolPersons);
  console.log('重名:', JSON.stringify(R.dupNames));
  console.log('性别为空:', JSON.stringify(R.blankGender));
  console.log('房间数:', R.rooms);
  console.log('日期就绪:', R.dayReady);
  console.log('首日入住:', R.occ, '人 | 重复:', R.dup, '| 跨组配对:', R.cross);
  console.log('签表完整性异常:', R.integrityFail ? JSON.stringify(R.integrityFail) : '无');
  assert.equal(R.total, 257);
  assert.deepEqual(R.groups, { 'U10-男': 96, 'U10-女': 47, 'U12-男': 63, 'U12-女': 51 });
  assert.deepEqual(R.singlesCnt, [44, 64, 35, 63, 51]);
  assert.equal(R.doublesPersons, 192);
  assert.equal(R.consolPersons, 0);
  assert.equal(R.rooms, 130);
  assert.equal(R.occ, 257);
  assert.equal(R.dup, 0);
  assert.equal(R.cross, 0);
  assert.equal(R.integrityFail, undefined);
  console.log('\n===== 通过 10 / 失败 0 =====');
} catch (e) {
  console.error('✗ 错误或断言失败:', e.message);
  console.error(e.stack.split('\n').slice(0, 8).join('\n'));
  process.exitCode=1;
}
