/**
 * Home's state: the board of chats, the greeting, the agent carousel and the
 * status line. Split out of `Pew2Screen.tsx`.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Keyboard } from "react-native";
import type { Provider, useDaemon } from "./useDaemon";
import type { useLiveDaemon } from "./useLiveDaemon";
import { isGoalsProvider } from "./goalsAgent";
import { greetingFor, hashSeed } from "./greeting";
import { buildHomeBoard, planProgress, type PlanProgress } from "./homeBoard";
import { orderProvidersByRecency } from "./providerRecency";
import { useDevKeyboardLoop } from "./devHarness";
import type { ComposerDockHandle } from "./ui/ComposerDock";
import { haptics } from "./ui/haptics";
import type { useTypingState } from "./ui/useKeyboardLift";

/** Pew's smile on home before the agent switcher opens and carries it on. */
const PEW_HANDOFF_MS = 320;

interface Options {
  daemon: ReturnType<typeof useDaemon>;
  active: Provider | undefined;
  inThread: boolean;
  threadKey: string;
  devSheet: string | undefined;
  composer: RefObject<ComposerDockHandle | null>;
  typingRef: ReturnType<typeof useTypingState>["typingRef"];
  drawerRows: ReturnType<typeof useLiveDaemon>["drawerRows"];
}

export function useHomeState({
  daemon,
  active,
  inThread,
  threadKey,
  devSheet,
  composer,
  typingRef,
  drawerRows,
}: Options) {
  // Counts arrivals at the empty state, which is the only screen the greeting
  // appears on.
  //
  // `threadKey` is not enough on its own: it stays `"new"` for every new chat,
  // so seeding on it alone would show one fixed line per agent forever — a
  // rotation that never rotates on precisely the path that shows it. Bumped on
  // arrival rather than derived from a clock so the words are still stable
  // while the state is on screen, which is what stops them changing under a
  // reader on every keystroke in the composer.
  const [greetingRound, setGreetingRound] = useState(0);
  useEffect(() => {
    if (!inThread) setGreetingRound((round) => round + 1);
  }, [inThread, threadKey]);

  // Home's agent carousel (tap Pew, or the composer's agent chip).
  const [carouselOpen, setCarouselOpen] = useState(() => devSheet === "carousel");
  // While you're typing, a tap on Pew is far more likely a stray thumb than a
  // wish to switch agent: it only puts the keyboard away. Tapped again with
  // the keyboard down, it opens the carousel.
  useDevKeyboardLoop(composer);

  // One beat between the tap and the switcher: Pew smiles where you touched
  // it, then the switcher opens with its Pew still smiling (it hands the smile
  // over), and that Pew settles back to normal. The same moment continues
  // across the two screens instead of a smile cut off by a page change.
  const [pewSmiling, setPewSmiling] = useState(false);
  const smileTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(smileTimer.current), []);
  const openCarousel = useCallback(() => {
    if (typingRef.current) {
      Keyboard.dismiss();
      return;
    }
    setPewSmiling(true);
    clearTimeout(smileTimer.current);
    smileTimer.current = setTimeout(() => {
      setCarouselOpen(true);
      setPewSmiling(false);
    }, PEW_HANDOFF_MS);
    // `typingRef` is a ref from `useTypingState`, stable for the component's life.
  }, [typingRef]);
  /** The composer's agent chip: no Pew to hand a smile over from, so no wait. */
  const chooseAgent = useCallback(() => {
    Keyboard.dismiss();
    setCarouselOpen(true);
  }, []);
  const closeCarousel = useCallback(() => setCarouselOpen(false), []);
  const carouselAgents = useMemo(
    () =>
      orderProvidersByRecency(daemon.providers, drawerRows).filter((p) => p.available !== false),
    [daemon.providers, drawerRows],
  );
  // Every agent's chats, not just the selected one's: what is waiting on you
  // is waiting whichever agent you last used.
  const { asks } = daemon.gg;
  const { sessions, providers, answerSession } = daemon;
  const board = useMemo(() => {
    const questions: Record<string, string | undefined> = {};
    for (const [id, open] of Object.entries(asks)) {
      const first = open?.[0];
      if (first) questions[id] = first.questions[0]?.question ?? "A question for you";
    }
    const progress: Record<string, PlanProgress | undefined> = {};
    // Off screen while a chat is open, and this runs on every streamed chunk.
    if (!inThread) {
      for (const session of sessions)
        if (session.busy) progress[session.id] = planProgress(session.turns);
    }
    return buildHomeBoard({
      rows: drawerRows,
      questions,
      progress,
      agentName: (id) => providers.find((p) => p.id === id)?.name,
    });
  }, [asks, sessions, providers, drawerRows, inThread]);
  const answerFromHome = useCallback(
    (sessionId: string, requestId: string, optionId: string, deny: boolean) => {
      if (!answerSession(sessionId, requestId, optionId)) return;
      if (deny) haptics.warned();
      else haptics.sent();
    },
    [answerSession],
  );
  const homeStatus = [
    daemon.busy
      ? "Working"
      : daemon.status === "online" && !daemon.unreachable
        ? "Ready"
        : "Offline",
    daemon.workspace?.folder,
    daemon.workspace?.repo && (daemon.workspace.uncommitted ?? 0) > 0
      ? `${daemon.workspace.uncommitted} changed`
      : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  const greeting = useMemo(
    () =>
      isGoalsProvider(active?.id)
        ? "What's the goal?"
        : greetingFor(active?.name, hashSeed(`${greetingRound}:${active?.id ?? ""}`)),
    [greetingRound, active?.id, active?.name],
  );

  return {
    carouselOpen,
    setCarouselOpen,
    openCarousel,
    chooseAgent,
    closeCarousel,
    pewSmiling,
    carouselAgents,
    board,
    answerFromHome,
    homeStatus,
    greeting,
  };
}
