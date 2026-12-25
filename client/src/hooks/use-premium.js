import { useQuery } from "@tanstack/react-query";
import { ref, get, set } from "firebase/database";
import { db } from "@/lib/firebase";
import { useAuth } from "./use-auth";
import { parseWhopSubscription } from "@/lib/whop";
export function useUserProfile() {
    const { user } = useAuth();
    return useQuery({
        queryKey: ["userProfile", user?.uid],
        queryFn: async () => {
            if (!user)
                return null;
            const r = ref(db, `users/${user.uid}/profile`);
            const snap = await get(r);
            if (!snap.exists()) {
                return { uid: user.uid, username: null, isPremium: false };
            }
            return snap.val();
        },
        enabled: !!user,
    });
}
/** P45 §5/§6 — full subscription detail from the server-side verify endpoint.
 *  The server matches Whop memberships by verified ID-token identity and
 *  persists/syncs the Firebase entitlement; the client NEVER self-declares. */
export function useWhopSubscription() {
    const { user } = useAuth();
    return useQuery({
        queryKey: ["premiumStatus", user?.uid],
        queryFn: async () => {
            if (!user)
                return { isPremium: false, plan: null, status: null, currentPeriodEnd: null, premiumSince: null, premiumUntil: null, manageUrl: null, source: null };
            const res = await fetch("/api/whop?action=verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ firebaseUid: user.uid }),
            });
            if (res.status === 401) {
                return { isPremium: false, plan: null, status: null, currentPeriodEnd: null, premiumSince: null, premiumUntil: null, manageUrl: null, source: null };
            }
            if (!res.ok)
                throw new Error("Premium status request failed");
            return parseWhopSubscription(await res.json());
        },
        enabled: !!user,
        staleTime: 60 * 1000,
        retry: 1,
    });
}
/** boolean premium gate (same cache as useWhopSubscription) — the signature
 *  every existing consumer relies on stays a plain boolean */
export function usePremiumStatus() {
    const { user } = useAuth();
    return useQuery({
        queryKey: ["premiumStatus", user?.uid],
        queryFn: async () => {
            if (!user)
                return { isPremium: false, plan: null, status: null, currentPeriodEnd: null, premiumSince: null, premiumUntil: null, manageUrl: null, source: null };
            const res = await fetch("/api/whop?action=verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ firebaseUid: user.uid }),
            });
            if (res.status === 401) {
                return { isPremium: false, plan: null, status: null, currentPeriodEnd: null, premiumSince: null, premiumUntil: null, manageUrl: null, source: null };
            }
            if (!res.ok)
                throw new Error("Premium status request failed");
            return parseWhopSubscription(await res.json());
        },
        enabled: !!user,
        staleTime: 60 * 1000,
        retry: 1,
        select: (d) => d.isPremium === true,
    });
}
export function useLeaderboard(period = "allTime") {
    return useQuery({
        queryKey: ["leaderboard", period],
        queryFn: async () => {
            const statsRef = ref(db, "siteStats/users");
            const statsSnap = await get(statsRef);
            if (!statsSnap.exists())
                return [];
            const allStats = statsSnap.val();
            const entries = await Promise.all(Object.entries(allStats).map(async ([uid, stats]) => {
                const profileRef = ref(db, `users/${uid}/profile`);
                const profileSnap = await get(profileRef);
                const profile = profileSnap.exists() ? profileSnap.val() : null;
                const periodStats = stats[period] || stats["allTime"] || { totalTrades: 0, wins: 0 };
                const winRate = periodStats.totalTrades > 0
                    ? ((periodStats.wins / periodStats.totalTrades) * 100).toFixed(1)
                    : "0.0";
                return {
                    uid,
                    username: profile?.username || null,
                    isPremium: profile?.isPremium || false,
                    totalTrades: periodStats.totalTrades || 0,
                    wins: periodStats.wins || 0,
                    winRate,
                };
            }));
            return entries
                .filter(e => e.totalTrades > 0)
                .sort((a, b) => parseFloat(b.winRate) - parseFloat(a.winRate))
                .slice(0, 10);
        },
        refetchInterval: 60000,
    });
}
export async function saveUserProfile(uid, profile) {
    const r = ref(db, `users/${uid}/profile`);
    const snap = await get(r);
    const existing = snap.exists() ? snap.val() : {};
    // RTDB rejects undefined values — drop them at every depth before set()
    const strip = (v) => Array.isArray(v) ? v.map(strip)
        : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, strip(x)]))
            : v === undefined ? null : v;
    await set(r, { ...strip(existing), ...strip(profile), uid });
}
export async function checkUsernameAvailable(username) {
    const r = ref(db, "usernames/" + username.toLowerCase());
    const snap = await get(r);
    return !snap.exists();
}
export async function claimUsername(uid, username) {
    const available = await checkUsernameAvailable(username);
    if (!available)
        return false;
    const { update } = await import("firebase/database");
    const updates = {};
    updates[`usernames/${username.toLowerCase()}`] = uid;
    updates[`users/${uid}/profile/username`] = username;
    const { ref: dbRef, getDatabase } = await import("firebase/database");
    const { db } = await import("@/lib/firebase");
    await update(ref(db, "/"), updates);
    return true;
}
