'use strict';
/**
 * v15 视觉验证：在真实看板上验证两项改动
 *   ① 球员浮层在屏幕下方时能完整显示（并截图）
 *   ② 双打三人队：给第一个选同队第二人后，第二行变为「已解决」提示（并截图）
 * 只用于验证与文档，不参与打包。
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const SHOTS = path.join(ROOT, 'shots');
const DATA = path.join(ROOT, '..', 'test-data', 'synthetic-players.xlsx');

app.setPath('userData', path.join(os.tmpdir(), 'tennis-v15check'));
const guard = setTimeout(() => { console.error('[v15] 超时'); process.exit(3); }, 90000);
guard.unref && guard.unref();

let win = null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const js = code => win.webContents.executeJavaScript(`(async () => { ${code} })()`);

app.whenReady().then(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  win = new BrowserWindow({
    width: 1580, height: 900, useContentSize: true, show: true,
    backgroundColor: '#f5f6f8', webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await sleep(900);
  await js(`window.alert=function(){}; window.confirm=function(){return true;}; return true;`);

  const b64 = fs.readFileSync(DATA).toString('base64');
  await js(`
    const bin=atob(${JSON.stringify(b64)});
    const arr=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
    handleImport({ target:{ files:[new File([arr],'名单.xlsx')], value:'' } });
    return true;
  `);
  await sleep(2200);
  await js(`closeGenderModal(); closeDoublesModal(); switchView('housing'); render(); return true;`);
  await sleep(500);

  /* ---------- ① 浮层贴近屏幕底部 ---------- */
  const pop = await js(`
    // 把靠后的一个球员名框滚到视口底部，模拟「名框位于整个画面下方」的场景
    const boxes=[...document.querySelectorAll('.player')];
    if(!boxes.length) return { found:false, why:'页面上没有球员名框' };
    const el=boxes[Math.min(26, boxes.length-1)];
    el.scrollIntoView({ block:'end' });
    await new Promise(r=>setTimeout(r,200));
    const b=el.getBoundingClientRect();
    openPlayerPop(Number(el.dataset.pid), { clientX: b.left+40, clientY: b.bottom-4, type:'click' });
    await new Promise(r=>setTimeout(r,260));
    const pp=document.getElementById('playerPop');
    const r=pp.getBoundingClientRect();
    return { found:true, pid:Number(el.dataset.pid), boxBottom:Math.round(b.bottom),
      popTop:Math.round(r.top), popBottom:Math.round(r.bottom), popH:Math.round(r.height),
      vh:window.innerHeight, scrollH:pp.scrollHeight, clientH:pp.clientHeight,
      cssMaxH:getComputedStyle(pp).maxHeight, overflowY:getComputedStyle(pp).overflowY,
      scrollable: pp.scrollHeight>pp.clientHeight };
  `);
  console.log('① 浮层位置：', JSON.stringify(pop));
  const popOk = pop.found && pop.popBottom <= pop.vh && pop.popTop >= 0;
  console.log('   底边是否越出视口：', popOk ? '否 ✓' : '是 ✗');
  console.log('   max-height / overflow-y：', pop.cssMaxH, '/', pop.overflowY, '| 可滚动:', pop.scrollable);
  const img1 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(SHOTS, '_v15-浮层贴边.png'), img1.toPNG());

  /* ---------- ② 双打三人队 ---------- */
  const dbl = await js(`
    closePlayerPop();
    const three = players.filter(p=>p.dblTeam && teamSizeOf(p)===3);
    if(three.length<3) return { found:false, teams:[...new Set(players.filter(p=>p.dblTeam).map(p=>p.dblTeam))].slice(0,5) };
    openDoublesModal();
    const p0=three[0], p1=three[1];
    stagePartner(p0.id, String(p1.id));
    await new Promise(r=>setTimeout(r,200));
    const html=document.getElementById('doublesList').innerHTML;
    return { found:true, team:p0.dblTeam, names:three.map(x=>x.name).join('、'),
      first:p0.name, second:p1.name,
      count:document.getElementById('doublesCount').textContent,
      solvedRows:(html.match(/mark-row solved/g)||[]).length,
      hasHint:/不需要再选搭档/.test(html) };
  `);
  console.log('② 双打三人队：', JSON.stringify(dbl));
  await sleep(400);
  const img2 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(SHOTS, '_v15-双打三人队.png'), img2.toPNG());

  const pass = popOk && dbl.found && dbl.solvedRows === 1 && dbl.hasHint;
  console.log(pass ? '\n===== v15 视觉验证通过 =====' : '\n===== v15 视觉验证失败 =====');
  win.destroy();
  app.exit(pass ? 0 : 1);
});
