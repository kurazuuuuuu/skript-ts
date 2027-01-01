import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defineBehavior, type BehaviorBot } from "../../src/behavior.js";
import {
  emitIr,
  fmt,
  onJoin,
  player,
  script,
  setTabList,
  setTabName,
  setTabOrder,
} from "../../src/index.js";

// The Tab player list (engine-only): the header/footer packets
// (playerlist_header), and the name and list order a player
// carries in the player_info packets the other bots receive —
// what Paper sends, pinned on 1.21.11. The header and footer go
// only to the player they were set for; the name and order are
// per player, so a bot watching another one sees them. The
// header packets are watched suite-locally off the raw client,
// like the particles suite; the player_info entries come from
// the harness log (playerInfoEntries), which is captured from
// the connection's start so the joining bundle is in it too.
// (Mineflayer's own player records drop the order altogether.)

interface RawEntry {
  uuid?: unknown;
  player?: { name?: string };
  displayName?: unknown;
  listPriority?: number;
}
interface RawInfo {
  action?: Record<string, boolean>;
  data?: RawEntry[];
}
interface TabWatch {
  headers: { header: string; footer: string }[];
  infos: RawInfo[];
  /** List orders read off the raw bytes (see decodeOrderUpdates). */
  orders: { uuid: string; order: number }[];
  /** Uuids of player_remove packets (a player vanishing from the list). */
  removes: string[];
}

/** A chat component (NBT node or plain JSON) as its plain text. */
function plain(v: unknown): string {
  if (typeof v === "string") {
    if (v.startsWith("{") || v.startsWith("[")) {
      try {
        return plain(JSON.parse(v) as unknown);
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
    return (val?.value ?? []).map(plain).join("");
  }
  if (rec.type === "compound" && rec.value !== null && typeof rec.value === "object") {
    return plain(rec.value);
  }
  let out = "";
  if (typeof rec[""] === "string") out += rec[""];
  if (typeof rec.text === "string") out += rec.text;
  else if (rec.text !== undefined) out += plain(rec.text);
  if (Array.isArray(rec.extra)) out += rec.extra.map(plain).join("");
  return out;
}

function uuidText(v: unknown): string {
  if (typeof v === "string") return v;
  if (v instanceof Uint8Array) {
    const hex = [...v].map((b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return String(v);
}

/**
 * The list-order updates in one raw player_info packet buffer.
 *
 * minecraft-data for 1.21.11 swaps action bits 6 and 7 against
 * the server: it calls bit 6 "update_hat" and bit 7
 * "update_list_order", where vanilla (and the raw bytes: action
 * 64, then uuid and the order varint — `40 … 2a` for order 42)
 * has bit 6 as the list order. So the parsed packet reads an
 * order-only update as a hat flag (the varint read as a boolean),
 * and the order is lost in parsing. This decodes those packets
 * from the bytes instead; packets carrying both bits (the
 * joining bundle) parse correctly and are not handled here.
 */
function decodeOrderUpdates(buffer: Uint8Array): { uuid: string; order: number }[] {
  let pos = 0;
  const varint = (): number => {
    let value = 0;
    let scale = 1;
    for (;;) {
      const byte = buffer[pos++] as number;
      value += (byte & 0x7f) * scale;
      if ((byte & 0x80) === 0) return value;
      scale *= 128;
    }
  };
  varint(); // packet id
  if (buffer[pos++] !== 64) return []; // action: list order only
  const count = varint();
  const out: { uuid: string; order: number }[] = [];
  for (let i = 0; i < count; i++) {
    const uuid = uuidText(buffer.slice(pos, pos + 16));
    pos += 16;
    out.push({ uuid, order: varint() });
  }
  return out;
}

/** Watch one bot's playerlist_header and player_info packets off its raw client. */
function watchTab(bot: BehaviorBot): TabWatch {
  const raw = (
    bot as unknown as {
      bot: { _client: { on(ev: string, fn: (p: never) => void): void } };
    }
  ).bot;
  if (raw?._client === undefined) {
    throw new Error("tablist suite: cannot reach the raw client to watch packets");
  }
  const watch: TabWatch = { headers: [], infos: [], orders: [], removes: [] };
  raw._client.on("playerlist_header", (p: { header?: unknown; footer?: unknown }) => {
    watch.headers.push({ header: plain(p.header), footer: plain(p.footer) });
  });
  raw._client.on("player_info", (p: RawInfo) => {
    watch.infos.push(p);
  });
  raw._client.on("player_remove", (p: { uuids?: unknown[] }) => {
    for (const u of p.uuids ?? []) watch.removes.push(uuidText(u));
  });
  (raw._client as unknown as { on(ev: string, fn: (b: Uint8Array) => void): void }).on(
    "raw.player_info",
    (b) => {
      watch.orders.push(...decodeOrderUpdates(b));
    },
  );
  return watch;
}

/** Order updates for one uuid from index `from` of a watch's orders on. */
function ordersSince(
  watch: TabWatch,
  uuid: string,
  from: number,
): { uuid: string; order: number }[] {
  return watch.orders.slice(from).filter((o) => o.uuid === uuid);
}

/** A bot's own uuid, from its mineflayer player record. */
function botUuid(bot: BehaviorBot): string {
  const raw = (bot as unknown as { bot: { player?: { uuid?: string } } }).bot;
  return raw?.player?.uuid ?? "";
}

/** The header/footer texts mineflayer recorded (its tablist state, from the join packet on). */
function shownHeaderFooter(bot: BehaviorBot): { header: string; footer: string } {
  const raw = (
    bot as unknown as {
      bot: {
        tablist?: {
          header?: { toString(): string };
          footer?: { toString(): string };
        };
      };
    }
  ).bot;
  return {
    header: raw?.tablist?.header?.toString() ?? "",
    footer: raw?.tablist?.footer?.toString() ?? "",
  };
}

/** Entries for one uuid in packets from index `from` on. */
function entriesSince(watch: TabWatch, uuid: string, from: number): RawEntry[] {
  return watch.infos
    .slice(from)
    .flatMap((p) => p.data ?? [])
    .filter((e) => uuidText(e.uuid) === uuid);
}

export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return; // engine-only; there is no .sk
  const bots: BehaviorBot[] = [];
  const connect = async (name: string): Promise<BehaviorBot> => {
    const bot = await t.connect(name);
    bots.push(bot);
    return bot;
  };
  const waitFor = async (what: string, ok: () => boolean): Promise<void> => {
    const deadline = Date.now() + 15_000;
    while (!ok()) {
      if (Date.now() > deadline) throw new Error(`tablist: timed out waiting for ${what}`);
      await t.sleep(50);
    }
  };
  /** Run one of the tablist commands on `bot` and wait for its own done text. */
  const run = async (bot: BehaviorBot, command: string, done: string): Promise<void> => {
    const from = bot.mark();
    bot.chat(command);
    await bot.waitNew(from, done);
  };
  const check = (cond: boolean, what: string): void => {
    if (!cond) throw new Error(`tablist: ${what}`);
  };
  try {
    const a = await connect("TabBotA");
    const watchA = watchTab(a);
    await waitFor("A's uuid", () => botUuid(a) !== "");
    const aUuid = botUuid(a);
    const b = await connect("TabBotB");
    const watchB = watchTab(b);
    await waitFor("B's uuid", () => botUuid(b) !== "");
    const bUuid = botUuid(b);

    // Join defaults, as the already-online A sees them when B
    // arrives: B's first entries carry list order 0 and no
    // custom name.
    await waitFor("B's join entries at A", () => entriesSince(watchA, bUuid, 0).length > 0);
    const bJoin = entriesSince(watchA, bUuid, 0).find((e) => e.player !== undefined) as RawEntry;
    check(bJoin !== undefined, "A never saw B join");
    console.log(
      `tablist: B's join entry at A: listPriority=${String(bJoin.listPriority)} displayName=${JSON.stringify(bJoin.displayName)}`,
    );
    check(
      (bJoin.listPriority ?? 0) === 0,
      `B joined with listPriority ${String(bJoin.listPriority)}, want 0 (or none)`,
    );
    check(
      bJoin.displayName == null || plain(bJoin.displayName) === "TabBotB",
      `B joined with displayName "${plain(bJoin.displayName)}", want none or its name`,
    );

    // Header and footer go to A only, hex and § codes included,
    // and a side left out keeps what it showed.
    await run(a, "/tabhf", "tablist: hf done");
    await waitFor("A's first header packet", () =>
      watchA.headers.some((h) => h.header === "Welcome\nSecond line"),
    );
    const hf = watchA.headers.filter((h) => h.header === "Welcome\nSecond line").at(-1);
    check(hf?.footer === "Footer line", `footer ${JSON.stringify(hf?.footer)}, want "Footer line"`);
    const bHeaders = watchB.headers.length;
    await run(a, "/tabhead", "tablist: head done");
    await waitFor("A's header-only packet", () =>
      watchA.headers.some((h) => h.header === "Header2" && h.footer === "Footer line"),
    );
    await run(a, "/tabfoot", "tablist: foot done");
    await waitFor("A's footer-only packet", () =>
      watchA.headers.some((h) => h.header === "Header2" && h.footer === "Footer2"),
    );
    check(
      watchB.headers.length === bHeaders,
      "B received a playerlist_header packet for A's header and footer",
    );

    // The name and the order are A's everywhere: B receives them
    // in A's player_info entries.
    await run(a, "/tabname", "tablist: name done");
    await waitFor("A's VIP name at B", () =>
      entriesSince(watchB, aUuid, 0).some((e) => plain(e.displayName) === "[VIP] TabBotA"),
    );
    const removesBeforeOrder = { a: watchA.removes.length, b: watchB.removes.length };
    await run(a, "/taborder", "tablist: order done");
    await waitFor("A's order 42 at B", () =>
      ordersSince(watchB, aUuid, 0).some((o) => o.order === 42),
    );
    // Paper broadcasts to the player themself too, and nobody
    // is removed from anyone's list by setting an order.
    await waitFor("A's order 42 at A", () =>
      ordersSince(watchA, aUuid, 0).some((o) => o.order === 42),
    );
    await t.sleep(300);
    check(
      watchA.removes.slice(removesBeforeOrder.a).every((u) => u !== aUuid) &&
        watchB.removes.slice(removesBeforeOrder.b).every((u) => u !== aUuid),
      "setting the order removed A from a list",
    );

    // Order values: fractional ones rounded as the engine
    // rounds number slots, 0 the join default again, and a
    // negative (or rounding below zero) changing nothing: no
    // entry with a list order reaches B for those, and the
    // statements after them still run (the done texts arrive).
    for (const [command, done, want] of [
      ["/tabfrac14", "tablist: frac14 done", 1],
      ["/tabfrac15", "tablist: frac15 done", 2],
      ["/taborder0", "tablist: order0 done", 0],
    ] as const) {
      const fromOrders = watchB.orders.length;
      await run(a, command, done);
      await waitFor(`${command} reaching B as ${want}`, () =>
        ordersSince(watchB, aUuid, fromOrders).some((o) => o.order === want),
      );
    }
    for (const [command, done] of [
      ["/taborderneg", "tablist: orderneg done"],
      ["/tabfracneg15", "tablist: fracneg15 done"],
    ] as const) {
      const fromOrders = watchB.orders.length;
      await run(a, command, done);
      await t.sleep(500);
      check(
        ordersSince(watchB, aUuid, fromOrders).length === 0,
        `${command} sent a list order to B`,
      );
    }
    // No number (a text, then no value) changes no order.
    const ordersAtB = ordersSince(watchB, aUuid, 0).length;
    await run(a, "/tabbadorder", "tablist: badorder survived");
    await t.sleep(500);
    check(
      ordersSince(watchB, aUuid, 0).length === ordersAtB,
      "a text or missing order value reached B",
    );
    // No value where a text belongs, and no player as a target:
    // nothing is sent, and the script goes on.
    const headersAtA = watchA.headers.length;
    const infosAtB = watchB.infos.length;
    await run(a, "/tabnovalue", "tablist: novalue survived");
    await run(a, "/tabnotarget", "tablist: notarget survived");
    await t.sleep(500);
    check(watchA.headers.length === headersAtA, "a valueless text or target sent a header packet");
    check(
      !watchB.infos
        .slice(infosAtB)
        .some(
          (p) =>
            p.action?.update_display_name === true &&
            (p.data ?? []).some((e) => uuidText(e.uuid) === aUuid),
        ),
      "a valueless name sent a display-name update for A",
    );

    // A name reset (back to the player name) and an empty name,
    // both as B receives them after the command.
    let fromInfos = watchB.infos.length;
    await run(a, "/tabresetname", "tablist: name reset done");
    await waitFor("A's name reset at B", () =>
      watchB.infos
        .slice(fromInfos)
        .some(
          (p) =>
            p.action?.update_display_name === true &&
            (p.data ?? []).some((e) => uuidText(e.uuid) === aUuid && e.displayName == null),
        ),
    );
    fromInfos = watchB.infos.length;
    await run(a, "/tabnameempty", "tablist: name empty done");
    await waitFor("A's empty name at B", () =>
      entriesSince(watchB, aUuid, fromInfos).some(
        (e) => e.displayName != null && plain(e.displayName) === "",
      ),
    );
    await run(a, "/tabname", "tablist: name done");
    await run(a, "/taborder", "tablist: order done");

    // A later joiner: C arrives after A set its name and order,
    // and C's joining bundle carries both for A, as recorded by
    // the harness from the connection's start.
    const c = await connect("TabBotC");
    await waitFor("C's bundle entry for A", () =>
      c
        .playerInfoEntries()
        .some(
          (e) =>
            e.uuid === aUuid &&
            e.addPlayer &&
            e.displayName === "[VIP] TabBotA" &&
            e.listPriority === 42,
        ),
    );
    // C's own header starts empty, as its join packet left it.
    await waitFor("C's empty starting header", () => {
      const hf = shownHeaderFooter(c);
      return hf.header === "" && hf.footer === "";
    });

    // Equal orders: both reach every watcher with the same
    // value. The order in which A first saw the others join is
    // logged: the entries arrive in join order, and nothing on
    // the wire separates two equal orders.
    await run(a, "/tabordereq", "tablist: ordereq done");
    await run(b, "/tabordereq", "tablist: ordereq done");
    await waitFor("B's equal order at A", () =>
      ordersSince(watchA, bUuid, 0).some((o) => o.order === 7),
    );
    const d = await connect("TabBotD");
    const watchD = watchTab(d);
    const fromD = watchD.orders.length;
    await run(a, "/tabordereq", "tablist: ordereq done");
    await run(b, "/tabordereq", "tablist: ordereq done");
    await waitFor(
      "D's orders for A and B",
      () =>
        ordersSince(watchD, aUuid, fromD).some((o) => o.order === 7) &&
        ordersSince(watchD, bUuid, fromD).some((o) => o.order === 7),
    );
    const joinOrder: string[] = [];
    for (const p of watchA.infos) {
      for (const e of p.data ?? []) {
        if (e.player?.name !== undefined && !joinOrder.includes(e.player.name)) {
          joinOrder.push(e.player.name);
        }
      }
    }
    console.log(`tablist: A saw joins in this order: ${joinOrder.join(",")}`);
    check(
      joinOrder.join() === "TabBotB,TabBotC,TabBotD",
      `A saw joins in this order: ${joinOrder.join()}`,
    );

    // In a scoreboard team: the order packets arrive unchanged.
    await t.console("team add tabtest");
    await t.console("team modify tabtest color gold");
    await t.console("team join tabtest TabBotA");
    const fromTeam = watchB.orders.length;
    await run(a, "/taborder", "tablist: order done");
    await waitFor("A's order 42 at B with A in a team", () =>
      ordersSince(watchB, aUuid, fromTeam).some((o) => o.order === 42),
    );
    await t.console("team leave TabBotA");
    await t.console("team remove tabtest");

    // Reload: nothing is resent to A (the client keeps showing
    // the last header packet), a fresh joiner still sees A's
    // name and order, and a one-sided set afterwards keeps the
    // other side.
    const headersBeforeReload = watchA.headers.length;
    await t.console("skript-ts reload");
    await a.sync();
    await t.sleep(500);
    check(
      watchA.headers.length === headersBeforeReload,
      "the reload resent (or cleared) A's header on the wire",
    );
    const e = await connect("TabBotE");
    // Both survived the reload in E's joining bundle, as for C.
    await waitFor("E's bundle entry for A after reload", () =>
      e
        .playerInfoEntries()
        .some(
          (e2) =>
            e2.uuid === aUuid &&
            e2.addPlayer &&
            e2.displayName === "[VIP] TabBotA" &&
            e2.listPriority === 42,
        ),
    );
    const headersBeforeTabHead = watchA.headers.length;
    await run(a, "/tabhead", "tablist: head done");
    await waitFor("A's header-only packet after reload keeps the footer", () =>
      watchA.headers
        .slice(headersBeforeTabHead)
        .some((h) => h.header === "Header2" && h.footer === "Footer2"),
    );

    // Clear, then A leaves and rejoins: the new connection
    // starts from the defaults again (as after a restart).
    await run(a, "/tabclear", "tablist: clear done");
    await waitFor("A's cleared header packet", () =>
      watchA.headers.some((h) => h.header === "" && h.footer === ""),
    );
    const infosBeforeRejoin = watchB.infos.length;
    a.disconnect();
    await t.sleep(500);
    const a2 = await connect("TabBotA");
    const watchA2 = watchTab(a2);
    await waitFor(
      "A rejoined at B with defaults",
      () =>
        entriesSince(watchB, aUuid, infosBeforeRejoin).some(
          (e) => e.player !== undefined && (e.listPriority ?? 0) === 0,
        ) &&
        entriesSince(watchB, aUuid, infosBeforeRejoin).some(
          (e) =>
            e.player !== undefined && (e.displayName == null || plain(e.displayName) === "TabBotA"),
        ),
    );
    await waitFor("the rejoined A's empty starting header", () => {
      const hf = shownHeaderFooter(a2);
      return hf.header === "" && hf.footer === "";
    });
    // And the rejoined A can be set up again, as an onJoin would.
    await run(a2, "/tabhf", "tablist: hf done");
    await waitFor("the rejoined A's header packet", () =>
      watchA2.headers.some((h) => h.header === "Welcome\nSecond line"),
    );

    // The documented shape, set on join: a one-shot script the
    // suite itself deploys (and removes again, reload included,
    // so the shared sandbox is as it was for the next suite).
    // A bot joining now is set up by its onJoin, and B — already
    // watching — receives the name and order; the joiner
    // receives its own header and footer.
    const joinIrPath = join(t.serverDir, "plugins", "skript-ts", "scripts", "tablist-join.ir.json");
    try {
      writeFileSync(
        joinIrPath,
        emitIr(
          script(
            onJoin([
              setTabList(player(), { header: "JoinHeader", footer: "JoinFooter" }),
              setTabName(player(), fmt("[Join] ", player())),
              setTabOrder(player(), 10),
            ]),
          ),
        ),
      );
      await t.console("skript-ts reload");
      const fromJoin = watchB.infos.length;
      const fromJoinOrders = watchB.orders.length;
      const j = await connect("TabBotJoin");
      await waitFor("the joiner's uuid", () => botUuid(j) !== "");
      const jUuid = botUuid(j);
      await waitFor("B sees the joiner's onJoin name", () =>
        entriesSince(watchB, jUuid, fromJoin).some(
          (e) => plain(e.displayName) === "[Join] TabBotJoin",
        ),
      );
      await waitFor("B sees the joiner's onJoin order", () =>
        ordersSince(watchB, jUuid, fromJoinOrders).some((o) => o.order === 10),
      );
      await waitFor("the joiner's own onJoin header", () => {
        const hf = shownHeaderFooter(j);
        return hf.header === "JoinHeader" && hf.footer === "JoinFooter";
      });
      // The joiner's own joining bundle is built after its
      // onJoin ran, so the joiner's own entry there already
      // carries the order and name the onJoin set.
      await waitFor("the joiner's own bundle order", () =>
        j
          .playerInfoEntries()
          .some(
            (e) =>
              e.uuid === jUuid &&
              e.addPlayer &&
              e.displayName === "[Join] TabBotJoin" &&
              e.listPriority === 10,
          ),
      );
    } finally {
      rmSync(joinIrPath, { force: true });
      await t.console("skript-ts reload").catch(() => undefined);
    }
  } finally {
    await t.console("team remove tabtest").catch(() => undefined);
    for (const bot of bots) bot.disconnect();
  }
});
