// チュートリアルの動画を作る:ゲームを録画用の表示(?rec=1)で開き、盤面ごとに Chrome の画面の配信(CDP の screencast)で
// 1コマずつ受け取り、手元の ffmpeg で mp4(H.264)と見本の画像(jpg)に直して tutorial/media/ に置く。
// (Playwright の録画は専用の ffmpeg が要るので使わない)
//   使い方:npm run dev で http://127.0.0.1:4173 を開いておき、 node tools/record-tutorial.cjs [id ...]
//   CDN に出られない環境では THREE_LOCAL / PEER_LOCAL、Playwright のブラウザが別にあるなら PW_CHROMIUM を入れる(テストと同じ)
const { chromium } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.TUT_BASE || 'http://127.0.0.1:4173/';
const OUT = path.join(__dirname, '..', 'tutorial', 'media');
const TMP = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'tutrec-'));
const SIZE = { width: 420, height: 560 };

// 録る物:sec は録る長さ(秒)。go はページを開いたあとにすること(なければ ?tut=id のデモ再生をそのまま録る)
const CLIPS = [
  { id: 'flow', sec: 40, go: flowMatch },   // 試合の流れ(CPU どうしの短い試合)
  { id: 'draw', sec: 12, go: drawLine },    // 線を引く(なぞって引き、玉を落とす)
  { id: 'line', sec: 9 },
  { id: 'drop', sec: 10 },
  { id: 'boom', sec: 11 },
  { id: 'refire', sec: 9 },
  { id: 'bumper', sec: 10 },
  { id: 'gate', sec: 9 },
  { id: 'cannon', sec: 10 },
  { id: 'tunnel', sec: 9 },
  { id: 'setA', sec: 16 },
  { id: 'setB', sec: 14 },
  { id: 'setC', sec: 16 },
];

async function flowMatch(page) {
  // 全員 CPU の2人の試合(線1回・ギミック1個・玉8球)。手番の帯と進みの帯が見えるように、録画用の表示は外す
  await page.evaluate(() => {
    document.body.classList.remove('rec');
    const L = window.__lab; L.ui.cpuN = 1; L.ui.rule.flow = 'l1g1b8'; L.ui.rule.coins = 1; L.ui.rule.mid = ''; L.ui.simG = false;   // ギミックは順番に置く(同時配置の被りの案内を出さない)
    L.startMatch(2); L.match.cpu = [true, true];
    setInterval(() => { const m = L.match; if (m && !m.done && L.FLOW[m.ph] && L.FLOW[m.ph].k === 'drop' && !m.dropping) L.matchDrop(); }, 500);   // 落下の段階になったら落とす(押す人がいないため)
  });
}
async function drawLine(page) {
  await page.evaluate(() => { const L = window.__lab; L.showHome(null); L.world = L.newWorld(2); L.world.lnc = 1; L.ui.tool = 'pen'; L.ui.owner = 0; L.changed(); });
  await page.waitForTimeout(700);
  const pts = [[470, 200], [400, 230], [330, 255], [260, 280], [200, 300]];
  const p0 = await page.evaluate((q) => window.__lab.proj(q[0], q[1], 2.4), pts[0]);
  await page.mouse.move(p0[0], p0[1]); await page.mouse.down();
  for (let i = 1; i < pts.length; i++) {
    const a = await page.evaluate((q) => window.__lab.proj(q[0], q[1], 2.4), pts[i]);
    await page.mouse.move(a[0], a[1], { steps: 14 });
  }
  await page.mouse.up();
  await page.waitForTimeout(600);
  for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__lab.shoot()); await page.waitForTimeout(700); }
}

(async () => {
  const only = process.argv.slice(2);
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  for (const c of CLIPS) {
    if (only.length && !only.includes(c.id)) continue;
    const ctx = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    if (process.env.THREE_LOCAL) await page.route(/three\.min\.js/, (r) => r.fulfill({ path: process.env.THREE_LOCAL, contentType: 'application/javascript' }));
    if (process.env.PEER_LOCAL) await page.route(/peerjs/, (r) => r.fulfill({ path: process.env.PEER_LOCAL, contentType: 'application/javascript' }));
    await page.goto(BASE + '?rec=1' + (c.go ? '' : '&tut=' + c.id));
    await page.waitForFunction(() => !!window.__lab);
    await page.waitForTimeout(400);
    // 1コマずつ受け取り、届いた時刻といっしょに並べる(コマの間隔はばらばらなので、ffmpeg にはそれぞれの長さを渡す)
    const dir = fs.mkdtempSync(path.join(TMP, c.id + '-')), frames = [];
    const cdp = await ctx.newCDPSession(page);
    cdp.on('Page.screencastFrame', (f) => {
      const file = path.join(dir, String(frames.length).padStart(5, '0') + '.jpg');
      fs.writeFileSync(file, Buffer.from(f.data, 'base64')); frames.push({ file, t: f.metadata.timestamp });
      cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: SIZE.width, maxHeight: SIZE.height, everyNthFrame: 1 });
    if (c.go) await c.go(page);
    await page.waitForTimeout(c.sec * 1000);
    await cdp.send('Page.stopScreencast'); await ctx.close();
    const list = path.join(dir, 'list.txt');
    fs.writeFileSync(list, frames.map((f, i) => `file '${f.file}'\nduration ${Math.max(0.01, ((frames[i + 1] || f).t - f.t) || 1 / 30).toFixed(4)}`).join('\n') + `\nfile '${frames[frames.length - 1].file}'\n`);
    const mp4 = path.join(OUT, c.id + '.mp4'), jpg = path.join(OUT, c.id + '.jpg');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-an', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'slow', '-crf', '30', '-pix_fmt', 'yuv420p', '-r', '30', '-movflags', '+faststart', mp4]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.min(4, c.sec / 2)), '-i', mp4, '-frames:v', '1', '-q:v', '5', jpg]);
    console.log(c.id, (fs.statSync(mp4).size / 1024).toFixed(0) + 'KB');
  }
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
})();
