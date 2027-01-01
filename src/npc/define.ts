import type { EntityExpr, PlayerExpr, Stmt, TextExprInput, TopLevel } from "../ast.js";
import { equals, type CondLike } from "../builder.js";
import {
  actor,
  defineActor,
  isActor,
  type ActorDisplay,
  type ActorOptions,
} from "../features/actors/api.js";
import { clickedEntity, onRightClick } from "../features/block-events/api.js";
import { cancelEvent } from "../features/event-values/api.js";
import { choiceKey, onChoice, sendChoices } from "../features/choices/api.js";
import { and, lessOrEqual, not } from "../features/conditions/api.js";
import { ifElse, stopIf, wait, when } from "../features/control/api.js";
import { setCustomName, setCustomNameVisible } from "../features/entities/api.js";
import { uuidOf } from "../features/items/api.js";
import { distanceBetween } from "../features/mob-control/api.js";
import { send } from "../features/messages/api.js";
import { fmt, player, str } from "../features/values/api.js";
import { add, deleteVar, isSet, localVar, memoryVar, set } from "../features/variables/api.js";
import { createdNpcs } from "./created.js";

type Key<T> = Extract<keyof T, string>;

/**
 * Where a conversation goes: the first node whose condition holds, or a
 * node without a condition as the last entry. If none holds, the NPC says
 * nothing.
 */
export type NpcPath<Node extends string = string> = (
  player: PlayerExpr,
) => readonly (readonly [condition: CondLike, node: Node] | Node)[];

/** One answer the player can click. */
export interface NpcChoice<Node extends string = string> {
  /** The text to click, with color codes. */
  label: string | TextExprInput;
  /**
   * The node the NPC goes on with, or conditions that choose it once
   * `run` is done, written like `open`; `null` ends the conversation.
   */
  to: Node | NpcPath<Node> | null;
  /** Runs first when the player clicks. `player()` is that player. */
  run?: readonly Stmt[];
}

/** What the NPC says at one point of the conversation, and the answers it offers. */
export interface NpcNode<Node extends string = string> {
  /** The lines, one after the other. `player()` is the player the NPC talks to. */
  say: readonly (string | TextExprInput)[];
  /** The answers by name, shown after the last line. Without any the conversation ends there. */
  choices?: Readonly<Record<string, NpcChoice<Node>>>;
}

export interface NpcOptions<D extends Readonly<Record<string, unknown>>> extends Pick<
  ActorOptions,
  "world" | "skin" | "lookAtPlayers" | "displays"
> {
  /** Where the NPC stands, as for `defineActor()`: x, y, z, and optionally its direction. */
  at: NonNullable<ActorOptions["at"]>;
  /** The name over its head and in front of its lines, with color codes. */
  name: string;
  /**
   * What it is, as a second line under the name. The two lines are then a
   * text display of the actor, called "nameplate", and the body itself has no name.
   */
  role?: string | TextExprInput;
  /** Runs each time the NPC appears, for example to equip it. */
  onSpawn?: (self: EntityExpr) => readonly Stmt[];
  /** Where a conversation starts. If no condition holds, the NPC does not answer. */
  open: NpcPath<Key<NoInfer<D>>>;
  /** Everything the NPC can say, by node. */
  dialog: { readonly [K in keyof D]: NpcNode<Key<NoInfer<D>>> };
  /** What a line looks like in the chat (default: `name: line`). */
  format?: (line: TextExprInput) => TextExprInput;
  /** The time between two lines (default 1.5). */
  secondsPerLine?: number;
  /** How long the choices can be clicked (default 60). */
  secondsToChoose?: number;
  /** How near the player has to be when they click a choice, in blocks (default 8); `Infinity` for anywhere while the NPC is there. */
  range?: number;
}

/** An NPC: the definitions to put in one script, and its entity for any script. */
export interface Npc {
  readonly id: string;
  /** Put these in exactly one `script(...)`. */
  readonly definitions: readonly TopLevel[];
  /** The body, looked up anew each time. No value while its chunk is not loaded. */
  entity(): EntityExpr;
}

/** Text equality and variable names ignore case, so names that differ only by case would be one. */
const NAME = /^[a-z][a-z0-9_]*$/;

/** The nodes a conversation can go on with, in order, each with its condition or null for always. */
function stepsOf(
  id: string,
  where: string,
  to: NpcChoice["to"],
): readonly (readonly [CondLike | null, string])[] {
  if (to === null) return [];
  // In a dialog the types do not know, for example from a file.
  if (typeof to !== "string" && typeof to !== "function") {
    throw new RangeError(`npc "${id}": ${where} needs the node to go on with, or null`);
  }
  const steps = (typeof to === "string" ? [to] : to(player())).map((step) =>
    typeof step === "string" ? ([null, step] as const) : step,
  );
  if (steps.slice(0, -1).some(([condition]) => condition === null)) {
    throw new RangeError(`npc "${id}": ${where} can only end with a node without a condition`);
  }
  return steps;
}

/** Where the name over a player-shaped body is, in blocks above its feet. */
const NAMEPLATE_HEIGHT = 2.1;

/** Check what the types cannot see: a dialog read from a file, and nodes that nothing leads to. */
function requireDialog(
  id: string,
  dialog: Readonly<Record<string, NpcNode>>,
  starts: readonly string[],
): void {
  const fail = (message: string): never => {
    throw new RangeError(`npc "${id}": ${message}`);
  };
  const seen = new Set<string>();
  const visit = (name: string, where: string): void => {
    if (!Object.hasOwn(dialog, name)) fail(`${where} names "${name}", which is not in the dialog`);
    if (seen.has(name)) return;
    seen.add(name);
    for (const [key, { to }] of Object.entries((dialog[name] as NpcNode).choices ?? {})) {
      if (!NAME.test(key)) fail(`invalid choice name "${key}" in "${name}"`);
      const where = `the choice "${key}" in "${name}"`;
      for (const [, node] of stepsOf(id, where, to)) visit(node, where);
    }
  };
  for (const name of Object.keys(dialog)) {
    if (!NAME.test(name)) fail(`invalid node name "${name}"`);
  }
  for (const start of starts) visit(start, "open");
  for (const name of Object.keys(dialog)) {
    if (!seen.has(name)) fail(`nothing leads to "${name}"`);
  }
}

/**
 * Define an NPC (engine-only): a body that stands at its place, and a
 * conversation for whoever clicks it. An NPC knows nothing about quests
 * or shops; the conditions of `open` and the statements in `run` connect
 * it to them.
 *
 * A player is in one conversation at a time. Each has a number, and after
 * every wait the lines stop if the player has another number by then.
 */
export function defineNpc<const D extends Readonly<Record<string, unknown>>>(
  id: string,
  options: NpcOptions<D>,
): Npc {
  if (!NAME.test(id)) throw new RangeError(`invalid npc id "${id}"`);
  const {
    at,
    world,
    skin,
    lookAtPlayers,
    displays,
    name,
    role,
    onSpawn,
    secondsPerLine = 1.5,
    secondsToChoose = 60,
    range = 8,
  } = options;
  const { format = (line) => fmt(`${name}&r: `, line) } = options;
  if (!(secondsPerLine >= 0 && secondsPerLine < Infinity)) {
    throw new RangeError(`npc "${id}": secondsPerLine must be 0 or more, not ${secondsPerLine}`);
  }
  if (!(secondsToChoose > 0 && secondsToChoose < Infinity)) {
    throw new RangeError(
      `npc "${id}": secondsToChoose must be a finite number above 0, not ${secondsToChoose}`,
    );
  }
  if (!(range > 0)) throw new RangeError(`npc "${id}": range must be greater than 0, not ${range}`);
  const dialog: Readonly<Record<string, NpcNode>> = options.dialog;
  const starts = stepsOf(id, "open", options.open);
  requireDialog(
    id,
    dialog,
    starts.map(([, node]) => node),
  );

  // Actors and choices of the script are in the same two namespaces.
  const own = `npc_${id}`;

  // --- the state of a conversation ------------------------------------------

  /** The number of the last conversation of all. */
  const last = memoryVar("npc_last");
  /** The number of the conversation the player is in. */
  const current = memoryVar("npc_talk", uuidOf(player()));
  /** The node whose choices the player can click, as `<npc>/<node>`. */
  const offered = memoryVar("npc_offer", uuidOf(player()));
  /** Counts how often the body appeared, which it does on every reload of the scripts. */
  const bodies = memoryVar("npc_body", str(id));

  const talk = localVar("npc_talk");
  const body = localVar("npc_body");
  const next = localVar("npc_next");

  const begin: readonly Stmt[] = [
    add(last, 1),
    set(talk, last),
    set(current, talk),
    set(body, bodies),
    deleteVar(offered),
  ];
  // A reload while the chunk is not loaded brings no new body: then there is none.
  const stopIfOver = stopIf(
    not(and(equals(current, talk), equals(bodies, body), isSet(actor(own)))),
  );

  // --- the nodes --------------------------------------------------------------

  const say = (node: string, { say: lines, choices }: NpcNode): Stmt[] => [
    ...lines.flatMap((line, i) => [
      ...(i === 0 || secondsPerLine === 0 ? [] : [wait(secondsPerLine, "seconds"), stopIfOver]),
      send(player(), format(typeof line === "string" ? str(line) : line)),
    ]),
    ...(choices === undefined
      ? []
      : [
          sendChoices(
            player(),
            own,
            Object.fromEntries(Object.entries(choices).map(([key, { label }]) => [key, label])),
            { seconds: secondsToChoose },
          ),
          set(offered, `${id}/${node}`),
        ]),
  ];
  // In the handler of the event, and not in a function: player() has no
  // value there, and the lines, conditions and statements may use it.
  const goOn: readonly Stmt[] = Object.entries(dialog).map(([node, def]) =>
    when(equals(next, node), ...say(node, def)),
  );

  /** Set the next node, or leave it unset when no condition holds. */
  const goTo = (steps: ReturnType<typeof stepsOf>): Stmt[] =>
    steps.reduceRight<Stmt[]>((otherwise, [condition, node]) => {
      const chosen = set(next, node);
      if (condition === null) return [chosen];
      return [ifElse(condition, [chosen], otherwise.length > 0 ? otherwise : undefined)];
    }, []);

  /** Whatever a choice does, the NPC has to be there. A distance has no value to compare in another world or without a body. */
  const isWithinReach =
    range === Infinity
      ? isSet(actor(own))
      : lessOrEqual(distanceBetween(player(), actor(own)), range);

  const was = localVar("npc_was");
  const answers = Object.entries(dialog).flatMap(([node, { choices }]) =>
    Object.entries(choices ?? {}).map(([key, { to, run = [] }]) =>
      when(
        and(equals(was, `${id}/${node}`), equals(choiceKey(), key)),
        ...begin,
        ...run,
        ...(to === null
          ? []
          : [stopIfOver, ...goTo(stepsOf(id, `the choice "${key}" in "${node}"`, to))]),
      ),
    ),
  );

  if (role !== undefined && displays !== undefined && "nameplate" in displays) {
    throw new RangeError(`npc "${id}": role is the display "nameplate" already`);
  }
  const nameplate: ActorDisplay | undefined =
    role === undefined
      ? undefined
      : {
          offset: [0, NAMEPLATE_HEIGHT, 0],
          text: fmt(`${name}\n&r`, role),
          billboard: "center",
        };

  const definitions: TopLevel[] = [
    defineActor(
      own,
      {
        at,
        world,
        skin,
        invulnerable: true,
        lookAtPlayers,
        displays: { ...(nameplate && { nameplate }), ...displays },
      },
      (self) => [
        add(bodies, 1),
        // A hidden name would still show up under the crosshair.
        ...(nameplate === undefined
          ? [setCustomName(self, str(name)), setCustomNameVisible(self, true)]
          : []),
        ...(onSpawn?.(self) ?? []),
      ],
    ),
    onRightClick(
      [
        when(
          isActor(clickedEntity(), own), // Not even a name tag is used on it.
          cancelEvent(),
          ...goTo(starts),
          stopIf(not(isSet(next))),
          ...begin,
          ...goOn,
        ),
      ],
      { entity: "mannequin" },
    ),
  ];
  if (answers.length > 0)
    definitions.push(
      onChoice(own, [stopIf(not(isWithinReach)), set(was, offered), ...answers, ...goOn]),
    );

  const loc = definitions[0]?.loc;
  createdNpcs.push(loc === undefined ? { id } : { id, loc });
  return { id, definitions, entity: () => actor(own) };
}
