import { FAKE_USER } from "./mock-firebase";
export function AuthProvider({ children }) {
    return <>{children}</>;
}
export function useAuth() {
    return { user: FAKE_USER, loading: false, logout: async () => { } };
}
