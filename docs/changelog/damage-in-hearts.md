### Changed: `damageAmount()` and `setDamage()` are in hearts under the engine, too

The engine read and wrote the server's health points, twice the number of the real Skript 2.17.1, whose `damage` is in hearts like `health`. A script that ran on the engine and compared `damageAmount()` with `healthOf(...)` times two, or passed `setDamage()` health points, has to halve these numbers; `setDamage(times(damageAmount(), n))` stays as it is. Under Skript nothing changes.
