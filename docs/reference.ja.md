# 対応サブセット（SPEC）

skript-ts が対応しているものの完全な仕様です。`src/api.ts` と
`src/audio-api.ts` の全ビルダーと意味論、`.sk` の形があればその形を記載
します。`.sk` の形がある構文の意味論は、本家 Skript 2.17.1 に対して検証
しました。ここに無いものは対応範囲外です。エンジンについては
[エンジンのドキュメント](engine.ja.md)、検証方法については
[検証のドキュメント](verification.ja.md)を参照してください。

## `.sk` への変換

エンジンは、ここに書いてあるものをすべて実行します。「エンジン専用」と
書いたものには `.sk` の形がありません。それを使ったスクリプトからは、
ビルドが IR だけを出力し、`emit()` はエラーになります。

`.sk` の形がある構文の範囲は固定です。新しい機能はエンジン専用になり、
すでに形があるものの不具合は両方の実行系で直します。一覧は
[`sk-output.json`](../tests/fixtures/sk-output.json) に、AST のノードの名前で
載せてあり、テストがエミッタと照合します。

## 目次

下の各ファイルが1つの分野を扱います。新しい機能は、
`docs/reference/` に自分のファイル（日本語は `<名前>.ja.md`）を作り、
ここには1行だけ足します。

- [スクリプトが読み込まれたとき](reference/on-load.ja.md) — 起動時と再読み込みの
  `onLoad`
- [イベント](reference/events.ja.md) — ゲームプレイイベント、フィルタ、
  キャンセルと優先度、死亡、釣り。コンテキスト、消費、クラフト、
  投射物の命中、スニーク、精錬、移動などは
  [英語版](reference/events.md)だけにあります
- [入れ物の中身](reference/containers.ja.md) — エンダーチェスト、
  インベントリのアイテムの一覧、バンドルとシュルカーボックス
- [区域](reference/areas.ja.md) — 名前つきの箱と、その出入り
- [倒れる一撃](reference/lethal-damage.ja.md)（エンジン専用）— 鎧で減った後の
  ダメージ、倒れるかどうか
- [右クリックと左クリック](reference/clicks.ja.md) — 両手、空への
  クリック、手の指定
- [コマンド](reference/commands.ja.md) — 引数、権限、クールダウン
- [スクリプトの読み込み順](reference/load-order.md)（英語）
- [エフェクト（文）](reference/effects.ja.md) — 基本の文、コンソール
  コマンド
- [式](reference/expressions.ja.md) — 基本の式、算術、数学関数、乱数
- [条件](reference/conditions.ja.md)
- [プレイヤーがまだいるか](reference/online.ja.md) — `wait` のあとの `isOnline`
- [リスト・ループ・while・wait](reference/lists-and-loops.ja.md)
- [while の条件の論理](reference/while-logic.ja.md) — 頭に書く `and`、`or`、
  `not`
- [変数ハンドル](reference/variables.ja.md)
- [メソッドチェーン](reference/method-chains.md)（英語）
- [カスタム関数](reference/functions.ja.md)
- [テキスト操作](reference/text.ja.md) — 文字列のエスケープも
- [文字から数へ](reference/parse-number.ja.md) — プレイヤーが打った文字を数にする
- [時間](reference/time.ja.md) — タイムスパン、日付、現在時刻
- [アイテム・インベントリ・GUI](reference/items.ja.md)
- [アイテムのモデル](reference/item-models.ja.md)（エンジン専用）— どの
  リソースパックのモデルでも、どのアイテムにも付ける
- [エンティティ・ブロック・プレイヤーを別の種類の値として使う](reference/value-conversions.ja.md)
  — 位置やインベントリになるもの、名前
- [プレイヤー状態とエフェクト](reference/player-state.ja.md)
- [掘らず、置かずに変わるブロック](reference/block-changes.ja.md) — バケツ、
  ピストン、爆発、液体、火、足、醸造、額縁
- [体力やスタミナを自分で持つ](reference/vitals.ja.md)（エンジン専用）— 攻撃で
  本当に減る量、ダッシュ、属性の一時的な修正、経験値バー
- [回復・満腹度・疲労度](reference/hunger.ja.md)（エンジン専用）—
  回復の代償、食べること、疲れ、プレイヤーの動き
- [変わるブロックすべて](reference/block-watch.ja.md)（エンジン専用）—
  変化をまとめた 1 つのイベント、クラフター、キャンプファイヤー
- [エンティティ](reference/entities.md)（英語）— 装備、名前、AI、タグ、
  属性、速度
- [向きと落下距離](reference/facing.ja.md) — yaw と pitch、落ちた距離
- [エンティティの種類の名前](reference/entity-types.ja.md) — 種類ごとの
  `typeOf` の値と、その比べ方
- [表示用エンティティ](reference/displays.ja.md) — 浮かぶ文字、ブロックと
  アイテムの模型、その動き
- [interaction エンティティ](reference/interactions.ja.md) — クリックできる箱
- [配置エンティティ](reference/actors.ja.md)（エンジン専用）— 店主や
  ボスなど、エンジンが出し入れするエンティティ
- [配置エンティティに付ける表示](reference/actor-displays.ja.md)（エンジン
  専用）— 体と一緒に動く名札、吹き出し、印
- [モブの操作](reference/mob-control.ja.md) — 視線、移動、標的、
  無敵時間、距離
- [地形を調べる](reference/terrain.ja.md) — 地面の高さ、バイオーム
- [葉が消える](reference/leaves-decay.ja.md) — `onLeavesDecay`、`cancelEvent()` で葉を残す
- [ワールド操作と周期イベント](reference/world.ja.md)
- [ゲームルール](reference/gamerules.ja.md)(エンジン専用) — 名前で読み書きする
- [チャンクを読み込む](reference/load-chunk.ja.md) — サーバーを止めずに
  裏で読み込む(エンジン専用)
- [範囲をまとめて変える](reference/fill-blocks.ja.md) — 1 つの文で多くの
  ブロックを変える(エンジン専用)
- [ブロックの状態を文字で](reference/block-state.ja.md) —
  ブロックの状態を読んで書く(エンジン専用)
- [ワールドボーダー](reference/world-border.ja.md) — 大きさと中心、時間をかけた変更
- [ワールドペイント](reference/paint.ja.md) — 形状とフィル
- [ワールドマイグレーション](reference/world-migrations.ja.md) —
  ワールドをコードで書く
- [addon](reference/addons.ja.md) — `skript-ts/addons/...` から import する
  もの、自分で書くときの決まり
- [クエスト](reference/quests.ja.md) — 段階・数・報酬
- [ボス](reference/bosses.ja.md)（エンジン専用）— フェーズ・技・ボスバー・
  報酬
- [クエスト・ボス・NPC を組み合わせて作る](reference/combining.ja.md)
  （エンジン専用）— 1 つの物語の見本と、そのつなぎ方
- [チャットの選択肢](reference/choices.ja.md) — 押して答える文字(エンジン専用)
- [NPC](reference/npcs.ja.md) — 会話するキャラクター(エンジン専用)
- [パーティクルと花火](reference/particles.ja.md) — 曲線と関数による
  演出、ダストの色と大きさ
- [音と音楽](reference/audio.ja.md)
- [スコア](reference/scores.ja.md)（エンジン専用）— 小節の頭で始まり、
  終わり、途切れずに替わる音楽
- [場所で替わる BGM](reference/bgm.ja.md)（エンジン専用）— プレイヤーを
  追いかけて替わる場面
- [画面表示エフェクトとボスバー](reference/titles-and-boss-bars.ja.md)
- [プレイヤー一覧(Tab)](reference/tab-list.ja.md) — 一覧のヘッダーと
  フッター、一覧での名前、その順序(エンジン専用)
- [入退室メッセージ](reference/join-quit-message.ja.md) — サーバーの入退室の
  行を差し替える、出さない(エンジン専用)
- [リソースパック](reference/resource-packs.ja.md)
- [表](reference/tables.ja.md) — ビルド時に決まる読み取り専用の表
- [Cloudflare](reference/cloudflare.md)（英語）— R2 オブジェクト
- [ほかのプラグイン](reference/plugin-apis.ja.md)（エンジン専用）—
  `definePluginApi` で Vault などの API を呼ぶ
