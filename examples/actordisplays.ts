import type { Script } from "../src/index.js";
import { defineNpc } from "../src/addons/npc/index.js";
import {
  actor,
  actorDisplay,
  addEntityTag,
  argument,
  broadcast,
  clickedEntity,
  cmdArg,
  command,
  defineActor,
  fmt,
  hideDisplay,
  isActor,
  isSet,
  item,
  onRightClick,
  removeActor,
  script,
  setDisplay,
  showDisplay,
  str,
  summonActor,
  textOfDisplay,
  wait,
  when,
} from "../src/index.js";

/** An NPC with its role under the name. */
const clerk = defineNpc("clerk", {
  at: [6708.5, -60, 6408.5],
  name: "&6Clerk",
  role: "&7Post office",
  displays: { crate: { block: "barrel", offset: [1, 0, 0] } },
  open: () => ["hello"],
  dialog: { hello: { say: ["Any letters?"] } },
});

// Actors (engine-only) with displays of their own, which appear, move and
// go with the body: a name tag, a mark at the feet, and a speech bubble
// that is hidden until somebody clicks the guard.
export const actordisplaysScript: Script = script(
  defineActor(
    "guard",
    {
      at: [6408.5, -60, 6408.5, 180],
      invulnerable: true,
      displays: {
        plate: { text: "&6Guard\n&7On duty", offset: [0, 2.1, 0], billboard: "center", tag: "ad" },
        bubble: {
          text: "...",
          offset: [0, 2.9, 0],
          billboard: "center",
          hidden: true,
          tag: "ad",
        },
        mark: {
          block: "gold_block",
          offset: [0, 0, 0],
          scale: [1, 0.05, 1],
          translation: [-0.5, 0, -0.5],
          yaw: 45,
          tag: "ad",
        },
        // So far away that its chunk comes and goes without that of the guard.
        flag: { item: item("red banner"), offset: [-60, 3, 0], tag: "ad" },
      },
    },
    (self) => [addEntityTag(self, "ad-guard")],
  ),
  onRightClick(
    [
      when(
        isActor(clickedEntity(), "guard"),
        setDisplay(actorDisplay("guard", "bubble"), { text: "Move along." }),
        showDisplay(actorDisplay("guard", "bubble")),
        wait(2, "seconds"),
        hideDisplay(actorDisplay("guard", "bubble")),
      ),
    ],
    { entity: "mannequin" },
  ),

  ...clerk.definitions,

  // For the behavior suite.
  command(
    "adplate",
    [cmdArg("text")],
    [setDisplay(actorDisplay("guard", "plate"), { text: fmt(argument(1)) })],
  ),
  command("adflag", null, [
    setDisplay(actorDisplay("guard", "flag"), { item: item("blue banner"), glowing: true }),
  ]),
  command("adhide", [cmdArg("text")], [hideDisplay(actorDisplay("guard", argument(1)))]),
  command("adshow", [cmdArg("text")], [showDisplay(actorDisplay("guard", argument(1)))]),
  command("adremove", null, [removeActor("guard")]),
  command("adsummon", null, [summonActor("guard")]),
  command("adstate", null, [
    when(isSet(actor("guard")), broadcast(str("ad: a body"))),
    broadcast(fmt("ad: plate=", textOfDisplay(actorDisplay("guard", "plate")))),
  ]),
);
