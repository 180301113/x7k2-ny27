#!/usr/bin/env node
/*
 * 把个人化的祝福文字加密成 js/private.enc.js
 * —— 仓库里只有密文；密钥放在分享链接的 ?k= 参数里，只有拿到链接的页面能解密显示。
 *
 * 用法（Node 18+，无需安装依赖）：
 *   node tools/encrypt.mjs --new-key
 *       生成一个随机密钥（16 位）。
 *
 *   node tools/encrypt.mjs --payload private-payload.json --key <密钥> [--out js/private.enc.js] [--iter 120000]
 *       把 payload.json 加密写入 js/private.enc.js。
 *
 * payload JSON 示例（只写想覆盖的字段即可）：
 *   {
 *     "to": "小满",
 *     "from": "阿哲",
 *     "message": ["第一行", "第二行"],
 *     "heartFirework": true
 *   }
 *
 * 注意：payload.json 和密钥都属于私密信息，不要提交到仓库。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';

const args = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(argv[i]);
  if (!m) continue;
  if (m[2] !== undefined) args[m[1]] = m[2];
  else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) args[m[1]] = argv[++i];
  else args[m[1]] = '1';
}

const ALPHA = '23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
function newKey(len = 16) {
  const rnd = crypto.getRandomValues(new Uint8Array(len));
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHA[rnd[i] % ALPHA.length];
  return s;
}

if (args['new-key'] && !args.payload) {
  console.log(newKey());
  process.exit(0);
}
if (!args.payload || !args.key) {
  console.error('用法:');
  console.error('  node tools/encrypt.mjs --new-key');
  console.error('  node tools/encrypt.mjs --payload <payload.json> --key <密钥> [--out js/private.enc.js] [--iter 120000]');
  process.exit(1);
}

const payload = JSON.parse(readFileSync(args.payload, 'utf8'));
const iter = Number(args.iter || 120000);
const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const enc = new TextEncoder();
const base = await crypto.subtle.importKey('raw', enc.encode(args.key), 'PBKDF2', false, ['deriveKey']);
const aes = await crypto.subtle.deriveKey(
  { name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
  base,
  { name: 'AES-GCM', length: 256 },
  false,
  ['encrypt']
);
const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, enc.encode(JSON.stringify(payload))));
const b64 = (u8) => Buffer.from(u8).toString('base64');
const out = args.out || 'js/private.enc.js';
const js = `/* 加密后的个人祝福数据（由 tools/encrypt.mjs 生成；不含明文，密钥只在分享链接的 ?k= 参数里）。 */
window.NY_PRIVATE = {
  v: 1,
  iter: ${iter},
  salt: ${JSON.stringify(b64(salt))},
  iv: ${JSON.stringify(b64(iv))},
  data: ${JSON.stringify(b64(ct))}
};
`;
writeFileSync(out, js);
console.log('已写入', out, '（密文', ct.length, '字节）');
console.log('分享链接格式: <页面地址>/?k=' + encodeURIComponent(args.key));
