export const fallbackGlassTokens = {
  control: {
    fill: "rgba(27,36,32,0.72)",
    rim: "rgba(255,255,255,0.36)",
  },
  raised: {
    fill: "rgba(33,44,39,0.86)",
    rim: "rgba(255,255,255,0.42)",
  },
  fillActive: "rgba(255,255,255,0.16)",
  fillPressed: "rgba(255,255,255,0.15)",
  intensity: 55,
} as const;

/** The one raised card: what an agent is waiting on, on home and in the sheet. */
export const approvalActionColors = {
  cardFill: "#1b2420",
  cardText: "#e8ebe4",
  cardDim: "#a7b2aa",
  well: "#121a17",
  allowFill: "#e9b872",
  allowText: "#241804",
  rejectFill: "#2a3530",
  rejectRim: "#98a39b",
  rejectText: "#e8ebe4",
} as const;
