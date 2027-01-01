# 表示用エンティティ

[対応サブセット](../reference.ja.md)の一部です。

浮かぶ文字、ブロックの模型、アイテムを出して、なめらかに動かし、回し、
拡大します。`hideDisplay` と `showDisplay` のほかはすべてコア言語で、同じ
スクリプトが Skript でもエンジンでも動きます。意味論は Skript 2.17.1 と Paper 1.21.11 で測り、
`examples/displays.ts` とその動作テストが両モードで固定しています。

```ts
spawnTextDisplay(spot, "&6ショップ\n&f営業中", { tag: "shop", billboard: "center" });
animateDisplay(displayTagged("shop"), { over: 20, scale: 1.5 });
removeDisplay(displaysTagged("shop"));
```

## 文

| TypeScript                             | Skript                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------------------------ |
| `spawnTextDisplay(at, text, opts?)`    | `spawn text display at %location%` のあと `set text of last spawned entity to ...`         |
| `spawnBlockDisplay(at, block, opts?)`  | `spawn block display at ...` のあと `set block data of ... to minecraft:oak_log[axis=x]`   |
| `spawnItemDisplay(at, item, opts?)`    | `spawn item display at ...` のあと `set item of ... to ...`                                |
| `setDisplay(display, changes)`         | 項目ごとに 1 行                                                                            |
| `animateDisplay(display, { over, … })` | `set interpolation delay of ...`、`set interpolation duration of ...` のあと、終わりの状態 |
| `removeDisplay(display)`               | `delete display within ...`                                                                |
| `mountDisplay(display, entity)`        | `make (display within ...) ride ...`                                                       |
| `dismountDisplay(display)`             | `make (display within ...) dismount`                                                       |

- `hideDisplay(display)` と `showDisplay(display)` はエンジン専用です。表示を
  全員から（後から来た人からも）隠し、また見せます。隠している間も
  ワールドに残り、変えることもできます。
- `at` は位置かエンティティです。出した表示は `lastSpawnedEntity()` で、
  同じ文のオプションの中でもそうです。`at` に値が無いと何も出ず、
  `lastSpawnedEntity()` も値なしになります。
- `display` は 1 つの表示、リスト変数、`displaysTagged(...)` のどれかで、
  複数ならすべてに効きます。表示でないエンティティには何もしないので、
  `removeDisplay` がモブやプレイヤーを消すことはありません。関数が返す
  リストは、先にリスト変数へ入れます。
- `setDisplay` は、渡さなかった項目をそのまま残します。アイテムの表示に
  文字を渡すなど、その表示に無い項目は飛ばします。
- ブロックは名前と状態で書きます（`"oak_stairs[facing=east]"`）。サーバーに
  無い名前や状態だと、表示は空のままです。Skript はスクリプトの読み込み時に
  エラーを出し、エンジンはその文の実行時に警告を出します。
- リテラルのテキストの `"\n"` は改行です。文字の表示が受け取るのは
  テキストだけで、数を渡しても変わりません。数は `fmt(...)` で包みます。

## 項目

| オプション                         | 既定値        | 意味                                                                                       |
| ---------------------------------- | ------------- | ------------------------------------------------------------------------------------------ |
| `scale`                            | `1`           | 数 1 つ、または `[x, y, z]`                                                                |
| `translation`                      | `[0, 0, 0]`   | ずらす量（ブロック）。ブロックの表示は角が基準で、`[-0.5, -0.5, -0.5]` で中央になります    |
| `rotation`                         | なし          | `{ axis, degrees }`。軸は `"x"`、`"y"`、`"z"` か方向                                       |
| `rightRotation`                    | なし          | 同じ形で、`scale` より先に効きます                                                         |
| `billboard`                        | `"fixed"`     | 見る人の方を向きます。`"vertical"`、`"horizontal"`（その軸のまわり）、`"center"`           |
| `yaw`、`pitch`                     | `at` の向き   | 向き（度）                                                                                 |
| `brightness`                       | `"world"`     | その場所の明るさの代わりに使う `{ block, sky }`（それぞれ 0〜15）                          |
| `viewRange`                        | `1`           | 見える距離。64 ブロックの何倍か                                                            |
| `shadowRadius`、`shadowStrength`   | `0`、`1`      | 地面の影                                                                                   |
| `teleportDuration`                 | `0`           | `teleport` が画面の上でかかる時間。59 tick まで                                            |
| `glowing`                          | `false`       | 壁越しにも見える縁取り                                                                     |
| `glowColor`                        | `"team"`      | 縁取りの色。`"#RRGGBB"` か、スコアボードのチームの色                                       |
| `tag`                              | なし          | 付けるスコアボードのタグ                                                                   |
| `persistent`                       | `true`        | チャンクと一緒に保存するか（[後述](#再起動チャンク再読み込み)）                            |
| `background`（文字）               | `"#00000040"` | `"#RRGGBB"`、`"#RRGGBBAA"`、`"transparent"`                                                |
| `opacity`（文字）                  | `255`         | 0〜255。クライアントは 0〜3 を不透明、4〜26 を見えない文字として描きます                   |
| `textShadow`、`seeThrough`（文字） | `false`       | 文字の影、ブロック越しに見えるか                                                           |
| `align`（文字）                    | `"center"`    | `"left"`、`"center"`、`"right"`                                                            |
| `lineWidth`（文字）                | `200`         | 折り返す幅（ピクセル）                                                                     |
| `itemTransform`（アイテム）        | `"none"`      | モデルの見せ方。`"gui"`、`"head"`、`"ground"`、`"fixed"`、`"third person right hand"` など |

- 時間は tick の数かタイムスパンです。
- 範囲の外の数を直接書くと、ビルド時に `RangeError` になります。計算した
  数は、両方のランタイムが範囲に収めます。-1 から -128 までの `opacity` は
  255 から逆に数えます。
- 計算した値が無いときは何も変えません。ただし `item` は表示を空にします。
  有限でない数も何も変えません。ただし整数の `opacity`、`lineWidth`、
  `brightness` では、無限大は範囲の端、NaN は 0 になります。
- `tag` は足すだけです。外すのは `removeEntityTag` です。ほかの
  [エンティティ](entities.md)のビルダーも表示に使えます。

## 動き

- `animateDisplay` は `scale`、`translation`、`rotation`、
  `rightRotation`、影、`background`、`opacity` を `over` の時間をかけて
  変えます。`delay` で始まりを遅らせられます。スクリプトは待たずに進む
  ので、次の動きの前に `wait` を置きます。
- クライアントが補間を始めるのは、始めるよう送られたときだけです。遅れの
  値が前と同じでも送り直しが要ります。`animateDisplay` は毎回送ります。
  `setDisplay` は送らないので、動きの要らない変更に使います。
- 出した表示は、その tick の最後の状態でクライアントに届きます。同じ tick
  の `animateDisplay` は見えないので、先に `wait(2, "ticks")` を置きます。
- 位置は `teleport` で動かし、`teleportDuration` の時間がかかります。離れて
  追いかけさせるには、`teleportDuration: 2` にして 2 tick ごとに
  `teleport` します。
- `mountDisplay` は表示をエンティティに乗せます。あとは何もしなくても、
  クライアントが一緒に動かします。乗る位置は `translation` でずらします。
  乗っている相手を `teleport` すると表示も付いていき、表示のほうを
  `teleport` すると降ります。

## もう一度見つける

| TypeScript               | Skript                                                                     |
| ------------------------ | -------------------------------------------------------------------------- |
| `displayTagged(tag)`     | `first element of (all displays where [input has the scoreboard tag ...])` |
| `displaysTagged(tag)`    | `all displays where [input has the scoreboard tag ...]`                    |
| `textOfDisplay(display)` | `text of ...`                                                              |
| `chunkLoaded(location)`  | `chunk at %location% is loaded`（条件）                                    |

- タグは、Skript のたいていのテキストと違い、大文字と小文字を区別します。
  `fmt("name-", uuidOf(player()))` のように計算もできます。
- どちらも、読み込まれているチャンクだけを探します。`displayTagged` は、
  無ければ値なし（`isSet` で調べます）、複数あればそのうちの 1 つです。
- `typeOf(display)` は 3 種類とも `display` で、表示をテキストにしたときも
  同じです。関数の中では、表示そのものは自分の種類
  （`item("text display")`）とも等しくなります。それ以外の場所で種類を
  見分けるには、タグを付けます。
- ループするには、`set(list, displaysTagged("shop"))` のあと `loopList` です。
- 変数よりタグを使ってください。チャンクが一度外れて読み直されると、表示は
  別のオブジェクトになります。変数に残るのは古いほうで、変更しても何も
  起きず、エラーも出ません。

## 再起動、チャンク、再読み込み

| 起きること                                       | `persistent: true`   | `persistent: false` |
| ------------------------------------------------ | -------------------- | ------------------- |
| チャンクが外れる                                 | チャンクと一緒に戻る | 消えて戻らない      |
| サーバーを再起動する                             | チャンクと一緒に戻る | 消えて戻らない      |
| スクリプトを読み直す、消す                       | 残る                 | 残る                |
| 乗っている相手のプレイヤーが退出する、または死ぬ | その場に残る         | その場に残る        |

表示はスクリプトではなくワールドのもので、自動では片付きません。読み込まれて
いないチャンクに保存された表示はスクリプトから見えないので、そこにあるか
どうかも分かりません。そのため、使い方は次のように分けます。

- **決まった場所の表示**は保存せず、「チャンクが読み込まれていて、表示が無い」
  ときに出します。誰かが近くにいるあいだは必ずあり、二重にはなりません。

  ```ts
  every(1, "seconds", [
    when(
      and(chunkLoaded(SPOT), not(isSet(displayTagged("shop")))),
      spawnTextDisplay(SPOT, "ショップ", { tag: "shop", persistent: false }),
    ),
  ]);
  ```

  スクリプトを読み直すと、前の表示を見つけてそのまま使います。変えた文字を
  出すには、前の表示を消すか、タグの名前を変えます。
  エンジン専用のスクリプトなら、これを
  [配置エンティティ](actors.ja.md#表示用エンティティ)に任せられます。

- **一度だけ置く表示**（コマンドで置くものなど）は、既定のまま保存し、タグを
  付けます。消すときは近くへ行き、`removeDisplay(displaysTagged(tag))` を
  使います。スクリプトが無ければ `/kill @e[tag=shop]` でも消せます。
- **プレイヤーに乗せた表示**は、`onQuit` と `onDeath` で消し、復活のあとに
  乗せ直します。`persistent: false` にしないと、消しそこねたものがずっと
  ワールドに残ります。
- スクリプトやサーバーが始まるたびに、保存する表示を出しては**いけません**。
  その時点ではチャンクが読み込まれておらず、前の表示を見つけられないので、
  始まるたびに 1 つずつ増えます。

## モードによる違い

- エンティティをグローバル変数に入れると、Skript は保存できないと警告します。
  エンジンは警告しません。

## 対象外

描画を省く範囲と、文字以外の項目の読み取り。クリックを受けるには、表示を
[interaction エンティティ](interactions.ja.md)で囲みます。
