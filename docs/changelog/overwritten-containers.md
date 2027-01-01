### Fixed: an overwritten container dropped its content on newer versions of Paper (engine)

On Paper 26.4.1, `setBlockAt`, `fillBlocks`, `paint` and a world migration that wrote over a chest, a furnace or another container left its items, and the experience in a furnace, lying around. They disappear with the container now, as on Paper 1.21.11. Nothing changes there.

A campfire about to be overwritten loses what is cooking in it the same way now. And one thing to know on the newer versions: even with `physics: false`, a comparator beside a container that is overwritten reads 0, because the container is emptied first so that nothing drops. With `physics: false` on Paper 1.21.11, by contrast, nothing around the overwrite reacts.
