// 双打导入与项目归属测试：构造含双打名单的合成 Excel，验证自动组队
const fs = require('fs');
const assert = require('node:assert/strict');
const { XLSX, readApp, readTestData } = require('./_helpers');

const html = readApp();
const code = html.match(/<script>([\s\S]*?)<\/script>/g).map(s=>s.slice(8,-9)).reduce((a,b)=>a.length>=b.length?a:b,'');

const HDR = ['项目名称','队伍名','姓名','证件号','生日','电话','性别','城市','服装尺码','推荐单位','接收方式','报名时间','支付时间'];
function row(proj, team, name, id, g) { return [proj, team, name, id, '2016-05-01', '13000000000', g, '', '', '', '', '', '']; }

const wb = XLSX.utils.book_new();
// 单打：4 名 U10 橙球（2男2女）
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
  ['2026中国小网球城市之星挑战赛全国年度总决赛（CTS2000/CTJ-A1000） U10橙球单打(不分性别)'],
  HDR,
  row('U10橙球单打(不分性别)','','张三','111111111111111101','男'),
  row('U10橙球单打(不分性别)','','李四','111111111111111102','男'),
  row('U10橙球单打(不分性别)','','王五','111111111111111103','女'),
  row('U10橙球单打(不分性别)','','赵六','111111111111111104','女'),
]), 'U10橙球单打(不分性别)');
// 单打：2 名 U10 绿球
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
  ['2026中国小网球城市之星挑战赛全国年度总决赛（CTS2000/CTJ-A1000） U10绿球单打(不分性别)'],
  HDR,
  row('U10绿球单打(不分性别)','','钱七','111111111111111201','男'),
  row('U10绿球单打(不分性别)','','孙八','111111111111111202','男'),
]), 'U10绿球单打(不分性别)');
// 双打：橙球 1 队（张三+李四）
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
  ['2026中国小网球城市之星挑战赛全国年度总决赛（CTS2000/CTJ-A1000） U10橙球双打(不分性别)'],
  HDR,
  row('U10橙球双打(不分性别)','橙A队','张三','111111111111111101','男'),
  row('U10橙球双打(不分性别)','橙A队','李四','111111111111111102','男'),
]), 'U10橙球双打(不分性别)');
// 双打：橙球 1 队（王五+赵六）
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
  ['2026中国小网球城市之星挑战赛全国年度总决赛（CTS2000/CTJ-A1000） U10橙球双打(不分性别)'],
  HDR,
  row('U10橙球双打(不分性别)','橙B队','王五','111111111111111103','女'),
  row('U10橙球双打(不分性别)','橙B队','赵六','111111111111111104','女'),
]), 'U10橙球双打(不分性别) 备份');
// 安慰赛：橙球 1 人
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
  ['2026中国小网球城市之星挑战赛全国年度总决赛（CTS2000/CTJ-A1000） U10橙球单打安慰赛'],
  HDR,
  row('U10橙球单打安慰赛','','钱七','111111111111111201','男'),
]), 'U10橙球单打安慰赛');

const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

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
R.singlesKeys = drawKeysFor('singles');
R.doublesKeys = drawKeysFor('doubles');
R.consolKeys = drawKeysFor('consol');
R.doublesTeams = {};
R.doublesKeys.forEach(k=>{ R.doublesTeams[k] = entrantList('doubles',k).map(t=>t.name); });
R.consolEntrants = {};
R.consolKeys.forEach(k=>{ R.consolEntrants[k] = entrantList('consol',k).map(e=>e.name); });
// 双打搭档是否正确互设
const zs = players.find(p=>p.name==='张三'), ls = players.find(p=>p.name==='李四');
R.partnerOK = (zs && ls && zs.doublesPartner==='李四' && ls.doublesPartner==='张三' && zs.doubles && ls.doubles);
// 双打项目归属
R.zsProj = zs ? doublesProjectOf(zs) : '';
R.qianProj = (players.find(p=>p.name==='钱七')||{}).project;
R.qianDoublesProj = doublesProjectOf(players.find(p=>p.name==='钱七'));
// 手动配对：从标记弹窗逻辑模拟——橙球选手的候选搭档应只含橙球选手
const candidatesFor = (p)=>players.filter(x=>x.id!==p.id && doublesProjectOf(x)===doublesProjectOf(p)).map(x=>x.name);
R.candForZhangSan = candidatesFor(zs);       // 应只有李四、王五、赵六（同橙球项目）
R.candForQianQi = candidatesFor(players.find(p=>p.name==='钱七')); // 应只有孙八
// 手动配对后重新组队
setPartner(players.find(p=>p.name==='王五').id, '赵六');
R.teamsAfterManual = entrantList('doubles','U10橙球双打(不分性别)').map(t=>t.name);
globalThis.__t = R;
`;

try {
  const fn = new Function('XLSX','FileReader','document','alert','confirm','window','setInterval','clearInterval','URL','Blob',
    code + test + '; return globalThis.__t;');
  const R = fn(
    XLSX,
    function(){ this.readAsArrayBuffer = function(){ this.onload({ target: { result: new Uint8Array(buf) } }); }; },
    global.document, global.alert, ()=>true, { print:()=>{}, scrollBy:()=>{} }, ()=>0, ()=>{}, URL, global.Blob || function(){}
  );
  console.log('导入提示:', alerts[alerts.length-1].split('\n').map(s=>s.trim()).filter(Boolean).join(' / '));
  console.log('总人数:', R.total);
  console.log('单打项目:', JSON.stringify(R.singlesKeys));
  console.log('双打项目:', JSON.stringify(R.doublesKeys));
  console.log('安慰赛项目:', JSON.stringify(R.consolKeys));
  console.log('各双打项目队伍:', JSON.stringify(R.doublesTeams));
  console.log('安慰赛参赛:', JSON.stringify(R.consolEntrants));
  console.log('搭档互设:', R.partnerOK ? 'OK' : 'FAIL');
  console.log('张三双打项目:', R.zsProj);
  console.log('钱七 单打项目:', R.qianProj, '| 推导双打项目:', R.qianDoublesProj);
  console.log('张三的候选搭档:', JSON.stringify(R.candForZhangSan));
  console.log('钱七的候选搭档:', JSON.stringify(R.candForQianQi));
  console.log('手动配对后橙球双打队伍:', JSON.stringify(R.teamsAfterManual));
  assert.equal(R.total, 6);
  assert.deepEqual(R.singlesKeys, ['U10橙球单打(不分性别)', 'U10绿球单打(不分性别)']);
  assert.deepEqual(R.doublesKeys, ['U10橙球双打(不分性别)']);
  assert.equal(R.partnerOK, true);
  assert.equal(R.zsProj, 'U10橙球双打(不分性别)');
  assert.equal(R.qianDoublesProj, 'U10绿球双打(不分性别)');
  assert.deepEqual(R.candForZhangSan, ['李四', '王五', '赵六']);
  assert.deepEqual(R.candForQianQi, ['孙八']);
  assert.deepEqual(R.teamsAfterManual, ['张三/李四', '王五/赵六']);
  assert.ok(Object.values(R.consolEntrants).every(entries=>entries.length===0));
  console.log('\n===== 通过 10 / 失败 0 =====');
} catch (e) {
  console.error('✗ 错误或断言失败:', e.message);
  console.error(e.stack.split('\n').slice(0, 6).join('\n'));
  process.exitCode=1;
}
