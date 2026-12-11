/* The sandbox keeps snapshots uncompressed in memory: gzip is the identity here. */
export const gzipSync = (s: string | Uint8Array) => (typeof s === 'string' ? s : new TextDecoder().decode(s));
export const gunzipSync = (b: string) => ({ toString: () => String(b) });
export default { gzipSync, gunzipSync };
