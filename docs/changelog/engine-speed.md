### Changed: the engine is faster

- Variables with text indices, such as names and player UUIDs, are read without raising an exception for each index. Looping over a list of 100 players took about 1.8 ms of server time and now takes about 0.03 ms.
