/**
 * Which sheet, menu or overlay is open on the main screen, and the stable
 * handlers that open and close each. Split out of `Pew2Screen.tsx`; it holds
 * no effects, so moving it changed no ordering.
 */
import { useCallback, useState } from "react";
import { Keyboard } from "react-native";
import type { ComposerAnchor } from "./ui/Composer";

export function useSheetState(devSheet: string | undefined) {
  // `EXPO_PUBLIC_DEV_OPEN_DRAWER=1` (development only) starts with the drawer
  // open, so a simulator check can see it without a tap.
  const [menuOpen, setMenuOpen] = useState(
    () => __DEV__ && process.env.EXPO_PUBLIC_DEV_OPEN_DRAWER === "1",
  );
  const [connectionOpen, setConnectionOpen] = useState(() => devSheet === "connection");
  const [contextOpen, setContextOpen] = useState(() => devSheet === "context");
  const openContext = useCallback(() => {
    Keyboard.dismiss();
    setContextOpen(true);
  }, []);
  const closeContext = useCallback(() => setContextOpen(false), []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const openConnection = useCallback(() => {
    Keyboard.dismiss();
    setMenuOpen(false);
    setConnectionOpen(true);
  }, []);
  const closeConnection = useCallback(() => setConnectionOpen(false), []);
  // Which pill's menu is open, and where that pill sits, so the menu opens
  // under it instead of always at the gutter.
  const [picker, setPicker] = useState<"model" | "mode" | null>(() =>
    devSheet === "model" ? "model" : null,
  );
  const [commandsOpen, setCommandsOpen] = useState(() => devSheet === "commands");
  const [newChatOpen, setNewChatOpen] = useState(() => devSheet === "newchat");
  // The reasoning currently being read, if any. Held here rather than per turn
  // so the sheet lives outside the recycling list — a cell scrolled off screen
  // must not take the sheet down with it.
  const [thought, setThought] = useState<string | null>(() =>
    devSheet === "thought"
      ? "The chunk is there on reopen, so the daemon has it. The phone drops it.\n\nReplay and live stream overlap at the cursor. If the cursor moves first, the event at the cursor looks like a duplicate."
      : null,
  );

  const [pickerAnchor, setPickerAnchor] = useState<ComposerAnchor>();
  const openComposerPicker = useCallback((kind: "model" | "mode", anchor: ComposerAnchor) => {
    setPickerAnchor(anchor);
    setPicker(kind);
  }, []);

  const closeNewChat = useCallback(() => setNewChatOpen(false), []);

  // Stable identities: `ContextBar` is memoized so it does not re-render on
  // every keystroke of the draft, which a fresh handler each render would undo.
  const openCommands = useCallback(() => setCommandsOpen(true), []);
  const closeCommands = useCallback(() => setCommandsOpen(false), []);

  // Stable across renders: the transcript's cells memo on this callback, and a
  // fresh identity per render would re-render every turn on every chunk.
  const openThought = useCallback((text: string) => {
    Keyboard.dismiss();
    setThought(text);
  }, []);
  const closeThought = useCallback(() => setThought(null), []);

  const openGoalsDrawer = useCallback(() => setMenuOpen(true), []);

  const closePicker = useCallback(() => setPicker(null), []);

  return {
    menuOpen,
    setMenuOpen,
    connectionOpen,
    setConnectionOpen,
    contextOpen,
    setContextOpen,
    openContext,
    closeContext,
    closeMenu,
    openConnection,
    closeConnection,
    picker,
    setPicker,
    commandsOpen,
    setCommandsOpen,
    newChatOpen,
    setNewChatOpen,
    thought,
    setThought,
    pickerAnchor,
    openComposerPicker,
    closeNewChat,
    openCommands,
    closeCommands,
    openThought,
    closeThought,
    openGoalsDrawer,
    closePicker,
  };
}
