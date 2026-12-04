/**
 * Every sheet and overlay the main screen can raise over its pane. Drawn
 * outside the lifted pane: a sheet belongs to the screen's bottom edge, not to
 * the composer, so it must not ride up with the keyboard.
 */
import type { ComponentProps } from "react";
import type { useDaemon } from "../useDaemon";
import type { useGoalControls } from "../useGoalControls";
import type { Pairing } from "../pairing";
import type { useSheetState } from "../useSheetState";
import type { useAttachments } from "./useAttachments";
import type { ConfigOption } from "../daemonTypes";
import type { SlashCommand } from "../slashCommands";
import { ContextDetailsSheet } from "./ContextDetailsSheet";
import { ConnectionSheet } from "./ConnectionSheet";
import { CommandSheet } from "./CommandSheet";
import { NewChatSheet } from "./NewChatSheet";
import { AttachmentSheet } from "./AttachmentSheet";
import { ThoughtSheet } from "./ThoughtSheet";
import { AgentCarousel } from "./AgentCarousel";
import { ConfigPicker } from "./ConfigPicker";
import { GoalSheets } from "./GoalSheets";

interface Props {
  sheets: ReturnType<typeof useSheetState>;
  attach: ReturnType<typeof useAttachments>;
  daemon: ReturnType<typeof useDaemon>;
  goals: ReturnType<typeof useGoalControls>;
  pairing: Pairing;
  onUnpair: () => void;
  pickCommand: (command: SlashCommand) => void;
  projects: ComponentProps<typeof NewChatSheet>["projects"];
  startNewChat: (cwd?: string) => void;
  carouselOpen: boolean;
  carouselAgents: ComponentProps<typeof AgentCarousel>["agents"];
  activeId: string | undefined;
  closeCarousel: () => void;
  mode: ConfigOption | undefined;
  newGoalOpen: boolean;
  newGoalPrefill: string | undefined;
  answerPermission: (requestId: string, optionId: string, deny: boolean) => void;
  send: (text: string) => boolean;
}

export function PaneSheets({
  sheets,
  attach,
  daemon,
  goals,
  pairing,
  onUnpair,
  pickCommand,
  projects,
  startNewChat,
  carouselOpen,
  carouselAgents,
  activeId,
  closeCarousel,
  mode,
  newGoalOpen,
  newGoalPrefill,
  answerPermission,
  send,
}: Props) {
  const {
    contextOpen,
    closeContext,
    connectionOpen,
    closeConnection,
    commandsOpen,
    closeCommands,
  } = sheets;
  const { newChatOpen, closeNewChat, thought, closeThought, picker, pickerAnchor, closePicker } =
    sheets;
  const { attachOpen, pickAttachment, closeAttach } = attach;
  return (
    <>
      <ContextDetailsSheet
        visible={contextOpen}
        workspace={daemon.workspace}
        usage={daemon.usage}
        inConversation={daemon.sessionId !== undefined}
        onClose={closeContext}
      />
      <ConnectionSheet
        visible={connectionOpen}
        machineLabel={daemon.machineName ?? "Your computer"}
        machineRemote={pairing.remote}
        status={daemon.status}
        update={daemon.update}
        onClose={closeConnection}
        onUnpair={onUnpair}
      />
      <CommandSheet
        visible={commandsOpen}
        commands={daemon.commands}
        onSelect={pickCommand}
        onClose={closeCommands}
      />

      <NewChatSheet
        visible={newChatOpen}
        currentFolder={daemon.workspace?.folder}
        currentCwd={daemon.workspace?.cwd}
        projects={projects}
        onStart={startNewChat}
        onClose={closeNewChat}
        browse={daemon.browse}
        onBrowse={daemon.browseWorkspaces}
        onCreate={daemon.canCreateWorkspace ? daemon.createWorkspace : undefined}
        createState={daemon.createProject}
        onCreateReset={daemon.clearCreateWorkspace}
      />

      <AttachmentSheet visible={attachOpen} onSelect={pickAttachment} onClose={closeAttach} />

      <ThoughtSheet visible={thought !== null} text={thought ?? ""} onClose={closeThought} />
      {carouselOpen && carouselAgents.length > 0 && (
        <AgentCarousel
          agents={carouselAgents}
          currentId={activeId}
          onSelect={daemon.select}
          onClose={closeCarousel}
          arriveSmiling
        />
      )}

      {/* One picker, pointed at whichever pill opened it. The mode selector is
          excluded from the model menu so each pill owns exactly one list. */}
      <ConfigPicker
        visible={picker !== null}
        onClose={closePicker}
        anchorX={pickerAnchor?.x}
        anchorY={pickerAnchor?.y}
        options={
          picker === "mode"
            ? mode
              ? [mode]
              : []
            : daemon.configOptions.filter((option) => option.id !== mode?.id)
        }
        onSelect={daemon.setConfig}
      />

      <GoalSheets
        daemon={daemon}
        goals={goals}
        newGoalOpen={newGoalOpen}
        newGoalPrefill={newGoalPrefill}
        answerPermission={answerPermission}
        send={send}
      />
    </>
  );
}
