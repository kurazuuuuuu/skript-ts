# コマンド

[対応サブセット](../reference.ja.md)の一部です。

`command(name, args, body, options?)` — 型付き引数を任意個まで定義できます
（意味論の全体は下記「コマンド定義」を参照）。`args` は従来形式の引数型1つ
（`"text"` / `"player"` / `"integer"`、常に省略可能、第4引数に真偽値も可）か、
`cmdArg(type, optional?)` のリストです。省略可能引数は `[<type>]`、
必須引数は `<type>` と出力されます。本体は `trigger:` セクションになります。

## コマンド定義

コマンドは型付き引数を任意個まで取れ、`permission` / `usage` /
`aliases` のセクション要素も備えます。コア言語として Skript
モードとエンジン jar で同一意味論です。以下の挙動はすべて本家
Skript 2.17.1 へのプローブで裏取りしました（開発ログ参照）。
本家はコマンドを **Brigadier** で登録するため、引数の失敗は
バニラ Brigadier のメッセージとなり、本体は実行されません。
エンジン側のマッチャもこれを正確に再現します。

- **引数**: `command(name, [cmdArg(type, optional?), ...], body, options?)`。
  型は `"text"` / `"player"` / `"offlinePlayer"` / `"integer"` /
  `"number"` / `"boolean"` / `"item"`。本体では `argument(n)`
  （1始まり）でパース済みの値を読みます。従来の単一引数形式は
  そのまま使えます。
- **パース**: `player` 引数はオンラインのプレイヤーをフルネームで
  解決します（大文字小文字を区別しない）。オフライン・未知の名前は
  `No player was found` で失敗し（コンテキスト行なし）、セレクタ
  （`@a` 等）は拒否されます。`integer` は Brigadier の long
  （`Expected long` / `Invalid long '...'`）、`number` は double
  （`Expected double`）、`boolean` は小文字の `true` / `false`
  のみ。`item` 引数は1トークンの名前空間付きアイテム ID
  （`diamond_sword`、`minecraft:diamond_sword`）で、未知の ID は
  `Unknown item 'minecraft:...'` で失敗します。`offlinePlayer` は
  **任意の名前**を受け付けます。`text` 引数は1トークン、末尾位置では
  行の残り全部を取り込みます。不正な値、余分なトークン
  （`Incorrect argument for command`）、必須引数の不足はいずれも
  呼び出しを失敗させます。フィードバックはチャットメッセージ
  **1件**で、理由＋改行＋`<--[HERE]` コンテキスト行の形です。
- **省略可能引数**（`[<type>]`）: 省略すると値なし、与えた値は検証
  されます。必須引数の前にある省略可能引数は**バックトラック**し、
  `[<integer>] <text>` に対して入力 `hello` はテキストとして
  読まれます。**引数のデフォルト値は提供しません**: 本家の
  `[<type> = <expr>]` 形式はロードできるものの壊れており
  （プローブ確認: 値を渡すとディスパッチ失敗、省略しても
  デフォルトは適用されない）、サブセットには入れません。
- **セクション**: `permission`（持たない送信者はコマンドを
  アドレスできず、失敗表示は未知のコマンドと同じ形。OP と
  コンソールは通過）、`usage`（そのまま送信される。表示されるのは
  引数不足の失敗のときだけ）、`aliases`（追加の名前。先行スラッシュ
  の有無はどちらでも可）。**`permission message` は提供しません**:
  本家で非推奨化され、実際には届きません（プローブ確認）。

`examples/commands.ts` が全体を網羅します — `/cpoke`、
`/croll`、`/citem`、`/ctell`、`/cmix`、`/coff`、`/cadmin`、
`/cuse`、`/calias`（＋`/ca2`、`/ca3`）— そして
`examples/behavior/commands.behavior.ts` が2体のボットで両
ランタイムを通し、失敗メッセージの文面と権限ゲート（権限を
持たない送信者からの見え方）まで確認します。

意図的な相違と見送り（記録済み）: エンジンはスペース区切りの
トークン単位でマッチするため、Brigadier リーダがトークン途中で
止まるケース（数値にゴミが融合した入力）は部分パースではなく
トークン全体のエラーになります。タブ補完はエンジンモードでは
プラットフォーム既定（本家は Brigadier の候補提示）。
`executable by` / `prefix` / クールダウンのセクションと、
式で型を決めるカスタム引数は今回の対象外です。
