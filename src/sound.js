/* 効果音(WebAudio で合成。音声ファイルは使わない)
   描画側の演出なので、乱数や時刻を自由に使ってよい。シミュレーションの状態には触れない。
   優先度の考え方:ゴール > 鈴・バンパー > 爆発・破壊 > 発射・配置 > 接触。
   同じ音が短い間に重なりすぎないよう、種類ごとに鳴らす間隔と同時発音数を絞る。 */
(function () {
  const KEY = 'tamatori-rakugaki-sound';
  let on = true;
  try { on = localStorage.getItem(KEY) !== '0'; } catch (e) {}
  let ctx = null, master = null, noiseBuf = null;
  const last = {}, voices = {};
  // 種類ごとの最短間隔(秒)と同時発音数
  const LIMIT = { goal: [0.05, 4], bumper: [0.04, 3], boom: [0.06, 3], break: [0.05, 3], hit: [0.025, 4], scratch: [0.02, 6], penDown: [0.05, 1], flame: [0.3, 2], ui: [0.04, 2], uiOk: [0.08, 1], uiBack: [0.06, 1], uiTick: [0.03, 2], slow: [1, 1], penUp: [0.05, 1], shoot: [0.03, 3], place: [0.05, 2], erase: [0.05, 2], bad: [0.25, 1], vanish: [0.1, 2], gate: [0.04, 3], tunIn: [0.05, 2], tunOut: [0.05, 2], canIn: [0.05, 2], canFire: [0.06, 2], win: [1, 1], myturn: [0.5, 1], turn: [0.3, 1], tick: [0.3, 1], timeup: [0.5, 1], stamp: [0.08, 3] };

  function init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.12;
    master = ctx.createGain(); master.gain.value = 0.7;
    master.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  // iPhone の消音スイッチがオンでも鳴らす(iOS 17 以降の Safari)。
  // これがないと WebAudio は「環境音」扱いになり、消音スイッチで無音になる。
  const hasSession = !!(navigator.audioSession && 'type' in navigator.audioSession);
  if (hasSession) { try { navigator.audioSession.type = 'playback'; } catch (e) {} }
  // 古い iOS 向け:無音の <audio> を流しておくと、同じく消音スイッチの影響を受けなくなる
  let silentEl = null;
  function silentAudio() {
    if (hasSession || !/iP(hone|ad|od)|Macintosh/.test(navigator.userAgent) || !('ontouchend' in document)) return;
    if (!silentEl) {
      const n = 800, buf = new ArrayBuffer(44 + n), v = new DataView(buf), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
      for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
      silentEl = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })));
      silentEl.loop = true; silentEl.setAttribute('playsinline', ''); silentEl.preload = 'auto';
    }
    const pr = silentEl.play(); if (pr && pr.catch) pr.catch(() => {});
  }
  // ブラウザは操作があるまで音を出せない。Safari は touchend / click の中で
  // 実際に音を鳴らし始めないと許可しないので、その場で無音を1つ鳴らして起こす。
  let primed = false;
  function unlock() {
    if (!on || !init()) return;
    if (ctx.state !== 'running') { const pr = ctx.resume(); if (pr && pr.catch) pr.catch(() => {}); }
    if (!primed) {
      try { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); primed = true; } catch (e) {}
      silentAudio();
    }
  }
  for (const ev of ['touchend', 'click', 'pointerup', 'keydown']) addEventListener(ev, unlock, { capture: true, passive: true });
  // アプリを切り替えて戻ったとき(iOS では状態が interrupted になる)に起こし直す
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !ctx || !on) return;
    if (ctx.state !== 'running') { const pr = ctx.resume(); if (pr && pr.catch) pr.catch(() => {}); }
    if (silentEl && silentEl.paused) primed = false;
  });

  // 出力先:左右の位置(盤面のx)で少し振る
  function out(pan) {
    const g = ctx.createGain();
    if (ctx.createStereoPanner && pan) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(master); }
    else g.connect(master);
    return g;
  }
  // 音程つきの音。アタックは強く、すぐ減衰させる
  function tone(dst, t, { type = 'sine', f0, f1, dur, vol = 0.3, attack = 0.002 }) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dst); o.start(t); o.stop(t + dur + 0.02);
  }
  // ノイズ(爆発・破壊・接触の質感)
  function noise(dst, t, { dur, vol = 0.3, type = 'bandpass', f = 1200, f1, q = 1 }) {
    const s = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    flt.type = type; flt.frequency.setValueAtTime(f, t); flt.Q.value = q;
    if (f1) flt.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(flt); flt.connect(g); g.connect(dst);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }

  // 各色のゴールで和音の高さを少し変える(赤・青・黄・緑)
  const GOAL_ROOT = [523.25, 587.33, 659.25, 698.46];
  const CHAIN_UP = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  const SOUNDS = {
    goal(t, o, { p = 0, big, chain = 1 }) { // 倍率つきの玉はもう一段上まで駆け上がる。続けて入ると(連鎖)五音音階で一段ずつ高くなる
      const r = GOAL_ROOT[p % 4] * Math.pow(2, CHAIN_UP[Math.min(chain, CHAIN_UP.length) - 1] / 12), steps = big ? [1, 1.25, 1.5, 2, 2.5, 3] : [1, 1.25, 1.5, 2];
      steps.forEach((m, i) => tone(o, t + i * 0.045, { type: 'triangle', f0: r * m, dur: 0.38 - i * 0.03, vol: 0.28 }));
      tone(o, t, { type: 'square', f0: r * 2, dur: 0.06, vol: 0.06 });
      noise(o, t, { dur: 0.08, vol: 0.12, type: 'highpass', f: 5000 });
      tone(o, t, { f0: big ? 110 : 150, f1: 55, dur: big ? 0.22 : 0.12, vol: big ? 0.5 : 0.3 }); // ドスッ(低い当たり)
      if (chain >= 3) [3, 4, 5].forEach((m, i) => tone(o, t + 0.12 + i * 0.04, { type: 'sine', f0: r * m, dur: 0.18, vol: 0.09 })); // キラキラ
    },
    bumper(t, o) { // ボイン:音程が跳ね上がる
      tone(o, t, { type: 'square', f0: 180, f1: 620, dur: 0.12, vol: 0.12 });
      tone(o, t, { f0: 360, f1: 900, dur: 0.16, vol: 0.2 });
    },
    boom(t, o) { // 閃光(高いノイズ)→ 爆炎(低いノイズ)→ どん(低い正弦波)
      noise(o, t, { dur: 0.05, vol: 0.35, type: 'highpass', f: 3000 });
      noise(o, t, { dur: 0.45, vol: 0.55, type: 'lowpass', f: 1800, f1: 120, q: 0.7 });
      tone(o, t, { f0: 140, f1: 38, dur: 0.4, vol: 0.55 });
    },
    break(t, o, { big }) { // ガラッ:ブロックが砕ける
      noise(o, t, { dur: big ? 0.25 : 0.14, vol: big ? 0.4 : 0.28, f: 900, f1: 300, q: 2 });
      tone(o, t, { type: 'square', f0: 220, f1: 90, dur: 0.08, vol: 0.08 });
    },
    hit(t, o, { v = 300 }) { // カチッ:速いほど大きく高く
      const k = Math.max(0, Math.min(1, (v - 60) / 700));
      if (k <= 0.02) return;
      noise(o, t, { dur: 0.035, vol: 0.05 + 0.2 * k, f: 2500 + 2000 * k, q: 4 });
      tone(o, t, { f0: 1400 + 900 * k + Math.random() * 200, dur: 0.04, vol: 0.03 + 0.08 * k });
    },
    shoot(t, o) { // ポンッ
      tone(o, t, { f0: 720, f1: 260, dur: 0.09, vol: 0.25 });
      noise(o, t, { dur: 0.03, vol: 0.08, type: 'highpass', f: 4000 });
    },
    place(t, o) { // コトッ
      tone(o, t, { f0: 320, f1: 150, dur: 0.08, vol: 0.35 });
      noise(o, t, { dur: 0.04, vol: 0.15, f: 1500, q: 1.5 });
    },
    erase(t, o) { tone(o, t, { f0: 500, f1: 160, dur: 0.14, vol: 0.18, type: 'triangle' }); },
    bad(t, o) { // ブブッ
      tone(o, t, { type: 'square', f0: 150, dur: 0.08, vol: 0.08 });
      tone(o, t + 0.1, { type: 'square', f0: 120, dur: 0.1, vol: 0.08 });
    },
    vanish(t, o) { tone(o, t, { f0: 600, f1: 120, dur: 0.25, vol: 0.12, type: 'triangle' }); },
    // ---- ギミック ----
    gate(t, o, { v = 3 }) { // キラン:倍率が上がるほど高く
      const f = 1000 * Math.min(4, 1 + Math.log(v) / Math.log(3) * 0.35);
      [1, 1.5, 2].forEach((m, i) => tone(o, t + i * 0.04, { f0: f * m, dur: 0.22, vol: 0.14 }));
    },
    tunIn(t, o) { // スポッ
      tone(o, t, { f0: 900, f1: 180, dur: 0.14, vol: 0.22 });
      noise(o, t, { dur: 0.1, vol: 0.08, type: 'lowpass', f: 1200, f1: 200 });
    },
    tunOut(t, o) { tone(o, t, { f0: 200, f1: 700, dur: 0.1, vol: 0.18 }); }, // ポン
    canIn(t, o) { // ガチャッ:装填
      noise(o, t, { dur: 0.04, vol: 0.2, f: 2500, q: 3 });
      tone(o, t + 0.04, { type: 'square', f0: 260, f1: 180, dur: 0.05, vol: 0.08 });
      tone(o, t, { f0: 120, f1: 260, dur: 0.18, vol: 0.12, type: 'sawtooth', attack: 0.15 });
    },
    canFire(t, o) { // ドンッ
      noise(o, t, { dur: 0.06, vol: 0.45, type: 'highpass', f: 2000 });
      noise(o, t, { dur: 0.3, vol: 0.5, type: 'lowpass', f: 2500, f1: 150, q: 0.8 });
      tone(o, t, { f0: 180, f1: 45, dur: 0.3, vol: 0.6 });
    },
    myturn(t, o) { // 自分の番:ピロリン!と駆け上がる
      [659.25, 830.61, 987.77, 1318.5].forEach((f, i) => tone(o, t + i * 0.07, { type: 'triangle', f0: f, dur: i === 3 ? 0.35 : 0.1, vol: 0.28 }));
    },
    turn(t, o) { tone(o, t, { type: 'triangle', f0: 520, f1: 700, dur: 0.12, vol: 0.16 }); }, // ほかの人の番:ポン
    tick(t, o, { v = 0 }) { tone(o, t, { type: 'square', f0: v <= 3 ? 1200 : 900, dur: 0.05, vol: 0.12 }); }, // 残り数秒:ピッ
    timeup(t, o) { [523.25, 392, 261.63].forEach((f, i) => tone(o, t + i * 0.1, { type: 'square', f0: f, dur: 0.12, vol: 0.14 })); }, // 時間切れ
    stamp(t, o) { tone(o, t, { type: 'sine', f0: 400, f1: 900, dur: 0.09, vol: 0.2 }); tone(o, t + 0.07, { type: 'sine', f0: 1200, dur: 0.06, vol: 0.12 }); }, // ポコッ
    scratch(t, o, { v = 0.5 }) { // カサッ:紙をペン先がこする粒(なぞった道のりごとに1つ)。高さと大きさは速さで変わる
      noise(o, t, { dur: 0.028 + Math.random() * 0.02, vol: 0.05 + 0.1 * v, f: 2600 + Math.random() * 2400 + 1500 * v, q: 1.4 });
    },
    slow(t, o) { // スローモーションに入る:ヒュウン(低く下がる)
      tone(o, t, { type: 'triangle', f0: 520, f1: 90, dur: 0.6, vol: 0.16, attack: 0.03 });
      noise(o, t, { dur: 0.5, vol: 0.1, type: 'lowpass', f: 2400, f1: 200, q: 0.6 });
    },
    ui(t, o) { // ボタン:ポコッ(短く高い丸い音)
      tone(o, t, { type: 'sine', f0: 620, f1: 980, dur: 0.07, vol: 0.16 });
      tone(o, t + 0.012, { type: 'triangle', f0: 1400, dur: 0.035, vol: 0.05 });
    },
    uiOk(t, o) { // 決める・始めるボタン:ポコン!(2音で上がる)
      tone(o, t, { type: 'sine', f0: 660, f1: 990, dur: 0.07, vol: 0.18 });
      tone(o, t + 0.07, { type: 'sine', f0: 990, f1: 1320, dur: 0.09, vol: 0.16 });
    },
    uiBack(t, o) { // もどる・閉じる:ポン(下がる)
      tone(o, t, { type: 'sine', f0: 760, f1: 420, dur: 0.08, vol: 0.14 });
    },
    uiTick(t, o) { // 切り替え・選ぶ:カチッ
      tone(o, t, { type: 'square', f0: 1500, dur: 0.025, vol: 0.05 });
      noise(o, t, { dur: 0.02, vol: 0.05, f: 4000, q: 3 });
    },
    flame(t, o) { // 火炎放射器:ゴォーッ(低いノイズが立ち上がって、しばらく続く)
      noise(o, t, { dur: 0.9, vol: 0.32, type: 'lowpass', f: 900, f1: 1600, q: 0.7 });
      noise(o, t, { dur: 0.6, vol: 0.12, type: 'bandpass', f: 2400, f1: 1200, q: 1.2 });
      tone(o, t, { type: 'sawtooth', f0: 70, f1: 95, dur: 0.8, vol: 0.08, attack: 0.08 });
    },
    penDown(t, o) { // ペン先を紙に置く:トッ
      noise(o, t, { dur: 0.03, vol: 0.12, f: 1800, q: 2 });
      tone(o, t, { f0: 260, f1: 180, dur: 0.05, vol: 0.08 });
    },
    penUp(t, o) { // 紙から離す:シュッ
      noise(o, t, { dur: 0.09, vol: 0.08, type: 'highpass', f: 3500, f1: 7000 });
    },
    win(t, o) { // 試合終了のファンファーレ
      [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) => tone(o, t + i * 0.11, { type: 'triangle', f0: f, dur: i === 5 ? 0.7 : 0.16, vol: 0.26 }));
    },
  };

  /* 紙のこすれ(つづく音):なぞっている間だけ鳴らす。level 0〜1(なぞる速さ)で大きさと高さが変わり、止まると消える */
  let rubS = null, rubG = null, rubF = null, rubT = 0;
  function rub(level) {
    if (!on || !init() || ctx.state !== 'running') return;
    try {
      const t = ctx.currentTime;
      if (!rubS) {
        rubS = ctx.createBufferSource(); rubS.buffer = noiseBuf; rubS.loop = true;
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700;
        rubF = ctx.createBiquadFilter(); rubF.type = 'bandpass'; rubF.Q.value = 0.8; rubF.frequency.value = 2000;
        rubG = ctx.createGain(); rubG.gain.value = 0.0001;
        rubS.connect(hp); hp.connect(rubF); rubF.connect(rubG); rubG.connect(master); rubS.start();
      }
      const k = Math.max(0, Math.min(1, level));
      rubG.gain.setTargetAtTime(k > 0 ? 0.03 + 0.17 * k : 0.0001, t, k > 0 ? 0.025 : 0.05);
      rubF.frequency.setTargetAtTime(1400 + 3200 * k, t, 0.04);
      rubS.playbackRate.setTargetAtTime(0.6 + 0.7 * k, t, 0.05);
      clearTimeout(rubT);
      if (k > 0) rubT = setTimeout(() => rub(0), 90);   // 指が止まったら消す
      else rubT = setTimeout(() => { if (rubS) { try { rubS.stop(); } catch (e) {} rubS = null; } }, 600);
    } catch (e) { }
  }

  function play(name, opt) {
    if (!on || !SOUNDS[name]) return;
    if (!init() || ctx.state !== 'running') return;
    const t = ctx.currentTime, [gap, max] = LIMIT[name] || [0.03, 3];
    if (last[name] != null && t - last[name] < gap) return;
    if ((voices[name] || 0) >= max) return;
    last[name] = t; voices[name] = (voices[name] || 0) + 1;
    setTimeout(() => { voices[name]--; }, 300);
    opt = opt || {};
    // 音の失敗(端末ごとの WebAudio の違い)で、呼んだ側の処理(試合の行動の適用など)が途中で止まらないようにする
    try { const x = +opt.x, o = out(Number.isFinite(x) ? (x / 540 * 2 - 1) * 0.6 : 0); SOUNDS[name](t + 0.005, o, opt); } catch (e) { }
  }

  /* メニューなどのボタンを押したときの音(ゲームの操作とは別に、ここでまとめて鳴らす)。
     自分で音を出すボタン(確定・撃つ・スタンプ)と、data-sfx="0" の付いた物は鳴らさない。
     決める・始める(黄色の大きいボタン、.ok)は uiOk、もどる・閉じるは uiBack、切り替え(チェック・選ぶ)は uiTick */
  const QUIET = '#placeBtn,#inkOk,#fabShoot,#stampPal,#stampPal *,[data-sfx="0"]';
  addEventListener('click', (e) => {
    const el = e.target && e.target.closest && e.target.closest('button,a.btn,summary,input[type=checkbox]');
    if (!el || el.disabled || el.matches(QUIET)) return;
    if (el.matches('input')) { play('uiTick'); return; }
    const txt = (el.textContent || '').trim(), lab = el.getAttribute('aria-label') || '';
    if (/もどる|戻る|閉じる|やめる|キャンセル|✕|×/.test(txt) || /閉じる/.test(lab) || el.dataset.go === 'top' || el.classList.contains('x')) play('uiBack');
    else if (el.classList.contains('ok') || (el.classList.contains('y') && el.classList.contains('big'))) play('uiOk');
    else play('ui');
  }, { capture: true, passive: true });
  addEventListener('change', (e) => { if (e.target && e.target.matches && e.target.matches('select')) play('uiTick'); }, { capture: true, passive: true });

  window.SFX = {
    play,
    rub,
    get on() { return on; },
    get state() { return ctx ? ctx.state : 'none'; }, // 確認用
    setOn(v) { on = !!v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {} if (on) { primed = false; unlock(); } else { if (ctx) ctx.suspend(); if (silentEl) silentEl.pause(); } },
  };
})();
