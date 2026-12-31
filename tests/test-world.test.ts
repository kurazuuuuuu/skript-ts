import { describe, expect, it } from "vitest";
import { fixWorld, resetWorld } from "../src/cli/test-world.js";

/** A console that answers at once, with the lines Paper 1.21.11 prints. */
function fakeServer(answer: (command: string) => string) {
  const commands: string[] = [];
  const lines: string[] = [];
  return {
    commands,
    mark: () => lines.length,
    sendCommand(command: string) {
      commands.push(command);
      lines.push(`[02:00:01 INFO]: ${answer(command)}`);
    },
    async waitForLine(re: RegExp, _timeoutMs: number, from = 0) {
      for (const line of lines.slice(from)) {
        const match = re.exec(line);
        if (match !== null) return match;
      }
      throw new Error(`no line matches ${re}`);
    },
  };
}

describe("the world of the behavior suites", () => {
  it("fails when the server does not take a game rule", async () => {
    const set = (command: string): string =>
      command.replace(/^gamerule (\S+) (\S+)$/, "Gamerule $1 is now set to: $2");
    const good = fakeServer(set);
    await fixWorld(good);
    expect(good.commands).toContain("gamerule spawn_mobs false");

    const old = fakeServer((command) =>
      command.includes("advance_time") ? "Incorrect argument for command" : set(command),
    );
    await expect(fixWorld(old)).rejects.toThrow(/advance_time/);
  });

  it("removes what the killed mobs drop as well", async () => {
    const server = fakeServer((command) =>
      command === "weather clear" ? "Set the weather to clear" : "",
    );
    await resetWorld(server);
    const kills = server.commands.filter((command) => command.startsWith("kill"));
    expect(kills).toEqual(["kill @e[type=!minecraft:player]", "kill @e[type=minecraft:item]"]);
  });
});
