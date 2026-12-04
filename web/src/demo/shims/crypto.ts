/* Just enough of node:crypto for the demo: random ids. Password functions are never reached (no sign-in in the demo). */
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
export function randomBytes(n: number) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return { toString: (enc?: string) => (enc === 'hex' ? hex(b) : b64url(b)) };
}
const off = () => {
  throw new Error('Not available in the browser demo');
};
export const createHmac = off,
  scryptSync = off,
  timingSafeEqual = off;
export default { randomBytes, createHmac, scryptSync, timingSafeEqual };
