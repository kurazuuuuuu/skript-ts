import { defineBehavior } from "../../src/behavior.js";

/**
 * Actors with lookAtPlayers (examples/actorlook.ts, engine-only). A
 * mannequin that turns is in npc.behavior.ts.
 */
export default defineBehavior(async (t) => {
  if (t.mode !== "engine") return;
  const bot = await t.connect("LookBot");
  let turns = 0;
  /** Wait until the figure faces a direction; 0 is south. */
  const faces = (yaw: number): Promise<void> =>
    turned("figure", `y_rotation=${yaw - 1}..${yaw + 1}`);
  const turned = async (actor: string, rotation: string): Promise<void> => {
    const answer = `turn ${++turns}`;
    const deadline = Date.now() + 10_000;
    while (!bot.messages.includes(answer)) {
      if (Date.now() >= deadline) throw new Error(`the ${actor} must have ${rotation}`);
      await t.console(
        `execute if entity @e[tag=look-${actor},${rotation}] run tellraw LookBot "${answer}"`,
      );
    }
  };
  try {
    await t.console("gamemode creative LookBot");
    await t.console("tp LookBot 6200.5 -60 6204.5");
    await faces(0);
    await t.console("tp LookBot 6196.5 -60 6200.5");
    await faces(90);

    // Back when nobody is near, and a spectator is nobody.
    await t.console("gamemode spectator LookBot");
    await faces(180);
    await t.console("gamemode creative LookBot");
    await faces(90);
    await t.console("tp LookBot 6200.5 -60 6190.5");
    await faces(180);

    // Back to how it stood last, not to how it appeared.
    await t.console("tp @e[tag=look-figure] 6200.5 -60 6200.5 -90 0");
    await faces(-90);
    await t.console("tp LookBot 6196.5 -60 6200.5");
    await faces(90);
    await t.console("tp LookBot 6200.5 -60 6190.5");
    await faces(-90);
    // The same while it looks at somebody.
    await t.console("tp LookBot 6196.5 -60 6200.5");
    await faces(90);
    await t.console("tp @e[tag=look-figure] 6200.5 -60 6200.5 0 0");
    await faces(90);
    await t.console("tp LookBot 6200.5 -60 6190.5");
    await faces(0);

    // The server tells the pitch of a head, but not where it points. So
    // the player stands on a pillar.
    await turned("bug", "x_rotation=-5..5");
    await t.console("fill 6202 -60 6203 6202 -57 6203 stone");
    await t.console("tp LookBot 6202.5 -56 6203.5");
    await turned("bug", "x_rotation=-90..-20");
  } finally {
    bot.disconnect();
  }
});
