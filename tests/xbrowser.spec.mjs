// ブラウザ間の決定論の調べ用:すべてのギミックを散らした盤面で落とし、途中経過のハッシュをログに出す
// (CI の xb.yml で chromium / firefox / webkit / iPhone を流して、ログを見比べる)
import { test } from '@playwright/test';
test('xbrowser fuzz', async ({ page, browserName, isMobile }) => {
  test.skip(!process.env.XB, 'XB=1 のときだけ(CI の xb.yml)');
  test.setTimeout(300_000);
  if (process.env.THREE_LOCAL) await page.route(/three\.min\.js/, (r) => r.fulfill({ path: process.env.THREE_LOCAL, contentType: 'application/javascript' }));
  await page.goto('/');
  await page.waitForFunction(() => !!window.__lab);
  const out = await page.evaluate(() => {
    const L = window.__lab, kinds = Object.keys(L.GIM).filter((k) => !L.GIM[k].stage), res = [];
    const fh = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };
    for (let s = 1; s <= 24; s++) {
      const w = L.newWorld(2 + (s % 3)); w.seed = s * 7919; let z = s * 13; const R = () => { z = (z * 16807 + 11) % 2147483647; return (z & 0xffff) / 65536; };
      for (let i = 0; i < 10; i++) { const x = 40 + Math.floor(R() * 400), y = 150 + Math.floor(R() * 480), p = L.makeLine(w, L.strokeOf([[x, y], [x + 60 + Math.floor(R() * 60), y + Math.floor(R() * 80) - 40], [x + Math.floor(R() * 160), y + Math.floor(R() * 60)]]), i % w.N); if (!L.validate(w, p)) w.pieces.push(p); else w.nextId--; }
      for (let i = 0; i < 40; i++) { const k = kinds[(i + s) % kinds.length], g = L.GIM[k], x = 40 + Math.floor(R() * 440), y = 150 + Math.floor(R() * 500), ex = g.rnd ? g.rnd(R, x, y) : null;
        const p = L.makePiece(w, k, Math.floor(R() * 120), x, y, i % w.N, ex); if (!L.validate(w, p) && (!g.ready || g.ready(p))) w.pieces.push(p); else w.nextId--; }
      const h0 = L.hashOf(w), tr = [];
      for (let t = 0, k = 0; t < 7000 && (k < 12 || L.inPlay(w)); t++) {
        if (k < 12 && t === k * 30) { const b = L.addBall(w, 30 + 15 * ((k * 7 + s) % 33), 40, (k % 2 ? 1 : -1) * 150, 60); w.shot = b.id; k++; }
        L.tick(w); w.ev.length = 0; w.done.length = 0;
        if (t % 30 === 0) tr.push(fh(JSON.stringify(w.balls.map((b) => [b.id, b.x, b.y, b.vx, b.vy])) + w.tally.join()));
      }
      res.push({ s, h0, h: L.hashOf(w), tr });
    }
    return res;
  });
  const tag = browserName + (isMobile ? '-mobile' : '');
  console.log('XB ' + tag + ' ' + JSON.stringify(out.map((o) => [o.s, o.h0, o.h])));
  console.log('XBT ' + tag + ' ' + JSON.stringify(out.map((o) => o.tr)));
});
