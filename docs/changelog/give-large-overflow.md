### Fixed: a large `giveItem` to a full inventory (engine)

What does not fit is now dropped in pieces of at most 64. More than 99 items in one piece were lost once their chunk was unloaded, because the server cannot save such a piece.
