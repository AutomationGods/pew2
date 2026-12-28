/**
 * Reading an approval request, from wherever it reached this device.
 *
 * The same request arrives by two routes that look nothing alike: live, as a
 * `permission_request` session event while the socket is up, and on reconnect,
 * as the daemon's list of what the agent is *still* blocked on. Both end up in
 * front of the same sheet with the same buttons, so both are read here — the
 * alternative was two copies of the defaulting below, and a phone that came
 * back from a signal drop offering "Allow/Reject" for a request whose real
 * options were "Yes, and don't ask again".
 *
 * Expo-free so it can be tested directly.
 */
import type { PermissionRequest } from "./useDaemon";

/** The shape an agent sends, of which everything is optional in practice. */
interface PermissionParams {
  toolCall?: { title?: string; rawInput?: unknown };
  options?: { optionId: string; name: string }[];
}

/**
 * Fallback buttons, for an agent that asks without offering any.
 *
 * A sheet with no options is unanswerable, and an unanswerable sheet stops the
 * turn exactly as dead as no sheet at all.
 */
const DEFAULT_OPTIONS = [
  { optionId: "allow", name: "Allow" },
  { optionId: "reject", name: "Reject" },
];

/**
 * Characters that change how a request reads without being seen: controls,
 * zero-width, and the direction overrides that can show a command reversed.
 * Newline and tab stay, and so does the joiner emoji are built from.
 */
const HIDDEN =
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u061C\u200B\u200C\u200E\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;

const revealHidden = (text: string) =>
  text.replace(
    HIDDEN,
    (char) => `\u27E8U+${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}\u27E9`,
  );

/** What the tool will act on, in the names agents use for it. */
function subjectOf(rawInput: unknown): string | undefined {
  if (typeof rawInput !== "object" || rawInput === null) return undefined;
  const input = rawInput as Record<string, unknown>;
  for (const key of ["command", "file_path", "path", "url"]) {
    const value = input[key];
    if (typeof value === "string" && value.trim()) return value;
    if (Array.isArray(value) && value.length > 0 && value.every((part) => typeof part === "string"))
      return value.join(" ");
  }
  return undefined;
}

/** One open request, from its `requestId` and the agent's raw params. */
export function toPermissionRequest(requestId: string, params: unknown): PermissionRequest {
  const fields = (params ?? {}) as PermissionParams;
  const title = fields.toolCall?.title ?? "The agent needs your approval";
  const subject = subjectOf(fields.toolCall?.rawInput);
  return {
    requestId,
    title: revealHidden(title),
    ...(subject && !title.includes(subject) ? { detail: revealHidden(subject) } : {}),
    options:
      Array.isArray(fields.options) && fields.options.length > 0 ? fields.options : DEFAULT_OPTIONS,
  };
}

/** A live `permission_request` event payload, or undefined for any other event. */
export function readPermissionRequest(payload: unknown): PermissionRequest | undefined {
  const event = payload as { kind?: string; requestId?: unknown; params?: unknown } | undefined;
  if (event?.kind !== "permission_request" || typeof event.requestId !== "string") return undefined;
  return toPermissionRequest(event.requestId, event.params);
}

/**
 * The request to put on screen, from the daemon's catch-up list.
 *
 * The newest, because that is what live does: a second request arriving while
 * the first is up replaces it. Matching that here means a reconnect shows what
 * the phone would have been showing had it never dropped, rather than an older
 * request the screen had already moved past.
 *
 * Undefined for an absent field — an older daemon that does not send one — and
 * *only* for that. An empty array is a daemon that says nothing is pending,
 * which is a fact worth carrying: it is what dismisses a sheet the user
 * answered on the desktop while this phone was offline.
 */
export function pendingPermission(permissions: unknown): PermissionRequest | undefined | null {
  if (!Array.isArray(permissions)) return undefined;
  const open = permissions.filter(
    (entry): entry is { requestId: string; params?: unknown } =>
      typeof entry?.requestId === "string",
  );
  const last = open[open.length - 1];
  return last ? toPermissionRequest(last.requestId, last.params) : null;
}
