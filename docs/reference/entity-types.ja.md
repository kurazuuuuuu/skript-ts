# エンティティの種類の名前

[サポート範囲](../reference.ja.md)の一部です。

`typeOf(entity)` は、エンティティの種類です。エンティティをテキストとして
使ったときも同じです（プレイヤーは名前になります）。この内容はすべて、
Paper 1.21.11 で `/summon` できる全種類を使って、本物の Skript 2.17.1 で
測ったものです。エンジンも同じ動きをします。

多くは、Minecraft の名前を空白で区切ったものです（`iron golem`、
`oak chest boat`）。次の種類には、Skript 独自の名前があります。

| Minecraft                                                                   | `typeOf`               |
| --------------------------------------------------------------------------- | ---------------------- |
| `text_display`、`block_display`、`item_display`                             | `display`              |
| `chest_minecart` と、コマンドブロック、かまど、ホッパー、スポナー、TNT 付き | `minecart`             |
| `end_crystal`                                                               | `ender crystal`        |
| `experience_bottle`                                                         | `bottle of enchanting` |
| `eye_of_ender`                                                              | `ender eye`            |
| `fireball`                                                                  | `large fireball`       |
| `fishing_bobber`                                                            | `fish hook`            |
| `item`                                                                      | `dropped item`         |
| `leash_knot`                                                                | `leash hitch`          |
| `lingering_potion`、`splash_potion`                                         | `thrown potion`        |
| `pufferfish`                                                                | `puffer fish`          |
| `tnt`                                                                       | `TNT`                  |
| `trader_llama`                                                              | `llama`                |
| `zombie_horse`                                                              | `undead horse`         |
| `zombified_piglin`                                                          | `zombie pigmans`       |

年齢、色、職業、帯電などでは名前は変わりません。子どものゾンビも
`zombie` です。

**種類で分けるとき**は、テキストにして比べます。どこでも動きます:
`equals(fmt(typeOf(e)), str("zombie"))`。商人のラマとラマ、チェスト付き
トロッコと空のトロッコを分けるには、タグを使ってください。
`item("zombie")` との比較は、コマンドの中や一部のイベントの中では真に
なりません（[イベント](events.ja.md)を参照）。そのためビルドが警告し、
比べるべきテキストを示します。`item("tnt")` や `item("arrow")` のように、
アイテムでもある名前には警告できません。`setBlockAt` のようにアイテムが
要る場所に `item("cow")` などを書くと、アイテム名の打ち間違いと同じく
ビルドが失敗します。

`item("zombie horse")` が種類を意味する場所では、先に変数やリストに
入れても同じです。そのときの値は、どちらのランタイムでも種類
`undead horse` です。エンジンでは2つ例外があります。変数に入れた
`item("pufferfish")` はアイテムでしかありません。また `trader llama` は
商人のラマの種類と等しくなりませんが、Skript では変数を左に書くと
等しくなります。

**イベントの絞り込み**（`onDamage(body, { victim: "llama" })`）には、
どちらの名前も使えます。`llama` でも `trader llama` でも、商人のラマに
一致します。`spawnEntity` も同じですが、例外が 2 つあります。Skript は
`leash knot` を `leash hitch` としてしか知りません。また、
`zombie pigmans` は表示だけで、読み取れません。`zombified piglin` を
使ってください。

[`examples/entitytypes.ts`](../../examples/entitytypes.ts) と動作テストが、
両方のランタイムで固定します。
