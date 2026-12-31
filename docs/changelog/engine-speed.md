### Changed: the engine is faster

- Variables with text indices, such as names and player UUIDs, are read without raising an exception for each index. Looping over a list of 100 players took about 1.8 ms of server time and now takes about 0.03 ms.
- Lists have an index of their own, so appending to, counting or looping over a list no longer goes through every variable on the server. Appending 1,000 values one after another took about 41 ms and now takes about 1 ms. Each list entry takes up about 50 to 70 bytes more memory, and a list with a single entry about 290 bytes.
- `variables.json` is written in the background, so saving no longer holds up the server. With 50,000 variables, one of them changing every tick, a tick took about 20 ms and now takes 0.6 ms. A hard crash loses what changed since the last complete write began: usually the last tick, and up to 3 ticks in that measurement. See [Engine](/docs/engine.md).
- Loaded scripts take up about half the memory: 1.9 MB instead of 3.7 MB for the examples in this repository. Most statements and expressions also run about 10 to 25% faster.
- An event looks only at the handlers written for it. With 1,000 handlers of other events loaded, finding the ones to run took about 8 µs and now takes about 0.02 µs; this matters for frequent events such as movement.
