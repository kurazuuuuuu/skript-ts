# Right and left clicks

Part of the [supported subset](../reference.md). Japanese version:
[clicks.ja.md](clicks.ja.md)

The filters (`block`, `entity`, `item`) and the event values are described
under [Events](events.md#event-filters-and-more-events). This page is about
when a click runs its handlers, and about hands.

| TypeScript                     | Skript            | Tier   |
| ------------------------------ | ----------------- | ------ |
| `onRightClick(body, { ... }?)` | `on right click:` | core   |
| `onLeftClick(body, { ... }?)`  | `on left click:`  | core   |
| `onRightClick(body, { hand })` | —                 | engine |
| `clickedHand()`                | —                 | engine |

## One click, one run

The server reports one click as several events: the block, then the item,
for the main hand and then for the off hand. Both runtimes run the
handlers **once per click** (probed against the real Skript 2.17.1 with the
packets of both hands, and compared with the server's own events):

- The first event of a player's tick runs the handlers, whichever hand it
  is about. With an empty main hand and an axe in the off hand that is the
  main hand: `eventItem()` has no value.
- The other events of that tick run nothing. When the first one was
  cancelled, they are cancelled, too: `cancelEvent()` stops **both hands**.
- **Everything a player clicks in one tick shares this**, also a left and a
  right click, or clicks on two blocks. Only the first runs its handlers,
  even if no handler matches it, and the rest pass by **unseen** unless it
  was cancelled. A protection that must not miss them needs `hand: "any"`
  (below), in the engine. Left clicks have no such option; protect blocks
  from being broken with `onBlockBreak`.
- An off-hand click alone runs the handlers; `eventItem()` is then the item
  of the off hand.
- Filters do not change this: `{ item: "stone axe" }` does not see an axe in
  the off hand while the main hand clicks as well.
- An event that something else has cancelled before counts for nothing; the
  other hand then runs the handlers. A click counts as cancelled when both
  the block and the item in hand are denied; a plugin that denies only one
  of the two does not keep the handlers from running (probed, too).

```ts
// Nobody uses anything on this block, with either hand.
onRightClick([cancelEvent()], { block: "oak log" });
```

An armor stand is the exception: its clicks run the handlers once for each
event the server reports. A Minecraft client sends one.

## Clicks into the air

A click that meets no block runs the handlers as well; `eventBlock()` has
no value. The server marks it as cancelled from the start, because there is
no block to use, so `eventCancelled()` is **true** at the start of such a
handler. `cancelEvent()` still matters: it keeps the item from being used
(the pearl is not thrown), and no later slot of handlers runs. A client sends no
right click into the air when both hands are empty.

## The hand (engine-only)

Skript's click event cannot tell the hands apart: neither its header nor
its values name one. `hand` and `clickedHand()` therefore exist in the
engine only; a script with them gets no `.sk` file, and `emit()` throws.

| `hand`   | The handler runs                                       |
| -------- | ------------------------------------------------------ |
| left out | once per click, with the hand that comes first         |
| `"main"` | when the main hand clicks                              |
| `"off"`  | when the off hand clicks, also after the main hand     |
| `"any"`  | once for each hand that clicks (twice for most clicks) |

With a `hand`, no click gets past the script: a left click or a click on
another block in the same tick does not hide it. (When the first click of the
tick was cancelled, the rest are cancelled, too, without running a handler.)
That makes `hand: "any"` the one to
protect things with.

`clickedHand()` is the text `"main"` or `"off"`; a left click is always
`"main"`. It has no value outside click events.

```ts
// Refuse golden axes in the off hand, and leave the main hand alone.
onRightClick([cancelEvent()], { item: "golden axe", hand: "off" });
```

Cancelling the main hand's event also stops the off hand, so a handler with
`hand: "off"` does not run then. This holds when the main hand's click is the
player's first of the tick. After another click in the same tick, a left
click for example, the off hand goes on its own: `hand: "main"` alone does
not protect a block, `hand: "any"` does.

`examples/clicks.ts` (both runtimes) and `examples/clickhands.ts` (engine)
show all of this, and the suites of the same names test it.
