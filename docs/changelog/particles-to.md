### Added: particles for one player, and trails

`to` shows particles to one player or a list of players only, in `spawnParticle`, `spawnParticles`, `particleShape` and `animateParticles` (same world, within 512 blocks; an empty or far viewer sees nothing). A `"TRAIL"` particle, which used to fail for want of data, takes `trail: { target, color, ticks }` and glides there; `spawnParticles` and the shape builders reject it. See [Particles and fireworks](/docs/reference/particles.md).
