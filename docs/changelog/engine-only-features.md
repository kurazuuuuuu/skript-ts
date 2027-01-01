### Changed: new features are for the engine only

skript-ts began as Skript in TypeScript, and still writes `.sk` files. What can be written to them is now fixed: everything that has a `.sk` form keeps it, and bugs in it are fixed in both runtimes, but new features exist in the engine only. Nothing changes for existing scripts. The [reference](/docs/reference.md#the-sk-output) says how to tell which is which, and [Extensions](/docs/extensions.md#where-a-feature-goes) what belongs in the core, in an addon and in a game.

The README no longer calls a version guaranteed. It lists the versions the tests run on: Paper 1.21.11, Java 21 and Skript 2.17.1.
