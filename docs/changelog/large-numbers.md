### Fixed: whole numbers from 1000000000000000 on in the engine

The engine wrote them as `1.0E15`. It writes all digits now, like Skript.

The same digits are now the index of a variable (`variable("seen", n)`). An entry that an older version saved under such an index keeps its old name, `1.0E15`, and is not found any more.
