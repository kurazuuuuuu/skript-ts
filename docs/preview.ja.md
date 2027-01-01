# プレビュー

`skript-ts preview` は、スクリプトが置くブロックを Minecraft サーバーを
起動せずに描きます。

```sh
bin/skript-ts.mjs preview examples/paint.ts --at 0,64,0
```

`build` と同じ方法でスクリプトを読み込み、ブロックを置く文をたどって
`build/preview/paint.png` を書き出します。テキスト出力には、ブロックの
種類ごとの数、全体の範囲、そして**画像に描かれていないもの**が
出ます。

```text
ran /paintfloor, /paintfloor2, /paintmix, /paintwall, /painttrim, /paintgild, /paintline, /paintball, /painttower
98 blocks in world "world", -6,63,-3 to 6,69,4

blocks:
          33  glass
          25  gold_block
          15  cobblestone
          14  dirt
          11  gravel

wrote build/preview/paint.png (iso: from the south-east, looking north-west and down)
```

`examples/world.ts` を `--at` なしで動かすと、位置が決まらない文を次のように
知らせます。

```text
NOT SHOWN: 4 statements
  examples/world.ts:87:3  setBlockAt: only known at run time (pass --at x,y,z to assume a position)
  examples/world.ts:90:3  setBlockAt: only known at run time (pass --at x,y,z to assume a position)
  examples/world.ts:100:3  setBlockAt: only known at run time (pass --at x,y,z to assume a position)
  examples/world.ts:103:3  setBlockAt: only known at run time (pass --at x,y,z to assume a position)
```

プレビューは見た目を確かめる道具で、検証の代わりにはなりません。
スクリプトが正しいことは、実サーバーでの `verify` で確かめます。

## オプション

| オプション                                   | 意味                                                                                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `--at x,y,z`                                 | プレイヤーやイベントの位置。省くと、その位置に頼る文は描かれません。                                                                        |
| `--run <entry>`                              | この入口だけを実行。くり返し指定でき、書いた順に動きます（`"/tower 5"`、`"on join"`）。既定は、`"on load"` を先に、あとはソース順にすべて。 |
| `--world <name>`                             | 描くワールド。既定は `world`、なければブロックのある最初のワールド。                                                                        |
| `--view <names>`                             | `iso`（既定）、`iso-se`、`iso-sw`、`iso-ne`、`iso-nw`、`north`、`south`、`east`、`west`、`top`。複数書くと1枚ずつ出力。                     |
| `--eye x,y,z --target x,y,z [--fov degrees]` | `--view` の代わりに、指定した位置からの遠近のある視点で描きます。                                                                           |
| `--size WxH`                                 | 画像の大きさ。既定は `1200x900`。                                                                                                           |
| `--slice y=70`                               | 高さ 70 までの層だけを描きます。範囲（`y=60..70`）と `x`、`z` も使え、くり返し指定できます。                                                |
| `--out <file.png>`                           | 既定は `build/preview/<name>.png`。                                                                                                         |
| `--html <file.html>`                         | 見回せるページも書き出します。回転、拡大、移動、上の層を隠す操作ができ、ブロックを指すと名前と座標が出ます。                                |
| `--textures <path>`                          | 手元のクライアント jar（または展開したリソースパック）のテクスチャを PNG に使います。                                                       |
| `--json`                                     | 結果を1つの JSON で出力します。種類ごとの数、範囲、画像、描かれていないものの全件、所要時間が入ります。                                     |

視点の名前は、カメラが立つ側を表します。`iso` は南東から見た図です。
ページは1つのファイルで完結し、ネットワークから何も読み込みません。
色は常に単色です。

描くものがないときの終了コードは 1 です。

建てるコマンドと消すコマンド（`/build` と `/raze`）が同じスクリプトに
あると、すべて実行した結果は空になります。`--run /build` を使って
ください。

## たどるもの

- すべての形と塗りの `paint`（`replace` を含む）。mix と noise の塗りは
  シードと位置だけで決まるため、エンジンが置くブロックと一致します。
- `setBlockAt`、`fillBlocks` と、`executeConsoleCommand` の `setblock` / `fill`。
  すべてのモードとブロック状態に対応します。コマンド本体の中では、
  サーバーと同じく、これらは本体の残りが終わってから動きます
  （[コンソールコマンド実行](reference/effects.ja.md)を参照）。
- フェンス、板ガラス、鉄格子、塀は、`setBlockAt`・`fillBlocks`・
  `setblock`・`fill` のあとは隣とつながり、`paint`・`physics: false`・
  `strict` のあとは1本ずつの柱のままです。
- 変数、リスト、計算、文字列、`if`、すべてのループ、関数、そして
  `executeConsoleCommand` で実行したスクリプト自身のコマンド。`onLoad` の中では、
  `wait` するまで「描かれていないもの」に並べます。エンジンでは動きますが、Skript では
  まだ実行できないためです（[onLoad](reference/on-load.ja.md) を参照）。

## 近似するもの・描かないもの

当てはまるものは、分かる限りソースの位置とともに報告します。端末には
一覧ごとに先頭の12件と残りの件数を出し、`--json` には全件が入ります。

- **サーバーだけが知っている値**（オンラインのプレイヤー、権限、HTTP、
  スクリプトの外の地形）。これが必要な文は「描かれていないもの」に
  並びます。拡張や、プレビューが追えないコードが書き換えたかもしれない
  変数も同じ扱いです。これに頼る `if` は両方の枝を描き、`stopIf` のような
  打ち切りや、途中で終わりうるループは「止まらずに続いた」ものとして描きます。
- **プレイヤーとエンティティの位置**は、入口が動き始めるときは `--at`
  です。`teleport`、`setVelocity`、`tp` や `data merge entity` などの
  コマンド、拡張の文、プレビューが追えないコードのあとは、移動先が
  スクリプトに書いてあっても不明とします。
- **乱数と確率**は固定のシードから引きます。絵は毎回同じですが、
  サーバーが引く結果とは異なります。
- **スクリプトが置いていない地面は空気**とみなします（`replace` と
  `keep` の判定）。
- `setblock` と `fill` 以外の、ブロックを置きうるコンソールコマンド
  （`execute`、`clone` など）。
- パーティクル、花火、エンティティ、落ちているアイテム。
- `setBlockData` の書き込み(対応していないものとして出し、そのブロック状態は描きません)。
- 関数の中の `wait`。サーバーではその間に呼び出し元が先へ進みますが、
  プレビューでは関数の残りを先に実行します。

次は、どのプレビューにも当てはまるため出力しません。

- すべてのチャンクが読み込まれているものとし、待ち時間は 0 とします。
  複数の入口は順番に1つずつ動き、同時には進みません。
- 物理は再現しません。砂は落ちず、水は流れず、支えのない植物も
  残ります。
- ブロック状態の正しさは確かめません。サーバーは、そのブロックにない
  状態を書いた `setblock` や `fill` を拒否しますが、プレビューは描きます。
- ドア、階段、植物などの形は簡略化しています。階段は、スクリプトが
  `shape=` を書かない限り角で曲がりません。

## 色とテクスチャ

このプロジェクトは Minecraft のテクスチャを含みません。
`src/preview/colors.ts` の単色は、各ブロックの見た目に近い色を1色ずつ
手で選んだもので、各チャンネル16段階です。ゲームのファイルは読んで
いません。

`--textures` は、手元にあるファイルからテクスチャを読みます。例:
`~/Library/Application Support/minecraft/versions/1.21.11/1.21.11.jar`
（macOS）、`%APPDATA%\.minecraft\versions\1.21.11\1.21.11.jar`
（Windows）。展開したリソースパックも使えます。ブロックのモデルを
含まないパック（多くはこの形です）では、テクスチャ名がブロック名と
同じもの（石、板材、原木など）に色が付き、階段やハーフブロックなどは
単色のままです。使うのは手元の PNG の色付けだけです。素材そのものを
コミットしたり公開したりしないでください。

## 正確さ

`tests/preview-build.ts` を Paper 1.21.11 サーバー上のエンジンで一度
実行し、置かれたブロックを `tests/fixtures/preview-server.json` に記録
しました。テストは、すべての位置とブロックの種類、フェンスや塀の
つながり、階段・ハーフブロック・原木の向きを、この記録と比べます。
記録し直す手順は `tests/preview-record.ts` にあり、違いの総数と、先頭の
40件を位置ごとに表示します。

## 所要時間

Apple シリコンのノート PC で、コマンド全体を計測（1200x900 の画像1枚）:

| 建築物                     | 時間   |
| -------------------------- | ------ |
| `examples/paint.ts`、98 個 | 0.3 秒 |
| 城、706,496 個             | 3 秒   |
| 島全体、約 1,550 万個      | 10 秒  |

## 開発者向け

`src/preview/` は4段階に分かれ、それぞれ単独で使えます。`evaluate.ts`
がスクリプトをボクセルマップ（`voxels.ts`）に変え、`looks.ts` が
ブロック状態ごとの形と色を決め、`camera.ts` が視点を置き、`render.ts`
が描きます。

時間とともに動く効果は、`render.ts` の `Scene.points` に差し込みます。
ブロックの上に描く色付きの点のリストで、手前のブロックに隠れます。
時刻ごとに、その時刻の点を渡して1枚ずつ描いてください。
