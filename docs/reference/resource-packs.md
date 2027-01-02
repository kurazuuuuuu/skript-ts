# Resource packs

Part of the [supported subset](../reference.md).

## Resource packs: generation foundation (RP-1)

Build-time only: a project exports one pack definition and
`skript-ts build` generates the pack zip plus a manifest next to the
built scripts. Nothing is deployed or sent to players yet — the zip
is placed into a client's `resourcepacks` folder by hand.

| TS builder                                                                                                   | Result in the pack                                                                                                               |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `defineTexture({ id, palette, map, size?, transparentChar? })`                                               | a PNG rendered from the pixel map at `assets/<ns>/textures/<path>.png`                                                           |
| `defineTexture({ id, source: { kind: "png", path } })`                                                       | the PNG file copied to the same place (path resolves against the defining file's directory)                                      |
| `defineItem({ id, baseItem, texture?, model?, modelParent?, displayName? })`                                 | a data-driven item definition at `assets/<ns>/items/<path>.json`, plus a model JSON when a texture is given                      |
| `defineFontChar({ id, texture, char, height?, ascent })`                                                     | one bitmap provider in the pack's own font, `assets/<packNs>/font/default.json` (mirrored into `minecraft:default` since fb3 H1) |
| `defineFontSpace({ id, advance })`                                                                           | one blank character in a `space` provider in both font files (see the font-spaces section below)                                 |
| `definePack({ namespace, description, required?, packFormat?, textures?, items?, fontChars?, fontSpaces? })` | the pack itself: `<namespace>.zip` + `<namespace>.resourcepack.json` in the build output (`packFormat` is fb3 H2)                |

Semantics, pinned against the real 1.21.11 client jar (the formats
are Mojang's, so the jar files themselves are the probe):

- **pack.mcmeta** uses the 1.21.9+ form: `min_format` / `max_format`
  are `[75, 0]`, the resource pack format of 1.21.11 (read from the
  version metadata of the 1.21.11 jar). The legacy lone
  `pack_format` number is not emitted by default; `definePack`'s
  `packFormat` option (fb3 H2, see the fb3 section) can target
  other versions and ranges, including that lone-number form.
- **Item definitions** are the data-driven form:
  `{ "model": { "type": "minecraft:model", "model": "<id>" } }`.
  The model id defaults to `<itemNs>:item/<itemPath>`; the model
  JSON is `{ "parent": "minecraft:item/generated", "textures":
  { "layer0": "<texId>" } }` (`modelParent` overrides the parent).
  An item shows in game once a stack carries the matching
  `minecraft:item_model` component — assigning it from scripts is
  RP-2, so in RP-1 the check is a vanilla command:
  `/give @s minecraft:amethyst_shard[item_model="example:gem"]`.
- **Pixel maps**: one character is one pixel; the palette maps a
  character to `#RRGGBB`, `#RRGGBBAA`, or `"transparent"` (alpha 0).
  The transparent character defaults to `.` and must map to
  `"transparent"` when it appears in the palette. Size defaults to
  16x16; each side may be 1–256. Rendering is exact — no scaling.
- **Validation is all at build time**: a map row whose length
  differs from the width (reported with its line number), a
  character missing from the palette (line and column), duplicate
  texture / item / font-char ids after namespace resolution,
  duplicate font characters, a string texture reference that is not
  declared, a PNG source that is missing or not a PNG, and an item
  with neither texture nor model are all build errors. Inline
  `TextureDef` objects referenced by items or font chars are
  collected automatically; re-declaring the same resolved id with a
  different definition object is an error.
- **The manifest** (`<namespace>.resourcepack.json`) records the
  namespace, description, the `required` flag (declared now, acted
  on by the distribution phase), the zip file name, its SHA-1 and
  size, the pack format, and the sorted entry list. Generation is
  deterministic — zip entries are sorted and timestamps pinned to
  1980-01-01 — so an unchanged pack rebuilds to the identical SHA-1.
- **One pack per project**: exporting two `definePack` results is a
  build error. Multiple packs, CustomModelData numbering, scripted
  giving, pack sending and status events are later RP phases.

`examples/resourcepack.ts` exercises all of it — the pixel-map gem,
a PNG-sourced coin texture, the custom item, and a coin glyph in the
pack font — and `tests/resourcepack.test.ts` pins the validation,
the exact generated JSON, the PNG pixels, the zip structure and the
manifest hash.

## Resource packs: model assignment and giving (RP-2)

Scripts hand players the pack's items by reference, and the build
assigns every defined item a CustomModelData number from a
persisted registry.

| TS builder                | Meaning                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `customItem(ref)`         | an item expression for a pack item: the id as written (a bare path resolves against the pack namespace) or the `ItemDef` itself |
| `itemModelOf(item)`       | the item's `item_model` component id as text; no value when unset                                                               |
| `customModelDataOf(item)` | the item's first CustomModelData float as a number; 0 when unset                                                                |

For the models of a pack that skript-ts did not build, see
[Item models](item-models.md) (engine-only).

Semantics, pinned by probes against the real Skript 2.17.1 (the
suffix forms and read-backs) and by the behavior suite:

- **Resolution happens at project-build time.** A `customItem`
  node starts unresolved (only the ref); `buildProject` resolves
  it against the project's pack — filling the resolved item id
  (the `item_model` component value), the base item, the registry
  number and the defined display name — before emit and IR. A ref
  that names no pack item, or any `customItem` in a project with
  no pack, is a build error; emitting an unresolved node throws.
- **The emitted form is one suffix chain** (probed):
  `<base> with item model "<id>" with custom model data <n> named
  "<name>"` (the last two parts only when present). It composes
  with the phase-17 suffixes (`3 of ...` via `withAmount`) and
  with `giveItem`. The engine materializes the same stack
  natively (item model, CustomModelData floats[0], display name).
- **The registry** (`resourcepack-registry.json` at the project
  root, `{ "version": 1, "items": { "<ns>:<path>": <number> } }`)
  persists name → number assignments. Allocation is
  **append-only** (max + 1, never the smallest free slot); entries
  are never removed, so a deleted definition's number stays
  reserved forever and re-registering the same name restores its
  original number. A definition may request an explicit number
  (`customModelData` on `defineItem`); a request that collides
  with any existing assignment — including a reserved one — or
  that renumbers an existing name is a build error. The registry
  is written back only when a build allocates something new.
- **The manifest gains an `items` array** (declaration order):
  each entry records the resolved `id`, `baseItem`, the `model`
  used in the item definition JSON, and the allocated
  `customModelData`. This is the contract the distribution phase
  (RP-3: R2 + per-join signed URL + SHA-1) reads — the zip's
  SHA-1 and size fields are unchanged from RP-1.
- **Client-side note**: a numeric CustomModelData does not by
  itself switch models in the vanilla item-definition format
  (numeric dispatch would need `range_dispatch` plus a copy of
  the base definition). Display is carried by the `item_model`
  component — a stack carrying it ignores the base definition —
  and the number is the compatibility record: the registry
  assignment, the stack's floats[0], and the manifest entry.
- **Equality and persistence follow phase 17**: the item model
  and the first CustomModelData float join the both-carry rule
  (each decides equality only when both stacks carry it), and
  the engine's variable store persists both components with the
  stack. Reading the model of a stack without one yields no
  value; reading its custom model data yields 0 — for item
  targets; a non-item target yields no value for both.

`examples/customitems.ts` exercises the flow end to end (store
the gem in a variable, give it, read the components back), and
`examples/behavior/customitems.behavior.ts` pins both runtimes:
the given shard carries `item_model "example:gem"`, CustomModelData
1 and the defined name, and the script's read-back agrees.
`tests/packregistry.test.ts` pins the allocation rules,
`tests/customitems.test.ts` pins resolution and emission, and the
manifest entries are pinned in `tests/resourcepack.test.ts`.

## Resource packs: font characters and UI text (RP-4)

A font char's character may be left to the build: omit `char`
in `defineFontChar` and the project build auto-allocates one
from a persisted registry, exactly parallel to the RP-2
CustomModelData registry. Scripts read a font char back as
text with `fontCharOf` and compose it into UI text through the
existing text positions.

| TS builder                                         | Meaning                                                                                                                                             |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defineFontChar({ id, texture, height?, ascent })` | a font glyph with an auto-allocated character (omit `char`; an explicit `char` still pins the character, as in RP-1)                                |
| `fontCharOf(ref)`                                  | a text expression for a pack font char's character: the id as written (a bare path resolves against the pack namespace) or the `FontCharDef` itself |

Semantics:

- **The font-char registry** (`fontchar-registry.json` at the
  project root, `{ "version": 1, "chars": { "<ns>:<path>":
  <code point> } }`) persists id → code point assignments.
  Allocation is **append-only**: an auto-allocation takes the
  largest private-use code point on record plus one, starting
  at U+E000, entries are never removed, so a deleted
  definition's character stays reserved forever, and
  re-registering the same id restores its original character.
  An explicit `char` that collides with any existing
  assignment — including a reserved one — or that renumbers an
  existing id is a build error. Explicit characters outside
  the private use area (U+E000–U+F8FF) are recorded but never
  move the auto-allocation sequence; running out of private-use
  code points is a build error ("private use area exhausted").
  The registry is written back only when a build allocates
  something new.
- **Resolution happens at project-build time**, like RP-2.
  `buildProject` allocates the pack's font chars after the
  CustomModelData allocation, fills each definition's `char`
  from the registry before pack generation (pack generation
  itself refuses a definition whose char is still unresolved),
  and resolves every `fontCharOf` node in the scripts against
  the pack — replacing the node with a string literal carrying
  the resolved character before emit and IR. A ref that names
  no pack font char, or any `fontCharOf` in a project with no
  matching font char, is a build error; emitting an unresolved
  node throws.
- **UI drawing needs no new machinery**: the resolved character
  is ordinary text, so it renders wherever text already goes —
  compose it with `fmt()` into `send` messages, chest GUI
  titles (`openGui` / `chestInventory` titles), item names and
  lore, and the client draws the glyph for it. Ordinary text is
  drawn with the `minecraft:default` font, so the glyph must
  be registered there, not only in the pack font — since fb3
  H1 the generated pack registers its providers in both (see
  the fb3 section).

`examples/resourcepack.ts` exercises all three definition
forms — the coin glyph and the gem icon auto-allocate (U+E000
and U+E001 on a fresh registry), the star glyph pins U+E100
explicitly — and `examples/fontui.ts` draws them: `/fontui`
sends a message carrying the coin glyph (the `FontCharDef`
handle form) and opens a chest GUI titled with the gem icon
(the string id form). `examples/behavior/fontui.behavior.ts`
pins both runtimes (the message contains U+E000, the opened
window's title contains U+E001), the registry rules are pinned
in `tests/resourcepack.test.ts`, and resolution, emission and
the sample's golden fixture are pinned in
`tests/fontchar-resolve.test.ts`.

## Resource packs: font spaces and negative ascent

A font space is a character with no picture at all: it only moves
the text cursor. That is the primitive title and GUI art is built
from — draw one glyph, step back over it with a negative advance,
and draw the next one on top, or step forward to a fixed column.

| TS builder                         | Meaning                                                                                                                                                                                            |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defineFontSpace({ id, advance })` | a blank font character bound to an advance width, in the pack's `space` provider (the character is auto-allocated, like a glyph's)                                                                 |
| `fontCharOf(ref)`                  | a text expression for a pack font character's character — a glyph's or a space's: the id as written (a bare path resolves against the pack namespace) or the `FontCharDef` / `FontSpaceDef` itself |
| `definePack({ ..., fontSpaces? })` | declares the pack's font spaces alongside `fontChars`                                                                                                                                              |

Semantics:

- **Generation.** All of a pack's spaces go into one provider,
  `{ "type": "space", "advances": { "<char>": <advance>, ... } }`
  with entries sorted by code point, appended after the bitmap
  providers in both font files (`assets/<packNs>/font/default.json`
  and the mirrored `minecraft:default` copy, fb3 H1), so a space
  moves untagged text exactly like a glyph renders in it. A pack
  with only spaces still emits both font files; a pack with neither
  emits none, as before. Pack generation refuses a space whose
  character is still unresolved, like a glyph's.
- **`advance` is in font pixels.** Positive moves the following
  text right by that many pixels; negative moves it back left, so
  the next glyph overlaps what precedes it (or lands on a fixed
  position). Fractional values are allowed: the 1.21.11 client's
  space provider reads its advances as floats (`SpaceFont.Loader`
  holds a `Map<Integer, Float>`; the Minecraft Wiki documents the
  values as floats), so `1.5` is a legal advance. No maximum
  advance could be verified for the client, so the builder carries
  a strict sanity cap of its own — a finite, non-zero number
  between -4096 and 4096 (`MAX_FONT_SPACE_ADVANCE`). Zero, a
  non-finite or non-number value, and anything outside that range
  are build errors; the cap is ours, not a Minecraft limit.
- **One registry.** Spaces allocate their characters from the same
  `fontchar-registry.json` as the glyphs (RP-4), so a space and a
  glyph can never share a character and every assignment is stable
  and append-only. Within a build the spaces allocate **after**
  the glyphs, in declaration order — a pack that gains spaces
  keeps every existing glyph's character, and its generated font
  output for those glyphs, unchanged. Running out of private-use
  code points is the same build error as for glyphs.
- **Duplicates are build errors.** `definePack` rejects two spaces
  with the same resolved id, a space id that a glyph already
  declares, and a resolved space character that duplicates a
  glyph's (or another space's) explicit character.
- **Resolution is the glyphs' path.** A space goes through
  `fontCharOf` — the one accessor for both kinds, since a space is
  a font character once resolved. The node starts unresolved; the
  project build replaces it with a string literal carrying the
  space's character before emit and IR, so it composes into
  `fmt()` parts, GUI titles, item names and lore like any other
  font character, and an unknown ref is a build error. There is no
  width-combining helper and no text measurement: combining is
  spelled out in the script, as in the example below.
- **Negative `ascent`.** A bitmap glyph's `ascent` may now be
  negative: the client's bitmap provider reads it as a Java int
  (`BitmapFont.Loader` in 1.21.11), and a negative value shifts
  the glyph down from where it would otherwise sit. Only values
  the client cannot use are refused — a non-integer or
  non-finite ascent, one outside the int range
  (-2147483648..2147483647), or one above the glyph's `height`.
  The value passes through to the provider JSON as written.

Example — the sixteen spaces ±1, 2, 4, 8, 16, 32, 64, 128, combined
by hand to step by any amount (every width 1–255 is a sum of the
forward set), drawing the next glyph back over the previous one:

```ts
import { defineFontSpace, definePack, fontCharOf, fmt } from "skript-ts";

const steps = [1, 2, 4, 8, 16, 32, 64, 128];
const fontSpaces = steps.flatMap((n) => [
  defineFontSpace({ id: `ui/fwd${n}`, advance: n }),
  defineFontSpace({ id: `ui/back${n}`, advance: -n }),
]);

export const pack = definePack({
  namespace: "example",
  description: "Example resource pack",
  fontChars: [bannerChar],
  fontSpaces,
});

// Overlap (assuming the banner glyph advances 128px): step back
// 128 over the banner, then forward 16, so the label sits 16px
// into it instead of after it.
fmt(
  fontCharOf(bannerChar),
  fontCharOf("ui/back128"),
  fontCharOf("ui/fwd16"),
  fontCharOf(labelChar),
);
```

What is **not** checked: there is no rendering client in this
environment, so the on-screen result (the overlap landing where
expected at a given GUI scale) has not been verified — the provider
JSON, the registry assignments, the resolution into text, and
`checkPack`'s reading of the generated font files are covered by
unit tests, the pixels are a manual check, as with glyphs.

`tests/resourcepack.test.ts` pins the validation, the exact space
provider JSON (including the mirrored `minecraft:default` copy, a
negative ascent, the ±1–128 set, and a spaces-only pack),
`tests/fontchar-resolve.test.ts` pins the resolution of glyphs
and spaces into text and the sample's golden output (its
allocation-order check rebuilds the request order in the test
itself, so it does not by itself pin the build's own glyphs-first
ordering), and
`tests/rp5.test.ts` pins `checkPack` accepting a valid space
provider and finding a duplicated character, a non-number advance,
a multi-character advances key, and non-object advances.

## Resource packs: distribution and status branching (RP-3)

Pack _generation_ (RP-1/RP-2/RP-4) works in both runtimes.
Pack _distribution_ is **engine-only**, for one reason: the
distribution flow hands the client a presigned R2 URL, and a
presigned URL has no Skript equivalent — Skript can only point
a player at a fixed URL from `server.properties`, it cannot
sign per-join URLs or branch on the client's answer with
script-visible values. The builders below are therefore all
registered in `ENGINE_ONLY_KINDS` / `ENGINE_ONLY_EVENTS`.

**Deployment.** The CLI's engine deploy (and the watch loop)
copies each built pack's zip and manifest into
`plugins/skript-ts/packs/` (deployPacks in
`src/cli/project.ts`), tracked by a dedicated manifest file
(`.skript-ts-packs-manifest.json`) so a pack a previous deploy
placed but the current build no longer produces is swept, and
script deployment never sweeps pack files. At enable and on
every script load the engine indexes
`packs/*.resourcepack.json` into namespace → `{ sha1, required,
zipFile }`; a manifest that fails to parse disables only that
pack (a warning is logged).

| TS builder                                   | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packSha1(namespace)`                        | the deployed manifest's SHA-1 for the namespace (a builder-level literal); no value when the pack is absent                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `packRequired(namespace)`                    | the deployed manifest's `required` flag; `false` when the pack is absent                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `sendResourcePack(player, url, sha1, opts?)` | offer one pack through Paper's Adventure API (`ResourcePackRequest` + `player.sendResourcePacks(...)`). `opts`: `{ required?: boolean \| expression, prompt?: text expression }`. The prompt accepts any text-valued expression — `colored(...)`, a variable, a call — not only string / format literals (feedback H3; a plain string is also accepted), and the engine renders it through the general text path. A literal sha1 is build-validated as 40 hex digits; the engine re-validates at runtime and refuses (warned no-op) otherwise |
| `onResourcePackStatus(body)`                 | event fired from Paper's `PlayerResourcePackStatusEvent`; inside it, `player()` is the answering player                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `resourcePackStatus()`                       | the status text inside the event: `"accepted"`, `"downloaded"`, `"successfully_loaded"`, `"declined"` or `"failed_download"` (the Bukkit enum name lowercased, so a future status passes through in the same shape)                                                                                                                                                                                                                                                                                                                           |

`examples/packdist.ts` is the reference flow: on join it
uploads the deployed `packs/example.zip` with `cfR2Put`,
presigns it on the put's `cfResponse`, offers it with
`sendResourcePack(player(), cfSignedUrl(), packSha1("example"),
{ required: packRequired("example"), prompt: ... })`, and
reports each `onResourcePackStatus` back to the player.
`examples/behavior/packdist.behavior.ts` pins the flow against
the S3 stub: the bot is offered the pack, downloads the
presigned URL itself, its SHA-1 matches the manifest, and the
accepted → downloaded → successfully_loaded transitions are
observed through the script; a quota section (gated on a tiny
configured Class A limit) pins the breakwater's `quota`
completion.

## Resource packs: PNG ingestion hardening, self-check and quantize CLI (RP-5)

RP-5 hardens the path from a generated texture file to a pack a
client can be trusted to load, and automates every check that can
be done without a rendering client.

- **PNG validation (IHDR).** A PNG-source texture is no longer
  checked by signature alone: `generatePack` parses the IHDR
  chunk and reads its width and height. A missing or malformed
  IHDR, a truncated file, and any side outside the sanity range
  **1..4096** are clear build errors (the range exists to catch
  corrupt files, not to limit legitimate textures).
- **Manifest `textures` array (additive).** The manifest gains a
  `textures` array in pack declaration order; each entry is
  `{ id, source: "pixelmap" | "png", width, height }` — the size
  comes from the pixel map's `size` for pixel-map textures and
  from IHDR for PNG-source textures. All existing manifest fields
  are unchanged.
- **Build-time self-verification (`checkPack`).** `src/packcheck.ts`
  exports `checkPack(zipBytes, manifest): string[]` (empty =
  sound). It re-computes the zip's SHA-1 against `manifest.sha1`,
  checks that every manifest-declared file is in the zip and that
  the zip holds no undeclared file, that every texture a model
  JSON references exists, that font providers have no duplicate
  characters and reference existing textures, and that PNG-source
  textures' IHDR dimensions match the manifest `textures` record.
  `buildPacks` runs it on every generated pack; any problem is a
  build error, so a broken pack never reaches deployment.
- **Quantize CLI.** `skript-ts quantize <png-file> [--colors N]
  [--size WxH] [--id <resource-id>]` decodes a PNG, optionally
  resizes it with nearest-neighbor sampling to `WxH` (each side
  1..256, the texture size limit), quantizes it to at most `N`
  colors (default 16) with median-cut, and prints a
  `defineTexture` pixel-map source (palette + character map) to
  stdout. `--json` prints a JSON object carrying the same source
  plus the palette and dimensions. The default id is
  `item/<file base name>` when that is a valid resource path.
  - **Decoder coverage** (`src/pngdecode.ts`): non-interlaced,
    bit depth 8, color types 2 (RGB), 6 (RGBA) and 3 (palette,
    PLTE + optional tRNS); IDAT inflation is `node:zlib`, and all
    five PNG scanline filters are undone. Anything else — 16-bit,
    interlaced, grayscale (0), grayscale+alpha (4), other bit
    depths — fails with an explicit `unsupported` error, never a
    silent mis-decode.
  - **Transparency rule**: a pixel whose alpha is **below 128**
    is transparent and maps to `"."`; a pixel whose alpha is
    **128 or above** is opaque — its alpha is discarded and its
    RGB is quantized as a fully opaque color. `--colors N` bounds
    the total palette size, counting the `"."` transparent entry
    when the image has transparent pixels.
- **Honest remainder — no visual client check.** Verifying that
  a real client _renders_ the pack correctly (screenshots /
  pixel comparison on screen) has **not** been done: this
  environment has no rendering-capable client. Protocol-level
  application is covered instead by the RP-3 verification, where
  a bot downloads the offered pack, its SHA-1 matches the
  manifest, and the accepted → downloaded → successfully_loaded
  status transitions are observed. Visual confirmation remains
  an open item for an environment with a real client.

`tests/rp5.test.ts` pins the IHDR validation (valid, truncated,
bad signature, 0 / out-of-range dimensions), the manifest
`textures` records, `checkPack` (sound pack plus missing file,
extra file, hash mismatch, broken model reference, duplicate
font character and IHDR mismatch), the PNG decoder round-trips
(RGBA / RGB / palette, Sub and Up filters, unsupported formats),
and quantization (palette budget, map dimensions, the alpha
threshold rule).

## Resource packs: default-font glyphs and pack format ranges (fb3 H1/H2)

Two fixes from the third feedback round, both in pack
generation; neither changes any script-facing builder except
`definePack`.

- **H1 — font glyphs also live in `minecraft:default`.** A font
  file at `assets/<ns>/font/default.json` defines the font
  `<ns>:default`, which the client uses only for text whose
  component explicitly names that font. skript-ts font chars
  are plain text (`fontCharOf` resolves to a string literal,
  RP-4), and untagged text is drawn with `minecraft:default` —
  so a glyph registered only in the pack font rendered as tofu
  (a box) in messages, GUI titles, item names and lore. The
  alternative — making the emitters/engine attach a font name
  to every text carrying a glyph — has no channel in Skript's
  plain-string text and would break the RP-4 "ordinary text"
  design, so generation now mirrors the pack's bitmap
  providers into `assets/minecraft/font/default.json` as well.
  Font definitions for the same font id combine across the
  pack stack (a pack's providers are added to the font, they
  do not replace lower packs' providers), so the vanilla
  glyphs stay intact and the pack glyphs render in ordinary
  text. The pack font file itself is unchanged, so text that
  explicitly selects `<ns>:default` keeps working.
  `examples/behavior/fontui.behavior.ts` now opens the built
  pack zip and asserts both glyphs the script sends (U+E000,
  U+E001) are registered in the `minecraft:default` file, in
  addition to the message/title content checks. What remains
  unverified is the real client's pixels (this environment
  has no rendering client — the same honest remainder as
  RP-5): the registration the client needs is now checked
  automatically, the on-screen result is a manual check.
- **H2 — `definePack` takes a `packFormat` option.** One
  version is a bare major number (`75`) or a `[major, minor]`
  pair (`[75, 0]`); the option is either one version or an
  inclusive range `{ min, max }` whose sides are each one
  version. Generation mapping: a single bare number emits the
  legacy lone `pack_format` field; a single pair emits
  `min_format` / `max_format` equal to it; a range emits
  `min_format` / `max_format` with each side kept in the
  shape it was written in (number stays a number, pair stays
  a pair) — both field shapes are legal on 1.21.9+. Omitted,
  the output is exactly the pre-H2 default (`min_format` /
  `max_format` both `[75, 0]`). Validation is at define time:
  non-negative integers only, and a range whose min compares
  greater than its max (a bare number compares as `[n, 0]`)
  is a build error. The manifest's `packFormat` records the
  spec's minimum as a `[major, minor]` pair, so its shape is
  unchanged for existing consumers.

`tests/resourcepack.test.ts` pins the mirrored font file (and
its absence for font-less packs) and the whole H2 matrix:
default, lone number, single pair, mixed-shape range, pair
range, and the validation errors.
