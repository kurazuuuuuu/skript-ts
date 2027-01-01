# 葉が消える

[対応サブセット](../reference.ja.md)の一部です。

葉が自然に消えようとするときに動くイベントです。消えるのは、育った原木から
遠く、プレイヤーが置いた葉でないものです。コア言語で、両モードで動きます。
意味論は Skript 2.17.1 と Paper 1.21.11 で測り、`examples/leavesdecay.ts` と
その動作テストが固定しています。

```ts
onLeavesDecay((ctx) => [
  broadcast(fmt("decay: ", ctx.eventBlock())),
  when(isSet(variable("decaykeep")), cancelEvent()),
]);
```

| TypeScript                          | Skript            |
| ----------------------------------- | ----------------- |
| `onLeavesDecay(body, { priority })` | `on leaves decay` |

- `ctx.eventBlock()` は、消えようとしているブロックです(`event-block`)。
- **`cancelEvent()` で葉を残せます**。ブロックは残り、消える試みはあとの
  ティックでやり直されます。取り消しのあとは `eventCancelled()` が
  現在の状態を返します。
- このイベントに**プレイヤーはいません**。Skript はハンドラの中の
  `player()` を解析時に弾きます(測りました)。ハンドラの文脈にも
  プレイヤーはありません。
- `priority` 指定は通常のハンドラ優先度で、Skript の
  `with priority <level>` という接尾辞になります(測りました)。
