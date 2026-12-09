/* オンライン対戦の通信。
   - WebRTC のデータチャネルで直接つなぐ(つながらない回線では TURN サーバーが中継する)。
   - 最初の接続相手を見つける仲介(シグナリング)には PeerJS の公開サーバーを使う。
   - 部屋コード4桁から決まる ID を最初に取った人がホストになり、後から来た人はホストにつなぐ(星形)。
   - 試合の行動は全員がホストに送り、ホストが届いた順に全員へ配る。全員が同じ順に適用するので結果がそろう。
   - 行動を1つ適用するたびと、落下が終わるたびにホストが盤面の中身を配り、万一ずれていたゲストはホストの結果にそろえる(点数が端末ごとに違ったままにならない)。
   シミュレーションには触れない(main.js の netH に届いたものを渡すだけ)。 */
(function () {
  'use strict';
  const ICE = [
    { urls: 'stun:stun.relay.metered.ca:80' },
    { urls: 'turn:global.relay.metered.ca:80', username: 'f1390d8716af593990d26e83', credential: 'l29BSZ66vVBnJD4F' },
    { urls: 'turn:global.relay.metered.ca:80?transport=tcp', username: 'f1390d8716af593990d26e83', credential: 'l29BSZ66vVBnJD4F' },
    { urls: 'turn:global.relay.metered.ca:443', username: 'f1390d8716af593990d26e83', credential: 'l29BSZ66vVBnJD4F' },
    { urls: 'turns:global.relay.metered.ca:443?transport=tcp', username: 'f1390d8716af593990d26e83', credential: 'l29BSZ66vVBnJD4F' }
  ];
  const PREFIX = 'tamatori-rakugaki-v1-';
  const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
  const MAXP = 6;

  let peer = null, isHost = false, code = '', H = null, gen = 0;
  let players = [];      // ホスト側:[{name, conn(ホスト自身は null), on}]
  let toHost = null;     // ゲスト側:ホストへの接続
  let started = false, hashes = {}, beat = 0, hostSeen = 0, seq = 0;   // seq:行動の通し番号(ホストが付ける。行動ごとの照合に使う)
  const BEAT = 2000, DEAD = 8000;   // 2秒ごとに生存確認し、8秒返事がなければ抜けたとみなす

  function load() {
    if (window.Peer) return Promise.resolve();
    return new Promise((ok, ng) => {
      const s = document.createElement('script'); s.src = LIB; s.onload = ok;
      s.onerror = () => ng(new Error('通信の準備に失敗しました(ネットワークを確認してください)'));
      document.head.appendChild(s);
    });
  }
  // テストでは window.__peerOpts でシグナリングサーバーや ICE を差し替えられる
  const opts = () => Object.assign({ config: { iceServers: ICE }, debug: 0 }, window.__peerOpts || {});
  const errMsg = (e) => ({
    'peer-unavailable': 'その部屋は見つかりませんでした',
    'network': 'サーバーにつながりません',
    'server-error': 'サーバーにつながりません',
    'socket-error': 'サーバーにつながりません',
    'browser-incompatible': 'このブラウザはオンライン対戦に対応していません'
  }[e && e.type] || '通信エラー:' + ((e && (e.type || e.message)) || e));
  const send = (c, m) => { try { if (c && c.open) c.send(m) } catch (e) { } };

  /* ---- ホスト ---- */
  const names = () => players.map(p => p.name);
  function emitLobby() {
    players.forEach((p, i) => { if (p.conn) send(p.conn, { t: 'lobby', names: names(), you: i }) });
    H.lobby(names(), 0, true);
  }
  function bcast(m) { players.forEach(p => { if (p.conn && p.on) send(p.conn, m) }) }
  function hostAct(from, a) {
    if (!a || typeof a !== 'object') return;
    // 行動は送ってきた人のものとして扱う(なりすまし防止。落とすのはホストだけなので by で判定する)。ホストが抜けた人の代わりにパスするときだけ proxy を付ける
    if (!(from === 0 && a.proxy)) a.by = from;
    a.q = ++seq;
    const m = { t: 'act', a };
    bcast(m); H.act(a);
  }
  // 落下ごとの盤面のハッシュを比べる。h0 は落下を始める前のハッシュ(ずれたのが置いた時点か、落下中かを見分ける)
  function hostHash(from, ph, h, h0) {
    const k = hashes[ph] = hashes[ph] || {}; k[from] = { h, h0 };
    const mine = k[0]; if (mine == null) return;
    for (const i in k) if (i !== '0' && k[i].h !== mine.h && !k[i].told) { k[i].told = 1; H.desync(+i, k[i].h0 !== mine.h0) }
  }
  // 断る:つながった直後はゲスト側の受け取りの用意ができていないことがあるので、少し待って送り、届くまで待ってから切る
  function reject(c, why) { setTimeout(() => send(c, { t: 'reject', why }), 300); setTimeout(() => { try { c.close() } catch (e) { } }, 2500) }
  function onGuest(c) {
    c.on('open', () => {
      if (started) { reject(c, 'その部屋は対戦中です'); return }
      if (players.length >= MAXP) { reject(c, 'その部屋は満員です'); return }
      // 版が違うと物理や置き方の決まりが違い、同期ずれになる。ホストと同じ版の人だけ入れる
      const gv = String((c.metadata && c.metadata.ver) || '?');
      if (gv !== window.NET.ver) { reject(c, `ホストとゲームの版が違います(ホスト ${window.NET.ver}/あなた ${gv})。ページを再読み込みしてから入り直してください`); return }
      const nm = String((c.metadata && c.metadata.name) || '').slice(0, 10) || 'ゲスト';
      players.push({ name: nm, conn: c, on: true, seen: Date.now() }); emitLobby();
    });
    c.on('data', (d) => {
      const i = players.findIndex(p => p.conn === c); if (i < 0 || !d) return;
      players[i].seen = Date.now();
      if (d.t === 'act') hostAct(i, d.a);
      else if (d.t === 'hash') hostHash(i, d.ph, d.h, d.h0);
      else if (d.t === 'diag') H.diag(i, d.d);
      else if (d.t === 'stamp') { const m = { t: 'stamp', i, s: d.s }; players.forEach((p, j) => { if (j !== i && p.conn && p.on) send(p.conn, m) }); H.stamp(i, d.s) }
      else if (d.t === 'cur') { const m = { t: 'cur', i, c: d.c }; players.forEach((p, j) => { if (j !== i && p.conn && p.on) send(p.conn, m) }); H.cursor(i, d.c) }
    });
    c.on('close', () => dropGuest(c));
  }
  function dropGuest(c) {
    const i = players.findIndex(p => p.conn === c); if (i < 0) return;
    try { c.close() } catch (e) { }
    if (!started) { players.splice(i, 1); emitLobby() }
    else if (players[i].on) { players[i].on = false; bcast({ t: 'left', i }); H.left(i) }
  }
  // ページを閉じた相手は close が届かないことがあるので、生存確認で見張る
  function heartbeat(g) {
    clearInterval(beat);
    beat = setInterval(() => {
      if (g !== gen) { clearInterval(beat); return }
      const now = Date.now();
      if (isHost) { bcast({ t: 'ping' }); players.forEach(p => { if (p.conn && p.on && now - p.seen > DEAD) dropGuest(p.conn) }) }
      else if (toHost && hostSeen && now - hostSeen > DEAD) { const h = H; leave(); h.closed('ホストとの接続が切れました') }
    }, BEAT);
  }

  /* ---- ゲスト ---- */
  function asGuest(name, g) {
    peer = new window.Peer(opts());
    peer.on('open', () => {
      if (g !== gen) return;
      // serialization:'json':PeerJS の標準(binary)は小数を Math.log で詰めるため、ブラウザによって値が変わることがある。JSON なら必ず同じ値になる
      toHost = peer.connect(PREFIX + code, { reliable: true, serialization: 'json', metadata: { name, ver: window.NET.ver } });
      let ok = false;
      toHost.on('open', () => { ok = true; hostSeen = Date.now(); heartbeat(g) });
      toHost.on('data', (d) => {
        if (g !== gen || !d) return;
        hostSeen = Date.now();
        if (d.t === 'ping') send(toHost, { t: 'pong' });
        else if (d.t === 'lobby') H.lobby(d.names, d.you, false);
        else if (d.t === 'start') H.start(d.cfg);
        else if (d.t === 'act') H.act(d.a);
        else if (d.t === 'left') H.left(d.i);
        else if (d.t === 'sync') H.sync(d.ph, d.h, d.h0, d.s);
        else if (d.t === 'chk') H.chk(d.q, d.h, d.s);
        else if (d.t === 'cur') H.cursor(d.i, d.c);
        else if (d.t === 'stamp') H.stamp(d.i, d.s);
        else if (d.t === 'reject') { const h = H; leave(); h.error(d.why) }
      });
      toHost.on('close', () => { if (g !== gen) return; const h = H; leave(); h.closed(ok ? 'ホストとの接続が切れました' : 'その部屋につながりませんでした') });
    });
    peer.on('error', (e) => { if (g !== gen) return; const h = H; leave(); h.error(errMsg(e)) });
  }

  /* ---- 公開 ---- */
  async function join(c, name, handlers) {
    leave(); const g = ++gen; H = handlers; code = c;
    try { await load() } catch (e) { H.error(e.message); return }
    if (g !== gen) return;
    peer = new window.Peer(PREFIX + code, opts());
    peer.on('open', () => { if (g !== gen) return; isHost = true; players = [{ name, conn: null, on: true }]; emitLobby(); heartbeat(g) });
    peer.on('connection', (c2) => { if (g === gen && isHost) onGuest(c2) });
    peer.on('error', (e) => {
      if (g !== gen) return;
      if (e.type === 'unavailable-id' && !isHost) { try { peer.destroy() } catch (x) { } asGuest(name, g); return }
      if (isHost && e.type === 'peer-unavailable') return;
      if (isHost && started) return;        // 試合中のホストはシグナリングが切れても続けられる
      const h = H; leave(); h.error(errMsg(e));
    });
    peer.on('disconnected', () => { if (g === gen && isHost) { try { peer.reconnect() } catch (x) { } } });
  }
  // ホストが開始:そのときつながっている人数で始める
  function start(base) {
    if (!isHost) return;
    // CPU(base.cpuN 人)は人のあとのネットの番号に入る。CPU の行動はホストが代わりに送る
    players = players.filter(p => p.on); const nc = Math.max(0, Math.min(MAXP - players.length, base.cpuN | 0)); if (players.length + nc < 2) return;
    started = true; hashes = {}; seq = 0;
    const nm = names().concat([...Array(nc).keys()].map(k => 'CPU' + (k + 1)));
    players.forEach((p, i) => {
      const cfg = Object.assign({}, base, { N: players.length + nc, cpuN: nc, names: nm, me: i, net: 1 });
      if (p.conn) send(p.conn, { t: 'start', cfg }); else H.start(cfg);
    });
  }
  function act(a) { if (isHost) hostAct(0, a); else send(toHost, { t: 'act', a }) }
  // 置こうとしている位置(描画用)。順番の管理はせず、ほかの人へそのまま中継する
  function cursor(c) { if (isHost) bcast({ t: 'cur', i: 0, c }); else send(toHost, { t: 'cur', c }) }
  function stamp(st) { if (isHost) bcast({ t: 'stamp', i: 0, s: st }); else send(toHost, { t: 'stamp', s: st }) }
  // 落下が終わったときの盤面。ホストは自分の盤面の中身 st も配り、ゲストは結果が違えばそれにそろえる(main.js の netH.sync)
  function hash(ph, h, h0, st) { if (isHost) { bcast({ t: 'sync', ph, h, h0, s: st }); hostHash(0, ph, h, h0) } else send(toHost, { t: 'hash', ph, h, h0 }) }
  // 行動 q を適用したあとのホストの状態全体(ハッシュ h と中身 st)。ゲストは自分の結果と比べ、違えばそろえる(main.js の chkFix)
  function chk(q, h, st) { if (isHost) bcast({ t: 'chk', q, h, s: st }) }
  // ずれたゲストが、自分の中身をホストへ送る(調べる用)
  function diag(d) { if (!isHost) send(toHost, { t: 'diag', d }) }
  function leave() {
    gen++; clearInterval(beat); hostSeen = 0;
    try { if (toHost) toHost.close() } catch (e) { }
    players.forEach(p => { try { if (p.conn) p.conn.close() } catch (e) { } });
    try { if (peer) peer.destroy() } catch (e) { }
    peer = null; toHost = null; players = []; isHost = false; started = false; hashes = {}; seq = 0;
  }
  window.NET = { ver: '', join, start, send: act, hash, chk, diag, cursor, stamp, leave, get isHost() { return isHost }, get code() { return code }, get online() { return players.filter(p => p.on).length } };
})();
