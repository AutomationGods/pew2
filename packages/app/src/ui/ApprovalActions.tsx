/**
 * What is being approved and the two answers to it: the same block on home's
 * waiting card and in the approval sheet, so neither can drift from the other.
 *
 * The request is shown whole, never cut short: a truncated command is exactly
 * the detail that makes it a safe one. Long answers wrap, for the same reason.
 */
import { memo, useEffect, useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { theme } from "../theme";
import { isDenyApprovalOption, selectApprovalOptions } from "../approvalOptions";
import type { PermissionRequest } from "../daemonTypes";
import { themedStyles, type Palette } from "../palette";
import { usePalette } from "./appearance";
import { PressScale } from "./stage/PressScale";

/**
 * A new request can take the last one's place under a thumb already on its way
 * down, so its buttons wait this long before they answer.
 */
const ARM_MS = 500;

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });
/** Past this a label no longer fits half the card on one or two lines. */
const STACK_AT = 24;

interface Props {
  permission: PermissionRequest;
  onAnswer: (requestId: string, optionId: string, deny: boolean) => void;
  disabled?: boolean;
}

function ApprovalActionsView({ permission, onAnswer, disabled = false }: Props) {
  const palette = usePalette();
  const styles = makeStyles(palette);
  const { requestId } = permission;
  const { height } = useWindowDimensions();
  const [armedFor, setArmedFor] = useState<string>();
  useEffect(() => {
    const timer = setTimeout(() => setArmedFor(requestId), ARM_MS);
    return () => clearTimeout(timer);
  }, [requestId]);
  const ready = armedFor === requestId && !disabled;
  const options = selectApprovalOptions(permission.options);
  const stacked = options.some((option) => option.name.length > STACK_AT);
  return (
    <View style={styles.block}>
      <View style={styles.well}>
        {/* Scrolls past a third of the screen, so a long command's start can't
            slide off the top while Allow stays in reach. */}
        <ScrollView style={{ maxHeight: height / 3 }} nestedScrollEnabled persistentScrollbar>
          <Text style={styles.request}>{permission.title}</Text>
          {permission.detail && <Text style={styles.request}>{permission.detail}</Text>}
        </ScrollView>
      </View>
      <View style={[styles.buttons, stacked && styles.stacked]}>
        {options.map((option) => {
          const deny = isDenyApprovalOption(option);
          return (
            <PressScale
              key={option.optionId}
              // The answer itself plays the haptic.
              feel="none"
              accessibilityLabel={option.name}
              accessibilityState={{ disabled }}
              onPress={() => {
                if (ready) onAnswer(requestId, option.optionId, deny);
              }}
              style={[
                styles.button,
                !stacked && (deny ? styles.narrow : styles.wide),
                deny ? styles.reject : styles.allow,
                disabled && styles.off,
              ]}
            >
              <Text style={[styles.label, deny ? styles.rejectLabel : styles.allowLabel]}>
                {option.name}
              </Text>
            </PressScale>
          );
        })}
      </View>
    </View>
  );
}

export const ApprovalActions = memo(ApprovalActionsView);

const makeStyles = themedStyles((p: Palette) =>
  StyleSheet.create({
    block: { gap: theme.space(4) },
    well: {
      backgroundColor: p.approval.well,
      borderRadius: 10,
      paddingHorizontal: theme.space(3),
      paddingVertical: theme.space(2.5),
    },
    request: { color: p.approval.cardText, fontFamily: MONO, fontSize: 13, lineHeight: 19 },
    buttons: { flexDirection: "row", gap: theme.space(2.5) },
    stacked: { flexDirection: "column" },
    button: {
      minHeight: 48,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: theme.space(3),
      paddingVertical: theme.space(2),
    },
    wide: { flex: 1.25 },
    narrow: { flex: 1 },
    allow: { backgroundColor: p.approval.allowFill },
    reject: { backgroundColor: p.approval.rejectFill },
    off: { opacity: 0.5 },
    label: { fontSize: 16, lineHeight: 21, fontWeight: "600", textAlign: "center" },
    allowLabel: { color: p.approval.allowText },
    rejectLabel: { color: p.approval.rejectText },
  }),
);
