# 入れ物の中身

[対応サブセット](../reference.ja.md)の一部です。

エンダーチェスト、手に持ったバンドルやシュルカーボックスの中身と、インベントリの
アイテムの一覧です。

| TypeScript                     | Skript                   | ランタイム |
| ------------------------------ | ------------------------ | ---------- |
| `enderChestOf(player)`         | `<player>'s ender chest` | 両方       |
| `itemsIn(inventory)`           | `items in <inventory>`   | 両方       |
| `contentsOf(item)`             | —                        | エンジン   |
| `withContents(item, contents)` | —                        | エンジン   |

```ts
// 持っているダイヤを、入れ物の中まで数える（エンジン専用）
set(total, itemCountIn(player(), item("diamond"))),
loopList(itemsIn(player()), [
  add(total, itemCountIn(contentsOf(loopValue()), item("diamond"))),
]),
```

## 両方のランタイム

本家 Skript 2.17.1 で確かめました。

- **`enderChestOf(player)`** は、27 スロットの普通のインベントリです。数える、
  スロットを読み書きする、アイテムを足す・除く、`openInventory()` で見せる、の
  どれもできます。本人が開いている必要はありません。退出した後も読めますが、
  そのときに変えても保存されません。
- **`itemsIn(inventory)`** は `loopList()` 用です。アイテムがスロットの順に並び、
  空のスロットは入りません。プレイヤーなら防具とオフハンドも入ります。
  ループはスロットを 1 つずつ見ていき、`loopValue()` は、そのスロットに今ある
  アイテムです。本文が先のスロットに入れたものは回ってきて、空にしたスロットは
  飛ばします。今のスロットを `setSlot()` で変えると、`loopValue()` は新しい
  アイテムになります。前のものが要るときは `set(variable, loopValue())` で写して
  ください。`loopIndex()` は無く、使うと組み立てるときにエラーになります。
  スロットの番号が要るときは、`loopRange()` と `slotItem()` を使ってください。

## アイテムの中（エンジン専用）

Skript 2.17.1 は、手に持ったシュルカーボックスを `inventory of <item>` で読めますが、
バンドルを読む方法がありません。バンドルを見落とすスクリプトは無いより悪いので、
エンジンだけの機能にしました。

- **`contentsOf(item)`** は、バンドル、シュルカーボックス、中身ごと拾ったチェストや
  樽の中身です。中身がないとき（空のバンドルや、ほかのアイテム）は値なしで、
  空の `itemsIn()` と同じです。そのため中身に対する比較が通ることはありません。
  `loopList()`、`itemCountIn()`、`hasItem()` に渡せます。
- 見るのは **1 段だけ**です。シュルカーボックスの中のバンドルは、箱の中の 1 つの
  アイテムで、その中身は `contentsOf(loopValue())` です。
- **`withContents(item, contents)`** は、中身をこれらに入れ替えた新しいアイテムです。
  ほかの点は元のままです。`contents` は、アイテムの配列、リスト変数、または上の
  リストです。スロットのアイテムがひとりでに変わることはないので、新しいものを
  入れ直します。

  ```ts
  setSlot(player(), 0, withContents(slotItem(player(), 0), [])); // 入れ物を空にする
  giveItem(player(), withContents(item("shulker box"), [withAmount(item("diamond"), 5)]));
  ```

- 最初のスロットから順に入ります。箱は 27 スロットで、入りきらない分は入りません。
  バンドルには、プレイヤーが入れられる量を超えても全部入ります。何も入れられない
  アイテムは、元のままです。
  ゲームではシュルカーボックスをシュルカーボックスに入れられませんが、ここでは
  止めません。
- アイテムを入れた**リスト変数**に `itemCountIn()` や `hasItem()` を使っても、両方の
  ランタイムで何も見つかりません。ループで数えてください。

`examples/enderchest.ts`（両ランタイム）と `examples/bags.ts`（エンジン）が見本で、
同じ名前の動作テストが確かめています。
