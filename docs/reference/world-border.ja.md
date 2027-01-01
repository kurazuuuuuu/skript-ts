# ワールドボーダー

[対応サブセット](../reference.ja.md)の一部です。

ワールドボーダーの大きさと中心を、すぐに、または時間をかけて変えます。
すべてコア言語で、両モードで動きます。意味論は Skript 2.17.1 と
Paper 1.21.11 で測り、`examples/worldborder.ts` とその動作テストが固定して
います。

```ts
setBorderCenter(world("world"), arena),
setBorderSize(world("world"), 200),
setBorderSize(world("world"), 88, timespan(60, "seconds")), // 1 分かけて狭まる
```

| TypeScript                         | Skript                                             | 意味                                 |
| ---------------------------------- | -------------------------------------------------- | ------------------------------------ |
| `setBorderSize(world, size)`       | `set world border diameter of world border of ...` | 端から端までの幅                     |
| `setBorderSize(world, size, over)` | `expand world border of ... to ... over ...`       | 同じことを、時間をかけて一定の速さで |
| `setBorderCenter(world, location)` | `set world border center of world border of ...`   | 中心の位置                           |
| `borderSize(world)`                | `world border size of world border of ...`         | 今の幅                               |
| `borderCenter(world)`              | `world border center of world border of ...`       | 中心(位置)                           |

## 時間をかけて変える

- **トリガは待ちません**。次の文はすぐに動きます。変わり終わってから
  続けるには、同じ時間の `wait` を置いてください。途中の `borderSize` は、
  そのときの幅を返します。
- 広げるときも狭めるときも使えます。
- **秒の単位で数え、端数は捨てます**。39 ティックは 1 秒です。1 秒に
  満たないときや、時間に値がないときは、すぐに変わります。
- 最も長い時間は約 3 年です。もっと長いと、Skript ではエラーになって
  トリガが止まります。エンジンでは、最も長い時間として扱います。
- 途中でもう一度 `setBorderSize` を使うと、そのときの幅から新しい指定に
  変わります。時間を付けなければ、そこで止まります。

## 限度

- 1 より小さい幅は 1 になります。最大は 59999968 で、新しいワールドの幅と
  同じです。中心は 0 から 29999984 ブロックまでです。中心に渡す位置の高さと
  ワールドは見ません。`borderCenter` の高さはいつも 0 です。
- 幅、中心、ワールドのどれかに値がないときは、何も変わりません。
  読み込まれていないワールドの `borderSize` と `borderCenter` には、値が
  ありません。
