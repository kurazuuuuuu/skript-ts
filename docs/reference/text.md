# Text operations

Part of the [supported subset](../reference.md).

Texts are core language: the same script runs under Skript
(as emitted `.sk`) and under the engine jar. Every semantic
below was probed against the real Skript 2.17.1 (see the
development log) — several differ from the "obvious" behavior:

- `textLength(t)` counts UTF-16 code units (an emoji counts
  2), like Java strings. A missing text yields no value; an
  empty text has length 0.
- `substring(t, from, to)` is 1-based and inclusive at both
  ends. The range is _fitted_: `from` is clamped up to 1 and
  `to` down to the length, and when the fitted `from` exceeds
  the fitted `to` the result is **no value** (not an empty
  text, never swapped). `firstChars(t, n)` / `lastChars(t, n)`
  are the same rule with the other end pinned, so a count of
  less than 1 yields no value, and 2.5 counts as 2. `charAt(t, i)` is strict instead:
  an index outside 1..length yields no value, and the result
  is a single UTF-16 code unit.
- `upperCase(t)` / `lowerCase(t)` convert case; a missing
  text yields no value. The single-text operations map
  element-wise over a list of texts, like the original's
  plural forms.
- `splitText(t, delim[, caseSensitive])` yields a **list**:
  the delimiter matches literally (never a regex) and
  case-**insensitively** by default; the trailing empty part
  is kept (`a,b,,c,` → 5 parts); an empty text is one empty
  part; an empty delimiter yields one part per character
  plus a trailing empty part; a missing text yields no
  values. The result composes with the list machinery —
  assign it to a list variable to loop it (with
  `loopIndex()`), size it, or read its entries, exactly like
  a list built by hand. (In Skript itself, `size of` and
  `loop` also accept a split directly — a loop over a split
  has no loop-index there; this subset keeps sizes and
  loops list-variable-shaped.)
- `joinText(list[, delim])` concatenates a list's **text**
  elements. Players, numbers and other non-text elements are **skipped**, not converted — joining
  `(1, "x")` yields `"x"`. For players put `nameOf(player())`
  into the list. An empty remainder yields no
  value; the default delimiter is `""`. A split result can
  be joined directly: `joinText(splitText(t, str(",")),
  str("+"))`.
- `contains(a, b)`: for texts, a case-**insensitive**
  substring test (an empty part is always contained); for a
  list container, whether the value equals one of its
  entries, under the comparison rules (so a list with 5
  stones contains neither a bare `item("stone")` nor 3 of
  them). Of a list of values, all must be in there. Any
  other value contains what it equals. For what a player or
  a chest holds use `hasItem`: for some values Skript's
  `contains` changes its answer there. `startsWith` / `endsWith` are case-**sensitive** —
  the asymmetry is the original's own, pinned by probes.
  Of a list every text must start or end that way, and there
  must be one; the same goes for a list as the second operand.
  Missing operands are false, and `not(...)` of
  that is true. All three are leaf conditions with native
  negated forms, so they work in `whileLoop` heads too.
  `startsWith`, `endsWith`, `replaceAllIn`/`replaceFirstIn`
  and `splitText` compare the text **as written** (probed on
  Skript 2.17.1, both runtimes agree): a formatted text
  (`colored(...)`, a name read back with `nameOf` and the
  like) holds § codes, so searching it for `&c` or `<red>`
  finds nothing there — search for `§c`, or use `contains`
  and `equals`, which read the codes however they are
  written. A text as written matches as written:
  `str("&cHello")` starts with `"&c"`.
- `replaceAllIn(var, find, repl[, caseSensitive])` /
  `replaceFirstIn(...)` rewrite the text a scalar variable
  holds: literal, case-insensitive matching by default; an
  empty search text inserts the replacement at every gap
  (all) or at the start (first); a missing or non-text
  target is left untouched.
- Colors: `colored(t)` / `formatted(t)` parse `&` codes
  (including the `&x` hex sequence) and [tags](#tags) such as
  `<red>` and `<bold>` into formatting; `uncolored(t)` /
  `unformatted(t)` strip **all** formatting (colors and styles
  alike), however it is written. Unknown tags, stray closing tags
  and the `&#RRGGBB` form stay literal.

## Codes and tags are read when a text is shown

A text stays as it is written: in `"<red>x"` the tag is five of six
characters. Messages, titles, action bars, boss bars, sidebars, names,
lore and menu titles read the codes and tags of the whole text
(`examples/rawtexts.ts`, both runtimes). So:

- **A text from a player colors your message.** With `<red>hi` or `&chi`,
  `fmt("You said ", argument(1))` is red. Use `uncolored(argument(1))` if
  players shall not do that. In a chat message (`chatMessage()`) only `&`
  codes count, and only inside `fmt()`; `colored(chatMessage())` reads
  the tags, too.
- **Parts can make a tag together**: `fmt("<", name, "> hi")` shows ` hi`
  in red for the name `red`. Write `[` and `]` or `«` and `»` around a name.
- **Count and cut a text before you add colors**:
  `textLength(str("<red>x"))` is 6.
- `colored(t)` and a name that is read back (`nameOf`, `loreOf` and the
  like) are formatted already. They count two characters for a color, equal
  `"&cx"` as well as `"<red>x"`, and do not equal `"x"`. Two texts as
  written are equal only if they are written the same way.

**What stays different**: when `chatMessage()`, `colored(t)` or a name that is
read back is kept in a variable first, a tag that was text in it is read in
the engine and not in Skript. In `executeConsoleCommand`, a text from `colored` or a name has
§ codes in the engine and tags in Skript; write the codes that the command
needs yourself. A boss bar in a text shows its title in color in the engine,
and with the tags as text in Skript. A literal in a console command is sent
as written in both runtimes (probed: `say &cWarning` sends the `&c`
characters, not a color code).

## Tags

These work in both runtimes, in every text that the script writes out
(`examples/texttags.ts`):

| Tag                                                                     | Meaning                                                              |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `<red>`, `<dark_red>`, `<gold>`, ...                                    | the sixteen colors of Minecraft, `gray` also as `grey`               |
| `<orange>`, `<cyan>`, `<pink>`, `<brown>`, ...                          | Skript's own names, also `<light_red>` and `<light red>`             |
| `<#ff8800>`                                                             | any color; write all six digits, as `<#f80>` is `#000f80`            |
| `<color:red>`, `<c:#ff8800>`                                            | the same, but without Skript's own names                             |
| `<bold>`, `<italic>`, `<underlined>`, `<strikethrough>`, `<obfuscated>` | styles; short: `b`, `i`, `u`, `st`, `obf`                            |
| `<!bold>`, `<bold:false>`                                               | without that style                                                   |
| `<reset>`, `<r>`                                                        | ends everything                                                      |
| `<newline>`, `<br>`                                                     | a new line; only in a text without values, written where it is shown |
| `\<red>`                                                                | the tag as text                                                      |

`</red>` ends a tag and every tag inside of it. **A color ends the styles
around it**, so write `<red><bold>`, and not `<bold><red>`.

**Only Skript** reads the other MiniMessage tags: `<gradient:red:blue>`,
`<rainbow>`, `<click:...>`, `<hover:...>`, `<key:...>`, `<lang:...>`,
`<font:...>` and so on. In the engine they stay in the text as they are.
For something to click use [`sendChoices`](choices.md).

`examples/text.ts` exercises all of it — a shout command
with a `!` prefix rule, character surgery, CSV splitting and
joining, text checks, replace demos and the paint commands —
and `examples/behavior/text.behavior.ts` asserts the
observable behavior under both runtimes.

## String escaping

Literal text follows Skript's escaping: `"` is doubled (`""`) and a literal
`%` is doubled (`%%`). This applies to `str()` values, the literal parts of
`fmt()`, and permission strings — never to emitted placeholders.
