// stub modules for the isolated LevelsPage render test
export const useLanguage = () => ({ t: (k: string) => k, language: "en" } as any);
export const useEconomy = () => ({ data: { xp: 1250, rewardClaims: {}, xpGrants: {} }, isLoading: false } as any);
export const useEconomyInvalidator = () => (() => {});
export const useToast = () => ({ toast: (_: any) => {} });
export async function authedFetch(_: string, __?: any) { return {}; }
export const PROFILE_BACKGROUNDS = [
  { id: "neon-city", src: "", tint: "#1a1030" },
  { id: "mountains", src: "", tint: "#0e1a24" },
];
