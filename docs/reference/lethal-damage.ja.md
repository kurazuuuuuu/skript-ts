# 倒れる一撃

[対応サブセット](../reference.ja.md)の一部です。

それで倒れるかどうかです。`finalDamage()`（[vitals](vitals.ja.md)）の上に
作っています。**エンジン専用**です。`.sk` の形はなく、これらを使ったスクリプトは IR だけで
配置されます。以下の数値は、ダメージイベントについて Paper 自身が報告する値で測ったものです。

| TypeScript         | 使える場所 |
| ------------------ | ---------- |
| `finalDamage()`    | `onDamage` |
| `damageIsLethal()` | `onDamage` |

```ts
// このゲームでは誰も倒れない。最後の一撃で、もう一度立ち上がる
onDamage([when(damageIsLethal(), cancelEvent(), heal(victim()))], {
  victim: "player",
});
```

- **`finalDamage()`** は、`damageAmount()` や `healthOf()` と同じハート単位です。
  鎧、エンチャント、効果、衝撃吸収で減った後の量です。25 ポイントのダメージは
  `damageAmount()` で `12.5`、ネザライトのチェストプレートとレギンスを着けていれば
  `finalDamage()` は `9.07` です。`setDamage()` の後は、新しい量で計算し直した値に
  なります。
- **一撃の直後**は、前の一撃を超えた分だけが減ります。`finalDamage()` はこれを
  含み、`damageAmount()` は含みません。10 ポイントの直後の 14 ポイントは、`7` と
  `2` です。
- **`damageIsLethal()`** は、`finalDamage()` が残りの体力以上なら真です。手に持った
  トーテムは数えません。サーバーがトーテムを使うのは、この後です。額縁のように
  体力の無いものでは偽です。ダメージを変えるほかのハンドラーがあるときは、
  ハンドラーに **`priority: "highest"`** を付けてください。付けないと、その変更の前の値を
  読むことがあります（[vitals](vitals.ja.md)）。
- **取り消した一撃**では何も減りませんが、体力は低いままです。回復は `heal()` か
  `setHealth()` で行います。

`examples/lethal.ts` がこれらの見本で、動作テスト `lethal` がエンジンで確かめています。
