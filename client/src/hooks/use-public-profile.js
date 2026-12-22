import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { get, ref, update } from "firebase/database";
import { db, auth } from "@/lib/firebase";
import { authedFetch } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { levelForXp } from "@shared/xp";
import { createPublicProfileSnapshot, createDefaultPublicProfileSettings, normalizePublicProfileSettings, } from "@/lib/public-profile";
const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,20}$/;
// P113 (owner) — the snapshot's traderLevel/traderXp are publish-time copies
// and lag behind real XP (owner report 2026-12-06: the public link showed
// level 18 + old titles while the dashboard showed 22, because server XP
// grants never touch publicProfiles/{handle}). When the VIEWER is the profile
// owner, overlay the live level from economy/{uid} (owner-readable per RTDB
// rules) so the owner always sees their CURRENT level and level-derived
// titles. Signed-out visitors keep the snapshot until the owner republishes.
async function withLiveOwnerLevel(profile) {
    try {
        if (!auth.currentUser || auth.currentUser.uid !== profile.uid)
            return profile;
        const xpSnap = await get(ref(db, `economy/${profile.uid}/xp`));
        const xp = Number(xpSnap.val());
        if (!Number.isFinite(xp) || xp <= 0)
            return profile;
        const level = levelForXp(xp);
        if (!Number.isFinite(level) || level < 1)
            return profile;
        return { ...profile, traderLevel: level, traderXp: xp };
    }
    catch {
        return profile;
    }
}
export function usePublicProfileSettings() {
    const { user } = useAuth();
    return useQuery({
        queryKey: ["publicProfileSettings", user?.uid],
        queryFn: async () => {
            if (!user)
                return createDefaultPublicProfileSettings();
            const snapshot = await get(ref(db, `privatePublicProfileSettings/${user.uid}`));
            return normalizePublicProfileSettings(snapshot.exists() ? snapshot.val() : null);
        },
        enabled: !!user,
    });
}
export function usePublicProfile(username) {
    const usernameKey = username.trim().toLowerCase();
    const validUsername = USERNAME_PATTERN.test(username);
    return useQuery({
        queryKey: ["publicProfile", usernameKey],
        queryFn: async () => {
            let key = usernameKey;
            let snapshot = await get(ref(db, `publicProfiles/${key}`));
            // a moved profile leaves a redirect record at the old handle — follow it
            for (let hops = 0; hops < 2 && snapshot.exists(); hops++) {
                const val = snapshot.val();
                if (val?.redirect && !val?.uid) {
                    key = val.redirect;
                    snapshot = await get(ref(db, `publicProfiles/${key}`));
                }
                else
                    break;
            }
            if (snapshot.exists()) {
                const profile = snapshot.val();
                if (profile.usernameKey === key && typeof profile.uid === "string")
                    return withLiveOwnerLevel(profile);
            }
            // P82 — registry fallback: a multi-handle account (owner-style) can hold
            // a handle WITHOUT the snapshot living under that exact key (the
            // snapshot moves only from the previous PRIMARY when it exists). Resolve
            // the uid through the usernames registry, then try every handle the
            // account holds until a live snapshot matches. Signed-in reads only —
            // usernames/users nodes require auth, so signed-out visitors keep the
            // strict snapshot-only behavior.
            if (auth.currentUser) {
                const uidSnap = await get(ref(db, `usernames/${usernameKey}`));
                const uid = uidSnap.val();
                if (typeof uid === "string") {
                    const profSnap = await get(ref(db, `users/${uid}/profile`));
                    const p = (profSnap.val() || {});
                    const handles = new Set();
                    if (typeof p.username === "string" && USERNAME_PATTERN.test(p.username))
                        handles.add(p.username.toLowerCase());
                    for (const h of Object.keys(p.usernames || {})) {
                        if (USERNAME_PATTERN.test(h))
                            handles.add(h.toLowerCase());
                    }
                    for (const handle of handles) {
                        const s = await get(ref(db, `publicProfiles/${handle}`));
                        if (s.exists()) {
                            const v = s.val();
                            if (v && typeof v.uid === "string" && v.uid === uid && v.usernameKey === handle)
                                return withLiveOwnerLevel(v);
                        }
                    }
                }
            }
            return null;
        },
        enabled: validUsername,
        retry: 1,
        staleTime: 30000,
    });
}
export function useSavePublicProfile() {
    const { user } = useAuth();
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ username, displayName, trades, settings, }) => {
            if (!user)
                throw new Error("Sign in to update your public profile.");
            if (!USERNAME_PATTERN.test(username))
                throw new Error("Choose a valid username before publishing.");
            const usernameKey = username.toLowerCase();
            const previousUsernameKey = settings.publishedUsername?.toLowerCase() || null;
            // Phase 20: resolve a redirect chain FIRST. Owner-grade username moves
            // (set-username) leave { redirect } stubs at old handles, and the
            // publish settings can still name a handle that has since moved — the
            // save then targeted a stub key, which the RTDB rules deny (the
            // data.uid check fails on a uid-less record) and died with the
            // "Profile handle is locked" error. The honest save target is the key
            // where the caller's OWN live snapshot actually sits.
            const followOwnChain = async (startKey) => {
                let key = startKey;
                for (let hops = 0; hops < 3; hops++) {
                    const val = (await get(ref(db, `publicProfiles/${key}`))).val();
                    if (val && typeof val === "object" && val.uid === user.uid)
                        return key; // live own snapshot
                    if (val && typeof val === "object" && !val.uid && typeof val.redirect === "string") {
                        key = String(val.redirect).toLowerCase(); // follow the redirect
                        continue;
                    }
                    return startKey; // dead end — nothing of ours here
                }
                return startKey;
            };
            const saveKey = await followOwnChain(usernameKey);
            // Phase 18/19 self-heal (kept for stubs the redirect chain cannot
            // resolve): admin username moves leave redirect records with no uid at
            // old handles — the security rules then deny the OWNER any write there
            // (data.uid check fails on a uid-less stub), so bio saves and the
            // public toggle die with PERMISSION_DENIED. Any user repairs their OWN
            // handle via repair-profile-stub; the admin purge stays as the fallback.
            const saveSnap = (await get(ref(db, `publicProfiles/${saveKey}`))).val();
            if (saveSnap && typeof saveSnap === "object" && !saveSnap.uid) {
                const locked = "Profile handle is locked by an incomplete rename — press Save again. If it still fails, contact support.";
                try {
                    const res = await authedFetch("/api/admin?action=repair-profile-stub", { key: saveKey });
                    if (!res?.ok)
                        throw new Error("repair failed");
                    const still = (await get(ref(db, `publicProfiles/${saveKey}`))).val();
                    if (still && typeof still === "object" && !still.uid) {
                        // self-service repair did not clear it — try the admin purge path
                        try {
                            const adminRes = await authedFetch("/api/admin?action=purge-profile-stubs", {});
                            if (!adminRes?.ok)
                                throw new Error("purge failed");
                            const after = (await get(ref(db, `publicProfiles/${saveKey}`))).val();
                            if (after && typeof after === "object" && !after.uid)
                                throw new Error("still locked");
                        }
                        catch {
                            throw new Error(locked);
                        }
                    }
                }
                catch (e) {
                    if (e instanceof Error && e.message.startsWith("Profile handle"))
                        throw e;
                    throw new Error(locked);
                }
            }
            const updates = {
                [`privatePublicProfileSettings/${user.uid}`]: {
                    ...settings,
                    publishedUsername: settings.enabled ? saveKey : null,
                    updatedAt: Date.now(),
                },
            };
            // P84 — a PREVIOUS own snapshot is intentionally KEPT when the handle
            // changes: every held username keeps its own public profile (owner's
            // requirement — publishing under a new handle must never un-publish the
            // old URL). The disable branch below still clears the LIVE snapshot.
            if (settings.enabled) {
                // carry the look & feel into the public snapshot: custom avatar
                // (users/{uid}/profile/avatar) with the auth photoURL as fallback,
                // plus held usernames / profile video / social handles
                let avatar = null;
                let profileFields = {};
                try {
                    const { get: rtdbGet } = await import("firebase/database");
                    const profileSnap = await rtdbGet(ref(db, `users/${user.uid}/profile`));
                    const p = (profileSnap.val() || {});
                    if (typeof p.avatar === "string" && p.avatar)
                        avatar = p.avatar;
                    if (p.ceo === true)
                        profileFields.ceo = true;
                    // Phase 30: paid VIP (premium) — isPremium flips on purchase, premiumPlan
                    // names the plan; either marks the gold VIP stroke
                    if (p.isPremium === true || (typeof p.premiumPlan === "string" && p.premiumPlan))
                        profileFields.vip = true;
                    if (p.usernames && typeof p.usernames === "object")
                        profileFields.usernames = p.usernames;
                    if (p.social && typeof p.social === "object")
                        profileFields.social = p.social;
                    if (typeof p.profileVideo === "string")
                        profileFields.profileVideo = p.profileVideo;
                    if (typeof p.avatarVideo === "string" && p.avatarVideo)
                        profileFields.avatarVideo = p.avatarVideo;
                    // P78 — media gallery passthrough (validated by the publicProfiles rules)
                    if (p.media && typeof p.media === "object")
                        profileFields.media = p.media;
                    // P75 — the hero video's posted segment rides the snapshot explicitly:
                    // the public page must play the trim even when its media map is
                    // incomplete (legacy uploads before the trim feature)
                    if (typeof p.avatarVideo === "string" && p.avatarVideo && p.media && typeof p.media === "object") {
                        const videoItem = Object.values(p.media).find((m) => m?.kind === "video" && m?.src === p.avatarVideo);
                        const trimEndVal = Number(videoItem?.trimEnd);
                        if (trimEndVal > 0) {
                            profileFields.avatarVideoTrim = { trimStart: Number(videoItem?.trimStart) || 0, trimEnd: trimEndVal };
                        }
                    }
                }
                catch { /* profile read is best-effort */ }
                // P74 — trader level rides the snapshot from the server-authoritative
                // economy.xp (written only by the rewards dispatcher)
                try {
                    const { get: rtdbGet } = await import("firebase/database");
                    const ecoSnap = await rtdbGet(ref(db, `economy/${user.uid}/xp`));
                    const xpVal = Number(ecoSnap.val()) || 0;
                    profileFields.traderXp = xpVal;
                    profileFields.traderLevel = levelForXp(xpVal);
                }
                catch { /* economy read is best-effort */ }
                // P75 — equipped profile frame: the server-owned value in frames/<uid>
                // (read-own rule). If the rule is not deployed yet the read fails and
                // the snapshot simply publishes without a frame — never a forged one.
                try {
                    const { get: rtdbGet } = await import("firebase/database");
                    const frameSnap = await rtdbGet(ref(db, `frames/${user.uid}`));
                    const f = (frameSnap.val() || {});
                    if (typeof f?.frame === "string" && f.frame)
                        profileFields.frame = f.frame;
                }
                catch { /* frames rule not live yet — publish without the frame */ }
                if (!avatar)
                    avatar = user.photoURL || null;
                const snapshot = createPublicProfileSnapshot({
                    uid: user.uid,
                    // the snapshot must carry the KEY it is stored under — when the
                    // settings handle moved (redirect-followed above), usernameKey has
                    // to match saveKey or the public page's consistency check breaks
                    username: saveKey,
                    displayName,
                    trades,
                    settings,
                    avatar,
                    profile: profileFields,
                });
                // P74 — trader level passthrough (server-authoritative economy.xp)
                if (profileFields.traderLevel) {
                    snapshot.traderLevel = profileFields.traderLevel;
                    snapshot.traderXp = profileFields.traderXp;
                }
                // P75 — hero trim passthrough
                if (profileFields.avatarVideoTrim) {
                    snapshot.avatarVideoTrim = profileFields.avatarVideoTrim;
                }
                updates[`publicProfiles/${saveKey}`] = snapshot;
            }
            else if (previousUsernameKey) {
                // disabling — clear the LIVE published snapshot (follow the chain if
                // the settings handle has since moved), stubs stay for old URLs
                const liveKey = await followOwnChain(previousUsernameKey);
                const liveVal = (await get(ref(db, `publicProfiles/${liveKey}`))).val();
                if (liveVal && typeof liveVal === "object" && liveVal.uid === user.uid) {
                    updates[`publicProfiles/${liveKey}`] = null;
                }
            }
            try {
                await update(ref(db), updates);
            }
            catch (err) {
                // Phase 29-UI: the per-user rules rejected ceo/vip snapshots (no vip
                // rule + the ceo first-publish rule) — exactly the owner/CEO account
                // could not ENABLE a public profile. Fallback: the admin SDK publish
                // endpoint (server-side ownership check) writes the same payload.
                // If this also fails, surface the original error.
                const fb = await authedFetch("/api/admin?action=publish-profile", {
                    key: saveKey,
                    snapshot: settings.enabled ? updates[`publicProfiles/${saveKey}`] : { uid: user.uid, enabled: false },
                    settings,
                });
                if (!fb?.ok)
                    throw err;
            }
            return { usernameKey: saveKey, enabled: settings.enabled };
        },
        onSuccess: async ({ usernameKey }) => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["publicProfileSettings", user?.uid] }),
                queryClient.invalidateQueries({ queryKey: ["publicProfile", usernameKey] }),
            ]);
        },
    });
}
