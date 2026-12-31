### Changed: the engine is faster

- Variables with text indices, such as names and player UUIDs, are read without raising an exception for each index. Looping over a list of 100 players took about 1.8 ms of server time and now takes about 0.03 ms.
- Lists have an index of their own, so appending to, counting or looping over a list no longer goes through every variable on the server. Appending 1,000 values one after another took about 41 ms and now takes about 1 ms. Each list entry takes up about 50 to 70 bytes more memory, and a list with a single entry about 290 bytes.
