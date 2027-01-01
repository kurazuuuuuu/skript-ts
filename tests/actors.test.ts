import { describe, expect, it } from "vitest";
import {
  actor,
  addEntityTag,
  argument,
  defineActor,
  emit,
  emitIr,
  isActor,
  isEngineOnlyScript,
  removeActor,
  script,
  setDisplay,
  summonActor,
  victim,
} from "../src/index.js";
import { actorsScript } from "../examples/actors.js";

const nodeOf = (top: ReturnType<typeof defineActor>): Record<string, unknown> => {
  const ir = JSON.parse(emitIr(script(top))) as { body: Record<string, unknown>[] };
  return ir.body[0] as Record<string, unknown>;
};

describe("actors (engine-only)", () => {
  it("have no .sk form", () => {
    expect(isEngineOnlyScript(actorsScript)).toBe(true);
    expect(() => emit(actorsScript)).toThrow(/engine-only/);
  });

  it("are builtin extension nodes with literal options", () => {
    const home = defineActor("smith", {
      at: [10.5, 64, -3.5, 180],
      world: "town",
      skin: "jeb_",
      invulnerable: true,
    });
    expect(nodeOf(home)).toMatchObject({
      kind: "extEvent",
      id: "skript-ts:defineActor",
      args: {
        id: "smith",
        type: "mannequin",
        x: 10.5,
        y: 64,
        z: -3.5,
        yaw: 180,
        world: "town",
        skin: "jeb_",
        invulnerable: true,
      },
      body: [],
    });
    const { args } = nodeOf(defineActor("golem", { type: "Iron_Golem" }));
    expect(args).toEqual({ id: "golem", type: "iron golem", invulnerable: false });
    const skin = { texture: "eyJ0ZXh0dXJlcyI6e319", signature: "c2lnbmF0dXJl" };
    expect(nodeOf(defineActor("smith", { skin })).args).toMatchObject(skin);
  });

  it("hand their entity to the spawn handler", () => {
    const given = defineActor("smith", {}, (self) => [addEntityTag(self, "npc")]);
    const looked = defineActor("smith", {}, [addEntityTag(actor("smith"), "npc")]);
    expect(nodeOf(given).body).toMatchObject([
      { kind: "addEntityTag", target: { kind: "extExpr", id: "skript-ts:actor" } },
    ]);
    const plain = (top: ReturnType<typeof defineActor>): string =>
      JSON.stringify(nodeOf(top), (key, value: unknown) => (key === "loc" ? undefined : value));
    expect(plain(given)).toBe(plain(looked));
    // A display is an entity like any other.
    defineActor("sign", { type: "text display" }, (self) => [setDisplay(self, { text: "Open" })]);
  });

  it("refuse what cannot work", () => {
    for (const id of ["Smith", "1st", "a-b", "", "a b"]) {
      expect(() => defineActor(id, {}), id).toThrow(RangeError);
      expect(() => summonActor(id), id).toThrow(RangeError);
      expect(() => removeActor(id), id).toThrow(RangeError);
      expect(() => actor(id), id).toThrow(RangeError);
      expect(() => isActor(victim(), id), id).toThrow(RangeError);
    }
    expect(() => defineActor("a", { type: "iron-golem" })).toThrow(/entity type/);
    expect(() => defineActor("a", { at: [0, Number.NaN, 0] })).toThrow(/at must be/);
    // @ts-expect-error A place has at most five numbers.
    expect(() => defineActor("a", { at: [0, 0, 0, 0, 0, 0] })).toThrow(/at must be/);
    expect(() => defineActor("a", { world: "town" })).toThrow(/world belongs to at/);
    expect(() => defineActor("a", { type: "villager", skin: "jeb_" })).toThrow(/mannequin/);
    expect(() => defineActor("a", { skin: "not a name" })).toThrow(/player name/);
    for (const texture of ["", "http://textures.minecraft.net/texture/abc"]) {
      expect(() => defineActor("a", { skin: { texture } })).toThrow(/texture value/);
    }
    // Computed ids are only known on the server.
    expect(() => summonActor(argument(1))).not.toThrow();
  });
});
