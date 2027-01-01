import { describe, expect, it } from "vitest";
import {
  emit,
  emitIr,
  give,
  greaterOrEqual,
  isEngineOnlyScript,
  player,
  script,
  send,
  str,
  type TopLevel,
  when,
} from "../src/index.js";
import { type BossOptions, defineBoss } from "../src/addons/boss/index.js";
import { bossScript } from "../examples/boss.js";

const arena = { center: [0, 64, 0], radius: 10 } as const;
const defeated = (): never[] => [];
const boss = (options: Partial<BossOptions<string, string>>) =>
  defineBoss("troll", {
    type: "zombie",
    name: "Troll",
    health: 5000,
    arena,
    phases: { calm: { below: 1 } },
    defeated,
    ...options,
  });
const ir = (definitions: readonly TopLevel[]): string => emitIr(script(...definitions));
const simple = () =>
  defineBoss("troll", {
    type: "zombie",
    name: "Troll",
    health: 5000,
    arena,
    phases: {
      calm: { below: 1, skills: { roar: { everyTicks: 20, run: () => [] } } },
      rage: { below: 0.5, skills: { stomp: { everyTicks: 40, run: () => [] } } },
    },
    defeated,
  });

describe("bosses (engine-only)", () => {
  it("drops what a player has no room for, wherever the give() is", () => {
    const { definitions } = boss({
      defeated: (p, share) => [
        give(p, "gold ingot", 200),
        when(greaterOrEqual(share, 0.5), give(p, "diamond", 1)),
        send(p, "paid"),
      ],
    });
    const text = ir(definitions);
    expect(text).not.toContain('"kind":"give"');
    expect(text.match(/"kind":"giveItem"/g)).toHaveLength(2);
    expect(text).toContain('"gold ingot"');
    expect(text).toMatch(/"value":200\b/);
  });

  it("have no .sk form", () => {
    expect(isEngineOnlyScript(bossScript)).toBe(true);
    expect(() => emit(bossScript)).toThrow(/engine-only/);
  });

  it("scale the damage only when the entity cannot have the health", () => {
    expect(ir(boss({ health: 1024 }).definitions)).not.toContain('"setDamage"');
    expect(ir(boss({ health: 1025 }).definitions)).toContain('"setDamage"');
  });

  it("know their phases and skills by name", () => {
    const troll = simple();
    troll.goTo("rage");
    troll.inPhase("calm");
    troll.use("roar");
    troll.use("stomp");
    // @ts-expect-error -- "raeg" is not a phase
    expect(() => troll.goTo("raeg")).toThrow('"raeg" is not a phase');
    // @ts-expect-error -- "clam" is not a phase
    expect(() => troll.inPhase("clam")).toThrow('"clam" is not a phase');
    // @ts-expect-error -- "raor" is not a skill
    expect(() => troll.use("raor")).toThrow('"raor" is not a skill');
  });

  it("know them inside their callbacks, too", () => {
    expect(() =>
      defineBoss("troll", {
        type: "zombie",
        name: "Troll",
        health: 100,
        arena,
        phases: {
          calm: {
            below: 1,
            // @ts-expect-error -- "raeg" is not a phase
            enter: (b) => [b.goTo("raeg")],
            skills: { roar: { everyTicks: 20, run: (b) => [b.goTo("rage"), b.use("roar")] } },
          },
          rage: { below: 0.5 },
        },
        defeated,
      }),
    ).toThrow('"raeg" is not a phase');
  });

  it.each([
    [{ health: 0 }, "health must be above 0"],
    [{ health: Number.NaN }, "health must be above 0"],
    [{ name: " " }, "name must not be empty"],
    [{ minShare: 2 }, "minShare must be from 0 to 1"],
    [{ arena: { center: [0, 64, 0], radius: 0 } }, "arena.radius must be above 0"],
    [{ arena: { center: [0, Number.NaN, 0], radius: 5 } }, "arena.center must be [x, y, z]"],
    [{ phases: {} }, "phases must not be empty"],
    [{ phases: { calm: { below: 0.9 } } }, 'the first phase, "calm", must have below: 1'],
    [{ phases: { calm: { below: 1 }, rage: { below: 1 } } }, "less than 1, not 1"],
    [{ phases: { calm: { below: 1 }, rage: { below: 0 } } }, "must be above 0"],
    [{ phases: { Calm: { below: 1 } } }, 'invalid phase name "Calm"'],
    [
      { phases: { calm: { below: 1, skills: { roar: { everyTicks: 0, run: () => [] } } } } },
      "everyTicks must be a whole number of at least 1",
    ],
    [
      {
        phases: {
          calm: { below: 1, skills: { roar: { everyTicks: 20, run: () => [] } } },
          rage: { below: 0.5, skills: { roar: { everyTicks: 10, run: () => [] } } },
        },
      },
      'the skill "roar" is in two phases',
    ],
  ] satisfies [Partial<BossOptions<string, string>>, string][])("reject %j", (options, message) => {
    expect(() => boss(options)).toThrow(message);
  });

  it("reject a bad id, and player() where there is no event", () => {
    expect(() => defineBoss("Troll", { ...simpleOptions(), defeated })).toThrow("invalid boss id");
    expect(() => boss({ defeated: () => [send(player(), str("Well done"))] })).toThrow(
      'boss "troll": defeated must use the player it is given, not player()',
    );
  });
});

function simpleOptions() {
  return { type: "zombie", name: "Troll", health: 1, arena, phases: { calm: { below: 1 } } };
}
