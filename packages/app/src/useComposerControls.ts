/**
 * What the composer's pills and the approval sheet act on: the agent's model,
 * mode and thinking level, Autopilot, and answering a permission request.
 */
import { useCallback, useMemo } from "react";
import type { useDaemon } from "./useDaemon";
import type { useGoalControls } from "./useGoalControls";
import type { ComposerAnchor } from "./ui/Composer";
import { summarise } from "./ui/ConfigPicker";
import { haptics } from "./ui/haptics";
import { composerSelectors as buildSelectors, distinctMode } from "./screenPolicy";

type Daemon = ReturnType<typeof useDaemon>;
type Goals = ReturnType<typeof useGoalControls>;

/** Answers an approval, confirmed physically: a warning buzz for a denial. */
function answerWithFeedback(
  answer: (requestId: string, optionId: string) => void,
  requestId: string,
  optionId: string,
  deny: boolean,
) {
  if (deny) haptics.warned();
  else haptics.sent();
  answer(requestId, optionId);
}

export function useComposerControls({
  daemon,
  goals,
  openComposerPicker,
}: {
  daemon: Daemon;
  goals: Goals;
  openComposerPicker: (kind: "model" | "mode", anchor: ComposerAnchor) => void;
}) {
  // Model, permission mode and thinking level are whatever this agent
  // advertised; pew2 keeps no model list of its own. Mode gets its own pill:
  // folding it into the model pill would hide whichever one lost.
  const { model, mode: modeOption, level } = summarise(daemon.configOptions);
  // Never let one selector drive two pills.
  const mode = distinctMode(model, modeOption);
  const { ggAgent, autopilotOffered, autopilotOn, autopilotReviewing, toggleAutopilot } = goals;

  const composerSelectors = useMemo(
    () =>
      buildSelectors({
        model,
        mode,
        level,
        ggAgent,
        autopilotOffered,
        autopilotOn,
        autopilotReviewing,
        toggleAutopilot,
        openPicker: openComposerPicker,
      }),
    [
      model,
      mode,
      level,
      ggAgent,
      autopilotOffered,
      autopilotOn,
      autopilotReviewing,
      toggleAutopilot,
      openComposerPicker,
    ],
  );

  const answerDaemon = daemon.answer;
  const answerPermission = useCallback(
    (requestId: string, optionId: string, deny: boolean) =>
      answerWithFeedback(answerDaemon, requestId, optionId, deny),
    [answerDaemon],
  );

  return { mode, composerSelectors, answerPermission };
}
