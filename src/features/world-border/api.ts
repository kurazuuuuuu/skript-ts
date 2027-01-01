import type {
  LocationExpr,
  LocationExprInput,
  NumArg,
  NumExpr,
  Stmt,
  TimespanExprInput,
  WorldExprInput,
} from "../../ast.js";
import { toNumExpr } from "../../builder.js";
import { defineBuiltins, extExpression, extStatement } from "../../extension.js";

// The border of a world: its size and center. Builtin extension
// constructs (namespace "skript-ts", see docs/extensions.md) that also
// have a .sk form, so they run in both modes.
const border = defineBuiltins({
  statements: {
    setBorderSize: extStatement({
      args: { world: "world", size: "number", over: "timespan?" },
      // "expand" goes both ways: it makes a border smaller, too.
      sk: ({ world, size, over }) =>
        over === undefined
          ? `set world border diameter of world border of ${world} to ${size}`
          : `expand world border of ${world} to ${size} over ${over}`,
    }),
    setBorderCenter: extStatement({
      args: { world: "world", center: "location" },
      sk: ({ world, center }) => `set world border center of world border of ${world} to ${center}`,
    }),
  },
  expressions: {
    borderSize: extExpression({
      args: { world: "world" },
      returns: "number",
      sk: ({ world }) => `world border size of world border of ${world}`,
    }),
    borderCenter: extExpression({
      args: { world: "world" },
      returns: "location",
      sk: ({ world }) => `world border center of world border of ${world}`,
    }),
  },
});

/** Construct a border-size expression: the width of a world's border now, also while it moves. */
export function borderSize(world: WorldExprInput): NumExpr {
  return border.borderSize({ world });
}

/** Construct a border-center expression: the center location of a world's border. */
export function borderCenter(world: WorldExprInput): LocationExpr {
  return border.borderCenter({ world });
}

/**
 * Construct a set-border-size statement: at once, or evenly over a
 * time, counted in whole seconds. The trigger does not wait for it.
 */
export function setBorderSize(world: WorldExprInput, size: NumArg, over?: TimespanExprInput): Stmt {
  return border.setBorderSize({
    world,
    size: toNumExpr(size),
    ...(over === undefined ? {} : { over }),
  });
}

/** Construct a set-border-center statement. */
export function setBorderCenter(world: WorldExprInput, center: LocationExprInput): Stmt {
  return border.setBorderCenter({ world, center });
}
