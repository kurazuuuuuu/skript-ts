# ビルド時に使う npm ライブラリ

English: [libraries.md](libraries.md)

skript-ts のスクリプトは、ビルド時に Node で **1 回だけ** 実行される
通常の TypeScript です。出力は `.sk` ファイル（Skript プラグイン向け）
か IR ファイル（エンジン向け）になります。つまり、ビルド時に存在する
データだけで済むライブラリなら、npm ライブラリをビルド時に使えます。
ライブラリが Minecraft サーバー上で動くことはなく、どちらの実行系にも
インストールは不要です。これらのパッケージは **あなたのプロジェクト**
にインストールしてください（ビルド時にしか使わないので devDependency
で構いません）。`skript-ts` パッケージの一部ではなく、その
`package.json` に追加してはいけません。

## ルール：ビルド時に分かるデータだけ

ライブラリが扱えるのは、ビルド時点で既に分かっているものです。
ディスク上のファイル（YAML のクエスト表、`.nbt` ストラクチャー、PNG
画像、`.nbs` 楽曲）、シードから生成する形状やレイアウト、計算した表が
それに当たります。ゲーム実行中にしか存在しない値——プレイヤー、変数、
イベント値——は扱えません。ビルド時にはサーバーもプレイヤーも存在
しないからです。そうした値は skript-ts の式（`player()`、
`variable(...)`、`argument(1)` など）のままで、ライブラリの出力は
リテラルとして文に焼き込まれる形でしか届きません。

正しい例——ファイルをビルド時に検証し、検証済みの値から文を作ります：

```ts
const raw = parseYaml(readFileSync(new URL("../data/quests.yaml", import.meta.url), "utf8"));
const config = ConfigSchema.parse(raw);
```

間違った例——実行時っぽいライブラリ呼び出しをビルド時に行い、返り値を
焼き込みます。ここでの `Math.random()` はビルド時に 1 回だけ実行される
ので、全プレイヤーが永遠に同じ数字を受け取ります：

```ts
import { onJoin, player, script, send } from "skript-ts";
import type { Script } from "skript-ts";

// Math.random() runs now, at build time, so this literal is baked
// into the script forever -- every player gets the same number.
const roll = Math.floor(Math.random() * 6) + 1;
export const wrongRollScript: Script = script(onJoin([send(player(), `Dice roll: ${roll}`)]));
```

実行ごとの抽選にはビルダーを使ってください（下のドロップ表レシピでは
`randomInteger(...)` を使っています）。

## レシピ

以下の各レシピは完結したスクリプトファイルです。データを読むレシピは
次の配置を前提とします：スクリプトは `src/` に、データファイルはその
隣の `data/` に置きます（`new URL("../data/...", import.meta.url)` で読むので、どの
ディレクトリからビルドしてもパスが合います）。最初の 7 本は、CLI でビルドし、このページを書く過程で
サンドボックスサーバー（エンジンモード。両対応と書いたものは Skript
モードでも）で 1 回ずつ実行確認しました。8 番はパーティクル曲線 API と
ともに足したもので、その文（フレームごとに `spawnParticles` を1文、
中ではサンプル点ごとにスポーン呼び出しを1回）は
実物の `three` 曲線クラスに対して Node でビルドと確認をし、同じ形の文は
パーティクルサンプルのサンドボックス検証で実行されています
（以前の「点ごとに `spawnParticle` 1文」の形とパケット単位で同一であることも
サンドボックスで確認済みです）。

### 1. クエスト／ドロップ表 — `zod` + `yaml`

Minecraft で得られるもの：`/claimquest <id>` は `data/quests.yaml` に
書かれたクエスト報酬をそのクエスト id に対して支払います。
`/lootbox` は同じファイルの lootPool から重み付きランダムでアイテムを
1 つ与えます。データファイル `data/quests.yaml`（クエスト2件、
ドロップ3件）は次のとおりです。

```yaml
quests:
  - id: slime_hunt
    title: "スライム討伐"
    rewardItem: "emerald"
    rewardAmount: 5
    announcement: "&aクエスト達成: &fスライム討伐!"
  - id: iron_forge
    title: "鉄の鍛冶"
    rewardItem: "iron ingot"
    rewardAmount: 8
    announcement: "&bクエスト達成: &f鉄の鍛冶!"
lootPool:
  - item: "coal"
    amount: 4
    weight: 50
  - item: "iron ingot"
    amount: 2
    weight: 30
  - item: "diamond"
    amount: 1
    weight: 5
```

```sh
pnpm add zod yaml
```

実行系：**Skript + エンジン**（通常の `give` / `send` / コマンド
ビルダー）。

```ts
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import {
  argument,
  command,
  equals,
  give,
  ifElse,
  lessOrEqual,
  localVar,
  player,
  randomInteger,
  script,
  send,
  set,
} from "skript-ts";
import type { Script, Stmt } from "skript-ts";

const ConfigSchema = z.object({
  quests: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9_]+$/),
        title: z.string().min(1),
        rewardItem: z.string().min(1),
        rewardAmount: z.number().int().positive(),
        announcement: z.string().min(1),
      }),
    )
    .min(1),
  lootPool: z
    .array(
      z.object({
        item: z.string().min(1),
        amount: z.number().int().positive(),
        weight: z.number().int().positive(),
      }),
    )
    .min(1),
});

const raw = parseYaml(readFileSync(new URL("../data/quests.yaml", import.meta.url), "utf8"));
const config = ConfigSchema.parse(raw);

// Build /claimquest <text> branch chain from validated YAML
let questChain: Stmt[] = [send(player(), "&cUnknown quest id.")];
for (const q of [...config.quests].reverse()) {
  questChain = [
    ifElse(
      equals(argument(1), q.id),
      [give(player(), q.rewardItem, q.rewardAmount), send(player(), q.announcement)],
      questChain,
    ),
  ];
}

// Build weighted /lootbox command using cumulative weights
const totalWeight = config.lootPool.reduce((sum, e) => sum + e.weight, 0);
const roll = localVar("roll");
let cumulative = totalWeight;
let lootChain: Stmt[] = [];
for (const entry of [...config.lootPool].reverse()) {
  const threshold = cumulative;
  const grant: Stmt[] = [
    give(player(), entry.item, entry.amount),
    send(player(), `&6Loot: &f${entry.amount}x ${entry.item}`),
  ];
  lootChain =
    lootChain.length === 0 ? grant : [ifElse(lessOrEqual(roll, threshold), grant, lootChain)];
  cumulative -= entry.weight;
}

export const gameDataScript: Script = script(
  command("claimquest", "text", questChain),
  command("lootbox", null, [set(roll, randomInteger(1, totalWeight)), ...lootChain]),
);
```

制約：

- `zod` が検証するのは YAML ファイルだけです。実行時に届く値
  （コマンド引数、プレイヤー名、変数）は検証対象外で、そちらは
  ビルダーの型がガードレールになります。
- ファイルが不正だと、`.sk` も IR も書かれる前にスキーマエラーで
  ビルドが止まります。狙いはそこにあって、直すべきはサーバーでは
  なくデータです。
- 各クエストの告知文と報酬はリテラルとして焼き込まれます。コマンド
  本文以外にプレイヤーごとの変化はありません。
- YAML 内のアイテム名の綴り違いでビルドは失敗しません。`give()` の
  名前は警告のみなので（回避リストを参照）、ビルド警告を確認して
  ください。
- `/claimquest` にはプレイヤーごとに1回だけという制限はありません。
  繰り返し実行すれば繰り返し支払われます。1回だけにしたい場合は
  変数によるチェックを足してください。

### 2. ストラクチャーファイル — `deepslate`

Minecraft で得られるもの：`/watchtower` は `data/watchtower.nbt` に
保存されたストラクチャーを、実行プレイヤーの位置にワールド軸の
固定オフセット (2, 0, 2) を足した場所（プレイヤーの向きには依存
しません）にペイントします。同じ素材の連続はブロックごとの文に
せず直方体に結合されます。自分のストラクチャーは、ゲーム内で
ストラクチャーブロックで保存し、ワールドの `generated/` 配下に
書き出される `.nbt` を `data/` にコピーしてください。

```sh
pnpm add deepslate
```

実行系：**エンジン専用**（`paint` は `.sk` 形式を持たないエンジン
ビルトインです）。

```ts
import { readFileSync } from "node:fs";
import { NbtFile, Structure } from "deepslate";
import {
  command,
  cuboid,
  item,
  localVar,
  locationOf,
  offsetLocation,
  paint,
  player,
  script,
  send,
  set,
  uniformFill,
} from "skript-ts";
import type { Script, Stmt } from "skript-ts";

const raw = readFileSync(new URL("../data/watchtower.nbt", import.meta.url));
const nbt = NbtFile.read(new Uint8Array(raw));
const structure = Structure.fromNbt(nbt.root);
const [sx, sy, sz] = structure.getSize();

// Build a 3D grid of material names and greedily merge into cuboids
const grid: (string | null)[][][] = Array.from({ length: sy }, () =>
  Array.from({ length: sz }, () => Array.from({ length: sx }, () => null)),
);
for (const b of structure.getBlocks()) {
  const mat = b.state.getName().path.replace(/_/g, " ");
  if (mat === "air") continue;
  const [x, y, z] = b.pos;
  grid[y]![z]![x] = mat;
}

const visited = Array.from({ length: sy }, () =>
  Array.from({ length: sz }, () => Array.from({ length: sx }, () => false)),
);
const boxes: {
  mat: string;
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
}[] = [];

for (let y = 0; y < sy; y++) {
  for (let z = 0; z < sz; z++) {
    for (let x = 0; x < sx; x++) {
      const mat = grid[y]![z]![x];
      if (!mat || visited[y]![z]![x]) continue;
      let x2 = x;
      while (x2 + 1 < sx && !visited[y]![z]![x2 + 1] && grid[y]![z]![x2 + 1] === mat) x2++;
      let z2 = z;
      outerZ: while (z2 + 1 < sz) {
        for (let ix = x; ix <= x2; ix++) {
          if (visited[y]![z2 + 1]![ix] || grid[y]![z2 + 1]![ix] !== mat) break outerZ;
        }
        z2++;
      }
      let y2 = y;
      outerY: while (y2 + 1 < sy) {
        for (let iz = z; iz <= z2; iz++) {
          for (let ix = x; ix <= x2; ix++) {
            if (visited[y2 + 1]![iz]![ix] || grid[y2 + 1]![iz]![ix] !== mat) break outerY;
          }
        }
        y2++;
      }
      for (let iy = y; iy <= y2; iy++)
        for (let iz = z; iz <= z2; iz++)
          for (let ix = x; ix <= x2; ix++) visited[iy]![iz]![ix] = true;
      boxes.push({ mat, x1: x, y1: y, z1: z, x2, y2, z2 });
    }
  }
}

const o = localVar("o");
const stmts: Stmt[] = [
  set(o, offsetLocation(locationOf(player()), 2, 0, 2)),
  ...boxes.map((b) =>
    paint(
      cuboid(offsetLocation(o, b.x1, b.y1, b.z1), offsetLocation(o, b.x2, b.y2, b.z2)),
      uniformFill(item(b.mat)),
    ),
  ),
  send(player(), `Watchtower built (${boxes.length} cuboids)`),
];

export const structureDeepslateScript: Script = script(command("watchtower", null, stmts));
```

制約：

- 読むのはブロックの素材名（`b.state.getName().path`）だけです。
  `uniformFill` の `paint` はブロック状態を持たないので、階段の向きや
  ハーフブロックの上下といった状態は失われ、素材だけが残ります。
- エンティティ、チェストの中身、看板の文字は読みません。レシピが
  歩くのは `structure.getBlocks()` だけです。
- 空気の位置はペイントされません。ストラクチャーの空気のある場所に
  既にあるブロックはそのまま残ります。正確なコピーが欲しい場合は
  先にエリアを空にしてください。
- `deepslate` が読むのはバニラのストラクチャー `.nbt` です。
  `.schem` / `.litematic` には先に変換が必要です（「その他の候補」
  を参照）。

### 3. シード付きダンジョン — `rot-js`

Minecraft で得られるもの：`/dungeon` は実行プレイヤーの位置に
28x28x5 のダンジョン（レシピではシード 42）をペイントします。石レンガ
の外殻を 1 つ、生成された各部屋には床と空洞を、通路には刳り抜きを
それぞれ入れます。

```sh
pnpm add rot-js
```

実行系：**エンジン専用**（`paint`）。

```ts
import * as ROT from "rot-js";
import {
  command,
  cuboid,
  item,
  localVar,
  locationOf,
  offsetLocation,
  paint,
  player,
  script,
  send,
  set,
  uniformFill,
} from "skript-ts";
import type { Script, Stmt } from "skript-ts";

const W = 28;
const H = 28;
ROT.RNG.setSeed(42);
const digger = new ROT.Map.Digger(W, H, {
  roomWidth: [4, 7],
  roomHeight: [4, 7],
  dugPercentage: 0.35,
});
digger.create();

const o = localVar("o");
const stmts: Stmt[] = [
  set(o, offsetLocation(locationOf(player()), 2, 0, 2)),
  // 1. Solid outer shell (single bulk operation)
  paint(
    cuboid(offsetLocation(o, 0, 0, 0), offsetLocation(o, W - 1, 4, H - 1)),
    uniformFill(item("stone bricks")),
  ),
];

// 2. Carve each generated room as one cuboid (floor + 3-block air interior)
for (const room of digger.getRooms()) {
  const x1 = room.getLeft();
  const z1 = room.getTop();
  const x2 = room.getRight();
  const z2 = room.getBottom();
  stmts.push(
    paint(
      cuboid(offsetLocation(o, x1, 0, z1), offsetLocation(o, x2, 0, z2)),
      uniformFill(item("oak planks")),
    ),
    paint(
      cuboid(offsetLocation(o, x1, 1, z1), offsetLocation(o, x2, 3, z2)),
      uniformFill(item("air")),
    ),
  );
}

// 3. Carve each corridor as one cuboid
for (const cor of digger.getCorridors()) {
  stmts.push(
    paint(
      cuboid(
        offsetLocation(o, cor._startX, 1, cor._startY),
        offsetLocation(o, cor._endX, 3, cor._endY),
      ),
      uniformFill(item("air")),
    ),
  );
}

stmts.push(
  send(
    player(),
    `Dungeon built (${digger.getRooms().length} rooms, ${digger.getCorridors().length} corridors)`,
  ),
);

export const dungeonRotScript: Script = script(command("dungeon", null, stmts));
```

制約：

- 部屋は矩形としてペイントされ、各通路は両端点
  （`_startX`、`_startY`、`_endX`、`_endY`）が張る矩形として刳り
  抜かれます。曲がった通路をセルごとに辿ることはしません。
- `ROT.RNG` はグローバル状態です。レシピは生成の直前にシードするので、
  同じビルドで先に import された他のファイルに結果が依存しません。

### 4. SVG パスからの形状 — `svg-path-properties` + `gl-matrix`

Minecraft で得られるもの：`/svgstar` は実行プレイヤーの周りに傾けた
3D の星をパーティクルで表示します。`/svgframe` は同じ星の輪郭を
金ブロックで描きます（`blockLine` のペイント）。

```sh
pnpm add svg-path-properties gl-matrix
```

実行系：**エンジン専用**（`spawnParticles` と `paint` はエンジン
ビルトイン）。

```ts
import { mat4, vec3 } from "gl-matrix";
import { svgPathProperties } from "svg-path-properties";
import {
  blockLine,
  command,
  item,
  localVar,
  locationOf,
  offsetLocation,
  paint,
  player,
  script,
  send,
  set,
  spawnParticles,
  uniformFill,
} from "skript-ts";
import type { Script, Stmt } from "skript-ts";

// 5-pointed star in SVG coordinates (centered around 0,0, radius ~3)
const starSvg =
  "M 0 -3 L 0.7 -1 L 2.85 -0.93 L 1.15 0.37 L 1.76 2.43 L 0 1.2 L -1.76 2.43 L -1.15 0.37 L -2.85 -0.93 L -0.7 -1 Z";

const props = new svgPathProperties(starSvg);
const totalLen = props.getTotalLength();

// Tilt the 2D star in 3D space at build time using gl-matrix
const rot = mat4.create();
mat4.rotateX(rot, rot, Math.PI / 6);
mat4.rotateY(rot, rot, Math.PI / 4);

const origin = localVar("o");

// 傾けた星をオフセットにサンプルし、すべてを `spawnParticles` の
// 1文で出します（エンジンは中心を1回だけ評価し、点ごとにスポーン呼び出しを1回します）。
const starPoints: [number, number, number][] = [];
const samples = 30;
for (let i = 0; i < samples; i++) {
  const pt = props.getPointAtLength((totalLen * i) / samples);
  const v = vec3.fromValues(pt.x, -pt.y, 0);
  vec3.transformMat4(v, v, rot);
  starPoints.push([
    Math.round(v[0] * 100) / 100,
    Math.round(v[1] * 100) / 100,
    Math.round(v[2] * 100) / 100,
  ]);
}
const particleStmts: Stmt[] = [
  set(origin, offsetLocation(locationOf(player()), 0, 2.5, 0)),
  spawnParticles("END_ROD", origin, starPoints),
  send(player(), "3D SVG star spawned!"),
];

// Compact block-outline version: 10 vertices -> 10 blockLine paint calls
const vertices = Array.from({ length: 10 }, (_, i) => {
  const pt = props.getPointAtLength((totalLen * i) / 10);
  return [Math.round(pt.x * 2), Math.round(-pt.y * 2)] as const;
});
const frameStmts: Stmt[] = [set(origin, offsetLocation(locationOf(player()), 0, 4, 0))];
for (let i = 0; i < vertices.length; i++) {
  const a = vertices[i]!;
  const b = vertices[(i + 1) % vertices.length]!;
  frameStmts.push(
    paint(
      blockLine(offsetLocation(origin, a[0], a[1], 0), offsetLocation(origin, b[0], b[1], 0)),
      uniformFill(item("gold block")),
    ),
  );
}

export const particlesSvgScript: Script = script(
  command("svgstar", null, particleStmts),
  command("svgframe", null, frameStmts),
);
```

制約：

- サンプルした 30 点はすべて `spawnParticles` の1文に乗りますが、
  各点は `[x, y, z]` としてファイルに焼き込まれるため、ファイルは
  点数に比例して増えます（実測で1点あたり IR 約157バイト。10000点を超えると
  ビルド時に警告します）。実行時のコストは1ティックに点ごとのスポーン呼び出しを
  1回ずつで、1ティック1000粒を超えると builder が警告します。ブロック枠があるのは
  そのためで、辺 1 本が `paint` 1 文になります。
- パーティクルの星は `gl-matrix` でビルド時に傾けられ、枠は 2 倍に
  拡大した平面の輪郭です。どちらも静的で、実行時にアニメーション
  するものではありません。

### 5. PNG からのピクセルアート — `fast-png` + `culori`

Minecraft で得られるもの：`/heartart` は `data/heart.png` を、実行
プレイヤーの位置にワールド軸の固定オフセット (2, 1, 0) を足した場所
から +X 方向へ、立てた絵としてペイントします（プレイヤーの向きには
依存しません）。各ピクセルは色距離で最も近い
パレットのブロックに写像されます。同じビルドで、変換結果のプレビュー
を `data/heart-preview.png` にも書き出すので、サーバーを起動せずに
確認できます。対象は、ビルドしたい大きさにリサイズした任意の
小さい 8bit RGB/RGBA PNG に置き換えられます。

```sh
pnpm add fast-png culori
pnpm add -D @types/culori
```

実行系：**エンジン専用**（`paint`）。

```ts
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { differenceEuclidean, parse } from "culori";
import { decode, encode } from "fast-png";
import {
  command,
  cuboid,
  item,
  localVar,
  locationOf,
  offsetLocation,
  paint,
  player,
  script,
  send,
  set,
  uniformFill,
} from "skript-ts";
import type { Script, Stmt } from "skript-ts";

const PALETTE = [
  { block: "red concrete", rgb: [142, 33, 33] as const },
  { block: "pink concrete", rgb: [213, 101, 143] as const },
  { block: "white concrete", rgb: [207, 213, 214] as const },
  { block: "black concrete", rgb: [8, 10, 15] as const },
  { block: "gold block", rgb: [246, 208, 61] as const },
].map((p) => ({
  ...p,
  color: parse(`rgb(${p.rgb[0]}, ${p.rgb[1]}, ${p.rgb[2]})`)!,
}));

const distOklab = differenceEuclidean("oklab");

const png = decode(readFileSync(new URL("../data/heart.png", import.meta.url)));
const previewData = new Uint8Array(png.width * png.height * 4);
const rows: (string | null)[][] = [];

for (let y = 0; y < png.height; y++) {
  const row: (string | null)[] = [];
  for (let x = 0; x < png.width; x++) {
    const idx = (y * png.width + x) * png.channels;
    const r = png.data[idx]!;
    const g = png.data[idx + 1]!;
    const b = png.data[idx + 2]!;
    const a = png.channels === 4 ? png.data[idx + 3]! : 255;
    if (a < 128) {
      row.push(null);
      continue;
    }
    const c = parse(`rgb(${r}, ${g}, ${b})`)!;
    let best = PALETTE[0]!;
    let bestD = Infinity;
    for (const p of PALETTE) {
      const d = distOklab(c, p.color);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    row.push(best.block);
    const pIdx = (y * png.width + x) * 4;
    previewData[pIdx] = best.rgb[0];
    previewData[pIdx + 1] = best.rgb[1];
    previewData[pIdx + 2] = best.rgb[2];
    previewData[pIdx + 3] = 255;
  }
  rows.push(row);
}

// Write a quantized preview PNG at build time
writeFileSync(
  fileURLToPath(new URL("../data/heart-preview.png", import.meta.url)),
  encode({ width: png.width, height: png.height, data: previewData, depth: 8, channels: 4 }),
);

// Merge horizontal runs into cuboids
const o = localVar("o");
const stmts: Stmt[] = [set(o, offsetLocation(locationOf(player()), 2, 1, 0))];
for (let y = 0; y < png.height; y++) {
  const row = rows[y]!;
  const worldY = png.height - 1 - y;
  let x = 0;
  while (x < png.width) {
    const mat = row[x];
    if (!mat) {
      x++;
      continue;
    }
    let xEnd = x;
    while (xEnd + 1 < png.width && row[xEnd + 1] === mat) xEnd++;
    stmts.push(
      paint(
        cuboid(offsetLocation(o, x, worldY, 0), offsetLocation(o, xEnd, worldY, 0)),
        uniformFill(item(mat)),
      ),
    );
    x = xEnd + 1;
  }
}
stmts.push(send(player(), "Heart pixel art built!"));

export const pixelArtScript: Script = script(command("heartart", null, stmts));
```

制約：

- `culori` 自体は型を持たないので、型は `@types/culori` が提供します。
- パレットはレシピに列挙した 5 色だけです。色を増やしたい場合は
  配列に足してください。アルファが 128 未満のピクセルはスキップ
  されます。
- 8bit の RGB/RGBA PNG を前提とします。レシピはピクセルバイトを
  RGB(A) として読むので、パレット／グレースケール／16bit の PNG は
  先に変換してください。
- `fast-png` にはリサイズ機能がありません。画像 1 ピクセルが
  ブロック 1 個になります。大きな画像は事前に縮小してください
  （候補の `jimp` など）。
- 同じブロックの横方向の連続は 1 つの直方体ペイントに結合されます。
  プレビュー PNG は毎ビルド上書きされます。

### 6. コード進行とスケールを曲として — `tonal`

Minecraft で得られるもの：`/chordsong` はあなた本人だけに曲を
演奏します。C メジャーの進行（Cmaj7、Am7、Dm7、G7）をハープの
コードとベースのルート音で1小節ずつ鳴らし、続いて C メジャー
スケールをハープで演奏します。`/chordstop` で自分の再生を
止めます。

```sh
pnpm add tonal
```

実行系：**Skript + エンジン**（曲はコア機能で、`defineSong` は
音量とピッチつきの `playSound` 文を組み立てます）。

```ts
import { Chord as TonalChord, Note, Progression, Scale } from "tonal";
import { chord, command, defineSong, noteBlock, player, script, sequence } from "skript-ts";
import type { NoteName, Script } from "skript-ts";

const progression = Progression.fromRomanNumerals("C", ["Imaj7", "vi7", "ii7", "V7"]);
const chordNotes: NoteName[][] = progression.map((sym) =>
  TonalChord.get(sym).notes.map((n) => `${n}4` as NoteName),
);
// Bass roots: each tonic moved into the bass range (F#1-F#3).
const roots = progression.map((sym) => {
  let midi = Note.midi(`${TonalChord.get(sym).tonic ?? "C"}3`) ?? 48;
  while (midi > 53) midi -= 12;
  while (midi < 42) midi += 12;
  return midi;
});
const scale: NoteName[] = Scale.get("C major").notes.map((n) => `${n}4` as NoteName);

const song = defineSong("chords", {
  bpm: 120,
  tracks: [
    {
      instrument: noteBlock("harp"),
      part: [
        sequence(
          chordNotes.map((notes) => chord(...notes)),
          "1m",
        ),
        sequence(scale, "4n", { start: "4m" }),
      ],
    },
    {
      instrument: noteBlock("bass"),
      volume: 0.8,
      part: sequence(roots, "1m"),
    },
  ],
});

export const musicTonalScript: Script = script(
  ...song.defs,
  command("chordsong", null, [song.play({ to: player() })]),
  command("chordstop", null, [song.stop({ to: player() })]),
);
```

制約：

- コードとスケールの音はオクターブ 4 で取ります（各ピッチクラスに
  `4` を付けます）。そのためコード音は根音位置の積み方にはなって
  いません。ベースのルート音は代わりにベース楽器の音域へ移して
  います。
- ノートブロック楽器はそれぞれ2オクターブだけをカバーし、その
  範囲も楽器ごとに違います（ハープは F#3-F#5、ベースは F#1-F#3。
  [音と音楽](reference/audio.ja.md) を参照）。楽器の範囲外の音は
  ビルド時エラーになり、別オクターブへ移されることはありません。
- tonal の音名は通常の文字列なので、型が必要な場所では
  `NoteName` へキャストしています。

### 7. Note Block Studio の楽曲 — `@nbsjs/core`

Minecraft で得られるもの：`/fanfare` は `data/fanfare.nbs` を
あなた本人だけに演奏します。楽曲の楽器ごとに1トラック作ります。
`/fanfarestop` で自分の再生を止めます。自分の曲は、Note Block
Studio（OpenNBS）で `.nbs` としてエクスポートし、`data/` に
置いてください。
変換：ノートの時刻は `tick / getTempo()` 秒です。NBS の鍵盤番号は
0-87 で、0 が A0 です。したがって鍵盤 45 が中心（F#4。MIDI 番号は
鍵盤 + 21、ピッチは1）になります。各ノートは、その楽器自身の
基準音から (鍵盤 - 45) 半音ずらされます。これは実物のノート
ブロックがそのクリックで与えるピッチ係数（`2^((鍵盤 - 45) / 12)`）
と同じものです。ノートの強さ（音量）は、そのノート自身の velocity に
レイヤーの音量を掛けたものになります。

```sh
pnpm add @nbsjs/core
```

実行系：**Skript + エンジン**。

```ts
import { readFileSync } from "node:fs";
import { fromArrayBuffer } from "@nbsjs/core";
import { command, defineSong, noteBlock, part, player, script } from "skript-ts";
import type { NoteBlockName, PartEvent, Script, Track } from "skript-ts";

// NBS instrument index -> noteBlock() name, in index order (0-15).
const INSTRUMENTS: readonly NoteBlockName[] = [
  "harp",
  "bass",
  "basedrum",
  "snare",
  "hat",
  "guitar",
  "flute",
  "bell",
  "chime",
  "xylophone",
  "iron_xylophone",
  "cow_bell",
  "didgeridoo",
  "bit",
  "banjo",
  "pling",
];
// Each instrument's base note (pitch 1) as a MIDI number:
// harp F#4 = 66, bass F#2 = 42, guitar F#3 = 54, flute F#5 = 78, bell F#6 = 90, ...
const BASE_MIDI: readonly number[] = [
  66, 42, 66, 66, 66, 54, 78, 90, 90, 90, 66, 78, 42, 66, 66, 66,
];

const buf = readFileSync(new URL("../data/fanfare.nbs", import.meta.url));
const song = fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const tempo = song.getTempo();
if (!(tempo > 0)) {
  throw new RangeError(`fanfare.nbs: tempo must be more than 0, got ${String(tempo)}`);
}

const eventsByInstrument = new Map<number, PartEvent[]>();
let skipped = 0;
for (const layer of song.layers.all) {
  const layerVolume = (layer.volume ?? 100) / 100;
  for (const [tickText, note] of Object.entries(layer.notes.all)) {
    const base = BASE_MIDI[note.instrument];
    const key = note.key;
    if (base === undefined || key === undefined || key < 33 || key > 57) {
      skipped++;
      continue;
    }
    const velocity = Math.min(1, Math.max(0, ((note.velocity ?? 100) / 100) * layerVolume));
    // NBS key 45 is the centre (F#4, pitch 1); shift from the
    // instrument's own base note by (key - 45) semitones.
    const event: PartEvent = {
      time: Number(tickText) / tempo,
      note: base + key - 45,
      velocity,
    };
    const list = eventsByInstrument.get(note.instrument) ?? [];
    list.push(event);
    eventsByInstrument.set(note.instrument, list);
  }
}
if (skipped > 0) {
  console.warn(
    `fanfare.nbs: skipped ${String(skipped)} note(s) (instrument 16 or above, or key outside 33-57)`,
  );
}

const tracks: Track[] = [];
INSTRUMENTS.forEach((name, index) => {
  const events = eventsByInstrument.get(index);
  if (events !== undefined && events.length > 0) {
    tracks.push({ instrument: noteBlock(name), part: part(events) });
  }
});

const fanfare = defineSong("fanfare", { tracks });
export const musicNbsScript: Script = script(
  ...fanfare.defs,
  command("fanfare", null, [fanfare.play({ to: player() })]),
  command("fanfarestop", null, [fanfare.stop({ to: player() })]),
);
```

制約：

- 鍵盤 33-57（ノートブロックの2オクターブ範囲）の外にある音は、
  ビルド時警告で数を数えながらスキップされます。クランプされたり
  別オクターブへ移されたりはしません。
- 楽器 16 以上も同じくスキップされます。これらはカスタム楽器で、
  `noteBlock()` に対応する名前がない新しい銅のトランペットも
  含まれます。
- ビルトイン楽器数が16未満の時代に保存されたファイル（古い形式
  バージョン）では、カスタム楽器がより小さい番号から始まりますが、
  `@nbsjs/core` では区別できません。その場合はカスタム楽器の
  ノートが同じ番号のバニラ楽器として鳴ります。現行の Note Block
  Studio で保存し直してください。
- 微調整ピッチ（セント単位のデチューン）とパンは無視されます。
- 曲の途中のテンポ変更は無視され、曲全体が最初のテンポで
  演奏されます。Note Block Studio の Tempo Changer はカスタム
  楽器として保存されるため、ビルド時の警告ではスキップした音の
  1つとして数えられるだけです。
- 各ノートはゲームのティック（50 ms）に丸められるので、最大 25 ms
  ずれます。ずれの大きさはビルド時に `fanfare.timing` でわかります。
- 曲は 1 ノートにつき 1 文以上になります。数千ノートの曲は大きな
  スクリプトになるので、短くするか分けてください。
- 再生可能なノートが1つもない曲はビルドに失敗します
  （`defineSong` にはノートが少なくとも1つ必要です）。テンポが
  0 の場合も失敗します。

### 8. パーティクルの曲線 — `three`

Minecraft で得られるもの: `/ribbons` は実行するプレイヤーの周りの
4つの制御点を通る滑らかなリボンを `END_ROD` パーティクルで描きます。
`/ribbonsin` は同じリボンをアニメーションで流します —
少しずつ描かれながら回転し、ダストの色がオレンジからピンクへ移ります。

```sh
pnpm add -D three @types/three
```

実行系: **エンジン専用**（`spawnParticle` はエンジンのビルトインです）。
`three` のコードがサーバーに届くことはありません。曲線はビルド時に
サンプルされ、中心からの固定オフセットだけが文に焼かれます
（[パーティクルと花火](reference/particles.ja.md)）。

```ts
import { CatmullRomCurve3, Vector3 } from "three";
import {
  animateParticles,
  broadcast,
  command,
  locationOf,
  particleShape,
  player,
  script,
  str,
} from "skript-ts";
import type { Script } from "skript-ts";

// three.js の Curve<Vector3> は skript-ts の構造的な CurveLike を
// そのまま満たします: getPoint(t) は数値の x/y/z を持つ点を返します。
const ribbon = new CatmullRomCurve3([
  new Vector3(-3, 0, 0),
  new Vector3(-1, 1.5, 1),
  new Vector3(1, 0.5, -1),
  new Vector3(3, 1, 0),
]);

export const particlesThreeScript: Script = script(
  command("ribbons", null, [
    ...particleShape("END_ROD", locationOf(player()), ribbon, { points: 40 }),
    broadcast(str("ribbon spawned")),
  ]),
  command("ribbonsin", null, [
    ...animateParticles("DUST", locationOf(player()), ribbon, {
      points: 40,
      frames: 16,
      intervalTicks: 2,
      rotate: Math.PI / 16,
      reveal: true,
      color: (_along, t) => (t < 0.5 ? "#FF8800" : "#FF0088"),
      size: 1.5,
    }),
    broadcast(str("ribbon done")),
  ]),
);
```

制限:

- 読むのは `getPoint(t)` だけです。曲線の長さ
  （`getLength()`、弧長パラメータ化）は使わないので、曲線がきつく
  曲がる所では点が密になり、直線部はまばらになります —
  リボンが点々に見える場合は `points` を増やしてください。
- フレームごとに1文です（エンジン側では中でも点ごとにスポーン呼び出しを1回します）。
  `/ribbonsin` は少しずつ描く（`reveal`）ため、総数は 40 × 16 の約半分になります。
  1ティックあたり 1000 粒、または焼き込まれる点が 10000 を超えると、
  builder がビルド時に警告します。
- `three` はあなたのプロジェクトの devDependency で、曲線クラスだけです。
  レンダラーを import すると、ビルドにはない DOM が必要になります
  （下記の落とし穴を参照）。

## その他の候補

「試した」は、このページの元になった調査の時点で実際にインストール
してスクリプトにビルドできたものです（`three` については下記の注記
を参照）。「試していない」は npm レジストリ／ドキュメントだけを
確認したものです。

### 試した

| パッケージ                                | ビルド時の用途                                                             |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| `simplex-noise`                           | シード付き地形の高さマップ（16x16 の島を生成して確認）。                   |
| `pure-rand`                               | シード付き乱数生成器。下の import の落とし穴を参照。                       |
| `graphology` + `graphology-shortest-path` | ビルド時の到達可能性チェックと最短道路の計算。                             |
| `nbtify`                                  | 軽量な NBT 読み込み（`read` は async。トップレベル `await` が使えます）。  |
| `opentype.js`                             | フォントのグリフを SVG パスに変換——`parse()` のみ。下の落とし穴を参照。    |
| `fast-check`                              | 自分のジェネレータに対する性質テスト（ドロップ表ビルダーのテストに使用）。 |
| `csv-parse`                               | CSV 表をビルド時データとして読む。YAML レシピと同型。                      |
| `three`                                   | カーブ系クラスだけ（下の注記を参照）。                                     |

カーブ系クラス（`CatmullRomCurve3`、`*BezierCurve3`）は、DOM の無い
素の Node で import も計算もできます。3D 曲線には `three` を使って
ください。上の SVG レシピが `gl-matrix` を使うのは、2D のパスには
それで十分だからです。

### 試していない

| パッケージ                | 想定するビルド時の用途                                       |
| ------------------------- | ------------------------------------------------------------ |
| `open-simplex-noise`      | 新しい simplex ノイズ実装。地形生成用。                      |
| `@xmcl/schematic`         | `.schem` / `.litematic` / ストラクチャーファイルの読み込み。 |
| `@taku128/java-schematic` | `.schem` / `.litematic` を Java ストラクチャー NBT へ変換。  |
| `@thi.ng/geom`            | 曲線／SVG の幾何ヘルパーと、レイアウトの SVG プレビュー。    |
| `d3-delaunay`             | 街区・島の配置のためのボロノイ分割。                         |
| `colord`                  | 型同梱の色マッチング（`culori` の代替）。                    |
| `jimp`                    | ピクセルアート化の前の純 JS リサイズ／形式変換。             |
| `midi-file`               | 依存ゼロの低レベル MIDI パーサ。                             |
| `read-excel-file`         | ビルド時の `.xlsx` 読み込み（npm の `xlsx` の安全な代替）。  |
| `valibot`、`smol-toml`    | スキーマ検証／TOML 設定をデータソースとして。                |

## 回避リストと import の落とし穴

避けるもの：

- **`tone`** — Web Audio API（`standardized-audio-context`）前提で、
  音声デバイスも DOM もない素の Node ビルドでは動けません。理論面は
  `tonal` を使ってください。
- **`@strudel/mini`** — npm レジストリ上 AGPL-3.0-or-later です。
  これを使って作ったものを配布する場合、そのコピーレフト義務が
  あなたに及びます。先にライセンスを確認してください。skript-ts
  リポジトリ自体はこれを受け入れません。
- **`minecraft-data`** — 展開後で約 530 MB（npm の
  `dist.unpackedSize`）あり、多くの Minecraft バージョン分のデータを
  同梱しています。skript-ts はビルド時に Paper 1.21.11 の素材名で
  アイテム名を検査します（`item()` の綴り違いの近似はビルド失敗、
  その他の未知の名前は警告のみ）ので、通常は残りまで必要ありません。
- **npm の `xlsx`** — 最新の npm リリース（0.18.5）は 2022 年 3 月の
  もので、そこで凍結されています。CSV には `csv-parse`、表計算には
  `read-excel-file` を使ってください。
- **ライセンス項目のないパッケージ** — 例えば `pathfinding`、
  `noisejs`、`delta-e` は npm 上で `license` を公開していません。
  ライセンスがなければ再配布の許可がないので、使用不可と扱って
  ください。

実際に観測した import の落とし穴（Node 24、現行バージョン）：

- **`minimessage-js`** は `"type": "module"` を宣言しながら `main` が
  CommonJS バンドルを指し、`exports` マップもありません。そのため
  名前付き import（`import { MiniMessage } from "minimessage-js"`）は
  ビルド時に `SyntaxError` になります。
- **`@tonejs/midi`** — 名前付き import（`import { Midi } ...`）も
  同じく失敗します。エントリが CommonJS だからです。動く形は
  デフォルト import の後にそこからオブジェクトを取り出す形です。
- **`opentype.js`** — v2 では `loadSync()` が非推奨警告を出して
  `undefined` を返しますが、`@types/opentype.js` は古い API のまま
  なので型チェッカは警告しません。代わりに `readFileSync(...)` から
  切り出したバッファを `parse()` に渡してください。
- **`fast-check`** v5 はデフォルト export を廃止しました。
  `import * as fc from "fast-check"` を使ってください。
- **`pure-rand`** v8 にはルート export がありません。
  `pure-rand/generator/xoroshiro128plus` のようなサブパスから
  import し、`uniformFloat64(rng)` は直接 `number` を返します。
- **`culori`** は型同梱していないので、`@types/culori` を足して
  ください（ピクセルアートのレシピ参照）。

## 出力を小さく保つ

生成されるスクリプトの大きさは出される文の数で決まります。上の
レシピに共通する習慣は、**ブロックを `paint()` 用の形状に結合し、
ブロックごとに 1 文にしないこと** です。

- 同じ素材の隣り合うブロックは 1 つの `cuboid(...)` になり
  （`deepslate` レシピの貪欲な結合、ピクセルアートレシピの横方向
  ラン結合）、部屋や通路は 1 つの直方体に（`rot-js` レシピ）、輪郭の
  辺 1 本は 1 つの `blockLine(...)` になります（SVG の枠）。
  形状については [ワールドペイント](reference/paint.ja.md) を参照してください。
- `paint` は領域全体を 1 回のエンジン操作で書くので、100 ブロックが
  1 つの直方体に入れば文は 100 文ではなく 1 文です。
- パーティクルは1点違います。エンジン側のスポーン呼び出しは点ごとに1回ですが、
  スクリプト側はフレームごとに `spawnParticles` の1文（中心はフレームごとに1回評価）で
  持てるので、サンプル数を抑えるのはティック負荷のためであり、ファイルサイズのためではありません。
  曲線全体をサンプリングせず、サンプル数を抑えてください
  （レシピでは 30 点）。

スクリプトはビルド時に動くので、この結合はすべてあなたのマシン上で
行われます。サーバーに届くのは結果の数文だけです。
