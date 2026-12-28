/**
 * The main screen's nav: menu, title, the goal controls or new-conversation
 * button, the ticker and a goal's crew, over the frosted cover for its zone.
 */
import type { Dispatch, SetStateAction } from "react";
import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { EdgeInsets } from "react-native-safe-area-context";
import { makeStyles as makeAppStyles } from "../appStyles";
import type { useDaemon } from "../useDaemon";
import type { useGoalControls } from "../useGoalControls";
import { CircleButton } from "./controls";
import { DotGlyph } from "./stage/DotGlyph";
import { Ticker } from "./Ticker";
import { CrewRow } from "./CrewRow";
import { CanvasCover } from "./CanvasCover";
import { usePalette } from "./appearance";
import { theme } from "../theme";
import {
  callLabel,
  crewState,
  goalToggle,
  isOffline,
  navAction,
  showsTicker,
  STATUS_DOT,
  tickerNeeds,
} from "../topBarPolicy";

type Daemon = ReturnType<typeof useDaemon>;
type Goals = ReturnType<typeof useGoalControls>;
type Styles = ReturnType<typeof makeAppStyles>;
type Palette = ReturnType<typeof usePalette>;

/** The menu button, with the connection state as a dot on it. */
function MenuButton({
  daemon,
  width,
  setMenuOpen,
  styles,
  palette,
}: {
  daemon: Daemon;
  /** The other side's width, so the title stays centred on the screen. */
  width: number;
  setMenuOpen: Dispatch<SetStateAction<boolean>>;
  styles: Styles;
  palette: Palette;
}) {
  const dot = STATUS_DOT[daemon.status];
  return (
    <View style={[styles.navSide, { width }]}>
      <CircleButton label={`Open menu. Daemon ${daemon.status}.`} onPress={() => setMenuOpen(true)}>
        <DotGlyph name="menu" size={16} />
      </CircleButton>
      {/* Connection state as a dot on the menu button: always visible, but
          it never competes with the model name for space. */}
      {dot && <View style={[styles.statusDot, { backgroundColor: palette.color[dot] }]} />}
    </View>
  );
}

/**
 * A goal is one long conversation, so there is no "new conversation" here:
 * its two controls take the spot instead of a card over the thread.
 */
function GoalControls({ goals }: { goals: Goals }) {
  const { goalPaused, goalId, resumeGoal, pauseGoal, openGoalSettings } = goals;
  const toggle = goalToggle(goalPaused);
  const onToggle = toggle.action === "resume" ? resumeGoal : pauseGoal;
  return (
    <>
      <CircleButton label={toggle.label} disabled={!goalId} onPress={onToggle}>
        <DotGlyph name={toggle.glyph} size={14} />
      </CircleButton>
      <CircleButton label="Goal settings" disabled={!goalId} onPress={openGoalSettings}>
        <DotGlyph name="gear" size={16} />
      </CircleButton>
    </>
  );
}

/**
 * Asks where, rather than starting one immediately: the old behaviour always
 * landed wherever the agent happened to be, which is the wrong project as
 * often as the right one and was unfixable from the phone.
 */
function NewChatButton({ setNewChatOpen }: { setNewChatOpen: Dispatch<SetStateAction<boolean>> }) {
  return (
    <CircleButton label="New conversation" onPress={() => setNewChatOpen(true)}>
      <DotGlyph name="compose" size={16} />
    </CircleButton>
  );
}

/** Live voice: talk to pew2 about this conversation, or everything. */
function CallButton({
  daemon,
  onStartCall,
  palette,
}: {
  daemon: Daemon;
  onStartCall: () => void;
  palette: Palette;
}) {
  return (
    <CircleButton
      label={callLabel(daemon.sessionId)}
      disabled={daemon.status !== "online"}
      onPress={onStartCall}
    >
      <Ionicons name="call-outline" size={17} color={palette.color.glyph} />
    </CircleButton>
  );
}

/** The controls to the right of the title. */
function NavActions({
  daemon,
  goals,
  inThread,
  setNewChatOpen,
  openConnection,
  voiceAvailable,
  onStartCall,
  width,
  styles,
  palette,
}: {
  daemon: Daemon;
  goals: Goals;
  inThread: boolean;
  openConnection: () => void;
  width: number;
  setNewChatOpen: Dispatch<SetStateAction<boolean>>;
  voiceAvailable: boolean;
  onStartCall: () => void;
  styles: Styles;
  palette: Palette;
}) {
  const action = navAction(goals.inGoal, inThread);
  return (
    <View style={[styles.navSide, styles.navActions, { width }]}>
      {action === "goal" && <GoalControls goals={goals} />}
      {action === "new" && <NewChatButton setNewChatOpen={setNewChatOpen} />}
      {action === "settings" && (
        <CircleButton label="Settings" onPress={openConnection}>
          <DotGlyph name="gear" size={16} />
        </CircleButton>
      )}
      {voiceAvailable && <CallButton daemon={daemon} onStartCall={onStartCall} palette={palette} />}
    </View>
  );
}

/**
 * The ticker under the title. Not while a chat is reopening: that screen is
 * Pew alone, centred, and the ticker fades in with the messages once loaded.
 */
function TickerLine({
  daemon,
  goals,
  inThread,
  holdingRestore,
}: {
  daemon: Daemon;
  goals: Goals;
  inThread: boolean;
  holdingRestore: boolean;
}) {
  const shown = showsTicker({
    inThread,
    restoring: Boolean(daemon.restoreTarget),
    loadingSession: daemon.loadingSession,
    turnCount: daemon.turns.length,
    holdingRestore,
  });
  if (!shown) return null;
  return (
    <Ticker
      working={daemon.busy && !daemon.loadingSession}
      activity={daemon.activity}
      needs={tickerNeeds(daemon.permission, Boolean(goals.askHere))}
      offline={isOffline(daemon.status, daemon.unreachable)}
      project={daemon.workspace?.folder}
      changes={daemon.workspace?.uncommitted}
      say={goals.kenSays?.text}
    />
  );
}

/**
 * A goal's crew: one slidable row of its workers under the ticker, each its
 * own Pew in its role colour. Inside the measured overlay, so the thread
 * starts below it.
 */
function CrewLine({ daemon, goals }: { daemon: Daemon; goals: Goals }) {
  const state = crewState(goals.inGoal, goals.goalState, Boolean(daemon.restoreTarget));
  if (!state) return null;
  return <CrewRow workers={state.workers} />;
}

export function ScreenTopBar({
  daemon,
  goals,
  insets,
  navHeight,
  setNavHeight,
  setMenuOpen,
  setNewChatOpen,
  openConnection,
  sessionTitle,
  inThread,
  holdingRestore,
  voiceAvailable,
  onStartCall,
}: {
  daemon: Daemon;
  goals: Goals;
  insets: EdgeInsets;
  navHeight: number;
  setNavHeight: Dispatch<SetStateAction<number>>;
  setMenuOpen: Dispatch<SetStateAction<boolean>>;
  setNewChatOpen: Dispatch<SetStateAction<boolean>>;
  openConnection: () => void;
  sessionTitle: string;
  inThread: boolean;
  holdingRestore: boolean;
  /** Live voice is usable on this phone: show the call button. */
  voiceAvailable: boolean;
  onStartCall: () => void;
}) {
  const palette = usePalette();
  const styles = makeAppStyles(palette);
  const buttons = (goals.inGoal ? 2 : 1) + (voiceAvailable ? 1 : 0);
  const side = theme.size.control * buttons + theme.space(1) * (buttons - 1);
  const onHome = !inThread && !daemon.restoreTarget;
  return (
    <>
      {/* Absolute over the thread: messages scroll beneath the nav and fade
          out under the CanvasCover instead of hitting a panel edge, so the
          conversation keeps the full screen height. */}
      <View
        style={[styles.topBarOverlay, { top: insets.top }]}
        onLayout={(e) => setNavHeight(e.nativeEvent.layout.height)}
      >
        <View style={styles.topBar}>
          <MenuButton
            daemon={daemon}
            width={side}
            setMenuOpen={setMenuOpen}
            styles={styles}
            palette={palette}
          />
          {/* Home's headline is its title. */}
          {onHome ? (
            <View style={styles.navGap} />
          ) : (
            <Text
              style={styles.sessionTitle}
              numberOfLines={1}
              ellipsizeMode="tail"
              accessibilityRole="header"
              accessibilityLabel={sessionTitle}
            >
              {sessionTitle}
            </Text>
          )}
          <NavActions
            daemon={daemon}
            goals={goals}
            inThread={inThread}
            setNewChatOpen={setNewChatOpen}
            openConnection={openConnection}
            width={side}
            voiceAvailable={voiceAvailable}
            onStartCall={onStartCall}
            styles={styles}
            palette={palette}
          />
        </View>
        <TickerLine
          daemon={daemon}
          goals={goals}
          inThread={inThread}
          holdingRestore={holdingRestore}
        />
        <CrewLine daemon={daemon} goals={goals} />
      </View>

      {/* Frosted cover for the nav zone only — it ends exactly at the nav's
          bottom edge and touches nothing below it. pointerEvents-none, so it
          never swallows a tap on a message or a pill. */}
      {navHeight > 0 && (
        <CanvasCover
          // From the very top edge to the nav's bottom edge. No tail.
          height={insets.top + navHeight}
          style={styles.navFade}
        />
      )}
    </>
  );
}
