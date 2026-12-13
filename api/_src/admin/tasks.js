/**
 * P117 — Owner Panel TASK MANAGEMENT, dispatched through the existing admin
 * function (Vercel Hobby allows max 12 functions — tasks ride /api/admin
 * like the case factory):
 *
 *   action=tasks-list   GET  → { tasks, stats: { [taskId]: { claims, xpPaid } } }
 *   action=task-save    POST { id?, title, desc, platform, url, xp, active }
 *   action=task-delete  POST { id }
 *
 * Every action is role-gated server-side via the shared ACTION_MIN_RANK
 * matrix (tasks.read / tasks.write — see shared/roles.ts). All writes go
 * through sanitizeTask (shared/tasks.ts), so a forged payload can never set
 * an arbitrary XP amount, a javascript: URL or oversized text. Claims live
 * in taskClaims/{taskId}/{uid} (server-written only, by the rewards claim
 * dispatcher after a successful grant) and feed the completion statistics.
 */
import { handle, requireUser, assertPost, rtdb, HttpError } from "../lib/firebase";
import { assertRole } from "./platform-guard";
import { sanitizeTask, slugifyTaskId } from "../../../shared/tasks";
function bodyOf(req) {
    const raw = typeof req.body === "string" ? (() => { try {
        return JSON.parse(req.body);
    }
    catch {
        return {};
    } })() : req.body;
    return raw || {};
}
async function readTasks() {
    return ((await rtdb().ref("tasks").get()).val() || {});
}
export default handle(async (req, res) => {
    const action = String(new URL(req.url || "/", "http://localhost").searchParams.get("action") ||
        bodyOf(req)?.action ||
        "");
    // ----- list (owner view: tasks + completion statistics) -----
    if (action === "tasks-list") {
        const user = await requireUser(req);
        const role = await (await import("../lib/platform")).getAdminRole(user);
        assertRole(role, "tasks.read");
        const tasks = await readTasks();
        const claims = ((await rtdb().ref("taskClaims").get()).val() || {});
        const stats = {};
        for (const [taskId, users] of Object.entries(claims || {})) {
            const usersMap = users || {};
            stats[taskId] = {
                claims: Object.keys(usersMap).length,
                xpPaid: Object.values(usersMap).reduce((s, c) => s + (Number(c?.xp) || 0), 0),
            };
        }
        return res.status(200).json({ ok: true, tasks, stats });
    }
    assertPost(req);
    // ----- create / edit (owner) -----
    if (action === "task-save") {
        const user = await requireUser(req);
        const role = await (await import("../lib/platform")).getAdminRole(user);
        assertRole(role, "tasks.write");
        const body = bodyOf(req);
        const existingId = typeof body?.id === "string" && body.id ? body.id : null;
        const existing = existingId ? (await rtdb().ref(`tasks/${existingId}`).get()).val() : null;
        if (existingId && !existing)
            throw new HttpError(404, "TASK_NOT_FOUND", "Unknown task");
        const clean = sanitizeTask(body, existing);
        if (!clean)
            throw new HttpError(400, "BAD_TASK", "Invalid task payload (title/url/platform/xp out of range)");
        // on CREATE the id can also be derived from the title; an explicit colliding
        // id is an edit, not a silent overwrite of a different task
        const id = existing ? existing.id : (typeof body?.id === "string" && body.id ? body.id : slugifyTaskId(clean.title));
        const collision = !existing && (await rtdb().ref(`tasks/${id}`).get()).val();
        if (collision)
            throw new HttpError(409, "TASK_EXISTS", "A task with this id already exists");
        await rtdb().ref(`tasks/${id}`).set({ ...clean, id });
        return res.status(200).json({ ok: true, task: { ...clean, id } });
    }
    // ----- delete (owner) — safe: the task node goes away, claim history stays
    // (xpGrants markers + taskClaims stats are never wiped, so a deleted task
    // can never be re-claimed to farm XP and the audit trail survives) -----
    if (action === "task-delete") {
        const user = await requireUser(req);
        const role = await (await import("../lib/platform")).getAdminRole(user);
        assertRole(role, "tasks.write");
        const id = String(bodyOf(req)?.id || "");
        if (!/^[a-z0-9][a-z0-9-]{2,48}$/.test(id))
            throw new HttpError(400, "BAD_TASK", "Unknown task");
        await rtdb().ref(`tasks/${id}`).remove();
        return res.status(200).json({ ok: true });
    }
    throw new HttpError(400, "BAD_ACTION", "Unknown tasks action");
});
