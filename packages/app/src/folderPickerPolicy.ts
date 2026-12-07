/**
 * Pure decisions behind the goal folder picker (`ui/FolderPicker.tsx`), kept
 * free of React Native so `bun test` can load them.
 */
import { searchWorkspaces } from "@pew2/protocol";
import type { WorkspaceBrowse, WorkspaceEntry } from "./daemonTypes";

export type PickerMode = "folders" | "files";

/** The last name in a path, for labels: `/a/b/c` reads as `c`. */
export function lastSegment(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/** The two tabs shown when files are allowed, in order. */
export const MODE_TABS = [
  { mode: "folders", label: "Folders", icon: "folder-outline" },
  { mode: "files", label: "Files", icon: "document-text-outline" },
] as const;

/**
 * Options for a listing: files when the computer lists them, and the search
 * text only on the suggestions view (no path) and only when it says something.
 */
export function browseOptions(
  desktopFiles: boolean,
  path: string | undefined,
  query: string | undefined,
): { files?: boolean; query?: string } {
  return {
    ...(desktopFiles ? { files: true } : {}),
    ...(path === undefined && query?.trim() ? { query } : {}),
  };
}

/** Searching all projects: on the suggestions view, in Folders, with text typed. */
export function isSearching(here: string | undefined, mode: PickerMode, query: string): boolean {
  return here === undefined && mode === "folders" && query.trim().length > 0;
}

/** The search box shows on the suggestions view in Folders mode. */
export function showsSearch(here: string | undefined, mode: PickerMode): boolean {
  return here === undefined && mode === "folders";
}

/**
 * The rows to list: narrowed by the search when searching, files hidden unless
 * they are allowed and the Files tab is open, and files first in Files mode.
 */
export function visibleEntries(input: {
  entries: readonly WorkspaceEntry[];
  searching: boolean;
  query: string;
  allowFiles: boolean;
  mode: PickerMode;
}): WorkspaceEntry[] {
  const { mode, allowFiles } = input;
  const base = input.searching ? searchWorkspaces(input.entries, input.query) : [...input.entries];
  const shown = base.filter((entry) => !allowFiles || mode === "files" || entry.kind !== "file");
  if (mode !== "files") return shown;
  return shown.sort((a, b) => Number(b.kind === "file") - Number(a.kind === "file"));
}

/** Whether a chosen path is a file the current listing knows about. */
export function isListedFile(
  entries: readonly WorkspaceEntry[] | undefined,
  path: string,
): boolean {
  return entries?.some((entry) => entry.path === path && entry.kind === "file") === true;
}

/** The caption beside "up": the folder shown, or what the empty top means. */
export function whereLabel(here: string | undefined, mode: PickerMode): string {
  if (here) return lastSegment(here);
  return mode === "files" ? "Open a folder for files" : "Suggested";
}

/** "+ Add folder" shows inside a folder not yet chosen, in Folders mode. */
export function canAddHere(
  here: string | undefined,
  chosen: readonly string[],
  mode: PickerMode,
): here is string {
  return Boolean(here) && !chosen.includes(here as string) && mode === "folders";
}

/** Why the list is empty, most pressing reason first. */
export function emptyMessage(input: {
  browse: Pick<WorkspaceBrowse, "loading" | "refused" | "unsent"> | undefined;
  online: boolean;
  searching: boolean;
}): string {
  const { browse } = input;
  if (browse?.loading) return "Looking…";
  if (browse?.unsent || !input.online) return "Waiting for your computer…";
  if (browse?.refused) return "Can't open that folder";
  return input.searching ? "No projects match" : "Nothing here";
}

/** A file row is chosen on tap; a folder row is opened. */
export function entryTap(entry: Pick<WorkspaceEntry, "kind">): "add" | "open" {
  return entry.kind === "file" ? "add" : "open";
}

export function entryIcon(
  entry: Pick<WorkspaceEntry, "kind" | "repo">,
): "document-text-outline" | "git-branch-outline" | "folder-outline" {
  if (entry.kind === "file") return "document-text-outline";
  return entry.repo ? "git-branch-outline" : "folder-outline";
}

export function entryLabel(entry: Pick<WorkspaceEntry, "kind" | "name">): string {
  return `${entryTap(entry) === "add" ? "Add" : "Open"} ${entry.name}`;
}
