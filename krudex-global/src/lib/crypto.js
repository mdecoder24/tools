import { bytesToB64, b64ToBytes } from './util.js';

const enc = new TextEncoder();
const MAGIC = enc.encode('KGENC1');
const ITER = 600000;

async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Format: "KGENC1" | salt(16) | iv(12) | AES-256-GCM ciphertext+tag. Key: PBKDF2-SHA256, 600k iterations. */
export async function encryptBytes(data, password) {
  if (!password) throw new Error('Enter a password.');
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deriveKey(password, salt), data));
  const out = new Uint8Array(MAGIC.length + 28 + ct.length);
  out.set(MAGIC); out.set(salt, 6); out.set(iv, 22); out.set(ct, 34);
  return out;
}
export async function decryptBytes(buf, password) {
  const b = new Uint8Array(buf);
  if (b.length < 34 || new TextDecoder().decode(b.slice(0, 6)) !== 'KGENC1') throw new Error('This was not encrypted with Dropkit by Krudex’s Encrypt tools.');
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(22, 34) }, await deriveKey(password, b.slice(6, 22)), b.slice(34))); }
  catch { throw new Error('Wrong password, or the data was modified.'); }
}
export const encryptText = async (t, pw) => bytesToB64(await encryptBytes(enc.encode(t), pw));
export const decryptText = async (s, pw) => new TextDecoder().decode(await decryptBytes(b64ToBytes(s.trim()), pw));

/* ---------- key pairs ---------- */
export const pem = (label, buf) => `-----BEGIN ${label}-----\n${bytesToB64(buf).match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;
const u32 = (n) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const cat = (...a) => { const out = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let o = 0; a.forEach((x) => { out.set(x, o); o += x.length; }); return out; };
const sshStr = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; return cat(u32(b.length), b); };
const mpint = (b) => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; b = b.slice(i); return sshStr(b[0] & 0x80 ? cat(new Uint8Array([0]), b) : b); };

export async function generateKeyPair(type, bits = 2048, comment = '') {
  let algo;
  if (type === 'ed25519') algo = { name: 'Ed25519' };
  else if (type === 'ecdsa') algo = { name: 'ECDSA', namedCurve: 'P-256' };
  else algo = { name: 'RSASSA-PKCS1-v1_5', modulusLength: +bits, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
  let kp;
  try { kp = await crypto.subtle.generateKey(algo, true, ['sign', 'verify']); }
  catch { throw new Error(`This browser can’t generate ${type} keys. Try a recent Chrome, Edge, Firefox or Safari.`); }
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', kp.publicKey));
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
  const jwkPub = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const jwkPriv = await crypto.subtle.exportKey('jwk', kp.privateKey);
  let blob, sshName;
  if (type === 'ed25519') {
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
    sshName = 'ssh-ed25519'; blob = cat(sshStr(sshName), sshStr(raw));
  } else if (type === 'ecdsa') {
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
    sshName = 'ecdsa-sha2-nistp256'; blob = cat(sshStr(sshName), sshStr('nistp256'), sshStr(raw));
  } else {
    sshName = 'ssh-rsa'; blob = cat(sshStr(sshName), mpint(b64ToBytes(jwkPub.e)), mpint(b64ToBytes(jwkPub.n)));
  }
  const sshPub = `${sshName} ${bytesToB64(blob)}${comment ? ' ' + comment : ''}`;
  const fp = 'SHA256:' + bytesToB64(await crypto.subtle.digest('SHA-256', blob)).replace(/=+$/, '');
  let sshPriv = pem('PRIVATE KEY', pkcs8);
  if (type === 'ed25519') {
    const seed = pkcs8.slice(pkcs8.length - 32);
    const pub = blob.slice(blob.length - 32);
    const check = crypto.getRandomValues(new Uint8Array(4));
    let priv = cat(check, check, sshStr('ssh-ed25519'), sshStr(pub), sshStr(cat(seed, pub)), sshStr(comment));
    const pad = []; for (let i = 1; (priv.length + pad.length) % 8; i++) pad.push(i);
    priv = cat(priv, new Uint8Array(pad));
    const body = cat(enc.encode('openssh-key-v1\0'), sshStr('none'), sshStr('none'), sshStr(''), u32(1), sshStr(blob), sshStr(priv));
    sshPriv = `-----BEGIN OPENSSH PRIVATE KEY-----\n${bytesToB64(body).match(/.{1,70}/g).join('\n')}\n-----END OPENSSH PRIVATE KEY-----\n`;
  }
  return { spkiPem: pem('PUBLIC KEY', spki), pkcs8Pem: pem('PRIVATE KEY', pkcs8), jwkPub, jwkPriv, sshPub, sshPriv, fingerprint: fp };
}
