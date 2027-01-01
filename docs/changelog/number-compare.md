### Fixed: numbers that are almost equal in the engine

Numbers less than 1e-10 apart are equal in every comparison, as in Skript: `0.1 + 0.2` is `0.3`, and ten times `0.1` is at least `1`. The engine compared them exactly. A negative zero is now equal to zero and is written `-0`.
