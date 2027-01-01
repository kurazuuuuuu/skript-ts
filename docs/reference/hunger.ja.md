# 回復・満腹度・疲労度

[対応サブセット](../reference.ja.md)の一部です。英語版: [hunger.md](hunger.md)

回復や食事に自分で代償を持たせるときの機能です。体力がいつ、なぜ戻る
のか、満腹度がどう変わろうとしているか、プレイヤーがどれだけ疲れて
いるかを扱います。**エンジン専用**です。どれか 1 つでも使うスクリプト
には `.sk` の形がありません。

単位: 体力はハート、満腹度と `nutritionOf` は本数(1 本 = 2 ポイント、
満タンは 10 本)、疲労度はサーバーの数(0 から 40)です。

| TypeScript                     | はたらき                                          |
| ------------------------------ | ------------------------------------------------- |
| `onRegain(body)`               | プレイヤーが体力を取り戻そうとしている            |
| `regainAmount()`               | `onRegain` の中。戻る量(ハート)                   |
| `regainReason()`               | `onRegain` の中。理由(文字列)                     |
| `setRegainAmount(hearts)`      | `onRegain` の中。戻す量を変える                   |
| `onFoodChange(body)`           | プレイヤーの満腹度が変わろうとしている            |
| `foodChange()`                 | `onFoodChange` の中。変化(本数)                   |
| `eatingFood()`                 | `onFoodChange` の中の条件。食べたことによる変化か |
| `onExhaust(body, options)`     | 何かがプレイヤーを疲れさせる                      |
| `exhaustionOf(player)`         | 疲れの量(0 から 40、サーバーの数え方)             |
| `setExhaustion(player, value)` | その量を書く(0 から 40 に丸める)                  |
| `nutritionOf(item)`            | アイテムの満腹の値(本数)。食べ物でなければ値なし  |

見本は `examples/hunger.ts` で、同じ名前の動作テストが実際のサーバーで確かめています。

## 戻る体力

`onRegain` は、満腹による自然回復でも効果による回復でも動き、対象は
プレイヤーです。その中で:

- **`regainAmount()`** は `healthOf()` と同じハートです。
- **`regainReason()`** は小文字で単語を空白でつないだ文字列です:
  `"satiated"`(満腹から)、`"regen"`(peaceful で)、`"eating"`、
  `"magic"`(即時回復)、`"magic regen"`(再生)、`"ender crystal"`、
  `"wither"`、`"wither spawn"`、`"custom"`。
- **`setRegainAmount(n)`** は戻る量を変えます。負の数は 0 と同じで、
  数でない値は無視します。`cancelEvent()` をすると体力はそのままですが、
  回復の代償として疲れる分は起きます。

## 満腹度の変化

`onFoodChange` は、満腹度が動く前に、どう動く場合でも動きます。
食べたときも、おなかが減ったときも、効果のときもです。

- **`foodChange()`** は本数での変化で、減るときは負の数です。10 本に
  入らない分は入りません。7.5 本のときにパンを食べれば 2.5 本増えて
  満タンになり、9.5 本では 0.5 と読みます(上限は 10 本=20 ポイント)。
- **`eatingFood()`** は、食べたことが原因のときに真です。手の食べ物でも
  ケーキでも真になり、おなかが減ったときや効果では偽になります。
- **`eventItem()`** は、アイテムを食べたときのその食べ物です。ケーキでは
  アイテムはなく、それ以外の変化でもありません。
- `cancelEvent()` をすると満腹度も満腹効果もそのままです。食べ物は
  使われます。

## 疲労度

サーバーはときどきプレイヤーの疲労度を増やします。4 ポイントで満腹
効果が 1 ポイント減り、無ければ満腹度が 1 ポイント減ります。
`onExhaust` は増えるたびに動き、取り消すとその分は増えません。

```ts
onExhaust((ctx) => [when(equals(mode(ctx.player()), "own"), cancelEvent())], {
  reason: "regen",
});
```

歩く・走るでは頻繁に動くので、要る理由を名指ししてください:
`"attack"`、`"block mined"`、`"crouch"`、`"damaged"`、
`"enchantment effect"`、`"hunger effect"`、`"jump"`、`"jump sprint"`、
`"regen"`、`"sprint"`、`"swim"`、`"unknown"`、`"walk"`、
`"walk on water"`、`"walk underwater"`。1 つでも複数でも指定でき、
知らない理由はビルドのときに拒否されます。

- **`exhaustionOf(player)`** はサーバーの数え方のまま読みます。
- **`setExhaustion(player, n)`** は 0 から 40 の間に丸めて書きます。
  4 を超えた分は、次にサーバーが数えたときに満腹効果や満腹度を減らします。
- **`nutritionOf(item)`** は食べ物の成分の栄養を本数にしたもので、
  カスタムの成分も書いたとおりに数えます。食べ物でなければ値はなく、
  `isSet(nutritionOf(...))` で確かめてください。

## プレイヤーが何をしているか

休んでいるプレイヤーに禁止したい動きを確かめる条件です。どれもすべての
エンティティを受け付けます。滑空できるのは生き物だけなので、それ以外では
`isGliding` は偽になります。一方で `isInWater` と `isRiding` は、生き物で
なくてもその状態なら真になります。どれもエンジン専用です。

| TypeScript          | 真になるのは                                   |
| ------------------- | ---------------------------------------------- |
| `isGliding(entity)` | エリトラで滑空しているとき                     |
| `isInWater(entity)` | 水の中(足だけでも)                             |
| `isRiding(entity)`  | 何かに乗っているとき(馬、ボート、トロッコなど) |
