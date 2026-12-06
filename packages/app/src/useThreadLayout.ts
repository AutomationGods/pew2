/**
 * Where the transcript sits on screen: the measured nav, strip and dock
 * heights, the insets derived from them, and which thread is mounted. Called
 * where this state used to be declared in `Pew2Screen.tsx`, so hook order holds.
 */
import { useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { theme } from "./theme";
import { dockHeightFor, type DockHeights } from "./dockHeight";
import { threadTopFor } from "./screenPolicy";
import type { ChatThreadRef } from "./ui/ChatThread";
import { useKeyboardLift } from "./ui/useKeyboardLift";

export function useThreadLayout(typing: boolean) {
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
  // Drives the scroll-to-latest control.
  const [atBottom, setAtBottom] = useState(true);

  // Where the reading area begins and ends: under the nav, and above the
  // composer. Both fall back to the resting height of the thing they clear,
  // because `onLayout` only reports after the first paint — and a zero here is
  // a first message rendered hard against the composer, corrected a frame later.
  const threadTop = threadTopFor(insets.top, navHeight, theme.space(12), theme.space(2));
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

  return {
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
  };
}
