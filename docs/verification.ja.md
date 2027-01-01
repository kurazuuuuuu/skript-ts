# 検証とビルド／検証 CLI

skript-ts の検証方法と、ビルドと検証を駆動する CLI の説明です。
README から移設しました。

## 検証

2段構えで、両方必須です。

1. **ゴールデンテスト** — `pnpm typecheck` と `pnpm test`（vitest）。
   構文要素とサンプルプログラムを [`tests/fixtures/`](../tests/fixtures/) の
   期待出力と照合します。期待出力は `.sk` で、[エンジン専用](reference.ja.md#sk-への変換)の
   ものは IR です。新しい機能は、`src/features/` と同じ機能名の
   `tests/golden/<機能>.test.ts` とフィクスチャを足します。
   `tests/sidebar.test.ts` のように、`tests/` の直下にテストがある
   既存の機能もあります。
2. **実サーバー検証** — 実際の Paper サーバーにサンプルを読み込ませ、
   [振る舞いテスト](#振る舞いテスト)で動かします。エンジンで確かめ
   （`verify --engine`）、`.sk` の形があるものは Skript プラグインでも
   確かめます（`verify`）。このときはコンソールログに Skript のエラーが
   出ないことも合格条件です。検証環境は `server/`（gitignore 済み）:
   Paper 1.21.11、Skript 2.17.1、Temurin JDK 21。
   `pnpm exec tsx examples/to-sk-files.ts` で、中核サンプル5本
   （welcome、kit、chatlog、death、spawn）の `.sk` を手動実行用に
   `server/plugins/Skript/scripts/` へ再生成できます。全サンプルの
   配置は CLI の `build --deploy` と `verify` が行います。

まだどのテストも確かめていない違いは、手元で探します。
[tools/parity](parity.ja.md) は、自動で作った1つのプログラムを両方の
モードで動かし、違う結果を並べます。

## ビルド／検証 CLI

`bin/skript-ts.mjs`（プロジェクトルートで実行）がパイプライン全体を
駆動します。進捗表示はステージごとに1行で、実行中のステージは TTY では
その行をその場で更新し、終わったステージは ✓／✗ 付きで残ります。
非 TTY では行の追記形式にフォールバックします。

```sh
# 型チェック → build/ へ変換（--deploy でサーバーへも配置）
bin/skript-ts.mjs build [--src examples] [--out build] [--deploy] [--engine] [--engine-jar <path>] [--server-dir server] [--json]

# server/ の使い捨てサンドボックスに対する全検証
bin/skript-ts.mjs verify [--engine] [--engine-jar <path>] [--suites <a,b,...>] [--no-behavior] [--no-fresh] [--fast] [--container] [--json]

# 最小の利用プロジェクトを足場として作る（package.json、tsconfig.json、見本スクリプト1つ、.gitignore）
bin/skript-ts.mjs init [フォルダー] [--json]
```

`init` は質問をせず、既存ファイルは決して上書きしません。足りないものだけを
作り、何を作り何を残したかを表示します（`--json` では同じ内容を JSON で出します）。
フォルダーを省略すると現在のディレクトリに作ります。パッケージはまだ npm に
公開されていないため、足場の依存は同階層のチェックアウト
（`file:../skript-ts` — 現在の配布形態です。プロジェクトの隣にこの
リポジトリを clone して一度ビルドしてください）です。オフラインで作業する
場合はローカルの pack（`npm pack` の tarball）に置き換えてください。
skript-ts を pnpm 11 以降で入れると、依存のビルドスクリプトが
承認されるまで `ERR_PNPM_IGNORED_BUILDS` で一度止まります。`pnpm approve-builds` を
実行して esbuild（tsx が使うもの）を承認するか、あらかじめプロジェクトの
`pnpm-workspace.yaml` で許可してください（`allowBuilds: { esbuild: true }`）。

CLI の実行基盤（tsx ローダーと TypeScript コンパイラ）は
skript-ts パッケージ自身から解決します。そのため skript-ts を
消費するだけのプロジェクト（git サブモジュール配置など）は、
自前の tsx / TypeScript のインストールを持たなくて構いません。
振る舞いテスト用の bot ライブラリ（mineflayer。そのインストール
サイズの大部分は `minecraft-data` のツリーです）は任意の peer 依存で、
`verify` の振る舞いステージでのみ遅延ロードされます。本番用の
インストールでは完全に省略されます（実測: 入れた場合約592MB、無い場合約49MB）。
振る舞い実行時に見つからなければ、入れるコマンドを示して止まります
（`pnpm add -D mineflayer`）。`build` と `verify --no-behavior` は無くても動きます。エンジン
jar の解決順序は、明示の `--engine-jar <path>` →
`<プロジェクト>/engine/build/skript-ts.jar` →
skript-ts パッケージ内でビルドされた jar、です。サブモジュール
配置でもプロジェクトルートへの橋渡しコピーは不要です。エンジン
ディレクトリは一体で選ばれ、ピン留めされた PlaceholderAPI の
jar も jar と同じディレクトリから取得します。

`verify` のステージは、Type check → Transform → Deploy → Server start →
Load check（初回読み込み＋ `skript reload all`）→ Behavior tests →
Stop、です。`--json` では進捗は標準エラーへ出て、標準出力には
ステージ別成否・マッピング済みエラー・振る舞い結果を含む JSON が
1つだけ出ます。終了コードは全合格時のみ 0 です。

サンドボックスサーバーはメモリ上限付きの JVM 設定で起動します
（ヒープ 512m、SerialGC、メタスペース／コードキャッシュ／
ダイレクトメモリの上限 — `src/cli/server.ts` と
[agent-setup.ja.md](agent-setup.ja.md) のメモリ制限の注記を参照）。
あわせてサンドボックスのサーバー設定もそのセットアップの低メモリ
設定になっているため、複数のサンドボックスを並行して動かしても、
プロセス全体で 1 GiB 未満に収まります。その設定が導入される前に
用意したサンドボックスでは、設定を適用し直す（スクリプトの
再実行か、手順どおりの手作業）まで旧設定のままで、1 GiB を少し
超えることがあります（JVM 側の上限はどちらでも効きます）。
最大ヒープの既定は 512m（従来は 1G）です。平坦でないワールドや
プラグインの多いサーバーで 512m に収まらない場合は
`SKRIPT_TS_SERVER_HEAP=1G` を使ってください。ヒープの上書きは
`SKRIPT_TS_SERVER_HEAP`、JVM 引数の追加は
`SKRIPT_TS_SERVER_JVM_ARGS` で行います。
サーバーは、起動したプロセスより長く残ることはありません。プロセスが
強制終了されたときも、そばで見張る小さなシェルが気づいて止めます。

意味論プローブ向けの常駐モードもあります。`probe start` で
サンドボックスをバックグラウンドのホストプロセス配下に1回だけ
起動し、`probe run <probe-dir> [--commands <file>]` は手書きの
`.sk` プローブを scripts フォルダへ差し替えて再起動ではなく
リロードで回します。`probe stop` は残留プロセスと `session.lock` が
無いことを確認して停止し、`probe status` で起動状態を確認できます。

エンジンモードの開発向けに watch ループもあります。
`bin/skript-ts.mjs watch --server-dir server [--src <dir>] [--yes] [--engine-jar <path>] [--no-engine-jar]` は、
エンジン jar で**すでに起動している**サーバーに対して動きます。
起動時に watch は解決したエンジン jar をサーバーへ配置しますが、
`--no-engine-jar` を付けると配置（と、それに伴う Skript.jar の
無効化）を一切しません。プラグイン構成を外部で管理している
サーバー向けで、起動中サーバーの jar を上書きしなくなります
（watch がサーバーを起動・停止することはありません）。保存のたびに
Type check → Transform → Deploy が走り、エンジンが再起動なしでリロードします。
CLI は配置の完了後にだけプラグインのデータフォルダへ
`reload.request` マーカーを書き、エンジンはそれをポーリングで
拾ってリロードし、`reload.status` で応答します。IR がバイト単位で
同一の場合は配置もリロードも丸ごとスキップされ、失敗したラウンドは
稼働中のプログラムに触れません。なおリロードでは名前付きタイマーが
リセットされ、periodical トリガーは再アンカーされます（初回発火は
リロードの1周期後）。グローバル変数は保持されます — 本家 Skript の
`/skript reload` と同じ意味論です。配置先が稼働中サーバーのため
`--server-dir` の明示が必須で、初回ラウンド前に配置先（サーバー
ディレクトリ、ワールド、MOTD、配置フォルダ）の確認を行います。

変換時には各 `.sk` の隣にソースマップ（`<name>.sk.map.json`）も出力され、
各行について生成元の AST ノードパスと TypeScript の呼び出し位置を
記録します。Skript がパースエラーを出した場合、`verify` はそれを
TypeScript 側の位置へ変換して報告します
（例: `death.sk:2 → examples/death.ts:5:5 (body[0].body[0])`）。

起動前に、`verify` はサンドボックスのプレイヤー状態（playerdata、
Skript の `variables.csv`、`ops.json`）を消去し、振る舞いテストが
まっさらな状態から始まるようにします。残す場合は `--no-fresh` を
指定します。ただし、ワールドは元のままにはなりません。振る舞いテストは、
どちらの場合も、読み込まれているチャンクのエンティティを消し、
ゲームルール・難易度・時刻・天気を変えます（[振る舞いテスト](#振る舞いテスト)）。
普段遊んでいるサーバーでは実行しないでください。

振る舞いテスト段階が全体の約9割を占めるため（実測）、開発ループ用に
`verify --fast` では振る舞いスイートの決定的な3分の1サブサンプルだけを
実行します。ファイル名の FNV-1a ハッシュが3で割り切れるスイートが
サンプルに入る方式で、スイートの増減に対して所属が安定します。JSON
結果にはどちらのモードでもスイートごとの `durationMs` が記録され、
ステージの注記には最長のスイートが表示されます。`--fast` は開発ループの
信号専用で、マージしてよいかの判断には使いません。

`verify --suites kit,gui` は、名前を挙げたスイート（`.behavior.ts` を
除いたファイル名）だけを実行します。知らない名前はエラーになり、
空（`--suites ""`）なら読み込み確認までで終わります。指定しなければ
全スイートを実行します。

### コンテナでの検証

`verify --container` は、同じ検証（CLI・Paper・ボット・スタブサーバー）を
丸ごと1つの Docker コンテナの中で実行します。コンテナを使わない場合、
1台のマシンで検証を同時に回すと互いに邪魔をします。実行ごとに空いている
Minecraft のポートと専用のサーバーディレクトリが要り、スイートのスタブ
サーバーはポートが固定だからです。コンテナの中ではどれもその実行専用で、
ホストには何も公開しません。CPU とメモリが許すかぎり、いくつでも同時に
回せます。Docker であれば何でも動き（Docker Desktop、OrbStack、Docker
Engine）、`server/` の準備は要りません。JDK が要るのは、エンジンの jar を
ビルドするときだけです。

```sh
bin/skript-ts.mjs verify --container [--engine] [--fast] [--json]
export SKRIPT_TS_CONTAINER=1   # 既定にする。--no-container で個別に打ち消せる
```

終了コードと `--json` の結果は、コンテナを使わない場合と同じです。
コンテナの準備などに失敗して結果まで進めなかったときは、終了コードが 2 に
なり、`--json` は失敗した `Container` 段階を1つだけ出します。
違いは次のとおりです。

- **ファイル**: プロジェクトは読み取り専用でマウントし、コンテナ内に
  コピーして使います（`node_modules`、`.git`、`server/`、`build/`、`.env`
  の類は除く）。サーバーディレクトリは毎回新しく作り、手元のものには
  触れません。そのため `--server-dir`、`--java`、`--out`、`--no-fresh` は
  `--container` と併用できません。`SKRIPT_TS_CONTAINER=1` のときに
  これらを渡すと、コンテナを使わずに実行します。出力した `build/` は
  コンテナと一緒に消えるので、中身を見たいときは `skript-ts build` を
  使ってください。`--engine` の jar は、いつもどおり先にビルドして
  ください。使えるのはこのリポジトリのチェックアウトだけで、skript-ts を
  利用する側のプロジェクトでは使えません。
- **ログ**: サーバーのログは、実行中から
  `.verify-container/<時刻>-<モード>-<pid>/` に出ます。終わった
  実行の新しい10件を残します。`build/` を消しても影響しません。
- **環境変数**: 渡すのは名前が `SKRIPTTS_` で始まるもの
  （エンジンとスイートが読む変数）と、サーバーのメモリの設定
  （`SKRIPT_TS_SERVER_*`）です。それ以外の変数は、スクリプトが `env()` で
  読もうとしても見えません。
- **メモリ**: コンテナの上限は 3 GB です。足りなかったときは実行結果に
  その旨が出ます。`SKRIPT_TS_CONTAINER_MEMORY=4g` のように増やせます。
  上限に余裕があるのは、`worldcrash` スイートが2つ目のサーバーを
  起動するからです。
- **中断**: Ctrl-C、CLI の強制終了、端末を閉じる、のどれでもコンテナが
  終わり、その実行のプロセスはすべて消えます。

イメージの中身は Node、JDK、`pnpm-lock.yaml` の npm パッケージだけで、
プロジェクトのファイルも Minecraft のファイルも入っていません
（[docker/verify/Dockerfile](../docker/verify/Dockerfile)）。タグはこれらの
入力のハッシュなので、依存関係が同じチェックアウトは1つのイメージを共有し、
コードを編集しても作り直しになりません。手元に無いイメージは、
`ghcr.io/kurazuuuuuu/skript-ts-verify` に公開されていれば取得し、無ければ
その場でビルドします。`SKRIPT_TS_CONTAINER_IMAGE` で別のイメージ名を指定
できます。タグ無しなら同じ手順で探してビルドし、タグ付きならそのまま
使います。サーバーの jar は `.github/scripts/verify-sandbox.sh` が
バージョンごとに一度だけボリュームへダウンロードして検証し、全実行が
そこから始まります。

古いバージョンのイメージとボリュームは、消すまで残ります。どちらにも
`dev.skript-ts.verify` ラベルが付いています。まだ要るものを消しても、次の
実行で元に戻ります。

```sh
docker image prune --all --filter label=dev.skript-ts.verify
docker volume prune --all --filter label=dev.skript-ts.verify
```

### 振る舞いテスト

読み込み確認は「パースできること」の証明で、振る舞いテストは
「実際に動くこと」の証明です。テストは `<src>/behavior/*.behavior.ts`
の TypeScript モジュールで、デフォルトエクスポートがコンテキスト
（`src/behavior.ts`）を受け取ります。[mineflayer](https://github.com/PrismarineJS/mineflayer)
のボットを実接続させ、チャットメッセージの到着、コンソールコマンド、
インベントリの内容を検証できます。`examples/behavior/` のスイートは、参加時の
ブロードキャストと初回アイテム、`/kit` の権限フロー、OP 向け
チャットログ中継、死亡カウンタに加え、後続の全領域（論理、リスト、
関数、ゲームプレイ、イベント、テキスト、GUI、ワールド、プレイヤー
状態、表示、タイムスパン、ボスバー、コマンド定義、HTTP）と
エンジン内蔵機能をカバーします。

決まった時間を待つのではなく、起きるはずのことを待ち、操作のあとに
届いたものだけを見てください。`waitForMessage` は前に届いたメッセージも
見つけるので、同じ文を2回目に待つと、何が起きても通ります。

```ts
const bot = await t.connect("QuestBot");
// 送ってから、そのあとに届く返事をそれぞれ待つ
const from = await bot.run("/quest talk", "Guide: Hello!", /^Quest: /);
await bot.clickChat(from, "[Accept]"); // run_command を実行する
await bot.waitNew(from, "Quest accepted");
await bot.expectNone(from, /^Error/); // ここまでにこの種の文は無い
await t.console('summon iron_golem 5 -60 5 {Tags:["boss"]}');
await t.waitForEntity("@e[tag=boss]"); // サーバーに尋ねる
await t.waitUntil(
  "the boss in sight",
  () => bot.visibleEntities(), // 種類・名前・位置
  (seen) => seen.some((entity) => entity.type === "iron_golem"),
);
```

- 文字列はメッセージ全体と一致する必要があります。一部だけを見るときは
  RegExp を使います。
- `expectNone` は目印を送り、それより前に届いたものをすべて調べます。
  決まった待ち時間は要りませんが、あとから起きることは見えません。
  スクリプトが待つときや、モブやタイマーが動くときは、先にその時間を
  待ってください。コマンドではない普通のチャットを送ったあとは、
  スクリプトがそれに対して起こすことを先に待ちます。チャットは別に
  処理されるので、目印が追い越すことがあるためです。待たずに
  `expectNone` を呼ぶとエラーになります。
- `waitForEntity` と `waitForNoEntity` が数えるのは、読み込まれている
  チャンクのエンティティだけです。距離はワールドのスポーン地点から測ります。
- 期限が切れたときは、最後に見た状態をエラーに出します。ボットが
  キックされるか切断されると、そのボットの待ちと、実行中の
  `waitUntil` は理由を付けてすぐ失敗します。理由は `bot.lost()` でも読めます。

スイートは1つのサーバーを共有するので、`verify` はワールドを固定します
（`src/cli/test-world.ts`）。モブは自然に湧かず、時刻と天気は進まず、
ランダムティックもありません（作物などは育ちません）。さらに各スイートの
前に、難易度をピースフル、時刻を朝、天気を晴れに戻し、読み込まれている
チャンクからプレイヤー以外のエンティティを消します。夜や敵が必要な
スイートは、`t.console("difficulty easy")` のように自分で設定します。

`worldcrash` や `varrestart` のように自分でサーバーを立てるスイートでは、
そのサーバーは固定の対象になりません。既定の設定のままです。

ゲームルールと難易度は、終わったあとも `server/` のワールドに残ります。
これに左右される動作をプローブで調べるときは、先に `difficulty easy`
（ピースフルでは敵モブがすぐ消えます）、`gamerule spawn_mobs true`、
`gamerule advance_time true` などで戻してください。

## CI とリリース

GitHub Actions（`.github/workflows/ci.yml`）は pull request と `main` への
push のたびに、`pnpm check`、`pnpm test`、エンジン jar のビルドと
単体チェックを並列のジョブで実行します。pull request では、変更した
パスと関係のないジョブを飛ばします（`.github/scripts/ci-plan.sh`）。
全体の結果は `CI Gate` ジョブが必ず報告します。`pnpm check` は
Vite+ のツールチェーン検査で、Oxfmt のフォーマットチェック、Oxlint、
tsgolint の型チェックを一括で実行します（`vite.config.ts` 参照）。上記のサーバーを
使う `verify` は別のワークフロー `.github/workflows/verify.yml` です。
実 Paper サーバーを起動し、`verify`（Skript モード）と
`verify --engine` を並列のジョブで実行します。pull request では、
変更が影響するスイートだけを実行します（下記）。1つのモードの
スイートが10分より長くかかりそうなときは、2つのジョブ
（`engine-1` と `engine-2`）で分け合い、サーバーも別々に立てます。
`.github/scripts/verify-split.ts` が、`main` での直近の全スイート実行に
かかった時間を見て、2つが同じくらいの長さになるように分けます。
その実行に無かったスイートは、平均の長さとみなします。マージ後に
実行し直すことはなく、`main` が動いた日だけ1日1回、全スイートを
実行します。手動でも起動できます。全体の結果は
`Verify (Skript + engine)` ジョブが必ず報告します。
Cloudflare 系のスイートはローカルのスタブを相手に動くので、資格情報は
要りません。失敗した実行には、サーバーログと `--json` の結果が
`verify-logs-<ジョブ>`（`verify-logs-skript` や
`verify-logs-engine-2` など）という artifact として付きます。
日次実行が失敗すると、落ちたスイートとそのジョブを書いた Issue を立て、
開いたままの Issue があればそこにコメントします。次に合格した実行が Issue を閉じます。

同じことを push の前に手元で済ませる pre-push フックもあります。
クローンごとに1回、次のコマンドで入れます。

```sh
git fetch origin main && git show origin/main:.githooks/install.sh | bash
```

共有の `.git/hooks` に入るので、リンクされた worktree でも働きます。
何をチェックアウトしていても、`origin/main` のスクリプトを実行します。
代わりに `core.hooksPath` を `.githooks` にしてはいけません。設定済みなら
外してください（`git config --unset core.hooksPath`）。他人のブランチを
チェックアウトしただけで、そのブランチのフックが自分の権限で動いて
しまいます。

フックを入れると、
ブランチを push する前に同じゲートと AI レビューを手元で実行し
（`.githooks/gate.sh`）、合格をコミットステータス `local/gate`
（`ci.yml` のチェック）、`local/verify`、`local/ai-review` に、どの `main` で試したかと一緒に記録します。
リポジトリのオーナーが付けた記録があり、`main` がそのときのままなら、対応するワークフローは
同じものを実行し直しません。ただし、次の2つは GitHub でも実行します。

- AI レビューのハーネスのジョブ。隔離のテストが Linux でしか動かない
  ためです。フックが実行する残りのテストは、早めに気づくためのものです。
- 手元の結果で代えると失われるものがあるときの AI レビュー。フックは
  Crit・Major・Minor が1つも無いときだけ `local/ai-review` を付け、
  判定した題名と本文のハッシュを添えます。その後に題名か本文が
  変わったとき、人の確認を待つ変更のとき、そのコミットで `ai-review` が
  すでに失敗しているとき、前のレビューのラベルが PR に付いているときは、
  GitHub で判定します（`.github/scripts/local-review-rules.ts`）。

実行するスイートが両モードの合計で10個を超えるときは（5つのスイートを
両モードで実行すると10個と数えます）、push を待つ接続を GitHub が
切ってしまうので、フックはサーバー検証を CI に任せ、`local/verify` を
付けません。
`git push --no-verify` ならフックを飛ばして GitHub に任せます。
Dependabot と fork の PR も、これまでどおり GitHub で実行します。

GitHub は、6分間何も流れない SSH 接続を切ります（実測）。ほかの push の
検査を待つ時間もあるので、これより長くかかることがあります。切れたら、
フックが「何も push されていない」と知らせます。合格は記録されている
ので、もう一度 push すればすぐ終わります。避けるには、ssh がときどき
信号を送るようにします。たとえば `~/.ssh/config` に書きます。

```text
Host github.com
  ServerAliveInterval 30
```

### 変更ごとに実行するスイート

`main` は正常なので、入力が何も変わっていないスイートを実行しても、
分かっている結果を繰り返すだけです。`.github/scripts/verify-plan.ts` が
PR を `main` と比べて、モードごとに実行するスイートを選び、それぞれの
理由をログに出します。CI でもフックでも同じものを使います。規則は隣の
`verify-affected.ts` にあります。

| 変更                                                                                                                                                                                         | 実行するもの                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ライブラリ、サンプル                                                                                                                                                                         | 両方の版をビルドし、`X.sk` が変わればサンプル `X` のスイートを Skript モードで、`X.ir.json` が変わればエンジンモードで実行                                                                                                                                                        |
| サンプルのリソースパック                                                                                                                                                                     | パックの中身を見るスイート                                                                                                                                                                                                                                                        |
| `examples/behavior/X.behavior.ts`                                                                                                                                                            | 両モード: スイート `X` と、それを import しているスイート                                                                                                                                                                                                                         |
| `examples/behavior/` のほかのファイル                                                                                                                                                        | 両モード: それを import しているスイート（ほかの補助ファイルを通す場合も含む）と、import 先を読み取れないスイート。import しているスイートが見つからなければ全スイート                                                                                                            |
| エンジンの機能クラス（`XFeature.java`）と、機能クラスだけが使うクラス                                                                                                                        | エンジンモード: その機能の種類のノードが IR にあるサンプルのスイート。`register` の中のハンドラだけが変わったときは、その種類だけで選ぶ。サーバーのイベントを受けるクラスや、`Feature` のフック（`programEnds` など）を上書きするクラスで、ハンドラ以外が変わったときは全スイート |
| `Features.java` で、機能を足すか外しただけのとき                                                                                                                                             | エンジンモード: その機能を使うサンプルのスイート                                                                                                                                                                                                                                  |
| 1つの機能だけを受け持つ、ほかのエンジンのクラス（`Timers`、`Urls`、`Paint` など）                                                                                                            | エンジンモード: その機能を使うサンプルのスイート                                                                                                                                                                                                                                  |
| それ以外のエンジンの変更（コメントを除く）、上の形に当てはまらない機能クラス、`Features.java` が一覧に並べる以外にも使う機能クラス、イベントを受けるかフックを上書きする機能どうしの並べ替え | エンジンモード: 全スイート                                                                                                                                                                                                                                                        |
| CLI のうち `verify` を動かす部分、`verify.yml`、`tsx` と `typescript`                                                                                                                        | 両モード: CLI が用意するものにそれぞれ依存する、短いスイート5つ。CLI の変更では、ライブラリと同じく出力も比べる                                                                                                                                                                   |
| ワールドの差分適用: `src/world/`、`src/cli/world.ts`、`src/cli/block-states.ts`、`examples/worldmap.ts`                                                                                      | エンジンモード: `worldmap` と `worldcrash`（ビルドが何も出力しないため、パスで選ぶ）                                                                                                                                                                                              |
| ボットのライブラリ: `src/behavior.ts` と、それが import するファイル                                                                                                                         | 両モード: そのモードでスイートが使う機能を、合わせてすべて使う組み合わせ（スイートのコードから決める）。ライブラリに読み取れない書き方があれば全スイート                                                                                                                          |
| mineflayer とその依存関係、Paper と Skript の版、`src/cli/test-world.ts`                                                                                                                     | 全スイート                                                                                                                                                                                                                                                                        |
| 文書、単体テスト、ほかのワークフロー、開発ツール                                                                                                                                             | なし                                                                                                                                                                                                                                                                              |
| 知らないパス、比較に失敗したとき                                                                                                                                                             | 全スイート                                                                                                                                                                                                                                                                        |

スイートが何のためのものかは、スイート自身のファイルから読み取るので、
スイートを足すときに一覧へ書き足すものはありません。同じ名前のサンプルの
スイートになります。別のサンプルを動かすときは、同じ名前のサンプルが
あってもなくても、その名前を1行で書きます。

```ts
// samples: events3
```

`// samples: none` は、ボットのライブラリそのものを試すスイートの印で、
ライブラリが変わると必ず実行します。同じ名前のサンプルもこの行も無い
スイートは、どのサンプルが変わっても実行し、単体テストがこの行を求めます。
`// Samples: a` や2行目のように、読み取れない行があるスイートも同じです。

コードは構文解析ではなく検索で読みます。はっきりしないときは、必ず
多いほうを選びます。使っているかもしれない機能は使っているとみなし、
`src/behavior.ts` に読み取れない宣言があれば全スイートを実行します。

この行とスイートのコードは PR のもの、規則は `main` のものを使います。
PR がこれらを書き換えても、その PR の検証からスイートを外すことは
できません。ファイルの変わったスイートと、変わった補助ファイルを import
しているスイートは、それだけで実行するからです。ただし、マージしたあとの
PR では、マージされた内容で選びます。`// samples:` の行が正しいかは
レビューで確かめてください。日次の実行は、いつも全スイートを流します。

スイートの無いサンプルが変わると全スイートを実行します。`LOAD_ONLY` に
あるものだけは、読み込めることだけを確かめます。サンプルは
同じサーバーに同居するので、あるサンプルの変更が別のサンプルのスイートに
影響することもありえます。それは1日1回の実行で見つけます。
`v*` タグを push すると `.github/workflows/release.yml` が走り、
fast gates と依存関係監査を再実行して `skript-ts.jar` をビルドし、
jar、CLI 一式の zip、npm tarball（`npm pack` の `skript-ts-<版>.tgz`。
成果物アップロード後に空フォルダーでスモーク検証します）と
SHA-256 チェックサムファイルを添付した GitHub Release（プレリリース）を
作成します。成果物とチェックサムファイルには署名付きのビルド証明
（attestation）が付きます（[SECURITY.md](../SECURITY.md) 参照）。
