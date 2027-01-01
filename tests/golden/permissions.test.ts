import { describe, expect, it } from "vitest";
import {
  broadcast,
  emit,
  hasPermission,
  ifElse,
  isOnline,
  isOp,
  not,
  onJoin,
  player,
  script,
  str,
} from "../../src/index.js";
import { onlineScript } from "../../examples/online.js";
import { fixture } from "./fixture.js";

describe("conditions and control flow", () => {
  it("if with hasPermission, no else", () => {
    expect(
      emit(script(onJoin([ifElse(hasPermission(player(), "a.b"), [broadcast(str("y"))])]))),
    ).toBe('on join:\n    if player has permission "a.b":\n        broadcast "y"\n');
  });
  it("whole sample program (golden fixture)", () => {
    expect(emit(onlineScript)).toBe(fixture("online.sk"));
  });
  it("if/else with isOnline, and its negation", () => {
    expect(
      emit(
        script(
          onJoin([ifElse(isOnline(player()), [broadcast(str("here"))], [broadcast(str("gone"))])]),
        ),
      ),
    ).toBe(
      'on join:\n    if player is online:\n        broadcast "here"\n    else:\n        broadcast "gone"\n',
    );
    expect(emit(script(onJoin([ifElse(not(isOnline(player())), [broadcast(str("gone"))])])))).toBe(
      'on join:\n    if player is not online:\n        broadcast "gone"\n',
    );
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
