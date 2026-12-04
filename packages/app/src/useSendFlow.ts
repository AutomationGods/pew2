/**
 * Getting words to the agent: dictation into the draft, sending (or starting a
 * conversation, or a goal), and retrying a failed prompt. Split out of
 * `Pew2Screen.tsx`.
 */
import { useCallback, useEffect, useState, type RefObject } from "react";
import { Alert } from "react-native";
import type { Provider, useDaemon } from "./useDaemon";
import { isGoalsProvider } from "./goalsAgent";
import { ensureNotificationPermission } from "./ui/notifier";
import { sounds } from "./ui/sounds";
import { useDictation } from "./ui/useDictation";
import type { useAttachments } from "./ui/useAttachments";
import type { ComposerDockHandle } from "./ui/ComposerDock";

type Daemon = ReturnType<typeof useDaemon>;
type Attachments = ReturnType<typeof useAttachments>;

interface Options {
  daemon: Daemon;
  active: Provider | undefined;
  composer: RefObject<ComposerDockHandle | null>;
  attachmentsRef: Attachments["attachmentsRef"];
  setAttachments: Attachments["setAttachments"];
  promptDaemon: Daemon["prompt"];
  startDaemon: Daemon["start"];
}

export function useSendFlow({
  daemon,
  active,
  composer,
  attachmentsRef,
  setAttachments,
  promptDaemon,
  startDaemon,
}: Options) {
  /**
   * Dictation writes straight into the draft.
   *
   * Both sides go through the dock's handle, which is stable: the draft is not
   * state here any more, so there is nothing on this component for a
   * dependency to track and nothing to tear the recogniser's listeners down
   * mid-sentence.
   */
  const dictation = useDictation({
    draft: useCallback(() => composer.current?.getDraft() ?? "", [composer]),
    onDraftChange: useCallback((text: string) => composer.current?.setDraft(text), [composer]),
    onMessage: useCallback((message: string) => {
      Alert.alert("Dictation", message);
    }, []),
  });
  // Same reason as the daemon actions above: the hook's object is new each
  // render, the function on it is not.
  const cancelDictation = dictation.cancel;
  // No sounds while the recogniser listens: a chime would be heard by it.
  useEffect(() => sounds.setListening(dictation.listening), [dictation.listening]);

  // Handed the text by the dock, which owns it.
  //
  // Answers whether the message went. The dock clears the draft on true and
  // keeps it on false, so a send refused below — no agent available to start a
  // conversation with — leaves the words in the box instead of destroying a
  // message that was never delivered.
  // `EXPO_PUBLIC_DEV_NEW_GOAL=1` (development only) opens the New goal screen
  // on launch, for a simulator check without a tap.
  const [newGoalOpen, setNewGoalOpen] = useState(
    () => __DEV__ && process.env.EXPO_PUBLIC_DEV_NEW_GOAL === "1",
  );
  const [newGoalPrefill, setNewGoalPrefill] = useState<string>();
  const send = useCallback(
    (text: string): boolean => {
      // A photo on its own is a message; "look at this" is implied by attaching it.
      if (!text && attachmentsRef.current.length === 0) return false;
      const staged = attachmentsRef.current;

      if (!daemon.sessionId && !active?.available) return false;

      // GG Goals has no free-standing conversation: a message typed on its
      // home screen becomes the goal of a new one (the sheet takes the draft).
      if (!daemon.sessionId && isGoalsProvider(active?.id)) {
        if (!text) return false;
        setNewGoalPrefill(text);
        setNewGoalOpen(true);
        return true;
      }

      // Whatever the recogniser still holds is not going into a message that has
      // already gone, and a live mic outliving the send is what leaves the OS
      // recording indicator on.
      cancelDictation();

      // Asked at the moment it earns itself: the user is about to wait on an
      // agent, which is the only thing this app notifies about. Not awaited — the
      // prompt must go out whatever the system decides.
      void ensureNotificationPermission();

      // Offline the message is queued rather than sent, which still counts as
      // taken: it is on screen, marked as waiting, and goes out on reconnect.
      // A false here is the rare genuine refusal — the outbox is full — and the
      // draft and its attachments stay put, because destroying a message that
      // was never delivered is the one outcome there is no way back from.
      const taken = daemon.sessionId
        ? promptDaemon(text, undefined, staged)
        : // No session yet: start one with the chosen available agent and let
          // the daemon deliver this prompt as soon as it is ready.
          startDaemon(active!.id, text, staged);
      if (!taken) return false;
      setAttachments([]);
      return true;
    },
    // Attachments are read through their ref, so staging a photo does not
    // rebuild this and re-render the memoised dock beneath it.
    // `attachmentsRef` and `setAttachments` come from `useAttachments`: stable.
    [
      cancelDictation,
      daemon.sessionId,
      promptDaemon,
      startDaemon,
      active,
      attachmentsRef,
      setAttachments,
    ],
  );

  /**
   * Sending a failed prompt again, from the transcript.
   *
   * The same path as the composer, deliberately: a retry has to start a
   * conversation when the daemon was restarted under it, and has to queue when
   * the phone has no signal, exactly as typing it out by hand would.
   *
   * What it cannot bring back is the failed message's attachments — they left
   * the composer when it was sent. It carries whatever is staged now, which is
   * the same rule the composer follows.
   *
   * A refusal has one cause the user can act on: no agent is available to open
   * a conversation with. That lands the prompt in the composer rather than
   * nowhere, so the tap is never silent.
   */
  const retrySend = useCallback(
    (text: string) => {
      if (send(text)) return;
      composer.current?.setDraft(text);
      composer.current?.focus();
    },
    // `composer` is a ref object: stable, so this changes only with `send`.
    [send, composer],
  );

  // A mic left listening across a session switch would put the next sentence
  // into a conversation the user has already left.
  useEffect(() => {
    cancelDictation();
  }, [daemon.sessionId, cancelDictation]);

  return {
    dictation,
    send,
    retrySend,
    newGoalOpen,
    setNewGoalOpen,
    newGoalPrefill,
    setNewGoalPrefill,
  };
}
