// Render the coverage tables (docs/coverage.md, docs/coverage.ja.md and the
// marked sections of README.md / README.ja.md) from
// docs/coverage/skript-2.17.1.json. Run build-data.ts first.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { CATEGORIES, type Category, type CoverageData } from "./build-data.js";

const ROOT = join(import.meta.dirname, "../..");
export const START = "<!-- coverage:start -->";
export const END = "<!-- coverage:end -->";

const LABELS: Record<"en" | "ja", Record<Category, string>> = {
  en: {
    events: "Events",
    conditions: "Conditions",
    effects: "Effects",
    expressions: "Expressions",
    "sections-structures": "Sections & structures",
    functions: "Functions",
    types: "Types",
  },
  ja: {
    events: "イベント",
    conditions: "条件",
    effects: "効果",
    expressions: "式",
    "sections-structures": "セクションと構造",
    functions: "関数",
    types: "型",
  },
};

export interface Counts {
  total: number;
  verified: number;
  executed: number;
  emitted: number;
  partial: number;
  missing: number;
}

export function countsOf(data: CoverageData, category?: Category): Counts {
  const counts: Counts = {
    total: 0,
    verified: 0,
    executed: 0,
    emitted: 0,
    partial: 0,
    missing: 0,
  };
  for (const entry of data.entries) {
    if (category !== undefined && entry.category !== category) continue;
    counts.total += 1;
    counts[entry.status] += 1;
  }
  return counts;
}

function pct(part: number, total: number): string {
  if (total === 0) return "—";
  return `${((part / total) * 100).toFixed(1)}%`;
}

function cell(text: string | undefined): string {
  return (text ?? "").replaceAll("|", "\\|").replaceAll("\n", " ");
}

export function renderSummaryTable(data: CoverageData, lang: "en" | "ja"): string {
  const head =
    lang === "en"
      ? "| Category | Total | verified | executed | emitted | partial | missing | Writable | Verified |"
      : "| 種類 | 全体 | verified | executed | emitted | partial | missing | 書ける | verified |";
  const separator = "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |";
  const row = (label: string, counts: Counts) =>
    `| ${label} | ${counts.total} | ${counts.verified} | ${counts.executed} | ${counts.emitted} | ${counts.partial} | ${counts.missing} | ${pct(counts.verified + counts.executed + counts.emitted, counts.total)} | ${pct(counts.verified, counts.total)} |`;
  const rows = CATEGORIES.map((category) => row(LABELS[lang][category], countsOf(data, category)));
  rows.push(row(lang === "en" ? "**Total**" : "**合計**", countsOf(data)));
  return [head, separator, ...rows].join("\n");
}

export function renderReadmeSection(data: CoverageData, lang: "en" | "ja"): string {
  const counts = countsOf(data);
  const writable = counts.verified + counts.executed + counts.emitted;
  if (lang === "en") {
    return [
      "## Skript coverage",
      "",
      `Standard Skript ${data.skriptVersion} syntax (Paper ${data.paperVersion}), counted ${data.countedOn} — verified ${counts.verified}, executed ${counts.executed}, emitted ${counts.emitted}, partial ${counts.partial}, missing ${counts.missing}, out of ${counts.total}. Writable (verified+executed+emitted): ${pct(writable, counts.total)}; verified: ${pct(counts.verified, counts.total)}. New features are added to the engine only; covering every Skript syntax in .sk is not a goal — this table only records what can and cannot be written today. Details: [docs/coverage.md](docs/coverage.md).`,
    ].join("\n");
  }
  return [
    "## 対応カバー率",
    "",
    `Skript ${data.skriptVersion} 標準構文（Paper ${data.paperVersion}）を ${data.countedOn} に数えたものです。verified ${counts.verified}、executed ${counts.executed}、emitted ${counts.emitted}、partial ${counts.partial}、missing ${counts.missing}（全体 ${counts.total}）。書ける（verified+executed+emitted）は ${pct(writable, counts.total)}、verified は ${pct(counts.verified, counts.total)}。新しい機能はエンジンだけに足す方針で、Skript の全構文を .sk に出せるようにすることは目標ではありません。この表は、いま何が書けて何が書けないかを確かめるためのものです。詳しくは [docs/coverage.ja.md](docs/coverage.ja.md) を参照してください。`,
  ].join("\n");
}

const JA_UNIT =
  "登録された Skript 構文1つ：イベントは登録単位（1クラスが複数のイベントを担うため）、その他は実装クラス単位。pattern の言い回しの違いは1つに数えます。分母は Skript の旧・新両レジストリの和集合です。非推奨の要素も含めます。他プラグインを要する要素と Skript 以外の出自の要素は除外します。";

const JA_NOTES: Record<string, string> = {
  "entity-type and turn-around forms cannot be written (player-move form only)":
    "エンティティ種別と向き転換の形は書けない（player-move の形だけ）",
  "unload form cannot be written (load form only)": "unload の形は書けない（load の形だけ）",
  "between form cannot be written (nor past/future tense forms)":
    "between の形は書けない（過去・未来形も同様）",
  "script and world loaded forms cannot be written": "script と world の loaded の形は書けない",
  "reset form only via setDisplay glow reset (no generic reset builder)":
    "reset の形は setDisplay の glow リセットでだけ出る（汎用 reset ビルダーは無い）",
  "player-execute form cannot be written (console forms only)":
    "player 実行の形は書けない（console の形だけ）",
  "numbered and all-sections exit forms cannot be written (bare stop only)":
    "番号付きと全セクション版の exit の形は書けない（素の stop だけ）",
  "damage and repair forms cannot be written (heal form only)":
    "damage と repair の形は書けない（heal の形だけ）",
  "crafting table, anvil, hopper, dropper and dispenser open forms cannot be written":
    "作業台・金床・ホッパー・ドロッパー・ディスペンサーを開く形は書けない",
  "golden-tested (tests/golden/functions.test.ts)":
    "golden テストで確認済み（tests/golden/functions.test.ts）",
  "Skript does not retain return as a trigger item for the corpus walk":
    "Skript は return を trigger item として保持しないため corpus では辿れません",
  "grow/shrink by an amount and radius forms cannot be written":
    "量を指定する grow/shrink と radius の形は書けない",
  "last-argument and all-arguments forms cannot be written": "最後の引数と全引数の形は書けない",
  "power (^) form cannot be written": "累乗（^）の形は書けない",
  "floats/flags/strings/colors sub-data and complete-data forms cannot be written":
    "floats/flags/strings/colors のサブデータと完全データの形は書けない",
  "radius, world and type selections cannot be written (all players and tagged entities only)":
    "半径・ワールド・種別の選択は書けない（全プレイヤーとタグ付きエンティティだけ）",
  "single lore line forms cannot be written": "lore の単一行の形は書けない",
  "capitalized, title, camel, pascal, snake and kebab case forms cannot be written":
    "capitalized・title・camel・pascal・snake・kebab の形は書けない",
  "argument defaults, permission message and cooldown storage sections cannot be written (defaults and permission message are broken/deprecated in the original)":
    "引数デフォルト・permission message・cooldown storage の各セクションは書けない（デフォルトと permission message は原典で壊れている／非推奨）",
  "deprecated implementation class": "非推奨の実装クラス",
};

function localizeNote(note: string | undefined, lang: "en" | "ja"): string {
  if (note === undefined || lang === "en") return note ?? "";
  return note
    .split("; ")
    .map((part) => JA_NOTES[part] ?? part)
    .join("; ");
}

function renderEntryTable(data: CoverageData, category: Category, lang: "en" | "ja"): string {
  const rows = data.entries
    .filter((entry) => entry.category === category)
    .map(
      (entry) =>
        `| ${cell(entry.id)} | ${cell(entry.class)} | ${entry.patterns} | ${entry.status} | ${cell(entry.builder)} | ${cell(entry.suites?.join(", "))} | ${cell(entry.evidence)} | ${cell(localizeNote(entry.note, lang))} |`,
    );
  return [
    "| Name | Class | Patterns | Status | Builder | Suites | Evidence | Note |",
    "| --- | --- | ---: | --- | --- | --- | --- | --- |",
    ...rows,
  ].join("\n");
}

export function renderCoverageDoc(data: CoverageData, lang: "en" | "ja"): string {
  const excludedRows = data.excluded
    .map((entry) => `| ${cell(entry.class)} | ${cell(entry.reason)} |`)
    .join("\n");
  const jaReason = (reason: string): string =>
    reason.replace("requires another plugin", "他プラグインが必要").replace(/^origin /, "出自 ");
  const jaExcludedRows = data.excluded
    .map((entry) => `| ${cell(entry.class)} | ${cell(jaReason(entry.reason))} |`)
    .join("\n");
  const excludedTable = (rows: string, head: readonly string[]): string =>
    rows === "" ? "" : [...head, rows].join("\n");
  const sections = CATEGORIES.map(
    (category) => `## ${LABELS[lang][category]}\n\n${renderEntryTable(data, category, lang)}`,
  );

  if (lang === "en") {
    return [
      "# Skript coverage",
      "",
      `Standard Skript ${data.skriptVersion} syntax on Paper ${data.paperVersion}, counted ${data.countedOn}, against skript-ts. Generated from \`docs/coverage/skript-2.17.1.json\` by \`tools/coverage/generate.ts\`; do not edit the tables by hand.`,
      "",
      "## How this was counted",
      "",
      `- Unit: ${data.unit}`,
      "- Target: Skript 2.17.1 on Paper 1.21.11, the verified pair. The denominator was read mechanically from a real server running only Paper and Skript, via the registries Skript itself exposes (`tools/coverage/extract.sh`, a manual command; it is not part of CI). Addon syntax is therefore absent by construction.",
      "- Parser-level constructs Skript does not register as syntax — variables (`{name}`, `{name::*}`), `and`/`or`/`not` logic, and calls to script-defined functions — are outside the denominator by construction. Builders exist for all of them (`variable()`, `and()`/`or()`/`not()`, `call()`); they are simply not countable units here. Bare `stop` is the registered `EffExit` syntax and is counted (as partial: numbered and all-sections forms cannot be written). `return` inside a function is registered (`EffReturn`) but Skript does not retain it as a trigger item, so it stays at `emitted` on golden-test evidence.",
      "- `verified`: a behavior suite asserts this construct's result. The suite and the asserting snippet are recorded in Evidence (suite name, then the snippet in backticks). Verified is granted only by a recorded judgement tied to corpus evidence (the construct, as parsed by the real Skript from a sample's emitted `.sk`), never by presence alone.",
      "- `executed`: the construct occurs in a sample's emitted `.sk` and that sample has a behavior suite that runs in Skript mode (engine-only-guarded suites do not count), so the sample is load-checked and deployed on a real server under Skript in `verify` (its handlers may also fire from other suites' activity), but no suite was found to assert its result — and not every handler or branch in such a sample is necessarily fired by its suite. When in doubt, entries stay here.",
      "- `emitted`: written, with golden-test evidence (the class occurs in a sample's emitted `.sk` and that sample has a golden fixture, or a judgement records golden evidence), but no behavior suite runs it.",
      "- `partial`: only some forms can be written; the note says which cannot.",
      "- `missing`: no written evidence found that it can be written as `.sk` (no builder in a sample, corpus entry, or golden fixture). This is a conservative lower bound: generic escape hatches such as `call(name, ...)` for function names, or `defineExtension()` raw text, may still emit some of these; they do not count as writable here. (A few constructs also exist only as engine-only builders — marked engine-only in the reference docs — and intentionally have no `.sk` form; engine-only builders still count as missing here.)",
      "- Maintenance: if a behavior suite is renamed or removed, re-run `tools/coverage/extract.sh` (a manual server run) and regenerate; do not hand-edit the JSON or tables, or the evidence will drift from what was measured. The evidence snippets are matched against the suites as a failure only there, when the data is rebuilt; `pnpm test` matches them too but only warns, so editing a suite's wording never blocks unrelated work.",
      "- Writable = verified + executed + emitted. Partial is never counted as writable.",
      "- Engine: there is no per-entry engine column. The same behavior suites also run under the engine in `verify`, so a verified/executed entry's suites are sample-level engine evidence, not a per-construct engine guarantee.",
      "- Policy: new features are added to the engine only; covering every Skript syntax in `.sk` is not a goal. This table only records what is evidenced writable today and what is not. See [where a feature goes](extensions.md#where-a-feature-goes).",
      "",
      "## Summary",
      "",
      renderSummaryTable(data, "en"),
      "",
      ...(data.excluded.length === 0
        ? []
        : [
            "## Excluded from the denominator",
            "",
            `${data.excluded.length} registered elements (identifiers only):`,
            "",
            excludedTable(excludedRows, ["| Class | Reason |", "| --- | --- |"]),
          ]),
      "",
      ...sections,
      "",
    ].join("\n");
  }

  return [
    "# 対応カバー率（Skript 2.17.1）",
    "",
    `Paper ${data.paperVersion} 上の Skript ${data.skriptVersion} 標準構文に対する skript-ts の対応を、${data.countedOn} に数えたものです。このファイルの表は \`docs/coverage/skript-2.17.1.json\` から \`tools/coverage/generate.ts\` が生成します。手で編集しないでください。`,
    "",
    "## 数え方",
    "",
    `- 単位: ${JA_UNIT}`,
    "- 対象: 検証済みの組み合わせである Skript 2.17.1 + Paper 1.21.11。分母は、Paper と Skript だけを入れた実サーバーで、Skript 自身が公開する登録一覧から機械で取りました（`tools/coverage/extract.sh`。手で流すコマンドで、CI には入れていません）。アドオンの構文はこの時点で含まれません。",
    "- 変数（`{name}`、`{name::*}`）、`and`/`or`/`not`、スクリプト定義関数の呼び出しは、Skript が構文として登録しない parser レベルの構成物なので、分母の外です。対応するビルダー（`variable()`、`and()`/`or()`/`not()`、`call()`）はあります。素の `stop` は登録済みの `EffExit` 構文であり、数えます（partial：番号付きと全セクション版の形は書けません）。関数内の `return` は登録要素（`EffReturn`）ですが、Skript が trigger item として保持しないため、golden テストの根拠で `emitted` に留まります。",
    "- `verified`: 振る舞いスイートが、その構文の結果を実際に確かめている物。スイート名と断言の断片を Evidence 列に残します（スイート名の後にバッククォートで断片を続けます）。verified は、実 Skript が見本の出力 `.sk` を解釈した結果との対応（corpus の根拠）がある場合にだけ、記録付きの判定で付けます。現れるだけでは付けません。",
    "- `executed`: Skript モードでも動くスイートを持つ見本の出力 `.sk` に現れる物。見本は Skript モードの `verify` で読み込み確認され実サーバーに配置されます（他のスイートの活動で発火することもあります）が、そのスイートがこの構文のハンドラや分岐を実際に通ることまでは確かめていません。結果を確かめるスイートが見つからなかった物で、迷ったらこちらに倒します（エンジン専用ガード付きスイートは数えません）。",
    "- `emitted`: 書けて、golden テストの根拠がある物（見本の出力 `.sk` に現れ、その見本に golden フィクスチャがあるか、判定で golden の根拠を記録した物）。振る舞いスイートでの実行はありません。",
    "- `partial`: 一部の形だけ書ける物。書けない形を備考に一言で書きます。",
    "- `missing`: `.sk` で書ける根拠が見つからなかった物（見本のビルダー・corpus・golden フィクスチャのいずれも無し）。保守的な下限です。`call(name, ...)` のような汎用の逃げ道や `defineExtension()` の生テキストで出せる物もありますが、ここでは書けると数えません。（エンジン専用ビルダーだけがある構文もあり、reference ドキュメントで engine-only と明記されています。それらは .sk の形を持たない前提ですが、ここでも missing に数えます。）",
    "- 維持: 振る舞いスイートが改名・削除されたら、`tools/coverage/extract.sh`（手動のサーバー実行）を流して再生成してください。JSON や表の手編集はしないでください（根拠が実測からずれます）。根拠の断片とスイートの照合が失敗になるのは、データを再生成するときだけです。`pnpm test` でも照合しますが、失敗にはせず警告だけ出すので、スイートの文言を変えても無関係な作業は止まりません。",
    "- 「書ける」= verified + executed + emitted。partial は書けると数えません。",
    "- エンジン: 行ごとの列はありません。同じスイートは `verify` でエンジンでも動くため、verified / executed の行のスイート名が、見本単位でのエンジン側の根拠になります。構文ごとの保証ではありません。",
    "- 方針: 新しい機能はエンジンだけに足します。Skript の全構文を `.sk` に出せるようにすることは目標ではありません。この表は、いま書けると根拠がある物と、見つからなかった物を記録するためのものです。（方針は [docs/extensions.md](extensions.md#where-a-feature-goes) を参照）",
    "",
    "## 一覧の要約",
    "",
    renderSummaryTable(data, "ja"),
    "",
    ...(data.excluded.length === 0
      ? []
      : [
          "## 分母から外した物",
          "",
          `登録されていたが分母に入れなかった要素 ${data.excluded.length} 件（識別子のみ）:`,
          "",
          excludedTable(jaExcludedRows, ["| クラス | 理由 |", "| --- | --- |"]),
        ]),
    "",
    ...sections,
    "",
  ].join("\n");
}

export function replaceSection(text: string, section: string): string {
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start < 0 || end < 0 || end < start) {
    throw new Error(`coverage markers not found (expected ${START} ... ${END})`);
  }
  return `${text.slice(0, start)}${START}\n\n${section}\n${END}${text.slice(end + END.length)}`;
}

export function sectionOf(text: string): string {
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start < 0 || end < 0 || end < start) return "";
  return text.slice(start + START.length, end).trim();
}

if (import.meta.url === pathToFileURL(process.argv[1] as string).href) {
  const data = JSON.parse(
    readFileSync(join(ROOT, "docs/coverage/skript-2.17.1.json"), "utf8"),
  ) as CoverageData;
  writeFileSync(join(ROOT, "docs/coverage.md"), renderCoverageDoc(data, "en"));
  writeFileSync(join(ROOT, "docs/coverage.ja.md"), renderCoverageDoc(data, "ja"));
  for (const [file, lang] of [
    ["README.md", "en"],
    ["README.ja.md", "ja"],
  ] as const) {
    const path = join(ROOT, file);
    writeFileSync(
      path,
      replaceSection(readFileSync(path, "utf8"), renderReadmeSection(data, lang)),
    );
  }
  console.log("wrote docs/coverage.md, docs/coverage.ja.md, README.md, README.ja.md sections");
}
