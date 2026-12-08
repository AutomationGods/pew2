/**
 * Starting an agent process for `connectProvider`: spawn, record and reap the
 * child, stop its whole process group, and keep the tail of what it printed so
 * a failed start can say why.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { DETACH_CHILDREN, registerChild, terminateChild, unregisterChild } from "../children.js";
import { launchSpec } from "./launch.js";
import type { ConnectOptions } from "./connect-types.js";

export interface SpawnedAgent {
  child: ChildProcessWithoutNullStreams;
  /**
   * SIGTERM to the whole group, SIGKILL to whatever ignored it.
   *
   * @param graceMs Time between the two. Zero for a process already known to be
   * wedged, where the request is a formality.
   */
  stop: (graceMs?: number) => void;
  /** Re-points the exit listener, so a reused process reports to its current session. */
  setExitHandler: (handler: ConnectOptions["onExit"]) => void;
  /** How the agent was started, and whatever it said before failing. */
  failureContext: () => string;
}

export async function spawnAgent(
  provider: ConnectOptions["provider"],
  cwd: string,
  options: Pick<ConnectOptions, "onExit" | "onStderr">,
): Promise<SpawnedAgent> {
  // Never with a faked platform: this one actually spawns, so simulating
  // Windows here would try to run cmd.exe on a Mac.
  const launch = launchSpec(provider.command, provider.args, {
    ...process.env,
    PEW2_FAKE_PLATFORM: undefined,
  });

  const child = spawn(launch.command, launch.args, {
    cwd,
    // Set only on the Windows batch-shim path, where the command line was
    // escaped by hand above. Letting Node re-quote it would undo that.
    windowsVerbatimArguments: launch.windowsVerbatimArguments,
    // ACP mandates stdout carry only protocol messages, so logs go to stderr.
    stdio: ["pipe", "pipe", "pipe"],
    env: process.env,
    // Its own process group, so `kill` can address the whole tree. Five bundled
    // providers run through `npx`: signalling only the process we spawned kills
    // the launcher and reparents the real agent to pid 1, where it runs until
    // the machine reboots. Detaching also stops a terminal's Ctrl-C reaching
    // agents directly — the daemon's own handler closes them in order instead.
    // Never on Windows, where the same flag means "outlive the parent".
    detached: DETACH_CHILDREN,
  }) as ChildProcessWithoutNullStreams;

  // A missing executable surfaces asynchronously as an 'error' event. Without a
  // listener Node treats it as unhandled and takes the whole daemon down, so one
  // uninstalled provider would kill every other session. Convert it to a
  // rejection of this call instead.
  const spawned = new Promise<void>((resolve, reject) => {
    child.once("spawn", resolve);
    child.once("error", (error: NodeJS.ErrnoException) => {
      reject(
        error.code === "ENOENT"
          ? new Error(
              `'${provider.command}' was not found on PATH. Install it, or point the manifest at an absolute path.`,
            )
          : error,
      );
    });
  });
  await spawned;

  // Recorded so that a daemon which dies without running a handler — SIGKILL,
  // OOM, panic — can still be cleaned up after, by the next one to start.
  const pid = child.pid;
  if (pid !== undefined) {
    void registerChild({
      pid,
      providerId: provider.manifest.id,
      fallbackCommand: [provider.command, ...provider.args].join(" "),
    });
  }

  // The exit listener is re-pointed on `adopt`, so a reused process reports
  // its death to the session currently living on it, not the first one.
  let exitHandler = options.onExit;
  let exited = false;
  child.on("exit", (code, signal) => {
    exited = true;
    if (pid !== undefined) void unregisterChild(pid);
    exitHandler?.(code, signal);
  });

  const stop = (graceMs?: number) => {
    if (exited || pid === undefined) return;
    terminateChild(pid, () => exited, graceMs);
  };

  // Always read stderr, even with no `onStderr` listener. An agent that fails to
  // hand shake explains itself there and nowhere else — `npm error ENOENT` from a
  // corrupt npx cache, or a login prompt — and without it the only thing to
  // report is that nothing happened. Also drains the pipe: a child that fills
  // its stderr buffer with nobody reading blocks forever, which is itself a way
  // to hang the handshake.
  const stderrTail: string[] = [];
  {
    let buffer = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        options.onStderr?.(line);
        // Bounded: a chatty agent must not accumulate its whole log here.
        stderrTail.push(line);
        if (stderrTail.length > 12) stderrTail.shift();
      }
    });
  }

  // Both start failures are otherwise unattributable: "ACP connection closed"
  // does not say which agent, what was run, or why it died.
  const failureContext = () => {
    const invocation = `It was started with: ${provider.command} ${provider.args.join(" ")}`;
    return stderrTail.length > 0 ? `${invocation}\n${stderrTail.join("\n")}` : invocation;
  };

  return {
    child,
    stop,
    setExitHandler: (handler) => {
      exitHandler = handler;
    },
    failureContext,
  };
}
