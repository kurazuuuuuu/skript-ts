# 配置エンティティに付ける表示（エンジン専用）

[対応サブセット](../reference.ja.md)の一部です。英語版:
[actor-displays.md](actor-displays.md)

[配置エンティティ](actors.ja.md)（以下 actor）と [NPC](npcs.ja.md) には、名札、吹き出し、足元の印などの
[表示用エンティティ](displays.ja.md)を持たせられます。体と一緒に現れ、動き、
消えます。二重になることはありません。ここに書いたことは
`examples/actordisplays.ts` とその動作テストで確かめています。

```ts
defineActor("guard", {
  at: [10.5, 64, -3.5, 180],
  displays: {
    plate: { text: "&6門番\n&7勤務中", offset: [0, 2.1, 0], billboard: "center" },
    bubble: { text: "...", offset: [0, 2.9, 0], billboard: "center", hidden: true },
    mark: { block: "gold_block", offset: [0, 0, 0], scale: [1, 0.05, 1] },
  },
});

onRightClick([
  when(
    isActor(clickedEntity(), "guard"),
    setDisplay(actorDisplay("guard", "bubble"), { text: "通ってよし。" }),
    showDisplay(actorDisplay("guard", "bubble")),
    wait(2, "seconds"),
    hideDisplay(actorDisplay("guard", "bubble")),
  ),
]);
```

`displays` には、名前ごとに次のものを書きます。

- `text`、`block`、`item` のどれか 1 つ
- `offset`: 体の足元からの位置 `[x, y, z]`（ブロック）。体が向きを変えても
  回りません
- `hidden: true`: `showDisplay` まで隠しておく
- その表示の[項目](displays.ja.md#項目)はすべて使えます。ただし保存されることは
  ないので、`persistent` は書けません

| TypeScript               | 意味                                                  |
| ------------------------ | ----------------------------------------------------- |
| `actorDisplay(id, name)` | その表示。`setDisplay` や `animateDisplay` などに渡す |
| `hideDisplay(display)`   | どの表示でも、全員から隠す。後から来た人にも見えない  |
| `showDisplay(display)`   | また見せる                                            |

- 新しい体の表示は、いつも定義どおりに始まります。`onSpawn` が動く前に付くので、
  変数で変わるものは `onSpawn` に書きます
  （`setDisplay(actorDisplay("guard", "plate"), ...)`）。
- 隠した表示も体と一緒に動き、変更もできます。体がいない間、`actorDisplay` には
  値がなく、文は何もしません。
- 見え方は全員同じです。プレイヤーごとに文字を変えることはできません。
- `removeDisplay` や `/kill` など、ほかの方法で消した表示は、約 0.5 秒後に最後の
  状態で戻ります。消すときは `hideDisplay` を使います。
- 表示だけが別のチャンクにあり、そこだけが解放されて読み直されたときも、同じように
  戻ります。その間に変えたり隠したりしたことも残ります。
- 体に乗せているわけではないので、体の座席は空いたままで、`translation` と
  `animateDisplay` もふつうに使えます。エンジンが tick ごとに動かします。
  `teleportDuration` は、書かなければ 3 です。この表示に `teleport` を使っても、
  すぐ元の位置に戻ります。
- 表示の向きは、`yaw` と `pitch` を書かなければ、現れたときの体の向き（pitch は 0）
  です。
- 歩くモブにどれくらい滑らかに付いていくかは、実際のクライアントでは見ていません。

## NPC の役目

`defineNpc` に `role` を書くと、名前の下に 2 行目が出ます。

```ts
defineNpc("baker", { name: "&6パン屋", role: "&7焼きたて", ... });
```

2 行は 1 つの文字の表示 `actorDisplay("npc_baker", "nameplate")` になり、足元から
2.1 ブロック上に出ます。このとき体には名前を付けないので、`@e[name=パン屋]` の
ようなセレクターでは見つかりません。`role` を書かなければ、何も変わりません。
ほかの表示は、actor と同じように `displays` に書きます。
