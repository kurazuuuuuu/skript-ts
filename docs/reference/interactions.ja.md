# interaction エンティティ

[対応サブセット](../reference.ja.md)の一部です。

プレイヤーがクリックできる、見えない箱です。店、掲示板、
[表示用エンティティ](displays.ja.md)で作る NPC の土台になります。すべて
コア言語で、両モードで動きます。意味論は Skript 2.17.1 と Paper 1.21.11 で
測り、`examples/interactions.ts` とその動作テストが固定しています。

```ts
spawnInteraction(spot, { width: 1.5, height: 2, tag: "shop" });

onRightClick([when(hasEntityTag(clickedEntity(), "shop"), send(player(), "いらっしゃい!"))], {
  entity: "interaction",
});
```

## 文と式

| TypeScript                    | Skript                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `spawnInteraction(at, opts?)` | `spawn interaction at %location%` のあと、項目ごとに 1 行                      |
| `setInteraction(box, opts)`   | `set interaction width of ...`、`make ... responsive` など                     |
| `removeInteraction(box)`      | `delete entities within ...`                                                   |
| `interactionTagged(tag)`      | `first element of (all interactions where [input has the scoreboard tag ...])` |
| `interactionsTagged(tag)`     | `all interactions where [input has the scoreboard tag ...]`                    |

| オプション        | 既定値  | 意味                                      |
| ----------------- | ------- | ----------------------------------------- |
| `width`、`height` | `1`     | 大きさ（ブロック）。`at` は底面の中央です |
| `responsive`      | `false` | クリックしたプレイヤーの腕を振るか        |
| `tag`             | なし    | 付けるスコアボードのタグ                  |
| `persistent`      | `true`  | チャンクと一緒に保存するか                |

- 出した箱は `lastSpawnedEntity()` です。`at` に値が無いと、値なしになります。
- `box` は 1 つの interaction、リスト変数、`interactionsTagged(...)` の
  どれかです。混ざっているほかのエンティティには何もしません。
- 負の大きさは、直接書くと `RangeError`、計算した値なら 0 になります。値の
  無いものと数でないものは、何も変えません。
- タグの探し方は表示と同じで、大文字と小文字を区別し、読み込まれている
  チャンクだけを探します。[再起動、チャンク、再読み込み](displays.ja.md#再起動チャンク再読み込み)での
  扱いも同じです。決まった場所に置くときは、同じ `every(...)` の形を使います。

## クリック

| クリック | イベント                                     | 箱                | プレイヤー             |
| -------- | -------------------------------------------- | ----------------- | ---------------------- |
| 右       | `onRightClick(…, { entity: "interaction" })` | `clickedEntity()` | `player()`             |
| 左       | `onDamage(…, { victim: "interaction" })`     | `victim()`        | `asPlayer(attacker())` |

- `responsive` にかかわらず、1 回のクリックで 1 度だけ動きます。
- Skript のダメージイベントには `player()` がありません。interaction の
  攻撃者は、いつもプレイヤーでした。矢と `/damage` は届きませんでした。
- 箱へのクリックでは、`onLeftClick` は動きません。
- 箱を見分けるには、`hasEntityTag`（大文字と小文字を区別しません）でタグを
  比べます。
