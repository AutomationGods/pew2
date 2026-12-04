/**
 * The live link to the desktop: the daemon socket, the voice call that rides
 * it, turn banners, and the foreground/background handoff. Split out of
 * `Pew2Screen.tsx`, which calls it first so the order of effects is unchanged.
 */
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useDaemon } from "./useDaemon";
import { projectDrawerRows } from "./historyMetadata";
import { useTurnBanners } from "./ui/useTurnBanners";
import { pushAddress } from "./ui/push";
import { useVoiceCall } from "./voice/useVoiceCall";
import { parseIncoming } from "./voice/protocol";
import { voipAddress } from "./voice/callkit";
import { loadLastKnown, saveLastKnown } from "./lastKnownStore";
import type { Pairing } from "./pairing";

const LAST_KNOWN_STORE = { load: loadLastKnown, save: saveLastKnown } as const;

export function useLiveDaemon(pairing: Pairing) {
  const { choice, setChoice, pushExpected, announceTurn } = useTurnBanners();

  // The relay identifies devices by this, and it must match the id baked into
  // the stored pairing URL or the two look like different clients.
  // Filled in once `useVoiceCall` exists below; the daemon hook needs it first.
  const ringRef = useRef<(call: NonNullable<ReturnType<typeof parseIncoming>>) => void>(() => {});
  const daemon = useDaemon(pairing.url, pairing.deviceId, pairing.key, {
    onTurnFinished: announceTurn,
    lastKnown: LAST_KNOWN_STORE,
    // Supplied from here because obtaining it calls into the Expo SDK, which
    // `useDaemon` deliberately stays clear of. What it buys: the daemon can
    // announce a finished turn even after iOS has suspended this app and taken
    // its socket with it — previously that banner waited for the app to be
    // reopened, which is minutes too late to be worth anything.
    pushAddress,
    onPushRegistered: (registered) => {
      pushExpected.current = registered;
    },
    // Live voice: where to send VoIP pushes, and what to do when the daemon rings.
    voipAddress,
    onVoiceIncoming: (message) => {
      const call = parseIncoming(message);
      if (call) ringRef.current(call);
    },
  });

  // Live voice. Tools read the latest state through a ref, because the model
  // calls them long after this render.
  const daemonRef = useRef(daemon);
  daemonRef.current = daemon;
  const voice = useVoiceCall({
    online: daemon.status === "online",
    requestVoiceToken: daemon.requestVoiceToken,
    openSession: (id) => {
      const session = daemonRef.current.sessions.find((s) => s.id === id);
      if (session) daemonRef.current.openSession(session.id);
    },
    saveTranscript: (sessionId, transcript) => {
      daemonRef.current.saveCallTranscript(sessionId, transcript);
    },
    describe: (sessionId) => {
      const session = sessionId
        ? daemonRef.current.sessions.find((s) => s.id === sessionId)
        : undefined;
      return { sessionId, title: session?.title, folder: session?.folder };
    },
    tools: {
      sessions: () => daemonRef.current.sessions,
      isLive: (id) => daemonRef.current.isLiveSession(id),
      providerName: (id) => daemonRef.current.providers.find((p) => p.id === id)?.name,
      prompt: (id, text) => daemonRef.current.prompt(text, id),
      answer: (id, requestId, optionId) => daemonRef.current.answerSession(id, requestId, optionId),
      cancel: (id) => daemonRef.current.cancelSession(id),
      // GG Coder: open questions and goals, from the same state the cards use.
      asks: (id) => daemonRef.current.gg.asks[id] ?? [],
      answerAsk: (id, requestId, result) => {
        if (daemonRef.current.status !== "online") return false;
        daemonRef.current.answerAsk(id, requestId, result);
        return true;
      },
      goals: () => (daemonRef.current.hasGgCoder ? daemonRef.current.gg.goals : []),
      goalWorkers: (id) => daemonRef.current.gg.goalStates[id]?.workers,
      goalAction: (goalId, action) => daemonRef.current.goalAction(goalId, action) !== undefined,
    },
  });
  ringRef.current = voice.ring;

  const [drawerProjection, setDrawerProjection] = useState(() => ({
    source: daemon.sessions,
    rows: projectDrawerRows([], daemon.sessions),
  }));
  if (drawerProjection.source !== daemon.sessions) {
    setDrawerProjection({
      source: daemon.sessions,
      rows: projectDrawerRows(drawerProjection.rows, daemon.sessions),
    });
  }

  // Retry the socket the moment the app is back, rather than waiting out a
  // backoff that was scheduled while nobody was holding the phone.
  //
  // Subscribed here rather than inside `useDaemon` because that module is
  // reached by the daemon's own tests, and a `react-native` import there pulls
  // RN's global types into the daemon's TypeScript program — where they redefine
  // `setTimeout` and break every `.unref()` in it. `resumeNow` exists to keep
  // that boundary while still letting this side drive the reconnect.
  //
  // A second listener rather than a branch in the `foreground` one above,
  // because that one is declared before `useDaemon` runs and so has no
  // `resumeNow` to call. Reordering the two to share a subscription would put
  // the socket's setup above the ref that decides whether a finished turn needs
  // a banner, which is the more delicate of the two orderings.
  const resumeDaemon = daemon.resumeNow;
  const setDaemonForeground = daemon.setForeground;
  useEffect(() => {
    setDaemonForeground(AppState.currentState === "active");
    const subscription = AppState.addEventListener("change", (next) => {
      setDaemonForeground(next === "active");
      if (next === "active") resumeDaemon();
    });
    return () => subscription.remove();
  }, [resumeDaemon, setDaemonForeground]);

  return { daemon, voice, choice, setChoice, drawerRows: drawerProjection.rows };
}
