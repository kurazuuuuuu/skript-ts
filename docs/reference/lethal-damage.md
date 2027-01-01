# Lethal damage

Part of the [supported subset](../reference.md). Japanese version:
[lethal-damage.ja.md](lethal-damage.ja.md)

Whether a hit kills, built on `finalDamage()` (see
[vitals](vitals.md)). **Engine-only**: there is no
`.sk` form, and a script that uses any of it is deployed as IR only. The
numbers below were measured from what Paper itself reports for a damage
event.

| TypeScript         | Where      |
| ------------------ | ---------- |
| `finalDamage()`    | `onDamage` |
| `damageIsLethal()` | `onDamage` |

```ts
// Nobody dies in this game: the last hit becomes a second chance.
onDamage([when(damageIsLethal(), cancelEvent(), heal(victim()))], {
  victim: "player",
});
```

- **`finalDamage()`** is in hearts, like `damageAmount()` and `healthOf()`. It
  is what is left after armor, enchantments, effects and absorption: 25 points
  read `12.5` and, on a netherite chestplate and leggings, `9.07` in the end.
  After `setDamage()` it is the final damage of the new amount.
- **Shortly after a hit** the server only takes what is more than that hit.
  `finalDamage()` knows this, and `damageAmount()` does not: 14 points right
  after 10 read `7` and `2`.
- **`damageIsLethal()`** is true when `finalDamage()` is at least the health
  the victim has left. A totem of undying in its hand does not count, as the
  server uses it only afterwards. For something without health, such as an item
  frame, it is false. **Give the handler `priority: "highest"`** when another
  handler may change the damage before or after it: without a priority,
  `damageIsLethal()` may read the value before that change (see
  [vitals](vitals.md)).
- **A cancelled hit** has no effect, but the health stays as low as it was:
  `heal()` or `setHealth()` is up to you.

`examples/lethal.ts` shows all of it, and the suite `lethal` tests it on
the engine.
