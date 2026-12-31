# エフェクト（文）

[対応サブセット](../reference.ja.md)の一部です。

| TypeScript                                        | Skript                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------- |
| `send(target, message)`                           | `send "<text>" to <target>`（任意の式。テキストは引用符つき、それ以外は素の値） |
| `broadcast(message)`                              | `broadcast "<text>"`（任意の式）                                                |
| `executeConsoleCommand(command)`                  | `execute console command "<text>"`（任意の式。下記参照）                        |
| `give(target, itemName, amount)`                  | `give <amount> <item> to <target>`                                              |
| `teleport(target, location)`                      | `teleport <target> to <location>`                                               |
| `set(variable, value)`                            | `set {var} to <value>`                                                          |
| `add(variable, value)`                            | `add <value> to {var}`                                                          |
| `ifElse(cond, then, else?)`                       | `if <cond>:` … `else:`                                                          |
| `loopPlayers(body)`                               | `loop all players:`                                                             |
| `listAdd(list, value)`                            | `add <value> to {list::*}`                                                      |
| `listRemove(list, value)`                         | `remove <value> from {list::*}`                                                 |
| `deleteVar(target)`                               | `delete {var}` / `delete {list::*}`                                             |
| `loopList(list, body)`                            | `loop {list::*}:`                                                               |
| `loopTimes(count, body)`                          | `loop <n> times:`                                                               |
| `loopRange(from, to, body)`                       | `loop numbers from <a> to <b>:`                                                 |
| `whileLoop(cond, body)`                           | `while <cond>:`（葉条件のみ、[ループ](lists-and-loops.ja.md)を参照）            |
| `wait(amount, unit)`                              | `wait <n> ticks` / `seconds` / `minutes`                                        |
| `returnValue(value)`                              | `return <value>`（`defineFunction` 内）                                         |
| `stopTrigger()`                                   | `stop`（トリガー／関数からの早期終了）                                          |
| `callStmt(name, ...args)`                         | `<name>(<args>)` を単独の文として                                               |
| `cancelEvent()`                                   | `cancel event`（キャンセル可能なイベントのハンドラ内）                          |
| `uncancelEvent()`                                 | `uncancel event`                                                                |
| `setDamage(value)`                                | `set damage to <value>`（`onDamage` 内）                                        |
| `replaceAllIn(var, find, repl, caseSensitive?)`   | `replace all <find> in {var} with <repl>`（指定時は `with case sensitivity`）   |
| `replaceFirstIn(var, find, repl, caseSensitive?)` | `replace first <find> in {var} with <repl>`                                     |

**コンソールコマンド実行**（`executeConsoleCommand`）:
コマンド文字列をサーバーコンソールとして実行します。
これはサブセットの**最終手段**であり、専用ビルダーの
代替ではありません。**完全なコンソール権限**で実行さ
れるため、プレイヤーが影響できる文字列（コマンド引数、
チャット、変数）はそのまま権限チェックなしのコンソー
ルコマンドになります。フィードバックはプレイヤーでは
なくコンソール／サーバーログに行き、結果値はありませ
ん。先頭の `/` は許容され、エンジンはディスパッチ前に
ちょうど1つ取り除きます。欠けた／空のコマンドは
no-op で、未知のコマンドがトリガーを止めることは
ありません（いずれも本家 Skript 2.17.1 で裏取り済み）。
引数が不完全な既知のコマンドもトリガーを止めません
（`setworldspawn 0 61 133 180` は Paper が
`Incomplete (expected 2 coordinates)` として拒否します
が、Skript は `Failed to execute command: …` を INFO
に記録し、次の文へ続行します。実行側が例外を投げる
プラグインコマンドでも後続の文は実行され、例外自体
は Paper が記録します）。エンジンはこれに合わせて、
ディスパッチの周りでのみ `Error` ではなく `Exception`
を捕捉し、コマンド名と根本原因を含む警告を1件記録
して続行します（後続の文は捕捉の外にあるため、二重
実行も握り潰しも起こりません）。引数が不完全なコマン
ドはこの1行だけですが、それ以外の失敗では例外のスタッ
クトレースも記録します。Paper が例外を記録するとは限ら
ないためです（エンジンで実測: 定期処理から実行した場合
は Paper の記録が無く、コマンドから実行した場合は Paper
自身が記録しました。ほかのイベントは未確認です）。

`command()` の本体の中から実行したコンソールコマンドは、
その場では動きません。本体が終わるか `wait` に達するまで
Paper が保留します。そのため、同じ位置への `setblock` の
あとに `setBlockAt` を書いても、最後に残るのは `setblock`
の結果です。定期処理と `onJoin` の中、そして `wait` の
あとでは、その場で実行されます（Paper 1.21.11 の Skript
2.17.1 とエンジンで、外側のコマンドをコンソールとプレイ
ヤーの両方から実行して実測し、結果は同じでした。ほかの
イベントは未確認です。プレイヤーが打ったコマンドでの順序は
`examples/behavior/consolehold.behavior.ts` で固定して
います）。
