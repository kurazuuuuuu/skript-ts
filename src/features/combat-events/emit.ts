import type { Emitters } from "../../emit-core.js";
import { emitValue, own, typeList } from "../../emit-core.js";
import type { Nodes } from "./ast.js";

export const emitters: Emitters<Nodes> = {
  expr: {
    victim: () => "victim",
    attacker: () => "attacker",
    damageAmount: () => "damage",
    damageCause: () => "damage cause",
  },
  stmt: {
    setDamage: (s, prefix, path) => [
      own(`${prefix}set damage to ${emitValue(s.value)}`, path, s.loc),
    ],
  },
  event: {
    death: (f) => `on death${f?.victimTypes ? ` of ${typeList(f.victimTypes)}` : ""}`,
    damage: (f) => {
      const of = f?.victimTypes ? ` of ${typeList(f.victimTypes)}` : "";
      const by = f?.attackerTypes ? ` by ${typeList(f.attackerTypes)}` : "";
      return `on damage${of}${by}`;
    },
    projectileHit: () => "on projectile hit",
  },
};
