/** Pure rules behind `ui/PairingScreen.tsx`, kept free of React Native so `bun test` can load them. */
export type PairingPhase = "waiting" | "pairing" | "paired" | "failed";
export type PairingTone = "danger" | "plus" | "agent";

const TONES: Record<PairingPhase, PairingTone> = {
  waiting: "agent",
  pairing: "agent",
  paired: "plus",
  failed: "danger",
};

const LABELS: Record<Exclude<PairingPhase, "paired">, string> = {
  waiting: "Waiting for your computer",
  pairing: "Shaking hands",
  failed: "Couldn't pair",
};

export function phaseTone(phase: PairingPhase): PairingTone {
  return TONES[phase];
}

export function phaseLabel(phase: PairingPhase, machine: string | null): string {
  if (phase !== "paired") return LABELS[phase];
  return machine ? `Paired · ${machine}` : "Paired";
}

/** The one-line reason under the status, only once pairing has failed. */
export function failureReason(
  phase: PairingPhase,
  error: string | null,
  scanError: string | null,
): string | null {
  if (phase !== "failed") return null;
  return error || scanError ? (error ?? scanError) : null;
}

export function canConnect(busy: boolean, draft: string): boolean {
  return !busy && draft.trim().length > 0;
}
