/**
 * Home once there are chats: one headline, the chat waiting on you as the only
 * raised card, then what is running and what is done. Which chat goes where is
 * decided in `homeBoard.ts`; this only draws it.
 */
import { memo, type ReactNode } from "react";
import { Keyboard, ScrollView, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { headlineFace, theme } from "../theme";
import { lastActiveLabel } from "../ggState";
import {
  homeHeadline,
  progressLabel,
  waitingLine,
  type HomeBoard as Board,
  type WaitingChat,
} from "../homeBoard";
import { themedStyles, type Palette } from "../palette";
import { usePalette } from "./appearance";
import { ApprovalActions } from "./ApprovalActions";
import { ProgressRing } from "./ProgressRing";
import { PressScale } from "./stage/PressScale";

interface Props {
  board: Board;
  /** Replaces the headline while the computer can't be reached. */
  notice?: string;
  online: boolean;
  top: number;
  bottom: number;
  onOpen: (id: string) => void;
  onAnswer: (sessionId: string, requestId: string, optionId: string, deny: boolean) => void;
  /** GG Coder's goals, when this computer has them. */
  goals?: { label: string; onPress: () => void };
}

function WaitingCard({
  chat,
  online,
  onOpen,
  onAnswer,
}: { chat: WaitingChat } & Pick<Props, "online" | "onOpen" | "onAnswer">) {
  const palette = usePalette();
  const styles = makeStyles(palette);
  return (
    <View style={styles.card}>
      <PressScale
        onPress={() => onOpen(chat.id)}
        accessibilityLabel={`${chat.title}. ${waitingLine(chat)}`}
        accessibilityHint="Opens the chat"
        style={styles.cardHead}
      >
        <Text style={styles.cardTitle} numberOfLines={2}>
          {chat.title}
        </Text>
        <Text style={styles.cardLine}>{waitingLine(chat)}</Text>
      </PressScale>
      {chat.permission ? (
        <ApprovalActions
          key={chat.permission.requestId}
          permission={chat.permission}
          disabled={!online}
          onAnswer={(requestId, optionId, deny) => onAnswer(chat.id, requestId, optionId, deny)}
        />
      ) : (
        <>
          <Text style={styles.question} numberOfLines={4}>
            {chat.question}
          </Text>
          <PressScale
            onPress={() => onOpen(chat.id)}
            accessibilityLabel="Answer in the chat"
            style={styles.cardButton}
          >
            <Text style={styles.cardButtonLabel}>Answer</Text>
          </PressScale>
        </>
      )}
    </View>
  );
}

function Row({
  mark,
  title,
  project,
  detail,
  spoken,
  onPress,
}: {
  mark: ReactNode;
  title: string;
  project?: string;
  detail?: string;
  spoken: string;
  onPress: () => void;
}) {
  const palette = usePalette();
  const styles = makeStyles(palette);
  return (
    <PressScale
      onPress={onPress}
      accessibilityLabel={[title, project, spoken].filter(Boolean).join(", ")}
      style={styles.row}
    >
      <View style={styles.mark}>{mark}</View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        {project ? (
          <Text style={styles.rowProject} numberOfLines={1}>
            {project}
          </Text>
        ) : null}
      </View>
      {detail ? (
        <Text style={styles.rowDetail} numberOfLines={1}>
          {detail}
        </Text>
      ) : null}
    </PressScale>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const palette = usePalette();
  const styles = makeStyles(palette);
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

function HomeBoardView({ board, notice, online, top, bottom, onOpen, onAnswer, goals }: Props) {
  const palette = usePalette();
  const styles = makeStyles(palette);
  const [first, ...others] = board.waiting;
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={{ paddingTop: top, paddingBottom: bottom }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      onScrollBeginDrag={Keyboard.dismiss}
    >
      <Text
        style={[styles.headline, notice !== undefined && styles.notice]}
        accessibilityRole="header"
        accessibilityLiveRegion="polite"
      >
        {notice ?? homeHeadline(board)}
      </Text>
      {first && (
        <WaitingCard
          key={first.id}
          chat={first}
          online={online}
          onOpen={onOpen}
          onAnswer={onAnswer}
        />
      )}
      {others.length > 0 && (
        <Section title="Also waiting">
          {others.map((chat) => (
            <Row
              key={chat.id}
              title={chat.title}
              project={chat.project}
              spoken="Waiting for you"
              onPress={() => onOpen(chat.id)}
              detail={chat.permission ? "Needs an OK" : "Question"}
              mark={<View style={[styles.dot, { backgroundColor: palette.color.attention }]} />}
            />
          ))}
        </Section>
      )}
      {board.working.length > 0 && (
        <Section title="In progress">
          {board.working.map((chat) => (
            <Row
              key={chat.id}
              title={chat.title}
              project={chat.project}
              spoken={progressLabel(chat.progress)}
              onPress={() => onOpen(chat.id)}
              detail={progressLabel(chat.progress)}
              mark={
                <ProgressRing
                  fraction={chat.progress && chat.progress.done / chat.progress.total}
                />
              }
            />
          ))}
        </Section>
      )}
      {board.earlier.length > 0 && (
        <Section title="Earlier">
          {board.earlier.map((chat) => {
            const when = chat.startedAt > 0 ? lastActiveLabel(chat.startedAt) : undefined;
            return (
              <Row
                key={chat.id}
                title={chat.title}
                project={chat.project}
                onPress={() => onOpen(chat.id)}
                spoken={[chat.unread ? "New reply" : undefined, when].filter(Boolean).join(", ")}
                detail={chat.unread ? "New reply" : when}
                mark={
                  chat.unread ? (
                    <View style={[styles.dot, { backgroundColor: palette.color.accent }]} />
                  ) : (
                    <Ionicons name="checkmark" size={18} color={palette.color.textFaint} />
                  )
                }
              />
            );
          })}
        </Section>
      )}
      {goals && (
        <PressScale
          onPress={goals.onPress}
          accessibilityHint="Opens the drawer with your goals"
          accessibilityLabel={goals.label}
          style={styles.goals}
        >
          <Text style={styles.goalsLabel}>{goals.label}</Text>
          <Ionicons name="chevron-forward" size={16} color={palette.color.accent} />
        </PressScale>
      )}
    </ScrollView>
  );
}

export const HomeBoard = memo(HomeBoardView);

const makeStyles = themedStyles((p: Palette) =>
  StyleSheet.create({
    scroll: { flex: 1 },
    headline: {
      ...headlineFace(p.scheme),
      color: p.color.text,
      fontSize: 32,
      lineHeight: 38,
      paddingHorizontal: theme.gutter,
      marginTop: theme.space(3),
    },
    notice: { fontSize: 24, lineHeight: 31 },
    card: {
      backgroundColor: p.approval.cardFill,
      borderRadius: 20,
      padding: 18,
      gap: theme.space(3.5),
      marginHorizontal: theme.space(4),
      marginTop: theme.space(6),
    },
    cardHead: { gap: theme.space(1) },
    cardTitle: { color: p.approval.cardText, fontSize: 18, lineHeight: 24, fontWeight: "600" },
    cardLine: { color: p.approval.cardDim, fontSize: 15, lineHeight: 21 },
    question: { color: p.approval.cardText, fontSize: 16, lineHeight: 23 },
    cardButton: {
      minHeight: 48,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: p.approval.allowFill,
    },
    cardButtonLabel: {
      color: p.approval.allowText,
      fontSize: 16,
      lineHeight: 21,
      fontWeight: "600",
    },
    section: { marginTop: theme.space(7), paddingHorizontal: theme.gutter },
    sectionTitle: {
      color: p.color.textDim,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "500",
      marginBottom: theme.space(1),
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.space(3),
      minHeight: 56,
      paddingVertical: theme.space(2),
    },
    mark: { width: 20, alignItems: "center" },
    dot: { width: 9, height: 9, borderRadius: 4.5 },
    rowText: { flex: 1, minWidth: 0, gap: 1 },
    rowTitle: { color: p.color.text, fontSize: 16, lineHeight: 22, fontWeight: "500" },
    rowProject: { color: p.color.textDim, fontSize: 14, lineHeight: 19 },
    rowDetail: {
      color: p.color.textDim,
      fontSize: 14,
      lineHeight: 19,
      fontVariant: ["tabular-nums"],
    },
    goals: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.space(1),
      alignSelf: "flex-start",
      minHeight: theme.size.touch,
      marginHorizontal: theme.gutter,
      marginTop: theme.space(5),
    },
    goalsLabel: { color: p.color.accent, fontSize: 15, lineHeight: 21, fontWeight: "600" },
  }),
);
