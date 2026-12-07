/**
 * Choose desktop folders for a goal's context, through the same `workspaces`
 * browse the new-chat sheet uses: suggestions first, tap to descend, "Add"
 * to take the folder being shown. Chosen folders list above with an ×.
 */
import { Dissolve } from "./motion/Dissolve";
import { memo, useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { StageScroll } from "./stage/StageScroll";
import Ionicons from "@expo/vector-icons/Ionicons";
import Reanimated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useReducedMotion } from "./useReducedMotion";
import { Led } from "./stage/Led";
import { StageButton } from "./stage/StageButton";
import { useAgentColor } from "./stage/agentColor";
import { SPRING, withAlpha } from "../motion";
import { theme } from "../theme";
import { haptics } from "./haptics";
import type { WorkspaceBrowse } from "../useDaemon";
import type { WorkspaceEntry } from "../daemonTypes";
import {
  browseOptions,
  canAddHere,
  emptyMessage,
  entryIcon,
  entryLabel,
  entryTap,
  isListedFile,
  isSearching,
  showsSearch,
  lastSegment,
  MODE_TABS,
  visibleEntries,
  whereLabel,
  type PickerMode,
} from "../folderPickerPolicy";
import { usePalette } from "./appearance";
import { themedStyles, type Palette } from "../palette";

interface FolderPickerProps {
  chosen: readonly string[];
  onChange: (folders: string[]) => void;
  browse?: WorkspaceBrowse;
  onBrowse: (path?: string, options?: { files?: boolean; query?: string }) => void;
  /** Also list files: they can be chosen like folders but never opened. */
  allowFiles?: boolean;
  /** Connected to the computer; a listing that could not be sent is retried when this turns true. */
  online?: boolean;
  /** The caller shows what's chosen itself (the goal screens' chips): skip the list here. */
  hideChosen?: boolean;
  /**
   * With `allowFiles`: the Files tab picks from *this phone* (via the system
   * file picker) instead of browsing the computer's disk, where a file is hard
   * to find from a phone. Called when the user taps it.
   */
  onPickPhoneFiles?: () => void;
}

/** A pause in typing before the computer is asked to search. */
const SEARCH_DEBOUNCE_MS = 250;

type Styles = ReturnType<typeof makeStyles>;

/**
 * The listing and its search: typing narrows what is on screen at once, and
 * after a pause asks the computer to search every project.
 */
function useFolderBrowse({
  browseTo,
  desktopFiles,
  browse,
  online,
}: {
  browseTo: FolderPickerProps["onBrowse"];
  desktopFiles: boolean;
  browse: WorkspaceBrowse | undefined;
  online: boolean;
}) {
  const onBrowse = useCallback(
    (path?: string, query?: string) => browseTo(path, browseOptions(desktopFiles, path, query)),
    [browseTo, desktopFiles],
  );
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSearched(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);
  // Open on the suggestions view (or the search), and ask again if that ask
  // could not be sent (the screen opened before the connection did): `unsent`
  // flips back to false the moment a request does go out, so this runs once per gap.
  useEffect(() => onBrowse(undefined, searched), [onBrowse, searched]);
  const unsent = browse?.unsent === true;
  useEffect(() => {
    if (!unsent || !online) return;
    onBrowse(browse?.path, searched);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retry on reconnect only
  }, [online]);
  return { onBrowse, query, setQuery };
}

/** The highlight that slides between the two tabs, on a spring. */
function useModeThumb(mode: PickerMode, reduce: boolean) {
  const modesWidth = useSharedValue(0);
  const slot = useSharedValue(0);
  useEffect(() => {
    const to = mode === "files" ? 1 : 0;
    slot.value = reduce ? to : withSpring(to, SPRING.settle);
  }, [mode, reduce, slot]);
  const thumbStyle = useAnimatedStyle(() => {
    // Two equal tabs inside the box's padding (theme.space(1) a side, a
    // theme.space(1) gap between them).
    const pad = 4;
    const w = Math.max(0, (modesWidth.value - pad * 3) / 2);
    return { width: w, transform: [{ translateX: pad + slot.value * (w + pad) }] };
  });
  return { modesWidth, thumbStyle };
}

/** The chosen paths above the browser, each with an × to drop it. */
function ChosenList({
  chosen,
  onChange,
  entries,
  styles,
  palette,
}: {
  chosen: readonly string[];
  onChange: (folders: string[]) => void;
  entries: readonly WorkspaceEntry[] | undefined;
  styles: Styles;
  palette: Palette;
}) {
  return chosen.map((path) => (
    <Dissolve key={path}>
      <View style={styles.chosen}>
        <Ionicons
          name={isListedFile(entries, path) ? "document-text" : "folder"}
          size={14}
          color={palette.color.accent}
        />
        <Text style={styles.chosenText} numberOfLines={1}>
          {path}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${lastSegment(path)}`}
          hitSlop={12}
          onPress={() => onChange(chosen.filter((entry) => entry !== path))}
        >
          <Ionicons name="close" size={14} color={palette.color.textDim} />
        </Pressable>
      </View>
    </Dissolve>
  ));
}

/** The Folders | Files toggle, shown only when files are allowed. */
function ModeTabs({
  mode,
  setMode,
  agent,
  modesWidth,
  thumbStyle,
  styles,
  palette,
}: {
  mode: PickerMode;
  setMode: (mode: PickerMode) => void;
  agent: string;
  modesWidth: ReturnType<typeof useModeThumb>["modesWidth"];
  thumbStyle: ReturnType<typeof useModeThumb>["thumbStyle"];
  styles: Styles;
  palette: Palette;
}) {
  return (
    <View
      style={styles.modes}
      accessibilityRole="tablist"
      onLayout={(e) => {
        modesWidth.value = e.nativeEvent.layout.width;
      }}
    >
      {/* One highlight that slides between the two tabs, on a spring,
          instead of the selected one simply switching colour. */}
      <Reanimated.View
        style={[
          styles.modeThumb,
          { borderColor: agent, backgroundColor: withAlpha(agent, 0.1) },
          thumbStyle,
        ]}
        pointerEvents="none"
      />
      {MODE_TABS.map((tab) => {
        const selected = mode === tab.mode;
        return (
          <Pressable
            key={tab.mode}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              if (selected) return;
              haptics.select();
              setMode(tab.mode);
            }}
            style={styles.mode}
          >
            <Ionicons name={tab.icon} size={13} color={selected ? agent : palette.color.textDim} />
            <Led tone={selected ? "agent" : "dim"}>{tab.label}</Led>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Files mode with a phone picker: choose files from this phone instead. */
function PhonePanel({
  onPickPhoneFiles,
  agent,
  reduce,
  styles,
  palette,
}: {
  onPickPhoneFiles: () => void;
  agent: string;
  reduce: boolean;
  styles: Styles;
  palette: Palette;
}) {
  return (
    <Reanimated.View
      key="phone"
      style={styles.phone}
      entering={reduce ? undefined : FadeIn.duration(200)}
    >
      <Ionicons name="phone-portrait-outline" size={26} color={agent} />
      <Led tone="dim">From this phone</Led>
      <StageButton
        kind="secondary"
        compact
        style={styles.phoneBtn}
        label="Choose files"
        icon={<Ionicons name="document-attach-outline" size={15} color={palette.color.text} />}
        onPress={onPickPhoneFiles}
      />
    </Reanimated.View>
  );
}

/** Up, where we are, and "+ Add folder" for the folder shown. */
function BrowseBar({
  browse,
  chosen,
  mode,
  onBrowse,
  add,
  styles,
  palette,
}: {
  browse: WorkspaceBrowse | undefined;
  chosen: readonly string[];
  mode: PickerMode;
  onBrowse: (path?: string) => void;
  add: (path: string) => void;
  styles: Styles;
  palette: Palette;
}) {
  const here = browse?.path;
  const parent = browse?.parent;
  return (
    <View style={styles.bar}>
      {parent !== undefined ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Up one folder"
          hitSlop={10}
          onPress={() => onBrowse(parent)}
        >
          <Ionicons name="arrow-up" size={16} color={palette.color.textDim} />
        </Pressable>
      ) : null}
      <View style={styles.where}>
        <Led tone="dim">{whereLabel(here, mode)}</Led>
      </View>
      {canAddHere(here, chosen, mode) ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add this folder"
          onPress={() => add(here)}
          hitSlop={10}
        >
          <Led>+ Add folder</Led>
        </Pressable>
      ) : null}
    </View>
  );
}

function SearchBox({
  query,
  setQuery,
  styles,
  palette,
}: {
  query: string;
  setQuery: (query: string) => void;
  styles: Styles;
  palette: Palette;
}) {
  return (
    <View style={styles.search}>
      <Ionicons name="search-outline" size={14} color={palette.color.textDim} />
      <TextInput
        style={styles.searchInput}
        value={query}
        onChangeText={setQuery}
        placeholder="Search all projects"
        placeholderTextColor={palette.composer.placeholder}
        accessibilityLabel="Search all projects"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        maxLength={200}
      />
    </View>
  );
}

/** One listed folder or file: tap the name to open (or choose a file), + to choose. */
function EntryRow({
  entry,
  first,
  isChosen,
  onBrowse,
  add,
  agent,
  styles,
  palette,
}: {
  entry: WorkspaceEntry;
  first: boolean;
  isChosen: boolean;
  onBrowse: (path?: string) => void;
  add: (path: string) => void;
  agent: string;
  styles: Styles;
  palette: Palette;
}) {
  return (
    <View style={[styles.entry, !first && styles.entryRule]}>
      <Pressable
        style={styles.entryMain}
        accessibilityRole="button"
        accessibilityLabel={entryLabel(entry)}
        // A file is never browsed into: tapping it chooses it instead.
        onPress={() => (entryTap(entry) === "add" ? add(entry.path) : onBrowse(entry.path))}
      >
        <Ionicons name={entryIcon(entry)} size={15} color={palette.color.textDim} />
        <Text style={styles.entryName} numberOfLines={1}>
          {entry.name}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Add ${entry.name}`}
        hitSlop={10}
        disabled={isChosen}
        onPress={() => add(entry.path)}
      >
        <Ionicons
          name={isChosen ? "checkmark-circle" : "add-circle-outline"}
          size={20}
          color={isChosen ? agent : palette.color.textDim}
        />
      </Pressable>
    </View>
  );
}

/** The scrolling list of folders and files, or why it is empty. */
function EntryList({
  entries,
  mode,
  chosen,
  emptyText,
  onBrowse,
  add,
  agent,
  reduce,
  styles,
  palette,
}: {
  entries: readonly WorkspaceEntry[];
  mode: PickerMode;
  chosen: readonly string[];
  emptyText: string;
  onBrowse: (path?: string) => void;
  add: (path: string) => void;
  agent: string;
  reduce: boolean;
  styles: Styles;
  palette: Palette;
}) {
  return (
    <StageScroll
      rail="inside"
      style={styles.list}
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
    >
      {/* Keyed by mode: switching tabs dissolves the old list out and the
          new one in, rather than swapping rows in place. */}
      <Reanimated.View
        key={mode}
        entering={reduce ? undefined : FadeIn.duration(200)}
        exiting={reduce ? undefined : FadeOut.duration(120)}
      >
        {entries.map((entry, i) => (
          <EntryRow
            key={entry.path}
            entry={entry}
            first={i === 0}
            isChosen={chosen.includes(entry.path)}
            onBrowse={onBrowse}
            add={add}
            agent={agent}
            styles={styles}
            palette={palette}
          />
        ))}
      </Reanimated.View>
      {entries.length === 0 && (
        <Led tone="dim" style={styles.empty}>
          {emptyText}
        </Led>
      )}
    </StageScroll>
  );
}

function FolderPickerView({
  chosen,
  onChange,
  browse,
  onBrowse: browseTo,
  online = true,
  allowFiles = false,
  hideChosen = false,
  onPickPhoneFiles,
}: FolderPickerProps) {
  const palette = usePalette();
  const styles = makeStyles(palette);
  // Phone files replace browsing the computer for files: the computer listing
  // is then folders only.
  const desktopFiles = allowFiles && !onPickPhoneFiles;
  const { onBrowse, query, setQuery } = useFolderBrowse({ browseTo, desktopFiles, browse, online });
  const here = browse?.path;
  // With files allowed, a Folders | Files toggle at the top of the box. Files
  // only exist inside a folder, so Files mode lists them first and keeps the
  // folders below as the way to find more; Folders mode hides files.
  const [mode, setMode] = useState<PickerMode>("folders");
  const agent = useAgentColor();
  const reduce = useReducedMotion();
  const { modesWidth, thumbStyle } = useModeThumb(mode, reduce);
  const searching = isSearching(here, mode, query);
  const entries = visibleEntries({
    entries: browse?.entries ?? [],
    searching,
    query,
    allowFiles,
    mode,
  });
  const add = (path: string) => {
    if (chosen.includes(path)) return;
    haptics.tap();
    onChange([...chosen, path]);
  };
  const phone = mode === "files" ? onPickPhoneFiles : undefined;

  return (
    <View style={styles.host}>
      {!hideChosen && (
        <ChosenList
          chosen={chosen}
          onChange={onChange}
          entries={browse?.entries}
          styles={styles}
          palette={palette}
        />
      )}
      <View style={styles.browser}>
        {allowFiles && (
          <ModeTabs
            mode={mode}
            setMode={setMode}
            agent={agent}
            modesWidth={modesWidth}
            thumbStyle={thumbStyle}
            styles={styles}
            palette={palette}
          />
        )}
        {phone ? (
          <PhonePanel
            onPickPhoneFiles={phone}
            agent={agent}
            reduce={reduce}
            styles={styles}
            palette={palette}
          />
        ) : (
          <>
            <BrowseBar
              browse={browse}
              chosen={chosen}
              mode={mode}
              onBrowse={onBrowse}
              add={add}
              styles={styles}
              palette={palette}
            />
            {showsSearch(here, mode) && (
              <SearchBox query={query} setQuery={setQuery} styles={styles} palette={palette} />
            )}
            <EntryList
              entries={entries}
              mode={mode}
              chosen={chosen}
              emptyText={emptyMessage({ browse, online, searching })}
              onBrowse={onBrowse}
              add={add}
              agent={agent}
              reduce={reduce}
              styles={styles}
              palette={palette}
            />
          </>
        )}
      </View>
    </View>
  );
}

const makeStyles = themedStyles((p: Palette) =>
  StyleSheet.create({
    host: { gap: theme.space(2) },
    chosen: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.space(2),
      paddingHorizontal: theme.space(1),
    },
    chosenText: { flex: 1, color: p.color.text, fontSize: theme.font.small },
    // Stage: a dashed box on the strip colour, like the other pickers' panels.
    browser: {
      ...p.outline,
      borderRadius: theme.radius.lg,
      backgroundColor: p.stage.strip,
      overflow: "hidden",
    },
    bar: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.space(2),
      paddingHorizontal: theme.space(3),
      paddingVertical: theme.space(2),
    },
    where: { flex: 1, minWidth: 0 },
    search: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.space(2),
      marginHorizontal: theme.space(3),
      marginBottom: theme.space(2),
      paddingHorizontal: theme.space(2),
      borderRadius: theme.radius.sm,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: p.stage.dash,
    },
    searchInput: {
      flex: 1,
      minHeight: theme.size.touch,
      color: p.color.text,
      fontSize: theme.font.body,
    },
    modes: {
      flexDirection: "row",
      gap: theme.space(1),
      padding: theme.space(1),
    },
    mode: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: theme.space(1.5),
      height: 34,
      borderRadius: theme.radius.sm,
    },
    modeThumb: {
      position: "absolute",
      top: 4,
      bottom: 4,
      left: 0,
      borderRadius: theme.radius.md,
      borderWidth: 1,
    },
    list: { maxHeight: 200 },
    entry: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: theme.space(3),
      minHeight: theme.size.touch,
    },
    entryRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.stage.dash },
    entryMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: theme.space(2) },
    entryName: { flex: 1, color: p.color.text, fontSize: theme.font.body },
    empty: { padding: theme.space(3) },
    phone: {
      alignItems: "center",
      gap: theme.space(2),
      paddingVertical: theme.space(6),
      paddingHorizontal: theme.space(4),
    },
    phoneBtn: { alignSelf: "stretch", marginTop: theme.space(2) },
  }),
);

export const FolderPicker = memo(FolderPickerView);
