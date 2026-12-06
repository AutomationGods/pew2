/**
 * The main screen: drawer, conversation, home greeting, composer and every
 * sheet, as states of one surface. `App.tsx` mounts it once paired.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Reanimated from "react-native-reanimated";
import { StatusBar } from "expo-status-bar";
import { makeStyles as makeAppStyles } from "./appStyles";
import type { Provider } from "./useDaemon";
import { currentTool } from "./activity";
import { setOpenConversation } from "./ui/notifier";
import { CallScreen } from "./ui/CallScreen";
import type { ComposerDockHandle } from "./ui/ComposerDock";
import { ImageResolverProvider } from "./ui/ChatImage";
import { useAttachments } from "./ui/useAttachments";
import { GOALS_PROVIDER_ID } from "./goalsAgent";
import { startingConversation } from "./pendingSession";
import { haptics } from "./ui/haptics";
import { AgentColorProvider } from "./ui/stage/agentColor";
import { usePalette } from "./ui/appearance";
import { pewInk } from "./pew/palette";
import { useReducedMotion } from "./ui/useReducedMotion";
import { useTypingState } from "./ui/useKeyboardLift";
import { useDrawer } from "./ui/useDrawer";
import { useAgentFeedback } from "./ui/useAgentFeedback";
import { useGoalControls } from "./useGoalControls";
import { useDevSheetCycle } from "./devHarness";
import { useLiveDaemon } from "./useLiveDaemon";
import { PaneSheets } from "./ui/PaneSheets";
import { PaneDock } from "./ui/PaneDock";
import { DrawerLayer } from "./ui/DrawerLayer";
import { useHomeState } from "./useHomeState";
import { useSheetState } from "./useSheetState";
import { PaneBody } from "./ui/PaneBody";
import { EdgeSwipeStrip, PaneCloser } from "./ui/DrawerLayer";
import { conversationView, isWorking, pickActive, STATUS_BAR_STYLE } from "./screenPolicy";
import {
  useJumpFade,
  useProjectSelection,
  useRefreshGoalsOnOpen,
  useRestoreHold,
} from "./useScreenHooks";
import { useThreadLayout } from "./useThreadLayout";
import { useConversationActions } from "./useConversationActions";
import { useComposerControls } from "./useComposerControls";
import type { Pairing } from "./pairing";
import { ScreenTopBar } from "./ui/ScreenTopBar";

// `EXPO_PUBLIC_DEV_SHEET=<name>` (development only) starts with that sheet
// or overlay open. Read once: the environment is fixed at build time.
const DEV_SHEET = __DEV__ ? process.env.EXPO_PUBLIC_DEV_SHEET : undefined;

export function Pew2({ pairing, onUnpair }: { pairing: Pairing; onUnpair: () => void }) {
  const palette = usePalette();
  const styles = makeAppStyles(palette);
  const { daemon, voice, choice, setChoice, drawerRows } = useLiveDaemon(pairing);

  // `daemon` is a fresh object every render (it spreads state over actions),
  // while each function on it is stable. Naming this one lets the project
  // selection depend on exactly what it calls, instead of on an identity that
  // changes on every streamed chunk.
  const { selectProject: selectDaemonProject } = daemon;

  // Tell the notification layer which conversation is open, so a push that
  // arrives for the one already on screen is dropped instead of covering the
  // reply it is announcing. The daemon pushes without knowing what this phone is
  // showing — only this side can know that.
  useEffect(() => setOpenConversation(daemon.sessionId), [daemon.sessionId]);
  /** The name of a goal just launched, until its conversation has something in it. */
  const [launchingGoal, setLaunchingGoal] = useState<string>();
  // `EXPO_PUBLIC_DEV_SHEET=<name>` (development only) starts with that sheet
  // or overlay open, so each can be checked on the simulator without a tap:
  // attach, connection, context, model, commands, newchat, thought, carousel,
  // checklist, goalsettings.
  const devSheet = DEV_SHEET;
  const attachState = useAttachments(devSheet);
  const {
    attachments,
    setAttachments,
    attachmentsRef,
    setAttachOpen,
    openAttach,
    removeAttachment,
  } = attachState;
  const sheetState = useSheetState(devSheet);
  const {
    menuOpen,
    setMenuOpen,
    setConnectionOpen,
    setContextOpen,
    openContext,
    closeMenu,
    openConnection,
    setPicker,
    setCommandsOpen,
    setNewChatOpen,
    setThought,
    openComposerPicker,
    openCommands,
    openThought,
    openGoalsDrawer,
  } = sheetState;
  // The draft lives inside the dock, not here.
  //
  // Holding it at the root meant every keystroke re-rendered the entire app,
  // and the composer's own growth animation then had to share the JS thread
  // with that work — which is what made the box lag the caret on every wrapped
  // line. This handle is how the root still reaches text it no longer owns.
  const composer = useRef<ComposerDockHandle>(null);
  const { typing, typingRef } = useTypingState();
  const {
    navHeight,
    setNavHeight,
    stripsHeight,
    setStripsHeight,
    setDockHeights,
    insets,
    keyboard,
    scroller,
    threadKey,
    setThreadKey,
    atBottom,
    setAtBottom,
    threadTop,
    dockHeight,
    threadBottom,
  } = useThreadLayout(typing);

  const reduceMotion = useReducedMotion();

  // The agent on screen. Before an explicit choice this is the one used last on
  // this device, resolved by the hook, so re-opening the app lands where the
  // user left off instead of on whichever manifest sorts first.
  // A named id that no longer exists — an agent uninstalled since it was
  // remembered — must not leave the composer pointing at nothing, so the first
  // available agent still backs it up.

  const active: Provider | undefined = pickActive(daemon.providers, daemon.effectiveProviderId);
  // How long home waits for an agent before showing without one.
  const [homeWaited, setHomeWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setHomeWaited(true), 900);
    return () => clearTimeout(t);
  }, []);

  // Projects the selected agent has worked in, and which one the drawer is
  // narrowed to. Derived here rather than in the drawer so both the list and
  // the empty state read from one answer.
  //
  // Keyed on the fields that can actually change the answer rather than on the
  // sessions array itself, which is rebuilt on every streamed chunk. See
  // `projectSourceKey`: `daemon.sessions` is still what the computation reads,
  // but it is no longer what decides whether to run it.
  const activeId = active?.id;
  // The agent's colour as Stage lights it: brand hue, lifted until it reads on
  // the canvas. Every LED label, sheet strip and selected outline uses it.
  // Cheap and pure; the React Compiler memoizes it.
  const agentInk = pewInk(active?.color);
  const daemonSessions = daemon.sessions;
  const { projects, selectedProjectPath, selectProject } = useProjectSelection(
    daemon,
    activeId,
    selectDaemonProject,
  );

  // A goal just launched from the New goal sheet opens straight into its
  // conversation, empty and "Starting" until the kickoff turn arrives. Before
  // this the screen fell back to home for that moment, with the agent's recent
  // chats as cards under a thumb that had just let go of Ken: one stray tap
  // opened some other conversation instead of the goal.
  // A conversation started with no message is the same case: open and empty
  // from the tap, "Starting" until the agent is up, then a ready composer.
  const startingRow = startingConversation(
    daemon.startingSessionId,
    daemon.sessionId,
    daemonSessions,
  );
  const { launchTitle, launching, inThread, sessionTitle } = conversationView({
    launchingGoal,
    startingRow,
    sessionId: daemon.sessionId,
    turnCount: daemon.turns.length,
    restoreTitle: daemon.restoreTarget?.title,
    restoring: Boolean(daemon.restoreTarget),
    sessions: daemonSessions,
    threadKey,
  });

  // Only until the answer itself starts arriving. The indicator occupies exactly
  // one body line at the same offset as the agent's first line, so text replacing
  // it lands where it was and the transcript never shifts — whereas an indicator
  // held below a growing reply would push it for the whole turn.
  // Thinking deliberately does not count: it collapses to one static row, so
  // treating it as an arriving answer would drop the indicator for the whole
  // reasoning phase — minutes, on a remote agent, with nothing moving.
  //
  // A running tool overrides that, because a turn alternates: prose, then more
  // tools. `currentTool` is silent while the agent speaks and speaks again on
  // the next tool call, so this reads the same rule the line itself uses rather
  // than a second opinion about who is talking.
  const working = isWorking({
    turns: daemon.turns,
    busy: daemon.busy,
    loadingSession: daemon.loadingSession,
    toolRunning: currentTool(daemon.activity) !== undefined,
  });

  const homeState = useHomeState({
    daemon,
    active,
    inThread,
    threadKey,
    devSheet,
    composer,
    typingRef,
    drawerRows,
    selectedProjectPath,
  });
  const { carouselOpen, setCarouselOpen, closeCarousel, carouselAgents } = homeState;

  useEffect(() => {
    // Every transcript opens on its newest message, so it starts at the bottom
    // regardless of where the previous one had been scrolled to. Keyed on the
    // thread's own identity rather than `daemon.sessionId`, which stays
    // undefined across a switch between two unresumed conversations and would
    // leave the jump-to-latest chip showing over a thread already at its end.
    setAtBottom(true);
  }, [threadKey, inThread, setAtBottom]);

  useAgentFeedback(daemon.busy, daemon.turns, daemon.permission);

  const { paneSlide, edgeSwipeClosed, edgeSwipeOpen, drawerSwipe } = useDrawer({
    menuOpen,
    setMenuOpen,
    reduceMotion,
  });
  const closeMenuWithTap = () => {
    haptics.tap();
    setMenuOpen(false);
  };

  const jumpOpacity = useJumpFade(atBottom, reduceMotion);

  const {
    dictation,
    send,
    retrySend,
    newGoalOpen,
    setNewGoalOpen,
    newGoalPrefill,
    setNewGoalPrefill,
    openSession,
    startNewChat,
    pickCommand,
  } = useConversationActions({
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
  });

  // The drawer only ever offers this beside a named project, so it always has
  // a path to hand — no undefined branch to fall back on here.
  const newConversation = startNewChat;

  const goals = useGoalControls({
    daemon,
    activeId,
    composer,
    devSheet,
    setMenuOpen,
    launchingGoal,
    setLaunchingGoal,
    setNewGoalPrefill,
    setNewGoalOpen,
  });
  const {
    gg,
    refreshGoals,
    openSessionId,
    queuedHere,
    shownTurns,
    cancelQueued,
    planHere,
    stripsHere,
    openChecklist,
    openGoal,
    deleteGoal,
    openNewGoal,
  } = goals;
  // Goals are reachable from any agent: the drawer's peek and the home chip.
  // "All" switches the drawer to GG Goals' full list, staying open.
  const selectProvider = daemon.select;
  const showAllGoals = useCallback(() => selectProvider(GOALS_PROVIDER_ID), [selectProvider]);
  // Goals change at the desk too: whenever the drawer opens with them on
  // show, ask again (the last-known list paints meanwhile).
  useRefreshGoalsOnOpen(menuOpen && daemon.hasGgCoder && daemon.status === "online", refreshGoals);
  // A reopened conversation arrives from the computer in batches. Showing the
  // first batch and then re-laying the list as the rest landed read as the
  // chat rendering, vanishing and rendering again, so Pew's "Reopening" stays
  // up until the last batch is in and the transcript appears once. A very
  // long one (still loading after the hold) shows what it has instead of
  // making you wait.
  const holdingRestore = useRestoreHold(Boolean(daemon.restoreTarget) && daemon.loadingSession);
  useDevSheetCycle(devSheet, {
    setConnectionOpen,
    setContextOpen,
    setPicker,
    setCommandsOpen,
    setAttachOpen,
    setNewChatOpen,
    setThought,
    setCarouselOpen,
    setMenuOpen,
  });
  const { mode, composerSelectors, answerPermission } = useComposerControls({
    daemon,
    goals,
    openComposerPicker,
  });

  // Images the agent named by path live on the desktop, and the socket is the
  // only way to them. Provided here rather than passed down because pictures
  // also appear inside markdown, well below anything this screen renders
  // directly. Memoised: a new object every keystroke would re-render every
  // image in the transcript.
  const imageResolver = useMemo(
    () => ({
      images: daemon.images,
      fetchImage: daemon.fetchImage,
      retryImage: daemon.retryImage,
    }),
    [daemon.images, daemon.fetchImage, daemon.retryImage],
  );

  return (
    <ImageResolverProvider value={imageResolver}>
      <AgentColorProvider value={agentInk}>
        <View style={[styles.root, { backgroundColor: palette.color.bg }]}>
          <StatusBar style={STATUS_BAR_STYLE[palette.scheme]} />

          <DrawerLayer
            gesture={drawerSwipe}
            open={menuOpen}
            daemon={daemon}
            rows={drawerRows}
            activeId={activeId}
            openSession={openSession}
            newConversation={newConversation}
            projects={projects}
            selectedProjectPath={selectedProjectPath}
            selectProject={selectProject}
            reduceMotion={reduceMotion}
            remote={pairing.remote}
            openConnection={openConnection}
            closeMenu={closeMenu}
            gg={gg}
            refreshGoals={refreshGoals}
            openGoal={openGoal}
            deleteGoal={deleteGoal}
            openNewGoal={openNewGoal}
            showAllGoals={showAllGoals}
          />

          {/* The conversation pane. Slides right to reveal the drawer beneath. */}
          <Reanimated.View style={[styles.pane, { backgroundColor: palette.color.bg }, paneSlide]}>
            {/* Starts below the nav: this strip is the hit target for anything it
          covers, and over the nav it would swallow taps on the menu button. */}
            <EdgeSwipeStrip
              hidden={menuOpen}
              gesture={edgeSwipeClosed}
              style={[styles.edgeSwipe, { top: insets.top + navHeight }]}
            />
            {/* Full-bleed on both edges: the thread runs behind the status bar and
          down to the home indicator, and a CanvasCover covers each of those
          regions, so content fades out into the canvas colour at both ends
          rather than meeting a solid band. The dock carries the bottom inset
          itself. */}
            <SafeAreaView style={styles.paneInner} edges={[]}>
              <ScreenTopBar
                daemon={daemon}
                goals={goals}
                insets={insets}
                navHeight={navHeight}
                setNavHeight={setNavHeight}
                setMenuOpen={setMenuOpen}
                setNewChatOpen={setNewChatOpen}
                sessionTitle={sessionTitle}
                inThread={inThread}
                holdingRestore={holdingRestore}
                active={active}
                voiceAvailable={voice.available}
                onStartCall={() => voice.startCall(daemon.sessionId)}
              />

              {/* The one thing the keyboard moves: the thread and the dock ride up as a
          single transform, so the gap between them never changes and nothing
          re-lays out on the keyboard's clock. */}
              <Reanimated.View style={[styles.body, keyboard.pane]}>
                <PaneBody
                  daemon={daemon}
                  home={homeState}
                  inThread={inThread}
                  threadKey={threadKey}
                  scroller={scroller}
                  shownTurns={shownTurns}
                  holdingRestore={holdingRestore}
                  launching={launching}
                  launchTitle={launchTitle}
                  threadTop={threadTop}
                  threadBottom={threadBottom}
                  working={working}
                  indicatorTop={insets.top + navHeight}
                  indicatorBottom={dockHeight + stripsHeight}
                  setAtBottom={setAtBottom}
                  openThought={openThought}
                  retrySend={retrySend}
                  keyboard={keyboard}
                  active={active}
                  homeWaited={homeWaited}
                  reduceMotion={reduceMotion}
                  openSession={openSession}
                  goals={gg.goals}
                  openGoalsDrawer={openGoalsDrawer}
                />

                <PaneDock
                  styles={styles}
                  daemon={daemon}
                  composer={composer}
                  scroller={scroller}
                  atBottom={atBottom}
                  setAtBottom={setAtBottom}
                  jumpOpacity={jumpOpacity}
                  reduceMotion={reduceMotion}
                  dockHeight={dockHeight}
                  stripsHeight={stripsHeight}
                  setStripsHeight={setStripsHeight}
                  setDockHeights={setDockHeights}
                  typing={typing}
                  bottomInset={insets.bottom}
                  queuedHere={queuedHere}
                  cancelQueued={cancelQueued}
                  active={active}
                  openSessionId={openSessionId}
                  openCommands={openCommands}
                  openContext={openContext}
                  openChecklist={openChecklist}
                  stripsHere={stripsHere}
                  planHere={planHere}
                  selectors={composerSelectors}
                  send={send}
                  attachments={attachments}
                  openAttach={openAttach}
                  removeAttachment={removeAttachment}
                  dictation={dictation}
                />
              </Reanimated.View>

              {/* Outside the lifted pane: a sheet belongs to the screen's bottom edge,
          not to the composer, so it must not ride up with the keyboard. */}
              <PaneSheets
                sheets={sheetState}
                attach={attachState}
                daemon={daemon}
                goals={goals}
                pairing={pairing}
                onUnpair={onUnpair}
                pickCommand={pickCommand}
                projects={projects}
                startNewChat={startNewChat}
                carouselOpen={carouselOpen}
                carouselAgents={carouselAgents}
                activeId={activeId}
                closeCarousel={closeCarousel}
                mode={mode}
                newGoalOpen={newGoalOpen}
                newGoalPrefill={newGoalPrefill}
                answerPermission={answerPermission}
                send={send}
              />

              {/* While the drawer is open the pane itself is the way back: tapping
          anywhere on it closes, which matches the push metaphor better than a
          separate dimming layer would. */}
              <PaneCloser shown={menuOpen} gesture={edgeSwipeOpen} onClose={closeMenuWithTap} />
            </SafeAreaView>
          </Reanimated.View>

          <CallScreen
            call={voice.state}
            onHangUp={voice.hangUp}
            onMute={voice.setMuted}
            onSpeaker={voice.setSpeaker}
            onRetry={voice.retry}
          />
        </View>
      </AgentColorProvider>
    </ImageResolverProvider>
  );
}
