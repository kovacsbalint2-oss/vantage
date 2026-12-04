// Records the landing-page demo clips from the sample workspace (scripted AI from demo/ai-script.json, a local fake Jira).
// Usage: npm run build && node tools/record-demo.mjs <outdir> [scene...]   (needs Playwright and ffmpeg)
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'),
  OUT = process.argv[2],
  only = process.argv.slice(3);
const W = 1280,
  H = 800,
  PORT = 8095,
  BASE = `http://localhost:${PORT}`;
const CURSOR = `(() => { const add = () => { if (document.getElementById('dc')) return; const st = document.createElement('style'); st.textContent = '#dc{position:fixed;z-index:2147483647;left:-40px;top:0;pointer-events:none;transform:translate(-3px,-2px)}#dc svg{filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}.dr{position:fixed;z-index:2147483646;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:2px solid #FF2E88;pointer-events:none;animation:dr .5s ease-out forwards}@keyframes dr{from{transform:scale(.3);opacity:1}to{transform:scale(1.4);opacity:0}}'; document.head.appendChild(st);
  const c = document.createElement('div'); c.id = 'dc'; c.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M3 2l7.5 19 2.6-7.4L21 11z" fill="#0A0A0A" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'; document.body.appendChild(c);
  addEventListener('mousemove', e => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
  addEventListener('mousedown', e => { const r = document.createElement('div'); r.className = 'dr'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.body.appendChild(r); setTimeout(() => r.remove(), 600); }, true); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add(); })();`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function server(jira) {
  const dir = mkdtempSync(path.join(tmpdir(), 'vrec-'));
  const env = {
    ...process.env,
    DATA_DIR: dir,
    ADMIN_PASSWORD: 'demo',
    SESSION_SECRET: 'demo',
    AI_PROVIDER: 'mock',
    AI_SCRIPT: `${REPO}/demo/ai-script.json`,
    WEB_DIR: `${REPO}/web/dist`,
    PORT: String(PORT),
  };
  if (jira)
    Object.assign(env, {
      JIRA_BASE_URL: 'http://localhost:8096',
      JIRA_EMAIL: 'demo@example.com',
      JIRA_API_TOKEN: 'x',
      JIRA_PROJECT: 'EV',
    });
  const p = spawn('node', ['dist/index.js'], { cwd: `${REPO}/server`, env, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(BASE + '/api/me');
      break;
    } catch {
      await sleep(100);
    }
  }
  return () => {
    p.kill();
    rmSync(dir, { recursive: true, force: true });
  };
}
const SCENES = {
  async tour(p, t) {
    await t.go('#/roadmap', 2200);
    for (const v of ['strategy', 'concepts', 'dependencies', 'decisions', 'skills', 'log']) {
      await t.tap(`nav a[href="#/${v}"]`, 1700);
    }
  },
  async map(p, t) {
    await t.go('#/strategy', 1500);
    for (let i = 0; i < 6; i++) {
      await p.mouse.wheel(0, 260);
      await sleep(700);
    }
    await sleep(800);
  },
  async guardrail(p, t) {
    await t.go('#/strategy', 1200);
    await p.mouse.wheel(0, 900);
    await sleep(1200);
    await t.go('#/roadmap', 900);
    await t.tap('.ct:has-text("Loyalty tiers")', 1200);
    await t.tap('.drawer >> text=record an exception with a reason', 600);
    await t.type('.modal textarea', 'Retention test agreed with sales for Q2; review after 3 months.');
    await t.tap('.modal .btn.pri', 1600);
    await t.go('#/strategy', 600);
    await p.mouse.wheel(0, 900);
    await sleep(1800);
  },
  async stratgoal(p, t) {
    await t.go('#/strategy', 1000);
    await p.mouse.wheel(0, 500);
    await sleep(600);
    await t.tap('text=✦ Derive capabilities >> nth=2', 1800);
    await t.tap('.modal .opt >> nth=2 >> input[type=checkbox]', 600);
    await t.tap('.modal >> text=Add selected', 1500);
    await t.go('#/roadmap', 2500);
  },
  async writer(p, t) {
    await t.go('#/roadmap', 900);
    await t.tap('.ct:has-text("In-app receipts")', 1000);
    await t.tap('.aibar >> text=Capability writer', 700);
    await t.type('.modal textarea', 'Business drivers first.');
    await t.tap('.modal .btn.ai', 1500);
    await p.mouse.wheel(0, 400);
    await sleep(1200);
    await t.tap('.modal >> text=Take over selected', 1500);
    await p.mouse.move(900, 400, { steps: 10 });
    await p.mouse.wheel(0, 500);
    await sleep(1600);
  },
  async agent(p, t) {
    await t.go('#/roadmap', 900);
    await t.tap('.ct:has-text("Plug & Charge contract")', 1000);
    await t.tap('.drawer >> text=Agent spec', 1200);
    for (let i = 0; i < 5; i++) {
      await p.locator('.mdout').evaluate(e => e.scrollBy(0, 120));
      await sleep(500);
    }
    await t.tap('.modal >> text=Copy', 1500);
  },
  async jira(p, t) {
    await t.go('#/admin', 800);
    await p.locator('h2:has-text("Jira")').scrollIntoViewIfNeeded();
    await sleep(800);
    await t.tap('text=Export to Jira', 2000);
    await t.tap('text=Sync now', 1800);
    await t.go('#/roadmap', 800);
    await t.tap('.ct:has-text("Plug & Charge contract")', 2200);
  },
  async learn(p, t) {
    await t.go('#/roadmap', 800);
    await t.tap('.ct:has-text("In-app receipts")', 900);
    await t.tap('.aibar >> text=Legal assessment', 1500);
    await t.tap('.modal >> text=Discard', 900);
    await t.tap('.fbchip:has-text("Wrong facts")', 300);
    await t.type('.modal textarea', 'Name the regulation behind every gap.');
    await t.tap('.modal >> text=Teach the AI', 1000);
    await t.go('#/skills', 800);
    await p.locator('.skill:has(h2:text-is("Legal assessment"))').scrollIntoViewIfNeeded();
    await sleep(1000);
    await t.tap('.skill:has(h2:text-is("Legal assessment")) >> text=✦ Improve from feedback', 1800);
    await t.tap('.modal >> text=Apply to the guideline', 1800);
  },
};
const b = await chromium.launch();
for (const [name, fn] of Object.entries(SCENES)) {
  if (only.length && !only.includes(name)) continue;
  let fj;
  if (name === 'jira') fj = spawn('node', [`${REPO}/tools/fake-jira.mjs`, '8096'], { stdio: 'ignore' });
  const stop = await server(name === 'jira');
  const vdir = mkdtempSync(path.join(tmpdir(), 'vid-'));
  const ctx = await b.newContext({
    viewport: { width: W, height: H },
    recordVideo: { dir: vdir, size: { width: W, height: H } },
    colorScheme: 'light',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('vantage-name', 'Anna');
    } catch {}
  });
  await ctx.addInitScript(CURSOR);
  await ctx.request.post(BASE + '/api/login', { data: { password: 'demo' } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  const t = {
    go: async (h, w = 800) => {
      await p.goto(BASE + '/' + h);
      await p.waitForLoadState('networkidle');
      await sleep(w);
    },
    tap: async (sel, w = 600) => {
      const l = p.locator(sel).first();
      await l.scrollIntoViewIfNeeded();
      const bx = await l.boundingBox();
      await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2, { steps: 18 });
      await sleep(180);
      await l.click();
      await sleep(w);
    },
    type: async (sel, txt) => {
      await t.tap(sel, 200);
      await p.locator(sel).first().pressSequentially(txt, { delay: 28 });
      await sleep(400);
    },
  };
  await p.goto(BASE + '/#/roadmap');
  await sleep(300);
  try {
    await fn(p, t);
  } catch (e) {
    errs.push(String(e).slice(0, 200));
  }
  const vid = p.video();
  await ctx.close();
  stop();
  fj?.kill();
  const src = await vid.path();
  // trim the first 0.6 s (blank load), encode H.264, poster from the end
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-ss',
    '0.6',
    '-i',
    src,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '26',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-an',
    `${OUT}/${name}.mp4`,
  ]);
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-sseof',
    '-0.5',
    '-i',
    `${OUT}/${name}.mp4`,
    '-frames:v',
    '1',
    '-q:v',
    '4',
    `${OUT}/${name}.jpg`,
  ]);
  rmSync(vdir, { recursive: true, force: true });
  console.log(name, errs.length ? 'ERR ' + errs.join(' | ') : 'ok');
}
await b.close();
