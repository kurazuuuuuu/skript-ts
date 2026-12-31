# ai-review

PR の差分を Claude に判定させ、Crit が無ければコミットステータス `ai-review` を success にするハーネス。koma と skript-ts に同じコードを置き、リポジトリごとに違うのは次の 3 つだけ。

| ファイル                 | 中身                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `CODE.md`                | 判定の手順書。全文がシステムプロンプトになる。Crit の種類と例                            |
| `config.json`            | リポジトリ名、Crit の種類 (`CODE.md` と同じ名前)、判定を分ける単位、判定から外すファイル |
| `human-review-paths.yml` | 当たると自動マージせず人のレビューに回すパス                                             |

`src/` と `package.json`・`pnpm-lock.yaml`・`pnpm-workspace.yaml`・`tsconfig.json`・`vitest.config.ts` は両方のリポジトリで同じ内容に保つ。片方を直したら、もう片方にも同じ PR を出す。

## PR を作る前に手元で判定する

```sh
pnpm --dir tools/ai-review install --frozen-lockfile
node tools/ai-review/src/cli.ts local --body-file <PR 本文のファイル>
```

`origin/main` との merge-base から HEAD までのコミット済みの変更を判定する。終了コードは 0 = Crit なし、1 = Crit あり、2 = 判定に失敗。`claude` の認証 (`CLAUDE_CODE_OAUTH_TOKEN` かログイン済みの設定) が要る。

pre-push フック (`.githooks/gate.sh`) も push の前にこれを回す。Crit があれば push を止める。Crit・Major・Minor が 1 つも無ければ、判定した題名と本文のハッシュを添えてコミットステータス `local/ai-review` を付け、CI はそれを `ai-review` の success に写して判定を省く。Major か Minor があれば付けず、コメントと `ai-review:followup` の Issue を残せるように CI で判定する。

次の PR も省かず、CI で判定する (`.github/scripts/local-review-rules.ts`)。

- 手元で判定したあとに `main` が進んだ
- 題名か本文が、手元で判定したものと違う
- `human-review-paths.yml` に当たる
- そのコミットの `ai-review` がすでに失敗している
- `no-auto-merge`・`needs-human-review`・`ai-review:*` のラベルが付いている

## PR の本文

判定は会話を読めない。本文に次の 3 節を書く。欠けていると判定のコメントで指摘される。

- `## 概要`: 何をなぜ変えたか
- `## 合意したこと`: 会話でオーナーが決めたこと。項目ごとに、オーナーの発言の引用かスレッドへのリンクを付ける。根拠の無い項目は PR を書いたエージェントの主張として扱われる
- `## 確認したこと`: 回したコマンドと結果

## CI での動き

ワークフローは `node tools/ai-review/src/cli.ts run` を、main のハーネスと PR のマージコミットのチェックアウト (`--repo-root`) で呼ぶ。判定の結果はコメント・ラベル (`ai-review:*`)・コミットステータス `ai-review` に出る。マージ後に `cli.ts followup` が Major・Minor の指摘を `ai-review:followup` の Issue にまとめる。`no-auto-merge` ラベルを付けるとステータスを failure にして止める。

GitHub Actions では Claude を bubblewrap で隔離して動かす (`src/sandbox.ts`)。PR のチェックアウト以外のファイルと外のプロセスは見えず、トークンは環境変数ではなく fd で渡す。`bwrap` が使えないと判定は失敗する。ランナーの準備は `.github/scripts/setup-sandbox.sh`。

## 開発

```sh
pnpm --dir tools/ai-review typecheck
pnpm --dir tools/ai-review test
```

テストは `src/test-config.json` の設定で回る (`vitest.config.ts`)。
