/**
 * The approval request. The reason this app exists.
 *
 * The same sheet the commands use, with one difference that matters: it cannot
 * be dismissed. There is no close button and the scrim is inert, because the
 * agent is blocked on this answer: a tap that closed it would leave a stalled
 * turn and no way back to the question.
 */
import { memo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { theme } from "../theme";
import { Sheet } from "./Sheet";
import { ApprovalActions } from "./ApprovalActions";
import type { PermissionRequest } from "../useDaemon";
import { usePalette } from "./appearance";
import { themedStyles, type Palette } from "../palette";

interface ApprovalSheetProps {
  /** The pending request, or undefined once it has been answered. */
  permission?: PermissionRequest;
  onAnswer: (requestId: string, optionId: string, deny: boolean) => void;
}

function ApprovalSheetView({ permission, onAnswer }: ApprovalSheetProps) {
  const styles = makeStyles(usePalette());
  // Held after the answer so the sheet can animate out with its content intact
  // — clearing on the same frame would empty the card mid-travel.
  const shown = useLastDefined(permission);
  return (
    <Sheet
      visible={permission !== undefined}
      label="Waiting for you"
      labelTone="attention"
      pewMood="talking"
      title="Is this OK to run?"
    >
      <View style={styles.card} accessibilityLiveRegion="assertive">
        {shown && <ApprovalActions key={shown.requestId} permission={shown} onAnswer={onAnswer} />}
      </View>
    </Sheet>
  );
}

/** The last non-undefined value, so an exit animation still has something to draw. */
function useLastDefined<T>(value: T | undefined): T | undefined {
  const held = useRef(value);
  if (value !== undefined) held.current = value;
  return held.current;
}

const makeStyles = themedStyles((p: Palette) =>
  StyleSheet.create({
    card: {
      backgroundColor: p.approval.cardFill,
      borderRadius: 20,
      padding: theme.space(4),
      marginBottom: theme.space(1),
    },
  }),
);

export const ApprovalSheet = memo(ApprovalSheetView);
