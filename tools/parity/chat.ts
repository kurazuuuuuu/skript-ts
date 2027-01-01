/** Chat components as text that shows their formatting, so that two of them can be compared. */

type Style = Readonly<Record<string, unknown>>;

/** An NBT node as the plain value it holds. */
function plain(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(plain);
  const record = value as Record<string, unknown>;
  if (typeof record["type"] === "string" && "value" in record) return plain(record["value"]);
  return Object.fromEntries(Object.entries(record).map(([key, inner]) => [key, plain(inner)]));
}

function parts(component: unknown, inherited: Style, out: [style: string, text: string][]): void {
  if (Array.isArray(component)) {
    // The first of a list is the parent of the others.
    const [first, ...rest] = component as unknown[];
    parts(
      typeof first === "object" && first !== null
        ? { ...first, extra: [...((first as { extra?: unknown[] }).extra ?? []), ...rest] }
        : { text: first, extra: rest },
      inherited,
      out,
    );
    return;
  }
  if (component === null || typeof component !== "object") {
    parts({ text: String(component) }, inherited, out);
    return;
  }
  // In a list of mixed kinds, NBT wraps a plain text as {"": text}.
  const record = component as Record<string, unknown>;
  const { text = record[""], extra, ...others } = record;
  delete others[""];
  const style: Record<string, unknown> = { ...inherited };
  const content: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(others)) {
    if (
      [
        "translate",
        "with",
        "fallback",
        "keybind",
        "selector",
        "score",
        "nbt",
        "sprite",
        "player",
      ].includes(key)
    ) {
      content[key] = value;
    } else {
      style[key] = value;
    }
  }
  // Off is the same as never on.
  const set = Object.entries(style).filter(([, v]) => v !== 0 && v !== false);
  const name = set.length === 0 ? "" : JSON.stringify(Object.fromEntries(set.sort()));
  if (text !== undefined && text !== "") out.push([name, String(text as string)]);
  if (Object.keys(content).length > 0) out.push([name, JSON.stringify(content)]);
  if (Array.isArray(extra)) for (const child of extra as unknown[]) parts(child, style, out);
}

/** `plain{"color":"red"}red{}plain again`: a style is written where it changes. */
export function styledText(component: unknown): string {
  const out: [style: string, text: string][] = [];
  parts(plain(component), {}, out);
  let text = "";
  let current = "";
  for (const [style, piece] of out) {
    if (style !== current) text += style === "" ? "{}" : style;
    current = style;
    text += piece;
  }
  return text;
}
