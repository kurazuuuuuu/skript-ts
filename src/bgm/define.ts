import type {
  Cond,
  Expr,
  PlayerExprInput,
  Score,
  ScoreOptions,
  Stmt,
  TextExpr,
  TextExprInput,
  TopLevel,
  VariableExpr,
} from "../index.js";
import {
  add,
  and,
  asNum,
  asPlayer,
  asText,
  callStmt,
  contains,
  defineFunction,
  defineScore,
  deleteVar,
  dividedBy,
  equals,
  floor,
  fmt,
  ifElse,
  isOnline,
  isSet,
  lessOrEqual,
  localVar,
  loopPlayer,
  loopPlayers,
  memoryVar,
  minus,
  not,
  now,
  onLoad,
  onQuit,
  or,
  param,
  player,
  set,
  stopIf,
  stopTrigger,
  str,
  times,
  unixTimestamp,
  uuidOf,
  wait,
  when,
} from "../index.js";

/** A key: "D" is D major, "Bm" B minor. */
export type MusicKey = `${"A" | "B" | "C" | "D" | "E" | "F" | "G"}${"" | "#" | "b"}${"" | "m"}`;

/** One scene of a background music. */
export interface BgmScene<Name extends string = string> extends Partial<
  Pick<ScoreOptions, "tracks" | "length" | "intro" | "maxErrorMs">
> {
  /**
   * The key of the music. Two scenes in the same or a neighbouring key (D
   * and A major, D major and B minor) overlap while they change over;
   * others follow each other. Without a key (drones, drums) it fits all.
   */
  key?: MusicKey;
  /** Whether it may overlap with another scene, whatever the keys say. */
  blend?: "overlap" | "apart";
  /**
   * This is a variation of another scene: it goes on in the same measure,
   * and notes both have sound through. When a far-apart scene left just
   * before makes the variation wait, the other scene fades over the wait
   * instead, so the shared notes keep sounding through it.
   */
  variationOf?: Name;
  /** Makes this a scene for `overlay()`, such as a fight. The highest number is heard. */
  priority?: number;
}

/** The settings of defineBgm. Lengths of time are in measures unless they say seconds. */
export interface BgmOptions<S extends Record<string, BgmScene>> extends Pick<
  ScoreOptions,
  "timeSignature" | "category"
> {
  /**
   * Whether the game's own background music is stopped while a scene
   * plays. True by default, whatever the category.
   */
  hushMusic?: boolean;
  /** The tempo of every scene, so that their measures coincide. */
  bpm: number;
  /** The scenes by name. One without tracks is silence. */
  scenes: S & { [K in keyof S]: BgmScene<Extract<keyof NoInfer<S>, string>> };
  /** How long a scene fades while the next one comes in. 2 measures by default. */
  fade?: number;
  /** How long a player has to stay in a new place before the music follows. 1 second by default. */
  settleSeconds?: number;
  /** A scene that was left no longer ago than this goes on near the place it had reached. 90 seconds by default. */
  resumeSeconds?: number;
  /** The measures of a phrase: a scene that goes on does so at the beginning of one. 4 by default. */
  phrase?: number;
}

type SceneName<S> = Extract<keyof S, string>;
/** The scenes that can be put on top of the others. */
type OverlayName<S> = {
  [K in SceneName<S>]: S[K] extends { priority: number } ? K : never;
}[SceneName<S>];

/** A background music made by defineBgm. All of its statements may be run again and again: what is the case already changes nothing. */
export interface Bgm<S> {
  /** Put these in exactly one `script(...)`. */
  readonly definitions: readonly TopLevel[];
  /** The scenes as scores, for a preview or a check. */
  readonly scores: Readonly<Record<SceneName<S>, Score>>;
  /** The scene for the place the player is in. The music follows once they have stayed for a moment. */
  play(player: PlayerExprInput, scene: SceneName<S> | TextExprInput): Stmt;
  /** Put a scene on top, whatever place the player is in: it comes with the next measure. */
  overlay(player: PlayerExprInput, scene: OverlayName<S>): Stmt;
  /** Take it away again. The scene of the place returns with the next measure. */
  endOverlay(player: PlayerExprInput, scene: OverlayName<S>): Stmt;
  /** End the music: it fades out, or with `now` it stops at once (for a switch the player turns off). */
  stop(player: PlayerExprInput, options?: { now?: boolean }): Stmt;
  /** The scene the player is hearing; no value without music. */
  scene(player: PlayerExprInput): TextExpr;
  /** The player is hearing this scene. */
  isPlaying(player: PlayerExprInput, scene: SceneName<S>): Cond;
}

const NAME = /^[a-z][a-z0-9]*$/;

/** The place of a key on the circle of fifths; that of a minor key is its relative major's. */
function fifths(key: string): number {
  const m = /^([A-G])([#b]?)(m?)$/.exec(key);
  if (m === null) throw new RangeError(`invalid key: ${key} (write "D", "F#" or "Bbm")`);
  const natural = "FCGDAEB".indexOf(m[1] as string) - 1;
  const accidental = m[2] === "#" ? 7 : m[2] === "b" ? -7 : 0;
  return natural + accidental - (m[3] === "m" ? 3 : 0);
}

/** Whether two keys share all notes but one at most. */
export function keysBlend(a: MusicKey, b: MusicKey): boolean {
  const distance = (((fifths(a) - fifths(b)) % 12) + 12) % 12;
  return distance <= 1 || distance === 11;
}

function requireAmount(value: number, what: string, whole: boolean, least = 0): number {
  if (!Number.isFinite(value) || value < least || (whole && !Number.isInteger(value))) {
    throw new RangeError(
      `${what} must be a ${whole ? "whole " : ""}number of at least ${String(least)}: ${String(value)}`,
    );
  }
  return value;
}

/**
 * Define the background music of a server: scenes that follow the players
 * from place to place without a break (ENGINE-ONLY). All scenes share one
 * tempo, so the next one comes in on a bar line while the last one fades.
 *
 * ```ts
 * const bgm = defineBgm("bgm", {
 *   bpm: 75,
 *   scenes: {
 *     town: { key: "D", tracks: [...] },
 *     forest: { key: "Bm", tracks: [...] },
 *     fight: { key: "Dm", priority: 1, tracks: [...] },
 *   },
 * });
 * export default script(
 *   ...bgm.definitions,
 *   every(10, "ticks", [loopPlayers([bgm.play(loopPlayer(), sceneAt(loopPlayer()))])]),
 * );
 * ```
 */
export function defineBgm<const S extends Record<string, BgmScene>>(
  name: string,
  options: BgmOptions<S>,
): Bgm<S> {
  if (typeof name !== "string" || !NAME.test(name)) {
    throw new RangeError(`invalid name: ${String(name)} (lower-case letters and digits)`);
  }
  const fail = (message: string): never => {
    throw new RangeError(`bgm "${name}": ${message}`);
  };
  const scenes: Record<string, BgmScene> = options.scenes;
  const names = Object.keys(scenes);
  const fade = requireAmount(options.fade ?? 2, `bgm "${name}": fade`, false);
  const phrase = requireAmount(options.phrase ?? 4, `bgm "${name}": phrase`, true, 1);
  const settle = Math.round(
    requireAmount(options.settleSeconds ?? 1, `bgm "${name}": settleSeconds`, false) * 20,
  );
  const resume = requireAmount(options.resumeSeconds ?? 90, `bgm "${name}": resumeSeconds`, false);
  if (names.length === 0) fail("it needs at least one scene");

  for (const scene of Object.values(scenes)) if (scene.key !== undefined) fifths(scene.key);

  const scores: Record<string, Score> = {};
  for (const scene of names) {
    if (!NAME.test(scene)) fail(`invalid scene name: ${scene} (lower-case letters and digits)`);
    const { tracks = [], length, intro, maxErrorMs } = scenes[scene] as BgmScene;
    scores[scene] = defineScore(`${name}_${scene}`, {
      bpm: options.bpm,
      tracks,
      ...(options.timeSignature !== undefined ? { timeSignature: options.timeSignature } : {}),
      ...(options.category !== undefined ? { category: options.category } : {}),
      hushMusic: options.hushMusic ?? true,
      ...(length !== undefined ? { length } : tracks.length === 0 ? { length: "1m" } : {}),
      ...(intro !== undefined ? { intro } : {}),
      ...(maxErrorMs !== undefined ? { maxErrorMs } : {}),
    });
  }
  const score = (scene: string): Score => scores[scene] as Score;
  /** The scene at the root of a variation: those of one family play in step. */
  const family = (scene: string): string => {
    const root = scenes[scene]?.variationOf;
    if (root === undefined) return scene;
    const other = scenes[root];
    if (other === undefined || other.variationOf !== undefined || root === scene) {
      return fail(`${scene}: variationOf has to name a scene that is no variation itself: ${root}`);
    }
    return root;
  };
  for (const scene of names) {
    const [own, root] = [score(scene).timing, score(family(scene)).timing];
    if (own.bars !== root.bars || own.intro !== root.intro) {
      fail(`${scene}: a variation needs as many measures as ${family(scene)}`);
    }
  }
  const isSilent = (scene: string): boolean => score(scene).notes.length === 0;
  // The scene an unknown name stands for: a silent one the definition has,
  // or an internal one made here, so that the game's own music stays
  // stopped through the silence either way.
  // (A user scene id is `<name>_<scene>` with no underscore in the scene
  // name, so this can never be one of them.)
  const internalSilent = names.find(isSilent) === undefined ? `${name}__silent` : undefined;
  if (internalSilent !== undefined) {
    scores[internalSilent] = defineScore(internalSilent, {
      bpm: options.bpm,
      tracks: [],
      ...(options.timeSignature !== undefined ? { timeSignature: options.timeSignature } : {}),
      ...(options.category !== undefined ? { category: options.category } : {}),
      hushMusic: options.hushMusic ?? true,
      length: "1m",
    });
  }
  const silentScene = internalSilent ?? (names.find(isSilent) as string);
  const allNames = internalSilent === undefined ? names : [...names, internalSilent];
  // How long, in seconds, a scene left a moment ago may still be fading:
  // its fade begins on the next bar line and lasts `fade` measures — or
  // `fade + 1` when a variation waits out a far fade and the scene it
  // replaces fades over that wait (only a definition with variations
  // can do that). (In the one measure of an apart change-out less; this
  // is the outer bound.)
  const hasVariations = names.some((a) => names.some((b) => a !== b && family(a) === family(b)));
  const stillFading =
    (fade + (hasVariations ? 2 : 1)) * score(names[0] as string).timing.barSeconds + 1;
  const apart = (a: string, b: string): boolean => {
    if (isSilent(a) || isSilent(b) || family(a) === family(b)) return false;
    const [x, y] = [scenes[a] as BgmScene, scenes[b] as BgmScene];
    if (x.blend === "apart" || y.blend === "apart") return true;
    if (x.blend === "overlap" || y.blend === "overlap") return false;
    return x.key !== undefined && y.key !== undefined && !keysBlend(x.key, y.key);
  };
  const overlays = names
    .filter((scene) => scenes[scene]?.priority !== undefined)
    .sort((a, b) => (scenes[a]?.priority as number) - (scenes[b]?.priority as number));

  // What is known about a player, kept in memory for the time they are here.
  const base = `bgm_${name}`;
  const p = asPlayer(localVar("p"));
  const id = localVar("id");
  const of =
    (key: string) =>
    (who: Expr): VariableExpr =>
      memoryVar(`${base}_${key}`, who);
  const place = of("place"); // the scene of play()
  const heard = of("heard"); // the scene that is playing, for naming it
  const sounding = of("sounding"); // the scene the deck is sounding, the internal silence included
  const waiting = of("waiting"); // the scene that has to settle first ...
  const ticket = of("ticket"); // ... and the number of that wait: another one has replaced it when it differs
  const on = (scene: string, who: Expr): VariableExpr => memoryVar(`${base}_on_${scene}`, who);
  const reached = (scene: string, who: Expr): VariableExpr =>
    memoryVar(`${base}_bar_${scene}`, who);
  const left = (scene: string, who: Expr): VariableExpr => memoryVar(`${base}_left_${scene}`, who);
  const serial = memoryVar(`${base}_serial`);
  const forgetWait = [deleteVar(waiting(id)), deleteVar(ticket(id))];
  /** The text of a variable, "" when it is not set: an unset one equals nothing. */
  const read = (local: string, from: Expr): Stmt[] => [
    set(localVar(local), from),
    when(not(isSet(localVar(local))), set(localVar(local), "")),
  ];
  /** The local variable is one of these texts. */
  const isOneOf = (texts: readonly string[], ...parts: Expr[]): Cond =>
    contains(str(`|${texts.join("|")}|`), fmt("|", ...parts, "|"));
  const from = localVar("from");
  const to = localVar("to");
  const unix = (): Expr => unixTimestamp(now());

  // Change over from the scene that is heard to another one ("" is none).
  const pairs = names.flatMap((a) =>
    names.filter((b) => a !== b && apart(a, b)).map((b) => `${a}>${b}`),
  );
  /** Variation changes within one family, written as pairs are. */
  const variationPairs = names.flatMap((a) =>
    names.filter((b) => a !== b && family(a) === family(b)).map((b) => `${a}>${b}`),
  );
  const silent = ["", ...allNames.filter(isSilent)];
  const change = defineFunction(
    `${base}_change`,
    [param("p", "player"), param("to", "text")],
    null,
    [
      set(id, uuidOf(p)),
      ...forgetWait,
      ...read("from", sounding(id)),
      ifElse(
        equals(to, str("")),
        [deleteVar(heard(id)), deleteVar(sounding(id))],
        [set(sounding(id), to), set(heard(id), to)],
      ),
      // The internal silence sounds, so that it can end again, but it is
      // no scene to name: what is heard is nothing.
      ...(internalSilent === undefined
        ? []
        : [when(equals(to, internalSilent), deleteVar(heard(id)))]),
      set(localVar("out"), fade),
      set(localVar("in"), fade),
      set(localVar("delay"), 0),
      ...(pairs.length === 0
        ? []
        : [
            when(
              isOneOf(pairs, from, str(">"), to),
              set(localVar("out"), 1),
              set(localVar("delay"), 1),
            ),
          ]),
      // A scene left a moment ago may still be sounding its fade-out, and
      // the new one may be apart from that one even when it blends with
      // the scene being left (or with the silence between them). Then it
      // waits until that fade is over instead of sounding through it.
      ...names.flatMap((scene) =>
        names
          .filter((other) => other !== scene && apart(other, scene))
          .map((other) =>
            when(
              and(
                equals(to, scene),
                not(equals(from, other)),
                isSet(left(other, id)),
                lessOrEqual(minus(unix(), left(other, id)), stillFading),
              ),
              set(localVar("delay"), fade + 1),
            ),
          ),
      ),
      // A variation that has to wait out a far fade-out: the scene it
      // replaces fades over the same measures, so the notes they share
      // keep sounding through the wait instead of stopping one measure
      // short of it (the wait is fade + 1, the fade-out only fade).
      ...(variationPairs.length === 0
        ? []
        : [
            when(
              and(
                isOneOf(variationPairs, from, str(">"), to),
                lessOrEqual(localVar("out"), localVar("delay")),
              ),
              set(localVar("out"), asNum(localVar("delay"))),
            ),
          ]),
      // There is nothing to blend with.
      when(isOneOf(silent, from), set(localVar("in"), 0)),
      ...allNames.map((scene) =>
        when(
          equals(to, scene),
          ...names
            .filter((other) => other !== scene && family(other) === family(scene))
            .map((other) =>
              when(
                equals(from, other),
                // The delay counts here too: this play is the one
                // that begins the scene, so the general play below
                // (which carries it) would find it already begun
                // and do nothing (issue #268).
                score(scene).play(p, {
                  from: score(other),
                  fadeIn: asNum(localVar("in")),
                  delay: asNum(localVar("delay")),
                }),
              ),
            ),
          set(localVar("bar"), 0),
          when(
            isSet(left(scene, id)),
            when(
              lessOrEqual(minus(unix(), left(scene, id)), resume),
              set(localVar("bar"), times(floor(dividedBy(reached(scene, id), phrase)), phrase)),
            ),
          ),
          // Still fading out from before, it comes back from where it is
          // instead of jumping to full volume.
          when(
            and(isSet(left(scene, id)), lessOrEqual(minus(unix(), left(scene, id)), stillFading)),
            set(localVar("in"), fade),
          ),
          // Does nothing when the line above has begun it.
          score(scene).play(p, {
            from: asNum(localVar("bar")),
            fadeIn: asNum(localVar("in")),
            delay: asNum(localVar("delay")),
          }),
          // Back here, it is no longer a scene that was left.
          deleteVar(left(scene, id)),
        ),
      ),
      ...allNames.map((scene) =>
        when(
          equals(from, scene),
          set(reached(scene, id), score(scene).bar(p)),
          set(left(scene, id), unix()),
          score(scene).stop(p, { fadeOut: asNum(localVar("out")) }),
        ),
      ),
    ],
  );

  // Find out what the player should hear, and change over when it is something else.
  const check = defineFunction(`${base}_check`, [param("p", "player")], null, [
    set(id, uuidOf(p)),
    ...read("to", place(id)),
    ...overlays.map((scene) => when(isSet(on(scene, id)), set(to, scene))),
    ...read("from", sounding(id)),
    when(equals(to, from), ...forgetWait, stopTrigger()),
    // At the beginning, at the end and around an overlay there is no boundary to waver at.
    when(
      or(isOneOf([""], from), isOneOf(["", ...overlays], to), isOneOf(["", ...overlays], from)),
      callStmt(`${base}_change`, p, asText(to)),
      stopTrigger(),
    ),
    stopIf(equals(waiting(id), to)),
    add(serial, 1),
    set(localVar("me"), serial),
    set(ticket(id), serial),
    set(waiting(id), to),
    ...(settle > 0 ? [wait(settle, "ticks")] : []),
    stopIf(not(equals(ticket(id), localVar("me")))),
    stopIf(not(isOnline(p))),
    callStmt(`${base}_change`, p, asText(to)),
  ]);

  const play = defineFunction(`${base}_play`, [param("p", "player"), param("to", "text")], null, [
    stopIf(not(isOnline(p))),
    // A name of no scene is the silence.
    when(not(isOneOf(names, localVar("to"))), set(localVar("to"), str(silentScene))),
    set(place(uuidOf(p)), to),
    callStmt(`${base}_check`, p),
  ]);
  const overlay = defineFunction(
    `${base}_overlay`,
    [param("p", "player"), param("scene", "text"), param("on", "boolean")],
    null,
    [
      stopIf(not(isOnline(p))),
      set(id, uuidOf(p)),
      ...overlays.map((scene) =>
        when(
          equals(localVar("scene"), scene),
          ifElse(
            equals(localVar("on"), true),
            [set(on(scene, id), true)],
            [deleteVar(on(scene, id))],
          ),
        ),
      ),
      callStmt(`${base}_check`, p),
    ],
  );
  /** Forget what the player should hear. */
  const forget = (who: Expr): Stmt[] => [
    deleteVar(place(who)),
    ...overlays.map((scene) => deleteVar(on(scene, who))),
  ];
  const cut = defineFunction(`${base}_cut`, [param("p", "player")], null, [
    set(id, uuidOf(p)),
    ...forget(id),
    ...forgetWait,
    deleteVar(heard(id)),
    deleteVar(sounding(id)),
    ...allNames.map((scene) => score(scene).stop(p, { now: true })),
  ]);
  const stop = defineFunction(`${base}_stop`, [param("p", "player")], null, [
    set(id, uuidOf(p)),
    ...forget(id),
    callStmt(`${base}_check`, p),
  ]);

  const requireScene = (scene: string): string =>
    names.includes(scene) ? scene : fail(`there is no scene ${scene}`);
  const requireOverlay = (scene: string): string =>
    overlays.includes(scene)
      ? scene
      : fail(`scene ${scene} has no priority, which an overlay needs`);
  return {
    definitions: [
      ...allNames.map((scene) => score(scene).definition),
      change,
      check,
      play,
      overlay,
      stop,
      cut,
      // The engine goes on playing through a reload. Look again at what it
      // should be: a wait may have been lost, and a scene be new.
      onLoad([
        loopPlayers([
          set(id, uuidOf(loopPlayer())),
          ...forgetWait,
          ...read("heard", sounding(id)),
          ...allNames.map((scene) =>
            when(equals(localVar("heard"), scene), score(scene).play(loopPlayer())),
          ),
          callStmt(`${base}_check`, loopPlayer()),
        ]),
      ]),
      onQuit([
        set(id, uuidOf(player())),
        ...forget(id),
        ...forgetWait,
        deleteVar(heard(id)),
        deleteVar(sounding(id)),
        ...allNames.flatMap((scene) => [deleteVar(reached(scene, id)), deleteVar(left(scene, id))]),
      ]),
    ],
    scores: scores as Record<SceneName<S>, Score>,
    play: (who, scene) =>
      callStmt(`${base}_play`, who, typeof scene === "string" ? requireScene(scene) : scene),
    overlay: (who, scene) => callStmt(`${base}_overlay`, who, requireOverlay(scene), true),
    endOverlay: (who, scene) => callStmt(`${base}_overlay`, who, requireOverlay(scene), false),
    stop: (who, { now: cutNow = false } = {}) =>
      callStmt(cutNow ? `${base}_cut` : `${base}_stop`, who),
    scene: (who) => asText(heard(uuidOf(who))),
    isPlaying: (who, scene) => equals(heard(uuidOf(who)), requireScene(scene)),
  };
}
