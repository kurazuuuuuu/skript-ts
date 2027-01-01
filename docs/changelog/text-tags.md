### Added: colors by number and more tags in texts (engine)

`<#ff8800>`, `<color:#ff8800>`, `<orange>` and the other color names of Skript, `<!bold>`, `<newline>` and some short forms stood in the text as they were written, while Skript reads them. They now work in the engine, too. A color tag now ends the styles around it, as in Skript: write `<red><bold>`, and not `<bold><red>`.

`<gradient:...>`, `<rainbow>`, `<click:...>` and `<hover:...>` are still only read by Skript. See [the tags](/docs/reference/text.md#tags).

For behavior tests there is `bot.formattedMessage(index)`, a message with its colors and styles.
