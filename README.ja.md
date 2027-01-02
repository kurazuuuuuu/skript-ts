# skript-ts

Minecraft（Paper）のサーバースクリプトやゲームを、**型付き TypeScript** で
書くためのツールです。

[Skript](https://github.com/SkriptLang/Skript) を TypeScript で書くところから
始まり、いまも `.sk` ファイルへ変換できます。それに加えて、独自のエンジンを
持つようになりました。エンジンは、同じプログラムを Skript プラグインなしで
動かす Paper プラグインで、NPC、ボス、区域、パーティクル、ワールド
マイグレーションなど、`.sk` には無いこともできます。SkriptLang とは別の、
独立したプロジェクトです。

| あなたのサーバー                                      | 使うもの                                                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------------ |
| Skript プラグインが入っていて、`.sk` ファイルが欲しい | [`.sk` への変換](#skript-向けの-sk-ファイル)。使える機能の範囲は固定です |
| ゲームや独自のルールのために、自分で用意できる        | [エンジン](#エンジン)。すべての機能が使え、Skript プラグインは要りません |

Skript の英語風 DSL は AI コーディングエージェント向けの学習データが
ほとんど無く、エージェントはうまく書けません。TypeScript はその逆で、
エージェントが熟知しており、型チェッカが機械的なガードレールになります。
不正なプログラムはサーバーに届く前に `tsc` で落ちます。skript-ts は
TypeScript で AST を構築するビルダー形式の API で、ビルドがそれを
エンジン用の JSON と、可能なら Skript のソースに変換します。

English: [README.md](README.md)

## 状態

現在のリリースは `v2026.11.11`。バージョニングは日付形式
`vYYYY.MM.DD` で統一します。

### エンジン

`skript-ts.jar` は、プログラムを直接実行する Paper プラグインです。
クリーンルーム実装で、Skript のコードは含みません。新しい機能は
エンジンだけに足します。[docs/engine.ja.md](docs/engine.ja.md) を見て
ください。

### Skript 向けの `.sk` ファイル

Skript に対応する書き方がある構文だけを使ったスクリプトからは、ビルドが
`.sk` ファイルも出力します。その構文の範囲は
[固定](docs/reference.ja.md#sk-への変換)です。いまあるものは残し、不具合は
両方の実行系で直しますが、新しい機能に `.sk` の形は足しません。エンジン
専用の機能を使ったスクリプトからは `.sk` が出力されず、`emit()` はエラーに
なります。エンジン専用の機能には、リファレンスにそう書いてあります。
クエスト以外の [addon](docs/reference/addons.ja.md) も、すべてエンジン専用
です。

### テストしているバージョン

| 対象                                 | バージョン            |
| ------------------------------------ | --------------------- |
| Paper                                | 1.21.11（ビルド 132） |
| Java                                 | 21                    |
| Skript（`.sk` を使うとき）           | 2.17.1                |
| エンジンのコンパイルに使う Paper API | 1.21.11               |

CI と振る舞いテストは、この組み合わせだけで動かしています。Paper 26.3 の
サーバーで動いた例はありますが、Paper 26 のテストはまだありません。

<!-- coverage:start -->

## 対応カバー率

Skript 2.17.1 標準構文（Paper 1.21.11）を 2027-01-01 に数えたものです。verified 170、executed 104、emitted 1、partial 17、missing 917（全体 1209）。書ける（verified+executed+emitted）は 22.7%、verified は 14.1%。新しい機能はエンジンだけに足す方針で、Skript の全構文を .sk に出せるようにすることは目標ではありません。この表は、いま何が書けて何が書けないかを確かめるためのものです。詳しくは [docs/coverage.ja.md](docs/coverage.ja.md) を参照してください。
<!-- coverage:end -->

## 特徴

- **型付きビルダー API** — スクリプトは通常の TypeScript で、
  不正なプログラムはサーバーに届く前に `tsc` が弾きます。
- **独自のエンジン** — プログラムは、Skript プラグインなしで
  エンジン jar の上で動きます。Skript にある構文だけを使ったものは、
  `.sk` にも変換できます。
- **コア言語** — 比較・論理・算術、リスト変数、ループ／`while`／
  `wait`、カスタム関数。意味論は本家 Skript 2.17.1 への実測で
  確定しています（推測では決めていません）。
- **ゲームプレイの表面** — リテラル型フィルタ付きイベント、
  アイテム／インベントリ／チェスト GUI（インベントリの
  ドラッグ、スロットの add/remove、エンチャントを含む）、
  ワールド操作、ワールドボーダー、周期トリガ、プレイヤー状態とエフェクト、
  型付きコマンド定義、タイトル／アクションバー／ボスバー、
  値としてのタイムスパン。
- **エンジン内蔵機能** — 主要アドオンの機能をエンジンへ
  クリーンルーム再実装しています。WebSocket クライアント
  （MundoSK）、名前付きタイマー（SharpSK）、
  SQL データソース（skript-db）、サンドボックス化された
  テキストファイル中核（skUtilities）、PlaceholderAPI 連携
  （Ersatz）、そして skript-ts 独自拡張の HTTP リクエストと
  `env()` です。
- **実物での検証** — mineflayer の振る舞いテストが、エンジンを入れた
  実際の Paper サーバーを起動します。`.sk` の形があるものは Skript でも
  確かめ、出力される `.sk` はゴールデンテストで固定します。Skript の
  パースエラーはソースマップ経由で TypeScript の位置へ対応付けて
  報告します。
- **エンジンモードのホットリロード** — `watch` が保存のたびに
  再配置し、エンジンがサーバー再起動なしで再読み込みします。

## クイックスタート

```ts
import {
  script,
  onJoin,
  onFirstJoin,
  broadcast,
  send,
  give,
  set,
  player,
  fmt,
  variable,
  bool,
  emit,
} from "skript-ts";

const prog = script(
  onFirstJoin([
    broadcast(fmt("ようこそ、", player(), " さん！")),
    give(player(), "wooden sword", 1),
    set(variable("welcomed", player()), bool(true)),
  ]),
  onJoin([send(player(), fmt("おかえりなさい、", player(), " さん"))]),
);

console.log(emit(prog));
```

`emit()` は `.sk` の文字列を返します。

```skript
on first join:
    broadcast "ようこそ、%player% さん！"
    give 1 wooden sword to player
    set {welcomed::%player%} to true

on join:
    send "おかえりなさい、%player% さん" to player
```

### 自分のプロジェクトを始める

```sh
git clone https://github.com/kurazuuuuuu/skript-ts        # まだプロジェクトの隣に skript-ts が無い場合
pnpm --dir skript-ts install && pnpm --dir skript-ts build
node skript-ts/bin/skript-ts.mjs init my-server-scripts
cd my-server-scripts
pnpm install                            # または: npm install
pnpm run build                          # build/hello.sk を出力します
```

`init` は質問なしで、最小のプロジェクト（build/watch スクリプト付き
`package.json`、`tsconfig.json`、短い見本スクリプト1つ、`.gitignore`）を
作ります。既にあるファイルは上書きせず、何を作り何を残したかを表示します。
このパッケージはまだ npm に公開されていないため、足場の依存は
このリポジトリの同階層チェックアウト（`file:../skript-ts`。プロジェクトの隣に
clone して一度ビルドしてください — `init` の出力にも案内します）。
`watch` スクリプトは `./server` で起動中のサーバー（エンジン jar 配置済み）へ
デプロイします。まずそのサーバーを用意してください。`build` はサーバー不要です。
振る舞いテスト（`verify`）には任意の peer 依存である mineflayer が別途必要です
（`pnpm add -D mineflayer`）。本番用のインストールでは省略されます。
pnpm 11 以降では、skript-ts をプロジェクトへ入れると、依存のビルドスクリプトが
承認されるまで `ERR_PNPM_IGNORED_BUILDS` で止まります。`pnpm approve-builds` を
実行して esbuild（tsx が使うもの）を承認するか、あらかじめプロジェクトの
`pnpm-workspace.yaml` で許可してください（`allowBuilds: { esbuild: true }`）。

サンプルプログラムは [`examples/`](examples/) にあります。参加時の
メッセージ（`welcome.ts`）から、NPC・クエスト・ボスをつないだ小さな物語
（`adventure.ts`）まであります。テストのフィクスチャを兼ね、
[`examples/behavior/`](examples/behavior/) の振る舞いテストが、実際の
サーバーで動かします。

## ドキュメント

- [リファレンス（SPEC）](docs/reference.ja.md) — 全ビルダー、
  `.sk` の形があればその形、検証済みの意味論。ここに無いものには
  対応していません。
- [拡張](docs/extensions.md)（英語）— 何を本体・addon・ゲームに
  置くか。`defineExtension()` で、独自の文・式・条件・イベントを足す方法。
- [ビルド時に使う npm ライブラリ](docs/libraries.ja.md) —
  ビルド時に npm ライブラリを使うレシピ（データファイル、
  ストラクチャー、生成形状、音楽）と、避けるべきパッケージ。
- [能力マニフェスト](docs/capabilities.md)（英語）— `build` が出す
  `skript-ts.capabilities.json`。スクリプトごとのコマンド・権限・
  通信先・env・DB・拡張の一覧。
- [ワールドマイグレーション](docs/reference/world-migrations.ja.md) —
  ワールドを TypeScript で書き、`skript-ts world make`／`up`／
  `status` で変わった所だけを適用する。
- [エンジン jar とエンジン内蔵機能](docs/engine.ja.md) —
  クリーンルーム実装のエンジン、そのビルドと検証、内蔵した
  アドオン機能について。
- [検証とビルド／検証 CLI](docs/verification.ja.md) — 2段階の
  検証、`build`／`verify`／`probe`／`watch` コマンド、
  振る舞いテストについて。
- [プレビュー](docs/preview.ja.md) — `skript-ts preview` で、
  スクリプトが置くブロックをサーバーなしで画像や対話ページに
  描きます。
- [エージェント用セットアップガイド](docs/agent-setup.ja.md) —
  AI コーディングエージェント向けの手順書。セットアップ一式を
  エージェントへ任せるコピペ用プロンプトテンプレート付き。
  エージェントは先に [AGENTS.md](AGENTS.md) も読んでください。
- [スキルパック](skills/) — skript-ts の書き方をエージェントへ
  教える SKILL.md 形式のパック（書き方ガイド、意味論の要点、
  検証手順）。
- [アドオン棚卸し](docs/addon-inventory.md) — エンジンへ
  内蔵するアドオンごとの、移植前ライセンス確認と振る舞いの
  メモ。
- [セキュリティポリシー](SECURITY.md) — 脆弱性の非公開な報告方法と、
  リリースのビルド証明（attestation）の検証方法。

## 開発

```sh
pnpm install
pnpm typecheck
pnpm test
```

## ライセンス

MIT — [LICENSE](LICENSE) を参照。Copyright (c) 2026-2027 kurazuuuuuu.
