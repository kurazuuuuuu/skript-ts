import type { Expr, SourceLoc } from "../../ast.js";

/** A firework effect shape: the Bukkit FireworkEffect.Type names offered by launchFirework. */
export type FireworkType = "BALL" | "BALL_LARGE" | "BURST" | "CREEPER" | "STAR";

export type ParticlesStmt =
  // Engine-builtin statements (particles & fireworks, feedback D):
  // fire-and-forget visual effects executed natively on the Bukkit
  // API. spawnParticle carries the Bukkit Particle enum name as a
  // builder-validated uppercase snake-case string (the engine
  // resolves it with Particle.valueOf and treats an unknown name as
  // a warned no-op) and an optional builder-level particle count
  // (default 1; a count of 0 or less is an engine no-op). The
  // optional dust color/size are the Particle.DustOptions of a
  // "DUST" spawn (a "#RRGGBB" hex string and a size; the engine
  // uses them only for that particle and ignores them otherwise).
  // particleSpeed/particleSpread are Bukkit's `extra` and per-axis
  // offset; absent, the engine keeps its plain-call defaults.
  // `to` limits who sees the particles; `trail` is the
  // Particle.Trail data of a "TRAIL" spawn.
  // launchFirework carries its options as builder-level literals:
  // flight power (default 1, clamped to >= 0 by the engine), the
  // "#RRGGBB" colors of its single effect (default white when the
  // list is empty or absent), the effect type (default "BALL") and
  // the flicker / trail flags.
  | {
      kind: "spawnParticle";
      particle: string;
      location: Expr;
      count?: number;
      dustColor?: string;
      dustSize?: number;
      trail?: { target: Expr; color: string; ticks: number };
      particleSpeed?: number;
      particleSpread?: number;
      to?: Expr;
      loc?: SourceLoc;
    }
  // One frame of a shape: the centre location (evaluated once by
  // the engine), the baked point offsets from it, and the shared
  // spawn settings. Dust, when present, aligns with `points`
  // (one entry per point). This is what particleShape and
  // animateParticles emit — one statement per frame instead of
  // one per particle, which keeps multi-thousand-particle
  // effects' IR small (measured: ~19 bytes per point for a
  // sampled circle).
  | {
      kind: "spawnParticles";
      particle: string;
      location: Expr;
      points: readonly (readonly [number, number, number])[];
      count?: number;
      dust?: readonly { color: string; size?: number }[];
      particleSpeed?: number;
      particleSpread?: number;
      to?: Expr;
      loc?: SourceLoc;
    }
  | {
      kind: "launchFirework";
      location: Expr;
      power?: number;
      colors?: readonly string[];
      type?: FireworkType;
      flicker?: boolean;
      trail?: boolean;
      loc?: SourceLoc;
    };

/** What this feature adds to the AST (registered in ../nodes.ts). */
export interface Nodes {
  event: never;
  expr: never;
  cond: never;
  stmt: ParticlesStmt;
  top: never;
}
