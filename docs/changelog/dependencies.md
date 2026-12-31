### Changed: mineflayer is now an optional peer dependency

The behavior-test bot library moved out of `dependencies` into an optional peer dependency (kept as a devDependency in this repository). Production installs no longer download its `minecraft-data` tree: measured install size drops from ~592 MB to ~49 MB. `build` and `verify --no-behavior` work without it; a behavior run that finds it missing stops and prints the install command (`pnpm add -D mineflayer`). See [Build & verify CLI](/docs/verification.md).
