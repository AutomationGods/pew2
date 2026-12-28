/**
 * Home: the board once there are chats, or Pew with a greeting (or the reason
 * there is none) before then.
 */
import { useEffect, useState } from "react";
import { Keyboard, Pressable } from "react-native";
import Reanimated, { FadeIn } from "react-native-reanimated";
import { makeStyles as makeAppStyles } from "../appStyles";
import type { Provider, useDaemon } from "../useDaemon";
import type { useHomeState } from "../useHomeState";
import type { useKeyboardLift } from "./useKeyboardLift";
import { HomeBoard } from "./HomeBoard";
import { HomeGreeting } from "./HomeGreeting";
import { StageButton } from "./stage/StageButton";
import { goalsEntryLabel } from "../goalsAgent";
import { isEmptyBoard } from "../homeBoard";
import { usePalette } from "./appearance";
import { theme } from "../theme";

export function HomeView({
  daemon,
  home,
  keyboard,
  active,
  homeWaited,
  reduceMotion,
  top,
  bottom,
  openSession,
  goalsEntry,
}: {
  daemon: ReturnType<typeof useDaemon>;
  home: ReturnType<typeof useHomeState>;
  keyboard: ReturnType<typeof useKeyboardLift>;
  active: Provider | undefined;
  homeWaited: boolean;
  reduceMotion: boolean;
  /** The nav's bottom edge and the dock's top one: the board scrolls behind both. */
  top: number;
  bottom: number;
  openSession: (id: string) => void;
  /** GG Coder is on the computer: a way into goals from any agent's home. `running` undefined = list not in yet. */
  goalsEntry?: { running: number | undefined; onPress: () => void };
}) {
  const palette = usePalette();
  const styles = makeAppStyles(palette);
  const online = daemon.status === "online" && !daemon.unreachable;
  /* A refusal the daemon explained outranks the connecting state: reconnecting
     cannot fix a rotated key or a version mismatch, so "Connecting" would loop
     forever while telling the one person who can act nothing at all.

     Then the quieter version of the same failure. A pairing the machine
     rejects below the socket (401 from the daemon, 409 from a relay room with
     no machine in it) sends no frame to explain itself, so retrying continues
     in the background while the words stop pretending it is nearly there.

     Deliberately not a checklist. By far the commonest reason this shows is
     that the phone has no signal and the machine is fine, so instructions to
     go and inspect it are wrong advice most of the times they are read. What
     can be done from here is keep typing, which the composer now says. */
  const trouble = daemon.fatal ?? (daemon.unreachable ? "Can't reach your machine." : undefined);
  const connecting = daemon.status !== "online" ? "Connecting to your machine..." : undefined;
  // Why the composer has nothing to talk to: the list not in yet, or no agent
  // chosen in `pew2 setup`.
  const noAgent = active
    ? undefined
    : daemon.providers.length === 0
      ? "Getting the list of agents..."
      : "No agents are turned on. Run pew2 setup on your computer to choose some.";
  // A dropped socket is usually back in a moment, and swapping the headline for
  // it each time makes home jump.
  const [offlineAwhile, setOfflineAwhile] = useState(false);
  useEffect(() => {
    if (online) return;
    const timer = setTimeout(() => setOfflineAwhile(true), 2000);
    return () => {
      clearTimeout(timer);
      setOfflineAwhile(false);
    };
  }, [online]);
  const goals = goalsEntry && {
    label: goalsEntryLabel(goalsEntry.running),
    onPress: goalsEntry.onPress,
  };

  if (!isEmptyBoard(home.board)) {
    return (
      <Reanimated.View
        style={styles.greetingLift}
        entering={reduceMotion ? undefined : FadeIn.duration(260)}
      >
        <HomeBoard
          board={home.board}
          notice={
            trouble ??
            (connecting
              ? offlineAwhile
                ? connecting
                : undefined
              : homeWaited
                ? noAgent
                : undefined)
          }
          online={online}
          top={top}
          bottom={bottom}
          onOpen={openSession}
          onAnswer={home.answerFromHome}
          goals={goals}
        />
      </Reanimated.View>
    );
  }
  return (
    // Cancels half the pane's lift, so the greeting settles in the middle of
    // the shrunken screen instead of riding the composer all the way up.
    <Reanimated.View style={[styles.greetingLift, keyboard.centred]}>
      {/* Tapping the empty state dismisses the keyboard, which collapses the
          composer. Without this the only way out of the expanded state is the
          keyboard's own dismiss control. */}
      <Pressable
        style={styles.greeting}
        accessibilityRole="button"
        accessibilityLabel="Dismiss keyboard"
        onPress={Keyboard.dismiss}
      >
        {/* After a short wait, and then all at once: the machine's chats land a
            moment after launch, and a greeting shown before them would flash
            and be replaced by the board. */}
        {homeWaited && (
          <Reanimated.View entering={reduceMotion ? undefined : FadeIn.duration(260)}>
            <HomeGreeting
              typing={keyboard.progress}
              color={active?.color}
              busy={daemon.busy}
              online={online}
              failed={Boolean(daemon.fatal)}
              status={home.homeStatus}
              onPressPew={active ? home.openCarousel : undefined}
              smiling={home.pewSmiling}
              text={trouble ?? connecting ?? noAgent ?? home.greeting}
            />
          </Reanimated.View>
        )}
        {homeWaited && goals && (
          <StageButton
            compact
            kind="secondary"
            feel="select"
            label={goals.label}
            accessibilityHint="Opens the drawer with your goals"
            onPress={goals.onPress}
            style={{ alignSelf: "center", marginTop: theme.space(4) }}
          />
        )}
      </Pressable>
    </Reanimated.View>
  );
}
