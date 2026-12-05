/**
 * Small hooks the main screen calls in place, each owning one effect or
 * derivation that used to sit inline in `Pew2Screen.tsx`. Called at the same
 * spot the inline code was, so effects still run in the same order.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Animated } from "react-native";
import { theme } from "./theme";
import type { useDaemon } from "./useDaemon";
import { projectsForProvider, projectSourceKey } from "./projects";
import type { useTurnBanners } from "./ui/useTurnBanners";
import type { ComposerDockHandle } from "./ui/ComposerDock";
import { haptics } from "./ui/haptics";

type Daemon = ReturnType<typeof useDaemon>;
type Banners = ReturnType<typeof useTurnBanners>;

/** Longest Pew's "Reopening" waits for the full transcript before showing what it has. */
const RESTORE_HOLD_MS = 2500;

/**
 * Projects the selected agent has worked in, and which one the drawer is
 * narrowed to. Derived once so the list and the empty state agree.
 */
export function useProjectSelection(
  daemon: Daemon,
  activeId: string | undefined,
  selectDaemonProject: Daemon["selectProject"],
) {
  const daemonSessions = daemon.sessions;
  // Keyed on the fields that can change the answer, not on the sessions array
  // itself, which is rebuilt on every streamed chunk. See `projectSourceKey`.
  const projectKey = projectSourceKey(daemonSessions, activeId);
  const projects = useMemo(
    () => projectsForProvider(daemon.projects[activeId ?? ""], daemonSessions, activeId),
    // `projectKey` stands in for `daemonSessions` on purpose — the array is
    // rebuilt on every streamed chunk, and listing it would recompute the fold
    // for every token that arrives. The rule cannot see that one summarises the
    // other, so this is the one place it is overruled by hand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [daemon.projects, projectKey, activeId],
  );
  const selectedProjectPath = activeId ? daemon.projectPath[activeId] : undefined;
  const selectProject = useCallback(
    (path?: string) => {
      if (activeId) selectDaemonProject(activeId, path);
    },
    [activeId, selectDaemonProject],
  );
  return { projects, selectedProjectPath, selectProject };
}

/**
 * Acts on a notification banner tap or reply. Deferred until the conversation
 * the banner named is in the list: a banner can launch the app cold, before
 * the daemon has said what sessions exist, and addressing an unknown id is a
 * no-op that would silently lose it.
 */
export function useBannerChoice({
  choice,
  setChoice,
  sessions,
  promptDaemon,
  composer,
  openSession,
}: {
  choice: Banners["choice"];
  setChoice: Banners["setChoice"];
  sessions: Daemon["sessions"];
  promptDaemon: Daemon["prompt"];
  composer: RefObject<ComposerDockHandle | null>;
  openSession: (id: string) => void;
}) {
  useEffect(() => {
    if (!choice) return;
    if (!sessions.some((session) => session.id === choice.sessionId)) return;
    setChoice(undefined);
    if (choice.text) {
      // Replied from the banner: answer that agent where it is and leave the
      // user wherever they were. Being pulled into another project because you
      // dashed off one line is the thing the reply box exists to avoid.
      if (promptDaemon(choice.text, choice.sessionId)) {
        haptics.sent();
        return;
      }
      // The conversation has to be reloaded first (the daemon was restarted).
      // Open it with the reply waiting in the composer rather than dropping
      // what was typed: one tap to send beats losing it silently.
      composer.current?.setDraft(choice.text);
    }
    openSession(choice.sessionId);
    // `composer` is a ref object: stable for the component's life.
  }, [choice, sessions, promptDaemon, openSession, setChoice, composer]);
}

/** Fades the scroll-to-latest control in once the thread leaves the bottom. */
export function useJumpFade(atBottom: boolean, reduceMotion: boolean): Animated.Value {
  const jumpOpacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.timing(jumpOpacity, {
      toValue: atBottom ? 0 : 1,
      duration: reduceMotion ? 0 : theme.motion.fast,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [atBottom, reduceMotion, jumpOpacity]);
  return jumpOpacity;
}

/**
 * Goals change at the desk too: whenever the drawer opens with them on show,
 * ask again (the last-known list paints meanwhile).
 */
export function useRefreshGoalsOnOpen(shouldRefresh: boolean, refreshGoals: () => void) {
  useEffect(() => {
    if (shouldRefresh) refreshGoals();
  }, [shouldRefresh, refreshGoals]);
}

/**
 * Whether Pew's "Reopening" is still holding the transcript back while a
 * reopened conversation arrives in batches. A very long one (still loading
 * after the hold) shows what it has instead of making you wait.
 */
export function useRestoreHold(restoring: boolean): boolean {
  const [restoreHold, setRestoreHold] = useState(false);
  useEffect(() => {
    if (!restoring) {
      setRestoreHold(false);
      return;
    }
    setRestoreHold(true);
    const t = setTimeout(() => setRestoreHold(false), RESTORE_HOLD_MS);
    return () => clearTimeout(t);
  }, [restoring]);
  return restoring && restoreHold;
}
