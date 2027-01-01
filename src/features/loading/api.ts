import type { Stmt, TopLevel } from "../../ast.js";
import { withLoc } from "../../builder.js";

/**
 * Construct an on-load event: it runs once when the script has been loaded, at the start of the server and at
 * every reload. The saved variables, the worlds and the functions of all scripts are there; there is no player.
 */
export function onLoad(body: readonly Stmt[]): TopLevel {
  return withLoc({ kind: "event", event: "load", body });
}
