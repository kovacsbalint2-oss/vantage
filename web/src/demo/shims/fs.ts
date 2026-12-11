/* In-memory file system for the browser demo: the server's Store and Users read and write here instead of the disk. */
const files = new Map<string, string>();
const dirs = new Set<string>();
const norm = (p: string) => p.replace(/\/+$/, '');
export const existsSync = (p: string) => files.has(norm(p)) || dirs.has(norm(p));
export const mkdirSync = (p: string) => void dirs.add(norm(p));
export const readFileSync = (p: string) => {
  const v = files.get(norm(p));
  if (v === undefined) throw new Error(`ENOENT: ${p}`);
  return v;
};
export const writeFileSync = (p: string, d: string) => void files.set(norm(p), String(d));
export const renameSync = (a: string, b: string) => {
  files.set(norm(b), readFileSync(a));
  files.delete(norm(a));
};
export const copyFileSync = (a: string, b: string) => writeFileSync(b, readFileSync(a));
export const promises = {
  copyFile: async (a: string, b: string) => copyFileSync(a, b),
  writeFile: async (p: string, d: string) => writeFileSync(p, d),
  readFile: async (p: string) => readFileSync(p),
  rename: async (a: string, b: string) => renameSync(a, b),
  readdir: async (p: string) =>
    [...files.keys()].filter(f => f.startsWith(norm(p) + '/')).map(f => f.slice(norm(p).length + 1)).filter(f => !f.includes('/')),
  unlink: async (p: string) => void files.delete(norm(p)),
  mkdir: async (p: string) => mkdirSync(p),
};
export default { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, copyFileSync, promises };
