"""P184 — Task B client patches: partner-api + PartnerSection + i18n (4 langs)."""
import re

# ============ 1) partner-api.ts ============
p = 'client/src/lib/partner-api.ts'
s = open(p, encoding='utf-8').read()

old = '''/** P181 — a saved promo banner row (content-addressed public media). */
export interface PartnerBannerRow {
  hash: string;
  code: string;
  template: string;
  seed: number;
  bytes: number;
  at: number;
  url: string;
}'''
new = '''/** P181 — a saved promo banner row (content-addressed public media). */
export interface PartnerBannerRow {
  hash: string;
  code: string;
  template: string;
  seed: number;
  /** P184 — AI generations carry the composition variant + ad format too */
  variant?: number;
  format?: string;
  bytes: number;
  at: number;
  url: string;
}'''
assert s.count(old) == 1
s = s.replace(old, new)

old = '''/** P181 — save a generated promo banner (own promo code only, server-checked).
 *  Content-addressed: re-saving the identical image is idempotent (same hash). */
export function savePartnerBanner(args: { code: string; template: string; seed: number; data: string }) {
  return authedFetch<{
    ok: true;
    banner: { hash: string; code: string; template: string; seed: number; mime: string; bytes: number; at: number; url: string };
  }>("/api/referral?action=partner-banner-save", args);
}'''
new = old + '''

/** P184 (owner) — generate REAL AI banner artwork server-side. The artwork is
 *  painted from art-directed prompts (4 styles × 8 compositions × 3 formats),
 *  saved content-addressed immediately, and returned as a data URL for the
 *  instant preview — no second upload, no fake success on failure. */
export function generatePartnerBanner(args: { template: string; format: string }) {
  return authedFetch<{
    ok: true;
    banner: { hash: string; code: string; template: string; seed: number; variant?: number; format?: string; mime: string; bytes: number; at: number; url: string };
    dataUrl: string;
  }>("/api/referral?action=partner-banner-generate", args);
}'''
assert s.count(old) == 1
s = s.replace(old, new)
open(p, 'w', encoding='utf-8').write(s)
print("partner-api ok")

# ============ 2) language-context.tsx (4 languages) ============
p = 'client/src/lib/language-context.tsx'
s = open(p, encoding='utf-8').read()

LANG = {
    'en': {
        'hint_old': 'Pick a style, tweak it with Regenerate, then save — the banner is tied to your promo code and stays on your dashboard.',
        'hint_new': 'Pick a style and a format — the AI paints a fresh professional banner; it is tied to your promo code and stays on your dashboard.',
        'gen_old': 'Rendering banner…',
        'gen_new': 'AI is painting your banner…',
        'genBtn': 'Generate artwork',
        'style': 'Style',
        'format': 'Format',
        'genHint': 'The AI paints a genuinely new composition every time — regenerate until it fits your campaign.',
    },
    'ru': {
        'hint_old': 'Выберите стиль, обновите через «Пересоздать» и сохраните — баннер привязан к вашему промокоду и остаётся в кабинете.',
        'hint_new': 'Выберите стиль и формат — ИИ нарисует новый профессиональный баннер; он привязан к вашему промокоду и остаётся в кабинете.',
        'gen_old': 'Создание баннера…',
        'gen_new': 'ИИ рисует ваш баннер…',
        'genBtn': 'Создать арт',
        'style': 'Стиль',
        'format': 'Формат',
        'genHint': 'ИИ каждый раз рисует новую профессиональную композицию — перегенерируйте, пока не подойдёт.',
    },
    'uz': {
        'hint_old': 'Pick a style, tweak it with Regenerate, then save — the banner is tied to your promo code and stays on your dashboard.',
        'hint_new': 'Uslub va formatni tanlang — AI yangi professional banner chizadi; banner promokodingizga bog‘lanadi va hisobingizda qoladi.',
        'gen_old': 'Rendering banner…',
        'gen_new': 'AI banneringizni chizmoqda…',
        'genBtn': 'Rasm yaratish',
        'style': 'Uslub',
        'format': 'Format',
        'genHint': 'AI har safar butunlay yangi kompozitsiya chizadi — kampaniyangizga moslaguncha qayta yarating.',
    },
    'ar': {
        'hint_old': 'Pick a style, tweak it with Regenerate, then save — the banner is tied to your promo code and stays on your dashboard.',
        'hint_new': 'اختر النمط والصيغة ودع الذكاء الاصطناعي يرسم بانر احترافياً جديداً — يرتبط البانر برمزك الترويجي ويبقى في حسابك.',
        'gen_old': 'Rendering banner…',
        'gen_new': 'الذكاء الاصطناعي يرسم بانرك…',
        'genBtn': 'إنشاء الصورة',
        'style': 'النمط',
        'format': 'الصيغة',
        'genHint': 'يرسم الذكاء الاصطناعي تكويناً جديداً في كل مرة — أعد التوليد حتى يناسب حملتك.',
    },
}

for code, d in LANG.items():
    hint_old = f'    bannerHint: "{d["hint_old"]}",'
    hint_new = f'    bannerHint: "{d["hint_new"]}",\n    bannerStyle: "{d["style"]}",\n    bannerFormat: "{d["format"]}",\n    bannerGenerate: "{d["genBtn"]}",\n    bannerGenHint: "{d["genHint"]}",'
    n = s.count(hint_old)
    assert n >= 1, f'{code} hint not found ({n})'
    s = s.replace(hint_old, hint_new, 1)
    gen_old = f'    bannerGenerating: "{d["gen_old"]}",'
    gen_new = f'    bannerGenerating: "{d["gen_new"]}",'
    m = s.count(gen_old)
    assert m >= 1, f'{code} generating not found ({m})'
    s = s.replace(gen_old, gen_new, 1)
open(p, 'w', encoding='utf-8').write(s)
print("language-context ok")

# ============ 3) PartnerSection.tsx ============
p = 'client/src/components/profile/PartnerSection.tsx'
s = open(p, encoding='utf-8').read()

old = '''// P181 (owner) — the promo banner generator: browser-canvas campaign art
import { BANNER_TEMPLATES, bannerFileName, renderPartnerBanner, type BannerTemplate } from "@/lib/partner-banner";'''
new = '''// P184 (owner) — the promo banner generator: REAL AI artwork. The art
// directions, formats and composition variants live in the SHARED module
// (the same source the server prompt builder uses) — no more canvas painter.
import { BANNER_TEMPLATES, BANNER_FORMATS, bannerFormatById, type BannerTemplate, type BannerFormat } from "@shared/partner-banner-styles";'''
assert s.count(old) == 1
s = s.replace(old, new)

old = '''  checkPromoCode, fetchPartnerInfo, requestPartnerWithdrawal, savePartnerBanner, setPartnerPromo,'''
new = '''  checkPromoCode, fetchPartnerInfo, generatePartnerBanner, requestPartnerWithdrawal, savePartnerBanner, setPartnerPromo,'''
assert s.count(old) == 1
s = s.replace(old, new)

start = s.index('/**\n * P181 (owner) — PROMO BANNER GENERATOR.')
end = s.index('function PromoEditor({ current, onDone }')
block = '''/**
 * P184 (owner) — PROMO BANNER GENERATOR: REAL AI ARTWORK. The old version
 * painted seeded gradients with Canvas2D (template art — the owner rejected
 * it as generic). Now every banner is painted by the image-generation model
 * server-side from art-directed prompts (shared/partner-banner-styles.ts):
 * 4 styles × 8 composition variants × 3 formats, hard no-text rule. The
 * generation IS the save (content-addressed server-side); the website still
 * overlays the promo facts (code, name, CTA) as HTML — the artwork file
 * itself contains no text at all. Failures surface as real errors — never a
 * fake preview.
 */
function PromoBannerCard({ data, onRefetch }: { data: PartnerInfo; onRefetch: () => void }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const code = data.promoCode || "";
  const [template, setTemplate] = useState<BannerTemplate>("neon-trading");
  const [format, setFormat] = useState<BannerFormat>("landscape");
  const [preview, setPreview] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState("image/png");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const savedBanners: PartnerBannerRow[] = data.banners ?? [];
  const fmt = bannerFormatById(format)!;
  // the currently previewed artwork is persisted content-addressed — show the
  // saved badge as soon as a generation succeeded for THIS style+format
  const existing = savedBanners.find((b) => b.template === template && (b.format ?? "landscape") === format && b.code === code);

  const generate = async () => {
    if (generating) return;
    setGenerating(true);
    setGenError(null);
    try {
      const r = await generatePartnerBanner({ template, format });
      setPreview(r.dataUrl);
      setPreviewMime(r.banner?.mime || "image/png");
      onRefetch(); // the generation was already saved server-side
      toast({ title: t("bannerSaved") });
    } catch (e: any) {
      setGenError(String(e?.message || e).slice(0, 160));
    } finally {
      setGenerating(false);
    }
  };

  const extFor = (mime: string) => (mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "png");
  const fileName = () => `inspiretrade-${code}-${template}-${format}.${extFor(previewMime)}`;

  const download = () => {
    if (!preview) return;
    const a = document.createElement("a");
    a.href = preview;
    a.download = fileName();
    a.click();
  };

  const share = async () => {
    if (!preview || shareBusy) return;
    setShareBusy(true);
    try {
      const blob = await (await fetch(preview)).blob();
      const file = new File([blob], fileName(), { type: previewMime });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] }) && typeof navigator.share === "function") {
        await navigator.share({ files: [file], title: "InspireTrade", text: `Join InspireTrade with my code ${code}` });
      } else {
        await navigator.clipboard.writeText(`${window.location.origin}/?ref=${code}`);
        toast({ title: t("bannerShareLinkCopied") });
      }
    } catch (e: any) {
      if (!/AbortError|aborted/i.test(String(e?.name || e?.message || ""))) {
        toast({ title: t("bannerError"), description: String(e?.message || "").slice(0, 140), variant: "destructive" });
      }
    } finally {
      setShareBusy(false);
    }
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-border/60 bg-background/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
          <ImageIcon className="h-3.5 w-3.5" />{t("bannerTitle")}
        </p>
        {existing && (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
            <BadgeCheck className="h-3 w-3" />{t("bannerSaved")}
          </span>
        )}
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground">{t("bannerHint")}</p>

      {/* style chips — the four ART DIRECTIONS (each its own prompt family) */}
      <div className="flex flex-wrap gap-1.5">
        {BANNER_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => setTemplate(tpl.id)}
            aria-pressed={template === tpl.id}
            title={tpl.desc}
            className={cnChip(template === tpl.id)}
          >
            <Sparkles className="h-3 w-3" />{tpl.label}
          </button>
        ))}
      </div>

      {/* format chips — 16:9 / 1:1 / 9:16 advertising formats */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{t("bannerFormat")}:</span>
        {BANNER_FORMATS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFormat(f.id)}
            aria-pressed={format === f.id}
            title={f.desc}
            className={cnChip(format === f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* preview — the REAL AI-painted banner (data URL from the provider) */}
      <div className={cn("relative mx-auto w-full overflow-hidden rounded-xl border border-border/60 bg-black/60", fmt.aspectCss)}>
        {preview ? (
          <img
            src={preview}
            alt={t("bannerTitle")}
            className="absolute inset-0 h-full w-full object-cover"
            loading="lazy"
          />
        ) : genError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center">
            <span className="text-[11px] leading-snug text-red-400">{t("bannerError")}: {genError}</span>
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 border border-dashed border-border/60 px-4 text-center">
            <Sparkles className="h-5 w-5 text-primary/70" />
            <p className="text-[11px] leading-snug text-muted-foreground">{t("bannerGenHint")}</p>
          </div>
        )}
        {/* P184 — the PROMO INFORMATION LAYER is rendered BY THE WEBSITE as a
            separate HTML overlay: the artwork file itself contains NO text. */}
        {preview && !generating && !genError && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-t from-black/50 via-transparent to-black/35">
            <p className="text-[9px] font-semibold uppercase tracking-[0.3em] text-white/75 sm:text-[11px]">Partner Program</p>
            <p className="font-number text-3xl font-black tracking-[0.14em] text-white drop-shadow-[0_0_18px_rgba(22,119,255,0.85)] sm:text-5xl">
              {data.promoCode}
            </p>
            {data.application?.name && (
              <p className="text-xs font-semibold text-white/90 sm:text-sm">by {data.application.name}</p>
            )}
            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#3d8bff] to-[#0a54d0] px-3 py-1 text-[10px] font-bold text-white shadow-[0_0_18px_rgba(22,119,255,0.55)] sm:text-xs">
              Join InspireTrade →
            </span>
            <p className="text-[9px] font-semibold text-[#a9c6ff]/85 sm:text-[11px]">inspiretrade.app/?ref={data.promoCode}</p>
          </div>
        )}
        {generating && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <span className="text-[11px] text-muted-foreground">{t("bannerGenerating")}</span>
          </div>
        )}
      </div>
      {genError && preview && (
        <div className="flex items-center justify-between gap-2 bg-red-500/10 px-3 py-2">
          <span className="min-w-0 truncate text-[11px] text-red-400">{genError}</span>
        </div>
      )}

      {/* actions: generate / regenerate · download · share (saving is automatic) */}
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" className="rounded-xl" disabled={generating} onClick={generate}>
          {generating ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : preview ? <RefreshCw className="mr-2 h-3.5 w-3.5" /> : <Sparkles className="mr-2 h-3.5 w-3.5" />}
          {preview ? t("bannerRegenerate") : t("bannerGenerate")}
        </Button>
        <Button variant="outline" size="sm" className="rounded-xl" disabled={!preview} onClick={download}>
          <Download className="mr-2 h-3.5 w-3.5" />{t("bannerDownload")}
        </Button>
        <Button variant="outline" size="sm" className="rounded-xl" disabled={!preview || shareBusy} onClick={share}>
          {shareBusy ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Share2 className="mr-2 h-3.5 w-3.5" />}
          {t("bannerShare")}
        </Button>
      </div>

      {/* previously saved banners — persistence proof, tap to open */}
      {savedBanners.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{t("bannerSavedList")}</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {savedBanners.map((b) => (
              <a
                key={b.hash}
                href={b.url}
                target="_blank"
                rel="noreferrer"
                title={`${b.template}${b.format ? ` · ${b.format}` : ""} · ${new Date(b.at).toLocaleString()}`}
                className="h-14 w-24 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-black/40 transition-colors hover:border-primary/60"
              >
                <img src={b.url} alt={b.template} className="h-full w-full object-cover" loading="lazy" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function cnChip(active: boolean): string {
  return [
    "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors",
    active
      ? "border-primary/60 bg-primary/10 text-primary"
      : "border-border/60 text-muted-foreground hover:text-foreground",
  ].join(" ");
}

'''
s = s[:start] + block + s[end:]
open(p, 'w', encoding='utf-8').write(s)
print("PartnerSection ok")
