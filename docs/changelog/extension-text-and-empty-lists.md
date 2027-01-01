### Fixed: extension texts, empty lists and read-back sidebars

Follow-ups to the comparison and raw-text changes (#232), measured against Skript 2.17.1 where Skript behavior is involved:

- An extension's `text()` of a non-text argument is again the value as a text: a missing value is `""`, not `"<none>"`, and a value's own trailing color code is kept. Literals and `fmt()` texts are rendered as before.
- Nothing inside an item (`contentsOf` of an empty bundle, or of a thing that holds nothing) is no value now, like `itemsIn` of an empty inventory. No comparison over an empty list passes any more: `equals(contentsOf(empty bundle), item("diamond"))`, `contains(player(), contentsOf(...))` and `greaterThan(contentsOf(stick), 0)` are all false.
- A sidebar title or line read back (`sidebarTitleOf`, `sidebarLine`) is formatted already, like a name read back: showing it again does not read the tags inside it a second time.
- Probed and documented, no behavior change: `startsWith`, `endsWith`, `replaceAllIn`/`replaceFirstIn` and `splitText` compare texts as written in both runtimes — a formatted text holds § codes, so `&c` does not match in them (use `contains`/`equals`, or search for `§c`). A literal in a console command is sent as written in both runtimes.

See [text operations](/docs/reference/text.md).
