# Displays on actors (engine-only)

Part of the [supported subset](../reference.md). Japanese version:
[actor-displays.ja.md](actor-displays.ja.md)

An [actor](actors.md) or an [NPC](npcs.md) can have
[displays](displays.md) of its own: a name tag, a speech bubble, a mark at its
feet. They appear, move and go with the body, and there is never a second one.
`examples/actordisplays.ts` and its behavior suite pin what is written here.

```ts
defineActor("guard", {
  at: [10.5, 64, -3.5, 180],
  displays: {
    plate: { text: "&6Guard\n&7On duty", offset: [0, 2.1, 0], billboard: "center" },
    bubble: { text: "...", offset: [0, 2.9, 0], billboard: "center", hidden: true },
    mark: { block: "gold_block", offset: [0, 0, 0], scale: [1, 0.05, 1] },
  },
});

onRightClick([
  when(
    isActor(clickedEntity(), "guard"),
    setDisplay(actorDisplay("guard", "bubble"), { text: "Move along." }),
    showDisplay(actorDisplay("guard", "bubble")),
    wait(2, "seconds"),
    hideDisplay(actorDisplay("guard", "bubble")),
  ),
]);
```

Each entry of `displays` has a name and holds

- one of `text`, `block` and `item`,
- `offset`: `[x, y, z]` in blocks from the feet of the body. It does not turn
  with the body,
- `hidden: true` for a display that waits for `showDisplay`,
- any [property](displays.md#properties) of such a display, except
  `persistent`: it is never saved.

| TypeScript               | Meaning                                                           |
| ------------------------ | ----------------------------------------------------------------- |
| `actorDisplay(id, name)` | the display, for `setDisplay`, `animateDisplay` and so on         |
| `hideDisplay(display)`   | hide any display from everybody, also from players who come later |
| `showDisplay(display)`   | show it again                                                     |

- Every new body starts with the displays as they are defined, like everything
  else about an actor. They are there before `onSpawn` runs, so what depends on
  a variable belongs there: `setDisplay(actorDisplay("guard", "plate"), ...)`.
- A hidden display still moves along and can be changed. Without a body,
  `actorDisplay` has no value and the statements do nothing.
- All players see the same. One text for each player is not possible.
- A display that is removed in another way, such as `removeDisplay` or `/kill`,
  comes back after about half a second as it was last. Use `hideDisplay`.
- The same happens when a display is in another chunk than the body, and only
  that chunk is unloaded and loaded. What you change or hide in the meantime is
  not lost.
- They do not ride the body, so its seat stays free, and `translation` and
  `animateDisplay` work as usual. The engine moves them after each tick, and
  `teleportDuration` is 3 unless you set it. `teleport` on such a display has no
  lasting effect.
- The direction of a display is that of the body when it appeared, with a pitch
  of 0, unless `yaw` and `pitch` are given.
- How smoothly they follow a walking mob was not looked at in a real client.

## The role of an NPC

With `role`, `defineNpc` shows a second line under the name:

```ts
defineNpc("baker", { name: "&6Baker", role: "&7Fresh bread", ... });
```

Both lines are then one text display, `actorDisplay("npc_baker", "nameplate")`,
2.1 blocks above the feet. The body itself has no custom name in this case, so a
selector such as `@e[name=Baker]` does not find it. Without `role` nothing
changes. Other displays go into `displays`, as for an actor.
