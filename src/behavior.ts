import type { Bot } from "mineflayer";

/**
 * Behavior tests verify what emitted Skript scripts actually DO on a
 * live server, beyond loading without errors. A behavior test is a
 * TypeScript module (conventionally `behavior/<name>.behavior.ts`)
 * whose default export is a function taking a BehaviorContext:
 *
 * ```ts
 * import { defineBehavior } from "../../src/behavior.js";
 * export default defineBehavior(async (t) => {
 *   const bot = await t.connect("SkriptBot");
 *   await bot.waitForMessage(/ようこそ/);
 *   bot.disconnect();
 * });
 * ```
 */

export interface BehaviorBot {
  readonly username: string;
  /** Recent plain-text chat/system messages received by the bot (color codes stripped). */
  readonly messages: readonly string[];
  /**
   * Resolve with the first buffered or future message matching the
   * pattern. Throws on timeout, listing the messages seen recently.
   */
  waitForMessage(pattern: RegExp | string, timeoutMs?: number): Promise<string>;
  /** Send a chat message or a `/command`. */
  chat(text: string): void;
  // Checks that look only at what arrives after a point. A message of
  // the same text may have arrived earlier, and waitForMessage would
  // take that for the answer. In all of these a string has to be the
  // whole message; use a RegExp for a part of it.
  /** The point in `messages` where the next one will be, to pass as `from`. */
  mark(): number;
  /** Resolve with the first message from `from` on that matches. */
  waitNew(from: number, pattern: RegExp | string, timeoutMs?: number): Promise<TimedMessage>;
  /**
   * Send a command and wait for each expected message, whatever their
   * order. Resolves with the mark from just before the command.
   */
  run(command: string, ...expected: (RegExp | string)[]): Promise<number>;
  /**
   * Wait until the server has dealt with every command and click this
   * bot has sent. What it sent the bot meanwhile has then arrived as
   * well. Chat is different: the server handles it on the side, so a
   * later command can overtake it. After a chat message this throws
   * until waitNew (or run) has found something that came after it; wait
   * for what the script does with the message.
   */
  sync(): Promise<void>;
  /**
   * Assert that no message since `from` matches. This sends a marker
   * (see sync) and looks at what arrives before it, so it needs no
   * fixed delay. It cannot see what comes later: let the time pass
   * first when the script waits, or when a mob or a timer acts.
   */
  expectNone(from: number, pattern: RegExp | string): Promise<void>;
  /**
   * Click the newest chat text since `from` whose wording is exactly
   * `label`, waiting for it if necessary. A `run_command` runs and a
   * `custom` click (sendChoices) is sent, as if the player had clicked;
   * for any other action (`suggest_command`, `open_url`, ...) see what
   * is returned.
   */
  clickChat(from: number, label: string, timeoutMs?: number): Promise<ChatClick>;
  /**
   * How message number `index` (as in `messages`) is formatted: each part
   * after its color and styles, such as `{}Hi {red}you {#ff8800 bold}all`.
   */
  formattedMessage(index: number): string;
  /** Every entity the bot sees, players included and itself excluded, nearest first. */
  visibleEntities(): VisibleEntity[];
  /** Why the connection is gone (the reason of a kick, for example), or null while it is up. */
  lost(): string | null;
  /** Poll the bot's inventory until an item with this name appears. Throws on timeout. */
  expectInventoryItem(itemName: string, timeoutMs?: number): Promise<void>;
  /** The first inventory item with this name, with its components (RP-2), or null. Polls briefly. */
  inventoryItemInfo(itemName: string, timeoutMs?: number): Promise<InventoryItemInfo | null>;
  disconnect(): void;
  // World interaction controls (phase 14): enough of the bot's
  // body to exercise the gameplay events — digging, placing,
  // clicking and fighting — against the live server.
  /** Current position; block coordinates are the floor of these. */
  position(): { x: number; y: number; z: number };
  /** Minecraft name of the block at the coordinates ("grass_block"), or null for air / not loaded. */
  blockNameAt(x: number, y: number, z: number): string | null;
  /** Dig the block at the coordinates until it breaks. */
  digAt(x: number, y: number, z: number): Promise<void>;
  /** Stop an in-progress dig (e.g. one the server keeps cancelling). */
  stopDigging(): void;
  /** Equip the named inventory item in the main hand. Throws on timeout. */
  equipItem(itemName: string, timeoutMs?: number): Promise<void>;
  /** Place the held block on top of the block at the coordinates. */
  placeOnTopOf(x: number, y: number, z: number): Promise<void>;
  /** Right-click the block at the coordinates with the held item (or empty hand). */
  activateBlockAt(x: number, y: number, z: number): Promise<void>;
  /**
   * Right-click with these hands, all in one server tick, as a
   * client does whose main hand has nothing to do there. The target
   * is a block, the nearest entity with a Minecraft name, or the air
   * (straight up). A hand that clicks the air has to hold an item.
   * Several targets are clicked in turn, still in one tick.
   */
  rightClick(
    target: ClickTarget | readonly ClickTarget[],
    hands: readonly ("main" | "off")[],
  ): Promise<void>;
  /** Swing the main hand without aiming at anything (a left click into the air). */
  swingArm(): void;
  /** Attack the named player once. */
  attackPlayer(username: string): Promise<void>;
  /** Current health (20 is full). */
  health(): number;
  // Phase 19 controls: player state reads and sound / entity
  // observation — enough to exercise the state expressions and
  // the spawn / drop / play-sound effects.
  /** Current food level in points (20 is full; half of the script's drumstick value ×2). */
  food(): number;
  /** Current saturation (unscaled, as the script reads it). */
  saturation(): number;
  /** Current game mode as its name ("survival", "creative", ...). */
  gameMode(): string;
  /** Current experience level. (Total points are NOT exposed: the client's points value mirrors a stale server field under script manipulation, so tests assert totals through script readbacks instead.) */
  xpLevel(): number;
  /** What the experience bar shows, whatever the real experience is: the progress (0 to 1) and the level. */
  shownExperience(): { progress: number; level: number };
  /** How many visible entities with this Minecraft name (e.g. "zombie") the bot currently sees. */
  countEntities(entityName: string): number;
  /** Sound-effect packets the bot has received, oldest first (positions in block coordinates). */
  soundPackets(): readonly SoundPacket[];
  /** Stop-sound packets the bot has received, oldest first. */
  soundStops(): readonly SoundStopPacket[];
  /** Poll until a sound-effect packet arrives near the point, considering only packets from index `fromIndex` of soundPackets() on (snapshot it before triggering the sound). Throws on timeout. */
  waitForSoundNear(
    x: number,
    y: number,
    z: number,
    radius?: number,
    timeoutMs?: number,
    fromIndex?: number,
  ): Promise<SoundPacket>;
  // Phase 16 controls: entity interaction, item tossing and
  // sleeping — enough to exercise the pickup / drop / bed events.
  /** Right-click the nearest visible entity with this Minecraft name (e.g. "villager"). */
  activateEntityByName(entityName: string, timeoutMs?: number): Promise<void>;
  /** Toss one stack of the named inventory item onto the ground (a player drop). */
  tossItem(itemName: string): Promise<void>;
  /** Poll until no inventory item with this name remains. Throws on timeout. */
  expectNoInventoryItem(itemName: string, timeoutMs?: number): Promise<void>;
  /** Sleep in the bed block at the coordinates. */
  sleepAt(x: number, y: number, z: number): Promise<void>;
  /** Get out of bed. */
  wake(): Promise<void>;
  /** Close an open container window (e.g. a villager's trade screen after a right click), if any. */
  closeWindow(): void;
  // Phase 17 controls: inventory windows — enough to exercise
  // the GUI statements and the inventory click / close events.
  /** Poll until a container window is open (optionally with a title containing the text). Throws on timeout. */
  waitForWindow(titlePart?: string, timeoutMs?: number): Promise<void>;
  /** The open window's title as raw text (a JSON chat component string), or null when no container is open. */
  windowTitle(): string | null;
  /** The item in a window slot, or null for an empty slot / no window. */
  windowSlotItem(slot: number): WindowSlotItem | null;
  /** Click a window slot (raw window index: top inventory first, then the player's own inventory). Left-click by default; `button` 1 is a right click. */
  clickWindowSlot(slot: number, button?: number): Promise<void>;
  // Phase 28 controls: the cursor item and drag clicks.
  /** The item on the cursor (the carried item), or null when the cursor is empty. */
  cursorItem(): WindowSlotItem | null;
  /** Drag the carried item across the given raw window slots in order (a left or right drag). */
  dragWindowSlots(slots: number[], side: "left" | "right"): Promise<void>;
  // Phase 21 controls: display packets — enough to exercise
  // the title / action bar / boss bar effects by what the
  // client actually received, not by script readbacks alone.
  /** Plain texts of the set_title_text packets received, oldest first. */
  titleTexts(): readonly string[];
  /** Plain texts of the set_title_subtitle packets received, oldest first. */
  titleSubtitles(): readonly string[];
  /** The set_title_time packets received, oldest first (ticks). */
  titleTimes(): readonly TitleTimePacket[];
  /** The reset flags of the clear_titles packets received, oldest first (false = clear, true = reset). */
  titleClears(): readonly boolean[];
  /** Plain texts of the action_bar packets received, oldest first. */
  actionBarTexts(): readonly string[];
  /** The boss_bar packets received, oldest first. */
  bossBarPackets(): readonly BossBarPacket[];
  /**
   * Every entry of every player_info packet received since the
   * connection was made — the joining bundle included, which a
   * listener attached after spawn would miss — oldest first.
   * Enough to pin what a client is told a player's name in the
   * list and their list order are.
   * An order-only update leaves `listPriority` null because
   * `minecraft-data` 1.21.11 swaps bits 6 and 7; see
   * `decodeOrderUpdates` in the tablist suite for reading it from bytes.
   */
  playerInfoEntries(): readonly PlayerInfoEntry[];
  /** Poll until a title text packet with exactly this plain text arrives, considering only packets from index `fromIndex` of titleTexts() on. Throws on timeout. */
  waitForTitleText(text: string, timeoutMs?: number, fromIndex?: number): Promise<void>;
  /** Poll until a title times packet with exactly these tick values arrives, considering only packets from index `fromIndex` of titleTimes() on. Throws on timeout. */
  waitForTitleTimes(
    fadeIn: number,
    stay: number,
    fadeOut: number,
    timeoutMs?: number,
    fromIndex?: number,
  ): Promise<void>;
  /** Poll until a clear_titles packet with this reset flag arrives, considering only packets from index `fromIndex` of titleClears() on. Throws on timeout. */
  waitForTitleClear(reset: boolean, timeoutMs?: number, fromIndex?: number): Promise<void>;
  /** Poll until an action bar packet with exactly this plain text arrives, considering only packets from index `fromIndex` of actionBarTexts() on. Throws on timeout. */
  waitForActionBarText(text: string, timeoutMs?: number, fromIndex?: number): Promise<void>;
  /** Poll until a boss_bar packet with this action arrives, considering only packets from index `fromIndex` of bossBarPackets() on; resolves with the packet. Throws on timeout. */
  waitForBossBarAction(
    action: number,
    timeoutMs?: number,
    fromIndex?: number,
  ): Promise<BossBarPacket>;
  // Phase 22 controls: fishing and generic entity combat —
  // enough to exercise the fishing sub-events (cast / bite /
  // catch / escape / reel by hand) and a mob kill for the
  // generalized death event.
  /** Look at the given world point (the fishing casts aim this way). */
  lookAtPoint(x: number, y: number, z: number): Promise<void>;
  /** Start using the held item (casts a fishing rod). */
  activateItem(): void;
  /** Stop using the held item. */
  deactivateItem(): void;
  /** Cast and fish until a catch is reeled in (mineflayer's full cast → bite → reel cycle). Throws on timeout; on timeout the line is reeled in to reset. */
  fishOnce(timeoutMs?: number): Promise<void>;
  /** Attack the nearest visible entity with this Minecraft name (e.g. "zombie") once. */
  attackEntityByName(entityName: string, timeoutMs?: number): Promise<void>;
  // Feedback batch D controls: sneaking and table-free
  // crafting — enough to exercise the toggle-sneak and craft
  // events.
  /** Set the sneak control state (each change fires the toggle-sneak event on the server). */
  setSneak(on: boolean): void;
  /** Set the sprint control state (each change fires the toggle-sprint event on the server). */
  setSprint(on: boolean): void;
  /** Open the elytra the bot wears while it falls. */
  startGliding(): Promise<void>;
  /** Set the forward-walk control state (ext-events: walking is what fires the move / area events on the server). */
  setForward(on: boolean): void;
  /** Craft one batch of the named item from inventory materials, without a crafting table (the 2x2 grid). Throws when no usable recipe exists. */
  craftItem(itemName: string, timeoutMs?: number): Promise<void>;
  // RP-3 controls: resource-pack offers — enough to exercise the
  // engine's sendResourcePack and the resourcePackStatus event by
  // what the client was offered and how it answered.
  /** Resource-pack offers the server has sent this bot, oldest first. */
  resourcePackOffers(): readonly ResourcePackOffer[];
  /**
   * Answer the most recent pack offer with the given status
   * sequence (protocol statuses: "accepted", "downloaded",
   * "successfully_loaded", "declined", "failed_download"). The
   * caller fetches the pack bytes itself when it wants the
   * "downloaded" step to be honest.
   */
  answerResourcePack(statuses: readonly string[]): void;
  /** The clickable labels in the chat messages received (sendChoices), oldest first. */
  chatButtons(): readonly ChatButton[];
  /**
   * Click a chat label, as a player does. Any id can be sent, received or
   * not: a modified client can do that, too.
   */
  pressChatButton(id: string): void;
}

/** A label in the chat that sends a custom click to the server. */
export interface ChatButton {
  /** The label as plain text. */
  text: string;
  /** The key the click sends. */
  id: string;
}

/** What BehaviorBot.rightClick() aims at. */
export type ClickTarget = { x: number; y: number; z: number } | { entity: string } | "air";

/** A resource-pack offer the server sent a bot (RP-3): the download URL and the hash the server declared, when it sent one. */
export interface ResourcePackOffer {
  url: string;
  hash: string | null;
}

/**
 * A sound-effect packet the bot received (phase 19). `soundId`
 * is the registry id when the server sent one (the original's
 * play-sound form does); `soundName` is set for direct-name
 * packets (e.g. the vanilla /playsound command, and sounds
 * outside the registry). `name` is the sound's name either way,
 * without a "minecraft:" prefix. A sound that follows an entity
 * comes with its `entityId` instead of a position; x / y / z are
 * then where the bot last saw that entity (NaN when unknown).
 */
export interface SoundPacket {
  soundId: number | null;
  soundName: string | null;
  /** The decoded name, or null when the bot's data has none for the registry id. */
  name: string | null;
  /** The volume slider: "master", "record", "block", ... */
  category: string | null;
  entityId: number | null;
  /** When the packet arrived (Date.now()). */
  receivedAt: number;
  volume: number;
  pitch: number;
  x: number;
  y: number;
  z: number;
}

/** A stop-sound packet the bot received: null means every category / every sound. */
export interface SoundStopPacket {
  category: string | null;
  name: string | null;
}

/** An item seen in a window slot (phase 17): its Minecraft name, stack count, and custom meta text. */
export interface WindowSlotItem {
  name: string;
  count: number;
  /** The custom display name, when the item carries one. */
  customName: string | null;
  /** The lore lines, when the item carries lore. */
  lore: string[];
}

export interface TimedMessage {
  msg: string;
  /** When it arrived (Date.now()). */
  at: number;
}

/** What a click on a chat text does. */
export interface ChatClick {
  /** "run_command", "suggest_command", "open_url", "copy_to_clipboard", ... */
  action: string;
  /** The command, id, URL or text that goes with it. */
  value: string;
}

export interface VisibleEntity {
  /** Minecraft name of its type: "zombie", "player", "text_display", ... */
  type: string;
  /** The player's name, or the custom name without colors; null when it has none. */
  name: string | null;
  position: { x: number; y: number; z: number };
}

/** An item in the bot's own inventory, with its RP-2 components. */
export interface InventoryItemInfo {
  name: string;
  count: number;
  /** The custom display name, when the item carries one. */
  customName: string | null;
  /** The `item_model` component value (`ns:path`), or null when unset. */
  itemModel: string | null;
  /** The first CustomModelData float, or null when the item carries none. */
  customModelData: number | null;
}

/** A set_title_time packet the bot received (phase 21), in ticks. */
export interface TitleTimePacket {
  fadeIn: number;
  stay: number;
  fadeOut: number;
}

/**
 * A boss_bar packet the bot received (phase 21). `action` is
 * the protocol action: 0 add, 1 remove, 2 update health, 3
 * update title, 4 update style, 5 update flags. Fields a
 * packet does not carry are null. `title` is the plain text of
 * the title component; `color` is the protocol color enum
 * (pink 0, blue 1, red 2, green 3, yellow 4, purple 5,
 * white 6); `dividers` is the protocol style enum (solid 0,
 * 6 notches 1, 10 notches 2, 12 notches 3, 20 notches 4).
 */
export interface BossBarPacket {
  action: number;
  title: string | null;
  health: number | null;
  color: number | null;
  dividers: number | null;
}

/** One entry of a player_info packet the bot received. */
export interface PlayerInfoEntry {
  /** Whether the packet carried the add-player flag (the joining information). */
  addPlayer: boolean;
  uuid: string;
  /** The profile name, when the packet carries one (add packets do). */
  name: string | null;
  /** The plain text of the display name, or null when the packet carries none. */
  displayName: string | null;
  /** The list order, or null when the packet carries none. */
  listPriority: number | null;
}

export interface BehaviorContext {
  /**
   * Which runtime the sandbox is running: "skript" (the real Skript
   * plugin executing emitted .sk files) or "engine" (the skript-ts
   * engine jar executing IR). Tests for engine-builtin features check
   * this and only exercise the feature under the engine.
   */
  readonly mode: "skript" | "engine";
  /** The sandbox server's directory, for tests that talk to the engine through files. */
  readonly serverDir: string;
  /** The Java executable the sandbox runs on. */
  readonly javaPath: string;
  /**
   * Connect a bot with the given offline-mode username and wait
   * until it has spawned. It respawns by itself when it dies, unless
   * `respawn` is false.
   */
  connect(username: string, options?: { respawn?: boolean }): Promise<BehaviorBot>;
  /**
   * Run a command on the server console (e.g. `op SomeBot`). Resolves
   * when it has run and the bots have received what it changed. What a
   * script or a mob does later is not waited for.
   */
  console(command: string): Promise<void>;
  /**
   * Let this many ticks of game time pass: the server runs them as fast
   * as it can (`/tick sprint`), none left out, so everything a script or
   * the game counts in ticks goes on as usual. What the bots did before
   * has reached the server by then, a disconnect included, and what
   * happened in the ticks has reached the bots when this resolves. A few
   * ticks more may pass.
   *
   * It is not time for anything that goes by the clock: a bot that
   * walks, falls or digs, a web request, now() in a script. Wait for
   * what these cause, or use sleep.
   */
  passTicks(ticks: number): Promise<void>;
  /** Wait by the clock. For time that a script or the game needs, see passTicks. */
  sleep(ms: number): Promise<void>;
  /**
   * Call `read` until `ok` accepts what it returns, and resolve with
   * that. Without `ok`, any truthy value will do. A timeout names `what`
   * and shows the last value, so read something that explains itself:
   *
   *   await t.waitUntil("full health", () => bot.health(), (hp) => hp === 20);
   *
   * Fails at once when a bot is kicked or loses its connection during
   * the wait, unless the test disconnected it or that was awaited.
   */
  waitUntil<T>(
    what: string,
    read: () => T | Promise<T>,
    ok?: (value: T) => boolean,
    timeoutMs?: number,
  ): Promise<T>;
  /**
   * How many entities the server finds for a selector, for example
   * `@e[type=zombie,tag=boss]`. Unlike what a bot sees, this reaches
   * every loaded chunk; entities in unloaded ones do not count.
   * Coordinates and distances are relative to the world spawn.
   */
  entityCount(selector: string): Promise<number>;
  /** Wait until the server finds an entity for the selector (see entityCount). */
  waitForEntity(selector: string, timeoutMs?: number): Promise<void>;
  /** Wait until the server finds none any more. */
  waitForNoEntity(selector: string, timeoutMs?: number): Promise<void>;
  /**
   * Wait until every chunk between two corners of the overworld is
   * loaded, entities included. Commands such as `fill` fail before that.
   * A teleport or `/forceload` only starts the loading, and it goes by
   * the clock: passTicks is no time for it.
   */
  waitForLoaded(x1: number, z1: number, x2?: number, z2?: number): Promise<void>;
}

/** What the runner has on top. */
export interface BehaviorRunnerContext extends BehaviorContext {
  /**
   * After a suite: disconnect the bots it left connected, and wait until
   * the server has let go of all of them.
   */
  release(): Promise<void>;
}

export type BehaviorTest = (t: BehaviorContext) => Promise<void>;

/** Identity helper that gives behavior test modules a typed default export. */
export function defineBehavior(fn: BehaviorTest): BehaviorTest {
  return fn;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function stripColor(s: string): string {
  return s.replace(/§[0-9a-fk-orx]/gi, "");
}

/** The raw sound_effect packet shape on the wire (phase 19): the sound is a holder (registry id or a direct name) and the position is fixed-point (×8). */
interface RawSoundPacket {
  sound?: { soundId?: number; data?: { soundName?: string } };
  x?: number;
  y?: number;
  z?: number;
  /** Set on entity_sound_effect, which has no position. */
  entityId?: number;
  soundCategory?: string | number;
  volume?: number;
  pitch?: number;
}

/** The raw stop_sound packet shape on the wire: `source` is the category's index. */
interface RawStopSoundPacket {
  source?: number;
  sound?: string;
}

/** The protocol's sound categories, by index. */
const SOUND_SOURCES = [
  "master",
  "music",
  "record",
  "weather",
  "block",
  "hostile",
  "neutral",
  "player",
  "ambient",
  "voice",
  "ui",
];

const withoutMinecraft = (name: string): string => name.replace(/^minecraft:/, "");

/**
 * The raw set_cursor_item packet shape on the wire (phase 28):
 * the server's authoritative carried item. mineflayer 4.39 has
 * no listener for this packet, so its window.selectedItem never
 * reflects server-side cursor changes.
 */
interface RawCursorItemPacket {
  contents?: {
    itemCount?: number;
    itemId?: number;
    components?: { type?: unknown; data?: unknown }[];
  };
}

/** The raw add_resource_pack packet shape on the wire (RP-3). */
interface RawResourcePackPacket {
  uuid?: unknown;
  url?: string;
  hash?: string;
}

/** The raw display packet shapes on the wire (phase 21): text fields are chat components in NBT form. */
interface RawTextPacket {
  text?: unknown;
}
interface RawTitleTimePacket {
  fadeIn?: number;
  stay?: number;
  fadeOut?: number;
}
interface RawClearTitlesPacket {
  reset?: boolean;
}
interface RawBossBarPacket {
  action?: number;
  title?: unknown;
  health?: number;
  color?: number;
  dividers?: number;
}
interface RawPlayerInfoPacket {
  action?: Record<string, boolean>;
  data?: {
    uuid?: unknown;
    player?: { name?: string };
    displayName?: unknown;
    listPriority?: number;
  }[];
}

/**
 * Flatten a chat component (phase 21) to its plain text.
 * Components arrive as prismarine-nbt nodes ({type:'string'},
 * {type:'compound'}, {type:'list'}), as plain JSON components
 * ({text, extra}), or occasionally as a JSON string; color and
 * style fields are dropped — display tests assert on text and
 * on the packet fields, not on styling.
 */
function componentPlainText(v: unknown): string {
  if (typeof v === "string") {
    if (v.startsWith("{") || v.startsWith("[")) {
      try {
        return componentPlainText(JSON.parse(v) as unknown);
      } catch {
        return v;
      }
    }
    return v;
  }
  if (v === null || typeof v !== "object") return "";
  const rec = v as Record<string, unknown>;
  if (rec.type === "string" && typeof rec.value === "string") return rec.value;
  if (rec.type === "list") {
    const val = rec.value as { value?: unknown[] } | undefined;
    return (val?.value ?? []).map(componentPlainText).join("");
  }
  if (rec.type === "compound" && rec.value !== null && typeof rec.value === "object") {
    return componentPlainText(rec.value);
  }
  let out = "";
  // A plain string among components arrives under an empty key.
  if (typeof rec[""] === "string") out += rec[""];
  if (typeof rec.text === "string") out += rec.text;
  else if (rec.text !== undefined) out += componentPlainText(rec.text);
  if (Array.isArray(rec.extra)) out += rec.extra.map(componentPlainText).join("");
  else if (rec.extra !== undefined) out += componentPlainText(rec.extra);
  return out;
}

const STYLES = ["bold", "italic", "underlined", "strikethrough", "obfuscated"] as const;

/** A chat component as `{color styles}text` for every part that looks different. */
function formattedText(component: unknown): string {
  let out = "";
  let last: string | null = null;
  const visit = (part: unknown, outer: Record<string, unknown>): void => {
    if (Array.isArray(part)) {
      // The first of a list is the parent of the rest.
      const [first, ...rest] = part as unknown[];
      visit(typeof first === "object" ? { ...first, extra: rest } : first, outer);
      if (typeof first !== "object") for (const child of rest) visit(child, outer);
      return;
    }
    const record = (typeof part === "object" && part !== null ? part : { text: part }) as Record<
      string,
      unknown
    >;
    const look = { ...outer };
    for (const key of ["color", ...STYLES]) {
      if (record[key] !== undefined) look[key] = record[key];
    }
    const text = record.text ?? record[""] ?? "";
    if (text !== "") {
      const on = STYLES.filter((style) => Number(look[style] ?? 0) === 1);
      const now = [String(look.color ?? "").toLowerCase(), ...on].filter(Boolean).join(" ");
      if (now !== last) out += `{${now}}`;
      last = now;
      out += String(text);
    }
    for (const child of Array.isArray(record.extra) ? record.extra : []) visit(child, look);
  };
  visit(component, {});
  return out;
}

/** The parts of a chat component that send a custom click. */
function customClicks(component: unknown): ChatButton[] {
  const v = plainNbt(component);
  if (v === null || typeof v !== "object") return [];
  const { click_event: click, extra } = v as {
    click_event?: { action?: unknown; id?: unknown };
    extra?: unknown;
  };
  if (click?.action === "custom" && typeof click.id === "string") {
    return [{ text: componentPlainText(v), id: click.id }];
  }
  return Array.isArray(extra) ? extra.flatMap(customClicks) : [];
}

/** An NBT node as the plain value it holds. */
function plainNbt(v: unknown): unknown {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(plainNbt);
  const rec = v as Record<string, unknown>;
  if (typeof rec.type === "string" && "value" in rec) return plainNbt(rec.value);
  return Object.fromEntries(Object.entries(rec).map(([k, x]) => [k, plainNbt(x)]));
}

/** A protocol varint. */
function varInt(value: number): number[] {
  const out: number[] = [];
  for (let rest = value; ; rest >>>= 7) {
    if (rest < 0x80) return [...out, rest];
    out.push((rest & 0x7f) | 0x80);
  }
}

/** The number of a packet to the server in the Minecraft version the bot speaks. */
function packetNumber(bot: Bot, name: string): number {
  // The definition is [container, [the name: [mapper, { mappings: { number: name } }], ...]].
  const { play } = (bot.registry as unknown as { protocol: ProtocolData }).protocol;
  const [, fields] = play.toServer.types.packet;
  for (const [number, known] of Object.entries(fields[0]?.type[1].mappings ?? {})) {
    if (known === name) return Number(number);
  }
  throw new Error(`Minecraft ${bot.version} has no ${name} packet`);
}

/** The part of minecraft-data's protocol that numbers the packets. */
interface ProtocolData {
  play: {
    toServer: {
      types: {
        packet: [string, { type: [string, { mappings?: Record<string, string> }] }[]];
      };
    };
  };
}

/** Does a message match, as the checks from a mark understand it? */
const matches = (pattern: RegExp | string, msg: string): boolean =>
  typeof pattern === "string" ? msg === pattern : msg.search(pattern) >= 0;

/** The answers to sync(), which are not what a test looks for. */
const SYNC_ANSWER = /sync-\d+<--\[HERE\]$|^Chat disabled in client options\.$/;

/** A kick reason as text: a component without any (a translation key) as JSON. */
function reasonText(reason: unknown): string {
  const text = componentPlainText(reason) || JSON.stringify(reason) || String(reason);
  // The one kick whose reason lies in the setup of the sandbox.
  return /disconnect\.spam|Kicked for spamming/.test(text)
    ? `${text} (too many commands at once: run .github/scripts/verify-sandbox.sh again, whose spigot.yml allows it)`
    : text;
}

/** What a click on the text `label` inside a chat component does, or null. */
function findClick(component: unknown, label: string): ChatClick | null {
  if (Array.isArray(component)) {
    for (const part of component) {
      const hit = findClick(part, label);
      if (hit !== null) return hit;
    }
    return null;
  }
  if (typeof component !== "object" || component === null) return null;
  const record = component as Record<string, unknown>;
  // Innermost first: its own click event wins over the one around it.
  const inner = findClick(record["extra"], label) ?? findClick(record["with"], label);
  if (inner !== null) return inner;
  const event = record["click_event"];
  if (typeof event !== "object" || event === null) return null;
  if (stripColor(componentPlainText(component)) !== label) return null;
  const { action, ...rest } = event as Record<string, unknown>;
  const value =
    rest["id"] ?? rest["command"] ?? rest["url"] ?? rest["value"] ?? rest["page"] ?? rest["path"];
  return {
    action: String(action),
    value: typeof value === "string" ? value : JSON.stringify(rest),
  };
}

class MineflayerBehaviorBot implements BehaviorBot {
  readonly messages: string[] = [];
  private readonly arrivals: number[] = [];
  /** The components of the messages, by the same index. */
  private readonly components: unknown[] = [];
  private syncs = 0;
  private pings = 0;
  /** The number of the last ping that was answered. */
  private ponged = 0;
  /** Teleported, and the answer has not left yet: the bot sends it at its next tick. */
  private answerDue = false;
  /** The last chat message whose effect no check has waited for, and the mark at that time. */
  private openChat: { text: string; from: number } | null = null;
  private closing = false;
  private readonly sounds: SoundPacket[] = [];
  private readonly soundStopLog: SoundStopPacket[] = [];
  private readonly titleTextLog: string[] = [];
  private readonly titleSubtitleLog: string[] = [];
  private readonly titleTimeLog: TitleTimePacket[] = [];
  private readonly titleClearLog: boolean[] = [];
  private readonly actionBarLog: string[] = [];
  private readonly bossBarLog: BossBarPacket[] = [];
  private readonly playerInfoLog: PlayerInfoEntry[] = [];
  private readonly packOffers: ResourcePackOffer[] = [];
  private latestPackUuid: unknown = null;
  private readonly buttonLog: ChatButton[] = [];
  private serverCursor: WindowSlotItem | null = null;
  private serverCursorFresh = false;
  private readonly waiters: {
    pattern: RegExp | string;
    resolve: (msg: string) => void;
    reject: (err: Error) => void;
    timer: NodeJS.Timeout;
  }[] = [];
  private failure: Error | null = null;

  constructor(private readonly bot: Bot) {
    // Raw sound packets (phase 19): the high-level
    // soundEffectHeard event drops packets whose registry id
    // the client's data tables cannot name, so capture the wire
    // form directly.
    const client = (
      this.bot as unknown as {
        _client: { on(ev: string, fn: (p: RawSoundPacket) => void): void };
      }
    )._client;
    const onSound = (p: RawSoundPacket): void => {
      const soundId = typeof p.sound?.soundId === "number" ? p.sound.soundId : null;
      const soundName =
        typeof p.sound?.data?.soundName === "string" ? p.sound.data.soundName : null;
      const entityId = typeof p.entityId === "number" ? p.entityId : null;
      const seen = entityId === null ? undefined : this.bot.entities[entityId]?.position;
      this.sounds.push({
        soundId,
        soundName,
        name: soundName !== null ? withoutMinecraft(soundName) : this.registrySoundName(soundId),
        category:
          typeof p.soundCategory === "number"
            ? (SOUND_SOURCES[p.soundCategory] ?? null)
            : (p.soundCategory ?? null),
        entityId,
        receivedAt: Date.now(),
        volume: p.volume ?? 0,
        pitch: p.pitch ?? 0,
        x: entityId === null ? (p.x ?? 0) / 8 : (seen?.x ?? Number.NaN),
        y: entityId === null ? (p.y ?? 0) / 8 : (seen?.y ?? Number.NaN),
        z: entityId === null ? (p.z ?? 0) / 8 : (seen?.z ?? Number.NaN),
      });
    };
    client.on("sound_effect", onSound);
    client.on("entity_sound_effect", onSound);
    // Raw display packets (phase 21): titles, the action bar
    // and boss bars have no high-level mineflayer events, so
    // capture the wire forms directly, like the sound packets.
    const displayClient = (
      this.bot as unknown as {
        _client: { on<T>(ev: string, fn: (p: T) => void): void };
      }
    )._client;
    displayClient.on<RawStopSoundPacket>("stop_sound", (p) => {
      this.soundStopLog.push({
        category: p.source === undefined ? null : (SOUND_SOURCES[p.source] ?? null),
        name: p.sound === undefined ? null : withoutMinecraft(p.sound),
      });
    });
    displayClient.on<RawTextPacket>("set_title_text", (p) => {
      this.titleTextLog.push(componentPlainText(p.text));
    });
    displayClient.on<RawTextPacket>("set_title_subtitle", (p) => {
      this.titleSubtitleLog.push(componentPlainText(p.text));
    });
    displayClient.on<RawTitleTimePacket>("set_title_time", (p) => {
      this.titleTimeLog.push({
        fadeIn: p.fadeIn ?? -1,
        stay: p.stay ?? -1,
        fadeOut: p.fadeOut ?? -1,
      });
    });
    displayClient.on<RawClearTitlesPacket>("clear_titles", (p) => {
      this.titleClearLog.push(p.reset === true);
    });
    displayClient.on<RawTextPacket>("action_bar", (p) => {
      this.actionBarLog.push(componentPlainText(p.text));
    });
    displayClient.on<RawBossBarPacket>("boss_bar", (p) => {
      this.bossBarLog.push({
        action: p.action ?? -1,
        title: p.title !== undefined ? componentPlainText(p.title) : null,
        health: typeof p.health === "number" ? p.health : null,
        color: typeof p.color === "number" ? p.color : null,
        dividers: typeof p.dividers === "number" ? p.dividers : null,
      });
    });
    // Raw player_info packets: captured from the connection's
    // start, so the joining bundle (which arrives around spawn,
    // before a suite can attach its own listener) is in the log
    // with its display names and list orders.
    displayClient.on<RawPlayerInfoPacket>("player_info", (p) => {
      for (const e of p.data ?? []) {
        this.playerInfoLog.push({
          addPlayer: p.action?.add_player === true,
          uuid: String(e.uuid ?? ""),
          name: e.player?.name ?? null,
          displayName: e.displayName == null ? null : componentPlainText(e.displayName),
          listPriority: e.listPriority ?? null,
        });
      }
    });
    displayClient.on<{ content?: unknown }>("system_chat", (p) => {
      this.buttonLog.push(...customClicks(p.content));
    });
    // Raw cursor packet (phase 28): the server's authoritative
    // carried item. mineflayer does not consume set_cursor_item,
    // so its selectedItem only ever reflects the bot's own click
    // predictions; server-side cursor changes (the engine's
    // setCursorItem, a drag's distribution or restoration) would
    // be invisible to cursorItem() without this capture. A local
    // click or drag invalidates the capture (see clickWindowSlot
    // / dragWindowSlots) until the server re-syncs.
    displayClient.on<RawCursorItemPacket>("set_cursor_item", (p) => {
      this.serverCursor = readCursorPacketItem(this.bot, p);
      this.serverCursorFresh = true;
    });
    // Raw resource-pack packets (RP-3): mineflayer's own plugin
    // only auto-answers during the configuration phase, so the
    // offer (uuid + url + hash) is captured here for tests to
    // inspect and answer explicitly via answerResourcePack().
    const packClient = (
      this.bot as unknown as {
        _client: {
          on(ev: string, fn: (p: RawResourcePackPacket) => void): void;
          write(name: string, data: unknown): void;
        };
      }
    )._client;
    packClient.on("add_resource_pack", (p) => {
      this.packOffers.push({ url: String(p.url ?? ""), hash: p.hash ?? null });
      this.latestPackUuid = p.uuid ?? null;
    });
    this.bot._client.on("ping_response", ({ id }: { id: bigint }) => {
      this.ponged = Number(id);
    });
    this.bot._client.on("position", () => {
      this.answerDue = true;
    });
    this.bot.on("forcedMove", () => {
      this.answerDue = false;
    });
    this.bot.on("messagestr", (raw, _position, component) => {
      const msg = stripColor(raw);
      this.messages.push(msg);
      this.arrivals.push(Date.now());
      this.components.push((component as unknown as { json?: unknown } | undefined)?.json);
      // Retention must far exceed any test's message volume:
      // behavior tests delimit expectations by INDEX into this
      // array ("marks"), and dropping entries from the front
      // silently invalidates every outstanding mark — with the
      // old 200 cap, ambient broadcast spam (the sandbox's mobs
      // hurting each other, reported by the damage sample) filled
      // the buffer mid-test and later waits timed out on messages
      // that had in fact arrived (phase 16, events2 pickup).
      if (this.messages.length > 100_000) {
        for (const log of [this.messages, this.arrivals, this.components]) log.shift();
      }
      for (const w of this.waiters.slice()) {
        const hit = typeof w.pattern === "string" ? msg.includes(w.pattern) : w.pattern.test(msg);
        if (hit) {
          this.waiters.splice(this.waiters.indexOf(w), 1);
          clearTimeout(w.timer);
          w.resolve(msg);
        }
      }
    });
    this.bot.on("kicked", (reason) => {
      this.setFailure(new Error(`bot was kicked: ${reasonText(reason)}`));
    });
    this.bot.on("error", (err) => {
      this.setFailure(err instanceof Error ? err : new Error(String(err)));
    });
    this.bot.on("end", () => {
      this.setFailure(new Error("bot connection ended"));
    });
  }

  get username(): string {
    return this.bot.username;
  }

  private setFailure(err: Error): void {
    if (this.failure === null) this.failure = err;
    for (const w of this.waiters.splice(0)) {
      clearTimeout(w.timer);
      w.reject(this.failure);
    }
  }

  lost(): string | null {
    return this.failure?.message ?? null;
  }

  /** Lost without the test having asked for it. */
  get dropped(): Error | null {
    return this.closing ? null : this.failure;
  }

  /**
   * Wait until the bot has received everything the server has sent it so
   * far: a round trip on its connection, as the client's ping display
   * makes. The server does nothing else for it. After a teleport, the
   * server has the bot's answer as well: it repeats the place and the
   * look, and would undo what a script has changed of them meanwhile.
   * Ends as well when the connection does.
   */
  async received(): Promise<void> {
    const deadline = Date.now() + 15_000;
    const roundTrip = async (): Promise<void> => {
      const id = ++this.pings;
      if (this.failure === null) this.bot._client.write("ping_request", { id: BigInt(id) });
      while (this.ponged < id && this.failure === null) {
        if (Date.now() >= deadline) throw new Error(`${this.username} got no answer within 15s`);
        await sleep(5);
      }
    };
    await roundTrip();
    if (!this.answerDue) return;
    while (this.answerDue && this.failure === null) {
      if (Date.now() >= deadline) throw new Error(`${this.username} did not answer a teleport`);
      await sleep(5);
    }
    await roundTrip();
  }

  /** One step of a loop that waits; ends it when the connection is gone. */
  private async pause(ms: number): Promise<void> {
    if (this.failure !== null) throw this.failure;
    await sleep(ms);
  }

  waitForMessage(pattern: RegExp | string, timeoutMs = 20_000): Promise<string> {
    for (const msg of this.messages) {
      const hit = typeof pattern === "string" ? msg.includes(pattern) : pattern.test(msg);
      if (hit) return Promise.resolve(msg);
    }
    if (this.failure !== null) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.timer === timer);
        if (idx >= 0) this.waiters.splice(idx, 1);
        const recent = this.messages.slice(-10).join(" | ") || "(none)";
        reject(
          new Error(
            `timed out after ${timeoutMs}ms waiting for message ${String(pattern)}; recent messages: ${recent}`,
          ),
        );
      }, timeoutMs);
      timer.unref();
      this.waiters.push({ pattern, resolve, reject, timer });
    });
  }

  chat(text: string): void {
    if (!text.startsWith("/")) this.openChat = { text, from: this.mark() };
    this.bot.chat(text);
  }

  mark(): number {
    return this.messages.length;
  }

  async waitNew(from: number, pattern: RegExp | string, timeoutMs = 15_000): Promise<TimedMessage> {
    const deadline = Date.now() + timeoutMs;
    for (let i = from; ;) {
      for (; i < this.messages.length; i++) {
        const msg = this.messages[i] as string;
        if (!matches(pattern, msg)) continue;
        if (this.openChat !== null && i >= this.openChat.from) this.openChat = null;
        return { msg, at: this.arrivals[i] as number };
      }
      if (Date.now() >= deadline) {
        const fresh = this.messages.slice(from).join(" | ") || "(none)";
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for ${String(pattern)}; fresh messages: ${fresh}`,
        );
      }
      await this.pause(10);
    }
  }

  async run(command: string, ...expected: (RegExp | string)[]): Promise<number> {
    const from = this.mark();
    this.chat(command);
    for (const pattern of expected) await this.waitNew(from, pattern);
    return from;
  }

  async sync(): Promise<void> {
    if (this.openChat !== null) {
      throw new Error(
        `the server may not have handled the chat message "${this.openChat.text}" yet; first wait for something it causes, with waitNew`,
      );
    }
    // A command that does not exist: the answer repeats its name, goes to
    // the sender alone, needs no permission and changes nothing. While
    // the player respawns, the server drops what it sends and answers
    // "Chat disabled in client options."; then ask again.
    const deadline = Date.now() + 15_000;
    for (;;) {
      const name = `sync-${++this.syncs}`;
      const from = this.mark();
      this.chat(`/${name}`);
      const answer = await this.waitNew(
        from,
        new RegExp(`\\b${name}<--\\[HERE\\]$|^Chat disabled in client options\\.$`),
        Math.max(1, deadline - Date.now()),
      );
      if (answer.msg.includes(name)) return;
      await this.pause(50);
    }
  }

  async expectNone(from: number, pattern: RegExp | string): Promise<void> {
    await this.sync();
    const hit = this.messages
      .slice(from)
      .find((msg) => !SYNC_ANSWER.test(msg) && matches(pattern, msg));
    if (hit !== undefined) throw new Error(`unexpected message: ${hit}`);
  }

  formattedMessage(index: number): string {
    return formattedText(this.components[index]);
  }

  async clickChat(from: number, label: string, timeoutMs = 10_000): Promise<ChatClick> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      for (let i = this.components.length - 1; i >= from; i--) {
        const click = findClick(this.components[i], label);
        if (click === null) continue;
        if (this.openChat !== null && i >= this.openChat.from) this.openChat = null;
        // The client accepts the command with and without its slash.
        if (click.action === "run_command") this.chat(`/${click.value.replace(/^\//, "")}`);
        if (click.action === "custom") this.pressChatButton(click.value);
        return click;
      }
      if (Date.now() >= deadline) {
        const fresh = this.messages.slice(from).join(" | ") || "(none)";
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for the clickable text "${label}"; fresh messages: ${fresh}`,
        );
      }
      await this.pause(50);
    }
  }

  visibleEntities(): VisibleEntity[] {
    const self = this.bot.entity;
    return Object.values(this.bot.entities)
      .filter((entity) => entity !== self)
      .sort((a, b) => a.position.distanceTo(self.position) - b.position.distanceTo(self.position))
      .map((entity) => {
        // Slot 2 of every entity's data is its custom name.
        const custom = stripColor(componentPlainText(entity.metadata[2]));
        const { x, y, z } = entity.position;
        return {
          type: entity.name ?? "unknown",
          name: entity.username ?? (custom === "" ? null : custom),
          position: { x, y, z },
        };
      });
  }

  async expectInventoryItem(itemName: string, timeoutMs = 10_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const items = this.bot.inventory?.items() ?? [];
      if (items.some((it) => it.name === itemName)) return;
      if (Date.now() >= deadline) {
        const names = items.map((it) => `${it.name} x${it.count}`).join(", ") || "(empty)";
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for inventory item "${itemName}"; inventory: ${names}`,
        );
      }
      await this.pause(250);
    }
  }

  async inventoryItemInfo(itemName: string, timeoutMs = 10_000): Promise<InventoryItemInfo | null> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const items = this.bot.inventory?.items() ?? [];
      const item = items.find((it) => it.name === itemName);
      if (item) {
        let customName: string | null = null;
        let itemModel: string | null = null;
        let customModelData: number | null = null;
        const components: unknown = (item as unknown as { components?: unknown }).components;
        if (Array.isArray(components)) {
          for (const entry of components as { type?: unknown; data?: unknown }[]) {
            if (entry.type === "custom_name") {
              customName = componentText(entry.data);
            } else if (entry.type === "item_model" && typeof entry.data === "string") {
              itemModel = entry.data;
            } else if (entry.type === "custom_model_data") {
              const data = entry.data as { floats?: unknown } | null;
              if (data && Array.isArray(data.floats) && typeof data.floats[0] === "number") {
                customModelData = data.floats[0];
              }
            }
          }
        }
        return { name: item.name, count: item.count, customName, itemModel, customModelData };
      }
      if (Date.now() >= deadline) return null;
      await this.pause(250);
    }
  }

  /** Was it told to disconnect? */
  get leaving(): boolean {
    return this.closing;
  }

  disconnect(): void {
    this.closing = true;
    try {
      this.bot.quit();
    } catch {
      // already gone
    }
    try {
      this.bot.end();
    } catch {
      // already gone
    }
  }

  position(): { x: number; y: number; z: number } {
    const p = this.bot.entity.position;
    return { x: p.x, y: p.y, z: p.z };
  }

  /** The mineflayer block at absolute coordinates, or null when not loaded. */
  private blockAt(x: number, y: number, z: number) {
    return this.bot.blockAt(this.bot.entity.position.clone().set(x, y, z));
  }

  blockNameAt(x: number, y: number, z: number): string | null {
    const block = this.blockAt(x, y, z);
    if (block === null || block.name === "air") return null;
    return block.name;
  }

  async digAt(x: number, y: number, z: number): Promise<void> {
    const block = this.blockAt(x, y, z);
    if (block === null || block.name === "air") {
      throw new Error(`no diggable block at ${x}, ${y}, ${z}`);
    }
    await this.bot.dig(block);
  }

  stopDigging(): void {
    this.bot.stopDigging();
  }

  async equipItem(itemName: string, timeoutMs = 10_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = (this.bot.inventory?.items() ?? []).find((it) => it.name === itemName);
      if (found !== undefined) {
        await this.bot.equip(found, "hand");
        return;
      }
      if (Date.now() >= deadline) {
        const names =
          (this.bot.inventory?.items() ?? []).map((it) => it.name).join(", ") || "(empty)";
        throw new Error(
          `timed out after ${timeoutMs}ms waiting to equip "${itemName}"; inventory: ${names}`,
        );
      }
      await this.pause(250);
    }
  }

  async placeOnTopOf(x: number, y: number, z: number): Promise<void> {
    const reference = this.blockAt(x, y, z);
    if (reference === null) {
      throw new Error(`no reference block at ${x}, ${y}, ${z} to place on`);
    }
    await this.bot.placeBlock(reference, this.bot.entity.position.clone().set(0, 1, 0));
  }

  async activateBlockAt(x: number, y: number, z: number): Promise<void> {
    const block = this.blockAt(x, y, z);
    if (block === null) {
      throw new Error(`no block at ${x}, ${y}, ${z} to activate`);
    }
    await this.bot.activateBlock(block);
  }

  async rightClick(
    target: ClickTarget | readonly ClickTarget[],
    hands: readonly ("main" | "off")[],
  ): Promise<void> {
    const { _client: client, _nextSequence: nextSequence } = this.bot as unknown as {
      _client: {
        write(name: string, data: unknown): void;
        socket: { cork(): void; uncork(): void };
      };
      _nextSequence(): number;
    };
    const targets = (Array.isArray(target) ? target : [target]) as readonly ClickTarget[];
    const clicks = targets.flatMap((one) => {
      const entity =
        typeof one === "object" && "entity" in one
          ? this.bot.nearestEntity((e) => e.name === one.entity)
          : null;
      if (typeof one === "object" && "entity" in one && entity === null) {
        throw new Error(`no visible "${one.entity}" entity to click`);
      }
      return hands.map((name) => ({ one, entity, hand: name === "main" ? 0 : 1 }));
    });
    // In one segment, so that the server reads them in one tick.
    client.socket.cork();
    for (const { one, entity, hand } of clicks) {
      if (one === "air") {
        client.write("use_item", { hand, sequence: nextSequence(), rotation: { x: 0, y: -90 } });
      } else if (entity !== null) {
        // First where it was hit, then that it was; a client stops
        // after the first for an armor stand.
        const click = { target: entity.id, hand, sneaking: false };
        client.write("use_entity", { ...click, mouse: 2, x: 0, y: 1, z: 0 });
        if (entity.name !== "armor_stand") client.write("use_entity", { ...click, mouse: 0 });
      } else {
        client.write("block_place", {
          location: one,
          direction: 1,
          hand,
          cursorX: 0.5,
          cursorY: 1,
          cursorZ: 0.5,
          insideBlock: false,
          worldBorderHit: false,
          sequence: nextSequence(),
        });
      }
    }
    client.socket.uncork();
  }

  swingArm(): void {
    this.bot.swingArm("right");
  }

  async attackPlayer(username: string): Promise<void> {
    const entity = Object.values(this.bot.entities).find((e) => e.username === username);
    if (entity === undefined) {
      throw new Error(`player "${username}" is not visible to bot "${this.username}"`);
    }
    this.bot.attack(entity);
  }

  health(): number {
    return this.bot.health;
  }

  food(): number {
    return this.bot.food;
  }

  saturation(): number {
    return this.bot.foodSaturation;
  }

  gameMode(): string {
    return this.bot.game.gameMode;
  }

  xpLevel(): number {
    return this.bot.experience.level;
  }

  shownExperience(): { progress: number; level: number } {
    const { progress, level } = this.bot.experience;
    return { progress, level };
  }

  countEntities(entityName: string): number {
    return Object.values(this.bot.entities).filter((e) => e.name === entityName).length;
  }

  soundPackets(): readonly SoundPacket[] {
    return this.sounds;
  }

  /**
   * The name of a registry id on the wire. minecraft-data numbers the
   * sounds from 1 and the packets from 0 (checked for 1.21.11: the
   * harp arrives as 1124 and is listed as 1125).
   */
  private registrySoundName(soundId: number | null): string | null {
    if (soundId === null) return null;
    const sounds = (this.bot.registry as { sounds?: Record<number, { name: string }> }).sounds;
    return sounds?.[soundId + 1]?.name ?? null;
  }

  soundStops(): readonly SoundStopPacket[] {
    return this.soundStopLog;
  }

  async waitForSoundNear(
    x: number,
    y: number,
    z: number,
    radius = 3,
    timeoutMs = 10_000,
    fromIndex = 0,
  ): Promise<SoundPacket> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const hit = this.sounds
        .slice(fromIndex)
        .find(
          (s) =>
            Math.abs(s.x - x) <= radius &&
            Math.abs(s.y - y) <= radius &&
            Math.abs(s.z - z) <= radius,
        );
      if (hit !== undefined) return hit;
      if (Date.now() >= deadline) {
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for a sound near ${x}, ${y}, ${z}; heard ${this.sounds.length} packets`,
        );
      }
      await this.pause(150);
    }
  }

  titleTexts(): readonly string[] {
    return this.titleTextLog;
  }

  titleSubtitles(): readonly string[] {
    return this.titleSubtitleLog;
  }

  titleTimes(): readonly TitleTimePacket[] {
    return this.titleTimeLog;
  }

  titleClears(): readonly boolean[] {
    return this.titleClearLog;
  }

  actionBarTexts(): readonly string[] {
    return this.actionBarLog;
  }

  bossBarPackets(): readonly BossBarPacket[] {
    return this.bossBarLog;
  }

  playerInfoEntries(): readonly PlayerInfoEntry[] {
    return this.playerInfoLog;
  }

  async waitForTitleText(text: string, timeoutMs = 10_000, fromIndex = 0): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      if (this.titleTextLog.slice(fromIndex).includes(text)) return;
      if (Date.now() >= deadline) {
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for title text "${text}"; saw ${JSON.stringify(this.titleTextLog)}`,
        );
      }
      await this.pause(150);
    }
  }

  async waitForTitleTimes(
    fadeIn: number,
    stay: number,
    fadeOut: number,
    timeoutMs = 10_000,
    fromIndex = 0,
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const hit = this.titleTimeLog
        .slice(fromIndex)
        .find((t) => t.fadeIn === fadeIn && t.stay === stay && t.fadeOut === fadeOut);
      if (hit !== undefined) return;
      if (Date.now() >= deadline) {
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for title times ${fadeIn}/${stay}/${fadeOut}; saw ${JSON.stringify(this.titleTimeLog)}`,
        );
      }
      await this.pause(150);
    }
  }

  async waitForTitleClear(reset: boolean, timeoutMs = 10_000, fromIndex = 0): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      if (this.titleClearLog.slice(fromIndex).includes(reset)) return;
      if (Date.now() >= deadline) {
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for a title clear (reset=${reset}); saw ${JSON.stringify(this.titleClearLog)}`,
        );
      }
      await this.pause(150);
    }
  }

  async waitForActionBarText(text: string, timeoutMs = 10_000, fromIndex = 0): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      if (this.actionBarLog.slice(fromIndex).includes(text)) return;
      if (Date.now() >= deadline) {
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for action bar text "${text}"; saw ${JSON.stringify(this.actionBarLog)}`,
        );
      }
      await this.pause(150);
    }
  }

  async waitForBossBarAction(
    action: number,
    timeoutMs = 10_000,
    fromIndex = 0,
  ): Promise<BossBarPacket> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const hit = this.bossBarLog.slice(fromIndex).find((p) => p.action === action);
      if (hit !== undefined) return hit;
      if (Date.now() >= deadline) {
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for a boss bar packet with action ${action}; saw ${JSON.stringify(this.bossBarLog)}`,
        );
      }
      await this.pause(150);
    }
  }

  async activateEntityByName(entityName: string, timeoutMs = 10_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const entity = Object.values(this.bot.entities).find((e) => e.name === entityName);
      if (entity !== undefined) {
        await this.bot.lookAt(entity.position.offset(0, 1, 0));
        // As a client: where it was hit, then that it was. A newer
        // server behind ViaVersion answers the first of the two only.
        await this.bot.activateEntityAt(entity, entity.position.offset(0, 1, 0));
        if (entityName !== "armor_stand") await this.bot.activateEntity(entity);
        return;
      }
      if (Date.now() >= deadline) {
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for a visible "${entityName}" entity`,
        );
      }
      await this.pause(250);
    }
  }

  // Phase 22 controls (see the interface for the rationale).

  async lookAtPoint(x: number, y: number, z: number): Promise<void> {
    const point = this.bot.entity.position.clone();
    point.x = x;
    point.y = y;
    point.z = z;
    await this.bot.lookAt(point);
  }

  activateItem(): void {
    this.bot.activateItem();
  }

  deactivateItem(): void {
    this.bot.deactivateItem();
  }

  async fishOnce(timeoutMs = 90_000): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let watch: ReturnType<typeof setInterval> | undefined;
    try {
      await Promise.race([
        this.bot.fish(),
        new Promise<never>((_, reject) => {
          watch = setInterval(() => {
            if (this.failure !== null) reject(this.failure);
          }, 100);
          timer = setTimeout(
            () => reject(new Error(`fishOnce timed out after ${timeoutMs}ms`)),
            timeoutMs,
          );
        }),
      ]);
    } catch (e) {
      if (this.failure !== null) throw e;
      // Reel the line back in so the next cast starts clean.
      try {
        this.bot.activateItem();
        await sleep(400);
        this.bot.deactivateItem();
      } catch {
        // the rod may already be in; nothing to reset
      }
      throw e;
    } finally {
      clearTimeout(timer);
      clearInterval(watch);
    }
  }

  async attackEntityByName(entityName: string, timeoutMs = 10_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const entities = Object.values(this.bot.entities).filter((e) => e.name === entityName);
      entities.sort(
        (a, b) =>
          a.position.distanceTo(this.bot.entity.position) -
          b.position.distanceTo(this.bot.entity.position),
      );
      const entity = entities[0];
      if (entity !== undefined) {
        await this.bot.lookAt(entity.position.offset(0, 1, 0));
        this.bot.attack(entity);
        return;
      }
      if (Date.now() >= deadline) {
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for a visible "${entityName}" entity`,
        );
      }
      await this.pause(250);
    }
  }

  setSneak(on: boolean): void {
    this.bot.setControlState("sneak", on);
  }

  setSprint(on: boolean): void {
    this.bot.setControlState("sprint", on);
  }

  async startGliding(): Promise<void> {
    await this.bot.elytraFly();
  }

  setForward(on: boolean): void {
    this.bot.setControlState("forward", on);
  }

  resourcePackOffers(): readonly ResourcePackOffer[] {
    return this.packOffers;
  }

  answerResourcePack(statuses: readonly string[]): void {
    // Protocol result codes (clientbound resource_pack_receive):
    // 0 successfully loaded, 1 declined, 2 failed download,
    // 3 accepted, 4 downloaded.
    const codes: Record<string, number> = {
      successfully_loaded: 0,
      declined: 1,
      failed_download: 2,
      accepted: 3,
      downloaded: 4,
    };
    const client = (
      this.bot as unknown as { _client: { write(name: string, data: unknown): void } }
    )._client;
    for (const status of statuses) {
      const code = codes[status];
      if (code === undefined) throw new Error(`unknown resource pack status "${status}"`);
      client.write("resource_pack_receive", { uuid: this.latestPackUuid, result: code });
    }
  }

  chatButtons(): readonly ChatButton[] {
    return this.buttonLog;
  }

  pressChatButton(id: string): void {
    // Written by hand: the packet's payload has a length in front (here 1
    // byte, "no payload"), which minecraft-data's definition leaves out.
    const client = (this.bot as unknown as { _client: { writeRaw(packet: Buffer): void } })._client;
    const number = packetNumber(this.bot, "custom_click_action");
    const key = Buffer.from(id, "utf8");
    client.writeRaw(Buffer.from([...varInt(number), ...varInt(key.length), ...key, 1, 0]));
  }

  async craftItem(itemName: string, timeoutMs = 10_000): Promise<void> {
    const registry = this.bot.registry;
    const itemType = registry?.itemsByName?.[itemName]?.id;
    if (itemType === undefined) {
      throw new Error(`cannot craft "${itemName}": unknown item name`);
    }
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const recipes = this.bot.recipesFor(itemType, null, 1, null);
      if (recipes.length > 0) {
        await this.bot.craft(recipes[0]!, 1, undefined);
        return;
      }
      if (Date.now() >= deadline) {
        const names =
          (this.bot.inventory?.items() ?? []).map((it) => it.name).join(", ") || "(empty)";
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for a usable "${itemName}" recipe (inventory: ${names})`,
        );
      }
      await this.pause(250);
    }
  }

  async tossItem(itemName: string): Promise<void> {
    const found = (this.bot.inventory?.items() ?? []).find((it) => it.name === itemName);
    if (found === undefined) {
      const names =
        (this.bot.inventory?.items() ?? []).map((it) => it.name).join(", ") || "(empty)";
      throw new Error(`cannot toss "${itemName}": not in inventory (${names})`);
    }
    await this.bot.tossStack(found);
  }

  async expectNoInventoryItem(itemName: string, timeoutMs = 10_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const items = this.bot.inventory?.items() ?? [];
      if (!items.some((it) => it.name === itemName)) return;
      if (Date.now() >= deadline) {
        const names = items.map((it) => `${it.name} x${it.count}`).join(", ") || "(empty)";
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for "${itemName}" to leave the inventory; inventory: ${names}`,
        );
      }
      await this.pause(250);
    }
  }

  async sleepAt(x: number, y: number, z: number): Promise<void> {
    const block = this.blockAt(x, y, z);
    if (block === null) {
      throw new Error(`no bed block at ${x}, ${y}, ${z}`);
    }
    await this.bot.sleep(block);
  }

  async wake(): Promise<void> {
    await this.bot.wake();
  }

  closeWindow(): void {
    if (this.bot.currentWindow) {
      try {
        this.bot.closeWindow(this.bot.currentWindow);
      } catch {
        // the window may already be gone server-side
      }
    }
  }

  async waitForWindow(titlePart?: string, timeoutMs = 10_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const win = this.bot.currentWindow;
      // The bot's own inventory screen is also a "window" in
      // mineflayer; a container window is any other type.
      if (win && win.type !== "minecraft:inventory") {
        if (titlePart === undefined || this.windowTitle()?.includes(titlePart)) return;
      }
      if (Date.now() >= deadline) {
        throw new Error(
          `timed out after ${timeoutMs}ms waiting for a window${titlePart ? ` titled "${titlePart}"` : ""}; current title: ${this.windowTitle() ?? "(none)"}`,
        );
      }
      await this.pause(200);
    }
  }

  windowTitle(): string | null {
    const win = this.bot.currentWindow;
    if (!win || win.type === "minecraft:inventory") return null;
    return typeof win.title === "string" ? win.title : JSON.stringify(win.title);
  }

  windowSlotItem(slot: number): WindowSlotItem | null {
    const win = this.bot.currentWindow;
    if (!win) return null;
    return readWindowItem(win.slots[slot]);
  }

  async clickWindowSlot(slot: number, button = 0): Promise<void> {
    if (!this.bot.currentWindow) {
      throw new Error("cannot click a window slot: no window is open");
    }
    // A local click takes over the cursor prediction; the
    // captured server cursor is stale from here until the
    // server's next set_cursor_item re-syncs it.
    this.serverCursorFresh = false;
    await this.bot.clickWindow(slot, button, 0);
  }

  cursorItem(): WindowSlotItem | null {
    // The server's last set_cursor_item packet wins over
    // mineflayer's locally predicted selectedItem: the packet is
    // the only channel that reports server-side cursor changes.
    if (this.serverCursorFresh) return this.serverCursor;
    const win = this.bot.currentWindow ?? this.bot.inventory;
    if (!win) return null;
    const selected: unknown = (win as unknown as { selectedItem?: unknown }).selectedItem;
    return readWindowItem(selected);
  }

  /**
   * Drag the carried item across the given raw window slots in
   * order. prismarine-windows' `Window.acceptClick` throws for
   * click mode 5 (its drag path is unimplemented), and mineflayer
   * calls it before writing the packet — so the window instance's
   * method is shadowed with a no-op for the duration of the drag.
   * mineflayer still writes correct window_click packets (window
   * id, state id and the cursor item are its own bookkeeping);
   * the server's slot updates then correct the client state, so
   * callers poll windowSlotItem / cursorItem for the outcome
   * rather than trusting instant state.
   */
  async dragWindowSlots(slots: number[], side: "left" | "right"): Promise<void> {
    const win = this.bot.currentWindow;
    if (!win) {
      throw new Error("cannot drag window slots: no window is open");
    }
    // Same invalidation as clickWindowSlot: the drag's outcome
    // arrives as the server's set_cursor_item at drag end.
    this.serverCursorFresh = false;
    const target = win as unknown as { acceptClick?: (...args: unknown[]) => unknown };
    const originalAcceptClick = target.acceptClick;
    target.acceptClick = () => [];
    try {
      const startButton = side === "left" ? 0 : 4;
      const slotButton = side === "left" ? 1 : 5;
      const endButton = side === "left" ? 2 : 6;
      await this.bot.clickWindow(-999, startButton, 5);
      await sleep(150);
      for (const slot of slots) {
        await this.bot.clickWindow(slot, slotButton, 5);
        await sleep(150);
      }
      await this.bot.clickWindow(-999, endButton, 5);
    } finally {
      target.acceptClick = originalAcceptClick;
    }
  }
}

/**
 * Convert a raw set_cursor_item packet to a WindowSlotItem via
 * the bot's registry (the packet carries a numeric item id, not
 * a name). An empty carried item (count 0) reads as null.
 */
function readCursorPacketItem(bot: Bot, packet: RawCursorItemPacket): WindowSlotItem | null {
  const contents = packet.contents;
  if (contents === undefined) return null;
  const count = contents.itemCount;
  const itemId = contents.itemId;
  if (typeof count !== "number" || count <= 0 || typeof itemId !== "number") return null;
  const registry = (bot as unknown as { registry?: { items?: Record<number, { name?: unknown }> } })
    .registry;
  const name = registry?.items?.[itemId]?.name;
  if (typeof name !== "string") return null;
  let customName: string | null = null;
  let lore: string[] = [];
  if (Array.isArray(contents.components)) {
    for (const entry of contents.components) {
      if (entry.type === "custom_name") {
        customName = componentText(entry.data);
      } else if (entry.type === "lore" && Array.isArray(entry.data)) {
        lore = entry.data.map((line) => componentText(line) ?? "");
      }
    }
  }
  return { name, count, customName, lore };
}

/** Read a prismarine item (a window slot's content or the cursor's carried item) as a WindowSlotItem. */
function readWindowItem(item: unknown): WindowSlotItem | null {
  if (typeof item !== "object" || item === null) return null;
  const record = item as { name?: unknown; count?: unknown; components?: unknown };
  if (typeof record.name !== "string" || typeof record.count !== "number") return null;
  // Custom name / lore travel as item components (1.20.5+):
  // an array of {type, data} entries whose data is a chat
  // component (a bare string or an object with a text/value).
  // (prismarine-item's typings lag the component model, so the
  // property is read through an unknown cast.)
  let customName: string | null = null;
  let lore: string[] = [];
  const components: unknown = record.components;
  if (Array.isArray(components)) {
    for (const entry of components as { type?: unknown; data?: unknown }[]) {
      if (entry.type === "custom_name") {
        customName = componentText(entry.data);
      } else if (entry.type === "lore" && Array.isArray(entry.data)) {
        lore = entry.data.map((line) => componentText(line) ?? "");
      }
    }
  }
  return { name: record.name, count: record.count, customName, lore };
}

/** Read the plain text out of a chat-component-shaped value (a bare string, or an object holding text/value). */
function componentText(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value !== null && typeof value === "object") {
    const rec = value as Record<string, unknown>;
    if (typeof rec.value === "string") return rec.value;
    if (typeof rec.text === "string") return rec.text;
  }
  return null;
}

export interface BehaviorContextOptions {
  host: string;
  port: number;
  /** Minecraft version string for the protocol, e.g. "1.21.11". */
  version: string;
  /** Bridge to the server console (used by t.console). */
  console: (command: string) => void;
  /** Runtime mode of the sandbox under test. Defaults to "skript". */
  mode?: "skript" | "engine";
  serverDir: string;
  javaPath: string;
  /**
   * The server log so far, where the answers to console commands are
   * read. Without it, console() waits for a fixed time.
   */
  logLines?: () => readonly string[];
}

/**
 * Load mineflayer, saying how to install it when it is missing.
 * It is imported lazily, never at module load: this module is
 * loaded by the CLI for every command, and an eager import forced
 * a full dependency install of the skript-ts package even for
 * build / watch, which never connect a bot (feedback A2). It is
 * also an OPTIONAL peer dependency now: the ~500 MB
 * minecraft-data tree only serves behavior tests, so production
 * installs skip it entirely (measured: ~592 MB with it, ~46 MB
 * without).
 */
export async function loadMineflayer(): Promise<typeof import("mineflayer")> {
  try {
    return await import("mineflayer");
  } catch (err) {
    const code = (err as { code?: unknown } | null)?.code;
    if (code === "ERR_MODULE_NOT_FOUND") {
      throw new Error(
        "mineflayer is not installed, and behavior tests need it. " +
          "Install it with: pnpm add -D mineflayer  (npm: npm install -D mineflayer)",
        { cause: err },
      );
    }
    throw err;
  }
}

/**
 * Fail now if mineflayer cannot be loaded, so a missing install
 * stops `verify` before the server boots instead of failing every
 * behavior suite in turn, after the server already started.
 */
export async function assertMineflayerAvailable(): Promise<void> {
  await loadMineflayer();
}

export function createBehaviorContext(opts: BehaviorContextOptions): BehaviorRunnerContext {
  const bots: MineflayerBehaviorBot[] = [];
  /** Where the log of the current suite begins. */
  let suiteLog = opts.logLines?.().length ?? 0;
  // How many barriers have been sent, how many answered, and how much of
  // the log has been searched for the answers.
  let sent = 0;
  let answered = 0;
  let searched = suiteLog;
  /** Wait until the server has run every console command so far. */
  const barrier = async (logLines: () => readonly string[], after: string): Promise<void> => {
    // Commands run in order, one batch per tick. With its namespace,
    // because a script may define a /seed of its own.
    const number = ++sent;
    opts.console("minecraft:seed");
    const deadline = Date.now() + 15_000;
    for (;;) {
      const lines = logLines();
      for (; searched < lines.length; searched++) {
        // A newer server puts "System chat: " in front of its answers.
        if (/\]: (?:System chat: )?Seed: \[-?\d+\]$/.test(lines[searched] as string)) answered++;
      }
      if (answered >= number) return;
      if (Date.now() >= deadline) {
        throw new Error(`the server did not finish the console command "${after}" within 15s`);
      }
      await sleep(5);
    }
  };
  /** Wait until the server has let go of these bots, named once for each connection in this suite. */
  const letGo = async (
    names: readonly string[],
    logLines: () => readonly string[],
  ): Promise<void> => {
    const deadline = Date.now() + 10_000;
    for (const name of new Set(names)) {
      const times = names.filter((other) => other === name).length;
      const gone = (): number =>
        logLines()
          .slice(suiteLog)
          .filter((line) => line.includes(`]: ${name} lost connection: `)).length;
      while (gone() < times) {
        if (Date.now() >= deadline) {
          throw new Error(`${name} was still connected 10s after it was told to disconnect`);
        }
        await sleep(20);
      }
    }
  };
  // One sprint at a time: another would cut it short.
  let sprinting: Promise<unknown> = Promise.resolve();
  const sprint = async (ticks: number, logLines: () => readonly string[]): Promise<void> => {
    // The ticks are not to overtake what the bots have sent, nor one that leaves.
    await Promise.all(bots.map((bot) => bot.received()));
    const left = bots.filter((bot) => bot.leaving).map((bot) => bot.username);
    await letGo(left, logLines);
    let from = logLines().length;
    opts.console(`minecraft:tick sprint ${ticks}`);
    // Slow when many entities are about; 100 TPS is less than any run has shown.
    const deadline = Date.now() + 15_000 + ticks * 10;
    for (;;) {
      const lines = logLines();
      for (; from < lines.length; from++) {
        // A newer server puts "System chat: " in front of its answers.
        const ended = /\]: (?:System chat: )?Sprint completed with /;
        if (!ended.test(lines[from] as string)) continue;
        await Promise.all(bots.map((bot) => bot.received()));
        return;
      }
      if (Date.now() >= deadline) throw new Error(`the server did not finish ${ticks} ticks`);
      await sleep(5);
    }
  };
  // One question at a time: the answer does not say what was asked.
  let asked: Promise<unknown> = Promise.resolve();
  /** How often the conditions of /execute hold, as the server answers. */
  const countOf = (condition: string, what: string): Promise<number> => {
    const ask = async (): Promise<number> => {
      const { logLines } = opts;
      if (logLines === undefined) throw new Error("this context cannot read the server log");
      const command = `execute ${condition}`;
      const from = logLines().length;
      opts.console(command);
      const deadline = Date.now() + 15_000;
      for (;;) {
        for (const line of logLines().slice(from)) {
          // A newer server puts "System chat: " in front of its answers.
          const answer = /\]: (?:System chat: )?Test (?:failed|passed(?:\. Count: (\d+))?)$/.exec(
            line,
          );
          if (answer !== null) return line.endsWith("failed") ? 0 : Number(answer[1] ?? 1);
          if (line.endsWith("<--[HERE]")) throw new Error(`bad ${what}: ${line}`);
        }
        if (Date.now() >= deadline) throw new Error(`the server did not answer "${command}"`);
        await sleep(10);
      }
    };
    const count = asked.then(ask, ask);
    asked = count;
    return count;
  };
  const context: BehaviorRunnerContext = {
    mode: opts.mode ?? "skript",
    serverDir: opts.serverDir,
    javaPath: opts.javaPath,
    async connect(username, { respawn = true } = {}): Promise<BehaviorBot> {
      const { createBot } = await loadMineflayer();
      const bot = createBot({
        host: opts.host,
        port: opts.port,
        username,
        version: opts.version,
        auth: "offline",
        respawn,
        // mineflayer's own error logger prints with console.log,
        // i.e. to stdout, where `verify --json` writes its result.
        // Silence it and log bot errors to stderr ourselves.
        hideErrors: true,
      });
      bot.on("error", (err: unknown) => {
        const text = err instanceof Error ? (err.stack ?? err.message) : String(err);
        process.stderr.write(`[mineflayer ${username}] ${text}\n`);
      });
      const wrapped = new MineflayerBehaviorBot(bot);
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`bot "${username}" did not spawn within 30s`)),
          30_000,
        );
        timer.unref();
        bot.once("spawn", () => {
          clearTimeout(timer);
          resolve();
        });
        bot.once("error", (err) => {
          clearTimeout(timer);
          reject(err instanceof Error ? err : new Error(String(err)));
        });
        bot.once("kicked", (reason) => {
          clearTimeout(timer);
          reject(new Error(`bot "${username}" was kicked during login: ${reasonText(reason)}`));
        });
      });
      bots.push(wrapped);
      return wrapped;
    },
    async console(command: string): Promise<void> {
      opts.console(command);
      const { logLines } = opts;
      if (logLines === undefined) {
        await sleep(300);
        return;
      }
      await barrier(logLines, command);
      // Changes of blocks and entities go out at the end of the tick. The
      // next barrier is in a later one, so by then they are on their way.
      await barrier(logLines, command);
      await Promise.all(bots.map((bot) => bot.received()));
    },
    async release(): Promise<void> {
      const { logLines } = opts;
      const names = bots.splice(0).map((bot) => {
        bot.disconnect();
        return bot.username;
      });
      if (logLines === undefined) return;
      try {
        await letGo(names, logLines);
      } finally {
        suiteLog = logLines().length;
      }
    },
    async passTicks(ticks: number): Promise<void> {
      const { logLines } = opts;
      if (logLines === undefined) return sleep(ticks * 50);
      const run = (): Promise<void> => sprint(ticks, logLines);
      const done = sprinting.then(run, run);
      sprinting = done;
      return done;
    },
    sleep,
    async waitUntil<T>(
      what: string,
      read: () => T | Promise<T>,
      ok: (value: T) => boolean = Boolean,
      timeoutMs = 10_000,
    ): Promise<T> {
      const deadline = Date.now() + timeoutMs;
      // The test knows of those, or has got the reason from an earlier wait.
      const lostBefore = new Set(bots.filter((bot) => bot.dropped !== null));
      for (;;) {
        // Before the last look, which may be at the loss itself.
        const gone = bots.find((bot) => bot.dropped !== null && !lostBefore.has(bot));
        const value = await read();
        if (ok(value)) return value;
        const last = `last seen: ${JSON.stringify(value) ?? String(value)}`;
        if (gone !== undefined) {
          throw new Error(
            `lost ${gone.username} while waiting for ${what}: ${gone.lost()}; ${last}`,
          );
        }
        if (Date.now() >= deadline) {
          throw new Error(`timed out after ${timeoutMs}ms waiting for ${what}; ${last}`);
        }
        await sleep(50);
      }
    },
    entityCount(selector: string): Promise<number> {
      return countOf(`if entity ${selector}`, `selector ${selector}`);
    },
    async waitForEntity(selector: string, timeoutMs?: number): Promise<void> {
      const count = () => context.entityCount(selector);
      await context.waitUntil(`an entity ${selector}`, count, (n) => n > 0, timeoutMs);
    },
    async waitForNoEntity(selector: string, timeoutMs?: number): Promise<void> {
      const count = () => context.entityCount(selector);
      await context.waitUntil(`no entity ${selector}`, count, (n) => n === 0, timeoutMs);
    },
    async waitForLoaded(x1, z1, x2 = x1, z2 = z1): Promise<void> {
      const chunks = (a: number, b: number): number[] => {
        const first = Math.floor(Math.min(a, b) / 16);
        const last = Math.floor(Math.max(a, b) / 16);
        return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * 16);
      };
      // One by one: with several conditions, only the last one's "no" is answered.
      for (const x of chunks(x1, x2)) {
        for (const z of chunks(z1, z2)) {
          const loaded = () => countOf(`if loaded ${x} 0 ${z}`, `position ${x} 0 ${z}`);
          await context.waitUntil(`the chunk at ${x} ${z}`, loaded, (n) => n > 0);
        }
      }
    },
  };
  return context;
}
