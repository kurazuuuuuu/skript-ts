// Public API of skript-ts: build Skript ASTs in TypeScript and emit .sk source.
export * from "./ast.js";
export * from "./api.js";
export * from "./audio-api.js";
export type { ItemName } from "./item-names.js";
export * from "./chain.js";
export {
  defineExtension,
  extCondition,
  extEvent,
  extExpression,
  extStatement,
} from "./extension.js";
export type * from "./extension.js";
export { definePluginApi } from "./plugin-api.js";
export type {
  PluginApi,
  PluginApiDef,
  PluginConditionDef,
  PluginExpressionDef,
  PluginStatementDef,
  PluginValueType,
} from "./plugin-api.js";
export { emit, emitWithMap } from "./emit.js";
export type { EmitResult } from "./emit.js";
export { toIr, emitIr, isEngineOnlyScript } from "./ir.js";
export type { IrNode } from "./ir.js";
export * from "./source-map.js";
export { capabilitiesOf, emitCapabilityManifest } from "./capabilities.js";
export type * from "./capabilities.js";
export * from "./resourcepack.js";
export * from "./packregistry.js";
export { WorldCanvas } from "./world/canvas.js";
export type { BlockSpec, CanvasOptions } from "./world/canvas.js";
export { defineWorld } from "./world/define.js";
export type { ConnectOptions, WorldCheck, WorldDefinition, WorldOptions } from "./world/define.js";
export { changedVariables, requireOwnPlayer } from "./callbacks.js";
export { defineBgm, keysBlend } from "./bgm/define.js";
export type { Bgm, BgmOptions, BgmScene, MusicKey } from "./bgm/define.js";
