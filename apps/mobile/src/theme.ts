export const colors = {
  bg: "#FFF9F1",
  surface: "#FFFEFB",
  ink: "#402F29",
  soft: "#705E55",
  line: "#EEDFD2",
  outline: "#BFA598",
  brand: "#A2462D",
  peach: "#FBE4D5",
  apricot: "#FFE6C7",
  sage: "#E1EBDC",
  leaf: "#44694F",
  warn: "#94490D",
  warnBg: "#FFF0D7",
  danger: "#A03930",
} as const;

export const cardSurface = {
  backgroundColor: colors.surface,
  borderColor: colors.line,
  borderWidth: 1,
  borderRadius: 20,
  shadowColor: "#75472D",
  shadowOffset: { width: 0, height: 3 },
  shadowOpacity: 0.05,
  shadowRadius: 7,
  elevation: 1,
} as const;
