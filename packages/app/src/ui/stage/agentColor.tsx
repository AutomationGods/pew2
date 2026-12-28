/**
 * The colour active things take: status words, a selected outline, the primary
 * button. The app's own accent, so a screen has one, except inside a provider
 * (GG Goals' sheets keep Ken's colour).
 */
import { createContext, useContext } from "react";
import { usePalette } from "../appearance";

const AgentColorContext = createContext<string | undefined>(undefined);

export const AgentColorProvider = AgentColorContext.Provider;

export function useAgentColor(): string {
  const { accent } = usePalette().color;
  return useContext(AgentColorContext) ?? accent;
}
