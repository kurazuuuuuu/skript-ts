# addon

[対応サブセット](../reference.ja.md)の一部です。

`skript-ts` 本体にあるのは、どのプロジェクトでも使うもの、つまり Skript の
書き方と、組み立てるための部品です。特定の種類のゲームのためのものは addon に
分け、同じパッケージの別の入口から import します。インストールや有効化は
要りません。

```ts
import { give, script } from "skript-ts";
import { defineNpc } from "skript-ts/addons/npc";
```

| import 元                | 中身                          |
| ------------------------ | ----------------------------- |
| `skript-ts/addons/boss`  | [`defineBoss`](bosses.ja.md)  |
| `skript-ts/addons/npc`   | [`defineNpc`](npcs.ja.md)     |
| `skript-ts/addons/quest` | [`defineQuest`](quests.ja.md) |

## 自分で書く

addon は `src/addons/<名前>/` というフォルダで、利用者に渡すものを `index.ts`
から export します。利用者のプロジェクトと同じ立場で書きます。

- import してよいのは、公開の入口 `../../index.js` と、ほかの addon の
  `index.js` だけです。足りないものは、先に公開します。
- 本体は addon を import しません。してよいのは CLI とプレビューだけです。

これを破る import は `pnpm check` が止めます。

## 文を受け取る関数のために

コールバックから文を受け取り、関数の中に入れる addon や自作のライブラリの
ために、関数が 2 つあります。

- `requireOwnPlayer(what, statements)` は文をそのまま返します。中に
  `player()` か `eventPlayer()` があれば、`what` で始まる `RangeError` を
  投げます。関数の中にはそのプレイヤーがいないので、コールバックに渡された
  プレイヤーを使ってもらうためです。
- `changedVariables(statements)` は、その文が書き換える変数の名前の集合を
  返します。`when` や繰り返しの中も見ますが、呼び出した関数の中は見ません。
