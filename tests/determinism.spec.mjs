// 決定論の回帰テスト: 同じ盤面・同じ入力なら必ず同じ結果(ハッシュ値)になることを確かめる
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const golden = JSON.parse(fs.readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));

test.beforeEach(async ({ page }) => {
  // CDN に出られない環境では、three.js を手元のファイルから読む(THREE_LOCAL にパスを入れる)
  if (process.env.THREE_LOCAL) await page.route(/three\.min\.js/, (r) => r.fulfill({ path: process.env.THREE_LOCAL, contentType: 'application/javascript' }));
  await page.goto('/');
  await page.waitForFunction(() => !!window.__lab);
});

test('サンプル盤面のハッシュが基準値と一致する', async ({ page }) => {
  const h = await page.evaluate(() => window.__lab.hashOf(window.__lab.sampleBoard(4)));
  expect(h).toBe(golden.board);
});

test('各ショットの結果とハッシュが基準値と一致する', async ({ page }) => {
  const got = await page.evaluate((shots) => {
    const L = window.__lab, w0 = L.sampleBoard(4);
    return shots.map(({ step, dir }) => { const w = L.cloneWorld(w0); const res = L.runShot(w, step, dir); return { step, dir, res, hash: L.hashOf(w) }; });
  }, golden.shots);
  expect(got).toEqual(golden.shots);
});

// 玉を真上から真下へ落とし、起きたイベントと得点を集める(blast は大砲の1発目の弾の分だけ数える)
// list の要素は makePiece の引数(w を除く)、または ['line', 折れ線, 持ち主]
const dropOn = (list, x) => {
  const L = window.__lab, w = L.newWorld(2);
  for (const a of list) L.put(w, a[0] === 'line' ? L.makeLine(w, L.strokeOf(a[1]), a[2] || 0) : L.makePiece(w, ...a));
  L.addBall(w, x, 40, 0, 0);
  const ev = new Set(); const xs = []; let n = 0, blast = 0, fires = 0, outX = null, tunN = 0;
  while (w.balls.length && n < 4000) { L.tick(w); n++; if (w.balls[0]) xs.push(w.balls[0].x); for (const e of w.ev) { ev.add(e.t); if (e.t === 'canFire') fires++; if (e.t === 'blast' && fires === 1) blast++; if (e.t === 'tunOut') outX = e.x; if (e.t === 'tunIn') tunN++; } w.ev.length = 0; }
  return { w, ev: [...ev].sort(), blast, tally: w.tally.slice(0, 2), maxX: Math.max(...xs), outX, tunN };
};

test('ギミック:×3ゲート・トンネル・大砲(ワープはない)', async ({ page }) => {
  const r = await page.evaluate((src) => {
    const dropOn = eval(src), L = window.__lab;
    const gate = dropOn([['gate', 0, 165, 200, 0]], 165);
    // トンネルは間の線をすり抜ける(線は無傷)
    const tun = dropOn([['tunnel', 0, 165, 150, 0, { x2: 165, y2: 330 }], ['line', [[110, 240], [220, 240]], 1]], 165);
    // 大砲を真左に向け、縦の線を3本並べる。弾は「壊す線の数」の上限で止まる
    const wall = [['line', [[200, 280], [200, 380]], 1], ['line', [[170, 280], [170, 380]], 1], ['line', [[140, 280], [140, 380]], 1]];
    L.RS.canBrk = 3; const can = dropOn([['cannon', 0, 242, 330, 0, { a: 60 }], ...wall], 242);
    L.RS.canBrk = 1; const can1 = dropOn([['cannon', 0, 242, 330, 0, { a: 60 }], ...wall], 242);
    L.RS.canBrk = 3;
    const down = L.makePiece(L.newWorld(2), 'cannon', 0, 100, 300, 0, { a: 30 }).st.a;
    const tl = tun.w.pieces.find((p) => p.kind === 'line');
    return {
      noWarp: !L.GIM.warp,
      gate: [gate.ev.includes('gate'), gate.tally],
      tun: [tun.ev.includes('tunIn') && tun.ev.includes('tunOut'), tl.hp.every((v) => v > 0)],
      can: [can.ev.includes('canFire'), can.blast, can1.blast, down],
    };
  }, dropOn.toString());
  expect(r.noWarp).toBe(true);
  expect(r.gate).toEqual([true, [3, 0]]);
  expect(r.tun).toEqual([true, true]);
  expect(r.can).toEqual([true, 3, 1, 60]); // 下向きは選べない(横に丸める)
});

test('線:玉が乗って爆発すると、線の一部だけが壊れる(玉は生まれない)', async ({ page }) => {
  const r = await page.evaluate((src) => {
    const dropOn = eval(src), L = window.__lab;
    L.RS.lineHp = 50; const a = dropOn([['line', [[180, 400], [360, 400]], 0]], 270); L.RS.lineHp = L.RS0.lineHp;
    const p = a.w.pieces.find((q) => q.kind === 'line');
    return { boom: a.ev.includes('boom'), brk: a.ev.includes('break'), spawn: a.ev.includes('spawn'), alive: p ? p.hp.filter((v) => v > 0).length : 0, dead: p ? p.hp.filter((v) => v <= 0).length : -1 };
  }, dropOn.toString());
  expect(r.boom).toBe(true);
  expect(r.brk).toBe(true);
  expect(r.spawn).toBe(false);
  expect(r.dead).toBeGreaterThan(0);
  expect(r.alive).toBeGreaterThan(0);
});

test('爆発で線を壊した玉は得点が×2(設定の倍率)。1で無効', async ({ page }) => {
  const r = await page.evaluate((src) => {
    const dropOn = eval(src), L = window.__lab;
    const run = (m) => { L.RS.lineHp = 50; L.RS.boomM = m; const a = dropOn([['line', [[180, 400], [360, 400]], 0]], 270); L.RS.lineHp = L.RS0.lineHp; L.RS.boomM = L.RS0.boomM; return { ev: a.ev, tally: a.tally }; };
    // 壊れない線(耐久が高い)の上で爆発しても倍率はかからない
    const hard = () => { L.RS.lineHp = 300; const a = dropOn([['line', [[180, 400], [360, 400]], 0]], 270); L.RS.lineHp = L.RS0.lineHp; return a; };
    const h = hard();
    return { x2: run(2), off: run(1), hard: [h.ev.includes('boom'), h.ev.includes('boomx')], def: L.RS0.boomM };
  }, dropOn.toString());
  expect(r.def).toBe(2);
  expect(r.x2.ev).toContain('boomx');
  expect(r.x2.tally[0] + r.x2.tally[1]).toBe(2);
  expect(r.off.ev).not.toContain('boomx');
  expect(r.off.tally[0] + r.off.tally[1]).toBe(1);
  expect(r.hard).toEqual([true, false]);
});

test('線どうしは重ねてよいが、線とギミック・ギミックどうしは重ねられない。向きと位置は自由', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, w = L.newWorld(2), T = { nextId: -1 };
    L.put(w, L.makeLine(w, L.strokeOf([[100, 300], [300, 300]]), 0), L.makePiece(w, 'bumper', 0, 400, 300, 1));
    const v = (p) => L.validate(w, p);
    const fp = (a) => L.fpOf(L.makePiece(T, 'gate', a, 271, 333, 0))[0].map((z) => Math.round(z));
    return {
      cross: v(L.makeLine(T, L.strokeOf([[200, 250], [200, 350]]), 1)),
      onGim: v(L.makeLine(T, L.strokeOf([[400, 250], [400, 350]]), 1)),
      gimOnLine: v(L.makePiece(T, 'cannon', 0, 200, 305, 1)),
      gimOnGim: v(L.makePiece(T, 'gate', 0, 410, 310, 1)),
      out: v(L.makeLine(T, [[10, 100], [20, 100]], 1)),
      free: v(L.makePiece(T, 'bumper', 7, 333, 517, 0)),
      gate0: fp(0), gate30: fp(30), gate15: fp(15),
    };
  });
  expect(r.cross).toBe('');
  expect(r.onGim).toContain('線とギミック');
  expect(r.gimOnLine).toContain('線とギミック');
  expect(r.gimOnGim).toContain('重なって');
  expect(r.out).toContain('はみ出');
  expect(r.free).toBe('');
  expect(r.gate0).toEqual([255, 333, 287, 333, 8]);
  expect(r.gate30).toEqual([271, 317, 271, 349, 8]);
  expect(r.gate15).toEqual([260, 322, 282, 344, 8]); // 45°
});

test('試合:6段階の流れを最後まで進められる', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab; L.ui.speed = 0; L.showHome(null); L.startMatch(2);
    const seen = [], who = []; let guard = 0;
    while (!L.match.done && guard++ < 80) {
      const f = L.FLOW[L.match.ph]; seen.push(f.k);
      if (f.k === 'drop') L.shoot(); else { who.push(L.match.ph + ':' + L.curPlayer()); L.matchPass(); }
    }
    const t = L.world.tally;
    return { done: L.match.done, phases: [...new Set(seen)], balls: t[0] + t[1] > 0, who };
  });
  expect(r.done).toBe(true);
  expect(r.phases).toEqual(['place', 'drop']);
  expect(r.balls).toBe(true);
  // 前半の線は1人1回、後半の線は1人2回(1回ずつ交代)で順番が逆
  const ph0 = r.who.filter(x => x[0] === '0').map(x => x.slice(2)), ph4 = r.who.filter(x => x[0] === '4').map(x => x.slice(2));
  expect(ph0.length).toBe(2);
  expect(ph0[0]).not.toBe(ph0[1]);
  const rev = ph0.slice().reverse();
  expect(ph4).toEqual([...rev, ...rev]);
});

test('試合:線は1回に引ける長さまで、何本に分けて引いてもよい', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab; L.ui.speed = 0; L.showHome(null); L.ui.offTimer = false; L.ui.coins = false; L.startMatch(2);   // 置いた数を数えるのでステージのコインはなし
    const m = L.match, S = (poly) => L.strokeOf(poly), tk = () => m.ph * 100 + m.turn;
    const ink = L.RS.ink;
    // 3本で長さの上限を超える → 置けない
    const over = [S([[60, 200], [180, 200]]), S([[60, 300], [180, 300]]), S([[60, 400], [180, 400]])];
    L.applyAct({ k: 'place', by: L.curPlayer(), tk: tk(), p: ['line', over] });
    const a = [L.world.pieces.length, m.turn];
    // 2本(合計 約220px)→ 置ける。確定は下書きをまとめて送る
    L.ui.draft = [S([[60, 200], [160, 200]]), S([[300, 300], [410, 340]])];
    const len = L.ui.draft.reduce((s, p) => s + L.lenOf(p), 0);
    L.commitDraft();
    const b = [L.world.pieces.length, m.turn, L.ui.draft.length];
    // 次の人は前の人の線に重ねて引いてもよい
    L.ui.draft = [S([[100, 150], [100, 250]])]; L.commitDraft();
    return { ink, a, b, len, c: [L.world.pieces.length, m.ph], owners: L.world.pieces.map((p) => p.owner) };
  });
  expect(r.ink).toBe(300);
  expect(r.a).toEqual([0, 0]);
  expect(r.len).toBeLessThanOrEqual(r.ink);
  expect(r.b).toEqual([2, 1, 0]);
  expect(r.c).toEqual([3, 1]); // 前半の線は1人1回なので、2人引いたらギミックの段階へ
  expect(r.owners[0]).toBe(r.owners[1]); expect(r.owners[2]).not.toBe(r.owners[0]);
});

test('同じショットを繰り返しても結果が変わらない(サンプル・ランダム盤面)', async ({ page }) => {
  const ok = await page.evaluate(() => {
    const L = window.__lab;
    const boards = [L.sampleBoard(4)];
    const rw = L.newWorld(4); let s = 1; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    L.randomInto(rw, 14, true, R); boards.push(rw);
    for (const w0 of boards) for (let st = 0; st < 33; st += 4) for (const d of [1, -1]) {
      const a = L.cloneWorld(w0), b = L.cloneWorld(w0);
      L.runShot(a, st, d); L.runShot(b, st, d);
      if (L.hashOf(a) !== L.hashOf(b)) return `ずれ: 段${st} 向き${d}`;
    }
    return 'ok';
  });
  expect(ok).toBe('ok');
});

test('盤面コード:書き出して読み込むと同じ盤面になる', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, w = L.sampleBoard(4); L.runShot(w, 12, 1);
    const { w: w2 } = L.decode(L.encode(w, [3, 1]));
    return [L.hashOf(w), L.hashOf(w2)];
  });
  expect(r[1]).toBe(r[0]);
});

test('ページがエラーなく表示され、スクロールが出ない', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.reload(); await page.waitForTimeout(800);
  const [sh, ih] = await page.evaluate(() => [document.scrollingElement.scrollHeight, innerHeight]);
  expect(errors).toEqual([]);
  expect(sh).toBeLessThanOrEqual(ih);
});

test('メニューからラボ・オフライン対戦に入って線を引ける(描画のループが止まらない)', async ({ page, isMobile }) => {
  test.skip(isMobile, 'マウスでなぞる操作のテスト');
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.evaluate(() => { window.__lab.ui.coins = false; });   // 置いた数を数えるのでステージのコインはなし
  const draw = async () => {
    const [a, b] = await page.evaluate(() => [window.__lab.proj(150, 300), window.__lab.proj(330, 330)]);
    await page.mouse.move(a[0], a[1]); await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(a[0] + (b[0] - a[0]) * i / 12, a[1] + (b[1] - a[1]) * i / 12);
    await page.mouse.up(); await page.waitForTimeout(150);
  };
  await page.click('[data-go=lab]');
  await draw();
  expect(await page.evaluate(() => window.__lab.world.pieces.map((p) => p.kind))).toEqual(['line']);
  await page.evaluate(() => window.__lab.showHome('off'));
  await page.click('#hOffStart');
  await draw();
  expect(await page.evaluate(() => [window.__lab.world.pieces.length, window.__lab.ui.draft.length])).toEqual([0, 1]);
  await page.click('#inkOk');
  expect(await page.evaluate(() => [window.__lab.world.pieces.length, window.__lab.match.turn])).toEqual([1, 1]);
  expect(errors).toEqual([]);
});

test('ギミックは好きな位置と向きで置ける:回したゲート・自由な形のトンネル', async ({ page }) => {
  const r = await page.evaluate((src) => {
    const dropOn = eval(src), L = window.__lab;
    const tun = (pts) => ['tunnel', 0, pts[0][0], pts[0][1], 0, { pts: L.strokeOf(pts) }];
    // U字のトンネル:入口から下へ回って、入口より上の出口から下向きに出てゴールまで届く
    const u = dropOn([tun([[150, 300], [160, 430], [250, 460], [330, 260]])], 150);
    // 斜めのトンネルに落とした玉は、口のどこで入ったかを保って出口から出てくる
    const s = dropOn([['tunnel', 0, 200, 150, 0, { x2: 250, y2: 350 }]], 205);
    // 出口の真下に入口がある輪:同じ玉が入れるのは8回まで(無限に回らない)
    const loop = dropOn([tun([[270, 500], [330, 450], [330, 300], [270, 300]])], 270);
    // 縦にしたゲートにも当たる
    const g = dropOn([['gate', 30, 300, 200, 0]], 300);
    return { u: [u.ev.includes('tunIn') && u.ev.includes('tunOut'), u.tally[0] + u.tally[1]], s: s.outX !== null && Math.abs(s.outX - 255) < 20, loop: [loop.tunN, loop.tally[0] + loop.tally[1]], g: g.tally };
  }, dropOn.toString());
  expect(r.u).toEqual([true, 1]);
  expect(r.s).toBe(true);
  expect(r.loop).toEqual([8, 1]);
  expect(r.g).toEqual([0, 3]);
});

test('左右の端のやり直しゴール:入った玉はランダムな位置から打ち直し、結果は毎回同じ。幅0で無効', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab;
    const run = () => {
      const w = L.newWorld(2); const b = L.addBall(w, 20, 700, -50, 200); w.shot = b.id; w.res = null;
      const ev = []; let n = 0;
      while (w.balls.length && n < 5000) { L.tick(w); n++; for (const e of w.ev) if (e.t === 'refire' || e.t === 'goal') ev.push(e.t + ':' + Math.round(e.nx || e.x)); w.ev.length = 0; }
      return { ev: ev.join(','), res: w.res, hash: L.hashOf(w) };
    };
    const a = run(), b = run();
    L.RS.sideG = 0; const off = run(); L.RS.sideG = 0.125;
    return { a, same: JSON.stringify(a) === JSON.stringify(b), off };
  });
  expect(r.a.ev.startsWith('refire:')).toBe(true);
  expect(r.a.res).toMatch(/^g[01]$|^side$/);
  expect(r.same).toBe(true);
  expect(r.off.ev).toBe('goal:' + r.off.ev.split(':')[1]);
  expect(r.off.res).toBe('g0');
});

test('試合:落とす玉の数は開始時の設定に従う', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab; L.showHome(null);
    L.startMatch(2, { N: 2, seed: 3, wseed: 3, gap: 30, timer: 0, gb: 0, balls: [3, 7] });
    const a = [L.dropN(2), L.dropN(5)];
    L.startMatch(2, { N: 2, seed: 3, wseed: 3, gap: 30, timer: 0, gb: 0 });
    return [...a, L.dropN(2), L.dropN(5)];
  });
  expect(r).toEqual([3, 7, 15, 30]);
});

test('発射した玉が画面に描かれる', async ({ page }) => {
  await page.click('[data-go=lab]');
  await page.evaluate(() => { window.__lab.ui.speed = 0.5; window.__lab.shoot(); });
  await expect.poll(() => page.evaluate(() => window.__lab.ballObjs)).toBeGreaterThan(0);
});

test('トンネルは向き・形の制限なしで、なぞった長さだけ決まっている。入口は上から落ちてきた玉だけ入る。×3ゲートは下1/3に置けない', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, w = L.newWorld(2), T = { nextId: -1 };
    const v = (k, a, x, y, ex) => L.validate(w, L.makePiece(T, k, a, x, y, 0, ex));
    const t = (pts) => v('tunnel', 0, pts[0][0], pts[0][1], { pts: L.strokeOf(pts) });
    const w2 = L.newWorld(2); L.put(w2, L.makePiece(w2, 'tunnel', 0, 270, 400, 0, { pts: L.strokeOf([[270, 400], [270, 520]]) }));
    L.addBall(w2, 270, 430, 0, -400); const ev = []; for (let i = 0; i < 10; i++) { L.tick(w2); ev.push(...w2.ev.map((e) => e.t)); w2.ev.length = 0; }
    return {
      up: t([[200, 500], [250, 460], [280, 360]]), side: t([[120, 300], [300, 300]]), curve: t([[150, 200], [200, 230], [150, 265], [195, 290]]),   // どれも 200px(初期の上限)以内
      long: t([[100, 200], [400, 200], [400, 600]]), short: t([[200, 300], [200, 320]]), overlap: t([[200, 300], [230, 330], [210, 300]]),
      out: t([[200, 300], [200, 700]]), fromBelow: ev.includes('tunIn'),
      gateHi: v('gate', 0, 300, 300), gateLo: v('gate', 0, 300, 600),
    };
  });
  expect(r.curve).toBe('');
  expect(r.up).toContain('出口は入口より下'); expect(r.side).toContain('出口は入口より下');   // v0.26.0:出口は入口より下
  expect(r.long).toContain('長すぎ'); expect(r.short).toContain('短すぎ'); expect(r.overlap).toContain('重なって'); expect(r.out).toContain('はみ出');
  expect(r.fromBelow).toBe(false);
  expect(r.gateHi).toBe(''); expect(r.gateLo).toContain('点線より下');
});

test('×3の玉:バンパーの得点にも倍率が効き、やり直しゴールで打ち直しても倍率を保つ', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab;
    const w = L.newWorld(2); L.put(w, L.makePiece(w, 'gate', 0, 270, 150, 0), L.makePiece(w, 'bumper', 0, 270, 300, 1));
    L.addBall(w, 275, 40, 0, 0);
    let bump = null, n = 0; while (w.balls.length && n < 3000) { L.tick(w); n++; for (const e of w.ev) if (e.t === 'score') bump = e.v; w.ev.length = 0; }
    const w2 = L.newWorld(2), b = L.addBall(w2, 20, 700, -50, 200); b.val = 3;
    let rf = 0, goal = null; n = 0; while (w2.balls.length && n < 5000) { L.tick(w2); n++; for (const e of w2.ev) { if (e.t === 'refire') rf++; if (e.t === 'goal') goal = e.v; } w2.ev.length = 0; }
    return { bump, rf, goal };
  });
  expect(r.bump).toBe(3);
  expect(r.rf).toBeGreaterThan(0);
  expect([3, null]).toContain(r.goal);
});

test('試合:ギミックは全員が同時に置き、被った人は赤い所と被ったギミックを避けて置き直す(設定で順番にも戻せる)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab; L.ui.speed = 0; L.showHome(null); L.ui.coins = false; L.startMatch(3);
    const m = L.match, tk = () => L.turnKey();
    while (m.ph === 0) L.matchPass();
    // 1人目と2人目は重なる置き方(バンパーと×3ゲート)、3人目は離れた場所
    const plan = [['bumper', 0, 150, 300], ['gate', 0, 165, 300], ['bumper', 0, 400, 500]];
    const n0 = L.world.pieces.length, mid = [], seats = [];
    for (let i = 0; i < 3; i++) { const by = L.curPlayer(), a = plan[i]; seats.push(by); L.applyAct({ k: 'place', by, tk: tk(), p: [a[0], a[1], a[2], a[3], null] }); mid.push(L.world.pieces.length); }
    const after = L.world.pieces.slice(n0).map((p) => p.kind), rv = m.reveals[1];
    // 置き直し:被った2人だけ。赤い所(被った場所を広げた所)と、被ったギミック(バンパー・ゲート)は使えない
    const redo = { ph: m.ph, order: m.order.slice(), redo: m.redo, nz: L.world.excl.c.length, kinds: L.useKinds(L.world, seats[0]) };
    const p0 = seats[0], inZone = L.validate(L.world, L.makePiece({ nextId: -1 }, 'cannon', 0, 150, 330, p0)), ban = L.validate(L.world, L.makePiece({ nextId: -1 }, 'bumper', 0, 500, 200, p0));
    const ok = L.validate(L.world, L.makePiece({ nextId: -1 }, 'cannon', 0, 500, 200, p0));
    const o2 = m.order.slice();
    L.applyAct({ k: 'place', by: o2[0], tk: tk(), p: ['cannon', 0, 520, 200, null] });
    L.applyAct({ k: 'place', by: o2[1], tk: tk(), p: ['cannon', 0, 300, 420, null] });
    const after2 = L.world.pieces.slice(n0).map((p) => p.kind).sort();
    const res = { n0, mid, after, nClash: rv.clash.length, nPut: rv.put.length, redo, inZone, ban, ok, after2, more: rv.more && rv.more[0].put.length, ph: m.ph, excl: L.world.excl };
    // 設定を切ると、これまで通り1人ずつ順番に置く
    L.ui.simG = false; L.startMatch(2); const m2 = L.match; while (m2.ph === 0) L.matchPass();
    const by2 = L.curPlayer(); L.applyAct({ k: 'place', by: by2, tk: L.turnKey(), p: ['bumper', 0, 150, 300, null] });
    L.ui.simG = true;
    res.seq = [m2.simG, L.world.pieces.length, m2.ph];
    return res;
  });
  expect(r.mid).toEqual([r.n0, r.n0, r.n0 + 1]); // 全員がそろうまで盤面には出ない
  expect(r.after).toEqual(['bumper']);
  expect([r.nClash, r.nPut]).toEqual([2, 1]);
  expect(r.redo.ph).toBe(1); expect(r.redo.order.length).toBe(2); expect(r.redo.redo).toBe(1); expect(r.redo.nz).toBeGreaterThan(0);
  expect(r.redo.kinds).not.toContain('bumper'); expect(r.redo.kinds).not.toContain('gate'); expect(r.redo.kinds).toContain('cannon');
  expect(r.inZone).toContain('赤い所'); expect(r.ban).toContain('被ったギミック'); expect(r.ok).toBe('');
  expect(r.after2).toEqual(['bumper', 'cannon', 'cannon']); expect(r.more).toBe(2);
  expect(r.ph).toBe(2); expect(r.excl).toBeUndefined();
  expect(r.seq).toEqual([false, 1, 1]);
});

test('試合:ギミックの持ち時間は線より10秒長い(詳細ルールで変えられる)、ギミックを1人2個なら2回公開する', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab; L.ui.speed = 0; L.showHome(null);
    L.startMatch(2, { N: 2, seed: 5, wseed: 7, gap: 18, tsec: 20, coins: 0, flow: 'l1g2b5' });
    const m = L.match, lim = [L.turnLim()]; while (m.ph === 0) L.matchPass(); lim.push(L.turnLim());
    const put = (x, y) => { const by = L.curPlayer(); L.applyAct({ k: 'place', by, tk: L.turnKey(), p: ['bumper', 0, x + by * 200, y, null] }); };
    put(100, 300); put(100, 300); const n1 = L.world.pieces.length, ph1 = m.ph, round = m.round;
    put(100, 500); put(100, 500); const n2 = L.world.pieces.length;
    const g = L.match;
    L.startMatch(2, { N: 2, seed: 5, wseed: 7, gap: 18, tsec: 20, gplus: 0, coins: 0 }); while (L.match.ph === 0) L.matchPass();
    return { lim, n1, ph1, round, n2, ph: g.ph, lim0: L.turnLim(), txt: document.getElementById('mRule').textContent };
  });
  expect(r.lim).toEqual([20, 30]);
  expect([r.n1, r.ph1, r.round]).toEqual([2, 1, 1]);
  expect([r.n2, r.ph]).toEqual([4, 2]);
  expect(r.lim0).toBe(20);
  expect(r.txt).toContain('ギミック20秒');
});

test('CPU:同時配置のギミックは先読みで決めておき、番が来たらすぐ置く', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const L = window.__lab; L.ui.speed = 0; L.showHome(null); L.ui.cpuN = 1; L.ui.cpuLv = 1; L.ui.coins = false; L.ui.ordRnd = false; L.ui.ord = [0, 1];
    L.startMatch(2); const m = L.match, t0 = performance.now(), sl = (t) => new Promise((f) => setTimeout(f, t));
    while (m.ph === 0 && performance.now() - t0 < 30000) { if (!L.isCpu(L.curPlayer())) L.matchPass(); await sl(30); }
    // ギミックの段階:人(先手)が考えている間に、CPU の先読みが終わる
    const ph = m.ph, first = L.curPlayer(), t1 = performance.now();
    while (!Object.values(m.pre).every((J) => J.res !== undefined) && performance.now() - t1 < 30000) await sl(100);   // 先読みが終わるまで待つ(遅い端末では数秒かかる)
    const ready = Object.values(m.pre).every((J) => J.res !== undefined);
    L.matchPass(); const tTurn = performance.now();
    while (m.plans[1] === undefined && m.ph === 1 && performance.now() - tTurn < 10000) await sl(10);
    const c = m.cpuLast;
    L.ui.cpuN = 0; L.ui.ordRnd = true;
    return { ph, first, ready, how: c.how, gap: c.ts - c.tr };
  });
  expect([r.ph, r.first, r.ready, r.how]).toEqual([1, 0, true, 'pre']);
  expect(r.gap).toBeLessThan(200);   // 考え終わったらすぐ置く(先読みがなければ0.9秒待つ)
});
// 実時間を測るので、ほかのテスト(CPU の計算など)と同時に走って CPU が混むと外れることがある。外れたら2回までやり直す
test.describe(() => {
  test.describe.configure({ retries: 2 });

test('再生の長さは描画の回数(モニターの Hz・処理の重さ)によらず、経過時間で決まる', async ({ page }) => {
  const run = (busy) => page.evaluate(async (busy) => {
    const L = window.__lab; L.showHome(null); L.setFF(false); L.world = L.newWorld(2); L.changed(); L.ui.speed = 1; L.ui.mode = 'pick'; L.ui.pos = 2; L.ui.dir = 1;   // 同じ1球を比べるので、前のレールの盤面(首振りは撃つたびに向きが変わる)
    // 重い端末のまね:毎フレーム busy ミリ秒ふさいで、描画の回数を落とす
    let on = true, frames = 0;
    const hog = () => { if (!on) return; frames++; const t = performance.now(); while (performance.now() - t < busy); requestAnimationFrame(hog); };
    requestAnimationFrame(hog); await new Promise((r) => setTimeout(r, 100)); frames = 0;
    const t0 = performance.now(); L.shoot();
    while (L.world.balls.length) await new Promise((r) => setTimeout(r, 10));
    const sec = (performance.now() - t0) / 1000; on = false;
    return { sec, fps: frames / sec };
  }, busy);
  const a = await run(0), b = await run(50);
  expect(b.fps).toBeLessThan(Math.max(a.fps * 0.75, 21));      // 描画の回数はちゃんと減っている(50ms ふさげば最大20回/秒。マシンが混んで a も遅いときの外れを防ぐ)
  expect(Math.abs(b.sec - a.sec) / a.sec).toBeLessThan(0.2);    // それでも再生の長さはほぼ同じ
});
});

test('ゴールの演出:止めても落下全体の長さはほぼ同じ。数字と積み上がりは得点に追いつく', async ({ page }) => {
  const run = (on) => page.evaluate(async (on) => {
    const L = window.__lab; L.showHome(null); L.setJuice(on); L.setFF(false);
    L.world = L.newWorld(2); L.changed(); L.ui.speed = 1; L.ui.mode = 'pick';
    const t0 = performance.now();
    for (let i = 0; i < 8; i++) { L.ui.pos = 2 + i * 4; L.ui.dir = i % 2 ? 1 : -1; L.shoot(); }
    while (L.world.balls.length) await new Promise((r) => setTimeout(r, 10));
    const sec = (performance.now() - t0) / 1000;
    await new Promise((r) => setTimeout(r, 800));
    return { sec, tally: L.world.tally.slice(0, 2), goals: L.goals, hash: L.hashOf(L.world) };
  }, on);
  const off = await run(false), on = await run(true);
  expect(on.hash).toBe(off.hash);                                   // 結果は変わらない
  expect(Math.abs(on.sec - off.sec)).toBeLessThan(0.6);              // 止めた分は取り返す
  for (const [o, shown, pile, cap] of on.goals) { expect(shown).toBe(on.tally[o]); expect(pile).toBe(Math.min(cap, shown)); }
  await page.evaluate(() => window.__lab.setJuice(true));
});

test('試合の画面:その手番に使う物だけが出る(ラボ専用の操作は隠れる)。最下部に進みの帯', async ({ page }) => {
  const vis = () => page.evaluate(() => {
    const s = (id) => !document.getElementById(id).hidden;
    return { tab: s('tabSeg'), owners: s('owners'), pal: s('palette'), ink: s('inkRow'), info: s('mInfo'), undo: s('undo'), rot: s('rotR'), shoot: s('fabShoot'), flow: s('flow'), wShoot: !document.querySelector('#wtabs [data-s=shoot]').hidden, labBoard: s('labBoard'), banner: document.getElementById('banner').textContent };
  });
  await page.click('[data-go=lab]');
  expect(await vis()).toMatchObject({ tab: true, owners: true, pal: true, ink: false, info: false, undo: true, shoot: true, flow: false, wShoot: true, labBoard: true });
  await page.evaluate(() => { window.__lab.ui.offTimer = false; window.__lab.startMatch(2); });
  // 線の手番:上にインクの残り、下は取り消し・確定だけ(道具の帯はない)
  const pen = await vis();
  expect(pen).toMatchObject({ pal: false, ink: true, undo: true, rot: false, shoot: false, flow: true, wShoot: false, labBoard: false });
  expect(pen.banner).not.toMatch(/\d\/6/);   // 「1/6」のような進みの表記は帯に出さない
  expect(await page.locator('#flow .st').count()).toBe(6);
  expect(await page.locator('#flow .st.now .od b').count()).toBe(2);
  await page.evaluate(() => { window.__lab.matchPass(); window.__lab.matchPass(); });
  // ギミックの手番:ギミックの一覧と一言、回転
  expect(await vis()).toMatchObject({ pal: true, tab: false, owners: false, ink: false, info: true, undo: false, rot: true, shoot: false });
  await page.evaluate(() => { window.__lab.matchPass(); window.__lab.matchPass(); });
  // 落とす段階:「落とす!」のボタンだけ
  expect(await vis()).toMatchObject({ pal: false, ink: false, undo: false, rot: false, shoot: true, flow: true });
  expect(await page.locator('#fabShoot').textContent()).toContain('落とす!');
  expect(await page.locator('#flow .st.done').count()).toBe(2);
});

test('CPU:同じ盤面・同じ種なら毎回同じ手で、置ける線・ギミックを返す', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, w0 = L.sampleBoard(4), out = [];
    for (const what of ['t', 'g']) {
      const a = L.cpuThinkNow(L.cloneWorld(w0), 1, 0, what, [5, 1, 0]), b = L.cpuThinkNow(L.cloneWorld(w0), 1, 0, what, [5, 1, 0]);
      let ok = !!a;
      if (a && what === 't') { let ink = 0; for (const pts of a[1]) { ok = ok && !L.validate(w0, L.makeLine({ nextId: -1 }, pts, 1)); ink += L.lenOf(pts); } ok = ok && ink <= L.RS.ink + 0.5; }
      if (a && what === 'g') ok = !L.validate(w0, L.makePiece({ nextId: -1 }, a[0], a[1], a[2], a[3], 1, a[4]));
      out.push([JSON.stringify(a) === JSON.stringify(b), ok]);
    }
    return out;
  });
  expect(r).toEqual([[true, true], [true, true]]);
});

test('CPU:オフライン対戦で CPU が自分の番に線とギミックを置き、試合が最後まで進む', async ({ page }) => {
  test.setTimeout(150000);
  await page.evaluate(() => { const L = window.__lab; L.ui.speed = 0; L.ui.cpuN = 1; L.ui.cpuLv = 0; L.ui.offTimer = false; L.showHome(null); L.startMatch(2); });
  expect(await page.evaluate(() => window.__lab.match.cpu)).toEqual([false, true]);
  // 人(席0)はパスし、落とす段階は落とす。CPU(席1)は自分で考えて置く
  await page.waitForFunction(() => { const L = window.__lab, m = L.match; if (m.done) return true; if (L.FLOW[m.ph].k === 'drop') L.matchDrop(); else if (L.curPlayer() === 0) L.matchPass(); return false; }, null, { timeout: 140000, polling: 200 });
  const kinds = await page.evaluate(() => window.__lab.world.pieces.filter((p) => p.owner === 1).map((p) => p.kind));
  expect(kinds).toContain('line');
  // ギミックは公開の記録で見る(UFO・ドリルのボタンやピニャータは、当たると盤面から消えるため)
  const put = await page.evaluate(() => Object.values(window.__lab.match.reveals).map((r) => [r, ...(r.more || [])].some((x) => x.put.includes(1))));
  expect(put).toEqual([true, true]);
});

test('CPU:先読み(同じ盤面)を使っても、使わないときと同じ手になる。タイプごとに置ける手を返す', async ({ page }) => {
  test.setTimeout(120000);
  const r = await page.evaluate(() => {
    const L = window.__lab, w0 = L.sampleBoard(2), out = [];
    for (const ty of [0, 2]) for (const what of ['t', 'g']) {
      const a = L.cpuThinkNow(L.cloneWorld(w0), 1, 0, what, [7, 1, 0], false, { ty, nd: 15 });
      const pre = { g: L.cpuGen(L.cloneWorld(w0), 1, 0, ty, what, [7, 1, 0], 15, null), res: undefined };
      const b = L.cpuThinkNow(L.cloneWorld(w0), 1, 0, what, [7, 1, 0], false, { ty, nd: 15, pre });
      let ok = true;
      if (a && what === 't') for (const pts of a[1]) ok = ok && !L.validate(w0, L.makeLine({ nextId: -1 }, pts, 1));
      if (a && what === 'g') ok = !L.validate(w0, L.makePiece({ nextId: -1 }, a[0], a[1], a[2], a[3], 1, a[4]));
      out.push(JSON.stringify(a) === JSON.stringify(b) && ok);
    }
    return out;
  });
  expect(r).toEqual([true, true, true, true]);
});

test('CPU どうしの試合:先読みあり・タイプ違いでも、同じ種なら同じ結果', async ({ page }) => {
  test.setTimeout(120000);
  const r = await page.evaluate(() => {
    const L = window.__lab, o = { tys: [2, 1], balls: [3, 3] };
    return [JSON.stringify(L.cpuDuel(42, [0, 0], o)), JSON.stringify(L.cpuDuel(42, [0, 0], o))];
  });
  expect(r[0]).toBe(r[1]);
});

test('置く順の指定:オフラインは席の並び、1回目の落下のあとは逆。オンラインはネットの番号を席に直す', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, out = [];
    L.ui.ordRnd = false; L.ui.ord = [2, 0, 1]; L.ui.cpuN = 0; L.showHome(null); L.startMatch(3);
    out.push(L.match.order.slice(), L.phaseOrder(4));
    L.ui.ordRnd = true; L.startMatch(3); out.push(L.match.ord0);
    L.startMatch(0, { N: 3, seed: 5, wseed: 1, gap: 18, net: 1, me: 0, ord: 77, po: [2, 0, 1], names: ['a', 'b', 'c'] });
    out.push(L.match.order.slice(), [2, 0, 1].map((id) => L.match.seat[id]));
    L.startMatch(0, { N: 3, seed: 5, wseed: 1, gap: 18, net: 1, me: 0, ord: 77, po: [0, 0, 1], names: ['a', 'b', 'c'] });
    out.push(L.match.ord0);
    return out;
  });
  expect(r[0]).toEqual([2, 0, 1]);
  expect(r[1]).toEqual([1, 0, 2]);
  expect(r[2]).toBeNull();
  expect(r[3]).toEqual(r[4]);
  expect(r[5]).toBeNull();
});

test('ゴールの並び:左から何番目のゴールが誰のものか。試合では置く順と同じ並び。席の順のままならハッシュは前と同じ。盤面コードにも残る', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, out = [];
    const w = L.newWorld(3), h0 = L.hashOf(w);
    w.go = [2, 0, 1];
    out.push(L.hashOf(w) !== h0);
    // 一番左のゴールに玉を落とす → 席2の点
    const b = L.addBall(w, 270, 760, 0, 200);   // 真ん中のゴール → 席 go[1]=0
    let n = 0; while (w.balls.length && n < 300) { L.tick(w); n++; }
    out.push(w.tally.slice(0, 3));
    const w2 = L.decode(L.encode(w, [0, 1])).w;
    out.push(w2.go, L.decode(L.encode(L.newWorld(3), [0, 1])).w.go === undefined);
    // 試合:ゴールは置く順と同じ並び(左から1番目に置く人)
    L.ui.cpuN = 0; L.ui.ordRnd = false; L.ui.ord = [1, 2, 0]; L.showHome(null); L.startMatch(3);
    out.push(L.world.go, [0, 1, 2].map((s) => L.gOwn(L.world, s)));
    L.ui.ord = [0, 1, 2]; L.startMatch(3); out.push(L.world.go === undefined);
    // オンライン:置く順(ネットの番号の並び → 席)と同じ
    L.startMatch(0, { N: 3, seed: 5, wseed: 1, gap: 18, net: 1, me: 0, ord: 77, po: [2, 0, 1], names: ['a', 'b', 'c'] });
    out.push(JSON.stringify(L.world.go || [0, 1, 2]) === JSON.stringify([2, 0, 1].map((id) => L.match.seat[id])));
    // ランダムな順でも、ゴールは置く順と同じ
    L.exitMatch(); L.ui.ordRnd = true; L.showHome(null); L.startMatch(3);
    out.push(JSON.stringify(L.world.go || [0, 1, 2]) === JSON.stringify(L.phaseOrder(0)));
    return out;
  });
  expect(r[0]).toBe(true);
  expect(r[1][0]).toBeGreaterThan(0);
  expect(r[1][1] + r[1][2]).toBe(0);
  expect(r[2]).toEqual([2, 0, 1]);
  expect(r[3]).toBe(true);
  expect(r[4]).toEqual([1, 2, 0]);
  expect(r[5]).toEqual([1, 2, 0]);
  expect(r[6]).toBe(true);
  expect(r[7]).toBe(true);
  expect(r[8]).toBe(true);
});

test('バンパー:やり直しゴールから打ち直した玉は、同じバンパーでもう一度点が入る(打ち直す前は1回だけ)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, w = L.newWorld(2), p = L.makePiece(w, 'bumper', 0, 270, 400, 1, null); L.put(w, p);
    const b = L.addBall(w, 270, 340, 0, 300);
    // 玉をバンパーの真上に戻して落とし、バンパーの得点(score の出来事)を数える
    const drop = () => { b.dead = null; if (!w.balls.includes(b)) w.balls.push(b); b.x = 270; b.y = 340; b.vx = 0; b.vy = 300; let n = 0, k = 0; while (n < 60) { L.tick(w); for (const e of w.ev) if (e.t === 'score') k++; w.ev.length = 0; n++; } return k; };
    const t1 = drop(), t2 = drop();
    L.refire(w, b); const t3 = drop();
    return [t1, t2, t3];
  });
  expect(r).toEqual([1, 0, 1]);
});

test('18点以上の玉は燃える(火の粉が出る。描画だけで、結果は変わらない)', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const L = window.__lab; L.showHome(null);
    const a = L.addBall(L.world, 330, 380, 0, 0); a.val = L.FIRE_V - 1;
    await new Promise((res) => setTimeout(res, 300)); const cold = L.fireN;
    a.val = L.FIRE_V; await new Promise((res) => setTimeout(res, 300)); const hot = L.fireN;
    return [cold, hot];
  });
  expect(r[0]).toBe(0);
  expect(r[1]).toBeGreaterThan(0);
});

test('早送り:玉の数が変わらない間は再生が速くなる(結果は同じ)', async ({ page }) => {
  const run = (on) => page.evaluate(async (on) => {
    const L = window.__lab; L.showHome(null); L.setFF(on); L.world = L.newWorld(2); L.RS.g = 300; L.changed(); L.ui.speed = 1; L.ui.mode = 'pick'; L.ui.pos = 10; L.ui.dir = 1;
    L.shoot(); let mx = 1; await new Promise((r) => setTimeout(r, 50));
    while (L.world.balls.length) { mx = Math.max(mx, L.ff); await new Promise((r) => setTimeout(r, 20)); }
    L.RS.g = L.RS0.g; return { mx, t: L.world.tally.slice(0, 2), m: [L.ffMul(0), L.ffMul(2.5), L.ffMul(4.5), L.ffMul(99)] };
  }, on);
  const a = await run(true), b = await run(false);
  expect(a.mx).toBeGreaterThanOrEqual(2);
  expect(b.mx).toBe(1);
  expect(a.t).toEqual(b.t);
  expect(a.m).toEqual([1, 2, 4, 8]);
});

test('新しいギミック:送風機は帯の中の玉を押す・分裂ゲートで玉が2つに・ブラックホールは置いた人のゴールの上から落とし直す・コインで玉に+5', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, out = {};
    const run = (w, n) => { let k = 0; const ev = []; while (k < n && w.balls.length) { L.tick(w); for (const e of w.ev) ev.push(e.t); w.ev.length = 0; w.done.length = 0; k++; } return ev; };
    // 送風機(上向き=90)の帯の中に落とした玉は、送風機なしより上にいる
    const yAt = (fan) => { const w = L.newWorld(2); if (fan) L.put(w, L.makePiece(w, 'fan', 90, 270, 600, 0)); const b = L.addBall(w, 270, 480, 0, 0); run(w, 20); return b.y; };
    out.fan = [yAt(true), yAt(false)];
    // 分裂ゲート(横向き)を通ると2つになり、点は同じ
    { const w = L.newWorld(2); L.put(w, L.makePiece(w, 'split', 0, 270, 300, 0)); const b = L.addBall(w, 270, 260, 0, 200); b.val = 3; const ev = run(w, 10);
      out.split = [w.balls.length, w.balls.map((x) => x.val), ev.filter((t) => t === 'split').length, Math.sign(w.balls[0].vx) !== Math.sign(w.balls[1].vx)]; }
    // ブラックホール:中心へ吸い込まれた玉は、置いた人(席1)のゴールの真上に戻る
    { const w = L.newWorld(2); L.put(w, L.makePiece(w, 'hole', 0, 270, 400, 1)); const b = L.addBall(w, 300, 370, 0, 0); let k = 0, at = null;
      while (k < 120 && !at) { L.tick(w); if (w.ev.some((e) => e.t === 'hole')) at = [Math.round(b.x), Math.round(b.y), b.bh]; w.ev.length = 0; k++; }
      const gm = (() => { const s = L.gOwn ? [0, 1].find((i) => L.gOwn(w, i) === 1) : 1; return s; })();
      out.hole = { at, slot: gm }; }
    // コイン:触れた玉の点に+5、コインは消える。持ち主はだれでもない(-1)。プレイヤーは置けない
    { const w = L.newWorld(2); const c = L.makePiece(w, 'coin', 0, 270, 300, 1); L.put(w, c); const b = L.addBall(w, 270, 250, 0, 200); run(w, 30);
      out.coin = [c.owner, b.val, w.pieces.length]; }
    // 試合:種からコインを3枚(同じ種なら同じ位置)。コインを置く行動は受け付けない
    L.ui.coins = true; L.showHome(null);
    L.startMatch(0, { N: 2, seed: 99, wseed: 1, gap: 18, coins: 3 }); const a = JSON.stringify(L.world.pieces.map((p) => [p.kind, p.x, p.y, p.owner]));
    L.startMatch(0, { N: 2, seed: 99, wseed: 1, gap: 18, coins: 3 }); const b2 = JSON.stringify(L.world.pieces.map((p) => [p.kind, p.x, p.y, p.owner]));
    out.match = [L.world.pieces.filter((p) => p.kind === 'coin').length, a === b2, L.world.pieces.every((p) => p.owner === -1)];
    const code = L.decode(L.encode(L.world, [0, 1])).w; out.code = code.pieces.map((p) => [p.kind, p.owner]);
    return out;
  });
  expect(r.fan[0]).toBeLessThan(r.fan[1] - 20);
  expect(r.split).toEqual([2, [3, 3], 1, true]);
  expect(r.hole.at).not.toBeNull();
  expect(r.hole.at[1]).toBeLessThan(50);   // 上(RAILY=40)から落とし直す(同じティックの残りのサブステップで少し落ちる)
  expect(r.hole.at[2]).toBe(1);
  expect(r.coin).toEqual([-1, 6, 0]);
  expect(r.match).toEqual([3, true, true]);
  expect(r.code).toEqual([['coin', -1], ['coin', -1], ['coin', -1]]);
});

test('どのギミックも描画でエラーを出さない', async ({ page }) => {
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  const kinds = await page.evaluate(() => {
    const L = window.__lab, w = L.world, ks = Object.keys(L.GIM);
    ks.forEach((k, i) => { const x = 90 + (i % 4) * 120, y = 220 + Math.floor(i / 4) * 200;
      L.put(w, L.makePiece(w, k, 0, x, y, 0)); });
    L.changed(); return ks;
  });
  await page.waitForTimeout(600);
  expect(kinds.length).toBeGreaterThanOrEqual(8);
  expect(errs).toEqual([]);
});

test('ギミック追加2:磁石・低重力・ピニャータ・鬼の首・一方通行の柵・かくれ線', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, out = {};
    const run = (w, n, f) => { const ev = []; for (let k = 0; k < n && w.balls.length; k++) { L.tick(w); for (const e of w.ev) ev.push(e); w.ev.length = 0; w.done.length = 0; if (f) f(k); } return ev; };
    // 磁石:2点以上の玉は近づき、1点の玉は離れる(重力なしで比べる)
    const g0 = L.RS.g; L.RS.g = 0;
    const magD = (val) => { const w = L.newWorld(2); L.put(w, L.makePiece(w, 'magnet', 0, 270, 400, 0)); const b = L.addBall(w, 350, 400, 0, 0); b.val = val; run(w, 15); return Math.round(Math.abs(b.x - 270)); };
    out.mag = [magD(2), magD(1)];
    L.RS.g = g0;
    // 低重力:円の中では落ちるのが遅い
    const fall = (on) => { const w = L.newWorld(2); if (on) L.put(w, L.makePiece(w, 'lowg', 0, 270, 400, 0)); const b = L.addBall(w, 270, 360, 0, 0); run(w, 20); return b.y; };
    out.lowg = [fall(true), fall(false)];
    // ピニャータ:10回当たると壊れて、玉8個とコイン3枚が出る
    { const w = L.newWorld(2); const p = L.makePiece(w, 'pinata', 0, 270, 400, 0); L.put(w, p); p.hp = 10; L.addBall(w, 270, 340, 0, 300); const ev = run(w, 30);
      out.pin = [ev.filter((e) => e.t === 'pinata').length, w.pieces.filter((q) => q.kind === 'coin').length, w.pieces.some((q) => q.kind === 'pinata'), w.balls.length >= 8]; }
    // 鬼の首(右向き):火を吹いている間に火の中へ入った玉は消える。吹いていない間は消えない
    const oni = (t0) => { const w = L.newWorld(2); w.tick = t0; L.put(w, L.makePiece(w, 'oni', 0, 200, 400, 0)); const b = L.addBall(w, 280, 395, 0, -60); const ev = run(w, 3); return ev.some((e) => e.t === 'vanish' && e.why === 'fire'); };
    out.oni = [oni(110), oni(0)];
    // 一方通行の柵(横向き a=0 は下向きに通れる):上から落ちる玉は通り抜け、下から上がる玉ははね返る
    const ow = (y, vy) => { const w = L.newWorld(2); L.put(w, L.makePiece(w, 'oneway', 0, 270, 400, 0)); const b = L.addBall(w, 270, y, 0, vy); const g1 = L.RS.g; L.RS.g = 0; run(w, 20); L.RS.g = g1; return Math.round(b.y); };
    out.ow = [ow(370, 300) > 400, ow(430, -300) > 400];
    // かくれ線:重なりの判定に入らない。玉が当たると見えるようになる(st.seen)
    { const w = L.newWorld(2); const h = L.makePiece(w, 'hidden', 0, 220, 400, 0, { pts: L.strokeOf([[220, 400], [270, 410], [320, 400]]) }); L.put(w, h);
      const over = L.validate(w, L.makePiece(w, 'bumper', 0, 270, 400, 1)); const b = L.addBall(w, 270, 360, 0, 200); const ev = run(w, 20);
      out.hid = [over, h.st.seen, ev.some((e) => e.t === 'reveal'), b.vy < 0 || b.y < 400]; }
    return out;
  });
  expect(r.mag[0]).toBeLessThan(80);
  expect(r.mag[1]).toBeGreaterThan(80);
  expect(r.lowg[0]).toBeLessThan(r.lowg[1] - 10);
  expect(r.pin).toEqual([1, 3, false, true]);
  expect(r.oni).toEqual([true, false]);
  expect(r.ow).toEqual([true, true]);   // 上から来た玉は抜けて下へ、下から来た玉ははね返って下に残る
  expect(r.hid).toEqual(['', 1, true, true]);
});

test('基本セットのみ:バンパー・×3ゲート・大砲・トンネル以外は置けない(道具にも出ない)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab; L.ui.speed = 0; L.showHome(null); L.ui.coins = false; L.ui.simG = false;
    L.startMatch(0, { N: 2, seed: 5, wseed: 1, gap: 18, coins: 0, basic: true, simG: false });
    const m = L.match; while (m.ph === 0) L.matchPass();
    const kinds = L.world.kinds, n0 = L.world.pieces.length, tk = () => m.ph * 100 + m.turn;
    const tools = [...document.querySelectorAll('#tools [data-t]')].map((b) => b.dataset.t);
    L.applyAct({ k: 'place', by: L.curPlayer(), tk: tk(), p: ['fan', 90, 150, 300, null] }); const n1 = L.world.pieces.length;
    L.applyAct({ k: 'place', by: L.curPlayer(), tk: tk(), p: ['bumper', 0, 150, 300, null] }); const n2 = L.world.pieces.length;
    const ui = L.ui; ui.coins = true; ui.simG = true;
    return { kinds, tools, n: [n1 - n0, n2 - n0], tool: ui.tool };
  });
  expect(r.kinds).toEqual(['bumper', 'gate', 'cannon', 'tunnel']);
  expect(r.tools.filter((t) => t !== 'pen' && t !== 'erase').sort()).toEqual(['bumper', 'cannon', 'gate', 'tunnel']);
  expect(r.n).toEqual([0, 1]);
});

test('かくれ線:試合中は置いた人にしか見えず、玉が当たると全員に見える。相手のかくれ線の上にも置ける', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const L = window.__lab; L.ui.speed = 0; L.showHome(null); L.ui.coins = false;
    L.startMatch(0, { N: 2, seed: 5, wseed: 1, gap: 18, coins: 0, cpuN: 1, simG: false });   // 席0が人、席1が CPU
    const w = L.world, mine = L.makePiece(w, 'hidden', 0, 120, 300, 0, { pts: L.strokeOf([[120, 300], [180, 300]]) }), cpus = L.makePiece(w, 'hidden', 0, 370, 300, 1, { pts: L.strokeOf([[370, 300], [430, 330]]) }); L.put(w, mine, cpus); L.changed();
    await new Promise((f) => setTimeout(f, 200));
    const seen0 = [L.sees(mine), L.sees(cpus)];
    const over = L.validate(w, L.makePiece(w, 'bumper', 0, 400, 300, 0));   // 相手のかくれ線に重ねても置ける
    cpus.st.seen = 1; L.changed();
    const ui = L.ui; ui.coins = true;
    return { seen0, over, seenAfter: cpus.st.seen === 1 };
  });
  expect(r.seen0).toEqual([true, false]);
  expect(r.over).toBe('');
});

test('かくれ線はなぞって引く(長さの上限あり)・鬼の首の火は線とギミックも焼く・ブラックホールに長くいる玉は吸い込まれる', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, out = {};
    // かくれ線:曲がった線も引ける。長すぎる・短すぎるのは置けない
    { const w = L.newWorld(2); const mk = (pts) => L.makePiece(w, 'hidden', 0, pts[0][0], pts[0][1], 0, { pts: L.strokeOf(pts) });
      out.hid = [L.validate(w, mk([[100, 300], [160, 340], [220, 300]])), L.validate(w, mk([[60, 300], [480, 300]])) !== '', L.validate(w, mk([[100, 300], [110, 300]])) !== ''];
      const p = mk([[100, 300], [160, 340], [220, 300]]); out.hidShapes = L.GIM.hidden.shapes(p).length > 5; }
    // 鬼の首(右向き)が火を吹いている間、火の中の線とバンパーの耐久が減る。火の外は減らない
    { const w = L.newWorld(2); w.tick = 100; const oni = L.makePiece(w, 'oni', 0, 150, 400, 0), bp = L.makePiece(w, 'bumper', 0, 250, 400, 1), far = L.makePiece(w, 'bumper', 0, 250, 550, 1), ln = L.makeLine(w, L.strokeOf([[230, 380], [230, 420]]), 1);
      L.put(w, oni, bp, far, ln); for (let k = 0; k < 30; k++) L.tick(w);
      out.oni = [bp.hp < 100, far.hp, ln.hp.some((v) => v < 100)]; }
    // ブラックホール:中心に届かなくても、引力圏に1秒以上いれば吸い込む。回数を使い切った玉は引き寄せない
    { const w = L.newWorld(2); L.put(w, L.makePiece(w, 'hole', 0, 270, 400, 0)); const g0 = L.RS.g; L.RS.g = 0;
      const b = L.addBall(w, 330, 400, 0, 0); b.bht = 0; let got = false; for (let k = 0; k < 90 && !got; k++) { L.tick(w); got = w.ev.some((e) => e.t === 'hole'); w.ev.length = 0; }
      const c = L.addBall(w, 330, 400, 0, 0); c.bh = 3; for (let k = 0; k < 20; k++) { L.tick(w); w.ev.length = 0; }
      L.RS.g = g0; out.hole = [got, Math.round(c.x)]; }
    return out;
  });
  expect(r.hid).toEqual(['', true, true]);
  expect(r.hidShapes).toBe(true);
  expect(r.oni).toEqual([true, 100, true]);
  expect(r.hole).toEqual([true, 330]);
});

test('アイテム図鑑:線とすべてのギミックに説明がある。試合でギミックを選ぶと手番の帯に説明が出る', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const L = window.__lab, keys = Object.keys(L.GIM);
    const noDesc = keys.filter((k) => !L.GIM[k].desc);
    L.showHome('dex'); const home = document.querySelectorAll('#hDex .dexI').length; L.showHome(null);
    L.ui.speed = 0; L.ui.coins = false; L.ui.simG = false;
    L.startMatch(0, { N: 2, seed: 5, wseed: 1, gap: 18, coins: 0, basic: true, simG: false });
    const m = L.match; while (m.ph === 0) L.matchPass();
    document.querySelector('#tools [data-t="cannon"]').click(); await new Promise((f) => setTimeout(f, 50));
    const info = document.getElementById('mInfo'), shown = !info.hidden && info.textContent.includes(L.GIM.cannon.desc);
    document.getElementById('menuB').click(); document.querySelector('#wtabs [data-s="dex"]').click();
    const menu = document.querySelectorAll('#mDex .dexI').length, off = document.querySelectorAll('#mDex .dexI.off').length;
    const ui = L.ui; ui.coins = true; ui.simG = true;
    return { noDesc, n: keys.length, home, shown, menu, off };
  });
  expect(r.noDesc).toEqual([]);
  expect(r.home).toBe(r.n + 1);
  expect(r.menu).toBe(r.n + 1);
  expect(r.shown).toBe(true);
  expect(r.off).toBe(r.n - 4 - 1);   // 基本セットのみの試合:基本の4つとステージ(コイン)以外は薄く出る
});

test('詳細ルール:持ち時間・コインの数・インク・トンネル・倍率・使えるギミックが試合に効き、抜けると物理の値は元に戻る', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, RS = L.RS, ink0 = RS.ink;
    L.showHome(null); L.ui.speed = 0;
    L.startMatch(0, { N: 2, seed: 5, wseed: 1, gap: 18, tsec: 45, coins: 6, kinds: ['bumper', 'oni'], rs: { ink: 450, tunInk: 200, gateM: 4 } });
    const a = [L.match.limit, L.world.pieces.filter((p) => p.kind === 'coin').length, RS.ink, RS.tunInk, RS.gateM, L.world.kinds];
    const t0 = L.match.limit;
    L.startMatch(0, { N: 2, seed: 5, wseed: 1, gap: 18, tsec: 0, coins: 0, kinds: null });   // 持ち時間なし・ギミックは全部
    const b = [L.match.limit, L.world.kinds || null];
    L.showHome('top'); document.querySelector('[data-go="lab"]').click();
    return { a, b, back: [RS.ink === ink0, L.match], t0 };
  });
  expect(r.a).toEqual([45, 6, 450, 200, 4, ['bumper', 'oni']]);
  expect(r.b).toEqual([0, null]);
  expect(r.back).toEqual([true, null]);
});

test('線とトンネルは、ほかのギミックに重なる直前で止まり、そこまでで置ける', async ({ page }) => {
  const setup = async (tool) => page.evaluate((t) => { const L = window.__lab; L.showHome(null); const w = L.world; w.pieces.length = 0; L.put(w, L.makePiece(w, 'bumper', 0, 300, 400, 1)); L.ui.tool = t; L.ui.tab = t === 'pen' ? 't' : 'g'; L.changed(); }, tool);
  const drag = async (pts) => {
    const sp = await page.evaluate((q) => q.map((z) => window.__lab.proj(z[0], z[1], 2.4)), pts);
    await page.mouse.move(sp[0][0], sp[0][1]); await page.mouse.down();
    for (const z of sp.slice(1)) await page.mouse.move(z[0], z[1], { steps: 12 });
    await page.mouse.up(); await page.waitForTimeout(100);
  };
  await setup('pen'); await drag([[150, 400], [300, 400], [420, 400]]);   // バンパーを横切る線
  const line = await page.evaluate(() => window.__lab.world.pieces.filter((p) => p.kind === 'line').map((p) => [p.pts.length, Math.max(...p.pts.map((q) => q[0]))]));
  await setup('tunnel'); const id0 = await page.evaluate(() => window.__lab.world.nextId);
  await drag([[150, 250], [300, 300], [300, 400]]);   // 出口の口がバンパーに重なる所まで
  expect(await page.evaluate(() => window.__lab.world.pieces.filter((p) => p.kind === 'tunnel').length)).toBe(0);   // 引いただけでは置かれない(仮置き)
  await page.click('#placeBtn');   // 決定(ここに置く)で置く
  // なぞっている間の確かめで盤面の ID の番号を使わない(置いた1つ分だけ進む。進むと玉の ID がずれ、オンラインで同期ずれになっていた)
  expect(await page.evaluate(() => window.__lab.world.nextId)).toBe(id0 + 1);
  const tun = await page.evaluate(() => window.__lab.world.pieces.filter((p) => p.kind === 'tunnel').map((p) => [p.st.y2 < 400, p.st.pts.length > 3]));
  expect(line.length).toBe(1);
  expect(line[0][1]).toBeLessThan(300 - 12);   // バンパーの手前で止まる
  expect(tun).toEqual([[true, true]]);
  // トンネルは線では止まらない:縦の線をまたいで、その先まで引ける(止めたことの文字も出さない)
  await page.evaluate(() => { const L = window.__lab, w = L.world; w.pieces.length = 0; L.put(w, L.makeLine(w, L.strokeOf([[300, 200], [300, 450]]), 1)); L.ui.tool = 'tunnel'; L.ui.tab = 'g'; L.changed(); });
  await drag([[150, 280], [250, 300], [420, 320]]); await page.click('#placeBtn');   // 出口は入口より下
  const t2 = await page.evaluate(() => window.__lab.world.pieces.filter((p) => p.kind === 'tunnel').map((p) => p.st.x2));
  expect(t2.length).toBe(1); expect(t2[0]).toBeGreaterThan(330);
  expect(await page.locator('body').textContent()).not.toContain('止めました');
});

test('試合の流れ:文字列で指定でき、書き方が正しくなければ標準', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab; L.showHome(null); L.ui.speed = 0; L.ui.coins = false;
    L.startMatch(0, { N: 2, seed: 5, wseed: 1, gap: 18, coins: 0, flow: 'g2b10l1b5' });
    const a = L.FLOW.map((f) => f.k === 'drop' ? 'b' + f.n : (f.what === 't' ? 'l' : 'g') + f.rounds).join(''), ph0 = L.FLOW[L.match.ph].what;
    L.startMatch(0, { N: 2, seed: 5, wseed: 1, gap: 18, coins: 0, flow: 'l1g1' });   // 最後が b でないので標準
    const b = L.FLOW.length;
    const d1 = L.cpuDuel(4, [0, 0], { pre: false, flow: 'l1b8', coins: 0 }), d2 = L.cpuDuel(4, [0, 0], { pre: false, flow: 'l1b8', coins: 0 });
    L.ui.coins = true;
    return { a, ph0, b, same: JSON.stringify(d1) === JSON.stringify(d2), after: L.FLOW.length };
  });
  expect(r.a).toBe('g2b10l1b5');
  expect(r.ph0).toBe('g');
  expect(r.b).toBe(6);
  expect(r.same).toBe(true);
  expect(r.after).toBe(6);
});

test('×3ゲートを置けない範囲の線は、盤面の下1/3の位置からマス2つ(60px)上', async ({ page }) => {
  const r = await page.evaluate(() => { const L = window.__lab, w = L.newWorld(2), v = (y) => L.validate(w, L.makePiece(w, 'gate', 0, 270, y, 0)); return [v(470), v(520), L.RS.tunInk]; });
  expect(r[0]).toBe('');
  expect(r[1]).toContain('点線より下');
  expect(r[2]).toBe(200);   // トンネルの長さの初期値(v0.24.0 で 250→200)
});

test('ギミック追加3:反重力・UFOボタン・ドリルボタン・草の種・ブラックホール(点の高い玉ほど強く、20個で爆発)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, o = {};
    const run = (w, n) => { const ev = []; for (let k = 0; k < n && w.balls.length; k++) { L.tick(w); ev.push(...w.ev); w.ev.length = 0; w.done.length = 0; } return ev; };
    { const f = (on) => { const w = L.newWorld(2); if (on) L.put(w, L.makePiece(w, 'antig', 0, 270, 400, 0)); const b = L.addBall(w, 270, 340, 0, 0); run(w, 40); return b.y; }; o.antig = [f(true), f(false)]; }
    { const w = L.newWorld(2); L.put(w, L.makePiece(w, 'ufo', 0, 270, 400, 1)); L.addBall(w, 270, 350, 0, 200); const ev = run(w, 400); const n = ev.filter((e) => e.t === 'ufo').map((e) => e.n); o.ufo = [n.length, n[0] >= 5 && n[0] <= 10, w.tally[1] === n[0], w.pieces.length]; }
    { const w = L.newWorld(2); L.put(w, L.makePiece(w, 'drill', 0, 270, 300, 0)); const ln = L.makeLine(w, L.strokeOf([[200, 500], [340, 500]]), 1), far = L.makeLine(w, L.strokeOf([[60, 600], [150, 600]]), 1); L.put(w, ln, far);
      L.addBall(w, 270, 250, 0, 200); run(w, 30); const mid = [w.pieces.some((q) => q.kind === 'drill'), ln.hp.every((v) => v > 0)];   // 当たってすぐは、まだ刃が線まで届かない
      let t = 0; while (L.inPlay(w) && t < 2000) { L.tick(w); w.ev.length = 0; w.done.length = 0; t++; }   // 玉がなくなっても、掘り終わるまで盤面は動く
      o.drill = [...mid, w.pieces.some((q) => q.kind === 'drill'), ln.hp.some((v) => v <= 0), ln.hp.some((v) => v > 0), far.hp.every((v) => v > 0), t > 60]; }
    { const w = L.newWorld(2); const s = L.makePiece(w, 'seed', 0, 270, 400, 0); L.put(w, s); const sh = () => L.GIM.seed.shapes(s).length, n0 = sh(); for (let k = 0; k < 300; k++) L.tick(w); const n1 = sh(); for (let k = 0; k < 400; k++) L.tick(w);
      const c = L.cloneWorld(w); c.pieces[0].st.vh[0] = -5;   // 複製の蔦を切っても元は切れない
      const b = L.addBall(w, 270, 300, 0, 0); run(w, 60); o.seed = [n0, n1 > 0 && n1 < s.st.seg.length, sh() >= s.st.seg.length - 2, s.st.vh[0] > 0, Math.min(...s.st.vh) < 20, b.y < 400]; }
    { const g0 = L.RS.g; L.RS.g = 0; const pull = (v) => { const w = L.newWorld(2); L.put(w, L.makePiece(w, 'hole', 0, 270, 400, 0)); const b = L.addBall(w, 350, 400, 0, 0); b.val = v; run(w, 6); return 350 - b.x; };
      const p1 = pull(1), p9 = pull(9);
      const w = L.newWorld(2), h = L.makePiece(w, 'hole', 0, 270, 400, 0); L.put(w, h); const ln = L.makeLine(w, L.strokeOf([[200, 450], [340, 450]]), 1); L.put(w, ln); h.st.n = 49; L.addBall(w, 270, 380, 0, 0); const ev = run(w, 30); L.RS.g = g0;
      o.hole = [p9 > p1 * 2, ev.some((e) => e.t === 'bhBoom'), w.pieces.length]; }
    return o;
  });
  expect(r.antig[0]).toBeLessThan(r.antig[1] - 200);
  expect(r.ufo).toEqual([1, true, true, 1]);   // 押されても盤面に残る(次のラウンドで元に戻る)
  expect(r.drill).toEqual([true, true, true, true, true, true, true]);   // 掘り終わっても盤面に残る
  expect(r.seed).toEqual([0, true, true, true, true, true]);
  expect(r.hole).toEqual([true, true, 0]);
});

test('6人まで遊べる:6人の試合が最後まで進み、盤面コードも6人で読み書きできる', async ({ page }) => {
  test.setTimeout(120000);
  const r = await page.evaluate(async () => {
    const L = window.__lab; L.ui.speed = 0; L.showHome(null); L.ui.coins = false; L.ui.cpuN = 0;
    L.startMatch(0, { N: 6, seed: 3, wseed: 4, gap: 18, coins: 0, flow: 'l1b6' });
    const m = L.match, t0 = performance.now();
    while (!m.done && performance.now() - t0 < 60000) { const f = L.FLOW[m.ph]; if (f.k === 'drop') { if (!m.dropping) L.matchDrop(); } else L.matchPass(); await new Promise((f2) => setTimeout(f2, 30)); }
    const w = L.world, ord = m.order.length, tl = w.tally.length, sum = w.tally.reduce((a, b) => a + b, 0);
    L.put(w, L.makePiece(w, 'bumper', 0, 200, 300, 5));
    const d = L.decode(L.encode(w)).w;
    const duel = L.cpuDuel(9, [0, 0, 0, 0, 0, 0], { pre: false, flow: 'l1b2', coins: 0 });
    return { done: m.done, ord, tl, sum, n: d.N, own: d.pieces[d.pieces.length - 1].owner, duel: duel.length };
  });
  expect(r.done).toBe(true);
  expect([r.ord, r.tl]).toEqual([6, 6]);
  expect(r.sum).toBeGreaterThan(0);
  expect([r.n, r.own]).toEqual([6, 5]);
  expect(r.duel).toBe(6);
});

test('大岩シューター:落下の始めと18秒ごとに大岩。大きく削り、止まっても爆発せず、入ったゴールは5秒使えない', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, o = {};
    const run = (w, n) => { const ev = []; for (let k = 0; k < n && w.balls.length; k++) { L.tick(w); ev.push(...w.ev); w.ev.length = 0; w.done.length = 0; } return ev; };
    { // 出す:ふつうの玉があるときだけ。1回目はすぐ、次は18秒(1080ティック)後
      const w = L.newWorld(2), p = L.makePiece(w, 'rock', 30, 270, 200, 0); L.put(w, p);
      L.tick(w); const n0 = w.balls.length;
      L.addBall(w, 80, 150, 0, 0); L.tick(w); const rk = w.balls.filter((b) => b.rock);
      p.st.t = 1080; L.tick(w); const n2 = w.balls.filter((b) => b.rock).length;
      o.spawn = [n0, rk.length, rk[0] && rk[0].r, rk[0] && rk[0].val, n2];
    }
    { // 線を大きく削る(玉の10倍)
      const w = L.newWorld(2), ln = L.makeLine(w, L.strokeOf([[150, 400], [390, 400]]), 1); L.put(w, ln);
      const b = L.addBall(w, 270, 300, 0, 200); Object.assign(b, { rock: 1, r: 20, m: 6, val: 0 });
      const ev = run(w, 400); o.dmg = [Math.min(...ln.hp), ev.some((e) => e.t === 'boom'), ev.some((e) => e.t === 'vanish' && e.why === 'rock')];
    }
    { // ゴールに入るとそのゴールは5秒使えない
      const w = L.newWorld(2), gx = (i) => goalX(2, i) + goalW(2) / 2;
      const b = L.addBall(w, gx(0), GOALY - 25, 0, 300); Object.assign(b, { rock: 1, r: 20, m: 6, val: 0 });
      run(w, 30); const gc = (w.gc || [])[0] > w.tick;
      L.addBall(w, gx(0), GOALY - 15, 0, 300); L.addBall(w, gx(1), GOALY - 15, 0, 300); run(w, 30);
      const t1 = w.tally.slice(0, 2); w.tick += 400; L.addBall(w, gx(0), GOALY - 15, 0, 300); run(w, 30);
      o.goal = [gc, t1, w.tally.slice(0, 2)];
    }
    return o;
  });
  expect(r.spawn).toEqual([0, 1, 20, 0, 2]);
  expect(r.dmg[0]).toBeLessThanOrEqual(90); expect((100 - r.dmg[0]) % 10).toBe(0);   // 1回当たるごとに10(玉は1)、はねて何度か当たる
  expect(r.dmg.slice(1)).toEqual([false, true]);
  expect(r.goal).toEqual([true, [0, 1], [1, 1]]);
});

test('α・Ζ:バンパーのようにはじくが点は入らない。同じ玉が自分の α → Ζ で50点。打ち直しで α は消え、近すぎる所には置けない', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, w = L.newWorld(2), o = {};
    const pa = L.makePiece(w, 'alpha', 0, 200, 300, 0), pz = L.makePiece(w, 'zeta', 0, 400, 500, 0), qz = L.makePiece(w, 'zeta', 0, 300, 600, 1); L.put(w, pa, pz, qz);
    const b = L.addBall(w, 0, 0, 0, 0);
    GIM.zeta.hit(w, b, pz); const t0 = w.tally[0];             // α の前に Ζ:なし
    GIM.alpha.hit(w, b, pa); GIM.zeta.hit(w, b, qz); const t1 = [w.tally[0], w.tally[1]];   // ほかの人の Ζ:なし
    GIM.zeta.hit(w, b, pz); const t2 = w.tally[0]; GIM.zeta.hit(w, b, pz); const t3 = w.tally[0];   // 50点は1回
    GIM.alpha.hit(w, b, pa); refire(w, b); GIM.zeta.hit(w, b, pz); const t4 = w.tally[0];          // 打ち直しで α は消える
    o.pts = [t0, t1, t2, t3, t4];
    // はじく(バンパーと同じ速さ)けれど点は入らない
    { const w2 = L.newWorld(2); L.put(w2, L.makePiece(w2, 'alpha', 0, 270, 400, 0)); const c = L.addBall(w2, 270, 370, 0, 100); let mv = 0; for (let k = 0; k < 20; k++) { L.tick(w2); w2.ev.length = 0; mv = Math.min(mv, c.vy); } o.bump = [mv < -300, w2.tally[0]]; }
    // 1人それぞれ1つまで。同じ人の α と Ζ は 195px(v0.26.0 で 150→195)以上離す
    o.one = [L.validate(w, L.makePiece({ nextId: -1 }, 'alpha', 0, 450, 250, 0)), L.validate(w, L.makePiece({ nextId: -1 }, 'zeta', 0, 100, 600, 1))];
    const w3 = L.newWorld(2); L.put(w3, L.makePiece(w3, 'alpha', 0, 200, 300, 0)); const v3 = (x, s) => L.validate(w3, L.makePiece({ nextId: -1 }, 'zeta', 0, x, 300, s));
    o.near = [v3(260, 0), v3(370, 0), v3(400, 0), v3(260, 1)];
    return o;
  });
  expect(r.pts).toEqual([0, [0, 0], 50, 50, 50]);
  expect(r.bump).toEqual([true, 0]);
  expect(r.one[0]).toContain('1人1つまで'); expect(r.one[1]).toContain('1人1つまで');
  expect(r.near[0]).toContain('近すぎ'); expect(r.near[1]).toContain('近すぎ');   // 170px:前は置けたが今は近すぎ
  expect(r.near[2]).toBe(''); expect(r.near[3]).toBe('');   // 200px なら置ける。ほかの人の α の近くは置ける
});

test('メッセージのログ:エラーやお知らせが時刻つきでたまり、試合中もメニューの「ログ」で見られる(コピー・消去もできる)', async ({ page }) => {
  await page.evaluate(() => { const L = window.__lab; L.ui.speed = 0; L.showHome(null); L.startMatch(0, { N: 2, seed: 5, wseed: 1, gap: 18, coins: 0 }); });
  await page.evaluate(() => { setTimeout(() => { throw new Error('テスト用のエラー1'); }, 0); });
  await page.waitForTimeout(200);
  await expect(page.locator('#wtabs [data-s="log"]')).toHaveClass(/alert/);   // 見ていないエラーがあると印
  await page.click('#menuB');
  await page.click('#wtabs [data-s="log"]');
  const log = page.locator('#mLog');
  await expect(log).toContainText('テスト用のエラー1');
  await expect(log.locator('.lg.err')).toHaveCount(1);
  await expect(log.locator('.lg i').first()).toHaveText(/^\d\d:\d\d:\d\d$/);
  await expect(page.locator('#wtabs [data-s="log"]')).not.toHaveClass(/alert/);
  // 開いている間に増えたものもすぐ出る(新しい順)
  await page.evaluate(() => { setTimeout(() => { throw new Error('テスト用のエラー2'); }, 0); });
  await expect(log.locator('.lg').first()).toContainText('テスト用のエラー2');
  await page.click('#logClear');
  await expect(log).toContainText('まだありません');
});

test('置く前の確かめ(なぞり・選んだギミックの仮表示・CPU の先読み)は、盤面を少しも書き換えない', async ({ page }) => {
  test.setTimeout(150_000);   // ギミックの数だけマウスを動かすので、描画の遅い CI でも間に合うように
  // 盤面を書き換えてよいのは行動の適用(applyAct)とシミュレーション(tick)だけ。ほかで書き換えると、その端末だけ盤面が変わってオンラインで同期ずれになる
  await page.evaluate(() => { const L = window.__lab; L.showHome(null); const s = L.sampleBoard(2); L.world.pieces = s.pieces; L.world.nextId = s.nextId; L.changed(); });
  const h0 = await page.evaluate(() => window.__lab.syncHash(window.__lab.world));
  const kinds = await page.evaluate(() => Object.keys(window.__lab.GIM).filter((k) => !window.__lab.GIM[k].stage));
  for (const k of kinds) {
    await page.evaluate((t) => { const L = window.__lab; L.ui.tool = t; L.ui.tab = 'g'; L.changed(); }, k);
    const sp = await page.evaluate(() => [[120, 250], [270, 330], [420, 420], [200, 560], [330, 620]].map((z) => window.__lab.proj(z[0], z[1], 2.4)));
    for (const z of sp) { await page.mouse.move(z[0], z[1]); await page.waitForTimeout(20); }
  }
  // 線をなぞって途中でやめる(置かない)
  await page.evaluate(() => { const L = window.__lab; L.ui.tool = 'pen'; L.ui.tab = 't'; L.changed(); });
  expect(await page.evaluate(() => window.__lab.syncHash(window.__lab.world))).toBe(h0);
  // CPU の先読み(線とギミック)に本物の盤面を渡しても変わらない
  await page.evaluate(() => { const L = window.__lab; L.cpuThinkNow(L.world, 1, 0, 't'); L.cpuThinkNow(L.world, 0, 1, 'g'); });
  expect(await page.evaluate(() => window.__lab.syncHash(window.__lab.world))).toBe(h0);
});

test('ギミックの手番で時間切れになったら、仮置きの位置に置く', async ({ page }) => {
  await page.evaluate(() => { const L = window.__lab; L.ui.cpuN = 0; L.ui.offTimer = 1; L.ui.rule.flow = 'g1b3'; L.ui.rule.coins = 0; L.startMatch(2); });
  const r = await page.evaluate(async () => {
    const L = window.__lab, m = L.match, who = L.curPlayer();
    L.ui.tool = 'bumper'; L.ui.touchPrev = { x: 270, y: 400 }; m.tStart = performance.now() - 1e6;
    await new Promise((ok) => setTimeout(ok, 400));
    const pl = m.plans && m.plans[who], put = L.world.pieces.find((p) => p.kind === 'bumper' && p.owner === who);
    return { pl: pl ? [pl[0], pl[2], pl[3]] : null, put: put ? [put.kind, put.x, put.y] : null };
  });
  expect(r.pl || r.put).toEqual(['bumper', 270, 400]);
});

test('線とトンネルをなぞっている途中で画面の下の端まで来たら、そこで引き終える(引いた分は消えない)', async ({ page }) => {
  const vh = page.viewportSize().height;
  const drag = async (tool) => {
    await page.evaluate((t) => { const L = window.__lab; L.showHome(null); L.world.pieces.length = 0; L.ui.tool = t; L.ui.tab = t === 'pen' ? 't' : 'g'; L.changed(); }, tool);
    const a = await page.evaluate(() => window.__lab.proj(200, 300, 2.4));
    await page.mouse.move(a[0], a[1]); await page.mouse.down();
    await page.mouse.move(a[0] + 10, a[1] + 120, { steps: 8 });
    await page.mouse.move(a[0] + 20, vh - 1, { steps: 12 });   // 画面の下の端
    const mid = await page.evaluate(() => [!!window.__lab.ui.stroke, window.__lab.world.pieces.map((p) => p.kind)]);
    await page.mouse.up();
    return mid;
  };
  // 端に来た時点(指を離す前)で引き終わり、盤面に置かれている
  expect(await drag('pen')).toEqual([false, ['line']]);
  const tun = await drag('tunnel');
  expect(tun[1]).toEqual([]);   // トンネルは端で引き終えて仮置きになる(決定で置く)
  expect(await page.evaluate(() => (window.__lab.ui.tpath || []).length > 1)).toBe(true);
  await page.click('#placeBtn');
  expect(await page.evaluate(() => window.__lab.world.pieces.map((p) => p.kind))).toEqual(['tunnel']);
});

test('送風機の風は、線やギミックの裏には届かない', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, o = [];
    for (const wall of [0, 1]) {
      const w = L.newWorld(2); L.addPiece(w, L.makePiece(w, 'fan', 90, 300, 600, 0));   // 真上へ吹く
      if (wall) L.addPiece(w, L.makeLine(w, [[200, 520], [420, 520]], 1));   // 風の帯を横切る線
      const b = L.addBall(w, 300, 450, 0, 0); L.tick(w); o.push(b.vy);
    }
    return o;
  });
  expect(r[0]).toBeLessThan(0);   // さえぎる物がなければ持ち上がる
  expect(r[1]).toBeGreaterThan(0);   // 線の裏では風が届かず、重力で落ちる
});

test('中央のステージギミック:盤面の真ん中に持ち主なし・耐久無限で置かれ、壊れず、点も入らない', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, o = {};
    L.ui.rule.mid = 'bumper'; L.startMatch(2);
    const m = L.world.pieces.find((p) => p.fix);
    o.mid = m && [m.kind, m.owner, m.x];
    const w = L.cloneWorld(L.world), q = w.pieces.find((p) => p.fix);
    q.hp = -50; L.tick(w);   // どの道で減っても、ティックの終わりに元に戻って残る
    o.alive = w.pieces.includes(q) && q.hp === 100;
    const w2 = L.cloneWorld(L.world); L.addBall(w2, q.x, q.y - 40, 0, 0); for (let i = 0; i < 60; i++) L.tick(w2);
    o.tally = w2.tally.slice(0, 2);   // 持ち主のないバンパーは、はじくだけ
    const code = L.encode(L.world), back = L.decode(code).w.pieces.find((p) => p.fix);
    o.code = back && [back.kind, back.owner, back.fix];
    L.ui.rule.mid = 'rnd'; L.startMatch(2); o.rnd = L.world.pieces.filter((p) => p.fix).length;
    L.ui.rule.mid = ''; L.startMatch(2); o.none = L.world.pieces.filter((p) => p.fix).length;
    return o;
  });
  expect(r.mid).toEqual(['bumper', -1, 270]);
  expect(r.alive).toBe(true);
  expect(r.tally).toEqual([0, 0]);
  expect(r.code).toEqual(['bumper', -1, 1]);
  expect(r.rnd).toBe(1);
  expect(r.none).toBe(0);
});

test('首振りの発射口と釘:同じ盤面なら同じ結果(基準値と一致)。盤面コードに残り、試合ではいつも使う', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab;
    const once = () => {
      const w = L.sampleBoard(4); w.lnc = 1;
      let t = 0, k = 0; const n = 24;
      while ((k < n || L.inPlay(w)) && t < 40000) { if (k < n && t >= k * 18) { L.fireL(w, k % 4); k++; } L.tick(w); t++; w.ev.length = 0; w.done.length = 0; }
      return { hash: L.hashOf(w), tally: w.tally.slice(0, 4), t };
    };
    const a = once(), b = once();
    const w = L.newWorld(3); w.lnc = 1; const back = L.decode(L.encode(w, [0, 1])).w;
    const angles = [0, 40, 75, 120].map((tk) => { const v = L.newWorld(2); v.tick = tk; return L.lncA(v, 0); });
    L.startMatch(2); const m1 = !!L.world.lnc; L.exitMatch();
    const m0 = !!L.newWorld(2).lnc;   // 前のレールの盤面(ラボ・基準値)は lnc なし
    return { a, same: JSON.stringify(a) === JSON.stringify(b), code: !!back.lnc, hdiff: L.hashOf(w) !== L.hashOf(L.newWorld(3)), angles, m1, m0 };
  });
  expect(r.same).toBe(true);
  expect(r.a.hash).toBe(golden.lnc);
  expect(r.code).toBe(true);
  expect(r.hdiff).toBe(true);
  for (const a of r.angles) { expect(a).toBeGreaterThanOrEqual(15); expect(a).toBeLessThanOrEqual(45); }   // 真下(30)から ±15(±45°)
  expect(r.m1).toBe(true);
  expect(r.m0).toBe(false);
});

test('チュートリアル盤面:どの盤面も部品が全部置け、?tut=id で開くと自動で玉が落ちる', async ({ page }) => {
  const warns = [];
  page.on('console', (m) => { if (m.type() === 'warning' && /^tut/.test(m.text())) warns.push(m.text()); });
  const ids = await page.evaluate(() => { const L = window.__lab; for (const t of L.TUTS) L.tutWorld(t); return L.TUTS.map((t) => t.id); });
  expect(warns).toEqual([]);
  expect(ids.length).toBeGreaterThanOrEqual(10);
  await page.goto('/?tut=bumper');
  await page.waitForFunction(() => !!window.__lab && window.__lab.world.balls.length > 0, null, { timeout: 15000 });
  const r = await page.evaluate(() => [window.__lab.world.pieces.map((p) => p.kind), document.getElementById('tutBar').hidden]);
  expect(r[0]).toEqual(['bumper', 'bumper', 'bumper']);
  expect(r[1]).toBe(false);
});

test('ブラックホール・UFO の玉:首振りと釘の盤面では盤面の上のばらけた位置から落とし直す(前のレールの盤面は前のまま)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab;
    const bh = (lnc) => { const w = L.newWorld(2); if (lnc) w.lnc = 1; L.put(w, L.makePiece(w, 'hole', 0, 270, 420, 1)); const xs = [];
      for (let i = 0; i < 6; i++) { L.addBall(w, 270, 420, 0, 0); L.tick(w); for (const e of w.ev) if (e.t === 'hole') xs.push([e.nx, e.ny]); w.ev.length = 0; } return xs; };
    const ufo = (lnc) => { const w = L.newWorld(2); if (lnc) w.lnc = 1; L.put(w, L.makePiece(w, 'ufo', 0, 270, 420, 0)); L.addBall(w, 270, 398, 0, 200); for (let i = 0; i < 3; i++) L.tick(w); return w.balls.filter((b) => b.y < 200).map((b) => Math.round(b.vx)); };
    return { a: bh(true), b: bh(false), u1: ufo(true), u0: ufo(false) };
  });
  expect(new Set(r.a.map((q) => q[0])).size).toBeGreaterThan(2);   // 首振り:落とし直す位置がばらける
  expect(r.a.every((q) => q[1] < 50)).toBe(true);                    // 釘の上から
  expect(new Set(r.b.map((q) => q[0])).size).toBe(1);                // 前のレール:ゴールの真ん中の真上
  expect(r.u1.length).toBeGreaterThanOrEqual(5);                     // UFO の玉も盤面の上から
  expect(r.u0.length).toBe(0);                                       // 前のレールはゴールのすぐ上から
});

test('α・Ζ は耐久無限:玉が当たっても減らず、ほかの道で減っても元に戻って残る', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, w = L.newWorld(2);
    L.put(w, L.makePiece(w, 'alpha', 0, 200, 400, 0), L.makePiece(w, 'zeta', 0, 380, 400, 0));
    for (let i = 0; i < 6; i++) { L.addBall(w, 200 + (i % 2) * 180, 360, 0, 300); for (let t = 0; t < 40; t++) L.tick(w); }
    const hp1 = w.pieces.map((p) => p.hp);
    w.pieces.forEach((p) => { p.hp = -50; }); L.tick(w);
    return { hp1, kinds: w.pieces.map((p) => p.kind), hp2: w.pieces.map((p) => p.hp) };
  });
  expect(r.hp1).toEqual([100, 100]);
  expect(r.kinds).toEqual(['alpha', 'zeta']);
  expect(r.hp2).toEqual([100, 100]);
});

test('逆転モード:自分のゴールに入った点が少ない人の勝ち。CPU も向きを逆に考え、同じ種なら同じ結果', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab;
    L.ui.cpuN = 0; L.ui.rule.rev = 1; L.ui.rule.flow = ''; L.startMatch(3);
    const rev = !!L.world.rev, badge = !document.getElementById('revBadge').hidden;
    L.world.tally[0] = 5; L.world.tally[1] = 2; L.world.tally[2] = 9;
    const win = L.winners();
    L.exitMatch(); L.ui.rule.rev = 0; L.startMatch(3); const rev0 = !!L.world.rev; L.world.tally[0] = 5; L.world.tally[1] = 2; L.world.tally[2] = 9; const win0 = L.winners();
    const badge0 = !document.getElementById('revBadge').hidden; L.exitMatch();
    const d1 = L.cpuDuel(4, [0, 0], { pre: false, flow: 'l1g1b8', coins: 0, rev: true }), d2 = L.cpuDuel(4, [0, 0], { pre: false, flow: 'l1g1b8', coins: 0, rev: true });
    return { rev, badge, win, rev0, win0, badge0, same: JSON.stringify(d1) === JSON.stringify(d2) };
  });
  expect(r.rev).toBe(true); expect(r.badge).toBe(true);
  expect(r.win).toEqual([1]);       // いちばん少ない人
  expect(r.rev0).toBe(false); expect(r.win0).toEqual([2]); expect(r.badge0).toBe(false);
  expect(r.same).toBe(true);
});

test('CPU の α・Ζ:最後のギミックの手番では相方のない α・Ζ を置かない。片方を置いたら次はもう片方を選ぶ', async ({ page }) => {
  test.setTimeout(150_000);
  const r = await page.evaluate(() => {
    const L = window.__lab, kinds = (w) => [0, 1].map((s) => w.pieces.filter((p) => p.owner === s && GIM_AZ.includes(p.kind)).map((p) => p.kind).sort().join('+'));
    const GIM_AZ = ['alpha', 'zeta'], last = [], two = [];
    for (let seed = 1; seed <= 4; seed++) { const out = {}; L.cpuDuel(seed, [1, 1], { pre: false, flow: 'g1b4', coins: 0, kinds: ['alpha', 'zeta', 'bumper'], out }); last.push(...kinds(out.w)); }
    for (let seed = 1; seed <= 6; seed++) { const out = {}; L.cpuDuel(seed, [1, 1], { pre: false, flow: 'g1b4g1b4', coins: 0, kinds: ['alpha', 'zeta', 'bumper'], out }); two.push(...kinds(out.w)); }
    return { last, two };
  });
  expect(r.last.every((k) => k === '')).toBe(true);                 // 最後の手番だけなら α・Ζ は置かない
  expect(r.two.filter((k) => k === 'alpha' || k === 'zeta').length).toBe(0);   // 2回あるときは、片方だけで終わらない
});

test('反重力ゾーンは玉が入ってから2秒で効かなくなる。磁石は半径144まで届く。草の種は網目の蔦', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, w = L.newWorld(2);
    L.put(w, L.makePiece(w, 'antig', 0, 270, 400, 0));
    const b = L.addBall(w, 270, 400, 0, 0);
    let up = 0, upLate = 0;
    for (let t = 0; t < 200; t++) { b.x = 270; b.y = 400; const v0 = b.vy; L.tick(w); const dv = b.vy - v0; if (t < 100 && dv < 0) up++; if (t > 130 && dv < 0) upLate++; b.vx = 0; b.vy = 0; }
    const m = L.newWorld(2); L.put(m, L.makePiece(m, 'magnet', 0, 270, 400, 0)); const q = L.addBall(m, 270 + 135, 400, 0, 0); q.val = 2; L.tick(m);
    const s = L.makePiece(L.newWorld(2), 'seed', 0, 270, 400, 0), seg = s.st.seg;
    const deg = {}; for (const z of seg) for (const k of [z[0] + ',' + z[1], z[2] + ',' + z[3]]) deg[k] = (deg[k] || 0) + 1;
    return { up, upLate, pulled: q.vx < 0, segs: seg.length, cross: Object.values(deg).filter((d) => d >= 4).length };
  });
  expect(r.up).toBeGreaterThan(90);   // 入ってすぐは上へ押される
  expect(r.upLate).toBe(0);            // 2秒たつと効かない
  expect(r.pulled).toBe(true);         // 135px 先の玉にも磁石が届く
  expect(r.segs).toBeGreaterThan(30);
  expect(r.cross).toBeGreaterThan(5);  // 網の目(4本が集まる点)がある
});

test('カニ:落下の始めに1回だけ出て、線の上を歩きながら2秒おきに玉を3つ撃つ。端から落ちてゴールの線で消える。同じ盤面なら同じ結果', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab;
    const run = (line) => { const w = L.newWorld(2); L.put(w, L.makeLine(w, L.strokeOf(line), 0)); const c = L.makePiece(w, 'crab', 0, 270, 380, 0); L.put(w, c);
      L.addBall(w, 500, 40, 0, 60); const ev = {}; let t = 0, shots = []; while (L.inPlay(w) && t < 3000) { L.tick(w); t++; for (const e of w.ev) { ev[e.t] = (ev[e.t] || 0) + 1; if (e.t === 'crabShot') shots.push(w.tick); } w.ev.length = 0; }
      return { ev, s: c.st.s, gap: shots.length > 1 ? shots[1] - shots[0] : 0, hash: L.hashOf(w), tally: w.tally.slice(0, 2) }; };
    const a = run([[220, 420], [320, 420]]), b = run([[220, 420], [320, 420]]);
    return { a, same: a.hash === b.hash };
  });
  expect(r.a.ev.crabIn).toBe(1);        // 1ラウンドに1回出る
  expect(r.a.ev.crabShot).toBeGreaterThanOrEqual(1);
  expect(r.a.ev.crabOut).toBe(1);       // 端から落ちて消える
  expect(r.a.s).toBe(2);
  expect(r.same).toBe(true);
});

test('ボタン(UFO・ドリル)はラウンド(落下)の区切りで元に戻り、また押せる', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, run = (w, n) => { const ev = []; for (let i = 0; i < n && L.inPlay(w); i++) { L.tick(w); ev.push(...w.ev); w.ev.length = 0; } return ev; };
    const w = L.newWorld(2), u = L.makePiece(w, 'ufo', 0, 200, 400, 1), d = L.makePiece(w, 'drill', 0, 380, 300, 0); L.put(w, u, d);
    const fire = () => { L.addBall(w, 200, 350, 0, 200); L.addBall(w, 380, 250, 0, 200); return run(w, 3000); };
    const e1 = fire(), after1 = [u.st.used, d.st.used];
    const e2 = fire(), still = e2.filter((e) => e.t === 'ufo').length;   // ラウンドの始めを呼ばなければ押せない
    L.roundStart(w); const reset = [u.st.used, d.st.used, d.st.d];
    const e3 = fire();
    return { n1: e1.filter((e) => e.t === 'ufo').length, d1: e1.filter((e) => e.t === 'drill').length, after1, still, reset, n3: e3.filter((e) => e.t === 'ufo').length, d3: e3.filter((e) => e.t === 'drill').length };
  });
  expect([r.n1, r.d1]).toEqual([1, 1]);
  expect(r.after1).toEqual([1, 2]);   // UFO は押された、ドリルは掘り終わり
  expect(r.still).toBe(0);
  expect(r.reset).toEqual([0, 0, 0]);
  expect([r.n3, r.d3]).toEqual([1, 1]);   // 元に戻って、また押せる
});

test('カニもラウンド(落下)の区切りで置いた所へ戻り、また出てくる', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, w = L.newWorld(2), c = L.makePiece(w, 'crab', 0, 270, 380, 0); L.put(w, c);
    const round = () => { L.roundStart(w); L.addBall(w, 500, 40, 0, 60); let n = 0, t = 0; while (L.inPlay(w) && t < 3000) { L.tick(w); t++; n += w.ev.filter((e) => e.t === 'crabIn').length; w.ev.length = 0; } return [n, c.st.s]; };
    return [round(), round()];
  });
  expect(r).toEqual([[1, 2], [1, 2]]);   // 2ラウンドとも出てきて、落ちて消える
});

test('大砲の弾はギミックに20のダメージ。α→Ζ の点は1人が置けるギミックの総数で決まる(2つで50、3つで30)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const L = window.__lab, w = L.newWorld(2), bp = L.makePiece(w, 'bumper', 0, 270, 400, 0); L.put(w, bp);
    const b = L.addBall(w, 270, 340, 0, 600); b.proj = 1;   // 真下のバンパーへ飛ぶ大砲の弾
    for (let i = 0; i < 20; i++) { L.tick(w); w.ev.length = 0; }
    const pts = {};
    for (const flow of ['l1g1b4g1l1b4', 'g1b2g1b2g1b2', 'g2b2g2b2']) { L.ui.cpuN = 0; L.ui.rule.flow = flow; L.startMatch(2); pts[flow] = L.world.azPt; L.exitMatch(); }
    L.ui.rule.flow = '';
    return { hp: bp.hp, pts };
  });
  expect(r.hp).toBeLessThanOrEqual(80);   // 弾の20(+はね返したときの1)
  expect(r.pts).toEqual({ 'l1g1b4g1l1b4': 50, 'g1b2g1b2g1b2': 30, 'g2b2g2b2': 20 });
});

test('どのギミックも、名前は短い名前だけ(説明の文が混ざっていない)', async ({ page }) => {
  const bad = await page.evaluate(() => Object.entries(window.__lab.GIM).filter(([, g]) => /[。、]/.test(g.name) || g.name.length > 12).map(([k, g]) => k + ':' + g.name));
  expect(bad).toEqual([]);
});

test('ボタン・カニはラウンド(落下)の終わりに元に戻る(落とし終わった時点で、もう戻っている)', async ({ page }) => {
  const r = await page.evaluate(async () => {
    const L = window.__lab; L.showHome(null); L.world = L.newWorld(2); const w = L.world, u = L.makePiece(w, 'ufo', 0, 203, 400, 0); L.put(w, u); L.changed();
    L.ui.speed = 0; L.ui.mode = 'pick'; L.ui.pos = 5; L.ui.dir = 1;   // 前のレールの段5から落とす → UFO に当たる
    let pressed = false; const o = L.GIM.ufo.hit; L.GIM.ufo.hit = function (...a) { pressed = true; return o.apply(this, a); };
    L.shoot(); L.GIM.ufo.hit = o;
    return { pressed, used: u.st.used, live: L.world.balls.length };
  });
  expect(r.pressed).toBe(true);   // 落下の中で押された
  expect(r.used).toBe(0);         // 落とし終わった時点で、もう元に戻っている
});
