/**
 * The bottom of the conversation pane: the jump-to-latest control, the queued
 * strip and the composer dock, which owns the draft so typing re-renders this
 * subtree and not the whole screen.
 */
import type { ComponentProps, Dispatch, RefObject, SetStateAction } from "react";
import { Animated, View } from "react-native";
import { theme } from "../theme";
import type { makeStyles } from "../appStyles";
import type { useDaemon, Provider } from "../useDaemon";
import { recordDockHeight, type DockHeights } from "../dockHeight";
import { isGoalsProvider } from "../goalsAgent";
import { composerPlaceholder, showsStop } from "../composerState";
import { ComposerDock, type ComposerDockHandle } from "./ComposerDock";
import type { ChatThreadRef } from "./ChatThread";
import { QueuedStrip } from "./QueuedStrip";
import { CanvasCover } from "./CanvasCover";
import { CircleButton } from "./controls";
import { DotGlyph } from "./stage/DotGlyph";

type DockProps = ComponentProps<typeof ComposerDock>;

interface Props {
  styles: ReturnType<typeof makeStyles>;
  daemon: ReturnType<typeof useDaemon>;
  composer: RefObject<ComposerDockHandle | null>;
  scroller: RefObject<ChatThreadRef | null>;
  atBottom: boolean;
  setAtBottom: (atBottom: boolean) => void;
  jumpOpacity: Animated.Value;
  reduceMotion: boolean;
  dockHeight: number;
  stripsHeight: number;
  setStripsHeight: Dispatch<SetStateAction<number>>;
  setDockHeights: Dispatch<SetStateAction<DockHeights>>;
  typing: boolean;
  bottomInset: number;
  queuedHere: ComponentProps<typeof QueuedStrip>["messages"];
  cancelQueued: ComponentProps<typeof QueuedStrip>["onCancel"];
  active: Provider | undefined;
  openSessionId: string | undefined;
  openCommands: () => void;
  openContext: () => void;
  openChecklist: DockProps["onChecklist"];
  stripsHere: { checklist?: boolean; plan?: boolean };
  planHere: { planMode?: boolean } | undefined;
  selectors: DockProps["selectors"];
  send: (text: string) => boolean;
  attachments: DockProps["attachments"];
  openAttach: DockProps["onAttach"];
  removeAttachment: DockProps["onRemoveAttachment"];
  dictation: DockProps["dictation"];
}

export function PaneDock({
  styles,
  daemon,
  composer,
  scroller,
  atBottom,
  setAtBottom,
  jumpOpacity,
  reduceMotion,
  dockHeight,
  stripsHeight,
  setStripsHeight,
  setDockHeights,
  typing,
  bottomInset,
  queuedHere,
  cancelQueued,
  active,
  openSessionId,
  openCommands,
  openContext,
  openChecklist,
  stripsHere,
  planHere,
  selectors,
  send,
  attachments,
  openAttach,
  removeAttachment,
  dictation,
}: Props) {
  return (
    <View style={[styles.dockOverlay, { bottom: 0 }]}>
      {/* Only ever a way back down: there is no jump-to-top, because the top
          of a transcript is history and the end is where work happens. */}
      <Animated.View
        pointerEvents={atBottom ? "none" : "auto"}
        style={[styles.jumpToEnd, { opacity: jumpOpacity }]}
      >
        <CircleButton
          label="Scroll to latest message"
          onPress={() => {
            // The thread only rides the keyboard from the bottom, and the
            // scroll that gets there is animated — so claim the state now
            // rather than waiting for the last frame's scroll event.
            setAtBottom(true);
            scroller.current?.scrollToEnd({ animated: !reduceMotion });
          }}
          size={theme.size.chip}
        >
          <DotGlyph name="down" size={16} />
        </CircleButton>
      </Animated.View>
      {dockHeight > 0 && (
        <CanvasCover edge="bottom" height={dockHeight + stripsHeight} style={styles.dockCover} />
      )}
      {/* The dock keeps the composer even while an approval is pending:
          the request is its own blocking sheet now, so swapping this out
          under it would only resize the thread behind a covered surface.

          It owns the draft, so typing re-renders this subtree and not the
          whole app. That is what leaves the JS thread free for the
          composer's own growth animation while a line wraps. */}
      <View
        onLayout={(e) => {
          const height = Math.round(e.nativeEvent.layout.height);
          setStripsHeight((prev) => (prev === height ? prev : height));
        }}
      >
        {/* GG's Checklist / Plan chips ride the composer's context row now. */}
        <QueuedStrip messages={queuedHere} onCancel={cancelQueued} />
      </View>
      <ComposerDock
        ref={composer}
        style={[
          styles.dock,
          // Constant. The spacer below the body carries the keyboard, and it
          // already gives this clearance back, so the composer keeps the
          // same gap above either boundary without re-laying out.
          { paddingBottom: bottomInset + theme.space(2) },
        ]}
        // Settled heights only. The dock reports once its growth animation
        // has stopped, not on every frame of it — measured at roughly one
        // layout pass per two pixels, which turned a single wrapped line
        // into about ten re-renders of this whole component, each one
        // rebuilding the thread's spacers and re-running its follow-scroll
        // on the exact frames the composer was trying to animate.
        onHeightSettled={(height) => {
          // Recorded against the state it was measured in, and only when it
          // actually changed — the keyboard's own animation causes layout
          // passes that have nothing to do with the draft.
          setDockHeights((prev) => recordDockHeight(prev, typing, height));
        }}
        typing={typing}
        workspace={isGoalsProvider(active?.id) && !openSessionId ? undefined : daemon.workspace}
        usage={daemon.usage}
        showCommands={daemon.commands.length > 0}
        onCommands={openCommands}
        onProjectDetails={openContext}
        onChecklist={stripsHere.checklist ? openChecklist : undefined}
        planMode={stripsHere.plan && planHere?.planMode === true}
        selectors={selectors}
        onSend={send}
        busy={showsStop(daemon)}
        onStop={daemon.cancel}
        // Never locked by the network. A dead socket used to disable the
        // whole composer — no keyboard, no typing, nothing — which is the
        // one moment a phone is most likely to be in a tunnel and the user
        // most wants to get a thought down. Offline sends are queued and
        // delivered on reconnect (see `outbox.ts`), so the only thing that
        // still locks it is a refusal retrying cannot fix: a rotated key or
        // a version mismatch, where nothing typed here could ever go.
        editable={!daemon.fatal}
        placeholder={composerPlaceholder({
          listening: dictation.listening,
          online: daemon.status === "online",
          hasAgent: active !== undefined,
          goals: isGoalsProvider(active?.id),
          inConversation: Boolean(openSessionId),
        })}
        attachments={attachments}
        onAttach={openAttach}
        onRemoveAttachment={removeAttachment}
        dictation={dictation}
      />
    </View>
  );
}
