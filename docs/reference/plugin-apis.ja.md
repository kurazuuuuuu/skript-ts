# ほかのプラグイン: `definePluginApi`

[対応サブセット](../reference.ja.md)の一部です。エンジン専用です。

`definePluginApi` は、ほかのプラグインの公開 API のうち、スクリプトで使う
部分を宣言し、型の付いたビルダーを作ります。Java は書きません。エンジンが
スクリプトを読み込むときにメソッドを探し、呼び出します。
`examples/vault.ts` とその動作テストは、本物の Vault で動かしています。

```ts
const economy = definePluginApi({
  namespace: "economy",
  plugin: "Vault",
  service: "net.milkbowl.vault.economy.Economy",
  expressions: {
    balance: { args: { player: "player" }, returns: "number", call: "getBalance($player)" },
  },
  conditions: {
    take: {
      args: { player: "player", amount: "number" },
      call: "withdrawPlayer($player, $amount).transactionSuccess()",
    },
  },
});

command("diamond", null, [
  unless(
    economy.take({ player: player(), amount: 50 }),
    send(player(), "ダイヤは 50 コインです"),
    stopTrigger(),
  ),
  give(player(), "diamond", 1),
  send(player(), fmt("残り: ", economy.balance({ player: player() }))),
]);
```

自分のプラグインから skript-ts に言葉を足すときは、処理を Java で書く
[`defineExtension`](../extensions.md)（英語）を使います。ビルダーと名前の
決まりは同じです。

## 宣言

| キー                                      | 意味                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `namespace`                               | 拡張とプラグイン API の中での、この API の名前                                                   |
| `plugin`                                  | `/plugins` に出るプラグインの名前                                                                |
| `service`                                 | プラグインが Bukkit の `ServicesManager` に登録した、この型のサービスを呼ぶ                      |
| `statics`                                 | このクラスの static メソッドを呼ぶ                                                               |
| `statements`・`expressions`・`conditions` | 呼ぶもの。`args` と `call`、式には `returns` を書く。条件の `call` は `boolean` を返すものにする |

`service` も `statics` も書かないと、プラグインの本体のクラスから呼び始め
ます。サービスは呼ぶたびに探すので、あとから登録されても、入れ替わっても
動きます。

1 つの宣言を import して、いくつものスクリプトで使えます。各
`namespace` は 1 回だけ宣言してください。1 回のビルドで、同じ
`namespace` を別のプラグインやサービスで、または別の呼び出しで
もう一度宣言すると、前の宣言が黙って置き換わらず、ビルドが失敗
します。まったく同じ宣言を読み直すのは問題ありません。

## `call` の書き方

`call` は Java の呼び出しのように書きます。公開メソッドと公開フィールドを
`.` でつなげます。

- 引数は `$名前`、または `null`・`true`・`false`・数・`'文字'` です。
  `args` に書いた名前は、すべて使います。
- 途中が `null` や空の `Optional` なら、そこで終わり、値はありません。
- 引数の型だけが違うメソッドがいくつかあるときは、下の表で左にある型を
  選びます。それでも決まらないときはスクリプトを読み込まず、候補をログに
  出します。`$amount:int` のように Java の型を書いて選んでください。

## 値

| 型                                   | 渡すときの Java の型                                              | 受け取れる型              |
| ------------------------------------ | ----------------------------------------------------------------- | ------------------------- |
| `player`                             | `OfflinePlayer`、`UUID`。オンラインなら `Player` とその上位の型も | `OfflinePlayer`、`Player` |
| `entity`                             | `Entity` とその仲間、`UUID`                                       | `Entity` とその仲間       |
| `number`                             | `double`、`float`、`BigDecimal`、`long`、`int`、`short`、`byte`   | すべての数                |
| `text`                               | `String`、`CharSequence`、`Component`、enum の定数（名前で）      | 同じ型、`UUID`            |
| `boolean`                            | `boolean`                                                         | `boolean`                 |
| `location`・`world`・`block`・`item` | `Location`・`World`・`Block`・`ItemStack`                         | 同じ型                    |
| `timespan`                           | `Duration`                                                        | `Duration`                |
| `date`                               | `Date`、`Instant`                                                 | 同じ型                    |

- 引数に値が無いときは、何も呼びません。`Player` が要るメソッドに、
  オフラインのプレイヤーを渡したときも同じです。ワールドの無い位置も、
  値なしとして扱います(どちらの向きも)。`item` 引数に種類の名前だけの
  アイテム(`item("stone pickaxe")`)を渡すと、個数1のスタックとして
  メソッドに届きます(裸の `air` は空スタック)。マテリアル名を持つ文字値も、
  文字列にアイテム／文字の印が付いていないため同じです。
- `text` の引数は値の文字列表現で、拡張の `text()` 引数と同じ文字列です。
  リテラルや `fmt()` の文では末尾の色コードが取り除かれます(何も飾らないため)。
  変数など値そのものの末尾のコードは、そのまま残ります。
- 整数を受け取るメソッドに 1.5 や大きすぎる数を渡したときと、NaN や
  無限大を渡したときは、ログに書いて、何も呼びません。
- リストや `CompletableFuture` など、ほかの物を返すメソッドは、結果を
  使わない文としてだけ呼べます。

## プラグインが無いとき

スクリプトは読み込まれます。ログに警告が 1 行出て、文は何もせず、式は値が
なく、条件は偽になります。サービスを出すプラグインが無いときも同じです。
どの API にも `available()` という条件が付くので、「お金が 0」と
「お金の仕組みが無い」を分けられます。

```ts
unless(economy.available(), send(player(), "お店は閉まっています"), stopTrigger());
```

サーバーを動かしたままプラグインを入れたり入れ替えたりしたときは、
`/skript-ts reload` のあとで使えるようになります。

## まちがいが分かるとき

| まちがい                                                   | 分かるとき                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------ |
| スクリプトの引数や型                                       | 型チェック                                                   |
| `call` の書きまちがい、同じ `namespace` の食い違う再宣言   | ビルド                                                       |
| 入っている版に、そのクラスやメソッドが無い、または型が違う | 読み込み。そのスクリプトを断り、似た名前をログに出す         |
| プラグインが例外を投げた                                   | ログ。スクリプトは、プラグインが無いときと同じように先へ進む |

調べるのは、スクリプトが使っている呼び出しだけです。宣言しただけで使って
いないものが原因で、読み込めなくなることはありません。

## 呼べる範囲

呼べるのは、そのプラグイン自身の jar にある公開クラスの、公開メソッドと
公開フィールドだけです。つなげた呼び出しの途中も同じです。JDK、Bukkit、
サーバーの内部、ほかのプラグインには届きません。`internal`・`impl`・`nms`・
`craftbukkit` という名前のパッケージも呼べません。どのメソッドを呼ぶかは
ビルドのときに決まり、[`skript-ts.capabilities.json`](../capabilities.md)
に一覧が出ます。

呼び出しは、スクリプトと同じく、サーバーのメインスレッドで動きます。
データベースや Web サイトを待つメソッドを呼ぶと、サーバー全体が待ちます。
