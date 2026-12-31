import { command, executeConsoleCommand, player, script, send, str, wait } from "../src/index.js";
import type { Script } from "../src/index.js";

// Paper holds back a console command issued inside a command()
// body until the body ends or reaches a wait. After a wait,
// commands run in place.
export const consoleHoldScript: Script = script(
  command("holdwait", null, [
    executeConsoleCommand(str('tellraw @a "[hold] console 1"')),
    send(player(), str("[hold] script 1")),
    wait(1, "ticks"),
    executeConsoleCommand(str('tellraw @a "[hold] console 2"')),
    send(player(), str("[hold] script 2")),
  ]),
  command("holdend", null, [
    executeConsoleCommand(str('tellraw @a "[hold] console 3"')),
    send(player(), str("[hold] script 3")),
  ]),
);
