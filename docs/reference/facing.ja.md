# 向きと落下距離

[対応サブセット](../reference.ja.md)の一部です。

エンティティの向きと、落ちてきた距離です。どちらも中核の機能で、本家
Skript 2.17.1 で確かめました。両方のランタイムで同じ数になります。

| TypeScript                   | Skript                                 |
| ---------------------------- | -------------------------------------- |
| `yawOf(place)`               | `yaw of <place>`                       |
| `pitchOf(place)`             | `pitch of <place>`                     |
| `fallDistanceOf(entity)`     | `fall distance of <entity>`            |
| `setFallDistance(entity, n)` | `set fall distance of <entity> to <n>` |

## 向き

- **`yawOf`** は方角で、0 以上 360 未満の度数です。0 が南、90 が西、180 が北、
  270 が東です。ゲームの中では東は -90 と書かれますが、Skript とこのライブラリは
  270 と読みます。
- **`pitchOf`** はどれだけ下を向いているかです。-90 が真上、0 が水平、90 が真下です。
- エンティティ、プレイヤー、位置を渡せます。ブロックと、`location()` で作った位置は
  0 です。ほかのものでは値なしです。

## 落下距離

エンティティが最後に何かの上に立ってから落ちた距離（ブロック数）です。着地の
ダメージはこれで決まり、**テレポートしても 0 に戻りません**。落ちている人を地面に
移すと、それまでに落ちた分のダメージを受けます。テレポートの後で 0 にしてください。

```ts
onDamage([teleport(victim(), camp), setFallDistance(victim(), 0), cancelEvent()], {
  victim: "player",
}),
```

落ちているアイテムを含め、どのエンティティにも使えます。見本は
`examples/facing.ts` で、同じ名前の動作テストが確かめています。
