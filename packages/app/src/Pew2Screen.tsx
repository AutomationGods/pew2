/**
 * The main screen: drawer, conversation, home greeting, composer and every
 * sheet, as states of one surface. `App.tsx` mounts it once paired.
 */
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Reanimated from "react-native-reanimated";
import { StatusBar } from "expo-status-bar";
import { theme } from "./theme";
import { makeStyles as makeAppStyles } from "./appStyles";
import type { Provider } from "./useDaemon";
import { currentTool } from "./activity";
import { dockHeightFor, type DockHeights } from "./dockHeight";
import { setOpenConversation } from "./ui/notifier";
import { CallScreen } from "./ui/CallScreen";
import type { ComposerDockHandle } from "./ui/ComposerDock";
import type { ChatThreadRef } from "./ui/ChatThread";
import { ImageResolverProvider } from "./ui/ChatImage";
import { useAttachments } from "./ui/useAttachments";
import { GOALS_PROVIDER_ID } from "./goalsAgent";
import { startingConversation } from "./pendingSession";

import { applyCommand, type SlashCommand } from "./slashCommands";
import { haptics } from "./ui/haptics";
import { projectsForProvider, projectSourceKey } from "./projects";
import { AgentColorProvider } from "./ui/stage/agentColor";
import { usePalette } from "./ui/appearance";
import { pewInk } from "./pew/palette";
import { summarise, valueName } from "./ui/ConfigPicker";
import { useReducedMotion } from "./ui/useReducedMotion";
import { useKeyboardLift, useTypingState } from "./ui/useKeyboardLift";
import { useDrawer } from "./ui/useDrawer";
import { useAgentFeedback } from "./ui/useAgentFeedback";
import { useGoalControls } from "./useGoalControls";
import { useDevOpenSession, useDevSheetCycle } from "./devHarness";
import { useLiveDaemon } from "./useLiveDaemon";
import { PaneSheets } from "./ui/PaneSheets";
import { PaneDock } from "./ui/PaneDock";
import { DrawerLayer } from "./ui/DrawerLayer";
import { useHomeState } from "./useHomeState";
import { useSendFlow } from "./useSendFlow";
import { useSheetState } from "./useSheetState";
import { PaneBody } from "./ui/PaneBody";
import type { Pairing } from "./pairing";
import { ScreenTopBar } from "./ui/ScreenTopBar";
import type { ComposerAnchor, ComposerSelector } from "./ui/Composer";

/** Longest Pew's "Reopening" waits for the full transcript before showing what it has. */
const RESTORE_HOLD_MS = 2500;
const NO_TURNS: never[] = [];

export function Pew2({ pairing, onUnpair }: { pairing: Pairing; onUnpair: () => void }) {
  const palette = usePalette();
  const styles = makeAppStyles(palette);
  const { daemon, voice, choice, setChoice, drawerRows } = useLiveDaemon(pairing);

  // The rest of the hook's actions, pulled out for the same reason as
  // `resumeDaemon` above: `daemon` is a fresh object every render (it spreads
  // state over actions), while each function on it is stable. Naming them here
  // lets every callback below depend on exactly what it calls, instead of on an
  // identity that changes on every streamed chunk — which would rebuild the
  // memoised dock and transcript cells for each token that arrives.
  const {
    answer: answerDaemon, leave: leaveDaemon, openSession: openDaemonSession, prompt: promptDaemon,
    selectProject: selectDaemonProject, start: startDaemon,
  } = daemon;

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
  const devSheet = __DEV__ ? process.env.EXPO_PUBLIC_DEV_SHEET : undefined;
  const attachState = useAttachments(devSheet);
  const {
    attachments, setAttachments, attachmentsRef, setAttachOpen, openAttach, removeAttachment,
  } = attachState;
  const sheetState = useSheetState(devSheet);
  const {
    menuOpen, setMenuOpen, setConnectionOpen, setContextOpen, openContext, closeMenu,
    openConnection, setPicker, setCommandsOpen, setNewChatOpen, setThought, openComposerPicker,
    openCommands, openThought, openGoalsDrawer,
  } = sheetState;
  // The draft lives inside the dock, not here.
  //
  // Holding it at the root meant every keystroke re-rendered the entire app,
  // and the composer's own growth animation then had to share the JS thread
  // with that work — which is what made the box lag the caret on every wrapped
  // line. This handle is how the root still reaches text it no longer owns.
  const composer = useRef<ComposerDockHandle>(null);
  const { typing, typingRef } = useTypingState();
  // Measured so the thread's top inset always matches the real nav height.
  const [navHeight, setNavHeight] = useState(0);
  // The control strip and queue strip ride on top of the composer inside the
  // dock overlay, so the thread has to clear them as well as the composer —
  // measured, like the composer, rather than guessed.
  const [stripsHeight, setStripsHeight] = useState(0);
  // The thread's bottom inset and frosted zone track the dock's measured height.
  //
  // Two heights, not one, because the dock is a different size while you type:
  // the context row is not in it. Measuring a single height meant every keyboard
  // open paid a round trip — the row unmounts, the platform lays the dock out,
  // `onLayout` reports, React re-renders, and only then does the transcript take
  // up the new inset. The keyboard itself is already up by then, so the thread
  // visibly re-seated a few frames after it, which is the lag.
  //
  // Keyed by that state, the second open onwards is instant: the height for the
  // state being entered is already known, so it lands in the same commit as
  // `typing` rather than after a measurement.
  const [dockHeights, setDockHeights] = useState<DockHeights>({ typing: 0, resting: 0 });
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardLift(insets.bottom);
  const scroller = useRef<ChatThreadRef>(null);
  // Identifies the conversation on screen for remount purposes. Every other way
  // of changing conversations empties the transcript first, which unmounts the
  // list on its own; only picking one drawer entry while another is open swaps
  // the turns in place.
  const [threadKey, setThreadKey] = useState("new");
  // A reopened conversation arrives from the computer in batches. Showing the
  // first batch and then re-laying the list as the rest landed read as the
  // chat rendering, vanishing and rendering again, so Pew's "Reopening" stays
  // up until the last batch is in and the transcript appears once. A very
  // long one (still loading after the hold) shows what it has instead of
  // making you wait.
  const [restoreHold, setRestoreHold] = useState(false);
  // Drives the scroll-to-latest control below.
  const [atBottom, setAtBottom] = useState(true);
  const jumpOpacity = useRef(new Animated.Value(0)).current;

  const reduceMotion = useReducedMotion();

  // The agent on screen. Before an explicit choice this is the one used last on
  // this device, resolved by the hook, so re-opening the app lands where the
  // user left off instead of on whichever manifest sorts first.
  // A named id that no longer exists — an agent uninstalled since it was
  // remembered — must not leave the composer pointing at nothing, so the first
  // available agent still backs it up.

  const active: Provider | undefined =
    daemon.providers.find((p) => p.id === daemon.effectiveProviderId) ??
    daemon.providers.find((p) => p.available);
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

  // A goal just launched from the New goal sheet opens straight into its
  // conversation, empty and "Starting" until the kickoff turn arrives. Before
  // this the screen fell back to home for that moment, with the agent's recent
  // chats as cards under a thumb that had just let go of Ken: one stray tap
  // opened some other conversation instead of the goal.
  // A conversation started with no message is the same case: open and empty
  // from the tap, "Starting" until the agent is up, then a ready composer.
  const startingRow = startingConversation(daemon.startingSessionId, daemon.sessionId, daemonSessions);
  const launchTitle = launchingGoal ?? (startingRow && !daemon.sessionId ? startingRow.title : undefined);
  const launching = launchTitle !== undefined && daemon.turns.length === 0 && !daemon.restoreTarget;
  const inThread = daemon.turns.length > 0 || launching || startingRow !== undefined;
  const sessionTitle = daemon.restoreTarget?.title
    ?? (launching ? launchTitle : startingRow?.title)
    ?? daemonSessions.find((session) => session.id === (daemon.sessionId ?? threadKey))?.title
    ?? "New conversation";

  // Where the reading area begins and ends: under the nav, and above the
  // composer. Both fall back to the resting height of the thing they clear,
  // because `onLayout` only reports after the first paint — and a zero here is
  // a first message rendered hard against the composer, corrected a frame later.
  const threadTop = insets.top + (navHeight || theme.space(12)) + theme.space(2);
  // Mirrors `styles.dock`: the composer at rest, plus that view's own padding.
  const restingDockHeight =
    theme.size.composerResting + theme.space(2) + (insets.bottom + theme.space(2));
  // The height for the state on screen now. Falls back to the other state's
  // measurement before this one has ever been measured — which is only the very
  // first keyboard open of a launch — and to the analytic resting height before
  // either has. Both are closer than a zero, which would put the last message
  // hard against the composer for a frame.
  const dockHeight = dockHeightFor(dockHeights, typing, restingDockHeight);
  const threadBottom = dockHeight + stripsHeight + theme.space(2);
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
  const newest = daemon.turns[daemon.turns.length - 1];
  const answering = newest?.role === "agent" && newest.text.trim().length > 0;
  const running = currentTool(daemon.activity) !== undefined;
  const working = daemon.busy && !daemon.loadingSession && (running || !answering);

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
  }, [threadKey, inThread]);

  // Model, permission mode and thinking level are whatever this agent
  // advertised; pew2 keeps no model list of its own. Mode gets its own pill:
  // folding it into the model pill would hide whichever one lost.
  const { model, mode: modeOption, level } = summarise(daemon.configOptions);
  // Never let one selector drive two pills.
  const mode = modeOption && modeOption.id !== model?.id ? modeOption : undefined;

  useAgentFeedback(daemon.busy, daemon.turns, daemon.permission);

  const { paneSlide, edgeSwipeClosed, edgeSwipeOpen, drawerSwipe } = useDrawer({ menuOpen, setMenuOpen, reduceMotion });

  useEffect(() => {
    const animation = Animated.timing(jumpOpacity, {
      toValue: atBottom ? 0 : 1,
      duration: reduceMotion ? 0 : theme.motion.fast,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [atBottom, reduceMotion, jumpOpacity]);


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
    [openDaemonSession, setMenuOpen],
  );

  // Deferred until the conversation the banner named is in the list: a banner
  // can launch the app cold, before the daemon has said what sessions exist,
  // and addressing an unknown id is a no-op that would silently lose it.
  useEffect(() => {
    if (!choice) return;
    if (!daemonSessions.some((session) => session.id === choice.sessionId)) return;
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
  }, [choice, daemonSessions, promptDaemon, openSession, setChoice]);

  const {
    dictation, send, retrySend, newGoalOpen, setNewGoalOpen, newGoalPrefill, setNewGoalPrefill,
  } = useSendFlow({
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
        if (cwd && activeId) selectDaemonProject(activeId, cwd);
        leaveDaemon();
      });
    },
    [activeId, selectDaemonProject, leaveDaemon, setMenuOpen, setNewChatOpen],
  );
  useDevOpenSession({ rows: drawerRows, activeId, openSession, startNewChat, setNewChatOpen });

  // The drawer only ever offers this beside a named project, so it always has
  // a path to hand — no undefined branch to fall back on here.
  const newConversation = startNewChat;

  const pickCommand = useCallback((command: SlashCommand) => {
    // Placed in the composer rather than sent: a command may still want an
    // argument, and even one that does not should be reviewed before running.
    composer.current?.setDraft(applyCommand(command));
    setCommandsOpen(false);
    // Straight back to typing, caret after the trailing space. Deferred past
    // this commit because the sheet still holds focus during it, and focusing
    // a field the system is about to blur does nothing.
    requestAnimationFrame(() => composer.current?.focus());
  }, [setCommandsOpen]);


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
    gg, refreshGoals, openSessionId, queuedHere, shownTurns, cancelQueued, planHere, stripsHere,
    openChecklist, ggAgent, autopilotOffered, autopilotOn, autopilotReviewing, toggleAutopilot,
    openGoal, deleteGoal, openNewGoal,
  } = goals;
  // Goals are reachable from any agent: the drawer's peek and the home chip.
  // "All" switches the drawer to GG Goals' full list, staying open.
  const selectProvider = daemon.select;
  const showAllGoals = useCallback(() => selectProvider(GOALS_PROVIDER_ID), [selectProvider]);
  // Goals change at the desk too: whenever the drawer opens with them on
  // show, ask again (the last-known list paints meanwhile).
  const hasGgCoder = daemon.hasGgCoder;
  const online = daemon.status === "online";
  useEffect(() => {
    if (menuOpen && hasGgCoder && online) refreshGoals();
  }, [menuOpen, hasGgCoder, online, refreshGoals]);
  const restoring = Boolean(daemon.restoreTarget) && daemon.loadingSession;
  useEffect(() => {
    if (!restoring) {
      setRestoreHold(false);
      return;
    }
    setRestoreHold(true);
    const t = setTimeout(() => setRestoreHold(false), RESTORE_HOLD_MS);
    return () => clearTimeout(t);
  }, [restoring]);
  const holdingRestore = restoring && restoreHold;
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
  const composerSelectors = useMemo<ComposerSelector[]>(() => [
    ...(model ? [{ id: "model", value: "Model", label: `Model: ${valueName(model) ?? "Not reported"}${level ? `, ${valueName(level)}` : ""}`, onPress: (anchor: ComposerAnchor) => openComposerPicker("model", anchor) }] : []),
    ...(mode && !ggAgent ? [{ id: "mode", value: valueName(mode) ?? mode.name, label: `${mode.name}: ${valueName(mode) ?? "Not reported"}`, onPress: (anchor: ComposerAnchor) => openComposerPicker("mode", anchor) }] : []),
    ...(autopilotOffered
      ? [{
          id: "autopilot",
          value: autopilotReviewing ? "Reviewing…" : "Autopilot",
          label: autopilotReviewing ? "Autopilot, Ken is reviewing" : "Autopilot",
          toggle: { on: autopilotOn },
          onPress: toggleAutopilot,
        }]
      : []),
  ], [model, mode, level, ggAgent, autopilotOffered, autopilotOn, autopilotReviewing, toggleAutopilot, openComposerPicker]);

  const answerPermission = useCallback(
    (requestId: string, optionId: string, deny: boolean) => {
      if (deny) haptics.warned();
      else haptics.sent();
      answerDaemon(requestId, optionId);
    },
    [answerDaemon],
  );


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
      <StatusBar style={palette.scheme === "light" ? "dark" : "light"} />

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
      {!menuOpen && (
        <GestureDetector gesture={edgeSwipeClosed}>
          <View style={[styles.edgeSwipe, { top: insets.top + navHeight }]} />
        </GestureDetector>
      )}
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
          turns={holdingRestore ? NO_TURNS : shownTurns}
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
          openChecklist={stripsHere.checklist ? openChecklist : undefined}
          planMode={stripsHere.plan && planHere?.planMode === true}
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
      {menuOpen && (
        // The gesture lives on this wrapper rather than the Pressable, so a drag
        // and a tap stay two separate things: the detector claims the touch once
        // it moves horizontally, and the Pressable keeps everything else.
        <GestureDetector gesture={edgeSwipeOpen}>
          <View style={StyleSheet.absoluteFill}>
            <Pressable
              style={StyleSheet.absoluteFill}
              accessibilityRole="button"
              accessibilityLabel="Close menu"
              onPress={() => {
                haptics.tap();
                setMenuOpen(false);
              }}
            />
          </View>
        </GestureDetector>
      )}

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
