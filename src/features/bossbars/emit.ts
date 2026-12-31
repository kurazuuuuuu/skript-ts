import type { SourceLoc } from "../../ast.js";
import type { Emitters } from "../../emit-core.js";
import { emitBlock, emitText, emitValue, invalidNameError, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

// The builders validate these closed literal sets already;
// the emitter re-checks them because an AST can be built by
// hand, and an unchecked name would either emit a line the
// original rejects or (for flags) silently emit the wrong
// verb. (Phase 27: the validation asymmetry of review item
// R-1, closed for the closed-set names; event filter type
// names stay unchecked — that set is open-ended.)
const EMIT_BOSS_BAR_COLORS: ReadonlySet<string> = new Set([
  "pink",
  "blue",
  "red",
  "green",
  "yellow",
  "purple",
  "white",
]);

const EMIT_BOSS_BAR_STYLES: ReadonlySet<string> = new Set([
  "solid",
  "6 notches",
  "10 notches",
  "12 notches",
  "20 notches",
]);

const EMIT_BOSS_BAR_FLAGS: ReadonlySet<string> = new Set([
  "darkenSky",
  "createFog",
  "playBossMusic",
]);

function requireBossBarColor(value: string | undefined, loc?: SourceLoc): void {
  if (value !== undefined && !EMIT_BOSS_BAR_COLORS.has(value)) {
    throw invalidNameError("boss bar color name", value, loc);
  }
}

function requireBossBarStyle(value: string, loc?: SourceLoc): void {
  if (!EMIT_BOSS_BAR_STYLES.has(value)) {
    throw invalidNameError("boss bar style name", value, loc);
  }
}

function requireBossBarFlag(value: string, loc?: SourceLoc): void {
  if (!EMIT_BOSS_BAR_FLAGS.has(value)) {
    throw invalidNameError("boss bar flag name", value, loc);
  }
}

export const emitters: Emitters<Nodes> = {
  expr: {
    bossBar: (e) => {
      // The create forms (all probed): plain and color-only
      // use `a boss bar`; a title uses the one-word
      // `bossbar ... with title %text%` shape, with or
      // without a color word in front.
      requireBossBarColor(e.color, undefined);
      if (e.title !== undefined) {
        return `a ${e.color !== undefined ? `${e.color} ` : ""}bossbar with title ${emitText(e.title)}`;
      }
      return `a ${e.color !== undefined ? `${e.color} ` : ""}boss bar`;
    },
    bossBarTitleOf: (e) =>
      e.bar.kind === "arith" ? `title of (${emitValue(e.bar)})` : `title of ${emitValue(e.bar)}`,
    bossBarProgressOf: (e) =>
      e.bar.kind === "arith"
        ? `progress of (${emitValue(e.bar)})`
        : `progress of ${emitValue(e.bar)}`,
    keyedBossBar: (e) => {
      // The keyed create forms (all probed in phase 24):
      // bare and color-only use `a keyed ... boss bar with
      // key %text%`; a title adds `with title %text%` after
      // the key — two-word `boss bar` without a color, the
      // one-word `bossbar` shape with one.
      requireBossBarColor(e.color, undefined);
      if (e.title !== undefined) {
        return e.color !== undefined
          ? `a keyed ${e.color} bossbar with key ${emitText(e.key)} with title ${emitText(e.title)}`
          : `a keyed boss bar with key ${emitText(e.key)} with title ${emitText(e.title)}`;
      }
      return `a keyed ${e.color !== undefined ? `${e.color} ` : ""}boss bar with key ${emitText(e.key)}`;
    },
    keyedBossBarOf: (e) => `boss bar with key ${emitText(e.key)}`,
    bossBarKeyOf: (e) =>
      e.bar.kind === "arith"
        ? `boss bar key of (${emitValue(e.bar)})`
        : `boss bar key of ${emitValue(e.bar)}`,
    bossBarStyleOf: (e) =>
      e.bar.kind === "arith" ? `style of (${emitValue(e.bar)})` : `style of ${emitValue(e.bar)}`,
    eventBossBar: () => "event-bossbar",
  },
  cond: {
    bossBarDarkensSky: (c, negated) =>
      negated
        ? `${emitValue(c.bar)} does not darken the sky`
        : `${emitValue(c.bar)} darkens the sky`,
    bossBarCreatesFog: (c, negated) =>
      negated ? `${emitValue(c.bar)} does not create fog` : `${emitValue(c.bar)} creates fog`,
    bossBarPlaysBossMusic: (c, negated) =>
      negated
        ? `${emitValue(c.bar)} does not play boss music`
        : `${emitValue(c.bar)} plays boss music`,
  },
  stmt: {
    setBossBarTitle: (s, prefix, path) => [
      own(`${prefix}set title of ${emitValue(s.bar)} to ${emitText(s.title)}`, path, s.loc),
    ],
    setBossBarColor: (s, prefix, path) => {
      requireBossBarColor(s.name, s.loc);
      return [own(`${prefix}set color of ${emitValue(s.bar)} to ${s.name}`, path, s.loc)];
    },
    setBossBarProgress: (s, prefix, path) => [
      own(`${prefix}set progress of ${emitValue(s.bar)} to ${emitValue(s.value)}`, path, s.loc),
    ],
    addBossBarViewer: (s, prefix, path) => [
      own(`${prefix}add ${emitValue(s.viewer)} to viewers of ${emitValue(s.bar)}`, path, s.loc),
    ],
    removeBossBarViewer: (s, prefix, path) => [
      own(
        `${prefix}remove ${emitValue(s.viewer)} from viewers of ${emitValue(s.bar)}`,
        path,
        s.loc,
      ),
    ],
    deleteKeyedBossBar: (s, prefix, path) => [
      own(`${prefix}delete boss bar with key ${emitText(s.key)}`, path, s.loc),
    ],
    setBossBarStyle: (s, prefix, path) => {
      requireBossBarStyle(s.style, s.loc);
      return [own(`${prefix}set style of ${emitValue(s.bar)} to ${s.style}`, path, s.loc)];
    },
    setBossBarFlag: (s, prefix, path) => {
      requireBossBarFlag(s.flag, s.loc);
      const verb =
        s.flag === "darkenSky"
          ? "darken the sky"
          : s.flag === "createFog"
            ? "create fog"
            : "play boss music";
      return [
        own(
          s.enabled
            ? `${prefix}make ${emitValue(s.bar)} ${verb}`
            : `${prefix}make ${emitValue(s.bar)} no longer ${verb}`,
          path,
          s.loc,
        ),
      ];
    },
    createBossBarSection: (s, prefix, path, level) => {
      requireBossBarColor(s.color, s.loc);
      const head =
        s.key !== undefined
          ? `set ${emitValue(s.target)} to a keyed ${s.color !== undefined ? `${s.color} ` : ""}boss bar with key ${emitText(s.key)}:`
          : `set ${emitValue(s.target)} to a ${s.color !== undefined ? `${s.color} ` : ""}boss bar:`;
      const lines = [own(`${prefix}${head}`, path, s.loc)];
      lines.push(...emitBlock(s.body, level + 1, path, "body"));
      return lines;
    },
  },
};
