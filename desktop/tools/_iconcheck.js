const fs = require('fs');
const path = require('path');

const BUILD = path.join(__dirname, '..', 'build');

function pngSize(buf, off) {
  // PNG 签名 8 字节 + IHDR 长度4+类型4，宽高各 4 字节大端
  if (buf.readUInt32BE(off) !== 0x89504e47) return null;
  return { w: buf.readUInt32BE(off + 16), h: buf.readUInt32BE(off + 20) };
}

console.log('=== build/icon-*.png 实际像素 ===');
fs.readdirSync(BUILD).filter(f => /^icon-\d+\.png$/.test(f)).forEach(f => {
  const b = fs.readFileSync(path.join(BUILD, f));
  const s = pngSize(b, 0);
  console.log('  ' + f.padEnd(20), s ? s.w + 'x' + s.h : '(不是PNG)', (b.length / 1024).toFixed(1) + ' KB');
});

console.log('\n=== build/icon.ico 目录表 ===');
const ico = fs.readFileSync(path.join(BUILD, 'icon.ico'));
console.log('  保留字段', ico.readUInt16LE(0), '| 类型', ico.readUInt16LE(2), '(1=图标)', '| 条目数', ico.readUInt16LE(4));
const n = ico.readUInt16LE(4);
console.log('  声明尺寸      实际尺寸    数据长度    偏移      偏移处内容');
for (let i = 0; i < n; i++) {
  const o = 6 + i * 16;
  const dw = ico.readUInt8(o) || 256;
  const dh = ico.readUInt8(o + 1) || 256;
  const len = ico.readUInt32LE(o + 8);
  const off = ico.readUInt32LE(o + 12);
  const real = off + 24 <= ico.length ? pngSize(ico, off) : null;
  const flag = (real && (real.w !== dw || real.h !== dh)) ? '  ← 尺寸不符！' : '';
  console.log('  ' + (dw + 'x' + dh).padEnd(12) +
    (real ? real.w + 'x' + real.h : '?').padEnd(12) +
    String(len).padEnd(11) + String(off).padEnd(10) +
    (real ? 'PNG' : '非PNG') + flag);
}
console.log('  文件总长', ico.length);

// 最后一个条目结束位置是否正好等于文件长度
const last = 6 + (n - 1) * 16;
const end = ico.readUInt32LE(last + 12) + ico.readUInt32LE(last + 8);
console.log('  最后一条数据结束于', end, end === ico.length ? '✓ 无冗余' : '✗ 与文件长度不符');
