# The player list (Tab)

Part of the [supported subset](../reference.md).

What Tab shows: the header above and the footer below the
list, each player's name in the list, and each player's
relative order in it. **Engine-only**: a script using this has
no `.sk` form (new features are engine-only, and the `.sk`
output is fixed). `examples/tablist.ts` and its behavior suite
pin what follows, on Paper 1.21.11, by the packets a client
receives (`playerlist_header`, and the name and `listPriority`
in `player_info`).

```ts
setTabList(player(), { header: "<gold>Welcome", footer: "§7have fun" });
setTabName(player(), fmt("<gold>[VIP] ", player()));
setTabOrder(player(), 10);
resetTabName(player());
```

| TypeScript                                 | Meaning                                                                                                                                  |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `setTabList(player, { header?, footer? })` | shows the given header and footer above and below that player's list; a side left out keeps what it shows, an empty text clears its side |
| `setTabName(player, text)`                 | the player's name in the list (only there: the name over the head and in chat are untouched); an empty text leaves the list entry blank  |
| `resetTabName(player)`                     | the name in the list goes back to the player's name                                                                                      |
| `setTabOrder(player, number)`              | the player's relative order in the list; a larger number is shown above a smaller one, and `0` is the order a player joins with          |

- The texts go through the same showing path as `send`,
  `setSidebar` and the action bar, so `fmt()` parts, `<#RRGGBB>`
  tags, `§` codes and `&` codes all behave alike. A new line is
  a `\n` in the text, or `<newline>` in a text written out
  where it is shown, exactly as there.
- The header and footer are the viewer's own: setting them for
  one player shows them only to that player. The name and the
  order belong to the player the list is about, so every other
  player sees them in that player's entries — including a
  player who joins later, whose joining info carries the name
  and the order as they stand then.
- The order a player joins with is `0`: set `0` to go back to
  it. Numbers are rounded (`1.4` is `1`, `1.5` is `2`).

## When nothing changes

The statement does nothing, and the statements after it still
run, when:

- the target is no player (no value, not a player at all, or
  has already left);
- a given header, footer or name has no value (for
  `setTabList` the whole statement then changes nothing, even
  the side that had a value);
- the order is no number (a text, or no value), rounds below
  zero (Paper refuses a negative order), or is not finite or
  outside the int range.

## The order

- A larger number is shown above a smaller one; `0` is the
  order a player joins with, so set `0` to go back to it.
- Setting it sends the new order to everyone who can see the
  player, the player included; nobody leaves the list for it.
- Equal orders are not separated on the wire: the entries
  arrive in join order, and the final tie (teams change
  neither the values nor their delivery) is the client's to
  decide.

## Reloading, rejoining, restarting

Nothing restores these by itself; what survives is:

|                   | `/skript-ts reload`                                                                                                   | the player rejoins                     | the server restarts |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------- |
| header and footer | stays (nothing is resent, so the client keeps the last packet; a one-sided set afterwards still keeps the other side) | gone (the new connection starts empty) | gone                |
| name in the list  | stays (a player joining after the reload still receives it)                                                           | gone (back to the player name)         | gone                |
| order             | stays                                                                                                                 | gone (back to `0`)                     | gone                |

So set them where the player (re)joins, as this shape does;
a script reload needs no re-setting:

```ts
onJoin([
  setTabList(player(), { header: "<gold>Welcome", footer: "§7have fun" }),
  setTabName(player(), fmt("<gold>[VIP] ", player())),
  setTabOrder(player(), 10),
]);
```
