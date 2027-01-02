import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  actor,
  actorDisplay,
  addEntityTag,
  argument,
  defineActor,
  emit,
  emitIr,
  hideDisplay,
  isActor,
  isEngineOnlyScript,
  removeActor,
  script,
  setDisplay,
  summonActor,
  victim,
  type ActorDisplay,
} from "../src/index.js";
import { actorcalmScript } from "../examples/actorcalm.js";
import { actorsScript } from "../examples/actors.js";

const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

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

  it("have an option to keep a mob calm", () => {
    const { args } = nodeOf(defineActor("clerk", { type: "villager", calm: true }));
    expect(args).toEqual({ id: "clerk", type: "villager", invulnerable: false, calm: true });
    expect(nodeOf(defineActor("clerk", { type: "villager" })).args).not.toHaveProperty("calm");
    expect(JSON.parse(emitIr(actorcalmScript))).toEqual(JSON.parse(fixture("actorcalm.ir.json")));
    // A mannequin, the default type, has no wishes to begin with.
    expect(() => defineActor("clerk", { calm: true })).toThrow(/calm is for mobs/);
    expect(() => defineActor("clerk", { calm: false })).not.toThrow();
    // @ts-expect-error It is on or off.
    expect(() => defineActor("clerk", { type: "villager", calm: "yes" })).toThrow(/calm/);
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

  it("set up their displays before the spawn handler", () => {
    const top = defineActor(
      "smith",
      {
        displays: {
          name: { text: "Smith", offset: [0, 2.1, 0], billboard: "center" },
          mark: { block: "gold_block", offset: [0, 0, 0], hidden: true },
        },
      },
      (self) => [addEntityTag(self, "npc")],
    );
    const display = { kind: "extExpr", id: "skript-ts:actorDisplay" };
    expect(nodeOf(top).body).toMatchObject([
      {
        id: "skript-ts:attachActorDisplay",
        args: { id: "smith", display: "name", type: "text", x: 0, y: 2.1, z: 0, hidden: false },
      },
      { kind: "setDisplay", target: display, props: [{ prop: "text" }, { prop: "billboard" }] },
      {
        id: "skript-ts:attachActorDisplay",
        args: { display: "mark", type: "block", hidden: true },
      },
      { kind: "setDisplay", target: display, props: [{ prop: "block" }] },
      { kind: "addEntityTag" },
    ]);
  });

  it("refuse displays that cannot be", () => {
    const withDisplay = (name: string, display: object) => () =>
      defineActor("a", { displays: { [name]: display as ActorDisplay } });
    const offset = [0, 0, 0];
    expect(withDisplay("My Name", { text: "x", offset })).toThrow(/invalid display name/);
    expect(withDisplay("sign", { text: "x", offset: [0, 1] })).toThrow(/offset must be/);
    expect(withDisplay("sign", { text: "x", offset: [0, Number.NaN, 0] })).toThrow(/offset/);
    expect(withDisplay("sign", { offset })).toThrow(/needs one of text, block and item/);
    expect(withDisplay("sign", { text: "x", block: "stone", offset })).toThrow(/needs one of/);
    const named = { text: "x", offset, persistent: true };
    expect(withDisplay("sign", named)).toThrow(/persistent/);
    expect(() => hideDisplay(actorDisplay("a", "No"))).toThrow(/invalid display name/);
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
