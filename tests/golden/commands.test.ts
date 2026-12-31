import { describe, expect, it } from "vitest";
import { argument, broadcast, cmdArg, command, emit, script, str } from "../../src/index.js";
import { kitScript } from "../../examples/kit.js";
import { commandsScript } from "../../examples/commands.js";
import { cooldownScript } from "../../examples/cooldown.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("kit", () => {
    expect(emit(kitScript)).toBe(fixture("kit.sk"));
  });
  it("commands", () => {
    expect(emit(commandsScript)).toBe(fixture("commands.sk"));
  });
  it("cooldown", () => {
    expect(emit(cooldownScript)).toBe(fixture("cooldown.sk"));
  });
});

describe("commands", () => {
  it("no argument", () => {
    expect(emit(script(command("home", null, [broadcast(str("x"))])))).toBe(
      'command /home:\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("optional text argument uses [<text>]", () => {
    expect(emit(script(command("msg", "text", [broadcast(str("x"))])))).toBe(
      'command /msg [<text>]:\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("required player argument uses <player>", () => {
    expect(emit(script(command("tp", "player", [broadcast(str("x"))], false)))).toBe(
      'command /tp <player>:\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("integer argument", () => {
    expect(emit(script(command("give2", "integer", [broadcast(str("x"))])))).toBe(
      'command /give2 [<integer>]:\n    trigger:\n        broadcast "x"\n',
    );
  });
});

describe("commands (phase 20)", () => {
  it("multiple typed arguments, required and optional", () => {
    expect(
      emit(
        script(
          command(
            "mix",
            [cmdArg("player"), cmdArg("integer", true), cmdArg("text")],
            [broadcast(str("x"))],
          ),
        ),
      ),
    ).toBe('command /mix <player> [<integer>] <text>:\n    trigger:\n        broadcast "x"\n');
  });
  it("the newer argument types, with offline player spelled as two words", () => {
    expect(
      emit(
        script(
          command(
            "types",
            [cmdArg("number"), cmdArg("boolean"), cmdArg("item"), cmdArg("offlinePlayer")],
            [broadcast(str("x"))],
          ),
        ),
      ),
    ).toBe(
      'command /types <number> <boolean> <item> <offline player>:\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("permission, usage and aliases sections precede the trigger", () => {
    expect(
      emit(
        script(
          command("adm", [cmdArg("integer")], [broadcast(str("x"))], {
            permission: "test.admin",
            usage: "/adm <n>",
            aliases: ["/ad2", "ad3"],
          }),
        ),
      ),
    ).toBe(
      'command /adm <integer>:\n    permission: test.admin\n    usage: /adm <n>\n    aliases: /ad2, ad3\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("options also attach to the legacy single-argument form", () => {
    expect(
      emit(script(command("one", "text", [broadcast(str("x"))], { permission: "test.one" }))),
    ).toBe(
      'command /one [<text>]:\n    permission: test.one\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("an unknown argument type and a boolean fourth argument are rejected", () => {
    expect(() => cmdArg("bogus" as never)).toThrow(RangeError);
    expect(() => command("x", [cmdArg("text")], [broadcast(str("x"))], true as never)).toThrow(
      RangeError,
    );
  });
});

describe("commands (feedback C6: cooldown + executable by)", () => {
  it("all four options emit after the phase-20 sections, before the trigger", () => {
    expect(
      emit(
        script(
          command("full", [], [broadcast(str("x"))], {
            permission: "test.full",
            cooldown: 5,
            cooldownMessage: "please wait",
            cooldownBypass: "test.full.bypass",
            executableBy: "players",
          }),
        ),
      ),
    ).toBe(
      'command /full:\n    permission: test.full\n    cooldown: 5 seconds\n    cooldown message: please wait\n    cooldown bypass: test.full.bypass\n    executable by: players\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("a fractional cooldown prints plainly, like a timespan literal", () => {
    expect(emit(script(command("frac", [], [broadcast(str("x"))], { cooldown: 2.5 })))).toBe(
      'command /frac:\n    cooldown: 2.5 seconds\n    trigger:\n        broadcast "x"\n',
    );
  });
  it('executableBy "console" and "both" spellings', () => {
    expect(
      emit(script(command("conly", [], [broadcast(str("x"))], { executableBy: "console" }))),
    ).toBe('command /conly:\n    executable by: console\n    trigger:\n        broadcast "x"\n');
    expect(emit(script(command("both", [], [broadcast(str("x"))], { executableBy: "both" })))).toBe(
      'command /both:\n    executable by: players and console\n    trigger:\n        broadcast "x"\n',
    );
  });
  it("bad cooldown / message / bypass / executableBy values are rejected", () => {
    const body = [broadcast(str("x"))];
    expect(() => command("x", [], body, { cooldown: 0 })).toThrow(RangeError);
    expect(() => command("x", [], body, { cooldown: -1 })).toThrow(RangeError);
    expect(() => command("x", [], body, { cooldown: Number.NaN })).toThrow(RangeError);
    expect(() => command("x", [], body, { cooldown: Number.POSITIVE_INFINITY })).toThrow(
      RangeError,
    );
    expect(() => command("x", [], body, { cooldownMessage: "" })).toThrow(RangeError);
    expect(() => command("x", [], body, { cooldownMessage: "two\nlines" })).toThrow(RangeError);
    expect(() => command("x", [], body, { cooldownBypass: "" })).toThrow(RangeError);
    expect(() => command("x", [], body, { cooldownBypass: "has space" })).toThrow(RangeError);
    expect(() => command("x", [], body, { executableBy: "op" as never })).toThrow(RangeError);
  });
});

describe("api guards", () => {
  it("argument() rejects index 0 and non-integers", () => {
    expect(() => argument(0)).toThrow(RangeError);
    expect(() => argument(1.5)).toThrow(RangeError);
  });
});
