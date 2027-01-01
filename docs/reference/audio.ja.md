# 音と音楽

[対応サブセット](../reference.ja.md)の一部です。

効果音・楽器・曲の 3 層です。すべてコア言語で、同じスクリプトが
Skript（出力した `.sk`）とエンジン jar の両方で動きます。
`examples/music.ts` が全ビルダーを使い、
`examples/behavior/music.behavior.ts` が 2 体のボットに届いた
サウンドパケット（名前・音量・音程・順序・間隔）を両ランタイムで
確かめます。

## 効果音

| TypeScript                           | Skript                                                                                                           |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `playSound(name, at, options?)`      | `play sound "<name>" [in <c> category] [with volume <v>] [with pitch <p>] at <位置/エンティティ> [to <players>]` |
| `stopSound(name, players, options?)` | `stop sound "<name>" [in <c> category] for <players>`                                                            |
| `stopAllSounds(players, options?)`   | `stop all sounds [in <c> category] for <players>`                                                                |

`playSound` のオプションは `volume` と `pitch`（数値か数値式）、
`category`（`master` / `music` / `record` / `weather` / `block` /
`hostile` / `neutral` / `player` / `ambient` / `voice`）、`to`
（プレイヤー 1 人、またはプレイヤーのリスト変数）です。停止側は
`category` を取ります。本家 Skript 2.17.1 のパケットで実測した挙動:

- 音量と音程は、上の語順ならクライアントに**届きます**（以前この
  文書には効かないと書いていましたが、誤りでした）。値がなければ
  どちらも 1 で、本家は範囲を制限しません。クライアントが鳴らせる
  音程は 0.5〜2 なので、範囲外の数値はビルド時のエラーにします。
  1 を超える音量は大きくはならず、遠くまで届きます（1 につき
  16 ブロック）。
- 位置（またはブロック）で鳴らした音はその場に残ります。
  **エンティティやプレイヤーで鳴らした音は相手について動きます**。
- `to` がなければ範囲内の全員に、あればそのプレイヤーだけに聞こえ
  ます。`to` や `at` に値がなければ何も鳴りません。
- 名前はサウンドレジストリで解決し、大文字小文字は区別しません。
  レジストリにない名前はそのまま送るので、リソースパックの音も
  鳴ります（`"example:pack.chime"`）。エンジンは `minecraft`
  名前空間の未知の名前を 1 度だけ警告します。
- カテゴリを省くと `master` で鳴り、**`stopSound` も `master` の音
  だけを止めます**。鳴らしたときのカテゴリを渡してください（楽器と
  曲は `record`）。`stopAllSounds` はカテゴリを省くとすべて止めます。
- 2.17.1 に `ui` カテゴリはありません（構文エラー）。

## 楽器

楽器は、音名（`"C4"`、`"F#3"`、`"Bb5"`）をサウンド名と音程に変換します。
数値は MIDI ノート番号です（60 が C4）。Tone.js のような周波数ではありません。

```ts
const harp = noteBlock("harp");
harp.resolve("A4"); // { sound: "block.note_block.harp", pitch: 1.189207 }
harp.triggerAttack("C4", { to: player() }); // 文 1 つ
// 和音は文の配列なので、本体に展開する
const body = [...harp.triggerAttack(["C4", "E4", "G4"], { at: locationOf(player()) })];

// 任意の playsound 音。音程 1 で聞こえる音名（基準音）を指定する
const cat = sampler("entity.cat.ambient", "A4");
// 複数の音を渡すと、音名ごとにいちばん近いものを使う
const wide = sampler({ "F#2": "block.note_block.bass", "F#4": "block.note_block.pling" });
```

音程は `2^(基準音からの半音数 / 12)` で、0.5〜2 は 2 オクターブに
あたります。音ブロックの音域は楽器ごとに違います。

| 楽器                                              | 基準音（音程 1） | 音域    |
| ------------------------------------------------- | ---------------- | ------- |
| `bass`, `didgeridoo`                              | F#2              | F#1–F#3 |
| `guitar`                                          | F#3              | F#2–F#4 |
| `harp`, `pling`, `iron_xylophone`, `bit`, `banjo` | F#4              | F#3–F#5 |
| `flute`, `cow_bell`                               | F#5              | F#4–F#6 |
| `bell`, `chime`, `xylophone`                      | F#6              | F#5–F#7 |
| `basedrum`, `snare`, `hat`                        | 決まった音高なし | —       |

式と音域の出典は Minecraft Wiki の
[Note Block](https://minecraft.wiki/w/Note_Block) です。基準音は
1.21.11 の音声ファイルのスペクトルからも 17 セント刻みで測りました。
どれも表の音にピークがあり、倍音のほうが強い `chime` と `banjo` を
除けばそれが最大のピークです。

- 音域外の音名はビルド時のエラーです。鳴らせる音ブロックの名前も
  示します。黙って別のオクターブに移すことはありません。
- 音名の代わりに `"x"` と書くと、録音された音をそのまま（音程 1 で）
  鳴らします。打楽器と効果音向けです。打楽器に音名を使うときは F#4 が
  元の音です。
- `triggerAttack` には `to`（その人だけに聞こえ、`at` で場所を固定
  しない限りついて動く）か `at`（周りの全員）が必要です。
  `triggerRelease` はなく、音は自然に消えます。途中で切るときは
  `stopSound` を使います。
- 音ブロックは `record`（「ジュークボックス/音符ブロック」の音量）、
  `sampler` は `master` で鳴ります。`category` で変えられます。

## 曲

`defineSong(name, options)` は、トラックの音をビルド時にゲームの
ティックへ割り当てます。名前と時間の表記は Tone.js に合わせています。

```ts
const tune = defineSong("tune", {
  bpm: 150,
  timeSignature: 4, // [6, 8] とも書ける
  tracks: [
    { instrument: noteBlock("harp"), part: sequence(["C4", ["D4", "E4"], null, "G4"], "4n") },
    {
      instrument: noteBlock("bass"),
      volume: 0.8,
      part: part([
        ["0:0:0", "C2"],
        ["0:2:0", "G2"],
      ]),
    },
    { instrument: noteBlock("hat"), volume: 0.4, part: noteLoop("x", "8n") },
  ],
});

export const tuneScript = script(
  ...tune.defs, // 1 つのスクリプトにだけ入れる
  command("tune", null, [tune.play({ to: player(), loop: true })]),
  command("quiet", null, [tune.stop({ to: player() })]),
);
```

| ビルダー                                 | Tone.js         | 意味                                                                                                               |
| ---------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------ |
| `part(events, options?)`                 | `Tone.Part`     | 書いた時刻の音。`[time, note]` か `{ time, note, duration?, velocity? }`。音名の配列は和音                         |
| `sequence(steps, subdivision, options?)` | `Tone.Sequence` | 等間隔の音。音名、`chord("C4", "E4")`、`{ note, velocity?, duration? }`、`null`（休符）、または 1 拍を等分する配列 |
| `noteLoop(note, interval, options?)`     | `Tone.Loop`     | 曲の終わりまで一定間隔で同じ音                                                                                     |

時間は `"4n"`（4 分音符）、`"4n."`（付点）、`"8t"`（3 連符）、`"1m"`
（小節）、`"0:2:0"`（小節:4 分音符:16 分音符）、または秒数です。パートの
オプションは `start` と `loop`（回数、または曲の終わりまでの `true`）
です。既定は 1 回で、Tone.js では既定で繰り返す `sequence` も同じです。
`part` は `loopEnd` も取ります。

曲のオプションは `bpm`（120）、`timeSignature`（4）、`length`（既定は
トラックが占める小節数）、`category`（`record`）、`maxErrorMs` です。
トラックには `volume`（デシベルではなく倍率）と `category` があります。
`duration` は内容の終わりを決めるだけで、音は切りません。

**再生。** `play({ to: player })` はその人だけに聞こえ、本人について
動きます（`at` で場所を固定できます）。`play({ at: place, id: "stage" })`
は周りの全員に聞こえ、`id` がその再生の名前になります。`loop` は回数か
`true` です。`to` は 1 人です（複数ならループで 1 人ずつ呼びます）。
値がなければ何も鳴りません。`play` を呼んだトリガは待たずに先へ進みます。
`stop({ to })` か `stop({ id })` でその再生を、`stopAll()` でその曲の
再生をすべて止めます。すでに鳴った音は自然に消えます。

- 別の曲でも、同じ曲を別のプレイヤーや `id` に対してでも、いくつでも
  同時に再生でき、互いに影響しません。同じ相手に同じ曲をもう一度
  始めると、最初からやり直しになります。
- 個人向けの再生は、本人がサーバーを出ると終わります。
- スクリプトをリロードしても再生は始めたときの音のまま続き、止める
  こともできます。サーバーを再起動すると終わります。

**タイミング。** 1 ティックは 50ms なので、音は書いた時刻から最大
25ms ずれます。音の間隔ではなく各音の時刻を丸めるので、ずれは
たまりません（曲の終わり直前の音だけは、次の周の開始を追い越さない
ように早めるので、25ms を超えることがあります）。曲の長さがティックの
整数倍でないときは、各周の開始時刻も同じように丸めます。周の長さは
1 ティックだけ変わり、開始時刻のぶんとして最大 25ms が加わりますが、
何周してもそれ以上には広がりません。値はビルド時に `song.timing` で
わかります: `seconds`、`ticks`、`maxErrorMs`（1 周の中のずれ）、
`loopErrorMs`（周の開始が足すずれ）、`mergedNotes`（近すぎて同じ
ティックになった音の数）。オプションの `maxErrorMs` を 1 周の中の
ずれが超えるとビルドエラーになります。`songNotes(name, options)` は、
各音とそのティックをただのデータとして返します（試聴や検査用）。4 分音符は `1200 / bpm`
ティックです。16 分音符は bpm 50 / 60 / 75 / 100 / 150 / 300 で、
8 分音符はさらに 120 / 200 でも、ずれなしになります。サーバーが
毎秒 20 ティックを下回ると、曲全体が遅くなります。

**出力。** 曲は `wait` と `play sound` を並べた関数
`skts_song_<name>` と、`on quit` のハンドラになります。変数
`{skts_song_<name>::*}` と `{skts_song_serial}` は、どの再生が有効かの
記録に使うので書き込まないでください。このために実測した事実:
`wait` は定数のティック数しか受け付けず（`wait {_n} ticks` は構文
エラー）、そのティック数ちょうど待ちます。

対象外: ワールドに置いた音ブロック（楽器・音程の読み書き）、曲の途中の
テンポ変更、`duration` の終わりで音を切ること、再生中かどうかの問い合わせ。
音量を変えたり、別の音楽へ途切れずに替えたりするには、
[スコア](scores.ja.md)（エンジン専用）を使います。
