# 変数のハンドル

[サポート対象](../reference.ja.md)の一部です。

型付きハンドルは、変数ビルダーの上の純粋な糖衣です —
キーの作りを一か所に集約し、まったく同じ AST を作るので、
新しい `.sk` 形式も実行時の違いもありません。

`playerVar(name)`（フィードバック E6）は、プレイヤーで索引付けされる
グローバル変数 1 つを扱います。各メソッドに渡すプレイヤー式が
索引 — プレイヤーごとのスロット — です:

| TypeScript                              | 同等のビルダー形式                      |
| --------------------------------------- | --------------------------------------- |
| `playerVar(name).of(player)`            | `variable(name, player)`                |
| `playerVar(name).set(player, value)`    | `set(variable(name, player), value)`    |
| `playerVar(name).add(player, value)`    | `add(variable(name, player), value)`    |
| `playerVar(name).remove(player, value)` | `remove(variable(name, player), value)` |
| `playerVar(name).delete(player)`        | `deleteVar(variable(name, player))`     |

多段形式（ext-varindex）: プレイヤーの後（`playerVar` の場合）や
値の前（書き込みメソッドの場合）の追加の索引式で、同じ意味の上に
多段の変数を重ねます — `playerVar(name).of(player, skill)` は
`variable(name, player, skill)` で、`.set(player, skill, value)`
は `set(variable(name, player, skill), value)` で、
`.delete(player, skill)` はそのスロット 1 つを消します。型付きの
重ね定義は追加セグメントを最大 3 つまで受け付けます。
`variable()` / `localVar()` 自体は無制限です。

`localHandle(name)`（フィードバック E7）は、トリガーや
`defineFunction` の本体の中でのローカル変数 1 つを扱います:
`get()` は `localVar(name)` で、`set(value)` / `add(value)` /
`remove(value)` / `delete()` は `localVar(name)` に対する
対応する文です。索引付きでは、`get(i1, i2)` は
`localVar(name, i1, i2)` で、書き込みメソッドは値を前にして
索引を受け取ります（`set(i1, value)`）し、`delete(i1)` は
索引付きスロット 1 つを消します。

書き込みメソッドは `Expr` か、素の文字列 / 数値 / 真偽値のリテラルを
受け取り、正規化します（`str()` / `num()` / `bool()`）。
`Expr` はそのまま渡されます。どちらのコンストラクタも、空の名前を
定義箇所で RangeError で拒否します（`variable()` 自体は名前の
検査をしません。`localVar()` の非空ルールを先行して適用します）。

`memoryVar(name, ...indices)`（フィードバック #7）は、名前が
`-name` になる `variable()` です — 同じノードと同じ型なので、
`variable()` が使える場所ならどこでも使えます:
`set(memoryVar("last_place", player()), locationOf(player()))`。
どちらの実行時も、`-` で始まる変数を保存先ファイル
（Skript の `variables.csv`、エンジンの `variables.json`）に
書きません。Skript ではこれは元のルールそのもので
（2.17.1 で実測 — シャットダウン後、csv には通常の変数は残りますが
`-` の変数は残らず、再起動後も `-` の値は消え、通常の変数は
残ります）、エンジンもこれに合わせ、メモリ変数だけが
変わったときは保存自体を予約しません。値はセッションの間
生き続けます: スクリプトのリロードを越えて残り
（Skript で実測。エンジンのストアも自分のリロードを
越えて残ります）、再起動で消えます — 黙って消えます。
どこにも何も書かれないので、再起動後は保存されたことの
無い変数と同じく、設定されていないものとして読まれます。
再起動を越えて残すべきものは `variable()` に入れてください。
`memoryList(name)` はリスト全体の形です — 同じ `-` の名前の
`listVar()` で、`memoryVar(name, index)` が指す項目を
そのまま保持します。どちらも空の名前と、すでに `-` で
始まる名前を RangeError で拒否します（接頭辞は自分で付けます）。
`examples/memoryvar.ts` に両方を示します。

キーの注意点: エンジンでは、変数の索引として使われるプレイヤーは
プレイヤーの **UUID** でキーを作るので（フィードバック B6）、
ハンドルのスロットは名前を変えても残ります。Skript モードは
同じ `{name::%player%}` のテキストを出し、プレイヤー索引は
サーバーの Skript 設定（変数名にプレイヤー UUID を使うか）
に従って展開されます。`examples/varhandles.ts` は両方の
ハンドルで作った経済の流れを示します。

`uuidOf(player)`（フィードバック B6-3）は、プレイヤー、ほかの
エンティティ、ワールドの UUID をテキストの値として、どちらの
実行時でも読みます: エンジンは UUID を直接読み、Skript モードは元の
`uuid of %player%` を出します（本物の Skript 2.17.1 で実測 —
この形式は解析でき、エンジンが出すハイフン付き小文字の
UUID 文字列と同じものを返します）。それ以外の対象には
値がありません。結果は素のテキストなので、変数の索引としても
使え、UUID キー方式でプレイヤー索引が指す項目と同じものに
届きます。`examples/uuidof.ts` は値としても索引としても
使い、`examples/behavior/uuidof.behavior.ts` が両実行時で
固定します。
