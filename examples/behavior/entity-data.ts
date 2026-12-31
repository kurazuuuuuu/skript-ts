import type { BehaviorBot } from "../../src/behavior.js";

// Asking the server about entities, for the suites that place them.

/** Run a command and return the first message after it that matches. */
export async function ask(bot: BehaviorBot, command: string, answer: RegExp): Promise<string> {
  const mark = bot.messages.length;
  bot.chat(command);
  const deadline = Date.now() + 15_000;
  for (;;) {
    const fresh = bot.messages.slice(mark);
    const hit = fresh.find((m) => answer.test(m));
    if (hit !== undefined) return hit;
    if (Date.now() >= deadline) {
      throw new Error(`no answer to ${command} like ${answer}; got: ${fresh.join(" | ")}`);
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

/** How many entities a selector finds. */
export async function count(bot: BehaviorBot, selector: string): Promise<number> {
  const command = `/execute if entity ${selector}`;
  const answer = await ask(bot, command, /^Test (passed\W+count: \d+|failed)/i);
  return Number(/\d+/.exec(answer)?.[0] ?? 0);
}

export async function until(what: string, done: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (!(await done())) {
    if (Date.now() >= deadline) throw new Error(`timed out waiting until ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

export function expect(what: string, got: unknown, want: unknown): void {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
}

/** The data of the one entity with a tag, as /data prints it. */
export class Data {
  private constructor(private readonly text: string) {}

  static async of(bot: BehaviorBot, tag: string, more = ""): Promise<Data> {
    const command = `/data get entity @e[tag=${tag}${more},limit=1]`;
    return new Data(await ask(bot, command, /has the following entity data/));
  }

  /** The raw value of a key, up to the next key. */
  raw(key: string): string {
    const m = new RegExp(`[{ ]${key}: (\\{[^}]*\\}|\\[[^\\]]*\\]|"[^"]*"|[^,}]*)`).exec(this.text);
    if (m === null) throw new Error(`no ${key} in ${this.text}`);
    return m[1]!;
  }

  /** The numbers in a value, rounded to three decimals. */
  numbers(key: string): number[] {
    return (this.raw(key).match(/-?\d+(\.\d+)?(E-?\d+)?/g) ?? []).map(
      (n) => Math.round(Number(n) * 1000) / 1000 + 0,
    );
  }
}
