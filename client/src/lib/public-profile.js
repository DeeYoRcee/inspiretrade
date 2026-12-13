export function createDefaultPublicProfileSettings() {
    // user request (public-profile removal): the regular profile IS the public
    // profile — everything on it is visible to everyone by default. The
    // per-section chips on ProfilePage remain the privacy control.
    return {
        enabled: true,
        visibility: {
            statistics: true,
            strategy: true,
            winRate: true,
            history: true,
            notes: true,
        },
        strategy: "",
        notes: "",
        publishedUsername: null,
        background: null,
    };
}
export function normalizePublicProfileSettings(value) {
    if (!value || typeof value !== "object")
        return createDefaultPublicProfileSettings();
    const raw = value;
    const visibility = raw.visibility && typeof raw.visibility === "object"
        ? raw.visibility
        : {};
    const hasStoredVisibility = raw.visibility && typeof raw.visibility === "object";
    return {
        // profiles publish by default — an old explicit disable no longer hides
        // the profile (the settings section is gone; the chips control sections)
        enabled: raw.enabled !== false,
        visibility: {
            // a stored visibility object is the user's explicit privacy choice and
            // is respected; fresh/never-published profiles are fully visible
            statistics: hasStoredVisibility ? visibility.statistics === true : true,
            strategy: hasStoredVisibility ? visibility.strategy === true : true,
            winRate: hasStoredVisibility ? visibility.winRate === true : true,
            history: hasStoredVisibility ? visibility.history === true : true,
            notes: hasStoredVisibility ? visibility.notes === true : true,
        },
        strategy: typeof raw.strategy === "string" ? raw.strategy : "",
        notes: typeof raw.notes === "string" ? raw.notes : "",
        publishedUsername: typeof raw.publishedUsername === "string"
            ? raw.publishedUsername.toLowerCase()
            : null,
        background: typeof raw.background === "string" && raw.background ? raw.background : null,
    };
}
function calculateStatistics(trades) {
    const chronologicalTrades = [...trades].sort((a, b) => a.timestamp - b.timestamp);
    const netPnl = chronologicalTrades.reduce((total, trade) => total + trade.profit, 0);
    const grossProfit = chronologicalTrades.reduce((total, trade) => total + (trade.profit > 0 ? trade.profit : 0), 0);
    const grossLoss = chronologicalTrades.reduce((total, trade) => total + (trade.profit < 0 ? Math.abs(trade.profit) : 0), 0);
    let runningPnl = 0;
    let peakPnl = 0;
    let maxDrawdown = 0;
    for (const trade of chronologicalTrades) {
        runningPnl += trade.profit;
        peakPnl = Math.max(peakPnl, runningPnl);
        maxDrawdown = Math.max(maxDrawdown, peakPnl - runningPnl);
    }
    return {
        netPnl,
        totalTrades: chronologicalTrades.length,
        profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
        maxDrawdown,
    };
}
export function createPublicProfileSnapshot({ uid, username, displayName, trades, settings, avatar, memberSince, profile, }) {
    const usernameKey = username.trim().toLowerCase();
    const snapshot = {
        uid,
        username: username.trim(),
        usernameKey,
        displayName: displayName.trim() || username.trim(),
        updatedAt: Date.now(),
    };
    // PHASE 62 — registration date survives every republish (public page shows
    // "Member since" exactly like the own-profile screen)
    if (memberSince)
        snapshot.createdAt = memberSince;
    // look & feel of the header — background choice + profile picture
    if (settings.background)
        snapshot.background = settings.background;
    if (avatar)
        snapshot.avatar = avatar;
    // Telegram-collectible usernames + profile video + social handles
    const held = profile?.usernames || {};
    const list = Object.entries(held)
        .slice(0, 20)
        .map(([key, v]) => ({ username: v?.username || key, key: key.toLowerCase() }));
    // the current primary is always part of the collection
    if (!list.some((u) => u.key === usernameKey))
        list.push({ username: username.trim(), key: usernameKey });
    snapshot.usernames = list;
    // the platform-owner badge must survive every republish (the old
    // set-username only stamped it server-side on an existing snapshot)
    // P99.10 — the owner's title visibility choices must reach the public page
    if (profile?.titleHidden && Object.keys(profile.titleHidden).length)
        snapshot.titleHidden = profile.titleHidden;
    if (profile?.ceo)
        snapshot.ceo = true;
    if (profile?.vip)
        snapshot.vip = true;
    if (profile?.profileVideo)
        snapshot.profileVideo = profile.profileVideo;
    if (profile?.avatarVideo)
        snapshot.avatarVideo = profile.avatarVideo;
    // P78 — the media gallery rides the snapshot so the public page shows the
    // same Telegram-style strip (publicProfiles rules validate the node shape)
    if (profile?.media && typeof profile.media === "object")
        snapshot.media = profile.media;
    // P75: equipped frame rides the snapshot — the RTDB rule only accepts a
    // value equal to the server-owned frames/<uid>/frame, so a forged id
    // (e.g. "ceo") can never reach the public page
    if (profile?.frame)
        snapshot.frame = profile.frame;
    if (profile?.social?.instagram || profile?.social?.telegram || profile?.social?.x) {
        snapshot.social = {
            instagram: profile.social.instagram || undefined,
            telegram: profile.social.telegram || undefined,
            x: profile.social.x || undefined,
        };
    }
    if (settings.visibility.statistics) {
        snapshot.statistics = calculateStatistics(trades);
    }
    if (settings.visibility.winRate) {
        const wins = trades.filter((trade) => trade.profit > 0).length;
        snapshot.winRate = {
            rate: trades.length > 0 ? (wins / trades.length) * 100 : 0,
            wins,
            total: trades.length,
        };
    }
    if (settings.visibility.strategy && settings.strategy.trim()) {
        snapshot.strategy = settings.strategy.trim();
    }
    if (settings.visibility.history) {
        snapshot.history = [...trades]
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, 10)
            .map((trade) => ({
            id: trade.id,
            assetName: trade.assetName,
            type: trade.type,
            timestamp: trade.timestamp,
            profit: trade.profit,
        }));
    }
    if (settings.visibility.notes && settings.notes.trim()) {
        snapshot.notes = settings.notes.trim();
    }
    // The animated background is a purely visual choice — always shared while
    // the profile is published.
    if (settings.background) {
        snapshot.background = settings.background;
    }
    return snapshot;
}
export function formatPublicMoney(value) {
    const formatted = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
    }).format(Math.abs(value));
    return `${value < 0 ? "−" : "+"}${formatted}`;
}
