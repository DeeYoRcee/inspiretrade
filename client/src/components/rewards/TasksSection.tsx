/**
 * P117 — REWARDS → TASKS. A small config-driven promo-task engine mounted
 * as a section of the existing Rewards page (premium dark fintech cards):
 * each task shows its platform, description, XP reward, status and a
 * "Complete Task" action that opens the external link in a new tab and
 * claims the reward immediately (P117.1 — NO owner approval; the server
 * grants the configured XP exactly once per user through the same atomic
 * grantXpOnce engine every other XP source uses).
 *
 * The engine is NOT Instagram-specific: platform is a label + a URL. Future
 * tasks (Telegram, website visits, custom promos) are pure Owner Panel
 * configuration — see shared/tasks.ts + api/_src/admin/tasks.ts.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, CalendarCheck, ExternalLink, Globe, Instagram, Loader2, Send, Youtube } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import type { TaskDef, TaskPlatform } from "@shared/tasks";

/** platform → icon (config-driven; "custom"/"x" fall back to ExternalLink) */
const PLATFORM_ICON: Record<TaskPlatform, typeof Instagram> = {
  instagram: Instagram,
  telegram: Send,
  youtube: Youtube,
  website: Globe,
  x: ExternalLink,
  custom: ExternalLink,
};

interface TaskListResponse {
  ok: boolean;
  tasks: TaskDef[];
  claimed: Record<string, { xp: number; at: number }>;
}

export function TasksSection() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["rewardTasks", user?.uid],
    enabled: !!user,
    staleTime: 30_000,
    retry: 1,
    queryFn: async (): Promise<TaskListResponse> => {
      const out = await authedFetch<TaskListResponse>("/api/rewards/claim", { action: "task-list" });
      return { ok: !!out?.ok, tasks: Array.isArray(out?.tasks) ? out.tasks : [], claimed: out?.claimed || {} };
    },
  });

  const claim = useMutation({
    mutationFn: async (task: TaskDef) => {
      // open the official link FIRST (new tab / external browser), then claim
      window.open(task.url, "_blank", "noopener,noreferrer");
      return authedFetch<{ ok: boolean; granted?: boolean; gained?: number; reason?: string }>(
        "/api/rewards/claim",
        { action: "task-claim", taskId: task.id },
      );
    },
    onSuccess: (res, task) => {
      if (res?.granted) {
        toast({ title: t("tasksClaimOk").replace("{n}", String(task.xp)), description: task.title });
      } else {
        toast({ title: t("tasksAlready") });
      }
      void qc.invalidateQueries({ queryKey: ["rewardTasks", user?.uid] });
      void qc.invalidateQueries({ queryKey: ["economy", user?.uid] });
    },
    onError: () => {
      toast({ title: t("serverError"), variant: "destructive" });
    },
  });

  const tasks = data?.tasks ?? [];
  const claimed = data?.claimed ?? {};

  return (
    <Card className="glass-panel border-border/50">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <CalendarCheck className="h-5 w-5 text-primary" />
          {t("tasksTitle")}
        </CardTitle>
        <p className="pt-1 text-xs text-muted-foreground">{t("tasksHint")}</p>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="h-[68px] animate-pulse rounded-xl bg-secondary/40" />
            ))}
          </div>
        ) : tasks.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">{t("tasksNone")}</p>
        ) : (
          tasks.map((task) => {
            const done = claimed[task.id] != null;
            const Icon = PLATFORM_ICON[task.platform] ?? ExternalLink;
            return (
              <div
                key={task.id}
                className={cn(
                  "flex flex-col gap-3 rounded-xl border px-3.5 py-3 transition-colors sm:flex-row sm:items-center",
                  done ? "border-emerald-500/30 bg-emerald-500/[0.06]" : task.active ? "border-border/50 bg-card/40 hover:border-primary/40" : "border-border/30 bg-card/20 opacity-60",
                )}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/50 bg-secondary/40 text-primary">
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold leading-tight">{task.title}</p>
                    <Badge variant="outline" className="border-primary/40 bg-primary/10 px-1.5 py-0 text-[10px] font-bold text-primary">
                      +{task.xp} XP
                    </Badge>
                    {!task.active && (
                      <Badge variant="outline" className="border-border/50 px-1.5 py-0 text-[10px] text-muted-foreground">
                        {t("tasksInactive")}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{task.desc}</p>
                  <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground/70">{task.platform}</p>
                </div>
                {done ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-300">
                    <BadgeCheck className="h-4 w-4" />
                    {t("tasksCompleted")}
                  </span>
                ) : (
                  <Button
                    size="sm"
                    className="w-full shrink-0 rounded-xl font-semibold sm:w-auto"
                    disabled={!task.active || claim.isPending}
                    onClick={() => claim.mutate(task)}
                  >
                    {claim.isPending && claim.variables?.id === task.id ? (
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    ) : (
                      <ExternalLink className="mr-1.5 h-4 w-4" />
                    )}
                    {t("tasksComplete")}
                  </Button>
                )}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
