import type { SandboxServer } from "./server.js";

/**
 * The world the behavior suites run in. They share one server, and what
 * the world does by itself reaches them: a slime that spawned next to a
 * bot fights it, an earlier suite's zombie leaves an item behind that
 * the next one picks up. So nothing happens but what a suite asks for,
 * and every suite starts from the same state. A suite that needs night
 * or hostile mobs sets the time or the difficulty itself.
 */
type Console = Pick<SandboxServer, "mark" | "sendCommand" | "waitForLine">;

const GAMERULES = {
  spawn_mobs: "false",
  spawn_patrols: "false",
  spawn_wandering_traders: "false",
  advance_time: "false",
  advance_weather: "false",
  random_tick_speed: "0",
};

/** Once per server start. Throws when the server does not know a rule. */
export async function fixWorld(server: Console): Promise<void> {
  for (const [rule, value] of Object.entries(GAMERULES)) {
    const mark = server.mark();
    server.sendCommand(`gamerule ${rule} ${value}`);
    const [answer] = await server.waitForLine(
      /Gamerule \S+ is now set to: \S+|Incorrect argument for command/,
      30_000,
      mark,
    );
    if (answer !== `Gamerule ${rule} is now set to: ${value}`) {
      throw new Error(`could not set the game rule ${rule} to ${value}: ${answer}`);
    }
  }
}

/** Before each suite. Reaches the entities in loaded chunks. */
export async function resetWorld(server: Console): Promise<void> {
  const mark = server.mark();
  server.sendCommand("difficulty peaceful");
  server.sendCommand("time set 1000");
  server.sendCommand("kill @e[type=!minecraft:player]");
  // What those dropped.
  server.sendCommand("kill @e[type=minecraft:item]");
  server.sendCommand("weather clear");
  // The console runs in order, so the last answer stands for all.
  await server.waitForLine(/Set the weather to clear/, 30_000, mark);
}
