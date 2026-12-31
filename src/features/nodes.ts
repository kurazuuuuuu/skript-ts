// The AST nodes of every feature; src/ast.ts builds its unions from this.
// One line per feature, in alphabetical order: two features added at the
// same time then meet on a common line only when they are neighbours.
export type FeatureNodes =
  | import("./areas/ast.js").Nodes
  | import("./audio/ast.js").Nodes
  | import("./block-changes/ast.js").Nodes
  | import("./block-events/ast.js").Nodes
  | import("./bossbars/ast.js").Nodes
  | import("./choices/ast.js").Nodes
  | import("./chunk-tags/ast.js").Nodes
  | import("./combat-events/ast.js").Nodes
  | import("./commands/ast.js").Nodes
  | import("./conditions/ast.js").Nodes
  | import("./console/ast.js").Nodes
  | import("./control/ast.js").Nodes
  | import("./displays/ast.js").Nodes
  | import("./enchantments/ast.js").Nodes
  | import("./entities/ast.js").Nodes
  | import("./event-values/ast.js").Nodes
  | import("./extensions/ast.js").Nodes
  | import("./fill-blocks/ast.js").Nodes
  | import("./fishing/ast.js").Nodes
  | import("./functions/ast.js").Nodes
  | import("./interactions/ast.js").Nodes
  | import("./inventories/ast.js").Nodes
  | import("./item-events/ast.js").Nodes
  | import("./item-tags/ast.js").Nodes
  | import("./items/ast.js").Nodes
  | import("./lists/ast.js").Nodes
  | import("./math/ast.js").Nodes
  | import("./messages/ast.js").Nodes
  | import("./mob-control/ast.js").Nodes
  | import("./paint/ast.js").Nodes
  | import("./particles/ast.js").Nodes
  | import("./permissions/ast.js").Nodes
  | import("./player-events/ast.js").Nodes
  | import("./player-state/ast.js").Nodes
  | import("./resource-packs/ast.js").Nodes
  | import("./sidebars/ast.js").Nodes
  | import("./smelting/ast.js").Nodes
  | import("./terrain/ast.js").Nodes
  | import("./text/ast.js").Nodes
  | import("./time/ast.js").Nodes
  | import("./titles/ast.js").Nodes
  | import("./values/ast.js").Nodes
  | import("./variables/ast.js").Nodes
  | import("./world/ast.js").Nodes;
