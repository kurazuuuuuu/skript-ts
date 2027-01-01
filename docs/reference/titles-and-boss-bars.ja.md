# 画面表示エフェクトとボスバー

[対応サブセット](../reference.ja.md)の一部です。

タイトル、アクションバー、ボスバーはコア言語として、
Skript でもエンジン jar でも同一意味論で動きます。以下の
挙動はすべて本家 Skript 2.17.1 に対して、クライアントの
パケットを生で捕捉して裏取りしました（開発ログ参照）。

- **タイトル**: `sendTitle(target, text, options?)`。
  `options.subtitle` と、リテラルの時間指定 `fadeIn` /
  `stay` / `fadeOut`（各 `{ amount, unit }`、小数可）。
  時間指定の尾部は対象の **後ろ** に来ます —
  `... to player for 5 seconds with fadein 1 second and
  fade out 1 second`（`for` を `to` の前に置くと本家でも
  パースエラー）。ワイヤ挙動: 時間指定が **無い** 場合は
  時間パケット自体が送られず（クライアントは前回の時間を
  維持）、**いずれか** を指定すると時間パケットが1つ
  テキストパケットに先行し、未指定部分は既定値
  **フェードイン10 / 表示70 / フェードアウト20 ticks** で
  埋まります。パケット順序は 時間 → サブタイトル →
  タイトルの順。タイトルのみの送信ではサブタイトル
  パケットは送られず、その逆も同様です。
  `sendSubtitle(target, text, timingOptions?)` は
  サブタイトルのみの形式。`clearTitle(target)` は
  タイトルを消し、`resetTitle(target)` は時間設定も
  リセットします（リセットフラグ付きの1パケット）。
  タイトルのテキストは任意の式で、チャットメッセージと
  同じく文字列化されます。
- **アクションバー**: `sendActionBar(target, message)` —
  1パケットのみで、時間の概念はありません。
- **ボスバー**（Skript 2.16 からコア）: 作成式
  `bossBar({ title?, color? })` がバーの値を生成します
  （新規バーはタイトル空、進捗1、白、無地スタイル —
  すべて追加パケットから読み取り）。`setBossBarTitle` /
  `setBossBarColor`（リテラル名: pink、blue、red、green、
  yellow、purple、white）/ `setBossBarProgress` が
  プロパティを書き換えます。進捗は **0..1 の割合** で、
  本家はクランプします（50 を書くと 1 と読み戻される。
  手書き Skript のパーセントリテラルはこの割合を
  100で割ったもの）。`addBossBarViewer` /
  `removeBossBarViewer` が閲覧者を管理し、
  `bossBarTitleOf` / `bossBarProgressOf` がプロパティを
  読み戻します。**バーは保存できません**: 永続変数への
  格納は本家ではロードエラー（"a boss bar cannot be
  saved"）になるため、バーはローカル変数に置きます。
  エンジン側はエラーの代わりに値をメモリ上に保持し、
  変数の保存時に落とします（記録済みの相違）。
  タイトルが値なしかテキストでなければ、バーは作られません。
  テキストの中では `boss bar titled 'Hello'`、キーがあれば
  `boss bar with id 'minecraft:raid' titled 'Hello'` となります。
  `nameOf(bar)` もタイトルを返します。

- **キードボスバー、スタイル、フラグ、セクション**
  （フェーズ24、2.17.1 でプローブ）:
  `keyedBossBar(key, { title?, color? })` はサーバーの
  永続ボスバーストレージにバーを作成します。作成の評価は
  そのキーに保存された既存のバーを新しいバーで **置き換え**
  ます（タイトル空、進捗 **0** — バニラのカスタム
  ボスバーの初期値）。`keyedBossBarOf(key)` はキーで
  取得し、存在しないキーは値なしで、バーを作ることも
  ありません。キーは完全な名前空間キーです（裸のキーは
  `minecraft:` 名前空間。使える文字は小文字・数字と
  `.` `_` `-`、キー部分はさらに `/`）。無効なキーは
  本家では実行時エラーとなり、こちらでは値なしに
  なります。`deleteKeyedBossBar(key)` は保存された
  バーを削除します（存在しなければ静かな no-op）。
  キードバーは **保存できます**: 永続変数にはキーが
  記録され、読み込み時に解決されます。再起動後も
  残りますが、進捗だけはバニラのストレージが保存
  しないため 0 と読み戻されます。`bossBarKeyOf(bar)` は
  `namespace:key` の全文を読みます（無名バーでは
  未設定）。`setBossBarStyle(bar, style)` はスタイル
  リテラル（`solid`、`6 notches`、`10 notches`、
  `12 notches`、`20 notches`）を書き、
  `bossBarStyleOf(bar)` は `solid` または `N segments`
  と読み戻します（本家の非対称な綴り）。
  `setBossBarFlag(bar, flag, enabled)` のフラグは
  `darkenSky` / `createFog` / `playBossMusic` で、
  make / make-no-longer 形式を出力します。条件
  `bossBarDarkensSky` / `bossBarCreatesFog` /
  `bossBarPlaysBossMusic` が読み取りに使えます
  （新規バーは全フラグ off）。
  `createBossBarSection(target, body, { key?, color? })`
  はセクション作成形式で、本体は新しいバーを
  `eventBossBar()`（`event-bossbar`）として参照し、
  対象変数への束縛は本体の実行後に行われます。
  セクションのヘッドには色は使えますがタイトル句は
  ありません（ドキュメントのキード＋タイトルの
  セクション例は本家でパースできません — タイトルは
  本体で設定します）。記録事項として再現しないもの:
  キード **作成** 式の削除は本家がクラッシュする
  （ClassCastException）ため、削除はこちらでは取得
  形式を出力します。セクション内では外側イベントの
  `player` が見えない点は本家と同じです。

`examples/display.ts` が全体を exercise します — 参加時の
時間指定付きタイトル＋サブタイトルとアクションバー、
`/dtplain`、`/dtstay`、`/dtsub`、`/dtclear`、`/dtreset`、
`/dbar` の各コマンドと、`/dbshow` / `/dbfresh` のボスバー
ライフサイクル — そして
`examples/behavior/display.behavior.ts` が両ランタイムで
クライアントの実際のタイトル / アクションバー /
ボスバーのパケットを検証します。

`examples/bossbar.ts` がキードバーの一連を `/bossbar`
コマンドとして実行し、
`examples/behavior/bossbar.behavior.ts` が両ランタイムで
ナレーション列（作成 / リセット / スタイル / フラグ /
キー / セクション / 変数保存 / 削除）と表示バーの
ワイヤパケットを検証します。

意図的な見送り（記録済み）: タイトル対象の
複数オーディエンス（本家は `%audiences%`。本サブセットの
送信系は他と同様に単一プレイヤー対象）。
