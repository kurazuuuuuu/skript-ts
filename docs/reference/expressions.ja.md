# 式

[対応サブセット](../reference.ja.md)の一部です。

数値の位置にはプレーンな JavaScript 数値をそのまま書けます。
数値式を受け取る引数（`location()` の座標、`wait` や
`loopTimes` の回数、`sphere` / `cylinder` の半径、スロット番号、
`setHealth` などのエンティティ状態セッター、ボスバー進捗など）は
`NumArg` 型で、プレーンな数値はビルダーが `num()` と同じノードに
正規化するため、`location(1, 2, 3)` と
`location(num(1), num(2), num(3))` は同じ AST・`.sk`・IR を作ります。
広がるのは数値だけです。ロケーションなど他の種類の位置に文字列を
書くのは依然としてコンパイルエラーです。

`orElse(value, fallback)`（フィードバック #9）は、値が
あればその値、無ければ `fallback` です:
`orElse(variable("coin", player()), 0)`。これは Skript 自身の
`x otherwise y` で（本物の 2.17.1 で値の位置と文字列の中の
両方を実測）、括弧付きで出します —
`({coin::%player%} otherwise 0)` — `otherwise` は Skript の
算術より弱く結合するからです（実測: `{v}` が 10 のとき
`{v} otherwise 2 * 3` は 10 と読み、30 にはなりません）。
値の式は、値が立つ場合も既定に倒れる場合もちょうど
1 回だけ評価されます（回数を数える関数で実測）。倒れるのは
値が無いときだけで、空文字 `""` や `0`、`false` を持つ変数は
設定済みとしてそのまま立ちます（実測）。エンジンでは、
空の多値も `isSet` と同じく「無し」として扱います。結果の型は
既定値から決まります: 数値リテラル（または `num()`）の
既定値なら `NumExpr`、文字列・真偽値でも同様で、式の
既定値ならその式の型になります。メッセージ補間には一般的な埋め込み制限が
1 つあります（2.17.1 で実測）: `%...%` の補間の中では、出力された形が
文字列リテラルの中に `%` を含む場合（「%」を含むここの既定値でも、
変数の添字でも、関数呼び出しの引数でも、補間が引用符付きテキストの
内側に入る入れ子の `fmt(...)` でも）や、1 段目の変数添字が
引用符付き文字列の場合（`%{s::%"big mac"%}%`）に、Skript が
読み込みに失敗します。リテラルだけの入れ子の `fmt(...)`（出力された
引用符付きテキストに `%` が無いもの。`"total::1"`）は読み込めて
読み戻せます。エミッタは読み込みに失敗する出力の形だけを
ビルド時に拒否します（値の位置では同じ式も
問題ありません）。先に変数に入れて、その変数を
補間してください。`examples/orelse.ts` に
一通りを示します。

| TypeScript                                                       | 値の位置                                                     | 文字列の中                             |
| ---------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------- |
| `player()`                                                       | `player`                                                     | `%player%`                             |
| `eventPlayer()`                                                  | `event-player`                                               | `%event-player%`                       |
| `loopPlayer()`                                                   | `loop-player`                                                | `%loop-player%`                        |
| `victim()`                                                       | `victim`                                                     | `%victim%`                             |
| `argument(n)`（1始まり）                                         | `arg-<n>`                                                    | `%arg-<n>%`                            |
| `chatMessage()`                                                  | `message`                                                    | `%message%`                            |
| `variable(name)`                                                 | `{name}`                                                     | `%{name}%`                             |
| `variable(name, index)`                                          | `{name::%<index>%}`                                          | `%{name::%<index>%}%`                  |
| `listVar(name)`                                                  | `{name::*}`                                                  | `%{name::*}%`                          |
| `localVar(name)` / `localVar(name, index)`                       | `{_name}` / `{_name::%<index>%}`                             | `%{_name}%`                            |
| `localList(name)`                                                | `{_name::*}`                                                 | `%{_name::*}%`                         |
| `call(name, ...args)`                                            | `<name>(<args>)`                                             | `%<name>(<args>)%`                     |
| `orElse(value, fallback)`                                        | `(<value> otherwise <fallback>)`                             | `%(<value> otherwise <fallback>)%`     |
| `listSize(list)`                                                 | `size of {name::*}`                                          | `%size of {name::*}%`                  |
| `loopValue()`                                                    | `loop-value`                                                 | `%loop-value%`                         |
| `loopIndex()`                                                    | `loop-index`                                                 | `%loop-index%`                         |
| `str(s)`                                                         | `"<s>"`                                                      | 素のテキスト                           |
| `num(n)` / `bool(b)`                                             | `42` / `true`                                                | 同じ                                   |
| `item(name)`                                                     | `diamond sword`                                              | 同じ                                   |
| `locationOf(e)`                                                  | `location of <e>`                                            | `%location of <e>%`                    |
| `eventBlock()`                                                   | `event-block`                                                | `%event-block%`                        |
| `eventItem()`                                                    | `event-item`                                                 | `%event-item%`                         |
| `toolOf(target)`                                                 | `tool of <target>`                                           | `%tool of <target>%`                   |
| `offHandToolOf(target)`                                          | `offhand tool of <target>`                                   | `%offhand tool of <target>%`           |
| `attacker()`                                                     | `attacker`                                                   | `%attacker%`                           |
| `damageAmount()`                                                 | `damage`                                                     | `%damage%`                             |
| `damageCause()`                                                  | `damage cause`                                               | `%damage cause%`                       |
| `typeOf(e)`                                                      | `type of <e>`                                                | `%type of <e>%`                        |
| `plus(a, b)` / `minus(a, b)` / `times(a, b)` / `dividedBy(a, b)` | `(<a> + <b>)` など                                           | `%(<a> + <b>)%` など                   |
| `remainder(a, b)`（5演算子は `arith(op, a, b)` でも可）          | `mod(<a>, <b>)`                                              | `%mod(<a>, <b>)%`                      |
| `randomNumber(a, b)`                                             | `random number between <a> and <b>`                          | `%random number between <a> and <b>%`  |
| `randomInteger(a, b)`                                            | `random integer between <a> and <b>`                         | `%random integer between <a> and <b>%` |
| `floor(e)` / `ceil(e)` / `abs(e)` / `sqrt(e)`                    | `floor(<e>)` など                                            | `%floor(<e>)%` など                    |
| `round(e)` / `round(e, places)`                                  | `round(<e>)` / `round(<e>, <places>)`                        | `%round(<e>)%` など                    |
| `min(...es)` / `max(...es)`（引数は1つ以上）                     | `min(<es>)` / `max(<es>)`                                    | `%min(<es>)%` など                     |
| `fmt(...parts)`                                                  | `"<parts>"`                                                  | 外側の文字列に平坦化                   |
| `textLength(t)`                                                  | `length of <t>`                                              | `%length of <t>%`                      |
| `substring(t, from, to)`                                         | `substring of <t> from <a> to <b>`                           | `%substring of <t> from <a> to <b>%`   |
| `firstChars(t, n)` / `lastChars(t, n)`                           | `first <n> characters of <t>` / `last <n> characters of <t>` | `%first <n> characters of <t>%` など   |
| `charAt(t, i)`                                                   | `character at <i> in <t>`                                    | `%character at <i> in <t>%`            |
| `upperCase(t)` / `lowerCase(t)`                                  | `<t> in uppercase` / `<t> in lowercase`                      | `%<t> in uppercase%` など              |
| `splitText(t, delim, caseSensitive?)`                            | `split <t> at <d>`（指定時は `with case sensitivity`）       | `%split <t> at <d>%`                   |
| `joinText(list, delim?)`                                         | `join <list>` / `join <list> with <d>`                       | `%join <list> with <d>%`               |
| `colored(t)` / `formatted(t)`                                    | `colored <t>` / `formatted <t>`                              | `%colored <t>%` など                   |
| `uncolored(t)` / `unformatted(t)`                                | `uncolored <t>` / `unformatted <t>`                          | `%uncolored <t>%` など                 |

算術の意味論（本家 Skript 2.17.1 の実挙動で裏取り済み）: 被演算子は
原則として両方とも数値です。例外は `+` で、両方が文字列なら連結に
なります（`"5" + "6"` は数値の 11 ではなく文字列 `"56"`）。それ以外の
型の組み合わせ（文字列と数値の混在も、どちらの順でも）はエラーに
ならず「値なし」になります。**値なしの被演算子は型違いとは別物**
です（フェーズ13のプローブで確定）。4つの中置演算子では、相手が
数値なら値なしは 0 として扱われます（未設定の変数 `+ 100` は `100`、
`* 2` は `0`、`5 /` 未設定 は Infinity）。相手が文字列・真偽値の
場合と、両辺とも値なしの場合は「値なし」になります。除算は実数
除算で、ゼロ除算は doubles の規則に従います（`1 / 0` は Infinity）。
出力は常に括弧で囲むため、Skript 自身の演算子優先順位に依存し
ません。剰余は Skript の `mod()` 関数です（Skript に中置の剰余
演算子はありません）。数学的剰余で、結果の符号は除数に一致します
（`mod(-1, 10)` は `9`）。除数がゼロのときは NaN です。なお
`mod()` は 0 代入をしません（被演算子が値なしなら結果も値なし）。

乱数の意味論（本家 Skript 2.17.1 の実挙動で裏取り済み）: 抽選式は
評価のたびに新しい乱数を引く。シードはなく、どちらの実行系でも
再現性はない。両端とも数値でなければならない。値なし・数値以外の
端は「値なし」になる（本家で文字列の端が読み込みエラーになるのは
リテラルの場合のみで、変数に入った文字列は実行時に値なしになり、
エンジンと同じ挙動）。逆転した範囲は抽選前に
入れ替える。`randomNumber` は範囲内一様（両端が等しければその値
そのもの）。`randomInteger` は閉区間の中にある整数全体から一様に
引く（下端は切り上げ、上端は切り捨てで内側へ寄せる）。したがって
`randomInteger(1.5, 3.5)` は {2, 3} から、`randomInteger(-3.5, -1.5)`
は {-3, -2} から、`randomInteger(1, 3)` は {1, 2, 3} から引く。
整数を1つも含まない範囲（`randomInteger(1.2, 1.8)`）はエラーでは
なく「値なし」になる。端が無限大や NaN のときも「値なし」。
数学関数（フェーズ29。本家 Skript 2.17.1 の実挙動で裏取り済み）:
7関数はいずれも、被演算子が値なしか数値でなければ「値なし」に
なります。`"2.5"` のような数値文字列は数値として扱われず、
中置演算子のような 0 代入もありません。`floor` と `ceil` は
整数を返します（`floor(2.5)` は `2`、`floor(-2.5)` は `-3`、
`ceil(-0.5)` は `0`）。極端な値では Java の `(long)` キャストと
同じ飽和をします（`floor(NaN)` は `0`、`floor(Infinity)` と
`floor(1e19)` はどちらも `9223372036854775807` にクランプ）。
`abs` と `sqrt` は素の double 演算です（`abs(-0.5)` は `0.5`、
`sqrt(2)` は約 `1.41`、負数の平方根は NaN）。`min` と `max` は
1つ以上の引数を取ります（引数ゼロは Skript のパースエラーに
なるため、ビルダーは RangeError を投げます）。競合するのは
数値の引数だけで、値なし・数値でない引数は静かに脱落します
（`min(未設定, 5)` は `5`）。NaN の候補は、位置によらず
NaN でない候補に負けます。全候補が NaN なら結果は NaN、
数値の候補が無ければ結果は値なしです。引数にはリストも書けて
（`max(listVar("scores"))`）、その要素がすべて候補になります。

`round` は桁数引数（places）によって3つの挙動に分かれます。
places の既定は 0 で、値なしか数値でない places は 0 として
扱われ、小数の places はゼロ方向へ切り捨てられます
（`round(1.2345, 2.9)` は小数第2位で丸める。NaN の places では、
整数はそのまま、ほかの値は NaN になる）。places = 0
（および引数1つの形）では、0.5 の境界はプラス無限大方向へ
丸まります（`round(2.5)` は `3`、`round(-2.5)` は `-2`、
`round(-0.5)` は `0`）。（これは Skript 自身の `round()` 関数
であり、タイトルのタイミング用に別途確定した half-truncate
の仕様とは無関係です。）places が正の場合は、値の10進表記を
その桁で丸め、0.5 の境界はゼロから離れる方向へ丸まります
（`round(2.675, 2)` は `2.68`、`round(1.005, 2)` は `1.01`、
`round(-0.125, 2)` は `-0.13`）。places が負の場合は、整数型の
値（long。Skript モードでの整数リテラルなど）はそのまま通過
します（`round(15, -1)` は `15`）。それ以外の値は、まず
places = 0 の規則で整数へ丸められ、その整数が同じ規則で
十の位・百の位へ丸まります（`round(14.9, -1)` は `20`、
`round(123.456, -1)` は `120`、`round(-14.9, -1)` は `-10`）。
エンジン側の相違が1つあります。エンジンではリテラルと
コマンド引数は double として表されるため、整数リテラルは
エンジンでは double の経路をたどります（`round(15, -1)` は
エンジンでは `20`、Skript では `15`）。実行時に得た long
（たとえば変数に入れた `floor()` の結果）は両ランタイムで
そのまま通過します。

注意: `on death` イベントには `player` が存在せず、Skript にエラーとして
弾かれます（"There's no player in an on death event"）。死亡したプレイヤーは
`victim()` で表します。これは Skript 2.17.1 での実サーバー検証で見つかった
もので、まさにその検証段の存在理由です。

注意: 文字列の中で変数の値を展開するには `%...%` で囲む必要があります。
文字列内の素の `{...}` は Skript ではリテラル文字列として扱われます
（エラーにはならず、誤ったテキストがそのまま送信されます）。この囲みは
エミッタが行います。この問題は読み込み確認ではなく、[振る舞い
テスト](../verification.ja.md)で検出されました。
