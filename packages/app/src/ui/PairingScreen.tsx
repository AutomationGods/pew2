/**
 * The first thing a new user sees: connect this phone to a desktop.
 *
 * The whole product promise is "ask your coding agent to connect it". So this
 * screen shows the one command to run, then accepts what that command prints.
 * It deliberately does not explain ACP, providers or sessions — none of that
 * matters until there is a daemon on the other end.
 */
import { useState } from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { theme } from "../theme";
import { haptics } from "./haptics";
import { parsePairing, type Pairing } from "../pairingLink";
import { deviceId } from "../pairing";
import { QrScanner } from "./QrScanner";
import { CircleButton } from "./controls";
import { Glass } from "./Glass";
import { PrivacyLink } from "./PrivacyLink";
import { verifyPairing } from "../verifyPairing";
import { Handshake, type HandshakePhase } from "./Handshake";
import { Led } from "./stage/Led";
import { StageButton } from "./stage/StageButton";
import { pewInk } from "../pew/palette";
import { usePalette } from "./appearance";
import { themedStyles, type Palette } from "../palette";
import { canConnect, failureReason, phaseLabel, phaseTone } from "../pairingScreenPolicy";

/** pew2's own coral: nobody has picked an agent yet. */
const PEW_CORAL = pewInk();

interface Props {
  onPaired: (pairing: Pairing) => void;
  /** Returns to the launch screen. Omitted when there is nowhere to go back to. */
  onBack?: () => void;
  /** Set when a previously stored pairing stopped working. */
  notice?: string;
}

type Styles = ReturnType<typeof makeStyles>;

function NavBar({
  styles,
  palette,
  top,
  onBack,
}: {
  styles: Styles;
  palette: Palette;
  top: number;
  onBack?: () => void;
}) {
  return (
    <View style={[styles.nav, { paddingTop: top + theme.headerInset }]}>
      {onBack ? (
        <CircleButton label="Back" size={theme.size.touch} onPress={onBack}>
          <Ionicons name="chevron-back" size={24} color={palette.color.text} />
        </CircleButton>
      ) : null}
    </View>
  );
}

function ScanChoice({ styles, onScan }: { styles: Styles; onScan: () => void }) {
  return (
    <>
      <StageButton
        color={PEW_CORAL}
        label="Scan the QR code"
        icon={<Ionicons name="qr-code-outline" size={18} color={PEW_CORAL} />}
        onPress={onScan}
      />

      <View style={styles.orRow}>
        <View style={styles.rule} />
        <Text style={styles.orText}>or paste a pairing link</Text>
        <View style={styles.rule} />
      </View>
    </>
  );
}

function ConnectButton({
  styles,
  palette,
  busy,
  draft,
  onPress,
}: {
  styles: Styles;
  palette: Palette;
  busy: boolean;
  draft: string;
  onPress: () => void;
}) {
  return (
    <StageButton
      kind="secondary"
      style={styles.connectGap}
      disabled={!canConnect(busy, draft)}
      label={busy ? "Connecting…" : "Connect"}
      icon={busy ? <ActivityIndicator color={palette.color.text} /> : undefined}
      onPress={onPress}
    />
  );
}

export function PairingScreen({ onPaired, onBack, notice }: Props) {
  const palette = usePalette();
  const styles = makeStyles(palette);
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<HandshakePhase>("waiting");
  const [machine, setMachine] = useState<string | null>(null);

  // Scanning needs a camera. There is no useful one on web, so offering the
  // button there would be a dead end.
  const canScan = Platform.OS === "ios" || Platform.OS === "android";

  const accept = async (value: string): Promise<string | null> => {
    // The relay refuses a connection with no device id, so it is resolved
    // before the link is stored rather than at connect time.
    setPhase("pairing");
    const result = parsePairing(value, await deviceId());
    if (!result.ok) {
      setPhase("failed");
      // Validate before storing: a bad link would otherwise surface much later
      // as a socket that silently never connects.
      return result.error;
    }

    // Shape is not proof. A retired token parses exactly like a live one, and
    // storing it here used to send the user to the main screen to watch
    // "Connecting to your machine..." forever — a permanent failure wearing the
    // costume of a slow network. Both refusals happen below the WebSocket (401
    // from the daemon, 409 from the relay for a room with no machine in it), so
    // the only way to know is to complete a handshake.
    const verified = await verifyPairing(result.pairing);
    if (!verified.ok) {
      setPhase("failed");
      return verified.message;
    }

    // Hold the green wire for a beat, so the success is seen, then continue.
    setMachine(result.pairing.label);
    setPhase("paired");
    const pairing = result.pairing;
    setTimeout(() => onPaired(pairing), 900);
    return null;
  };

  const submit = async () => {
    setBusy(true);
    haptics.sent();
    const failure = await accept(draft);
    // Pairing is the one moment the user is asked to trust this thing, so both
    // outcomes are confirmed physically rather than by a line of text alone.
    setError(failure);
    if (!failure) {
      haptics.finished();
      return;
    }
    haptics.failed();
    setBusy(false);
  };

  const handleScan = async (value: string) => {
    // Checking the code is a round trip, and the scanner latches after a read,
    // so without this the camera sits frozen for seconds with nothing said.
    setBusy(true);
    const failure = await accept(value);
    setBusy(false);
    if (!failure) {
      setScanning(false);
      return;
    }
    haptics.failed();
    // Stay on the camera and say why, rather than dumping the user back to a
    // form with an error about a code they can no longer see.
    setScanError(failure);
    // Put the scanned text in the field too, so it can be corrected by hand if
    // the code was damaged or partly obscured.
    setDraft(value);
  };

  const openScanner = () => {
    setScanError(null);
    setScanning(true);
  };

  const closeScanner = () => {
    setScanning(false);
    // Carry the reason back to the form, so closing after a failed scan
    // does not land on a screen that looks like nothing happened.
    if (scanError) setError(scanError);
    setScanError(null);
  };

  const editDraft = (next: string) => {
    setDraft(next);
    // Clear on edit: leaving a stale error under a corrected link reads
    // as though the correction was rejected too.
    if (error) setError(null);
    if (phase === "failed") setPhase("waiting");
  };

  const reason = failureReason(phase, error, scanError);

  return (
    <View style={styles.root}>
      {/* Fixed nav bar. Outside the scroll view so back stays reachable however
          far the form is scrolled, and on the same top inset as the drawer
          header so the two agree across screens. */}
      <NavBar styles={styles} palette={palette} top={insets.top} onBack={onBack} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + theme.space(8) }]}
        keyboardShouldPersistTaps="handled"
      >
        <Handshake phase={phase} />

        <View accessibilityLiveRegion="polite">
          <Led tone={phaseTone(phase)} style={styles.status}>
            {phaseLabel(phase, machine)}
          </Led>
        </View>
        {reason !== null ? (
          <Text style={styles.reason} numberOfLines={1}>
            {reason}
          </Text>
        ) : null}
        <Text style={styles.body} numberOfLines={2}>
          Run{" "}
          <Text style={styles.commandText} selectable>
            pew2 setup
          </Text>{" "}
          on your computer, then scan its code.
        </Text>

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        {canScan ? <ScanChoice styles={styles} onScan={openScanner} /> : null}

        <Text style={styles.label}>Pairing link</Text>
        <Glass
          radius={theme.radius.md}
          tier="control"
          style={[styles.inputShell, error ? styles.inputError : null]}
        >
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={editDraft}
            placeholder="ws://192.168.0.10:8787/?token=[REDACTED]"
            placeholderTextColor={palette.color.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            spellCheck={false}
            keyboardType="url"
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
            editable={!busy}
            accessibilityLabel="Pairing link"
          />
        </Glass>

        {error ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}

        <ConnectButton
          styles={styles}
          palette={palette}
          busy={busy}
          draft={draft}
          onPress={() => void submit()}
        />

        <Text style={styles.footnote}>This is your password link. Keep safe.</Text>

        {/* On this screen and not only in the drawer: the drawer is behind a
          pairing, and anyone who cannot pair — a reviewer without a daemon
          running — would otherwise never reach the policy at all. */}
        <PrivacyLink style={styles.privacy} />

        <QrScanner
          visible={scanning}
          error={scanError}
          busy={busy}
          onScan={(value) => void handleScan(value)}
          onClose={closeScanner}
        />
      </ScrollView>
    </View>
  );
}

const makeStyles = themedStyles((p: Palette) =>
  StyleSheet.create({
    connectGap: { marginTop: theme.space(3) },
    root: { flex: 1, backgroundColor: p.color.bg },
    scroll: { flex: 1 },
    content: { paddingHorizontal: theme.gutter, paddingTop: theme.space(4) },
    nav: {
      // Reserves the row even with no back button, so the title never shifts
      // upward between entry points.
      minHeight: theme.size.touch,
      justifyContent: "center",
      // This is now a full glass control, so its outer edge shares the same rail
      // as every main-screen control instead of offsetting for the bare glyph.
      paddingLeft: theme.gutter,
    },
    status: { marginTop: theme.space(4), marginBottom: theme.space(2) },
    reason: { color: p.color.danger, fontSize: 14, lineHeight: 20, marginBottom: theme.space(2) },
    body: {
      color: p.color.textDim,
      fontSize: 15,
      lineHeight: 22,
      marginBottom: theme.space(6),
    },
    commandText: {
      color: p.color.accent,
      fontSize: 14,
      fontFamily: "Menlo",
    },
    notice: {
      color: p.color.accent,
      fontSize: 14,
      lineHeight: 20,
      marginBottom: theme.space(5),
    },
    scan: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: theme.space(2),
      paddingVertical: theme.space(4),
      minHeight: 52,
    },
    scanText: { color: p.color.text, fontSize: 16, fontWeight: "600" },
    orRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.space(3),
      marginVertical: theme.space(5),
    },
    rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: p.color.border },
    orText: { color: p.color.textFaint, fontSize: 13 },
    label: {
      color: p.color.textFaint,
      fontSize: 13,
      marginBottom: theme.space(2),
    },
    inputShell: { minHeight: 50 },
    input: {
      minHeight: 50,
      color: p.color.text,
      fontSize: 15,
      paddingHorizontal: theme.space(4),
      paddingVertical: theme.space(3.5),
    },
    inputError: { borderWidth: 1, borderColor: p.color.danger },
    error: {
      color: p.color.danger,
      fontSize: 14,
      lineHeight: 20,
      marginTop: theme.space(2),
    },
    connectGlass: { marginTop: theme.space(5) },
    button: {
      paddingVertical: theme.space(4),
      alignItems: "center",
      justifyContent: "center",
      minHeight: 52,
    },
    buttonPressed: { backgroundColor: p.glass.fillPressed },
    buttonDisabled: { opacity: 0.48 },
    buttonText: { color: p.color.text, fontSize: 16, fontWeight: "700" },
    footnote: {
      color: p.color.textFaint,
      fontSize: 13,
      lineHeight: 19,
      marginTop: theme.space(8),
    },
    privacy: { marginTop: theme.space(4), alignSelf: "flex-start" },
  }),
);
