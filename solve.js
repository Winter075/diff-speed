// Exact makefun-diff 1.0.0 answers. The Myers search uses flat typed arrays for
// the diagonals and an append-only node table for the path history, so it
// avoids making an object for every candidate step; the patch is assembled
// from the same runs the house algorithm produces.

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;
const NONE = -2;

function tokenize(text) {
  const lines = [];
  let at = 0;
  for (;;) {
    const nl = text.indexOf('\n', at);
    if (nl < 0) break;
    lines.push(text.slice(at, nl + 1));
    at = nl + 1;
  }
  if (at < text.length) lines.push(text.slice(at));
  return lines;
}

function runsOf(last, kinds, counts, previous) {
  const runs = [];
  for (let n = last; n >= 0; n = previous[n]) runs.push([kinds[n], counts[n]]);
  runs.reverse();
  return runs;
}

function editRuns(a, b) {
  const n = a.length;
  const m = b.length;
  const max = n + m;
  const offset = max + 1;
  const size = 2 * max + 3;
  const positions = new Int32Array(size);
  const paths = new Int32Array(size);
  positions.fill(NONE);
  paths.fill(-1);

  let capacity = Math.max(1024, size);
  let kinds = new Int32Array(capacity);
  let counts = new Int32Array(capacity);
  let previous = new Int32Array(capacity);
  let count = 0;
  function newNode(kind, howMany, prev) {
    if (count === capacity) {
      capacity *= 2;
      const k2 = new Int32Array(capacity); k2.set(kinds); kinds = k2;
      const c2 = new Int32Array(capacity); c2.set(counts); counts = c2;
      const p2 = new Int32Array(capacity); p2.set(previous); previous = p2;
    }
    kinds[count] = kind; counts[count] = howMany; previous[count] = prev;
    return count++;
  }

  positions[offset] = -1;
  let oldAt = -1;
  let newAt = -1;
  let last = -1;
  let shared = 0;
  while (newAt + 1 < m && oldAt + 1 < n && a[oldAt + 1] === b[newAt + 1]) {
    newAt++; oldAt++; shared++;
  }
  if (shared > 0) last = newNode(KEEP, shared, -1);
  if (oldAt + 1 >= n && newAt + 1 >= m) return runsOf(last, kinds, counts, previous);

  for (let d = 1; d <= max; d++) {
    for (let k = -d; k <= d; k += 2) {
      const removeOld = positions[offset + k - 1];
      const addOld = positions[offset + k + 1];
      const removeExists = removeOld !== NONE;
      const addExists = addOld !== NONE;
      if (removeExists) positions[offset + k - 1] = NONE;
      const canRemove = removeExists && removeOld + 1 < n;
      const canAdd = addExists && addOld - k < m;
      if (!canRemove && !canAdd) {
        positions[offset + k] = NONE;
        paths[offset + k] = -1;
        continue;
      }
      const byDeletion = canRemove ? removeOld + 1 : -2;
      const byInsertion = canAdd ? addOld : -2;
      let kind;
      let base;
      if (byDeletion >= byInsertion) {
        kind = DELETE; oldAt = removeOld + 1; base = paths[offset + k - 1];
      } else {
        kind = INSERT; oldAt = addOld; base = paths[offset + k + 1];
      }
      let node;
      if (base >= 0 && kinds[base] === kind) node = newNode(kind, counts[base] + 1, previous[base]);
      else node = newNode(kind, 1, base);
      let endOld = oldAt;
      let endNew = oldAt - k;
      let endNode = node;
      let shared = 0;
      while (endNew + 1 < m && endOld + 1 < n && a[endOld + 1] === b[endNew + 1]) {
        endNew++; endOld++; shared++;
      }
      if (shared > 0) endNode = newNode(KEEP, shared, node);
      if (endOld + 1 >= n && endNew + 1 >= m) return runsOf(endNode, kinds, counts, previous);
      positions[offset + k] = endOld;
      paths[offset + k] = endNode;
    }
  }
  throw new Error('makefun-diff: the search ended without reaching both ends');
}

function written(op, line) {
  return line.endsWith('\n') ? `${op}${line}` : `${op}${line}\n%\n`;
}

function patch(input, a, b, runs) {
  const n = a.length;
  const m = b.length;
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const [kind, howMany] of runs) {
    if (kind === KEEP) { o += howMany; p += howMany; continue; }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (kind === DELETE) { c.dels += howMany; o += howMany; deleted += howMany; }
    else { c.ins += howMany; p += howMany; inserted += howMany; }
  }
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h === undefined ? undefined : h[h.length - 1];
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 6) h.push(c);
    else hunks.push([c]);
  }
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - 3);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(3, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', a[at]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', a[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', b[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', a[at]));
  }
  return out.join('');
}

export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  if (input.old === input.new) {
    const n = tokenize(input.old).length;
    return `makefun-diff/1 old=${n} new=${n} hunks=0 deleted=0 inserted=0`;
  }
  const a = tokenize(input.old);
  const b = tokenize(input.new);
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < a.length - prefix && suffix < b.length - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
  const runs = [];
  if (prefix > 0) runs.push([KEEP, prefix]);
  runs.push(...editRuns(a.slice(prefix, a.length - suffix), b.slice(prefix, b.length - suffix)));
  if (suffix > 0) runs.push([KEEP, suffix]);
  return patch(input, a, b, runs);
}
