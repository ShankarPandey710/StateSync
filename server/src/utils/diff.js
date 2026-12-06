// Flat-path diffing used for Differential Sync and 3-way merge.
// This file is identical on the client (client/src/lib/diff.js) and the server.
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const BAD = new Set(['__proto__', 'constructor', 'prototype']);
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj || {})) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (isObj(v) && Object.keys(v).length) flatten(v, p, out);
    else out[p] = v;
  }
  return out;
}

export function setPath(obj, path, value) {
  const keys = path.split('.');
  if (keys.some((k) => BAD.has(k))) throw Object.assign(new Error('Invalid path'), { status: 400 });
  let cur = obj;
  for (const k of keys.slice(0, -1)) {
    if (!isObj(cur[k])) cur[k] = {};
    cur = cur[k];
  }
  cur[keys[keys.length - 1]] = value;
}

export function unflatten(flat) {
  const out = {};
  for (const p of Object.keys(flat).sort()) setPath(out, p, flat[p]);
  return out;
}

/** Changes needed to turn `base` into `next`: { set: {path: value}, del: [path] } */
export function diff(base, next) {
  const a = flatten(base), b = flatten(next);
  const set = {}, del = [];
  for (const k of Object.keys(b)) if (!(k in a) || !same(a[k], b[k])) set[k] = b[k];
  for (const k of Object.keys(a)) if (!(k in b)) del.push(k);
  return { set, del };
}

export const isEmptyPatch = (p) => !Object.keys(p.set).length && !p.del.length;
export const equal = (a, b) => isEmptyPatch(diff(a, b));

export function applyPatch(base, patch) {
  const flat = flatten(base);
  Object.assign(flat, patch.set);
  patch.del.forEach((k) => delete flat[k]);
  return unflatten(flat);
}

/** Field-level 3-way merge. Fields changed on only one side merge automatically. */
export function threeWay(base, local, server) {
  const B = flatten(base), L = flatten(local), S = flatten(server);
  const merged = {}, conflicts = [];
  for (const k of new Set([...Object.keys(B), ...Object.keys(L), ...Object.keys(S)])) {
    const localChanged = !same(B[k], L[k]);
    const serverChanged = !same(B[k], S[k]);
    let v;
    if (localChanged && serverChanged && !same(L[k], S[k])) { conflicts.push(k); v = S[k]; }
    else v = localChanged ? L[k] : S[k];
    if (v !== undefined) merged[k] = v;
  }
  return { merged: unflatten(merged), conflicts };
}
