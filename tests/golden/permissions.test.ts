import { describe, expect, it } from "vitest";
import {
  broadcast,
  emit,
  hasPermission,
  ifElse,
  isOp,
  onJoin,
  player,
  script,
  str,
} from "../../src/index.js";

describe("conditions and control flow", () => {
  it("if with hasPermission, no else", () => {
    expect(
      emit(script(onJoin([ifElse(hasPermission(player(), "a.b"), [broadcast(str("y"))])]))),
    ).toBe('on join:\n    if player has permission "a.b":\n        broadcast "y"\n');
  });
  it("if/else with isOp", () => {
    expect(
      emit(
        script(
          onJoin([ifElse(isOp(player()), [broadcast(str("op"))], [broadcast(str("not op"))])]),
        ),
      ),
    ).toBe(
      'on join:\n    if player is op:\n        broadcast "op"\n    else:\n        broadcast "not op"\n',
    );
  });
});
