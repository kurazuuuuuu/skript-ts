### Fixed: an overwritten container dropped its content on newer versions of Paper (engine)

On Paper 26.4.1, `setBlockAt`, `fillBlocks`, `paint` and a world migration that wrote over a chest, a furnace or another container left its items, and the experience in a furnace, lying around. They disappear with the container now, as on Paper 1.21.11. Nothing changes there.
