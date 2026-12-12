# CLAUDE.md — らくがきボール

玉取りパチンコ(友人内大会「焚火」用の自作ゲーム)の改変版。[ブロックラボ](https://github.com/chk31/blocklab)のコードを流用し、ブロックを置く代わりに**線を引く**。引いた線は浮き上がって当たり判定のあるオブジェクトになる。ギミックはグリッドに縛られず、好きな位置と向きで置く。GitHub Pages で公開する静的サイト(ビルド不要)。

UIの文言・コメント・ドキュメントは日本語。

## ファイル構成

| パス | 内容 |
|---|---|
| `index.html` | 画面の骨組み(HUD、メニューウィンドウ、下部の操作列とペン・ギミック一覧、インクの残り) |
| `src/style.css` | 見た目。色はCSS変数(`--ink` `--yellow` など)で管理 |
| `src/sound.js` | 効果音(WebAudio で合成。描画側と同じ扱いで、シミュレーションには触れない) |
| `src/net.js` | オンライン対戦の通信(PeerJS + WebRTC、TURN は metered.ca)。部屋・ロビー・行動の中継・カーソルとスタンプの中継・生存確認。シミュレーションには触れない |
| `src/tables.js` | 角度の定数表 `D16` `R120` `A25`(後述の決定論のため、計算せず直書き)。ギミックの向きは `R120` の番号(3°刻み) |
| `src/gimmicks.js` | ギミックの定義 `GIM`。1つのギミックの中身(当たり判定・動き・置ける条件・見た目・アイコン・説明 `desc`・CPU)をここに1か所でまとめる。説明はアイテム図鑑と、選んだときのカードに出る。新しいギミックは `GIM` に1つ足すだけ(フックの一覧はファイルの先頭)。`stage:1` を付けたものはステージギミック(コインなど。プレイヤーは置けず、試合の始めに盤面が種から置く `placeCoins`)。`main.js` より先に読み、`main.js` の道具を呼ばれたときに使う |
| `src/main.js` | 本体。シミュレーション・three.js描画・UIが1ファイルに同居(リファクタ候補) |
| `tests/` | Playwright による決定論の回帰テスト。`golden.json` が基準値。`online.spec.mjs` は `peer-server.cjs`(ローカルのシグナリングサーバー)を使うオンライン対戦のテスト |
| `tutorial.html` | あそびかたのページ(ルールと基本セットを動画つきで説明。縦にスクロールする別のページ)。動画は `tutorial/media/` |
| `tools/record-tutorial.cjs` | チュートリアルの動画を作り直す道具(`npm run tutorial:rec`。ゲームを `?rec=1` で開いて録り、ffmpeg で mp4 にする) |
| `docs/SPEC.md` | 現在の仕様 |
| `.github/workflows/` | Pages への自動公開(main への push)とPRテスト |

`src/main.js` は外側を `{ }` で囲まない(`gimmicks.js` と同じスコープで名前を共有するため)。中の区切り(`/* ---- ... ---- */` のコメント)はおおよそ次の順:
1. rules(`RS0`/`RS` 物理定数、`PARAMS` スライダー定義。線の太さ `LR`・区切りの長さ `SEGL`)
2. pieces(チュートリアル盤面 `TUTS`(`?tut=id` で開くデモ再生 `loadTut`/`runTut`)。線 `makeLine`、ギミック `makePiece`(定義 `GIM` は `src/gimmicks.js`)。線を引いた跡を点に並べ直す `strokeAdd`/`strokeOf`)
3. geometry / shapes(当たり判定の形:円 `C()` とカプセル `S()`。線は区切りごとのカプセル `lineShapes`。重なり判定用の足跡 `fpOf` と `overlaps`)
4. world / sim(`tick` `substep` `deepest` `resolve` `explode` `runShot`。首振りの発射口と釘(`w.lnc`、`lncA` 角度・`fireL` 発射・`PEGS` 釘・落下の予定 `dropQ`)。送風機の風のさえぎり `occluded`。最大耐久 `hpMax`(`GIM[k].hp`、なければ100)。耐久無限 `p.fix`)
5. placement(`validate` 重なり・範囲・ゴールを塞ぐ配置の判定 `reach`)
6. hash & codes(`hashOf` FNV-1a、盤面コード `R1.` + Base64URL の `encode`/`decode`)
7. three.js 描画(トゥーンシェーディング、外側に法線押し出しの輪郭線、見上げ/正面の2つのカメラ)
8. UI(`refreshUI`、メニューウィンドウ `openSheet`、インクの残り `syncInk`)
9. 試合(CPU `cpuGen`(候補作り)/`cpuFin`(選ぶ)/`cpuThink`、先読み `cpuPrep`、`cpuStep`、強さ `CPU_LV`・タイプ `CPU_TY`、画面なしの CPU どうしの試合 `cpuDuel`、`FLOW` 6段階の定義、順番 `phaseOrder`(置く順の指定は `match.ord0`)、線の下書き `ui.draft` と `commitDraft`、行動 `act` → `applyAct`、上部の帯 `renderBanner`、勝者のカード `winFx` と回るトロフィー `trophy`、中央のステージギミック `placeMid`。ゴールの並びは置く順 `phaseOrder(0)` と同じ)とメインメニュー・オンライン(`showHome`、`netH` が `NET` からの通知を受ける)
10. pointer(線を引く `startStroke`/`moveStroke`/`endStroke`、ギミックの配置 `tryPlace`、一筆でなぞって引くトンネルの `ui.tdrag`/`ui.tpath`(シミュレーション側は道に沿って運ぶ `tunStep`)、下書きの表示 `showDraft`)、スタンプ
11. main loop(`frame`。最後の1個のスローモーション `runSlow` は再生の速さだけを変える)

デバッグ・テスト用に `window.__lab` からシミュレーション関数を触れる。テストが依存しているので消さないこと。

## 最重要ルール:決定論(同じ盤面と同じ入力なら必ず同じ結果)

練習と研究が成り立つ根拠であり、将来のオンライン対戦(行動だけを送り合う方式)の前提でもある。シミュレーション部分(`tick` から呼ばれるすべて)では次を守る。

- 使ってよい演算は四則演算と `Math.sqrt`、`Math.floor` / `Math.min` / `Math.max` / `Math.abs`、整数の `Math.imul` だけ。
- `Math.sin` `Math.cos` `Math.atan2` `Math.pow` `Math.random` `Date` は**使わない**。角度は `src/tables.js` の定数表から引く。
- 乱数が必要なら `rng(seed, a, b, c)`(盤面のシードから決まるハッシュ乱数)を使う。
- 処理順を固定する(玉は配列順=ID順、パーツは配列順)。`Map`/`Set` の反復順に結果を依存させない。
- 位置は整数(px)、向きは `R120` の番号で持つ。線の点も整数。
- 描画側(three.js、演出、パーティクル)は乱数も三角関数も自由に使ってよいが、シミュレーションの状態を書き換えてはいけない。
- 盤面(`world`)を書き換えてよいのは行動の適用(`applyAct`)とシミュレーション(`tick`)だけ。下書き・なぞりの確かめ・仮表示・CPU の候補作りは読むだけにする(写しが要るなら `cloneWorld`、中身まで写る)。部品の番号は盤面に足す `addPiece` でだけ振る(`makePiece` / `makeLine` は作るだけ)。試合の決まりは大域変数ではなく盤面か `match` に持たせる。
- 1ティック=1/60秒、4サブステップ。描画は記録を映すだけで、再生速度を変えても結果は変わらない。

物理や盤面コードを**意図して**変えたときは、`tests/golden.json` を更新し、コミットメッセージに理由を書く。意図せず golden がずれたらバグとして扱う。

## よく使うコマンド

```bash
npm install
```

```bash
npm run dev
```
(http://127.0.0.1:4173 で確認)

```bash
npm run test:chromium
```

```bash
npm test
```
CDN(three.js・PeerJS)に出られない環境では、`THREE_LOCAL` `PEER_LOCAL` に手元のファイルのパスを入れるとテストがそこから読む。Playwright のブラウザが別にある場合は `PW_CHROMIUM` にそのパスを入れる。
(chromium / firefox / webkit / iPhone 13 の全部。ブラウザ間でハッシュが一致することも確かめる)

## 画面とUIの約束

- 1画面で完結し、ページはスクロールさせない(メニュー内だけスクロール可)。390px幅のスマホでも盤面・操作列・ペンとギミックの一覧が収まること。
- 盤面はメイン画面。設定や検証は右上の枠なし ☰ から開くメニューのウィンドウ(タブ:試合・発射・検証・盤面・物理・図鑑・ログ・保存)にまとめる。
- 起動するとメインメニュー(オフライン対戦・オンライン対戦・ラボ)。試合中は手番の色に固定し、ラボ専用の操作(消す・盤面の作り替え・一括検証など)は止める。CPU(`cpuThink`。考え方は docs/SPEC.md の「CPU」)はオフラインと、オンラインのホストの端末で動く(オンラインはホストが CPU の行動を `proxy` 付きで代わりに送る)。6人まで(`NMAX`)。
- 試合の状態を変えるのは必ず行動(`act`)経由にする。オンラインでは行動だけを送り合い、全員が同じ順に `applyAct` するので、ここを通さない変更は同期ずれになる。
- 下の操作は、その場面で使う物だけを出す(使えないボタンは無効にせず隠す)。試合では発射台・発射/検証タブ・ラボ用の盤面操作を隠す。出し分けは `refreshUI` と `syncMInfo` `syncAgroup`。試合中は上に手番の帯とインクの残り(`#top`)、最下部に進みの帯(`renderFlow`)。
- 線はマウスでも指でもなぞって引く。試合では下書きにたまり「確定」でまとめて1つの行動として送る。
- スマホのギミック配置は「タップで仮置き → ドラッグで相対移動 → ここに置く」で確定。
- 見た目はゲームキューブ時代の明るいパーティーゲーム風。紺の太い輪郭、白いカード、黄・ピンク・青・ミントの差し色、フォントは M PLUS Rounded 1c。
- three.js は 0.160.0 を CDN の UMD 版で読んでいる(コンソールに非推奨警告が1件出る)。ES modules への移行は今後の課題。

## 作業の進め方

- 小さく分けてコミットし、各段階で `npm run test:chromium` を通す。
- シミュレーションに触る変更では、変更前後で `golden.json` のハッシュがどうなるかを必ず報告する。
- ルール変更は、可能なら設定で切り替えられる形にし、既存の挙動もラボで再現できるようにしておく(比較して試遊するため)。
