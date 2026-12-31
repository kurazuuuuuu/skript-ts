import type { Expr } from "../../ast.js";
import type { Emitters } from "../../emit-core.js";
import { emitText, emitValue, own } from "../../emit-core.js";
import type { InteractionProp, Nodes } from "./ast.js";

/** The interactions a statement works on; the space keeps it apart from the script's own variables. */
const TARGETS = "{_skript-ts interactions::*}";

function taggedInteractions(tag: Expr): string {
  return `(all interactions where [input has the scoreboard tag ${emitText(tag)}])`;
}

/** The lines that collect the interactions among the targets. Only a list can be filtered, so a single one goes through the list, too. */
function collect(target: Expr): string[] {
  return [
    `set ${TARGETS} to ${emitValue(target)}`,
    `set ${TARGETS} to ${TARGETS} where [input is an interaction]`,
  ];
}

function propLine(p: InteractionProp, target: string): string {
  switch (p.prop) {
    case "width":
    case "height":
      return `set interaction ${p.prop} of ${target} to ${emitValue(p.value)}`;
    case "responsive":
      return `make ${target} ${p.value ? "" : "un"}responsive`;
    case "persistent":
      return `make ${target} ${p.value ? "" : "not "}persistent`;
    case "tag":
      return `add ${emitText(p.value)} to scoreboard tags of ${target}`;
  }
}

export const emitters: Emitters<Nodes> = {
  expr: {
    interactionsTagged: (e) => taggedInteractions(e.tag),
    interactionTagged: (e) => `(first element of ${taggedInteractions(e.tag)})`,
  },
  stmt: {
    spawnInteraction: (s, prefix, path) =>
      [
        `spawn interaction at ${emitValue(s.at)}`,
        ...s.props.map((p) => propLine(p, "last spawned entity")),
      ].map((line) => own(prefix + line, path, s.loc)),
    setInteraction: (s, prefix, path) =>
      [...collect(s.target), ...s.props.map((p) => propLine(p, TARGETS))].map((line) =>
        own(prefix + line, path, s.loc),
      ),
    removeInteraction: (s, prefix, path) =>
      [...collect(s.target), `delete entities within ${TARGETS}`].map((line) =>
        own(prefix + line, path, s.loc),
      ),
  },
};
