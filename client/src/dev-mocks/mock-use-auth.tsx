/** P112 dev-only use-auth mock — pairs with mock-firebase.ts. */
import type { ReactNode } from "react";
import { FAKE_USER } from "./mock-firebase";

export function AuthProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function useAuth() {
  return { user: FAKE_USER as any, loading: false, logout: async () => {} };
}
