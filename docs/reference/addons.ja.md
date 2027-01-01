# addon

[対応サブセット](../reference.ja.md)の一部です。

`skript-ts` 本体にあるのは、どのプロジェクトでも使うもの、つまり Skript の
書き方と、組み立てるための部品です。特定の種類のゲームのためのものと、
サーバーの外とつなぐものは addon に分け、同じパッケージの別の入口から
import します。インストールや有効化は要りません。クエスト以外の addon は、
すべて[エンジン専用](../reference.ja.md#sk-への変換)です。

```ts
import { give, script } from "skript-ts";
import { defineNpc } from "skript-ts/addons/npc";
```

| import 元                       | 中身                                                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `skript-ts/addons/boss`         | [`defineBoss`](bosses.ja.md)                                                                                                               |
| `skript-ts/addons/cloudflare`   | [R2 のファイル](cloudflare.md)(英語)と D1 の問い合わせ: `cfR2Put`、`cfD1Query`、`onCfResponse` など                                        |
| `skript-ts/addons/database`     | [SQL データベース](../engine.ja.md#skript-db-第1弾-sql-データソース): `dataSource`、`dbExecute`、`dbLastError`                             |
| `skript-ts/addons/files`        | [テキストファイル](../engine.ja.md#skutilities-第1弾-テキストファイル中核): `fileWrite`、`fileContents` など                               |
| `skript-ts/addons/http`         | [HTTP リクエストと環境変数](../engine.ja.md#フェーズ26-http-リクエストと-envskript-ts-独自拡張): `httpFetch`、`onHttpResponse`、`env` など |
| `skript-ts/addons/npc`          | [`defineNpc`](npcs.ja.md)                                                                                                                  |
| `skript-ts/addons/placeholders` | [PlaceholderAPI](../engine.ja.md#ersatz-第1弾-placeholderapi-連携): `placeholderValue`、`onPlaceholderRequest` など                        |
| `skript-ts/addons/quest`        | [`defineQuest`](quests.ja.md)                                                                                                              |
| `skript-ts/addons/timers`       | [名前付きタイマー](../engine.ja.md#sharpsk-第1弾-タイマー): `timerCreate`、`onTimerTick` など                                              |
| `skript-ts/addons/websockets`   | [WebSocket 接続](../engine.ja.md#mundosk-第1弾-websocket-クライアント): `wsConnect`、`onWsMessage` など                                    |
| `skript-ts/addons/world`        | [`defineWorld`](world-migrations.ja.md)と `WorldCanvas`                                                                                    |

## 自分で書く

addon は `src/addons/<名前>/` というフォルダで、利用者に渡すものを `index.ts`
から export します。利用者のプロジェクトと同じ立場で書きます。

- import してよいのは、公開の入口 `../../index.js` と、ほかの addon の
  `index.js` だけです。足りないものは、先に公開します。
- 本体は addon を import しません。してよいのは CLI とプレビューだけです。

これを破る import は `pnpm check` が止めます。

Java が要る addon は、構文を [`defineExtension`](../extensions.md)(英語)で
定義し、名前空間を `skript-ts-<名前>` にします。Java の側は
`engine/src/main/java/net/krz/skriptts/addons/` に置くクラスで、`Addons.java` に
並べます。

- 使ってよいのは、ほかの人のプラグインと同じ `net.krz.skriptts.api` と、
  `Json` だけです。足りないものは、先に公開します。テストが確かめます。
- `version()` は `index.ts` の `version` と同じ値です。構文を足したら、両方の
  マイナーバージョンを上げます。

## 文を受け取る関数のために

コールバックから文を受け取り、関数の中に入れる addon や自作のライブラリの
ために、関数が 2 つあります。

- `requireOwnPlayer(what, statements)` は文をそのまま返します。中に
  `player()` か `eventPlayer()` があれば、`what` で始まる `RangeError` を
  投げます。関数の中にはそのプレイヤーがいないので、コールバックに渡された
  プレイヤーを使ってもらうためです。
- `changedVariables(statements)` は、その文が書き換える変数の名前の集合を
  返します。`when` や繰り返しの中も見ますが、呼び出した関数の中は見ません。
