import type { Expr } from "../../ast.js";
import type { Emitters } from "../../emit-core.js";
import { emitText, emitValue, own } from "../../emit-core.js";
import type { DisplayProp, ItemDisplayTransform, Nodes } from "./ast.js";

/** The displays a setDisplay statement works on; the space keeps it apart from the script's own variables. */
const TARGETS = "{_skript-ts displays::*}";

// "fixed" is also a billboard, but the property decides which one is read.
const ITEM_TRANSFORMS: Readonly<Record<ItemDisplayTransform, string>> = {
  none: "no transform",
  ground: "ground",
  fixed: "fixed",
  gui: "gui",
  head: "head",
  "first person left hand": "first person left handed",
  "first person right hand": "first person right handed",
  "third person left hand": "third person left handed",
  "third person right hand": "third person right handed",
};

const ALIGNMENTS = {
  left: "left aligned",
  center: "center aligned",
  right: "right aligned",
} as const;

/** `display within` takes one value and `displays within` a list; each rejects the other at parse time. */
function displaysWithin(target: Expr): string {
  const list =
    target.kind === "displaysTagged" ||
    target.kind === "variableList" ||
    target.kind === "localVariableList";
  return `${list ? "displays" : "display"} within ${emitValue(target)}`;
}

function taggedDisplays(tag: Expr): string {
  return `(all displays where [input has the scoreboard tag ${emitText(tag)}])`;
}

/** The lines that write one property to `target`. */
function propLines(p: DisplayProp, target: string): string[] {
  const set = (what: string, value: string): string[] => [`set ${what} of ${target} to ${value}`];
  switch (p.prop) {
    case "text":
      // A line break cannot stand in a Skript string.
      return set("text", emitText(p.value).replace(/\n/g, "%nl%"));
    case "block":
      return set("block data", p.value.replace(/,/g, ";"));
    case "item":
      return set("item", emitValue(p.value));
    case "billboard":
      return set("billboard", p.value);
    case "yaw":
    case "pitch":
      return set(p.prop, emitValue(p.value));
    case "interpolationDelay":
      return set("interpolation delay", emitValue(p.value));
    case "interpolationDuration":
      return set("interpolation duration", emitValue(p.value));
    case "teleportDuration":
      return set("teleport duration", emitValue(p.value));
    case "scale":
    case "translation": {
      const parts = p.y === undefined || p.z === undefined ? [p.x] : [p.x, p.y, p.z];
      return set(`display ${p.prop}`, `vector(${parts.map(emitValue).join(", ")})`);
    }
    case "leftRotation":
    case "rightRotation":
      return set(
        p.prop === "leftRotation" ? "left rotation" : "right rotation",
        `axisAngle(${emitValue(p.degrees)}, vector(${p.axis.join(", ")}))`,
      );
    case "brightness":
      return p.value === null
        ? [`clear brightness override of ${target}`]
        : [
            ...set("block light override", emitValue(p.value.block)),
            ...set("sky light override", emitValue(p.value.sky)),
          ];
    case "viewRange":
      return set("view range", emitValue(p.value));
    case "shadowRadius":
      return set("shadow radius", emitValue(p.value));
    case "shadowStrength":
      return set("shadow strength", emitValue(p.value));
    case "background":
      return set("color", `rgb(${p.red}, ${p.green}, ${p.blue}, ${p.alpha})`);
    case "opacity":
      return set("text opacity", emitValue(p.value));
    case "lineWidth":
      return set("line width", emitValue(p.value));
    case "textShadow":
      return [p.value ? `apply drop shadow to ${target}` : `remove drop shadow from ${target}`];
    case "seeThrough":
      return [
        p.value
          ? `make ${target} visible through blocks`
          : `prevent ${target} from being visible through blocks`,
      ];
    case "persistent":
      return [`make ${target} ${p.value ? "" : "not "}persistent`];
    case "glowing":
      return set("glowing", String(p.value));
    case "glowColor":
      return p.value === null
        ? [`reset glow color override of ${target}`]
        : set("glow color override", `rgb(${p.value.red}, ${p.value.green}, ${p.value.blue})`);
    case "align":
      return set("text alignment", ALIGNMENTS[p.value]);
    case "itemTransform":
      return set("item transform", ITEM_TRANSFORMS[p.value]);
    case "tag":
      return [`add ${emitText(p.value)} to scoreboard tags of ${target}`];
  }
}

export const emitters: Emitters<Nodes> = {
  expr: {
    displaysTagged: (e) => taggedDisplays(e.tag),
    displayTagged: (e) => `(first element of ${taggedDisplays(e.tag)})`,
    textOfDisplay: (e) => `text of ${emitValue(e.target)}`,
  },
  cond: {
    chunkLoaded: (c, negated) =>
      `chunk at ${emitValue(c.location)} is ${negated ? "not " : ""}loaded`,
  },
  stmt: {
    spawnDisplay: (s, prefix, path) =>
      [
        `spawn ${s.display} display at ${emitValue(s.at)}`,
        ...s.props.flatMap((p) => propLines(p, "last spawned entity")),
      ].map((line) => own(prefix + line, path, s.loc)),
    setDisplay: (s, prefix, path) =>
      [
        `set ${TARGETS} to ${displaysWithin(s.target)}`,
        ...s.props.flatMap((p) => propLines(p, TARGETS)),
      ].map((line) => own(prefix + line, path, s.loc)),
    removeDisplay: (s, prefix, path) => [
      own(`${prefix}delete ${displaysWithin(s.target)}`, path, s.loc),
    ],
    mountDisplay: (s, prefix, path) => [
      own(`${prefix}make (${displaysWithin(s.target)}) ride ${emitValue(s.vehicle)}`, path, s.loc),
    ],
    dismountDisplay: (s, prefix, path) => [
      own(`${prefix}make (${displaysWithin(s.target)}) dismount`, path, s.loc),
    ],
  },
};
