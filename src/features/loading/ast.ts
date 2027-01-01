/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  // The scripts have been loaded: at the start of the server and at a reload.
  event: "load";
  expr: never;
  cond: never;
  stmt: never;
  top: never;
}
