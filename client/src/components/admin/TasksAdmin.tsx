/**
 * P117 — OWNER PANEL → TASKS MANAGEMENT. Full CRUD over the Rewards task
 * engine (shared/tasks.ts → /api/admin?action=tasks-list|task-save|
 * task-delete, role matrix tasks.read/tasks.write enforced SERVER-side):
 * create, edit, activate/deactivate, safe delete (claim history + XP markers
 * survive so a deleted task can never be re-farmed) and completion
 * statistics per task. P117.1 — there is deliberately NO approve/reject
 * workflow: rewards are granted automatically at claim time.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, Loader2, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { TASK_PLATFORMS, type TaskDef, type TaskPlatform } from "@shared/tasks";

interface TasksAdminResponse {
  ok: boolean;
  tasks: TaskDef[];
  stats: Record<string, { claims: number; xpPaid: number }>;
}

const EMPTY_FORM = { id: null as string | null, title: "", desc: "", platform: "instagram" as TaskPlatform, url: "https://", xp: 20, active: true };

export function TasksAdminSection() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY_FORM);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["adminTasks"],
    staleTime: 15_000,
    queryFn: async (): Promise<TasksAdminResponse> => {
      const out = await authedFetch<TasksAdminResponse>("/api/admin?action=tasks-list", {});
      return { ok: !!out?.ok, tasks: Array.isArray(out?.tasks) ? out.tasks : [], stats: out?.stats || {} };
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {
        title: form.title.trim(),
        desc: form.desc.trim(),
        platform: form.platform,
        url: form.url.trim(),
        xp: Number(form.xp),
        active: form.active,
      };
      if (form.id) payload.id = form.id;
      return authedFetch<{ ok: boolean }>("/api/admin?action=task-save", payload);
    },
    onSuccess: () => {
      toast({ title: t("adminTaskSaved") });
      setForm(EMPTY_FORM);
      void qc.invalidateQueries({ queryKey: ["adminTasks"] });
    },
    onError: () => toast({ title: t("serverError"), variant: "destructive" }),
  });

  const toggle = useMutation({
    mutationFn: async (task: TaskDef) =>
      authedFetch<{ ok: boolean }>("/api/admin?action=task-save", {
        id: task.id, title: task.title, desc: task.desc, platform: task.platform,
        url: task.url, xp: task.xp, active: !task.active,
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["adminTasks"] }),
    onError: () => toast({ title: t("serverError"), variant: "destructive" }),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => authedFetch<{ ok: boolean }>("/api/admin?action=task-delete", { id }),
    onSuccess: () => {
      toast({ title: t("adminTaskDeleted") });
      void qc.invalidateQueries({ queryKey: ["adminTasks"] });
    },
    onError: () => toast({ title: t("serverError"), variant: "destructive" }),
  });

  // keep the form url default in sync when switching platforms (nice-to-have)
  useEffect(() => { /* no-op placeholder — url is fully owner-controlled */ }, [form.platform]);

  const tasks = data?.tasks ?? [];
  const stats = data?.stats ?? {};
  const valid = form.title.trim().length > 0 && /^https?:\/\/.+/.test(form.url.trim()) && Number(form.xp) >= 1 && Number(form.xp) <= 10000;

  return (
    <div className="space-y-4">
      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg"><CalendarCheck className="h-5 w-5 text-primary" />{t("adminTasksTab")}</CardTitle>
          <p className="pt-1 text-xs text-muted-foreground">{t("adminTasksHint")}</p>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* editor */}
          <div className="rounded-xl border border-border/50 bg-card/40 p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{form.id ? t("adminTaskEdit") : t("adminTaskNew")}</p>
              {form.id && (
                <Button size="sm" variant="ghost" className="h-7 rounded-lg text-xs" onClick={() => setForm(EMPTY_FORM)}>
                  <Plus className="mr-1 h-3.5 w-3.5" />{t("adminTaskNew")}
                </Button>
              )}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5 sm:col-span-2">
                <span className="text-[11px] text-muted-foreground">{t("adminTaskTitle")}</span>
                <Input className="rounded-xl" value={form.title} maxLength={90} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Follow InspireTrade on Instagram" />
              </label>
              <label className="space-y-1.5 sm:col-span-2">
                <span className="text-[11px] text-muted-foreground">{t("adminTaskDesc")}</span>
                <Input className="rounded-xl" value={form.desc} maxLength={400} onChange={(e) => setForm((f) => ({ ...f, desc: e.target.value }))} />
              </label>
              <label className="space-y-1.5">
                <span className="text-[11px] text-muted-foreground">{t("adminTaskPlatform")}</span>
                <Select value={form.platform} onValueChange={(v) => setForm((f) => ({ ...f, platform: v as TaskPlatform }))}>
                  <SelectTrigger className="w-full rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TASK_PLATFORMS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </label>
              <label className="space-y-1.5">
                <span className="text-[11px] text-muted-foreground">{t("adminTaskXp")}</span>
                <Input className="rounded-xl" type="number" min={1} max={10000} value={form.xp} onChange={(e) => setForm((f) => ({ ...f, xp: Number(e.target.value) }))} />
              </label>
              <label className="space-y-1.5 sm:col-span-2">
                <span className="text-[11px] text-muted-foreground">{t("adminTaskUrl")}</span>
                <Input className="rounded-xl" value={form.url} onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))} placeholder="https://www.instagram.com/inspiretrade.site/" />
              </label>
              <label className="flex items-center gap-2 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
                  className="h-4 w-4 accent-emerald-500"
                />
                <span className="text-xs text-muted-foreground">{t("adminTaskActive")}</span>
              </label>
            </div>
            <Button size="sm" className="mt-3 w-full rounded-xl font-semibold sm:w-auto" disabled={!valid || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Plus className="mr-1.5 h-4 w-4" />}
              {form.id ? t("adminTaskEdit") : t("adminTaskSave")}
            </Button>
          </div>

          {/* list + stats */}
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t("adminTaskList")}</p>
            <Button size="sm" variant="ghost" className="h-7 rounded-lg" onClick={() => void refetch()}>
              <RefreshCw className={cn("h-3.5 w-3.5", isFetching && "animate-spin")} />
            </Button>
          </div>
          {isLoading ? (
            <div className="h-16 animate-pulse rounded-xl bg-secondary/40" />
          ) : tasks.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">{t("tasksNone")}</p>
          ) : (
            <div className="space-y-2">
              {tasks.map((task) => {
                const st = stats[task.id] || { claims: 0, xpPaid: 0 };
                return (
                  <div key={task.id} className="flex flex-col gap-2.5 rounded-xl border border-border/50 bg-card/40 px-3.5 py-3 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold">{task.title}</p>
                        <Badge variant="outline" className="border-primary/40 px-1.5 py-0 text-[10px] font-bold text-primary">+{task.xp} XP</Badge>
                        <Badge variant="outline" className={cn("px-1.5 py-0 text-[10px]", task.active ? "border-emerald-500/50 text-emerald-400" : "border-border/60 text-muted-foreground")}>
                          {task.active ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {task.platform} · <span className="font-number">{t("adminTaskCompletions")}: {st.claims}</span> · <span className="font-number">{t("adminTaskXpPaid")}: {st.xpPaid}</span>
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-1.5">
                      <Button size="sm" variant="outline" className="h-8 rounded-lg text-xs" onClick={() => setForm({ id: task.id, title: task.title, desc: task.desc, platform: task.platform, url: task.url, xp: task.xp, active: task.active })}>
                        <Pencil className="mr-1 h-3.5 w-3.5" />{t("adminTaskEdit")}
                      </Button>
                      <Button size="sm" variant="outline" className="h-8 rounded-lg text-xs" disabled={toggle.isPending} onClick={() => toggle.mutate(task)}>
                        {task.active ? t("adminTaskDeactivate") : t("adminTaskActivate")}
                      </Button>
                      <Button size="sm" variant="outline" className="h-8 rounded-lg border-red-500/40 text-xs text-red-400 hover:bg-red-500/10" disabled={remove.isPending} onClick={() => remove.mutate(task.id)}>
                        <Trash2 className="mr-1 h-3.5 w-3.5" />{t("adminTaskDelete")}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
