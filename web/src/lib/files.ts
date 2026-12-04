/** Small browser helpers for files leaving the app: escaping, download, print, clipboard. */
export const escapeHtml = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export function downloadText(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** a minimal standalone HTML document, used for Word (.doc) and print exports */
export const htmlDocument = (title: string, body: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font-family:Arial,sans-serif;font-size:11pt}table{border-collapse:collapse}td,th{vertical-align:top;border:1px solid #000;padding:6px}</style></head><body>${body}</body></html>`;

/** opens the browser's print dialog for an HTML body; returns false when a pop-up blocker stopped it */
export function printHtml(title: string, body: string): boolean {
  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.write(htmlDocument(title, body));
  win.document.close();
  setTimeout(() => {
    win.focus();
    win.print();
  }, 300);
  return true;
}

/** copies rich HTML (with a plain-text fallback); returns false when the browser refuses */
export async function copyHtml(html: string): Promise<boolean> {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([html.replace(/<[^>]+>/g, ' ')], { type: 'text/plain' }),
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}

export const slug = (s: string, fallback: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || fallback;
