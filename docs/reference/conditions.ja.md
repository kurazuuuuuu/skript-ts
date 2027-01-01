# 条件

[対応サブセット](../reference.ja.md)の一部です。

| TypeScript                                        | Skript                                        |
| ------------------------------------------------- | --------------------------------------------- |
| `hasPermission(target, "node")`                   | `<target> has permission "node"`              |
| `hasItem(target, item)`                           | `<target> has <item>`                         |
| `canHoldItem(target, item)`                       | `<target> can hold <item>`                    |
| `isOp(target)`                                    | `<target> is op`                              |
| `isOnline(target)`                                | `<target> is online` ([詳しく](online.ja.md)) |
| `equals(a, b)`                                    | `<a> is <b>`                                  |
| `notEquals(a, b)`                                 | `<a> is not <b>`                              |
| `greaterThan(a, b)`                               | `<a> is greater than <b>`                     |
| `greaterOrEqual(a, b)`                            | `<a> is greater than or equal to <b>`         |
| `lessThan(a, b)`                                  | `<a> is less than <b>`                        |
| `lessOrEqual(a, b)`                               | `<a> is less than or equal to <b>`            |
| `contains(a, b)`                                  | `<a> contains <b>`                            |
| `startsWith(t, prefix)`                           | `<t> starts with <prefix>`                    |
| `endsWith(t, suffix)`                             | `<t> ends with <suffix>`                      |
| `eventCancelled()`                                | `event is cancelled`                          |
| `chance(p)`                                       | `chance of <p>`                               |
| `and(c1, c2, ...)` / `or(c1, c2, ...)` / `not(c)` | 入れ子の `if`/`else` へ展開（下記）           |

比較の意味論（推測ではなく本家 Skript 2.17.1 の実挙動で裏取り済み）:
文字列の等値は **大文字小文字を区別しません**。異なる型の値は決して
等しくなりません（数値の `1` と文字列 `"1"` は非等値）。**値なし**
（未設定の変数）は何とも等しくなく、値なし同士でも等しくありません。
不等値は等値の厳密な否定で、未設定の変数は「0 ではない」が真に
なります。大小比較は数値、時間、日時に有効です。文字列や型の混在は
大きくも小さくもなく、否定形も厳密な否定です（比較不能な組は
「より大きくない」が真）。エンジン jar も同じ意味論をネイティブに
実装しています。

気づきにくい規則もあります。どれも両モードで同じです
（`examples/comparisons.ts`）。

- `greaterOrEqual` と `lessOrEqual` は、同じテキストや同じアイテムなど、
  等しい値なら種類を問わず真です。
- 接続中のプレイヤーは自分の名前と、エンティティとブロックは自分の
  いる位置と等しくなります。ブロックは、同じ種類のただのアイテム1個と
  等しくなります。
- リストは、すべての要素が比較を満たすときだけ真です。`(3, 1) > 0` は
  真で、`(3, 1) > 2` は偽です。2つのリストは、同じ値が同じ順に並んで
  いるときも等しくなります。

**差が 1e-10 より小さい数は、どの比較でも等しい**扱いです（両方のランタイム）。
`0.1 + 0.2` は `0.3` と等しく、`0.1` を 10 回足せば `1` 以上です。この幅は数が
大きくなっても変わりません。`0 * -1.5` のような負のゼロはゼロと等しく、`-0` と
表示されます。変数の添字としては、`0` とは別の添字です。

論理演算は `.sk` のテキストとしては出力しません。Skript 2.17.1 は
条件位置の接続表現を、試した全ての形（裸・括弧つき・他の条件との
混在）でパース拒否し、一般の `not` 条件も存在しないからです。
そのため `ifElse` は論理を制御フローへ展開します。`and` は2番目の
検査を1番目の中に入れ子にし（else 節を複製）、`or` は else 節側へ
入れ子にし、`not` は else がある場合は分岐交換、ド・モルガンの
適用、そして Skript ネイティブの否定形（`is not ...`、
`does not have permission`）を使い分けます。このサブセットの条件は
純粋（副作用なし）なので、この展開は意味論的に厳密です。エンジン
側は `and`/`or`/`not` を直接評価します。

chance の意味論（本家 Skript 2.17.1 の実挙動で裏取り済み）: 引数は
**割合**で、`chance(0.5)` は半分の確率で成功する。これは本家自身の
パーセントモデルで、`50%` リテラルは数値 0.5 であり、式の後ろに
パーセント記号を書く形（`chance of {p}%`）は 100 で割る。1 以上は
常に成功し、負の値は決して成功せず、値なし・数値以外も成功しない。
検査のたびに引き直すため、`whileLoop` の頭にも使える（反復ごとに
再抽選）。非対称な点が1つある。本家には **chance の否定形が存在
しない**ため、`not(chance(...))` は `if` に else 節がある場合のみ
展開でき（分岐交換）、なければ明示的なエラーでビルドが失敗する。
`whileLoop` の頭では否定も使える（[while の条件の論理](while-logic.ja.md)）。（本家
自身は空の `if chance ...:` 節を読み込み警告だけで受け入れ、それで
否定を表現することもできるが、skript-ts は警告を出す出力を避けて
明示的なビルドエラーを選んでいる。）
