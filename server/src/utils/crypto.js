import crypto from 'crypto';
import zlib from 'zlib';

// Smart State Compression (gzip) + Secure State Encryption (AES-256-GCM) for history snapshots.
const key = () => Buffer.from(process.env.ENCRYPTION_KEY, 'hex');

export function pack(obj) {
  const gz = zlib.gzipSync(JSON.stringify(obj));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([cipher.update(gz), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]);
}

export function unpack(buf) {
  const b = Buffer.from(buf);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  decipher.setAuthTag(b.subarray(12, 28));
  const gz = Buffer.concat([decipher.update(b.subarray(28)), decipher.final()]);
  return JSON.parse(zlib.gunzipSync(gz).toString());
}
