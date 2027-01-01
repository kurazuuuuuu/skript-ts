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

| TS builder                                         | 効果                                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------------- |
| `spawnParticle(particle, location, count?, opts?)` | 位置に `world.spawnParticle(...)`（既定の count は 1）                       |
| `spawnParticles(particle, center, points, opts?)`  | 点（`[x, y, z]` のオフセット）ごとにスポーン呼び出しを1回。中心は1回だけ評価 |
| `launchFirework(location, options?)`               | 位置に花火をスポーンし、1つのエフェクトを付ける                              |
| `particleShape(particle, center, shape, options?)` | 全サンプル点を含む `spawnParticles` を1文（後述）                            |
| `animateParticles(particle, center, shape, opts)`  | 形状のフレーム列。wait で間隔を空け、回転・拡大・少しずつ描く                |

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
- **速さと広がり**: `spawnParticle(..., { speed?, spread? })` は
  Bukkit の `extra`（初期速度）と軸ごとのスポーン時のずれを設定します。
  広がりは上限ではなく標準偏差です。クライアントは各粒を正規乱数に
  この値を掛けてずらすため、粒はしばしば置いた場所から `spread` より
  遠くに着地します。
  指定がない場合、素の呼び出しは Bukkit の既定（速さ 1 — 粒は
  ランダムな方向に飛びます。サンドボックスでパケットにより probe 済み:
  素の呼び出しは `velocityOffset` 1 を送ります）を保ちます。
  下記の形状ビルダーは代わりに両方とも 0 が既定なので、形状が
  置いた場所に留まります。その既定は形状側のもので、この文ではありません。
- **特定のプレイヤーだけに見せる**: `to` にプレイヤー（またはその
  リスト）を渡すと、その人だけに見えます。自分専用の道しるべなどに
  使えます。`spawnParticles`、`particleShape`、`animateParticles` も
  受け取ります。同じワールドにいて、512 ブロックより近いことは必要です。
  値がなければ、だれにも見えません。
- **軌跡**: `"TRAIL"` の粒は `trail.target` へまっすぐ進み、
  `trail.ticks` で消えます。光るので、`color` は夜も昼と同じ明るさです。
  行き先を同じ場所にすると、その時間だけそこに留まります。`trail` は
  `"TRAIL"` には必須で、ほかの粒に付けると `RangeError` です。点ごとに
  行き先が要るため、`spawnParticles`（とそれを使う形状ビルダー）は
  `"TRAIL"` を `RangeError` で拒否します。

  ```ts
  spawnParticle("TRAIL", from, 1, {
    to: player(),
    speed: 0,
    trail: { target: to, color: "#FFD060", ticks: 20 },
  });
  ```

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

`particleShape` と `animateParticles` は曲線を `spawnParticles` の文に
変えます（フレームごとに1文）。`spawnParticles(particle, center, points, options?)` は
手で焼いた点のための公開ビルダーでもあります。`points` は空でない `[x, y, z]`
オフセットの並びで、`options` は `count`（点ごとに）、`dust`（全点共通の1つか、
点ごとに並んだもの。長さは点の数に合います）、`speed`、`spread` を取り、
既定は `spawnParticle` と同じです。すべて**ビルド時**に計算されます（[音と音楽](audio.ja.md) の
ソングのスケジューリングと同じ考え方です）。曲線は Node でサンプルされ、
サンプルされた各点が「中心の式 + 固定オフセット」として
1フレーム分の `spawnParticles` の1文に焼かれます（中心の式はエンジン側で
フレームごとに1回だけ評価されます — プレイヤーがフレームの途中で動いても
形が崩れません）。中心は実行時の式のまま — プレイヤーや位置変数 — です。
形はそれに追随し、曲線の計算がサーバーで走ることはありません。

形状には次のいずれかが使えます。

- **曲線**: 数値の `x`/`y`/`z` を持つ点を返す `getPoint(t)` を持つもの —
  構造的な型 `CurveLike` です。`three` パッケージの曲線クラス
  （`CatmullRomCurve3`、`CubicBezierCurve3` など）は、自分のプロジェクトに
  `three` をインストールすればそのまま満たします（skript-ts 自体は
  `three` に依存しません。曲線クラスは DOM なしの Node で計算できます —
  [ライブラリ](../libraries.ja.md) を参照）。サンプリングではまずターゲットなしで
  `getPoint(t)` を呼びます。three.js の曲線は素のターゲットオブジェクトに
  メソッドを呼んで埋めるため、plain なオブジェクトを渡すと壊れるからです。
  ターゲットが必要で有限の点を返さない曲線（ターゲットなしで例外を投げる曲線も含みます）だけ、
  最小のターゲットで再試行します。曲線が `closed` を持つことがあります
  （`circleCurve` は常時、`closed=true` で作った three.js の
  `CatmullRomCurve3` もそうです）。サンプリングも両ビルダーもそれを既定とし、
  明示した `closed` オプションがどちら方向にも上書きします。
- **関数**: 独自の `(t) => ({ x, y, z })`（`t` は曲線上の 0 から 1）。
- **点列**: できあがった点のリスト（`fibonacciSphere(...)`）をそのまま使えます。

プリセットはすべて原点中心の `CurveLike` です:
`circleCurve(radius, { y? })`（水平な円）、
`spiralCurve(radius, height, turns)`、`lineCurve(from, to)`、
`bezierCurve(...controlPoints)`（de Casteljau 方式。2点は直線、4点は
3次ベジェ）、`catmullRomCurve(points, { closed? })`（すべての点を通り、
closed で最初に戻って閉じます）、
そして点列を返す `fibonacciSphere(radius, points)`（球面上の点）です。
点そのものが欲しい場合は `sampleCurve(curve, points, { closed? })` も
公開されています。壊れた形状（負の半径、非有限の座標、有限の点を返さない
曲線など）はビルド時に `RangeError` で失敗します。

`particleShape(particle, center, shape, options?)` は形状全体で1文を返します。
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

| オプション                                      | 意味                                                                                                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `to?: Expr`                                     | 形状を見られる人。プレイヤーまたはそのリスト（なければ近く全員。上の512ブロック以内・同じワールドの範囲が効きます）                               |
| `points?: number`                               | 曲線に沿ったサンプル数（既定 32。点列では無視されます）                                                                                           |
| `count?: number`                                | 各点でスポーンする粒数（既定 1）                                                                                                                  |
| `closed?: boolean`                              | 曲線が閉じています。`i/(points-1)` ではなく `i/points` でサンプルします。既定は曲線自身の `closed`（`circleCurve`、閉じて作った three.js の曲線） |
| `speed?: number`                                | 各粒の初期速度（既定 0: 形状が保たれます。Bukkit の素の呼び出しの既定は 1 です）                                                                  |
| `spread?: number`                               | 各点のまわりのランダムな広がり（軸ごと。既定 0）。上限ではなく正規分布の標準偏差                                                                  |
| `color?: string \| (along, progress) => string` | ダストの色（`DUST` のみ）。`along` は曲線上の位置（0–1）、`progress` はアニメーションの進行度（静止した形状では 0）                               |
| `size?: number \| (along, progress) => number`  | ダストの大きさ（`DUST` のみ）。引数は色と同じで、色がない場合は白のダストになります                                                               |

`DUST` 以外のパーティクルに `color`/`size` を指定すると、ビルド時に1回だけ
警告して捨てられます。形状はフレームごとに `spawnParticles` の1文になり、
中心の式はエンジン側でフレームごとに1回だけ評価されます（プレイヤーが
フレームの途中で動いても形が崩れません）。重さの目安は2つあり、どちらも超えると
ビルド時に警告が出ます（失敗にはしません）。1つは**1ティックあたりの粒数**
（`points × count`。アニメーションでは一番多いフレーム）で、上限は 1000 です —
サンドボックスでの計測では、1ティックに 5000 回のスポーンでサーバー時間が
約 20〜35ms（1000 回で約 15ms）かかり、近くのクライアントはすべての粒を描画します。
直接の `spawnParticles` 呼び出しも同じ2基準で警告します（その点列が1ティック分です）。
形状ビルダーは演出ごとに1回だけ警告するので、同じ点について二重に警告することはありません。
もう1つは演出が焼き込む**点の総数**で、上限は 10000 です — 各点は
出力ファイルに `[x, y, z]` の三つ組として入ります（実測で1点あたり IR 約19バイト、
サンプルした円での計測。4840点の形状で IR は 0.09MB でした）。こちらはティック負荷ではなくファイルサイズ／読み込み時間の目安です。
40点×50フレームのような普通の演出（1ティックあたり40粒・2000点）は
どちらにも触れません。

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

`color`/`size` の関数は両方のビルダーで `(along, progress)` を受け取ります —
曲線上の位置とフレームの進行度です。曲線に沿ったグラデーションを時間で
動かすことも、どちらか一方を選ぶ必要なく書けます。アニメーションは作りとして有限です。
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
    color: (_along, t) => (t < 0.5 ? "#FF8800" : "#FF0088"),
    size: 1.5,
  }),
]);
```

`examples/particles.ts` は `/ring`、`/wave`、`/spiral` コマンドから
両方をプレイヤーの位置で駆動し、`examples/behavior/particles.behavior.ts` が
エンジン側の実行契約を、ボットが受け取る `world_particles` パケットで
固定します: `/ring` の炎の粒数・位置（プレイヤーから半径約2）・速さ0、
`/spiral` のフレームごとのバースト・回転する半径・オレンジからピンクへの
ダスト色、`/dustplain` の白いダスト粒1つです。演出の文を消すと
これらの主張が落ちることも確認済みなので（`/ring` の形状を外すと
パケット0個で失敗します）、粒が何も出ない回帰は合格しません。
