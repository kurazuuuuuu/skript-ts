import { describe, expect, it } from "vitest";
import { fixWorld, resetWorld } from "../src/cli/test-world.js";

/** What Paper 1.21.11 answers. */
function paper(command: string): string {
  const [, name, args] = /^(?:minecraft:)?(\S+) (.*)$/.exec(command)!;
  if (name === "gamerule") return `Gamerule ${args!.replace(" ", " is now set to: ")}`;
  if (name === "difficulty") return "The difficulty has been set to Peaceful";
  if (name === "time") return "Set the time to 1000";
  if (name === "weather") return "Set the weather to clear";
  if (name === "kill") return args!.includes("item") ? "Killed Leather" : "No entity was found";
  return "Unknown or incomplete command, see below for error";
}

/** What Paper 26.4.1 answers; `again` when the world is already as asked for. */
function newerPaper(command: string, again: boolean): string {
  const [, name, args] = /^minecraft:(\S+) (.*)$/.exec(command)!;
  const answer = (): string => {
    if (name === "gamerule") {
      return `Game rule ${args!.replace(" ", again ? " is already set to " : " is now set to ")}`;
    }
    if (name === "difficulty") {
      return again
        ? "The difficulty did not change; it is already set to Peaceful"
        : "The difficulty has been set to Peaceful";
    }
    if (name === "time") {
      return again
        ? "Clock minecraft:overworld is already set to 1000 tick(s)"
        : "Set minecraft:overworld to 1000 tick(s)";
    }
    return paper(command);
  };
  return `System chat: ${answer()}`;
}

/** A console that answers at once. */
function fakeServer(answer: (command: string) => string = paper) {
  const commands: string[] = [];
  const lines: string[] = [];
  return {
    commands,
    logLines: lines,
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
    const good = fakeServer();
    await fixWorld(good);
    expect(good.commands).toContain("minecraft:gamerule spawn_mobs false");

    const old = fakeServer((command) =>
      command.includes("advance_time") ? "Incorrect argument for command" : paper(command),
    );
    await expect(fixWorld(old)).rejects.toThrow(/advance_time/);
  });

  it.each([false, true])("knows the answers of a newer Paper (again: %s)", async (again) => {
    const server = fakeServer((command) => newerPaper(command, again));
    await fixWorld(server);
    await resetWorld(server);
  });

  it("removes what the killed mobs drop as well", async () => {
    const server = fakeServer();
    await resetWorld(server);
    const kills = server.commands.filter((command) => command.includes("kill"));
    expect(kills).toEqual([
      "minecraft:kill @e[type=!minecraft:player]",
      "minecraft:kill @e[type=minecraft:item]",
    ]);
  });

  it("does not care about commands of the scripts with the same names", async () => {
    const server = fakeServer((command) =>
      command.startsWith("minecraft:") ? paper(command) : "a script's answer",
    );
    await fixWorld(server);
    await resetWorld(server);
  });

  it.each(["difficulty", "time", "kill", "weather"])("fails when %s did not work", async (name) => {
    const server = fakeServer((command) =>
      command.startsWith(`minecraft:${name} `) ? "a script's answer" : paper(command),
    );
    await expect(resetWorld(server)).rejects.toThrow(
      new RegExp(`"minecraft:${name} .*" did not work; the server said: .*a script's answer`),
    );
  });

  it("does not take the answer to one kill for both", async () => {
    const server = fakeServer((command) =>
      command.includes("type=minecraft:item") ? "a script's answer" : paper(command),
    );
    await expect(resetWorld(server)).rejects.toThrow(/type=minecraft:item\]" did not work/);
  });
});
