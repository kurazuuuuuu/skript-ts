# Item models

Part of the [supported subset](../reference.md).

Gives any item the look of any model, also one from a resource pack
that skript-ts did not build. **Engine-only**: a script using this has
no `.sk` form. `examples/itemmodel.ts` and its behavior suite pin what
the server does, on Paper 1.21.11.

```ts
giveItem(player(), withName(withItemModel(item("book"), str("demo:relic")), str("Relic")));

setItemModel(variable("relic"), str("demo:relic_awake")); // change
setItemModel(variable("relic"), str("")); // remove
```

| TypeScript                   | Meaning                                                    |
| ---------------------------- | ---------------------------------------------------------- |
| `withItemModel(item, model)` | the item with this model; composes like `withName`         |
| `setItemModel(var, model)`   | changes the model of the item a scalar variable holds      |
| `itemModelOf(item)`          | the model as text, no value without one (has a `.sk` form) |

The model is the id of an item definition of the pack: `demo:relic` is
`assets/demo/items/relic.json`. It is the item's `item_model` component.

- An id without a namespace means `minecraft:`.
- **An empty text or no value removes the component**, so the item
  looks like its type again. This differs from `withName`, where a name
  with no value changes nothing.
- A text that is no valid id (capital letters, spaces) and a value that
  is no text change nothing. The log says so once for each text.
- The server does not know which models exist. A misspelled id is not
  noticed, and a client without the model shows the missing-model cube.
- Name, lore, amount and the other components stay.
  `withItemModel` leaves the item it is given as it was.
- `setItemModel` turns the bare name of an item into a stack first, and
  leaves a variable without an item untouched.
- The model is saved with the item in a variable, and there after a
  restart.
- It counts when two items are [compared](items.md): an item with a
  model on the right only equals one with the same model.

For items of a pack that the project itself defines, use
[`customItem`](resource-packs.md#resource-packs-model-assignment-and-giving-rp-2):
there the build checks the id.
