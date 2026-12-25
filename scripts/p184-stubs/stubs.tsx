// stub modules for the isolated InstrumentSettingsPanel render test
import * as React from "react";
export const useAuth = () => ({ user: { uid: "stubuid" } } as any);
export const usePremiumStatus = () => ({ data: true, isLoading: false } as any);
export const useUserProfile = () => ({ data: { isPremium: true } } as any);
export const useIsAdmin = () => true;
export const useToast = () => ({ toast: (_: any) => {} });
export const useLocation = () => ["/", (_: string) => {}] as any;
export const useTheme = () => ({ theme: "dark", setTheme: () => {}, level: 12 } as any);
export async function authedFetch(_: string, __?: any) { return {}; }
