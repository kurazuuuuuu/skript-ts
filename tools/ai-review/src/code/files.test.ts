import { expect, test } from "vitest";
import {
  type ChangedFile,
  excludeReason,
  formatStat,
  groupUnits,
  OTHER_UNIT,
  parseNameStatus,
  parseNumstat,
  partitionFiles,
  pathspecs,
  planBatches,
  type Unit,
  unitOf,
  withStatus,
} from "./files.ts";

function file(path: string, added = 1, deleted = 0, extra: Partial<ChangedFile> = {}): ChangedFile {
  return { path, added, deleted, ...extra };
}

test("parseNumstat はリネームを読み、数えられない行数を 0 にする", () => {
  const out = ["-\t-\tb.png", "1\t1\t", "r.txt", "sub/r.txt", "0\t1\ty.txt", ""].join("\0");
  expect(parseNumstat(out)).toEqual([
    { path: "b.png", added: 0, deleted: 0 },
    { path: "sub/r.txt", oldPath: "r.txt", added: 1, deleted: 1 },
    { path: "y.txt", added: 0, deleted: 1 },
  ]);
});

test("parseNumstat は空の出力で空を返す", () => {
  expect(parseNumstat("")).toEqual([]);
});

test("excludeReason はルートの pnpm-lock.yaml・画像などの拡張子・refs だけを外す", () => {
  expect(excludeReason(file("pnpm-lock.yaml"))).toBe("lockfile");
  expect(excludeReason(file("web/pnpm-lock.yaml"))).toBe(undefined);
  expect(excludeReason(file("package-lock.json"))).toBe(undefined);
  expect(excludeReason(file("web/site/og.JPG"))).toBe("binary");
  expect(excludeReason(file("web/src/ui/fonts/x.woff2"))).toBe("binary");
  expect(excludeReason(file("web/public/logo.svg"))).toBe(undefined);
  expect(excludeReason(file("refs/hackz-blitz/server.ts"))).toBe("reference");
  expect(excludeReason(file("refs/new.ts", 1, 0, { oldPath: "refs/old.ts" }))).toBe("reference");
  expect(excludeReason(file("refs/moved.ts", 1, 0, { oldPath: "node/src/app.ts" }))).toBe(
    undefined,
  );
  expect(excludeReason(file("node/src/refs/a.ts"))).toBe(undefined);
  expect(excludeReason(file("control/src/auth/routes.ts"))).toBe(undefined);
});

test("partitionFiles は除外の理由を付けて分ける", () => {
  const { included, excluded } = partitionFiles([
    file("pnpm-lock.yaml"),
    file("a.ts"),
    file("x.png"),
    file("refs/a.ts"),
  ]);
  expect(included.map((f) => f.path)).toEqual(["a.ts"]);
  expect(excluded).toEqual([
    { path: "pnpm-lock.yaml", reason: "lockfile" },
    { path: "x.png", reason: "binary" },
    { path: "refs/a.ts", reason: "reference" },
  ]);
});

test("unitOf は control・node・web・packages/<名前>・tools/<名前>・deploy・terraform・.github で分ける", () => {
  expect(unitOf("control/src/auth/routes.ts")).toBe("control");
  expect(unitOf("control/migrations/0003_x.sql")).toBe("control");
  expect(unitOf("node/src/media/relay.ts")).toBe("node");
  expect(unitOf("web/src/pages/watch/WatchPage.vue")).toBe("web");
  expect(unitOf("packages/contract/src/env.ts")).toBe("packages/contract");
  expect(unitOf("packages/core/src/token.ts")).toBe("packages/core");
  expect(unitOf("tools/mock-node/server.ts")).toBe("tools/mock-node");
  expect(unitOf("tools/ai-review/src/cli.ts")).toBe("tools/ai-review");
  expect(unitOf("deploy/node/compose.yaml")).toBe("deploy");
  expect(unitOf("terraform/main.tf")).toBe("terraform");
  expect(unitOf(".github/workflows/ci.yml")).toBe(".github");
  expect(unitOf("controlx/a.ts")).toBe(OTHER_UNIT);
  expect(unitOf("packages/README.md")).toBe(OTHER_UNIT);
  expect(unitOf("package.json")).toBe(OTHER_UNIT);
  expect(unitOf("tasks/T1.md")).toBe(OTHER_UNIT);
  expect(OTHER_UNIT).toBe("root");
});

test("groupUnits は単位ごとに行数を合計する", () => {
  const units = groupUnits([
    file("node/a.ts", 3, 1),
    file("control/a.ts", 5, 0),
    file("node/b.ts", 1, 1),
  ]);
  expect(units.map((u) => [u.name, u.lines, u.files.length])).toEqual([
    ["control", 5, 1],
    ["node", 6, 2],
  ]);
});

function unit(name: string, lines: number): Unit {
  return { name, files: [file(`${name}/x`, lines, 0)], lines };
}

test("planBatches は小さい単位を上限まで 1 回にまとめる", () => {
  const batches = planBatches([unit("a", 100), unit("b", 200), unit("c", 300)], 3000);
  expect(batches.length).toBe(1);
  expect(batches[0]?.units).toEqual(["c", "b", "a"]);
  expect(batches[0]?.lines).toBe(600);
  expect(batches[0]?.mode).toBe("diff");
});

test("planBatches は上限を超えないように詰め、大きい単位は統計だけにする", () => {
  const batches = planBatches(
    [unit("a", 2000), unit("b", 1500), unit("c", 900), unit("d", 5000), unit("e", 500)],
    3000,
  );
  expect(batches.map((b) => [b.units, b.lines, b.mode])).toEqual([
    [["a", "c"], 2900, "diff"],
    [["b", "e"], 2000, "diff"],
    [["d"], 5000, "stat"],
  ]);
});

test("planBatches は入力の順に依らず同じ結果を返す", () => {
  const units = [unit("a", 2000), unit("b", 1500), unit("c", 900), unit("e", 500)];
  expect(planBatches(units)).toEqual(planBatches([...units].reverse()));
});

test("pathspecs はリネームの両側を含める", () => {
  expect(pathspecs([file("new.ts", 1, 0, { oldPath: "old.ts" }), file("a.ts")])).toEqual([
    "old.ts",
    "new.ts",
    "a.ts",
  ]);
});

test("formatStat は変更の種類とファイルごとの増減を並べる", () => {
  expect(
    formatStat([
      file("a.ts", 3, 1, { status: "A" }),
      file("b.ts", 0, 2, { oldPath: "c.ts", status: "R" }),
      file("d.ts"),
    ]),
  ).toBe("A a.ts | +3 -1\nR c.ts => b.ts | +0 -2\n? d.ts | +1 -0");
});

test("parseNameStatus はリネームの新しい側に種類を付ける", () => {
  const statuses = parseNameStatus(
    ["M", "b.png", "R077", "r.txt", "sub/r.txt", "D", "y.txt", "A", "n.ts", ""].join("\0"),
  );
  expect([...statuses]).toEqual([
    ["b.png", "M"],
    ["sub/r.txt", "R"],
    ["y.txt", "D"],
    ["n.ts", "A"],
  ]);
  expect(withStatus([file("y.txt"), file("z.txt")], statuses)).toEqual([
    file("y.txt", 1, 0, { status: "D" }),
    file("z.txt"),
  ]);
});
