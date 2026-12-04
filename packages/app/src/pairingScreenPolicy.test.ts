import { describe, expect, test } from "bun:test";
import { canConnect, failureReason, phaseLabel, phaseTone } from "./pairingScreenPolicy";

describe("pairing screen status", () => {
  test("each phase has its tone", () => {
    expect(phaseTone("waiting")).toBe("agent");
    expect(phaseTone("pairing")).toBe("agent");
    expect(phaseTone("paired")).toBe("plus");
    expect(phaseTone("failed")).toBe("danger");
  });

  test("each phase has its label, naming the machine once paired", () => {
    expect(phaseLabel("waiting", "mac")).toBe("Waiting for your computer");
    expect(phaseLabel("pairing", null)).toBe("Shaking hands");
    expect(phaseLabel("failed", "mac")).toBe("Couldn't pair");
    expect(phaseLabel("paired", "mac")).toBe("Paired · mac");
    expect(phaseLabel("paired", null)).toBe("Paired");
    expect(phaseLabel("paired", "")).toBe("Paired");
  });

  test("a reason shows only after failure, preferring the form error", () => {
    expect(failureReason("waiting", "e", "s")).toBeNull();
    expect(failureReason("failed", null, null)).toBeNull();
    expect(failureReason("failed", "e", "s")).toBe("e");
    expect(failureReason("failed", null, "s")).toBe("s");
    // `??` keeps an empty form error, as the screen always did.
    expect(failureReason("failed", "", "s")).toBe("");
  });

  test("connect needs a non-blank link and no request in flight", () => {
    expect(canConnect(false, " ws://x ")).toBe(true);
    expect(canConnect(true, "ws://x")).toBe(false);
    expect(canConnect(false, "   ")).toBe(false);
  });
});
