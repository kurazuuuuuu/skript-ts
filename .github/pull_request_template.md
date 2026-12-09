<!--
The AI review (tools/ai-review) reads these three sections; keep the
headings as they are. See tools/ai-review/README.md.
-->

## 概要

<!-- What changed and why. -->

## 合意したこと

<!-- Decisions the owner made in conversation. Quote the owner or link the thread for each item. Write "なし" if none. -->

## 確認したこと

- [ ] `pnpm check` passes
- [ ] `pnpm test` passes
- [ ] `bin/skript-ts.mjs verify` passes (real Paper + Skript)
- [ ] `bin/skript-ts.mjs verify --engine` passes (if the engine changed)
- [ ] Behavior changes were probed against the real Skript 2.17.1, not guessed
- [ ] `docs/reference.md` / `docs/reference.ja.md` updated for subset changes
- [ ] No code copied from Skript or addon sources; spec/behavior-based only
