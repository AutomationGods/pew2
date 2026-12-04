<!-- gg:init:start -->
# pew2

Mobile remote control for desktop coding agents: the daemon speaks ACP to agents on the user's machine, the Expo app watches and prompts the same sessions through an untrusted Cloudflare relay.

- `npm run daemon` prints JSON and exits; the WebSocket server the app uses is `bun run packages/daemon/src/server.ts` (port 8787, `PEW2_PORT`). The `echo` provider is the only offline way to exercise the pipeline.
- Daemon edits do nothing until that running server process is restarted.
- `npm run format:check` fails tree-wide (the repo was never reformatted); run `npm run format -- <paths>` on files you touch only.
- Wire changes: the app ships through App Store review (days) and the daemon/relay ship same-day, with no version negotiation. Every new field is optional, and absent means "older peer", never "empty"; check old app + new daemon and the reverse.
- Release rails: daemon, protocol and `providers/*.json` ship as a tagged binary (`release.yml`); the app as an IPA via `packages/app/scripts/build-ipa.sh`; the relay via `npm run relay:deploy`. Manifests are compiled into the binary, so a new provider is a daemon release.
- `handler.ts` owns every message case; `server.ts` (LAN) and `relay-client.ts` (relay) only supply transport. A case added in a transport makes local and remote drift.
- Every session close goes through `closeSession()` in `packages/daemon/src/index.ts`, and every agent cwd through `resolveWorkspace()` (`workspace.ts`); under launchd cwd is `/`.
- In `acp/connect.ts`, register a permission resolver before notifying clients, or a fast answer finds nothing pending and the agent hangs.
- ACP never re-sends: the daemon's seq'd `SessionLog` is what lets clients replay from a cursor. A replay batch in the app must never set `busy` or raise a permission sheet (`replayFold.ts`).
- Pure app modules (`*Policy.ts`, `pairingLink.ts`, `permissions.ts`, etc.) must not import `expo-*`/React Native; `bun test` cannot parse RN's Flow syntax. Native code goes in the `ui/` twin.
- `@pew2/protocol` imports resolve in the app only through the `.js`-to-`.ts` shim in `packages/app/metro.config.js`; suspect it first on "Unable to resolve".
- Expo Go cannot load the app (native modules); use `npx expo run:ios`, and restart Metro after `npx expo install`.
- `ios/` and `android/` are gitignored: the Android CI job is the only native-config check. In `app.json`, two plugins must not claim the same Info.plist key (the later silently wins).
- The EAS build image in `packages/app/eas.json` is pinned on purpose (newer Xcode breaks keyboard-controller); never set `auto`/`latest`.
- `providers validate` only parses JSON; finish with `providers verify <id>`, which spawns and prompts the agent.
- Not in `npm test`: `npm run relay:dev` + `npm run relay:check`, and `bun run packages/daemon/src/testing/e2e-check.mjs` with the daemon running.
<!-- gg:init:end -->
