import { describe, expect, test } from "bun:test";
import {
  browseOptions,
  canAddHere,
  emptyMessage,
  entryIcon,
  entryLabel,
  entryTap,
  isListedFile,
  isSearching,
  lastSegment,
  MODE_TABS,
  showsSearch,
  visibleEntries,
  whereLabel,
} from "./folderPickerPolicy";
import type { WorkspaceEntry } from "./daemonTypes";

const folder = (name: string, repo = false): WorkspaceEntry => ({ path: `/w/${name}`, name, repo });
const file = (name: string): WorkspaceEntry => ({
  path: `/w/${name}`,
  name,
  repo: false,
  kind: "file",
});

describe("lastSegment", () => {
  test("takes the last name on either separator, else the path itself", () => {
    expect(lastSegment("/a/b/c")).toBe("c");
    expect(lastSegment("C:\\Users\\me\\proj\\")).toBe("proj");
    expect(lastSegment("/")).toBe("/");
  });
});

describe("MODE_TABS", () => {
  test("Folders then Files", () => {
    expect(MODE_TABS.map((t) => [t.mode, t.label, t.icon])).toEqual([
      ["folders", "Folders", "folder-outline"],
      ["files", "Files", "document-text-outline"],
    ]);
  });
});

describe("browseOptions", () => {
  test("files only when the computer lists them", () => {
    expect(browseOptions(true, "/w", undefined)).toEqual({ files: true });
    expect(browseOptions(false, "/w", undefined)).toEqual({});
  });
  test("the query only on the suggestions view, and only when non-blank", () => {
    expect(browseOptions(false, undefined, "pew")).toEqual({ query: "pew" });
    expect(browseOptions(true, undefined, "pew")).toEqual({ files: true, query: "pew" });
    expect(browseOptions(false, undefined, "   ")).toEqual({});
    expect(browseOptions(false, "/w", "pew")).toEqual({});
  });
});

describe("isSearching", () => {
  test("only at the top, in Folders, with text", () => {
    expect(isSearching(undefined, "folders", "x")).toBe(true);
    expect(isSearching(undefined, "folders", "  ")).toBe(false);
    expect(isSearching("/w", "folders", "x")).toBe(false);
    expect(isSearching(undefined, "files", "x")).toBe(false);
  });
});

describe("visibleEntries", () => {
  const entries = [folder("alpha"), file("notes.md"), folder("beta"), file("todo.txt")];
  const base = { entries, searching: false, query: "", allowFiles: true, mode: "folders" as const };
  test("Folders mode hides files when files are allowed, keeping order", () => {
    expect(visibleEntries(base).map((e) => e.name)).toEqual(["alpha", "beta"]);
  });
  test("files stay when files are not allowed", () => {
    expect(visibleEntries({ ...base, allowFiles: false }).map((e) => e.name)).toEqual([
      "alpha",
      "notes.md",
      "beta",
      "todo.txt",
    ]);
  });
  test("Files mode lists files first, otherwise in order", () => {
    expect(visibleEntries({ ...base, mode: "files" }).map((e) => e.name)).toEqual([
      "notes.md",
      "todo.txt",
      "alpha",
      "beta",
    ]);
  });
  test("searching narrows to matches", () => {
    expect(visibleEntries({ ...base, searching: true, query: "bet" }).map((e) => e.name)).toEqual([
      "beta",
    ]);
  });
  test("does not mutate the listing", () => {
    visibleEntries({ ...base, mode: "files" });
    expect(entries.map((e) => e.name)).toEqual(["alpha", "notes.md", "beta", "todo.txt"]);
  });
});

describe("isListedFile", () => {
  test("true only for a listed file", () => {
    const entries = [folder("alpha"), file("notes.md")];
    expect(isListedFile(entries, "/w/notes.md")).toBe(true);
    expect(isListedFile(entries, "/w/alpha")).toBe(false);
    expect(isListedFile(entries, "/elsewhere")).toBe(false);
    expect(isListedFile(undefined, "/w/notes.md")).toBe(false);
  });
});

describe("whereLabel", () => {
  test("the folder shown, else what the top means for the tab", () => {
    expect(whereLabel("/w/alpha", "folders")).toBe("alpha");
    expect(whereLabel("/w/alpha", "files")).toBe("alpha");
    expect(whereLabel(undefined, "files")).toBe("Open a folder for files");
    expect(whereLabel(undefined, "folders")).toBe("Suggested");
    expect(whereLabel("", "folders")).toBe("Suggested");
  });
});

describe("canAddHere", () => {
  test("inside an unchosen folder, in Folders mode", () => {
    expect(canAddHere("/w/a", [], "folders")).toBe(true);
    expect(canAddHere("/w/a", ["/w/a"], "folders")).toBe(false);
    expect(canAddHere("/w/a", [], "files")).toBe(false);
    expect(canAddHere(undefined, [], "folders")).toBe(false);
    expect(canAddHere("", [], "folders")).toBe(false);
  });
});

describe("emptyMessage", () => {
  const idle = { loading: false, refused: false, unsent: false };
  test("most pressing reason first", () => {
    expect(
      emptyMessage({
        browse: { ...idle, loading: true, refused: true },
        online: false,
        searching: true,
      }),
    ).toBe("Looking…");
    expect(
      emptyMessage({
        browse: { ...idle, unsent: true, refused: true },
        online: true,
        searching: true,
      }),
    ).toBe("Waiting for your computer…");
    expect(
      emptyMessage({ browse: { ...idle, refused: true }, online: false, searching: true }),
    ).toBe("Waiting for your computer…");
    expect(
      emptyMessage({ browse: { ...idle, refused: true }, online: true, searching: true }),
    ).toBe("Can't open that folder");
    expect(emptyMessage({ browse: idle, online: true, searching: true })).toBe("No projects match");
    expect(emptyMessage({ browse: idle, online: true, searching: false })).toBe("Nothing here");
    expect(emptyMessage({ browse: undefined, online: true, searching: false })).toBe(
      "Nothing here",
    );
  });
});

describe("entry rows", () => {
  test("a file is added on tap, a folder opened", () => {
    expect(entryTap(file("a"))).toBe("add");
    expect(entryTap(folder("b"))).toBe("open");
    expect(entryTap({ kind: "folder" })).toBe("open");
    expect(entryLabel(file("a"))).toBe("Add a");
    expect(entryLabel(folder("b"))).toBe("Open b");
  });
  test("icons: file, repository, plain folder", () => {
    expect(entryIcon(file("a"))).toBe("document-text-outline");
    expect(entryIcon(folder("b", true))).toBe("git-branch-outline");
    expect(entryIcon(folder("c"))).toBe("folder-outline");
  });
});

describe("showsSearch", () => {
  test("only at the top in Folders mode", () => {
    expect(showsSearch(undefined, "folders")).toBe(true);
    expect(showsSearch(undefined, "files")).toBe(false);
    expect(showsSearch("/w", "folders")).toBe(false);
  });
});
