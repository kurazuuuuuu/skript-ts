# パーティクルと花火（エンジン専用）

[対応サブセット](../reference.ja.md)の一部です。

Bukkit API 上でそのまま実行される、結果を返さない視覚効果です。
実際の Skript 2.17.1 にはネイティブのパーティクル／花火の効果が
**ありません**（probe 済み: `show 10 of flame at ...`、`draw ...`、
`launch firework at ...` はすべて parse error です）。そのため両方の文は
アドオンスライスと同じく**エンジン専用**のビルトインです。emitter は
これらの kind を投げ、使うスクリプトは IR だけにデプロイされ、
Skript モードではスキップされます。どちらの文にも結果はなく、
スクリプトを失敗させることもありません。下記の失敗モードはすべて
エンジン側で警告付きの no-op か、スキップされるオプションです。

| TS builder                                         | 効果                                                          |
| -------------------------------------------------- | ------------------------------------------------------------- |
| `spawnParticle(particle, location, count?, opts?)` | 位置に `world.spawnParticle(...)`（既定の count は 1）        |
| `launchFirework(location, options?)`               | 位置に花火をスポーンし、1つのエフェクトを付ける               |
| `particleShape(particle, center, shape, options?)` | 曲線のサンプル点ごとに `spawnParticle` を1文（後述）          |
| `animateParticles(particle, center, shape, opts)`  | 形状のフレーム列。wait で間隔を空け、回転・拡大・少しずつ描く |

- **パーティクル名の契約**: `particle` は Bukkit の `Particle` 列挙体の名前を
  そのまま（大文字スネークケースの文字列）指定します — `"FLAME"`、
  `"HEART"`、`"CRIT_PORTAL"` などです。builder が検証するのは**形**だけです
  （大文字スネークケースでなければ `RangeError`）。列挙体への所属は
  サーバーのバージョンに依存する事実なので、エンジンは名前をガードの中で
  `Particle.valueOf` で解決します。形は合っているがサーバーの知らない名前は
  警告を出して何もしません — スクリプトを落とすことは決してありません。
  `count` が 0 以下でも同様に no-op です。位置には位置値の式なら何でも
  使えます（位置、ブロック、エンティティ — エンジンの通常の位置への変換）。
- **ダストの色と大きさ**: `spawnParticle("DUST", loc, count,
  { dust: { color: "#RRGGBB", size? } })` は Bukkit の
  `Particle.DustOptions` 付きでスポーンします（色はビルド時に検証され、
  壊れた16進文字列や負・非有限の大きさは `RangeError` です）。
  すべての `"DUST"` スポーンはエンジン側でダストオプション付きで
  出されます — Paper はデータなしの DUST スポーンを拒否します
  （サンドボックスで probe 済み: `missing required data class
  Particle$DustOptions`）。そのため色がなければ白、大きさがなければ
  1 が既定になり、`dust` オプションの有無にかかわらず効きます。
  ダストのオプションは `DUST` 以外のパーティクル名では無視されます。
- **花火のオプション**（すべて builder レベルのリテラルで、ビルド時に
  検証されます — 壊れた形は `RangeError` です）:
  - `power?: number` — 飛行パワー。既定は 1 で、エンジン側で >= 0 に
    クランプされます（Bukkit の最大値 255 も同様です）。
  - `colors?: readonly string[]` — エフェクトの色を `"#RRGGBB"` の
    16進文字列で指定します。エンジン側では解釈できない色はスキップされ、
    色が1つも残らない（あるいは何も指定されない）場合は白が既定になります。
  - `type?: "BALL" | "BALL_LARGE" | "BURST" |
    "CREEPER" | "STAR"` — `FireworkEffect.Type` の名前。既定は `"BALL"` です。
  - `flicker?: boolean`、`trail?: boolean` — エフェクトのフラグ。既定は false です。

### 曲線からの形状（ビルド時）

`particleShape` と `animateParticles` は曲線を `spawnParticle` の文に
変えます。すべて**ビルド時**に計算されます（[音と音楽](audio.ja.md) の
ソングのスケジューリングと同じ考え方です）。曲線は Node でサンプルされ、
サンプルされた各点が「中心の式 + 固定オフセット
（`offsetLocation(center, x, y, z)`）」にパーティクルを置く1文になります。
中心は実行時の式のまま — プレイヤーや位置変数 — です。形はそれに追随し、
曲線の計算がサーバーで走ることはありません。

形状には次のいずれかが使えます。

- **曲線**: 数値の `x`/`y`/`z` を持つ点を返す `getPoint(t)` を持つもの —
  構造的な型 `CurveLike` です。`three` パッケージの曲線クラス
  （`CatmullRomCurve3`、`CubicBezierCurve3` など）は、自分のプロジェクトに
  `three` をインストールすればそのまま満たします（skript-ts 自体は
  `three` に依存しません。曲線クラスは DOM なしの Node で計算できます —
  [ライブラリ](../libraries.ja.md) を参照）。サンプリングではまずターゲットなしで
  `getPoint(t)` を呼びます。three.js の曲線は素のターゲットオブジェクトに
  メソッドを呼んで埋めるため、plain なオブジェクトを渡すと壊れるからです。
  ターゲットが必要で有限の点を返さない曲線だけ、最小のターゲットで再試行します。
- **関数**: 独自の `(t) => ({ x, y, z })`（`t` は曲線上の 0 から 1）。
- **点列**: できあがった点のリスト（`fibonacciSphere(...)`）をそのまま使えます。

プリセットはすべて原点中心の `CurveLike` です:
`circleCurve(radius, { y? })`（水平な円）、
`spiralCurve(radius, height, turns)`、`lineCurve(from, to)`、
`bezierCurve(...controlPoints)`（de Casteljau 方式。2点は直線、4点は
3次ベジェ）、`catmullRomCurve(points)`（すべての点を通ります）、
そして点列を返す `fibonacciSphere(radius, points)`（球面上の点）です。
点そのものが欲しい場合は `sampleCurve(curve, points, { closed? })` も
公開されています。壊れた形状（負の半径、非有限の座標、有限の点を返さない
曲線など）はビルド時に `RangeError` で失敗します。

`particleShape(particle, center, shape, options?)` は点ごとに1文を返します。
ボディにスプライスして使います。

```ts
command("ring", null, [
  ...particleShape("FLAME", locationOf(player()), circleCurve(2), {
    points: 24,
    closed: true, // 円: 最初の点を最後に重複させない
  }),
]);
```

オプション（すべてビルド時に評価されます）:

| オプション                        | 意味                                                                    |
| --------------------------------- | ----------------------------------------------------------------------- |
| `points?: number`                 | 曲線に沿ったサンプル数（既定 32。点列では無視されます）                 |
| `count?: number`                  | 各点でスポーンする粒数（既定 1）                                        |
| `closed?: boolean`                | 曲線が閉じています。`i/(points-1)` ではなく `i/points` でサンプルします |
| `color?: string \| (t) => string` | ダストの色（`DUST` のみ）。曲線上の位置 `t` の関数でも指定できます      |
| `size?: number \| (t) => number`  | ダストの大きさ（`DUST` のみ）。色がない場合は白のダストになります       |

`DUST` 以外のパーティクルに `color`/`size` を指定すると、ビルド時に1回だけ
警告して捨てられます。各点はエンジン側で1回の `world.spawnParticle`
呼び出しなので、粒の総数は `points × count`（下記の `frames` との掛け算）です。
1000 を超えるとビルド時に総数を報せる警告が出ます（エラーではありません）。

### 形状のアニメーション

`animateParticles(particle, center, shape, options)` は形状の `frames`
フレームを返します。ビルド時に展開され、`wait` で間隔を空けます —
ソング再生と同じ展開なので、アニメーション後の文は最後のフレームが
出たあとに実行されます。形状オプションに加えて:

| オプション                        | 意味                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| `frames: number`                  | フレーム数（正の整数。1 は静的な形状で、wait はありません）                                 |
| `intervalTicks?: number`          | フレーム間のティック数（既定 1）                                                            |
| `rotate?: number`                 | フレームごとの中心 Y 軸まわりの回転（ラジアン。正は上から見て反時計回り）                   |
| `scale?: number \| (t) => number` | フレームごとのオフセットの拡大率（`t` はフレームの進行度 0–1）。`t => 0.5 + t` で広がります |
| `reveal?: boolean`                | 少しずつ描きます。フレーム _f_ では点の先頭 (_f_+1)/`frames` だけを表示します               |

`color`/`size` の関数はフレームの進行度を受け取るので、効果が伸びるにつれて
色を移動させることもできます。アニメーションは作りとして有限です。
停止やループのトークン（ソング再生の仕組み）は入れていません —
周期的なトリガーから繰り返し呼ぶか、文を繰り返してください。

```ts
command("aura", null, [
  ...animateParticles("DUST", locationOf(player()), spiralCurve(1.5, 3, 2), {
    points: 40,
    frames: 20,
    intervalTicks: 2,
    rotate: Math.PI / 8,
    scale: (t) => 0.6 + 0.8 * t,
    color: (t) => (t < 0.5 ? "#FF8800" : "#FF0088"),
    size: 1.5,
  }),
]);
```

`examples/particles.ts` は `/ring`、`/wave`、`/spiral` コマンドから
両方をプレイヤーの位置で駆動し、`examples/behavior/particles.behavior.ts` が
エンジン側の実行契約を固定します。効果は視覚的なものなので、テストは
（同じトリガー内の後続の broadcast で証明されるように）各文がエラーなく
実行されること — `/spiral` では wait の後であること — を主張し、
見た目そのものは主張しません。
