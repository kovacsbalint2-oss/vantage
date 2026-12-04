import type { Quarter } from './types.js';
/** Quarters are "YYQn" strings, e.g. "27Q1" = 2027 Q1. */
export const qIdx = (q: Quarter): number => {
  const m = /^(\d\d)Q([1-4])$/.exec(q);
  return m ? +m[1] * 4 + +m[2] - 1 : NaN;
};
export const qOf = (i: number): Quarter => `${String(Math.floor(i / 4)).padStart(2, '0')}Q${(i % 4) + 1}`;
export const qAdd = (q: Quarter, k: number): Quarter => qOf(qIdx(q) + k);
export const qLabel = (q: Quarter): string => {
  const i = qIdx(q);
  return Number.isNaN(i) ? q : `20${q.slice(0, 2)} Q${q[3]}`;
};
export const qNow = (d = new Date()): Quarter => qOf((d.getFullYear() - 2000) * 4 + Math.floor(d.getMonth() / 3));
export const qRange = (from: Quarter, to: Quarter): Quarter[] => {
  const out: Quarter[] = [];
  for (let i = qIdx(from); i <= qIdx(to); i++) out.push(qOf(i));
  return out;
};
export const qStartMonth = (q: Quarter): string => `20${q.slice(0, 2)}-${String((+q[3] - 1) * 3 + 1).padStart(2, '0')}`;
export const isQ = (q: unknown): q is Quarter => typeof q === 'string' && /^\d\dQ[1-4]$/.test(q);
