/**
 * The drawer beneath the conversation pane: history, projects and the goals
 * list or peek, revealed when the pane slides right.
 */
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import type { useDaemon } from "../useDaemon";
import type { useGoalControls } from "../useGoalControls";
import { isGoalsProvider } from "../goalsAgent";
import { Sidebar } from "./Sidebar";

type SidebarProps = ComponentProps<typeof Sidebar>;
type Goals = ReturnType<typeof useGoalControls>;

interface Props {
  gesture: ComponentProps<typeof GestureDetector>["gesture"];
  open: boolean;
  daemon: ReturnType<typeof useDaemon>;
  rows: SidebarProps["sessions"];
  activeId: string | undefined;
  openSession: (id: string) => void;
  newConversation: SidebarProps["onNewConversation"];
  projects: SidebarProps["projects"];
  selectedProjectPath: string | undefined;
  selectProject: (path?: string) => void;
  reduceMotion: boolean;
  remote: SidebarProps["machineRemote"];
  openConnection: () => void;
  closeMenu: () => void;
  gg: Goals["gg"];
  refreshGoals: Goals["refreshGoals"];
  openGoal: Goals["openGoal"];
  deleteGoal: Goals["deleteGoal"];
  openNewGoal: Goals["openNewGoal"];
  showAllGoals: () => void;
}

export function DrawerLayer({
  gesture,
  open,
  daemon,
  rows,
  activeId,
  openSession,
  newConversation,
  projects,
  selectedProjectPath,
  selectProject,
  reduceMotion,
  remote,
  openConnection,
  closeMenu,
  gg,
  refreshGoals,
  openGoal,
  deleteGoal,
  openNewGoal,
  showAllGoals,
}: Props) {
  const goalList = {
    list: gg.goals,
    loading: gg.goalsLoading,
    error: gg.goalsError,
    onRefresh: refreshGoals,
    onOpen: openGoal,
    onDelete: deleteGoal,
    onNew: openNewGoal,
  };
  // GG Goals shows the full list; every other agent shows a peek with "All".
  const onGoals = isGoalsProvider(activeId);
  return (
    <GestureDetector gesture={gesture}>
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <Sidebar
          open={open}
          providers={daemon.providers}
          sessions={rows}
          activeProviderId={activeId}
          activeSessionId={daemon.sessionId}
          // Selecting an app refilters the history in place. The drawer stays
          // open so you can pick a conversation from that app straight after —
          // closing here would make choosing an app cost two trips.
          onSelectProvider={daemon.select}
          onOpenSession={openSession}
          onNewConversation={newConversation}
          // Which project the history is narrowed to, and where the next
          // conversation will open.
          projects={projects}
          selectedProjectPath={selectedProjectPath}
          onSelectProject={selectProject}
          historyLoading={daemon.loadingSessions}
          reduceMotion={reduceMotion}
          machineLabel={daemon.machineName ?? "Your computer"}
          machineRemote={remote}
          connectionStatus={daemon.status}
          update={daemon.update}
          onOpenConnection={openConnection}
          onClose={closeMenu}
          goals={onGoals && daemon.hasGgCoder ? goalList : undefined}
          goalsPeek={
            !onGoals && daemon.hasGgCoder ? { ...goalList, onAll: showAllGoals } : undefined
          }
        />
      </View>
    </GestureDetector>
  );
}

type Gesture = ComponentProps<typeof GestureDetector>["gesture"];

/**
 * The left-edge strip that drags the drawer open. Starts below the nav: it is
 * the hit target for anything it covers, and over the nav it would swallow
 * taps on the menu button.
 */
export function EdgeSwipeStrip({
  hidden,
  gesture,
  style,
}: {
  hidden: boolean;
  gesture: Gesture;
  style: StyleProp<ViewStyle>;
}) {
  if (hidden) return null;
  return (
    <GestureDetector gesture={gesture}>
      <View style={style} />
    </GestureDetector>
  );
}

/**
 * While the drawer is open the pane itself is the way back: tapping anywhere
 * on it closes, which matches the push metaphor better than a dimming layer.
 */
export function PaneCloser({
  shown,
  gesture,
  onClose,
}: {
  shown: boolean;
  gesture: Gesture;
  onClose: () => void;
}) {
  if (!shown) return null;
  // The gesture lives on this wrapper rather than the Pressable, so a drag
  // and a tap stay two separate things: the detector claims the touch once
  // it moves horizontally, and the Pressable keeps everything else.
  return (
    <GestureDetector gesture={gesture}>
      <View style={StyleSheet.absoluteFill}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Close menu"
          onPress={onClose}
        />
      </View>
    </GestureDetector>
  );
}
