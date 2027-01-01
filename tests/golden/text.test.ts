import { describe, expect, it } from "vitest";
import {
  argument,
  bool,
  broadcast,
  charAt,
  chatMessage,
  colored,
  contains,
  emit,
  endsWith,
  eventPlayer,
  firstChars,
  fmt,
  formatted,
  hasPermission,
  ifElse,
  isEngineOnlyScript,
  item,
  joinText,
  lastChars,
  listVar,
  localList,
  localVar,
  locationOf,
  loopPlayer,
  lowerCase,
  not,
  num,
  onJoin,
  player,
  replaceAllIn,
  replaceFirstIn,
  script,
  set,
  splitText,
  startsWith,
  str,
  substring,
  t,
  textLength,
  uncolored,
  unformatted,
  upperCase,
  variable,
  whileLoop,
} from "../../src/index.js";
import { textScript } from "../../examples/text.js";
import { taggedScript } from "../../examples/tagged.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("text", () => {
    expect(emit(textScript)).toBe(fixture("text.sk"));
  });
  it("tagged", () => {
    expect(emit(taggedScript)).toBe(fixture("tagged.sk"));
  });
});

describe("expressions inside format strings", () => {
  it("all expression kinds embed correctly", () => {
    const msg = fmt(
      "p=",
      player(),
      " e=",
      eventPlayer(),
      " l=",
      loopPlayer(),
      " a=",
      argument(2),
      " m=",
      chatMessage(),
      " v=",
      variable("score", player()),
      " n=",
      num(7),
      " b=",
      bool(true),
      " i=",
      item("apple"),
      " loc=",
      locationOf(player()),
    );
    expect(emit(script(onJoin([broadcast(msg)])))).toBe(
      'on join:\n    broadcast "p=%player% e=%event-player% l=%loop-player% a=%arg-2% m=%message% v=%{score::%player%}% n=7 b=true i=apple loc=%location of player%"\n',
    );
  });
  it("nested format flattens into the enclosing string", () => {
    const msg = fmt("outer ", fmt("inner ", player()));
    expect(emit(script(onJoin([broadcast(msg)])))).toBe(
      'on join:\n    broadcast "outer inner %player%"\n',
    );
  });
  it("format in value position becomes a quoted string", () => {
    expect(emit(script(onJoin([set(variable("a"), fmt("x ", player()))])))).toBe(
      'on join:\n    set {a} to "x %player%"\n',
    );
  });
});

describe("tagged templates (feedback E5)", () => {
  it("t`` builds exactly the node fmt() builds", () => {
    expect(t`a${player()}b`).toEqual(fmt("a", player(), "b"));
    expect(t`&a${player()} &f+${variable("xp")} XP`).toEqual(
      fmt("&a", player(), " &f+", variable("xp"), " XP"),
    );
  });
  it("string, number and boolean interpolations merge into the adjacent literal text", () => {
    expect(t`a${"x"}${1}${true}b`).toEqual(fmt("ax1trueb"));
    expect(t`${"pre "}${player()}`).toEqual(fmt("pre ", player()));
    expect(emit(script(onJoin([broadcast(t`&a${"Bonus"} &f+${25} XP`)])))).toBe(
      'on join:\n    broadcast "&aBonus &f+25 XP"\n',
    );
  });
  it("empty literal parts are dropped", () => {
    expect(t``).toEqual(fmt());
    expect(t`${player()}`).toEqual(fmt(player()));
    expect(t`a${player()}`).toEqual(fmt("a", player()));
    expect(emit(script(onJoin([broadcast(t`a${player()}b`)])))).toBe(
      emit(script(onJoin([broadcast(fmt("a", player(), "b"))]))),
    );
  });
  it("t`` composes inside fmt() and fmt() inside t``, flattening like nested fmt()", () => {
    expect(emit(script(onJoin([broadcast(fmt("outer ", t`inner ${player()}`))])))).toBe(
      'on join:\n    broadcast "outer inner %player%"\n',
    );
    expect(emit(script(onJoin([broadcast(t`wrap ${fmt("inner ", player())} end`)])))).toBe(
      'on join:\n    broadcast "wrap inner %player% end"\n',
    );
  });
  it("the tagged sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(taggedScript)).toBe(false);
  });
});

describe("string escaping", () => {
  it("quotes are doubled and percent is doubled in literals", () => {
    expect(emit(script(onJoin([broadcast(str('100% "done"'))])))).toBe(
      'on join:\n    broadcast "100%% ""done"""\n',
    );
  });
  it("escaping applies to format literal parts but not to expression placeholders", () => {
    expect(emit(script(onJoin([broadcast(fmt("50% off, ", player(), "!"))])))).toBe(
      'on join:\n    broadcast "50%% off, %player%!"\n',
    );
  });
  it("escaping applies to permission strings", () => {
    expect(
      emit(script(onJoin([ifElse(hasPermission(player(), 'we"ird'), [broadcast(str("y"))])]))),
    ).toBe('on join:\n    if player has permission "we""ird":\n        broadcast "y"\n');
  });
});

describe("text operations (phase 15)", () => {
  it("length, substring family and case conversion in value position", () => {
    expect(
      emit(
        script(
          onJoin([
            set(variable("a"), textLength(str("hello"))),
            set(variable("b"), substring(localVar("s"), num(2), num(4))),
            set(variable("c"), firstChars(localVar("s"), num(2))),
            set(variable("d"), lastChars(localVar("s"), num(2))),
            set(variable("e"), charAt(localVar("s"), num(1))),
            set(variable("f"), upperCase(localVar("s"))),
            set(variable("g"), lowerCase(localVar("s"))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {a} to length of "hello"\n' +
        "    set {b} to substring of {_s} from 2 to 4\n" +
        "    set {c} to first 2 characters of {_s}\n" +
        "    set {d} to last 2 characters of {_s}\n" +
        "    set {e} to character at 1 in {_s}\n" +
        "    set {f} to {_s} in uppercase\n" +
        "    set {g} to {_s} in lowercase\n",
    );
  });
  it("split and join forms", () => {
    expect(
      emit(
        script(
          onJoin([
            set(localList("p"), splitText(str("a,b"), str(","))),
            set(localList("q"), splitText(str("aAb"), str("a"), true)),
            set(variable("a"), joinText(localList("p"), str("-"))),
            set(variable("b"), joinText(localList("p"))),
            set(variable("c"), joinText(splitText(argument(1), str(",")), str("+"))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {_p::*} to split "a,b" at ","\n' +
        '    set {_q::*} to split "aAb" at "a" with case sensitivity\n' +
        '    set {a} to join {_p::*} with "-"\n' +
        "    set {b} to join {_p::*}\n" +
        '    set {c} to join split arg-1 at "," with "+"\n',
    );
  });
  it("color expressions in value position", () => {
    expect(
      emit(
        script(
          onJoin([
            set(variable("a"), colored(str("&aX"))),
            set(variable("b"), formatted(str("<b>Bold</b>"))),
            set(variable("c"), uncolored(variable("a"))),
            set(variable("d"), unformatted(variable("a"))),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    set {a} to colored "&aX"\n' +
        '    set {b} to formatted "<b>Bold</b>"\n' +
        "    set {c} to uncolored {a}\n" +
        "    set {d} to unformatted {a}\n",
    );
  });
  it("text conditions and their native negations", () => {
    expect(
      emit(
        script(
          onJoin([
            ifElse(contains(localVar("s"), str("ell")), [broadcast(str("y"))]),
            ifElse(not(contains(localVar("s"), str("z"))), [broadcast(str("y"))]),
            ifElse(startsWith(localVar("s"), str("he")), [broadcast(str("y"))]),
            ifElse(not(startsWith(localVar("s"), str("x"))), [broadcast(str("y"))]),
            ifElse(endsWith(localVar("s"), str("lo")), [broadcast(str("y"))]),
            ifElse(not(endsWith(localVar("s"), str("x"))), [broadcast(str("y"))]),
            ifElse(contains(listVar("l"), str("banana")), [broadcast(str("y"))]),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    if {_s} contains "ell":\n' +
        '        broadcast "y"\n' +
        '    if {_s} does not contain "z":\n' +
        '        broadcast "y"\n' +
        '    if {_s} starts with "he":\n' +
        '        broadcast "y"\n' +
        '    if (whether {_s} starts with "x") is false:\n' +
        '        broadcast "y"\n' +
        '    if {_s} ends with "lo":\n' +
        '        broadcast "y"\n' +
        '    if (whether {_s} ends with "x") is false:\n' +
        '        broadcast "y"\n' +
        '    if {l::*} contains "banana":\n' +
        '        broadcast "y"\n',
    );
  });
  it("text conditions can head a while loop", () => {
    expect(
      emit(
        script(
          onJoin([
            whileLoop(contains(localVar("s"), str("x")), [broadcast(str("y"))]),
            whileLoop(not(startsWith(localVar("s"), str("x"))), [broadcast(str("y"))]),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    while {_s} contains "x":\n' +
        '        broadcast "y"\n' +
        '    while (whether (whether {_s} starts with "x") is false) is true:\n' +
        '        broadcast "y"\n',
    );
  });
  it("replace statements", () => {
    expect(
      emit(
        script(
          onJoin([
            replaceAllIn(localVar("t"), str("a"), str("o")),
            replaceFirstIn(localVar("t"), str("a"), str("o")),
            replaceAllIn(variable("g"), str("a"), str("o"), true),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    replace all "a" in {_t} with "o"\n' +
        '    replace first "a" in {_t} with "o"\n' +
        '    replace all "a" in {g} with "o" with case sensitivity\n',
    );
  });
  it("text expressions interpolate into format strings", () => {
    expect(
      emit(
        script(
          onJoin([
            broadcast(
              fmt(
                "len=",
                textLength(localVar("s")),
                " up=",
                upperCase(localVar("s")),
                " has=",
                joinText(splitText(localVar("s"), str(",")), str("+")),
              ),
            ),
          ]),
        ),
      ),
    ).toBe(
      "on join:\n" +
        '    broadcast "len=%length of {_s}% up=%{_s} in uppercase% has=%join split {_s} at "," with "+"%"\n',
    );
  });
  it("the text sample is core language, not engine-only", () => {
    expect(isEngineOnlyScript(textScript)).toBe(false);
  });
});
