/**
 * The middle of the conversation pane: the transcript when a conversation is
 * open (or reopening), and home otherwise.
 */
import type { ComponentProps, RefObject } from "react";
import type { Provider, useDaemon } from "../useDaemon";
import type { useHomeState } from "../useHomeState";
import { restorePresentation } from "../restoreState";
import { isGoalsProvider, runningGoalCount } from "../goalsAgent";
import { ChatThread, type ChatThreadRef } from "./ChatThread";
import { HomeView } from "./HomeView";

/** For a prop that needs a function where there is nothing to do. */
const NOOP = () => {};
const NO_TURNS: never[] = [];

type ThreadProps = ComponentProps<typeof ChatThread>;

interface Props {
  daemon: ReturnType<typeof useDaemon>;
  home: ReturnType<typeof useHomeState>;
  inThread: boolean;
  threadKey: string;
  scroller: RefObject<ChatThreadRef | null>;
  shownTurns: ThreadProps["turns"];
  holdingRestore: boolean;
  launching: boolean;
  launchTitle: string | undefined;
  threadTop: number;
  threadBottom: number;
  working: boolean;
  indicatorTop: number;
  indicatorBottom: number;
  setAtBottom: (atBottom: boolean) => void;
  openThought: (text: string) => void;
  retrySend: (text: string) => void;
  keyboard: ComponentProps<typeof HomeView>["keyboard"];
  active: Provider | undefined;
  homeWaited: boolean;
  reduceMotion: boolean;
  openSession: (id: string) => void;
  goals: Parameters<typeof runningGoalCount>[0];
  openGoalsDrawer: () => void;
}

export function PaneBody({
  daemon,
  home,
  inThread,
  threadKey,
  scroller,
  shownTurns,
  holdingRestore,
  launching,
  launchTitle,
  threadTop,
  threadBottom,
  working,
  indicatorTop,
  indicatorBottom,
  setAtBottom,
  openThought,
  retrySend,
  keyboard,
  active,
  homeWaited,
  reduceMotion,
  openSession,
  goals,
  openGoalsDrawer,
}: Props) {
  // Why the composer has nothing to talk to.
  //
  // "No agents available" was the fallback for every reason `active` was unset,
  // including the ordinary gap between connecting and the provider list landing
  // — so a working setup flashed what reads as a hard failure. And when it was
  // the true cause, it still named neither the reason nor the fix: the agents
  // are chosen in `pew2 setup`, and nothing on screen said so.
  const emptyReason = (providerCount: number): string =>
    providerCount === 0
      ? "Getting the list of agents..."
      : "No agents are turned on. Run pew2 setup on your computer to choose some.";

  return inThread || daemon.restoreTarget ? (
    // Remounted per conversation so `startRenderingFromBottom` re-arms:
    // each transcript must open on its own newest message, not on the
    // scroll offset the previous one happened to be left at.
    <ChatThread
      key={threadKey}
      ref={scroller}
      turns={holdingRestore ? NO_TURNS : shownTurns}
      activeStream={daemon.activeStream}
      restore={
        launching
          ? {
              // `launching` is only true once a launch title is set.
              title: launchTitle!,
              state: "starting",
              onRetry: NOOP,
            }
          : daemon.restoreTarget
            ? {
                title: daemon.restoreTarget.title,
                state: restorePresentation(
                  daemon.restoreTarget,
                  daemon.loadingSession,
                  daemon.restoreError,
                  holdingRestore ? 0 : daemon.turns.length,
                  daemon.status,
                ),
                error: daemon.restoreError,
                onRetry: () => daemon.openSession(daemon.restoreTarget!.id),
              }
            : undefined
      }
      threadTop={threadTop}
      threadBottom={threadBottom}
      working={working && !daemon.loadingSession && !daemon.restoreError}
      receipt={daemon.receipt}
      indicatorTop={indicatorTop}
      indicatorBottom={indicatorBottom}
      onAtBottomChange={setAtBottom}
      onOpenThought={openThought}
      onRetry={retrySend}
    />
  ) : !daemon.loadingSession ? (
    <HomeView
      daemon={daemon}
      keyboard={keyboard}
      active={active}
      homeWaited={homeWaited}
      reduceMotion={reduceMotion}
      homeStatus={home.homeStatus}
      openCarousel={home.openCarousel}
      pewSmiling={home.pewSmiling}
      homeChats={home.homeChats}
      openSession={openSession}
      greeting={home.greeting}
      emptyReason={emptyReason}
      goalsEntry={
        daemon.hasGgCoder && !isGoalsProvider(active?.id)
          ? { running: runningGoalCount(goals), onPress: openGoalsDrawer }
          : undefined
      }
    />
  ) : null;
}
