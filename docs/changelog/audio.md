### Added: sound options, instruments and songs

`playSound` takes a volume, a pitch, a category and the players who hear it; `stopSound` and `stopAllSounds` are new. `noteBlock` and `sampler` play notes by name, and `defineSong` plays whole songs written in Tone.js-style notation. See [Sound and music](/docs/reference/audio.md). `playSound(name, at)` emits the same `.sk` and IR as before.

The engine jar changed to match what Skript does with `playSound(name, at)`: a sound at an entity or player now follows it instead of staying where it started, and a name outside the sound registry is sent to the client (for resource packs) instead of being dropped.
