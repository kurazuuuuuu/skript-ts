### Added: choices in the chat (engine-only)

`sendChoices` sends a player a line of clickable labels, `onChoice` runs when they click one, and `choiceKey` is the one they clicked. A click counts once, only for the player it was offered to, and only until the time is up. Behavior tests can click them with `chatButtons` and `pressChatButton`. See [Choices in the chat](/docs/reference/choices.md).
