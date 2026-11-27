// Exact makefun-diff 1.0.0 answers, with a quick exit when the two texts are
// already the same: the patch is then just its header line.

import { diffPatch, tokenize } from './vendor/makefun-diff/index.js';

export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  if (input.old === input.new) {
    const n = tokenize(input.old).length;
    return `makefun-diff/1 old=${n} new=${n} hunks=0 deleted=0 inserted=0`;
  }
  return diffPatch(input);
}
