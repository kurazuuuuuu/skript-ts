import type { SandboxServer } from "./server.js";

/**
 * The world the behavior suites run in. They share one server, and what
 * the world does by itself reaches them: a slime that spawned next to a
 * bot fights it, an earlier suite's zombie leaves an item behind that
 * the next one picks up. So nothing happens but what a suite asks for,
 * and every suite starts from the same state. A suite that needs night
 * or hostile mobs sets the time or the difficulty itself.
 *
 * All commands carry their namespace: a script may define a /kill or a
 * /weather of its own, which would run instead. And every answer is
 * checked, so that a command that did nothing does not pass unnoticed.
 */
type Console = Pick<SandboxServer, "mark" | "sendCommand" | "waitForLine" | "logLines">;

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
    server.sendCommand(`minecraft:gamerule ${rule} ${value}`);
    const [answer, name, set] = await server.waitForLine(
      /(?:Gamerule|Game rule) (\S+) is (?:now|already) set to:? (\S+)|Incorrect argument for command/,
      30_000,
      mark,
    );
    if (name !== rule || set !== value) {
      throw new Error(`could not set the game rule ${rule} to ${value}: ${answer}`);
    }
  }
}

const KILLED = /\]: (?:System chat: )?(Killed .+|No entity was found)$/;

/**
 * The commands before each suite, with what the server answers to them:
 * Paper 1.21.11, and newer versions, which put "System chat: " in front
 * and word some answers differently (seen on 26.4.1).
 */
const RESET: readonly (readonly [command: string, answer: RegExp])[] = [
  [
    "minecraft:difficulty peaceful",
    /\]: (?:System chat: )?The difficulty (has been set to Peaceful|did not change; it is already set to peaceful)$/i,
  ],
  [
    "minecraft:time set 1000",
    /\]: (Set the time to 1000|System chat: (Set|Clock) \S+ (is already set )?to 1000 tick\(s\))$/,
  ],
  ["minecraft:kill @e[type=!minecraft:player]", KILLED],
  // What those dropped.
  ["minecraft:kill @e[type=minecraft:item]", KILLED],
  ["minecraft:weather clear", /\]: (?:System chat: )?Set the weather to clear$/],
];

/** Before each suite. Reaches the entities in loaded chunks. Throws when a command did not work. */
export async function resetWorld(server: Console): Promise<void> {
  const mark = server.mark();
  for (const [command] of RESET) server.sendCommand(command);
  // The console runs in order: with the last answer, all of them are there.
  // When it does not come, what did come says more than the timeout.
  const cause: unknown = await server.waitForLine(RESET.at(-1)![1], 30_000, mark).then(
    () => undefined,
    (err: unknown) => err,
  );
  const said = server.logLines.slice(mark);
  let from = 0;
  for (const [command, answer] of RESET) {
    const at = said.findIndex((line, i) => i >= from && answer.test(line));
    if (at < 0) {
      throw new Error(`"${command}" did not work; the server said: ${said.join(" | ")}`, {
        cause,
      });
    }
    from = at + 1;
  }
}
