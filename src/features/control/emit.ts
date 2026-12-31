import type { Emitters } from "../../emit-core.js";
import { emitBlock, emitIfLines, emitValue, emitWhileCond, own } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    loopPlayer: () => "loop-player",
    loopValue: () => "loop-value",
    loopIndex: () => "loop-index",
  },
  stmt: {
    if: (s, _prefix, path, level) => emitIfLines(s.cond, s.then, s.else, level, path, s.loc),
    loopPlayers: (s, prefix, path, level) => {
      const lines = [own(`${prefix}loop all players:`, path, s.loc)];
      lines.push(...emitBlock(s.body, level + 1, path, "body"));
      return lines;
    },
    stop: (s, prefix, path) => [own(`${prefix}stop`, path, s.loc)],
    loopList: (s, prefix, path, level) => {
      const lines = [own(`${prefix}loop ${emitValue(s.list)}:`, path, s.loc)];
      lines.push(...emitBlock(s.body, level + 1, path, "body"));
      return lines;
    },
    loopTimes: (s, prefix, path, level) => {
      const lines = [own(`${prefix}loop ${emitValue(s.count)} times:`, path, s.loc)];
      lines.push(...emitBlock(s.body, level + 1, path, "body"));
      return lines;
    },
    loopRange: (s, prefix, path, level) => {
      const lines = [
        own(`${prefix}loop numbers from ${emitValue(s.from)} to ${emitValue(s.to)}:`, path, s.loc),
      ];
      lines.push(...emitBlock(s.body, level + 1, path, "body"));
      return lines;
    },
    while: (s, prefix, path, level) => {
      const lines = [own(`${prefix}while ${emitWhileCond(s.cond)}:`, path, s.loc)];
      lines.push(...emitBlock(s.body, level + 1, path, "body"));
      return lines;
    },
    wait: (s, prefix, path) => [own(`${prefix}wait ${emitValue(s.amount)} ${s.unit}`, path, s.loc)],
    waitFor: (s, prefix, path) => [own(`${prefix}wait ${emitValue(s.value)}`, path, s.loc)],
  },
  top: {
    periodical: (t, path) => {
      // The unit word is always the plural (the original's
      // timespan grammar accepts "every 1 minutes" too —
      // probed), matching how `wait` emits its units.
      const header = `every ${String(t.amount)} ${t.unit}:`;
      return [own(header, path, t.loc), ...emitBlock(t.body, 1, path, "body")];
    },
  },
};
