# 掘らず、置かずに変わるブロック

[対応サブセット](../reference.ja.md)の一部です。

`onBlockBreak` と `onBlockPlace` は、手で行うことのイベントです。ここにあるのは、
それ以外で場所が変わるイベントです。バケツ、ピストン、爆発、液体、火、足、醸造台、
額縁を扱い、土地を守るスクリプトに使えます。どれも両方のランタイムで動き、
取り消せます。エンジンだけで動かすなら、すべてをまとめた
[`onBlockChange`](block-watch.ja.md) もあります。

| TypeScript                  | Skript                        | `eventBlock()`     | ほかの値                                                         |
| --------------------------- | ----------------------------- | ------------------ | ---------------------------------------------------------------- |
| `onBucketFill(body)`        | `on bucket fill`              | くむもの           | `player()`                                                       |
| `onBucketEmpty(body)`       | `on bucket empty`             | 注いだ液体         | `player()`                                                       |
| `onPistonExtend(body)`      | `on piston extend`            | ピストン           | `movedBlocks()`                                                  |
| `onPistonRetract(body)`     | `on piston retract`           | ピストン           | `movedBlocks()`                                                  |
| `onExplode(body)`           | `on explode`                  | —                  | `eventEntity()`、`eventLocation()`、`explodedBlocks()`           |
| `onBlockFlow(body)`         | `on block flow`               | 流れの元           | `futureBlock()`                                                  |
| `onBlockIgnite(body)`       | `on block ignition`           | 火がつく場所       | プレイヤーがつけたら `player()`                                  |
| `onBlockBurn(body)`         | `on block burn`               | 燃え尽きるブロック | —                                                                |
| `onPressurePlate(body)`     | `on step on pressure plate`   | 感圧板             | `player()`                                                       |
| `onTripwire(body)`          | `on tripwire`                 | トリップワイヤー   | `player()`                                                       |
| `onEntityChangeBlock(body)` | `on entity change block`      | 変わる前のブロック | `eventEntity()`、プレイヤーなら `player()`                       |
| `onBrew(body)`              | `on brewing complete`         | 醸造台             | `brewingResults()`                                               |
| `onHangingBreak(body)`      | `on break of item frame or …` | —                  | `hangingEntity()`、`hangingRemover()`、プレイヤーなら `player()` |

どのビルダーも、2 番目の引数に `{ priority }` を取ります。リストは `loopList()` で
回し、`loopValue()` がブロックやアイテムになります（Skript では、これらのリストで
`loopIndex()` を使えません）。

```ts
// 爆発から守るのはスポーンだけで、ほかは壊れる
onExplode([loopList(explodedBlocks(), [when(isSpawn(loopValue()), spareBlock(loopValue()))])]);

// 畑は、プレイヤーにも動物にも踏み荒らせない
onEntityChangeBlock([when(equals(typeOf(eventBlock()), "farmland"), cancelEvent())]);
```

## 詳しい動き

本家 Skript 2.17.1 を動かし、サーバー自身のイベントと並べて確かめました。

- **バケツ。** 空けるときの `eventBlock()` は、クリックした面の隣のブロックで、
  種類はもう液体（`water`、`lava`）です。大釜やハーフブロックのように、クリックした
  ブロック自身に液体が入るときも、この位置です。液体が入るのはハンドラの後なので、
  ハンドラの中の `setBlockAt(eventBlock(), …)` は液体で上書きされます。残したい
  ときは取り消すか、1 ティック `wait()` してから置いてください。`eventBlock()` は、後で何に変わっても液体のままです。
  今のブロックは `blockAt(locationOf(eventBlock()))` で読めます。粉雪は、くむときはこのイベントですが、
  置くときはブロックなので `onBlockPlace` です。牛の乳しぼりも、くむことに
  入ります。`eventBlock()` と `eventItem()` は、牛のいる場所の空気です。
- **ピストン。** `movedBlocks()` のブロックは、まだ元の場所にあります。空のリストなら、
  何も動かさないピストンです。取り消すとピストン全体が止まります。レッドストーンの
  クロック回路は、毎回また動かそうとします。
- **爆発。** `onExplode` はエンティティの爆発（TNT、クリーパー、火の玉、ウィザー）が
  対象です。ベッドやリスポーンアンカーの爆発では動きません。`spareBlock(block)` は
  1 つのブロックか、リストに入れたブロック（座標ではなくブロック）だけを残し、
  取り消しは全部を残します。どちらでも、爆発したエンティティは
  消えます。巻き込まれた額縁と絵画は `onHangingBreak` に来ます。
- **液体。** 流れた**ブロックごと**にハンドラが動きます。`futureBlock()` がその
  行き先で、まだ液体はありません。ドラゴンの卵の瞬間移動も、このイベントです。
- **火。** `onBlockIgnite` は火がつく前に動きます。火打ち石、燃え広がり、溶岩、雷が
  対象です。`onBlockBurn` はブロックが燃え尽きるときです。両方を止めれば、木の家は
  そのまま残ります。
- **足。** 取り消した感圧板は押されません。プレイヤーが乗っているあいだ、ハンドラは
  何度も動きます。対象はプレイヤーだけで、動物や落ちたアイテムが感圧板を押しても、
  このイベントは起きません。サーバーがトリップワイヤーを知らせるのは、2 つのフックの
  間に張ってあるときだけです。
- **踏み荒らし**は、`eventBlock()` が farmland の `onEntityChangeBlock` です。取り消すと
  作物も残ります。エンダーマン、落ちる砂、草を食べる羊などもここに来ます。
- **醸造。** `brewingResults()` はいつも 3 個で、空いた瓶の場所は air です。取り消すと、
  材料も瓶も元のままです。
- **額縁と絵画。** `hangingRemover()` は、壊したプレイヤー、矢、TNT などです。後ろの
  ブロックが無くなって落ちるときは値なしです。アイテムの入った額縁をたたくと、
  アイテムだけが落ちます。これは `onDamage(body, { victim: "item frame" })` です。
  アイテムを入れる・回すのは `onRightClick(body, { entity: "item frame" })` です。
- **防具立て**に専用のイベントは要りません。たたくのは `victim: "armor stand"` の
  `onDamage`、着せ替えは `entity: "armor stand"` の `onRightClick` です。

## `onBlockBreak` と `onBlockPlace` でも動くもの

Skript では、バケツでくむことは「壊す」、空けることは「置く」でもあります。額縁、
絵画、リードの結び目も同じです。そのため、`onBlockBreak` と `onBlockPlace` は
これらでも動きます。両方のランタイムで同じです。

- バケツでは、`eventBlock()` は上のとおりです。`eventItem()` は値なしですが、水に
  浸かったハーフブロックからくんだときだけ、そのブロックになります。
  `onBlockBreak(body, { block: "water" })` は動き、
  `onBlockPlace(body, { block: "water" })` は動きません。
- 額縁、絵画、結び目では、`eventBlock()` と `eventItem()` は**値なし**です。
  プレイヤーがしたことでなければ、`player()` も値なしです。`block` には
  額縁や絵画の名前を書けます（`{ block: "item frame" }`、`"glow item frame"`、
  `"painting"`）。結び目に当たる名前はありません。`eventEntity()` は、掛けた、または壊した者で、
  `hangingRemover()` と同じです。

これらは 1 つのイベントです。`onBucketFill` で取り消すと、`onBlockBreak` の後の
優先度の段は動きませんが、同じ段は動きます（[イベントの状態と優先度](events.ja.md)）。

## 負荷

液体と火は、たくさんのイベントを起こします。ハンドラの無いプログラムでは、
無いことを確かめるだけです。`onBlockFlow` のハンドラは、読み込まれているワールドの
すべての液体の 1 歩ごとに動くので、いちばん軽い条件から始めてください。

`examples/blockchanges.ts` は 1 つの土地をこれらすべてから守る見本で、動作テスト
`blockchanges` が両方のランタイムで確かめています。
