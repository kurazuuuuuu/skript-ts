import { createHash } from "node:crypto";

export function inputKey(parts: Record<string, string | Buffer>): string {
  const hash = createHash("sha256");
  for (const name of Object.keys(parts).sort()) {
    const value = parts[name] ?? "";
    hash.update(name);
    hash.update("\0");
    hash.update(String(Buffer.byteLength(value)));
    hash.update("\0");
    hash.update(value);
  }
  return hash.digest("hex");
}

// CI の検証用
