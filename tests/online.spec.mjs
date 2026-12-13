// オンライン対戦の回帰テスト:ローカルのシグナリングサーバー(tests/peer-server.cjs)で2人が同じ部屋に入り、
// 1試合を最後まで進めて、両方の盤面ハッシュと得点が一致することを確かめる
import { test, expect } from '@playwright/test';

test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'WebRTC の自動テストは chromium だけで行う');
// 実際の通信(WebRTC)を使うので、CI の混んだマシンではまれに行動が届くのが遅れて止まる。CI だけ1回やり直す(手元では再試行しない)
test.describe.configure({ retries: process.env.CI ? 1 : 0 });

async function open(browser, name, code = '7351', ver = null) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  if (process.env.THREE_LOCAL) await page.route(/three\.min\.js/, (r) => r.fulfill({ path: process.env.THREE_LOCAL, contentType: 'application/javascript' }));
  if (process.env.PEER_LOCAL) await page.route(/peerjs\.min\.js/, (r) => r.fulfill({ path: process.env.PEER_LOCAL, contentType: 'application/javascript' }));
  await page.addInitScript(() => { window.__peerOpts = { host: '127.0.0.1', port: 9000, path: '/', secure: false, config: { iceServers: [] } }; });
  if (process.env.THROTTLE) { const c = await ctx.newCDPSession(page); await c.send('Emulation.setCPUThrottlingRate', { rate: +process.env.THROTTLE }); }
  await page.goto('/');
  await page.waitForFunction(() => !!window.__lab);
  if (ver) await page.evaluate((v) => { window.NET.ver = v; }, ver);   // 古い版のまね
  await page.click('[data-go=on]');
  await page.fill('#hName', name);
  await page.fill('#hCode', code);
  await page.click('#hJoin');
  if (ver) return page;
  await page.waitForSelector('[data-h=lobby]:not([hidden])', { timeout: 20000 });
  return page;
}

// 自分の番なら置ける場所を探して置く(線は短い1本、ギミックはバンパー)。落とす段階はホストが押す
const step = (p) => p.evaluate(() => {
  const L = window.__lab, m = L.match; if (!m) return 'none'; if (m.done) return 'done'; if (m.wait) return 'wait';
  const f = L.FLOW[m.ph];
  if (f.k === 'drop') {
    if (m.host) { if (!m.dropping) L.matchDrop(); return 'drop'; }
    // ゲストは落とせない(押しても何も起きない)
    if (!m.dropping) { L.matchDrop(); return m.wait || !document.getElementById('banner').textContent.includes('ホストが落とします') ? 'gbad' : 'drop'; }
    return 'drop';
  }
  // ギミックの段階は全員が同時に置く。1回目はわざと2人とも同じ場所(被って両方なし)、2回目は別々の場所
  const sim = f.sim && m.simG;
  if (sim ? m.plans[m.me] !== undefined : L.curPlayer() !== m.me) return 'other';
  if (f.what === 't') { // 線:手番ごとに少しずつずらした短い線を1本引いて確定する
    const y = 150 + ((m.turn * 97 + m.ph * 41) % 480), x = 50 + ((m.turn * 53) % 300), pts = L.strokeOf([[x, y], [x + 120, y + 25]]);
    if (!L.validate(L.world, L.makeLine({ nextId: -1 }, pts, m.me))) { L.ui.draft = [pts]; L.commitDraft(); return 'place'; }
    L.matchPass(); return 'pass';
  }
  L.pickTool('bumper');
  const x = sim && m.ph > 1 ? 120 + m.me * 280 : 270;
  for (let y = 140; y < 680; y += 20) {
    if (!L.validate(L.world, L.makePiece({ nextId: -1 }, 'bumper', 0, x, y, m.me))) { L.tryPlace(x, y); return 'place'; }
  }
  L.matchPass(); return 'pass';
});

test('2人で部屋に入り、1試合の結果が両方で一致する', async ({ browser }) => {
  test.setTimeout(180_000);
  const A = await open(browser, 'ホスト');
  const B = await open(browser, 'ゲスト');
  await expect(A.locator('#lCount')).toHaveText(/^2人/);
  await expect(B.locator('#lStart')).toBeHidden();
  await expect(B.locator('#lList')).toContainText('ホスト');
  await A.click('#lStart');
  for (const p of [A, B]) await p.waitForFunction(() => window.__lab.match && window.__lab.match.net, null, { timeout: 15000 });
  for (const p of [A, B]) await p.evaluate(() => { window.__lab.ui.speed = 0; });
  // 持ち時間:手番の人の時計を30秒進めると、自動でパスされて両方で次の手番になる
  // 席(色と順番)はホストが配る種で決まり、両方で同じ
  const seats = await Promise.all([A, B].map((p) => p.evaluate(() => [window.__lab.match.seat, window.__lab.match.names, window.__lab.match.me])));
  expect(seats[1][0]).toEqual(seats[0][0]); expect(seats[1][1]).toEqual(seats[0][1]); expect(seats[0][2]).not.toBe(seats[1][2]);
  const who = await A.evaluate(() => window.__lab.curPlayer());
  await (who === seats[0][2] ? A : B).evaluate(() => { window.__lab.match.tStart -= 30500; });
  for (const p of [A, B]) await p.waitForFunction(() => window.__lab.match.turn === 1, null, { timeout: 10000 });
  await expect(A.locator('#banner .tm')).toBeVisible();
  const t0 = Date.now();
  while (Date.now() - t0 < 150_000) {
    const r = await Promise.all([A, B].map(step));
    expect(r).not.toContain('gbad');
    if (r.every((x) => x === 'done')) break;
    await A.waitForTimeout(50);
  }
  const res = await Promise.all([A, B].map((p) => p.evaluate(() => ({ done: window.__lab.match.done, hash: window.__lab.hashOf(window.__lab.world), tally: window.__lab.world.tally.slice(0, 2), n: window.__lab.world.pieces.length, sh: window.__lab.syncHash(window.__lab.world), fixed: window.__lab.match.fixed | 0 }))));
  expect(res[0].done).toBe(true);
  expect(res[0].tally[0] + res[0].tally[1]).toBeGreaterThan(0);
  expect(res[1]).toEqual(res[0]);
  expect(res[1].fixed).toBe(0);   // 普段の試合では、行動ごとの照合で直すことは起きない
  // 同時配置の公開結果:1回目は被って2人ともなし、2回目は2人とも置けた(両方で同じ)
  const rv = await Promise.all([A, B].map((p) => p.evaluate(() => window.__lab.match.reveals)));
  expect(rv[1]).toEqual(rv[0]);
  expect(rv[0][1].clash.length).toBe(2); expect(rv[0][3].put.length).toBe(2);
  // 勝者の演出:両方に結果のカードが出る。1人だけ勝ったなら片方が「あなたの勝ち!」
  const titles = await Promise.all([A, B].map(async (p) => { await expect(p.locator('#winPop')).toBeVisible(); return p.locator('#winPop .wtitle').textContent(); }));
  if (res[0].tally[0] !== res[0].tally[1]) expect(titles.filter((t) => t === 'あなたの勝ち!').length).toBe(1);
  else expect(titles).toEqual(['引き分け!', '引き分け!']);
  for (const p of [A, B]) await p.click('#winOk');
  // スタンプ:ゲストが盤面に貼るとホストにも出る
  await B.click('#stampB'); await B.click('#stampPal button:first-child');
  const bb = await B.locator('canvas').first().boundingBox();
  await B.mouse.click(bb.x + bb.width / 2, bb.y + bb.height * 0.45);
  await expect.poll(() => B.evaluate(() => window.__lab.stamps)).toBe(1);
  await expect.poll(() => A.evaluate(() => window.__lab.stamps)).toBe(1);
  // もう一度:ホストが押すと同じ2人で次の試合が始まる
  await A.click('#banner [data-a=again]');
  await B.waitForFunction(() => window.__lab.match && !window.__lab.match.done && window.__lab.match.ph === 0, null, { timeout: 15000 });
  // 再戦:前回の勝者の名前に👑(引き分けなら2人とも)
  const prev = await B.evaluate(() => window.__lab.match.prev.map((i) => window.__lab.match.names[i]));
  const winNames = res[0].tally[0] === res[0].tally[1] ? 2 : 1; expect(prev.length).toBe(winNames);
  await expect(B.locator('#banner')).toBeVisible();
});

test('オンラインに CPU を入れられる:人2人+CPU1人の試合が最後まで進み、両方で一致する', async ({ browser }) => {
  test.setTimeout(200_000);
  const A = await open(browser, 'ホスト', '7352');
  const B = await open(browser, 'ゲスト', '7352');
  await expect(A.locator('#lCount')).toHaveText(/^2人/);
  await A.click('#lCpuSeg [data-v="1"]');
  await expect(A.locator('#lCount')).toContainText('CPU1');
  await expect(A.locator('#lList')).toContainText('CPU1');
  await A.click('#lLvSeg [data-v="0"]');
  // 試合の流れは短く(線・ギミック・落下を全部含む)。CI の遅いマシンでも時間内に終わるように(CPU の先読みは玉が多いほど重い)
  await A.evaluate(() => { window.__lab.ui.rule.flow = 'l1g1b6g1l1b6'; });
  await A.click('#lStart');
  for (const p of [A, B]) await p.waitForFunction(() => window.__lab.match && window.__lab.match.net, null, { timeout: 15000 });
  for (const p of [A, B]) await p.evaluate(() => { window.__lab.ui.speed = 0; });
  const info = await Promise.all([A, B].map((p) => p.evaluate(() => ({ N: window.__lab.world.N, cpu: window.__lab.match.cpu.slice(), names: window.__lab.match.names.slice() }))));
  expect(info[0].N).toBe(3); expect(info[1]).toEqual(info[0]);
  expect(info[0].cpu.filter(Boolean).length).toBe(1);
  const t0 = Date.now();let last = null;
  while (Date.now() - t0 < 170_000) {
    const r = await Promise.all([A, B].map(step));
    if (r.every((x) => x === 'done')) break;
    // どこで止まっているかを、ようすが変わったときだけ出す(CI の記録で調べられるように)
    const st = JSON.stringify(await Promise.all([A, B].map((p) => p.evaluate(() => { const m = window.__lab.match; return [m.ph, m.turn, !!m.wait, !!m.dropping, m.hold ?? null, window.__lab.world.balls.length, (m.plans || []).map((v) => v === undefined ? 'u' : v === null ? 'n' : 'p').join('')]; }))));
    if (st !== last) { last = st; if (process.env.CI) console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${r.join(',')} ${st}`); }
    await A.waitForTimeout(50);
  }
  const res = await Promise.all([A, B].map((p) => p.evaluate(() => { const L = window.__lab, cs = L.match.cpu.indexOf(true); return { done: L.match.done, hash: L.hashOf(L.world), tally: L.world.tally.slice(0, 3), cpuLines: L.world.pieces.filter((q) => q.owner === cs && q.kind === 'line').length, cpuPut: Object.values(L.match.reveals).some((v) => [v, ...(v.more || [])].some((x) => x.put.includes(cs))), sh: L.syncHash(L.world), fixed: L.match.fixed | 0 }; })));
  expect(res[0].done).toBe(true);
  expect(res[1]).toEqual(res[0]);
  expect(res[0].cpuLines).toBeGreaterThan(0);
  expect(res[0].cpuPut).toBe(true);
  expect(res[1].fixed).toBe(0);
});

test('ホストと版が違う人は部屋に入れない(同期ずれを防ぐ)', async ({ browser }) => {
  test.setTimeout(120_000);   // CI が混んでいると2つのページの準備に時間がかかる
  const A = await open(browser, 'ホスト', '7353');
  const B = await open(browser, 'ふるい', '7353', '0.0.1-old');
  await expect(B.locator('#hMsg')).toContainText('版が違います', { timeout: 20000 });
  await expect(B.locator('#hMsg')).toContainText('再読み込み');
  await expect(A.locator('#lCount')).toHaveText(/^1人/);
});

// 全部の種類のギミックを、置ける所にランダムに置く(行動は act で送る)
const stepAll = (p) => p.evaluate(() => {
  const L = window.__lab, m = L.match; if (!m) return 'none'; if (m.done) return 'done'; if (m.wait) return 'wait';
  const f = L.FLOW[m.ph];
  if (f.k === 'drop') { if (m.host && !m.dropping) L.matchDrop(); return 'drop'; }
  const sim = f.sim && m.simG;
  if (sim ? m.plans[m.me] !== undefined : L.curPlayer() !== m.me) return 'other';
  if (f.what === 't') { const y = 150 + ((m.turn * 97 + m.ph * 41 + m.me * 61) % 480), x = 50 + ((m.turn * 53 + m.me * 90) % 300), pts = L.strokeOf([[x, y], [x + 120, y + 25]]);
    if (!L.validate(L.world, L.makeLine({ nextId: -1 }, pts, m.me))) { L.ui.draft = [pts]; L.commitDraft(); return 'place'; } L.matchPass(); return 'pass'; }
  const ks = L.useKinds(L.world, m.me); window.__ki = (window.__ki || 0) + 1;
  let z = (m.ph * 977 + m.me * 131 + window.__ki * 71) | 0; const R = () => { z = (z * 16807 + 11) % 2147483647; return (z & 0xffff) / 65536; };
  for (let t = 0; t < 200; t++) {
    const k = ks[(window.__ki + t) % ks.length], x = 60 + Math.floor(R() * 420), y = 150 + Math.floor(R() * 500), g = GIM[k], ex = g.rnd ? g.rnd(R, x, y) : null;
    const c = L.makePiece({ nextId: -1 }, k, Math.floor(R() * 120), x, y, m.me, ex);
    if (!L.validate(L.world, c) && (!g.ready || g.ready(c))) { act({ k: 'place', by: m.me, tk: L.turnKey(), p: [k, c.a, c.x, c.y, c.st] }); return 'place'; }
  }
  L.matchPass(); return 'pass';
});
for (const [code, cpu, flow] of [['7371', 0, 'g2b4l2b4g1b5']]) test(`詳細ルール(試合の流れ ${flow}・インク・倍率・使えるギミックなど)はホストの値で全員そろい、同期する`, async ({ browser }) => {
  test.setTimeout(300_000);
  const A = await open(browser, 'ホスト', code), B = await open(browser, 'ゲスト', code);
  for (const p of [A, B]) await p.evaluate(() => { const o = window.NET.hash; window.__hl = []; window.NET.hash = (ph, h, ...r) => { window.__hl.push([ph, h]); o(ph, h, ...r); }; });
  await expect(A.locator('#lCount')).toHaveText(/^2人/);
  if (cpu) await A.click('#lCpuSeg [data-v="1"]');
  await A.evaluate((flow) => { const r = window.__lab.ui.rule; Object.assign(r, { flow, coins: 6, ink: 150, tunInk: 600, gateM: 5, tsec: 15, gplus: 0, kinds: ['bumper', 'gate', 'tunnel', 'cannon', 'hole', 'rock', 'alpha', 'zeta', 'drill', 'seed'] }); }, flow);
  // ゲストの手元の詳細ルールはわざと違う値にしておく(試合ではホストの値を使うこと)
  await B.evaluate(() => { const r = window.__lab.ui.rule; Object.assign(r, { flow: 'l1b2', coins: 0, ink: 500, tunInk: 150, gateM: 2, tsec: 90, gplus: 30, kinds: ['bumper'] }); });
  await A.click('#lStart');
  for (const p of [A, B]) await p.waitForFunction(() => window.__lab.match && window.__lab.match.net, null, { timeout: 15000 });
  for (const p of [A, B]) await p.evaluate(() => { window.__lab.ui.speed = 0; });
  const cfg = await Promise.all([A, B].map((p) => p.evaluate(() => { const L = window.__lab; return [L.FLOW.map((f) => f.k + (f.n || f.rounds)).join(), L.RS.ink, L.RS.tunInk, L.RS.gateM, L.world.kinds, L.match.limit, L.match.gplus, L.world.pieces.length, L.hashOf(L.world)]; })));
  expect(cfg[1]).toEqual(cfg[0]);
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < 280_000) { const r = await Promise.all([A, B].map(stepAll)); if (r.every((x) => x === 'done')) break;
    // どこで止まっているかを、ようすが変わったときだけ出す(CI の記録で調べられるように)
    const st = JSON.stringify(await Promise.all([A, B].map((p) => p.evaluate(() => { const m = window.__lab.match; return [m.ph, m.turn, !!m.wait, !!m.dropping, m.hold ?? null, window.__lab.world.balls.length]; }))));
    if (st !== last) { last = st; if (process.env.CI) console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${r.join(',')} ${st}`); }
    await A.waitForTimeout(40); }
  const res = await Promise.all([A, B].map((p) => p.evaluate(() => ({ done: window.__lab.match.done, hl: window.__hl, tally: window.__lab.world.tally.slice(0, 3), sh: window.__lab.syncHash(window.__lab.world), fixed: window.__lab.match.fixed | 0 }))));
  expect(res[0].done).toBe(true);
  expect(res[1]).toEqual(res[0]);
  expect(res[1].fixed).toBe(0);
});

test('盤面が端末ごとにずれても、ゲストは次の行動でホストの状態にそろえる(点数が違ったままにならない)', async ({ browser }) => {
  test.setTimeout(180_000);
  const A = await open(browser, 'ホスト', '7381'), B = await open(browser, 'ゲスト', '7381');
  await expect(A.locator('#lCount')).toHaveText(/^2人/);
  await A.evaluate(() => { Object.assign(window.__lab.ui.rule, { flow: 'l1b4l1b4', coins: 0, tsec: 30 }); });
  // ゲストだけ、1回目の落下のあとに盤面をわざと壊す(点を足し、線を少し動かし、通し番号を進める)
  await B.evaluate(() => { const o = window.NET.hash; let n = 0; window.NET.hash = (...a) => { o(...a); if (n++) return; const w = window.__lab.world; w.tally[1] += 5; const l = w.pieces.find((p) => p.kind === 'line'); if (l) l.pts = l.pts.map((q) => [q[0] + 4, q[1] - 3]); w.nextId += 7; window.__lab.changed(); }; });
  await A.click('#lStart');
  for (const p of [A, B]) await p.waitForFunction(() => window.__lab.match && window.__lab.match.net, null, { timeout: 15000 });
  for (const p of [A, B]) await p.evaluate(() => { window.__lab.ui.speed = 0; });
  const t0 = Date.now();
  while (Date.now() - t0 < 150_000) { const r = await Promise.all([A, B].map(stepAll)); if (r.every((x) => x === 'done')) break; await A.waitForTimeout(40); }
  const res = await Promise.all([A, B].map((p) => p.evaluate(() => { const L = window.__lab; return { done: L.match.done, h: L.hashOf(L.world), sh: L.syncHash(L.world), tally: L.world.tally.slice(0, 2), fixed: L.match.fixed | 0 }; })));
  expect(res[0].done).toBe(true);
  expect(res[1].h).toBe(res[0].h);
  expect(res[1].sh).toBe(res[0].sh);
  expect(res[1].tally).toEqual(res[0].tally);
  expect(res[0].fixed).toBe(0);
  expect(res[1].fixed).toBe(1);
  // ホストには、どこが違ったかが届く(次の行動のあと:点・通し番号・動かした線)。落下まで持ち越さない
  const dg = await A.evaluate(() => (window.__syncDiag || []).map((d) => d.msg));
  expect(dg.length).toBe(1);
  expect(dg[0]).toContain('行動');
  expect(dg[0]).toContain('点');
  expect(dg[0]).toContain('nextId');
  expect(dg[0]).toMatch(/違う \d+ line\(pts/);
  // 両方のログに、同期ずれの中身が残る
  for (const p of [A, B]) await p.evaluate(() => { document.getElementById('menuB').click(); document.querySelector('#wtabs [data-s="log"]').click(); });
  for (const p of [A, B]) await expect(p.locator('#mLog')).toContainText('同期ずれの中身');
});
