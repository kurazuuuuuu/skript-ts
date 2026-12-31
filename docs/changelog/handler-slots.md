### Fixed: handlers of one priority slot all run after a cancel (engine)

Once an event was cancelled, the engine ran no other handler. The real Skript looks at the state once per priority slot: the handlers of the same slot still run, and only the later slots do not. The engine now does the same, and so do the texts of the reference. A handler that must not run for a cancelled event belongs in a later slot than the one that cancels (`priority: "highest"`), or begins with `stopIf(eventCancelled())`. See [Event cancellation state and handler priority](/docs/reference/events.md).
