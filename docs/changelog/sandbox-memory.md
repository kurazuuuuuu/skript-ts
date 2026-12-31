### Changed: sandbox server memory limits

`verify` and the probe host now boot the sandbox server with capped JVM memory settings: the default max heap is 512m (was `-Xmx1G`), with SerialGC and explicit caps on metaspace, the code cache, direct memory, the young generation and thread stacks. Together with the low-memory server settings `verify-sandbox.sh` provisions (view/simulation distance 4/3, no nether/end worlds, no bundled spark profiler), the whole server process stays below 1 GiB, so several development sandboxes can run side by side.

Set `SKRIPT_TS_SERVER_HEAP=1G` (and append anything else with `SKRIPT_TS_SERVER_JVM_ARGS`) for a non-flat world or a server with many plugins, where 512m may not hold. A sandbox provisioned before these server settings existed keeps the old settings — and can exceed 1 GiB by a little — until they are reapplied by re-running `.github/scripts/verify-sandbox.sh` or following the setup guide; the JVM caps apply either way.
