# らくがきボール

玉取りパチンコの改変版。[ブロックラボ](https://github.com/chk31/blocklab)のコードをもとに、ブロックを置く代わりに**線を引く**ゲームにしたものです。引いた線はそのまま浮き上がって、玉が当たる壁になります。

- 仕様:[docs/SPEC.md](docs/SPEC.md)
- Claude Code 向けガイド:[CLAUDE.md](CLAUDE.md)

## ブロックラボとの違い

| | ブロックラボ | らくがきボール |
|---|---|---|
| 置くもの | テトリス型ブロック(グリッドに置く) | 線(自由に引く)。1回に引ける長さが決まっていて、一筆書きでなくてもよい |
| 壊れ方 | マスごとに欠ける | 線が12pxごとに欠ける |
| 壊れたら | その場に玉が生まれる | 生まれない(この仕様は一旦なし) |
| ギミック | グリッドに置く。向きは60°/90°刻み | 好きな位置に置く。向きは3°刻み |
| CPU | あり | まだなし |

## ローカルで動かす

ビルドは不要です。静的ファイルをそのまま配信します。

```bash
npm install
```

```bash
npm run dev
```

ブラウザで http://127.0.0.1:4173 を開きます。

## テスト

同じ盤面と同じ入力から必ず同じ結果になること(決定論)を、基準のハッシュ値と比べて確かめます。

```bash
npx playwright install
```

```bash
npm test
```

## GitHub Pages で公開する

1. `main` に push します。
2. リポジトリの **Settings → Pages → Build and deployment → Source** を **GitHub Actions** にします。
3. `main` に push するたびに、テストが通ったら `.github/workflows/pages.yml` が自動で公開します。
