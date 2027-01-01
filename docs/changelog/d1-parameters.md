### Fixed: players, locations and items in a D1 query

**If you save such values with `cfD1Query`, the saved text changes.** A value in the query that is not a text, a number or a boolean is now sent as the text that the script shows for it, as `dbExecute` does. Before, D1 got the internal form of the server:

| In the query                     | Before                                                                           | Now                                                     |
| -------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `player()`                       | `CraftPlayer{name=Alex, uuid=...}`                                               | `Alex`                                                  |
| `worldOf(player())`              | `CraftWorld{name=world}`                                                         | `world`                                                 |
| `locationOf(player())`           | `Location{world=CraftWorld{name=world},x=-8.5,y=-60.0,z=-0.5,pitch=0.0,yaw=0.0}` | `x: -8.5, y: -60, z: -0.5, yaw: 0, pitch: 0 in 'world'` |
| `withAmount(item("diamond"), 3)` | `ItemStack{DIAMOND x 3}`                                                         | `3 diamonds`                                            |

Rows that are in the database already keep the old text, so a query such as `where player = ` with `player()` does not find them until you change them. Scripts that send `nameOf(player())` or `uuidOf(player())` are not affected. See [D1 queries](/docs/reference/cloudflare.md#cloudflare-d1-queries).
