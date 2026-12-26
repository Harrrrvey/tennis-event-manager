'use strict';
/**
 * 打交付包：把「安装程序 + 图文使用说明 + 安装说明.txt」压成一个 zip，方便直接发给使用者。
 *
 * 为什么自己写 ZIP：本机没有 zip 命令行，也不给项目引入打包依赖。
 * 自写的好处是能完全控制文件名编码 —— 统一写 UTF-8 并置 EFS 标志位（bit 11），
 * 中文文件名在任何系统、任何解压工具下都不会乱码。
 * 已装好的 NSIS 安装包本身是 LZMA 压过的，再 deflate 也几乎不缩，直接 store（不解压）反而更快。
 *
 * 运行： node tools/make-package-zip.js
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');         // desktop/
const WS = path.join(ROOT, '..');                // 工作区根目录
const VERSION = require(path.join(ROOT, 'package.json')).version;

const ITEMS = [
  {
    file: path.join(ROOT, 'dist', `网球赛事住宿分配系统_安装程序_v${VERSION}.exe`),
    name: `网球赛事住宿分配系统_安装程序_v${VERSION}.exe`
  },
  {
    file: path.join(WS, '网球赛事住宿分配系统_使用说明.pdf'),
    name: '网球赛事住宿分配系统_使用说明.pdf'
  },
  {
    file: path.join(WS, 'docs', 'INSTALLATION.txt'),
    name: '请先读我_安装说明.txt'
  }
];

const OUT = path.join(WS, `网球赛事住宿分配系统_v${VERSION}_交付包.zip`);

/* ---------------- CRC32 ---------------- */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

/* ---------------- DOS 时间 ---------------- */
function dosDateTime(d) {
  const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
  const date = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
  return { time, date };
}

/* ---------------- 主流程 ---------------- */
const missing = ITEMS.filter(it => !fs.existsSync(it.file));
if (missing.length) {
  console.error('[zip] 缺少文件：\n  ' + missing.map(m => m.file).join('\n  '));
  process.exit(1);
}

const fd = fs.openSync(OUT, 'w');
const central = [];
let offset = 0;

for (const it of ITEMS) {
  const raw = fs.readFileSync(it.file);
  const stat = fs.statSync(it.file);
  // 安装包已是压缩过的二进制，store 即可；小文件 deflate
  const useDeflate = raw.length < 8 * 1024 * 1024;
  const data = useDeflate ? zlib.deflateRawSync(raw, { level: 9 }) : raw;
  const method = useDeflate ? 8 : 0;
  const crc = crc32(raw);
  const nameBuf = Buffer.from(it.name, 'utf8');
  const { time, date } = dosDateTime(stat.mtime);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);        // version needed
  local.writeUInt16LE(0x0800, 6);    // flags: UTF-8 文件名
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(time, 10);
  local.writeUInt16LE(date, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(raw.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);

  fs.writeSync(fd, local);
  fs.writeSync(fd, nameBuf);
  fs.writeSync(fd, data);

  central.push({ nameBuf, method, time, date, crc, csize: data.length, usize: raw.length, offset });
  offset += local.length + nameBuf.length + data.length;

  console.log('  + ' + it.name + '  ' + (raw.length / 1048576).toFixed(1) + ' MB' +
    (useDeflate ? '（deflate）' : '（原样存储）'));
}

const cdStart = offset;
for (const e of central) {
  const h = Buffer.alloc(46);
  h.writeUInt32LE(0x02014b50, 0);
  h.writeUInt16LE(20, 4);          // version made by
  h.writeUInt16LE(20, 6);          // version needed
  h.writeUInt16LE(0x0800, 8);      // flags: UTF-8
  h.writeUInt16LE(e.method, 10);
  h.writeUInt16LE(e.time, 12);
  h.writeUInt16LE(e.date, 14);
  h.writeUInt32LE(e.crc, 16);
  h.writeUInt32LE(e.csize, 20);
  h.writeUInt32LE(e.usize, 24);
  h.writeUInt16LE(e.nameBuf.length, 28);
  h.writeUInt16LE(0, 30);          // extra len
  h.writeUInt16LE(0, 32);          // comment len
  h.writeUInt16LE(0, 34);          // disk start
  h.writeUInt16LE(0, 36);          // internal attrs
  h.writeUInt32LE(0, 38);          // external attrs
  h.writeUInt32LE(e.offset, 42);
  fs.writeSync(fd, h);
  fs.writeSync(fd, e.nameBuf);
  offset += h.length + e.nameBuf.length;
}

const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(0, 4);
end.writeUInt16LE(0, 6);
end.writeUInt16LE(central.length, 8);
end.writeUInt16LE(central.length, 10);
end.writeUInt32LE(offset - cdStart, 12);
end.writeUInt32LE(cdStart, 16);
end.writeUInt16LE(0, 20);
fs.writeSync(fd, end);
fs.closeSync(fd);

const size = fs.statSync(OUT).size;
console.log('\n[zip] 已生成 ' + OUT);
console.log('[zip] 大小 ' + (size / 1048576).toFixed(1) + ' MB');
