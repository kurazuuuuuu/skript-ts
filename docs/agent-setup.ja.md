# エージェント用セットアップガイド

新規クローンから `verify` の合格までを、AI コーディング
エージェント（またはそれを操作する人）が順に実行できる手順です。
各ステップに正確なコマンドと成功の目安を示します。失敗したら、
変則的な方法を試す前に[トラブルシューティング](#トラブルシューティング)を
確認してください。

英語版: [agent-setup.md](agent-setup.md)

## 0. 前提

| ツール  | 要件                                                                                                     | 確認コマンド     |
| ------- | -------------------------------------------------------------------------------------------------------- | ---------------- |
| Git     | 最近のバージョン                                                                                         | `git --version`  |
| Node.js | 22 以上（`pnpm check` / `pnpm test` の土台の Vite+ が Node ^22.18、^24.11、>=26 のいずれかを要求します） | `node --version` |
| pnpm    | 12.15.0（`package.json` の `packageManager` で固定。Corepack が用意します）                              | `pnpm --version` |
| JDK     | 21（Temurin など）— サンドボックスサーバー、エンジンのビルド、`verify` に必要                            | `java -version`  |

pnpm が無い場合は Corepack を有効化してください: `corepack enable`
（`package.json` に固定されたバージョンを使います）。

## 1. クローンとインストール

```sh
git clone https://github.com/kurazuuuuuu/skript-ts.git
cd skript-ts
pnpm install
```

成功の目安: `node_modules/` ができ、インストールが終了コード 0 で終わる。

## 2. 高速ゲート（サーバー不要）

```sh
pnpm typecheck
pnpm test
```

成功の目安: typecheck が終了コード 0、vitest の実行が全テスト合格。
ゴールデンテストは、構成要素とサンプルプログラムを `tests/fixtures/` の
期待する出力と比較します。比べるのは `.sk` で、エンジン専用の物は IR です。

## 3. サンドボックスサーバーの用意

`verify` は `server/` ディレクトリ（gitignore 対象）から使い捨ての
Paper サーバーを起動します。初回だけ用意してください。

1. レイアウトを作る:

   ```sh
   mkdir -p server/plugins
   ```

2. **Paper 1.21.11** のサーバー jar を `server/paper.jar` に置く
   （https://papermc.io/downloads から 1.21.11 のビルドを取得）。

3. **Skript 2.17.1** のプラグイン jar を `server/plugins/Skript.jar`
   に置く（https://github.com/SkriptLang/Skript/releases の
   リリース 2.17.1 から取得）。

4. `server/eula.txt` で Minecraft の EULA に同意する:

   ```sh
   printf 'eula=true\n' > server/eula.txt
   ```

5. サーバーをオフラインモードにする（テスト用ボットは Minecraft
   アカウントを持ちません）。待ち受けはループバックだけにし、ワールドは
   構造物なしのフラットにします（スイートは地表が y=-60 で、村が無い
   前提です。別の
   ワールドができていたら `server/world*` を消してください）:

   ```sh
   cat > server/server.properties <<'PROPS'
   online-mode=false
   server-ip=127.0.0.1
   level-type=minecraft\:flat
   generate-structures=false
   level-seed=1
   view-distance=4
   simulation-distance=3
   PROPS
   ```

   view-distance / simulation-distance を小さく保つのは、常駐する
   チャンク領域を小さくするためです（下記のメモリ制限の注記を参照）。
   また、どのスイートも使わないネザーとエンドは読み込まず、付属の
   spark プロファイラも無効にします。さらに、コマンドを続けて送った
   プレイヤーを Paper がキックしないようにします（ボットがそうするため）—
   `verify-sandbox.sh` がこれらのファイルを用意します。手作業で用意したサンドボックスでは自分で
   作ってください（省略したキーの既定値は初回起動時に Paper が補います）:

   ```sh
   cat > server/bukkit.yml <<'YAML'
   settings:
     allow-end: false
   YAML
   mkdir -p server/config
   cat > server/config/paper-global.yml <<'YAML'
   _version: 31
   chunk-system:
     io-threads: 1
     worker-threads: 1
   misc:
     enable-nether: false
   spark:
     enabled: false
   YAML
   cat > server/spigot.yml <<'YAML'
   commands:
     enable-spam-exclusions: true
     spam-exclusions:
     - /
   YAML
   ```

6. ループバックの HTTP スタブへのアクセスをエンジンに許可する
   （エンジンモードの HTTP スイートで必要）:

   ```sh
   mkdir -p server/plugins/skript-ts
   echo '{ "http": { "allowPrivateAddresses": true } }' > server/plugins/skript-ts/config.json
   ```

Docker があれば、このステップは飛ばせます。`verify --container` は、Java と
サーバーを備えたコンテナの中で検証します
（[コンテナでの検証](verification.ja.md#コンテナでの検証)）。同じマシンで
別の `verify` が動いているかもしれないときは、これを使ってください。

`.github/scripts/verify-sandbox.sh` は CI が使うスクリプトで、ビルドを
固定した jar の取得を含む上の手順をすべて行います。Cloudflare 系の
スイートは、`.github/scripts/verify-engine.env` にあるスタブ用の環境変数を
設定したときだけ実際に動きます（無ければ何もせず合格になります）。

CLI が Java を探す順序は、`--java <path>` フラグ、`SKRIPT_TS_JAVA`
環境変数、`~/workspace/tools/jdk-21.0.13+9` に JDK が置かれていれば
それ、`PATH` 上の `java` です。JDK 21 がデフォルトの `java` で
ない場合は、ステップ4で明示してください
（例: `--java /path/to/jdk21/bin/java`）。

サンドボックスサーバーはメモリ上限付きの JVM 設定で起動します
（`src/cli/server.ts`、`verify` と probe ホストで共有）:
`-Xmx512m`（従来の既定 `-Xmx1G` から変更。`-Xms` は小さく）、
SerialGC、メタスペース（192m）、コードキャッシュ（192m 予約 —
数えるのは触られたページのみで、実行中にフラッシュされない
大きさ）、ダイレクトメモリ（64m）、若い世代（`MaxNewSize` はヒープの3/16。既定の512mでは96mで、
起動後のFull GCによる停止を少なくします）、スレッドスタック
（1m — Linux x64 の JVM 既定値。再帰するスクリプトのスタック余裕を
本番に近づけるため、これより小さくしません）の明示的な上限、
C2 コンパイルの無効化です。上のサーバー設定と合わせて、
サーバープロセス全体で 1 GiB 未満（macOS の `footprint`）に収まる
ので、開発マシンで複数のサンドボックスを並行して動かせます。
これらのサーバー設定が導入される前に用意したサンドボックスでは
旧設定のままで（JVM 側の上限はすぐ効きますが）1 GiB を少し超える
ことがあります。設定を適用し直す（`verify-sandbox.sh` の再実行か
上のファイルの手作業）までそのままです。ヒープを上書きする場合は
`SKRIPT_TS_SERVER_HEAP`（平坦でないワールドやプラグインの多い
サーバーで 512m に収まらない場合は `SKRIPT_TS_SERVER_HEAP=1G`）、
JVM 引数を追加する場合は `SKRIPT_TS_SERVER_JVM_ARGS` を使って
ください。（GC 自体を切り替える場合は `-XX:-UseSerialGC
-XX:+UseG1GC` のように両方のフラグが必要です。SerialGC を外さずに
別の GC を選ぶと JVM が起動しません。）

## 4. 初回検証（Skript モード）

リポジトリのルートから:

```sh
bin/skript-ts.mjs verify --json
```

実行内容: Type check → サンプルの Transform → サンドボックスへの
Deploy → Server start → Load check（初回ロードと
`skript reload all`）→ Behavior tests（mineflayer）→ Stop。
`--json` では進捗が標準エラーへ出て、結果の JSON が標準出力に
1つだけ出ます。終了コードが 0 なのは全ステージ合格の時だけです。

成功の目安: 終了コード 0 で、JSON の結果が全ステージ緑、
振る舞いテストの全スイート合格を示すこと。Skript のパースエラーは
`.sk.map.json` のソースマップ経由で TypeScript の位置に
対応付けて報告されます（例: `death.sk:2 → examples/death.ts:5:5`）。
直すのは TypeScript 側で、生成された `.sk` ではありません。

便利なバリエーション:

- `bin/skript-ts.mjs verify --no-behavior` — ロードチェックのみ
  （速い代わりに、振る舞いは証明しません）。
- `bin/skript-ts.mjs build --deploy` — サーバーを起動せずに
  トランスパイルと配置だけを行う。

## 5. エンジン jar とエンジンでの検証

変更は、どれもエンジンで検証します。ステップ 4 は、`.sk` の形がある物を
変えたときに行います。

```sh
engine/fetch-libs.sh   # コンパイル用ライブラリを取得し SHA-512 を照合
engine/build.sh        # -> engine/build/skript-ts.jar
bin/skript-ts.mjs verify --engine --json
```

`engine/build.sh` は JDK を `$SKRIPT_TS_JDK` → `$JAVA_HOME` →
`PATH` 上の `javac` の順に解決し、`--release 21` でコンパイル
します。JDK 21 以降（例: JDK 25）なら jar のクラスファイル
バージョンは 21 になります。どれでも見つからない場合は
`SKRIPT_TS_JDK=/path/to/jdk` を設定してください。`verify --engine` は IR ファイルと jar を配置し、
`Skript.jar` を退避させるので、サンドボックスは Skript プラグイン
**なし**で起動します。その後で通常の `verify` を実行すれば
Skript モードに戻ります。両方のランタイムを同居させないで
ください — スクリプトが2回実行されてしまいます。

自分のサーバーへ入れる場合は、`engine/build/skript-ts.jar` を
そのサーバーの `plugins/` へ、生成された `<name>.ir.json` を
`plugins/skript-ts/scripts/` へコピーします。

## 6. スキルパックのインストール（エージェント駆動の開発用）

[`skills/`](../skills/) のスキルパックは、オープンな agent skills
CLI でエージェントの skills ディレクトリへインストールできます。

```sh
npx skills add kurazuuuuuu/skript-ts
```

どのディレクトリからでも実行でき、必要なのは Node.js だけです。
インストーラがこのリポジトリ内のパックを発見し、選択した
エージェントの skills ディレクトリへ配置します（Claude Code の
場合: `~/.claude/skills/skript-ts/`）。

このリポジトリの clone からは、同梱のサブコマンドでも同じことが
できます。`pnpm install` を済ませてから、リポジトリのルートで
`./bin/skript-ts.mjs skills install` を実行してください。既定では
`~/.claude/skills/` へ `skills/skript-ts/` をコピーします。
`--dir <dir>` で別の skills ディレクトリを指定でき、`--json` で
機械可読な結果を出力します。どちらの経路でも再実行は安全で、
内容が一致するファイルはそのまま残ります。`skills/skript-ts/`
ディレクトリを手動でコピーしても構いません。

## テンプレートプロンプト

セットアップ一式を別の AI エージェントへ任せる場合は、下の
プロンプトをコピーし、`<プレースホルダ>` を差し替えてエージェント
（Claude Code 等）へ貼ってください。エージェントは
[この文書](#エージェント用セットアップガイド)を自分で辿り、
初回検証の結果まで報告することが期待されます。

```text
skript-ts の開発環境を構築し、リポジトリ自身の指示に従って
初回検証まで実行してください。

リポジトリ: https://github.com/kurazuuuuuu/skript-ts
まずリポジトリルートの AGENTS.md を読み、次に
docs/agent-setup.ja.md の手順を順に辿ってください。

私の環境:
- クローン先: <CLONE_DIR>
- JDK 21 の場所: <JAVA_HOME_OR_PATH_TO_JAVA>（"default" と
  書いた場合は PATH 上の java を使ってください）
- サンドボックスのサーバーディレクトリ: <SERVER_DIR>
  （既定はクローン内の server/ — 指定がなければ既定のまま）
- Paper のバージョン: 1.21.11（このプロジェクトでは固定。
  アップグレードしないでください）
- Skript のバージョン: 2.17.1（同上、固定です）

ルール:
- docs/agent-setup.ja.md に正確に従ってください。別のビルド・
  テスト手順に置き換えず、検証先は使い捨てのサンドボックス
  のみとし、実サーバーへは向けないでください。
- 全ステップを辿ってください: 前提の確認、pnpm install、
  pnpm typecheck、pnpm test、サンドボックスの用意
  （Paper jar、Skript jar、EULA）、最後に
  `bin/skript-ts.mjs verify --json`。
- ステップが失敗したら、変則的な方法を試す前に
  docs/agent-setup.ja.md のトラブルシューティングで原因を
  切り分け、失敗したステップを黙って飛ばさないでください。
- 終わったら報告してください: (1) verify が終了コード 0 で
  振る舞いテストが全て通ったかどうか、(2) 失敗したステップが
  あれば、そのコマンド、エラー出力、切り分けた原因、試した
  こと、(3) 私の環境が文書の前提と違う点。
```

## トラブルシューティング

| 症状                                                          | 原因と対処                                                                                                                                                                                                                                  |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `verify` で `java` が見つからない／バージョンが違う           | JDK 21 がデフォルトになっていません。`--java /path/to/jdk21/bin/java` を渡すか `SKRIPT_TS_JAVA` を設定してください。                                                                                                                        |
| `engine/build.sh` で `javac not found`                        | `SKRIPT_TS_JDK=/path/to/jdk21` を設定して再実行してください。                                                                                                                                                                               |
| `engine/fetch-libs.sh` で SHA-512 が一致しない                | ダウンロードした jar が壊れているか別バージョンです。`engine/libs/` の該当ファイルを削除して再実行してください。                                                                                                                            |
| サーバーが起動しない／ログに EULA のメッセージ                | `server/eula.txt` が無いか `eula=true` を含んでいません。ステップ3を確認してください。                                                                                                                                                      |
| Address already in use（ポート25565）                         | 別のサーバーか、残ったサンドボックスがポートを掴んでいます。止めてください。前回の `probe` が残っている場合は `bin/skript-ts.mjs probe stop` が、プロセスと `session.lock` の残存がないことを確認して停止します。                           |
| 生成された `.sk` に Skript がパースエラーを出す               | JSON の結果が TypeScript の位置に対応付けてくれます。直すのは `.ts` 側で、生成された `.sk` は編集しません（再生成されます）。構成要素自体が未対応ならサブセットの範囲外です — [reference.ja.md](reference.ja.md) を確認してください。       |
| エンジン内蔵機能を使ったスクリプトで `.sk` が生成されない     | 仕様どおりです。内蔵構成要素には `.sk` 形式が無く、ビルドは IR のみを書きます。`verify --engine` で実行してください。                                                                                                                       |
| Skript とエンジンの両方がスクリプトを実行しているように見える | 前回の `--engine` 実行でサンドボックスがエンジンモードのまま（またはその逆）になっています。通常の `bin/skript-ts.mjs verify` で Skript モードへ、`verify --engine` でエンジンモードへ戻してください — 各実行がモードを排他的に設定します。 |
| 振る舞いテストがチャットメッセージ待ちでタイムアウトする      | サンドボックスのワールドは実行を跨いで残るため、周囲の活動で期待メッセージが埋もれることがあります。`verify` を再実行（プレイヤー状態を消してから起動します）し、コードを変える前に失敗したスイートの期待値を確認してください。             |
