### Fixed: the engine reads color codes and tags when a text is shown

The engine read the codes and tags of the texts in a script at load, and never those of other texts. As in Skript, a text now stays as it is written until a message, a title, a name or the like shows it ([#180](https://github.com/kurazuuuuuu/skript-ts/issues/180)):

- `&c` and `<red>` in a command argument or a variable now color the message. Use `uncolored(argument(1))` where players shall not color anything. It now also removes what only appears when something else is gone, as in `<<red>red>` and `&&cc`.
- `fmt("<", name, ">")` is a tag when `name` is `red`.
- `textLength(str("<red>x"))` is 6 and not 3, and `firstChars`, `splitText`, `contains` and the like work on the text as it is written.
- `str("&cx")` and `str("<red>x")` are no longer equal; `colored(str("<red>x"))` equals both.

See [when codes and tags are read](/docs/reference/text.md#codes-and-tags-are-read-when-a-text-is-shown).
