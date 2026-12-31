# Script load order (feedback B4)

Part of the [supported subset](../reference.md).

`loadOrder(n, script(...))` declares a script's load order.
The engine loads scripts in ascending declared order —
undeclared scripts count as 0 and ties fall back to the
relative path — so same-priority event handler order,
duplicate definition resolution and periodical scheduling
order across files are fixed by declaration instead of by
file name. The declaration travels in the IR root
(`loadOrder`); the emitted `.sk` is unchanged. Skript has
no equivalent: it loads `.sk` files in filename order, so
under Skript the handler order across files follows the
file names. `examples/loadorder1.ts` /
`examples/loadorder2.ts` and their behavior suite pin the
difference in both modes.
