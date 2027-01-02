import type {
  Cond,
  EntityExpr,
  EntityExprInput,
  ItemExprInput,
  LocationExprInput,
  Stmt,
  TextExprInput,
  TopLevel,
} from "../../ast.js";
import { requireEntityType } from "../../builder.js";
import { defineBuiltins } from "../../extension.js";
import {
  setDisplay,
  type DisplayChanges,
  type DisplayOptions,
  type ItemDisplayOptions,
  type TextDisplayOptions,
} from "../displays/api.js";

// ---------------------------------------------------------------------------
// Actors (engine-only): entities that belong to the script. The engine keeps
// at most one body per id, never saves it with the world, and brings it back
// or takes it away as docs/reference/actors.md says. The script holds the id,
// not the entity: after a chunk unload the entity would be another one.
// ---------------------------------------------------------------------------

/** Where an actor stands: x, y, z, and optionally the direction it faces in degrees. */
export type ActorPlace =
  | readonly [x: number, y: number, z: number]
  | readonly [x: number, y: number, z: number, yaw: number, pitch?: number];

/** What a display that belongs to an actor shows, with the options of its spawn statement. */
export type ActorDisplay = {
  /** How far it is from the feet of the body, in blocks. It does not turn with the body. */
  offset: readonly [x: number, y: number, z: number];
  /** Whether it waits for showDisplay() (default false). */
  hidden?: boolean;
} & (
  | ({ text: string | TextExprInput } & Omit<TextDisplayOptions, "persistent">)
  | ({ block: string } & Omit<DisplayOptions, "persistent">)
  | ({ item: ItemExprInput } & Omit<ItemDisplayOptions, "persistent">)
);

/** What defineActor() needs to know before the entity exists. */
export interface ActorOptions {
  /** The entity type, as in spawnEntity() (default "mannequin", a player-shaped body). */
  type?: string;
  /** The home of the actor: it is there whenever the chunk is loaded. Without one it only appears with summonActor(). */
  at?: ActorPlace;
  /** The world of `at` (default: the main world). */
  world?: string;
  /** Mannequins only: whose skin to wear, or a texture value (with its signature) from a skin service. */
  skin?: string | { texture: string; signature?: string };
  /** Whether only creative players, `/kill` and the void can hurt it (default false). */
  invulnerable?: boolean;
  /** Whether it turns to the nearest player within 8 blocks (default false). */
  lookAtPlayers?: boolean;
  /**
   * Mobs only: whether it has no wishes of its own (default false). It does not
   * stroll, flee, attack or take up a job, and walks and looks where moveTo(),
   * lookAt() and `lookAtPlayers` tell it.
   */
  calm?: boolean;
  /** Displays by name, which appear, move and go with the body: a name tag, a speech bubble, a mark. */
  displays?: Readonly<Record<string, ActorDisplay>>;
}

const actors = defineBuiltins({
  statements: {
    summonActor: { args: { id: "text", at: "location?" } },
    removeActor: { args: { id: "text" } },
    attachActorDisplay: {
      args: {
        id: "textLiteral",
        display: "textLiteral",
        type: "textLiteral",
        x: "numberLiteral",
        y: "numberLiteral",
        z: "numberLiteral",
        hidden: "booleanLiteral",
      },
    },
  },
  expressions: {
    actor: { args: { id: "text" }, returns: "entity" },
    actorDisplay: { args: { id: "text", display: "text" }, returns: "entity" },
  },
  conditions: {
    isActor: { args: { entity: "entity", id: "text" } },
  },
  events: {
    defineActor: {
      args: {
        id: "textLiteral",
        type: "textLiteral",
        x: "numberLiteral?",
        y: "numberLiteral?",
        z: "numberLiteral?",
        yaw: "numberLiteral?",
        pitch: "numberLiteral?",
        world: "textLiteral?",
        skin: "textLiteral?",
        texture: "textLiteral?",
        signature: "textLiteral?",
        invulnerable: "booleanLiteral",
        lookAtPlayers: "booleanLiteral?",
        calm: "booleanLiteral?",
      },
    },
  },
});

function requireActorId<T>(id: T, what = "actor id"): T {
  if (typeof id === "string" && !/^[a-z][a-z0-9_]*$/.test(id)) {
    throw new RangeError(
      `invalid ${what} "${id}": use lower-case letters, digits and "_", starting with a letter`,
    );
  }
  return id;
}

/** The statements that give a new body one of its displays. */
function attach(
  id: string,
  name: string,
  { offset, hidden = false, ...shown }: ActorDisplay,
): Stmt[] {
  const where = `actor "${id}": display "${name}"`;
  const [x, y, z] = offset;
  if (offset.length !== 3 || !offset.every((n) => Number.isFinite(n))) {
    throw new RangeError(`${where}: offset must be [x, y, z]`);
  }
  const types = (["text", "block", "item"] as const).filter((type) => type in shown);
  const [type] = types;
  if (type === undefined || types.length > 1) {
    throw new RangeError(`${where} needs one of text, block and item`);
  }
  if ("persistent" in shown) {
    throw new RangeError(`${where}: persistent has no use, the engine never saves it`);
  }
  return [
    actors.attachActorDisplay({
      id,
      display: requireActorId(name, "display name"),
      type,
      x,
      y,
      z,
      hidden,
    }),
    setDisplay(actorDisplay(id, name), shown satisfies DisplayChanges),
  ];
}

/**
 * Define an actor: an entity that the engine puts into the world and
 * takes out again. `onSpawn` runs right after each time it appears, to
 * name and equip it; it may take the entity as `self`.
 */
export function defineActor(
  id: string,
  options: ActorOptions,
  onSpawn: readonly Stmt[] | ((self: EntityExpr) => readonly Stmt[]) = [],
): TopLevel {
  const { at, world, skin, invulnerable = false, lookAtPlayers, calm, displays = {} } = options;
  const type = requireEntityType(options.type ?? "mannequin");
  if (
    at !== undefined &&
    !(at.length >= 3 && at.length <= 5 && at.every((n) => Number.isFinite(n)))
  ) {
    throw new RangeError(`actor "${id}": at must be [x, y, z] or [x, y, z, yaw, pitch]`);
  }
  if (world !== undefined && at === undefined) {
    throw new RangeError(`actor "${id}": world belongs to at, which is missing`);
  }
  if (calm === true && type === "mannequin") {
    throw new RangeError(`actor "${id}": calm is for mobs, and a mannequin is none`);
  }
  if (skin !== undefined && type !== "mannequin") {
    throw new RangeError(`actor "${id}": only a mannequin has a skin`);
  }
  if (typeof skin === "string" && !/^\w{1,16}$/.test(skin)) {
    throw new RangeError(`actor "${id}": skin "${skin}" is not a player name`);
  }
  if (typeof skin === "object" && !/^e[wy][A-Za-z0-9+/]+=*$/.test(skin.texture)) {
    // Base64 of the JSON object that a skin service gives out.
    throw new RangeError(`actor "${id}": skin.texture is not a texture value (it is no URL)`);
  }
  const [x, y, z, yaw, pitch] = at ?? [];
  return actors.onDefineActor(
    {
      id: requireActorId(id),
      type,
      x,
      y,
      z,
      yaw,
      pitch,
      world,
      skin: typeof skin === "string" ? skin : undefined,
      texture: typeof skin === "string" ? undefined : skin?.texture,
      signature: typeof skin === "string" ? undefined : skin?.signature,
      invulnerable,
      lookAtPlayers,
      calm,
    },
    [
      ...Object.entries(displays).flatMap(([name, display]) => attach(id, name, display)),
      ...(typeof onSpawn === "function" ? onSpawn(actor(id)) : onSpawn),
    ],
  );
}

/**
 * Make an actor appear, at `at` or else at its home. The body it had is
 * taken away first, so there is never a second one.
 */
export function summonActor(
  id: string | TextExprInput,
  at?: LocationExprInput | EntityExprInput,
): Stmt {
  return actors.summonActor({
    id: requireActorId(id),
    at: at as LocationExprInput | undefined,
  });
}

/** Take an actor out of the world, without a death or drops. It stays away until it is summoned or the scripts are reloaded. */
export function removeActor(id: string | TextExprInput): Stmt {
  return actors.removeActor({ id: requireActorId(id) });
}

/** The entity of an actor, looked up anew each time. No value while it is not in the world. */
export function actor(id: string | TextExprInput): EntityExpr {
  return actors.actor({ id: requireActorId(id) });
}

/** Whether an entity is this actor. Also true in the handler of its death, when actor() has no value any more. */
export function isActor(entity: EntityExprInput, id: string | TextExprInput): Cond {
  return actors.isActor({ entity, id: requireActorId(id) });
}

/**
 * One display of an actor by its name, to change it with setDisplay() or
 * animateDisplay(), or to hide it. No value while the actor has no body. A new body
 * starts with the displays as they are defined.
 */
export function actorDisplay(
  id: string | TextExprInput,
  display: string | TextExprInput,
): EntityExpr {
  return actors.actorDisplay({
    id: requireActorId(id),
    display: requireActorId(display, "display name"),
  });
}
