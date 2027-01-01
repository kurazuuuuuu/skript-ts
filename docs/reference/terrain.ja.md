# 地形を調べる

[対応サブセット](../reference.ja.md)の一部です。

地面の高さと、その場所のバイオームを読む式です。どちらもコア言語で、
両モードで動き、チャンクを読み込みません。意味論は Skript 2.17.1 と
Paper 1.21.11 で測り、`examples/terrain.ts` とその動作テストが固定して
います。葉を数えない高さ(`surfaceY(x, z, { ignoreLeaves: true })`)は
エンジン専用で、`examples/terrain2.ts` が固定します。Skript にはその式が
ないためです。

```ts
set(localVar("y"), surfaceY(x, z)),
when(isSet(localVar("y")), teleport(player(), location(x, asNum(localVar("y")), z))),
when(equals(biomeOf(player()), "desert"), send(player(), "ここは暑い")),
```

| TypeScript                               | Skript                                                                 | 値                         |
| ---------------------------------------- | ---------------------------------------------------------------------- | -------------------------- |
| `surfaceY(x, z, world?)`                 | `y-coordinate of highest block at ...` の 1 つ上(読み込まれているとき) | 立てる高さ                 |
| `surfaceY(x, z, { ignoreLeaves: true })` | —(エンジン専用)                                                        | 葉を飛ばした高さ           |
| `biomeOf(place)`                         | `concat(biome at ...)`(ワールドがあるとき)                             | バイオームの名前(テキスト) |

どちらも `.sk` では引数を 2 回計算します。乱数で選ぶときは、先に変数へ
入れてください。文字の中で使うときも、ほかの
[ワールドの式](world.ja.md)と同じく、先に変数へ入れてください。

## surfaceY

- 値は、その列でいちばん高いブロックの 1 つ上です。
  `location(x, surfaceY(x, z), z)` で地面に立ちます。草が -61 にある平らな
  ワールドなら -60 です。ワールドを省くと、`location` と同じく主ワールドに
  なります。
- **いちばん高いブロックとは、動きを止めるか、液体であるものの中で
  いちばん高いもの**です。葉、水、溶岩、ハーフブロック、フェンス、看板、
  バリアは数えます。空気、草花、松明、レール、カーペット、積もった雪、
  粉雪、足場、頭、ボタンは数えません。1.21.11 のすべてのブロックで、
  両モードの結果が一致しました。
- 屋根があれば、屋根が表面になります。ネザーでは天井の岩盤です。
- 何もない列では、ワールドの底(オーバーワールドなら -64)になります。
- **チャンクが読み込まれていないあいだは、値がありません**。数や
  ワールドに値がないときも同じです。チャンクは、プレイヤーが近くにいるか、
  コマンドの `forceload` で保っているあいだ、読み込まれています。エンジンでは、
  [`loadChunk`](load-chunk.ja.md) で読み込んで待てます。
- `surfaceY(x, z, { ignoreLeaves: true })` は、葉を空気のように飛ばします
  (Minecraft の `motion_blocking_no_leaves`)。森の中では木の下の地面の高さに
  なります。ただし原木(幹や枝)は数えるので、その列では原木の上の高さに
  なります。液体を含め、そのほかの数え方は通常形と同じで、値がない場合も
  同じです。Skript 2.17.1 にはその式がありません(探りました:
  "highest block" の ignoring / without / 型指定の形はどれも解析できません)。
  この形は**エンジン専用**で、使うスクリプトには `.sk` の形がありません。
  通常形と `{ ignoreLeaves: false }` は移植できます。

## biomeOf

- `place` は、位置、エンティティ、ブロックのどれかです。バイオームは
  高さでも変わり、洞窟の中が地上と違うことがあります。
- 名前は Skript のもので、小文字で、空白で区切ります。次の 9 つは
  Minecraft の名前と違います。

  | Minecraft         | `biomeOf`           |
  | ----------------- | ------------------- |
  | `badlands`        | `mesa`              |
  | `dark_forest`     | `roofed forest`     |
  | `ice_spikes`      | `ice plains spikes` |
  | `mushroom_fields` | `mushroom island`   |
  | `snowy_beach`     | `cold beach`        |
  | `snowy_taiga`     | `cold taiga`        |
  | `swamp`           | `swampland`         |
  | `the_end`         | `sky`               |
  | `the_void`        | `void`              |

  データパックのバイオームは、`my_pack:glow_forest` のように、名前空間の
  付いた名前のままです。

- **読み込まれていないチャンクでも値があります**。ワールドの生成器がそこに
  置くバイオームを、読み込まずに計算したものです。コマンドの `fillbiome` で
  変えた結果は、チャンクが読み込まれているあいだだけ見えます。
- 場所に値がないとき、またはそのワールドが読み込まれていないときは、
  値がありません。
