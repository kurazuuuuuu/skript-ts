### Changed: what connects to the outside is imported from addons

The builders for HTTP, Cloudflare, WebSockets, SQL, files, PlaceholderAPI and named timers are no longer in `skript-ts`. Change the import; they work as before, and the type check names every place that is left. Scripts have to be [built again](/docs/extensions.md#scripts-and-a-jar-of-different-versions) for the new `skript-ts.jar`.

| Name                                                                                                                                                                          | Before      | Now                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------- |
| `cfD1Query`, `onCfResponse`, `cfId`, `cfError`, `cfOk`, `cfR2Put`, `cfR2Get`, `cfR2Head`, `cfR2Delete`, `cfR2List`, `cfR2Presign`, `cfSignedUrl`, `cfR2Size`, `CfResponseCtx` | `skript-ts` | `skript-ts/addons/cloudflare`   |
| `dataSource`, `dbExecute`, `dbLastError`                                                                                                                                      | `skript-ts` | `skript-ts/addons/database`     |
| `fileCreate`, `dirCreate`, `fileDelete`, `fileWrite`, `fileAppend`, `fileContents`, `fileLine`, `fileLineCount`, `fileExists`                                                 | `skript-ts` | `skript-ts/addons/files`        |
| `httpFetch`, `httpDownload`, `onHttpResponse`, `httpId`, `httpStatus`, `httpBody`, `httpError`, `httpSavedPath`, `httpOk`, `env`, `HttpResponseCtx`                           | `skript-ts` | `skript-ts/addons/http`         |
| `placeholderValue`, `onPlaceholderRequest`, `placeholderIdentifier`, `placeholderPrefix`, `setPlaceholderResult`, `PlaceholderCtx`                                            | `skript-ts` | `skript-ts/addons/placeholders` |
| `timerCreate`, `timerStop`, `timerPause`, `timerResume`, `onTimerTick`, `onTimerComplete`, `timerId`, `timerTimeLeft`, `timerActive`, `TimerCtx`                              | `skript-ts` | `skript-ts/addons/timers`       |
| `wsConnect`, `wsSend`, `wsDisconnect`, `onWsOpen`, `onWsMessage`, `onWsClose`, `wsMessage`, `wsId`, `WsCtx`, `WsMessageCtx`                                                   | `skript-ts` | `skript-ts/addons/websockets`   |

An event of `defineExtension` can now have a `context`, and its body can be a function that is given it. See [Addons](/docs/reference/addons.md) and [Extensions](/docs/extensions.md).
