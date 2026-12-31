# Areas

Part of the [supported subset](../reference.md). Japanese version:
[areas.ja.md](areas.ja.md)

Named boxes in a world, and events for the players who get in and out of
them. **Engine-only**: the original's region events need a regions plugin,
so a script with any of these gets no `.sk` file, and `emit()` throws.

| TypeScript                           | What it is                                          |
| ------------------------------------ | --------------------------------------------------- |
| `defineArea(name, corner1, corner2)` | top level: a box between two opposite corner blocks |
| `onAreaEnter(body)`                  | a player is inside who was not before               |
| `onAreaLeave(body)`                  | a player is no longer inside                        |
| `areaName()`                         | in these events: the name of the area               |
| `isInArea(target, name)`             | condition: is the target inside right now?          |

```ts
export default script(
  defineArea("feed", location(500, 90, -5), location(505, 110, 5)),
  onAreaEnter([send(player(), fmt("Welcome to ", areaName()))]),
  onBlockBreak([when(isInArea(eventBlock(), "feed"), cancelEvent())]),
);
```

## Definitions

- The corners are evaluated once, when the engine loads the program. A
  definition whose corners are not two locations in one world is dropped
  with a warning. Definitions are not stored: the script is the source of
  truth.
- Both corner blocks belong to the area. Only the block a player's feet are
  in counts.
- Several boxes with **the same name are one area**: walking from one to the
  other is no transition.

## Enter and leave

It does not matter how a player gets in or out. Walking, a teleport, joining,
respawning, a vehicle and a change of world all count.

- The engine looks at the end of each tick, after everything that moved the
  player. Going in and out again within one tick is no transition, and a
  move or teleport that was cancelled never happened. The handlers run after
  the move, so `locationOf(player())` is the new place, and they cannot
  cancel it; send the player back with `teleport()` instead.
- **Every enter is followed by exactly one leave.** Leaving the server from
  inside an area is a leave (before the `onQuit` handlers), and joining
  inside one is an enter (after the `onJoin` handlers). Only a stop of the
  server is silent: scripts no longer run when it sends the players away.
- When a player goes from one area to another, the leave comes first.
- `eventLocation()` is where the player is now, and `pastEventLocation()`
  the block they were in before; it has no value when the
  engine did not follow them before: when they have just joined, and after a
  reload that brings the first area.
- A reload keeps who is where. Areas that the new program adds or moves are
  entered and left as if the player had moved; one that is gone fires
  nothing.

A program without areas does not look at all. With areas, the cost is one
comparison per player and tick, and the boxes are only searched when a
player has changed blocks.

## Is it inside?

`isInArea(target, name)` takes an entity, a block or a location, and any text
as the name, such as a variable. It looks at the present position, so it is
already true in the statement after a `teleport()`. The name has to match
exactly, in upper and lower case, too; a name that no area has is false.

`examples/areas.ts` and the suite `areas` show and test all of this;
`engine/tests/AreasTest.java` adds the cases with several worlds.
