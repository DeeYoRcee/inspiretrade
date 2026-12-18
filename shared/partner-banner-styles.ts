/**
 * P184 (owner) — PARTNER PROMO BANNER ART DIRECTIONS (shared prompt system).
 *
 * THE OLD GENERATOR (P181/P182) was a browser-canvas painter: seeded gradients,
 * rectangles and bokeh dots drawn with Canvas2D. No matter how layered, that is
 * template art — flat, repetitive and generic. The new pipeline generates REAL
 * AI artwork server-side (image-generation model via the project's Z.AI image
 * endpoint) from THESE art-directed prompts.
 *
 * This module is the single source for:
 *   · the four distinct art directions (style base prompts),
 *   · eight composition variants per style (camera, subject placement,
 *     environment architecture, focal point) so every regeneration produces a
 *     GENUINELY different picture, not a re-tinted background,
 *   · format composition notes for 16:9 / 1:1 / 9:16 with a reserved
 *     negative-space zone for the website's HTML promo overlay,
 *   · the hard NO-TEXT rule and the quality directives.
 *
 * Pure and dependency-free: shared by the server endpoint (api/_src/referral/
 * partner-banner-generate.ts) and the client UI, and unit-tested.
 */

export type BannerTemplate = "neon-trading" | "black-luxury" | "finance-3d" | "market-terminal";
export type BannerFormat = "landscape" | "square" | "vertical";

export const BANNER_TEMPLATES: { id: BannerTemplate; label: string; desc: string }[] = [
  { id: "neon-trading", label: "Neon Trading", desc: "Futuristic 3D market hall, luminous candlestick towers, electric-blue light trails" },
  { id: "black-luxury", label: "Black Luxury", desc: "Glossy black studio, chrome and titanium monoliths, premium reflections" },
  { id: "finance-3d", label: "3D Finance", desc: "Floating metallic coins, layered glass, blue energy ribbons" },
  { id: "market-terminal", label: "Market Terminal", desc: "Institutional trading room, layered chart screens, dark professional atmosphere" },
];

/** provider image size per advertising format (supported sizes of the endpoint) */
export const BANNER_FORMATS: { id: BannerFormat; label: string; desc: string; size: string; aspectCss: string }[] = [
  { id: "landscape", label: "16:9 Banner", desc: "Landscape promotional banner (websites, Telegram posts)", size: "1344x768", aspectCss: "aspect-[16/9]" },
  { id: "square", label: "1:1 Post", desc: "Square social media artwork (Instagram feed)", size: "1024x1024", aspectCss: "aspect-square" },
  { id: "vertical", label: "9:16 Story", desc: "Vertical promotional artwork (stories, reels, shorts)", size: "768x1344", aspectCss: "aspect-[9/16]" },
];

export const bannerFormatById = (id: string) => BANNER_FORMATS.find((f) => f.id === id);

/* ─────────────────────────── style base directions ─────────────────────────── */

const STYLE_BASE: Record<BannerTemplate, string> = {
  // A — NEON TRADING
  "neon-trading":
    "Sophisticated futuristic cryptocurrency trading hall rendered in deep 3D: several towering translucent glass candlestick structures with luminous blue-and-white glowing bodies and thin bright wicks, rising at different heights from a polished black glass floor with realistic mirror reflections; layered curved glass trading panels floating in mid-air showing only abstract glowing line-charts and shape clusters (no readable content); volumetric electric-blue light trails sweeping through the scene, subtle fog, tiny floating light particles; deep architectural environment with distant neon-blue columns fading into darkness; cinematic depth of field, strong contrast between darkness and electric blue glow",
  // B — BLACK LUXURY
  "black-luxury":
    "Premium luxury-finance advertising scene in a deep glossy black studio: elegant 3D geometric structures — a polished chrome monolith, brushed titanium slabs, a faceted obsidian prism and thin brushed-aluminum rings — arranged as an expensive still-life composition; carefully controlled neon-blue rim-light highlights tracing the metal edges; dramatic studio lighting with soft gradient falloff, realistic ray-traced reflections and refractions on every metallic and glass surface; faint blue haze near the floor, pitch-black background with a subtle vignette; sophisticated, expensive, minimal but rich art direction",
  // C — 3D FINANCE
  "finance-3d":
    "Detailed three-dimensional financial environment: a constellation of floating minted-metal coins rendered as abstract blank discs (brushed gold-silver-blue alloy, NO symbols, NO numbers, NO engravings) orbiting at different depths; abstract financial structures — ascending staircases of glass slabs, a spiral of thin metal arcs, stacked translucent blocks suggesting growth; layered crystal-clear glass panels catching caustic light; electric-blue energy ribbons flowing between objects, soft blue volumetric glow; rich 3D geometry with realistic material details: micro-scratches on metal, frosted glass edges, specular highlights; cinematic studio lighting on a dark stage",
  // D — MARKET TERMINAL
  "market-terminal":
    "Professional institutional trading environment at night: a perspective arrangement of multiple large curved monitor displays floating in a dark trading room, every screen showing ONLY abstract candlestick visualizations — glowing green and blue wax-free chart columns with thin wicks over faint grid lines, with NO caption bars, NO menu strips, NO text rows at screen edges, NO axis numbers; layered terminal screens at different depths, some angled away creating strong perspective; dark professional atmosphere with subtle blue screen illumination spilling onto a brushed-metal desk surface; reflections of the screens on glossy surfaces, thin volumetric light beams, quiet high-tech mood; cinematic composition with deep visual depth",
};

/* ─────────────── composition variants — a NEW picture every time ─────────────── */

const VARIANTS: Record<BannerTemplate, string[]> = {
  "neon-trading": [
    "Low wide-angle camera close to the floor looking up, the tallest candlestick tower dominating the left third of the frame, light trails curving from the foreground right into the depth, reflections stretching toward the viewer",
    "Elevated three-quarter view from above the panels, the glass chart-column cluster arranged in a diagonal from bottom-right to center-left, a deep corridor of glowing columns receding into the far background",
    "Eye-level centered corridor composition: symmetrical rows of glass candlesticks framing a bright focal tower at the vanishing point, light trails sweeping along both walls",
    "Close-up macro angle on one candlestick group in the foreground right, sharp glowing details and caustics, the rest of the hall dissolving into blurred bokeh depth behind",
    "Dutch-angle dynamic composition, the towers leaning through the frame from bottom-left to top-right, a wide blue light river flowing underneath, particles suspended mid-air",
    "Side-profile cinematic view along a wall of layered glass panels, the candlestick silhouettes overlapping in layered depth planes, a single beam of blue light cutting diagonally through fog",
    "Looking straight down a glowing marketplace aisle: candlestick towers line both sides like an avenue, the glossy floor mirroring them into a symmetrical vertical composition",
    "Wide establishing shot with the market hall occupying the lower two thirds and a vast dark architectural ceiling above, thin neon-blue arches, the focal cluster glowing at the golden-ratio point",
  ],
  "black-luxury": [
    "Single hero chrome monolith standing slightly right of center on a mirror-black floor, two smaller titanium slabs flanking it, one thin blue rim-light from the left, vast negative space on the left half",
    "Isometric arrangement of faceted obsidian and brushed-aluminum geometry floating in a diagonal line, each piece catching a different blue edge-light, pitch-black background",
    "Overhead studio still-life on a glossy black platform, concentric metal rings around a central chrome prism, soft blue gradient pooling beneath",
    "Low dramatic angle looking up at a tall brushed-titanium slab, chrome sphere resting at its base, a controlled blue strip-light glowing along the wall behind",
    "Composition of three staggered black-glass panels with polished metal frames receding to the right, thin blue light lines tracing their edges, reflections doubling every shape",
    "Close luxury product-shot angle: a polished chrome torus interlocked with a matte obsidian cube on a reflective pedestal, dramatic blue kicker light from behind",
    "Wide architectural composition with the metallic structures arranged like a minimalist city skyline on a black glass horizon, subtle blue horizon glow separating floor and void",
    "Floating cluster of small chrome and titanium geometric shards orbiting a central glowing blue filament, shot from a three-quarter angle, dust particles catching the light",
  ],
  "finance-3d": [
    "Coins ascending in a rising spiral around a central glass column, camera at a low three-quarter angle, blue energy ribbon wrapping upward, negative space in the upper left",
    "A wide arc of coins launching from the bottom-left toward the upper-right corner with motion-trail light, layered glass slabs stepping up beneath them",
    "Centered hero stack: three oversized blank coins balanced on a frosted-glass pedestal, smaller coins hovering around, blue caustic light pooling on the floor",
    "Deep-perspective composition: coins receding in a tunnel-like formation toward a bright blue focal glow at the vanishing point, glass panels lining the path",
    "Overhead view of coins scattered mid-air above a reflective black surface, forming an abstract rising chart-like curve of metallic discs",
    "Side view of a coin waterfall — a vertical stream of discs falling in slow motion past layered glass shelves, one thin blue beam illuminating the stream",
    "Coins clustered around an abstract toroidal energy loop in the center, arcs of light connecting them, shot from a dramatic low angle with strong foreground bokeh",
    "Minimal composition with one giant blank coin dominating the right half in sharp detail, a constellation of tiny coins drifting left, soft blue atmosphere between",
  ],
  "market-terminal": [
    "Straight-on view down a row of three curved monitors stepped in depth, each showing abstract glowing candlestick columns, reflections rippling across the desk in the foreground",
    "Over-the-shoulder perspective from behind an empty seat: a large central screen plus two angled side screens forming a cockpit of charts, blue glow filling the dark room",
    "Extreme wide shot of a curved wall of displays arranged in an arc, candlestick patterns glowing at different brightness levels, a thin aisle of light leading to them",
    "Close-up on one terminal screen edge with extreme depth of field, the abstract chart melting into bokeh, two further screens floating softly out of focus behind",
    "High angle looking across multiple layered desks of floating screens, rows of glowing charts diminishing into darkness, subtle blue haze stratifying the depth planes",
    "Diagonal composition with one dominant angled screen from bottom-left to center-right, its abstract candlesticks oversized and detailed, secondary screens tiny in the deep background",
    "Symmetrical setup: a central primary monitor flanked by two mirrored side displays, thin vertical light strips between them, everything reflected perfectly on the glossy black desk",
    "Panoramic trading-room view at night, the screens forming a glowing horizon line across the middle of the frame, darkness above and brushed metal below",
  ],
};

/* ─────────────────────── format composition notes ─────────────────────── */

const FORMAT_NOTE: Record<BannerFormat, string> = {
  landscape:
    "Wide horizontal 16:9 cinematic composition with strong left-to-right flow; the focal subject sits off-center and a calm, darker negative-space zone is reserved on one side for a promotional text overlay added later by the website",
  square:
    "Balanced square 1:1 composition; the hero subject is centered with breathing room, and the top and bottom bands stay calm and dark as negative space for a promotional text overlay added later",
  vertical:
    "Tall vertical 9:16 composition; the subject rises through the frame from the lower third, and the upper third stays calm and dark as negative space for a promotional text overlay added later",
};

/* ─────────────────────── quality + hard no-text rules ─────────────────────── */

export const BANNER_QUALITY_RULES =
  "Ultra-detailed professional fintech advertising artwork, premium 3D render quality, physically-based materials with realistic reflections, refractions, glass and metal, cinematic studio lighting, strong depth and atmosphere, sharp focus, high contrast, rich black-and-electric-blue color grading, clean balanced art direction, 8k advertising campaign quality";

export const BANNER_NO_TEXT_RULES =
  "Strictly no text of any kind: no words, no letters, no numbers, no typography, no logos, no watermarks, no brand marks, no labels, no captions, no signatures; no CJK characters, no Chinese/Japanese/Korean glyphs, no Arabic script, no currency symbols of any kind (no bitcoin mark, no dollar, euro or yen signs), no cryptocurrency logos or coin emblems; no gibberish pseudo-text strips or blurred fake words on screens either; every screen or panel shows only abstract glowing shapes and chart columns";

/** disambiguation + anti-generic guard appended to every prompt */
export const BANNER_NEGATIVE_RULES =
  "Wax candles, burning flames, candelabras and birthday candles are strictly forbidden — the word candlestick always means a market-chart column: a translucent glass bar with a thin bright wick line, exactly like a trading chart; forbidden: empty flat gradients, plain abstract backgrounds, one lone lonely object, cheap stock-art look, blurry low-resolution rendering";

const ANTI_GENERIC =
  "Rich detailed composition with multiple carefully arranged elements — NOT an empty gradient, not a plain abstract background, not a single lone object";

/** the full prompt for one generation (style + composition variant + format) */
export function buildBannerPrompt(template: BannerTemplate, format: BannerFormat, variant: number): string {
  const list = VARIANTS[template];
  const composition = list[((variant % list.length) + list.length) % list.length];
  return [
    STYLE_BASE[template],
    `Composition for this exact image: ${composition}.`,
    FORMAT_NOTE[format],
    ANTI_GENERIC,
    BANNER_NO_TEXT_RULES,
    BANNER_NEGATIVE_RULES,
    BANNER_QUALITY_RULES,
  ].join(". ");
}

/** number of distinct compositions per style */
export const bannerVariantCount = (template: BannerTemplate): number => VARIANTS[template].length;

/** deterministic-ish variant picker for a regeneration seed (server picks freely) */
export function pickBannerVariant(template: BannerTemplate, seed: number): number {
  const n = bannerVariantCount(template);
  return Math.abs(Math.floor(seed)) % n;
}
