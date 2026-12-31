import type { Emitters } from "../../emit-core.js";
import { emitValue, escapeText } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    packSha1: "engine-only",
    packRequired: "engine-only",
    resourcePackStatus: "engine-only",
    customItem: (e) => {
      // The probed Skript 2.17.1 suffix chain (RP-2 findings):
      // `<base> with item model "<id>" [with custom model data <n>]
      // [named "<name>"]` is a single expression.
      if (e.id === undefined || e.baseItem === undefined) {
        throw new Error("emit: customItem must be resolved by the project build before emitting");
      }
      let text = `${e.baseItem} with item model "${escapeText(e.id)}"`;
      if (e.customModelData !== undefined) {
        text += ` with custom model data ${e.customModelData}`;
      }
      if (e.displayName !== undefined) {
        text += ` named "${escapeText(e.displayName)}"`;
      }
      return text;
    },
    fontCharOf: () => {
      // RP-4: the project build replaces this node with a string
      // literal; reaching emit means it never went through one.
      throw new Error("emit: fontCharOf must be resolved by the project build before emitting");
    },
    itemModelOf: (e) =>
      e.target.kind === "arith"
        ? `item model of (${emitValue(e.target)})`
        : `item model of ${emitValue(e.target)}`,
    customModelDataOf: (e) =>
      e.target.kind === "arith"
        ? `custom model data of (${emitValue(e.target)})`
        : `custom model data of ${emitValue(e.target)}`,
  },
  stmt: {
    sendResourcePack: "engine-only",
  },
  event: {
    resourcePackStatus: "engine-only",
  },
};
