/**
 * Moving between conversations and sending into them: open one, start a new
 * one, act on a banner reply, send or retry a prompt, and place a slash
 * command. Called where this code used to sit in `Pew2Screen.tsx`, so hooks
 * and effects still run in the same order.
 */
import {
  startTransition,
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import type { Provider, useDaemon } from "./useDaemon";
import type { useTurnBanners } from "./ui/useTurnBanners";
import type { useAttachments } from "./ui/useAttachments";
import type { ComposerDockHandle } from "./ui/ComposerDock";
import type { DrawerRow } from "./historyMetadata";
import { applyCommand, type SlashCommand } from "./slashCommands";
import { useBannerChoice } from "./useScreenHooks";
import { useSendFlow } from "./useSendFlow";
import { useDevOpenSession } from "./devHarness";

type Daemon = ReturnType<typeof useDaemon>;
type Banners = ReturnType<typeof useTurnBanners>;
type Attachments = ReturnType<typeof useAttachments>;

/** Aims the next conversation at `cwd`, when there is an agent and a path. */
function aimProject(
  select: (providerId: string, path?: string) => void,
  activeId: string | undefined,
  cwd: string | undefined,
) {
  if (cwd && activeId) select(activeId, cwd);
}

export function useConversationActions({
  daemon,
  active,
  activeId,
  composer,
  choice,
  setChoice,
  drawerRows,
  attachmentsRef,
  setAttachments,
  setMenuOpen,
  setNewChatOpen,
  setCommandsOpen,
  setLaunchingGoal,
  setThreadKey,
}: {
  daemon: Daemon;
  active: Provider | undefined;
  activeId: string | undefined;
  composer: RefObject<ComposerDockHandle | null>;
  choice: Banners["choice"];
  setChoice: Banners["setChoice"];
  drawerRows: readonly DrawerRow[];
  attachmentsRef: Attachments["attachmentsRef"];
  setAttachments: Attachments["setAttachments"];
  setMenuOpen: Dispatch<SetStateAction<boolean>>;
  setNewChatOpen: Dispatch<SetStateAction<boolean>>;
  setCommandsOpen: Dispatch<SetStateAction<boolean>>;
  setLaunchingGoal: Dispatch<SetStateAction<string | undefined>>;
  setThreadKey: Dispatch<SetStateAction<string>>;
}) {
  // `daemon` is a fresh object every render while each action on it is stable,
  // so callbacks depend on the actions, not on the object.
  const {
    leave: leaveDaemon,
    openSession: openDaemonSession,
    prompt: promptDaemon,
    selectProject: selectDaemonProject,
    start: startDaemon,
  } = daemon;

  const openSession = useCallback(
    (id: string) => {
      // Closing the drawer is urgent; swapping the transcript underneath it is
      // not, and they are separated here because they used to be one render.
      //
      // The spring that closes the drawer is started by an effect on
      // `menuOpen`, and effects run after the commit — so it could not begin
      // until React had finished the work in the same batch. That work is a
      // whole new transcript: `threadKey` changes, the list remounts, and every
      // turn in the conversation mounts and parses its markdown. The drawer
      // therefore stayed still from the tap until all of that had landed, and
      // only then started moving. That pause is the stagger — not a slow
      // animation, a late one, and worst on the longest conversations.
      //
      // Marked non-urgent, the transcript renders in its own pass. The tap now
      // commits nothing but `menuOpen`, the effect fires, and the drawer is
      // already travelling while the turns are built behind it.
      setMenuOpen(false);
      setLaunchingGoal(undefined);
      startTransition(() => {
        // Remounts the thread so it re-arms at this transcript's own bottom.
        // Deliberately not `daemon.sessionId`: a fresh conversation renders its
        // optimistic first prompt before the daemon assigns an id, and keying on
        // that would tear the list down mid-reply the moment the id landed.
        setThreadKey(id);
        openDaemonSession(id);
      });
    },
    [openDaemonSession, setMenuOpen, setLaunchingGoal, setThreadKey],
  );

  // Deferred until the conversation the banner named is in the list: a banner
  // can launch the app cold, before the daemon has said what sessions exist,
  // and addressing an unknown id is a no-op that would silently lose it.
  useBannerChoice({
    choice,
    setChoice,
    sessions: daemon.sessions,
    promptDaemon,
    composer,
    openSession,
  });

  const sendFlow = useSendFlow({
    daemon,
    active,
    composer,
    attachmentsRef,
    setAttachments,
    promptDaemon,
    startDaemon,
  });

  /**
   * Leave the current conversation, with the next one aimed at `cwd`.
   *
   * Aiming it *is* choosing a project, so this goes through the same selection
   * the drawer uses rather than a second, private notion of "where the next
   * chat goes" — two of those would disagree the moment either was used. It
   * narrows the drawer as a side effect, which is the honest reading: the app
   * has one current project, and this just moved it.
   */
  const startNewChat = useCallback(
    (cwd?: string) => {
      // Same split as `openSession`: closing the drawer commits on its own so
      // its slide starts on the tap, and leaving the conversation (the whole
      // home screen mounts in its place: the hero Pew, its glow, the recent
      // cards) renders behind it as a transition. Together in one batch, the
      // drawer sat still until home had finished building, then slid.
      setMenuOpen(false);
      setNewChatOpen(false);
      setLaunchingGoal(undefined);
      startTransition(() => {
        aimProject(selectDaemonProject, activeId, cwd);
        leaveDaemon();
      });
    },
    [activeId, selectDaemonProject, leaveDaemon, setMenuOpen, setNewChatOpen, setLaunchingGoal],
  );
  useDevOpenSession({ rows: drawerRows, activeId, openSession, startNewChat, setNewChatOpen });

  const pickCommand = useCallback(
    (command: SlashCommand) => {
      // Placed in the composer rather than sent: a command may still want an
      // argument, and even one that does not should be reviewed before running.
      composer.current?.setDraft(applyCommand(command));
      setCommandsOpen(false);
      // Straight back to typing, caret after the trailing space. Deferred past
      // this commit because the sheet still holds focus during it, and focusing
      // a field the system is about to blur does nothing.
      requestAnimationFrame(() => composer.current?.focus());
    },
    [composer, setCommandsOpen],
  );

  return { ...sendFlow, openSession, startNewChat, pickCommand };
}
