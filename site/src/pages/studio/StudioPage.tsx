import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildSVG,
  exportPNG,
  CATEGORIES,
  setBrandIcon,
  type Brand,
  type Category,
  type Facet,
  type FormatKey,
  type Params,
  type ThemeKey,
} from "@engines/nyuchi";
import { loadBrandIcons } from "../../lib/loadBrandIcons";
import ControlPanel from "./ControlPanel";
import Preview from "./Preview";
import { MINERALS } from "./minerals";

export type SurfaceMode = "auto" | ThemeKey;

export interface StudioState {
  eyebrow: string;
  title: string;
  dek: string;
  index: string;
  footnote: string;
  role: string;
  category: Category;
  format: FormatKey;
  layout: number;
  theme: SurfaceMode;
  lockup: boolean;
  lattice: boolean;
  brand: Brand;
  facet: Facet;
  angle: number;
  cleave: boolean;
  salt: number;
}

const INITIAL: StudioState = {
  eyebrow: "",
  title: "Seven minerals, one ecosystem",
  dek: "How the bundu palette carries meaning across every brand we build.",
  index: "",
  footnote: "",
  role: "",
  category: "cobalt",
  format: "ig",
  layout: 5,
  theme: "auto",
  lockup: true,
  lattice: true,
  brand: "nyuchi",
  facet: "diagonal",
  angle: 62,
  cleave: true,
  salt: 0,
};

const LAYOUT_NAMES: Record<number, string> = {
  1: "type",
  2: "anchor",
  3: "split",
  4: "halo",
  5: "mineral",
};

function fileBase(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 36);
  return base || "card";
}

function readDomTheme(): ThemeKey {
  if (typeof document === "undefined") return "light";
  return document.documentElement.getAttribute("data-theme") === "dark"
    ? "dark"
    : "light";
}

const StudioPage = () => {
  const [state, setState] = useState<StudioState>(INITIAL);
  const [domTheme, setDomTheme] = useState<ThemeKey>(readDomTheme);
  const [iconReady, setIconReady] = useState(false);

  /* Initial theme is already correct at mount: Base.astro's inline bootstrap
   * script sets `data-theme` from the persisted preference before first
   * paint, and the `useState(readDomTheme)` initializer above reads it. */

  /* Register every per-theme brand icon from the registry so lockups render
   * the right mark for the card's theme (e.g. gold bee on dark cards). */
  useEffect(() => {
    let cancelled = false;
    loadBrandIcons(setBrandIcon).then(() => {
      if (!cancelled) setIconReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const resolvedTheme: ThemeKey =
    state.theme === "auto" ? domTheme : state.theme;

  const params: Params = useMemo(
    () => ({
      format: state.format,
      layout: state.layout,
      theme: resolvedTheme,
      category: state.category,
      eyebrow: state.eyebrow,
      title: state.title,
      dek: state.dek,
      index: state.index,
      footnote: state.footnote,
      role: state.role,
      facet: state.facet,
      angle: state.angle,
      cleave: state.cleave,
      lattice: state.lattice,
      lockup: state.lockup,
      brand: state.brand,
      seedKey: state.title + state.category + state.layout + state.salt,
    }),
    [state, resolvedTheme],
  );

  const built = useMemo(() => {
    // iconReady is used as a dependency so that once the bee icon loads,
    // we re-run buildSVG to swap in the image href in the lockup.
    void iconReady;
    return buildSVG(params);
  }, [params, iconReady]);

  /* ── Theme toggle ── */
  const toggleTheme = useCallback(() => {
    const cur = readDomTheme();
    const next: ThemeKey = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("nyuchi-theme", next);
    setDomTheme(next);
  }, []);

  /* ── Downloads ── */
  const downloadSvg = useCallback(() => {
    const blob = new Blob([built.svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileBase(state.title)}-${state.format}-l${state.layout}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }, [built.svg, state.title, state.format, state.layout]);

  const [pngBusy, setPngBusy] = useState(false);
  const downloadPng = useCallback(async () => {
    setPngBusy(true);
    try {
      const blob = await exportPNG(built.svg, built.format, 2);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${fileBase(state.title)}-${state.format}-l${state.layout}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      console.error(err);
      alert("Export failed — see console.");
    } finally {
      setPngBusy(false);
    }
  }, [built.svg, built.format, state.title, state.format, state.layout]);

  /* WebMCP: expose the same download actions the UI buttons already call, so
   * an agent driving the browser can export a card without scraping the DOM.
   * Feature-detected — a silent no-op wherever document.modelContext doesn't
   * exist (i.e. every browser in this repo's test matrix today). */
  useEffect(() => {
    if (typeof document === "undefined" || !("modelContext" in document))
      return;
    const controller = new AbortController();
    document.modelContext?.registerTool(
      {
        name: "download_studio_card_svg",
        description:
          "Render and download the current Nyuchi Studio card as an SVG file.",
        inputSchema: { type: "object", properties: {} },
        execute: async () => {
          downloadSvg();
          return { status: "downloaded", format: "svg" };
        },
        annotations: { readOnlyHint: false },
      },
      { signal: controller.signal },
    );
    document.modelContext?.registerTool(
      {
        name: "download_studio_card_png",
        description:
          "Render and download the current Nyuchi Studio card as a PNG file.",
        inputSchema: { type: "object", properties: {} },
        execute: async () => {
          await downloadPng();
          return { status: "downloaded", format: "png" };
        },
        annotations: { readOnlyHint: false },
      },
      { signal: controller.signal },
    );
    return () => controller.abort();
  }, [downloadSvg, downloadPng]);

  /* ── Load mineral copy into the fields ── */
  const loadMineral = useCallback(() => {
    setState((s) => {
      const m = MINERALS[s.category];
      const def = CATEGORIES[s.category];
      return {
        ...s,
        title: def.name,
        dek: m.desc,
        index: m.idx,
        footnote: m.origin,
        role: m.role,
        eyebrow: "",
        layout: 5,
      };
    });
  }, []);

  const shuffle = useCallback(
    () => setState((s) => ({ ...s, salt: (s.salt + 1) | 0 })),
    [],
  );

  /* ── Meta strings ── */
  const catDef = CATEGORIES[state.category];
  /* Accent cards use the mineral's dark hex as their surface, so the meta
     dot shows the same hex there as on dark. */
  const dot = resolvedTheme === "light" ? catDef.light : catDef.dark;
  const seedStr = "seed " + ("00000000" + built.seed.toString(16)).slice(-8);
  const layoutStr = "L" + state.layout + " · " + LAYOUT_NAMES[state.layout];
  const exportStr = built.format.w * 2 + " × " + built.format.h * 2;

  const previewRef = useRef<HTMLDivElement | null>(null);

  /* Bump a resize signal so the Preview re-runs its fit math after layout changes. */
  const [resizeSignal, setResizeSignal] = useState(0);
  useEffect(() => {
    const onResize = () => setResizeSignal((n) => n + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <>
      <style>{studioCss}</style>
      <div className="nyuchi-studio">
        <ControlPanel
          state={state}
          setState={setState}
          onLoadMineral={loadMineral}
          onDownloadPng={downloadPng}
          onDownloadSvg={downloadSvg}
          onShuffle={shuffle}
          pngBusy={pngBusy}
        />
        <div className="ns-stage">
          <div className="ns-topbar">
            <button type="button" className="ns-topbtn" onClick={toggleTheme}>
              ◐ Theme
            </button>
          </div>
          <Preview
            ref={previewRef}
            svg={built.svg}
            formatW={built.format.w}
            formatH={built.format.h}
            resizeSignal={resizeSignal}
          />
          <div className="ns-meta">
            <div>
              <b>{built.format.name}</b> · <span>{built.format.label}</span> ·{" "}
              <span>{layoutStr}</span>
              <br />
              <span>
                <span className="ns-dot" style={{ background: dot }} />
                {catDef.name} · {state.role || catDef.role}
              </span>{" "}
              · <span>{seedStr}</span> · export <b>{exportStr}</b>
            </div>
            <div className="ns-actions">
              <button
                type="button"
                className="ns-btn-act ghost"
                onClick={shuffle}
                aria-label="Shuffle"
              >
                ↻
              </button>
              <button
                type="button"
                className="ns-btn-act ghost"
                onClick={downloadSvg}
              >
                SVG
              </button>
              <button
                type="button"
                className="ns-btn-act primary"
                onClick={downloadPng}
                disabled={pngBusy}
              >
                PNG
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

/* Scoped CSS for the studio. Uses design-token variables where sensible;
   falls back to the original studio's palette variables for chrome. */
const studioCss = `
.nyuchi-studio {
  --ns-fg: var(--foreground);
  --ns-fg2: var(--muted-foreground);
  --ns-bg: var(--background);
  --ns-panel: var(--surface);
  --ns-card: var(--overlay);
  --ns-line: var(--border);
  --ns-accent: var(--color-copper-raw);
  --ns-input: var(--input);
  /* Mzizi spacing layers: 14px text inset, 9px between controls, 7px from a
     label to its field, 21px for cards. Controls are drawn at 40px on a
     desktop; the token layer's hit-area pseudo-element grows each button to
     the 49px hit region, and the 9px gaps keep those regions from overlapping. */
  --ns-inset: var(--inset-floor);
  --ns-gap: 0.5625rem;
  --ns-label-gap: var(--gap-floor);
  --ns-card-pad: 1.3125rem;
  --ns-control: 2.5rem;
  display: flex;
  min-height: calc(100dvh - 4rem);
  background: var(--ns-bg);
  color: var(--ns-fg);
  font-family: var(--font-sans);
  font-size: var(--fs-small);
  line-height: var(--leading-floor);
}
.nyuchi-studio *,
.nyuchi-studio *::before,
.nyuchi-studio *::after { box-sizing: border-box; }

/* Panel */
.nyuchi-studio .ns-panel {
  width: 360px; flex-shrink: 0;
  background: var(--ns-panel);
  border-right: 1px solid var(--ns-line);
  padding: var(--ns-card-pad);
  overflow-y: auto;
  max-height: calc(100dvh - 4rem);
  position: sticky; top: 4rem;
}
.nyuchi-studio .ns-panel h1 { font-family: var(--font-serif); font-size: var(--fs-h5); font-weight: 700; margin: 0; line-height: var(--lh-h5); }
.nyuchi-studio .ns-tag {
  font-family: var(--font-mono); font-size: var(--fs-caption); color: var(--ns-fg2);
  margin: 2px 0 var(--ns-card-pad); display: block;
}
.nyuchi-studio .ns-grp { margin-bottom: var(--ns-card-pad); border-bottom: 1px solid var(--ns-line); padding-bottom: var(--ns-card-pad); }
.nyuchi-studio .ns-grp:last-child { border: none; margin-bottom: 0; }
.nyuchi-studio .ns-grp h2 {
  font-size: var(--fs-caption); text-transform: uppercase; letter-spacing: .1em;
  color: var(--ns-fg2); margin: 0 0 var(--ns-gap); font-family: var(--font-mono); font-weight: 600;
}
.nyuchi-studio label { display: block; font-size: var(--fs-caption); color: var(--ns-fg2); margin: var(--inset-floor) 0 var(--ns-label-gap); }
.nyuchi-studio .ns-grp h2 + label { margin-top: 0; }
.nyuchi-studio .ns-lab-row { display: flex; justify-content: space-between; align-items: baseline; gap: var(--ns-gap); }
.nyuchi-studio .ns-lab-row label { margin-bottom: var(--ns-label-gap); }
.nyuchi-studio .ns-lab-value { color: var(--ns-accent); font-family: var(--font-mono); font-size: var(--fs-caption); }
.nyuchi-studio input[type=text],
.nyuchi-studio textarea {
  display: block; width: 100%; min-height: var(--ns-control);
  background: var(--ns-input); border: 1px solid var(--ns-line); color: var(--ns-fg);
  border-radius: 10px; padding: 8px var(--ns-inset); font-family: var(--font-sans); font-size: var(--fs-small);
  line-height: var(--leading-floor); outline: none; transition: border-color .15s;
}
.nyuchi-studio input[type=text]:focus,
.nyuchi-studio textarea:focus { border-color: var(--ns-accent); }
.nyuchi-studio textarea { resize: vertical; }
.nyuchi-studio .ns-two { display: flex; gap: var(--ns-gap); }
.nyuchi-studio .ns-two > div { flex: 1; min-width: 0; }
.nyuchi-studio input[type=range] { display: block; width: 100%; min-height: var(--ns-control); accent-color: var(--ns-accent); margin: 0; }

/* Segmented choices: one row that wraps, every option a 40px pill. */
.nyuchi-studio .ns-seg { display: flex; flex-wrap: wrap; gap: var(--ns-gap); }
.nyuchi-studio label + .ns-seg { margin-top: 0; }
.nyuchi-studio .ns-seg button {
  flex: 1 1 auto; min-height: var(--ns-control); padding-inline: var(--ns-inset);
  background: var(--ns-input); border: 1px solid var(--ns-line);
  color: var(--ns-fg2); border-radius: 999px; font-size: var(--fs-caption); font-weight: 600;
  cursor: pointer; font-family: var(--font-mono); transition: .12s; white-space: nowrap;
}
.nyuchi-studio .ns-seg button.active { background: var(--ns-accent); color: #1a0d06; border-color: var(--ns-accent); }
.nyuchi-studio .ns-seg button:hover:not(.active) { color: var(--ns-fg); }

/* Palette: three chips a row, swatch over name. */
.nyuchi-studio .ns-palette { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ns-gap); }
.nyuchi-studio .ns-swatch-chip {
  display: flex; flex-direction: column; align-items: stretch; gap: var(--ns-label-gap);
  padding: 8px var(--ns-inset); min-width: 0;
  background: var(--ns-input); border: 1.5px solid transparent; border-radius: 10px; cursor: pointer;
  font-family: var(--font-sans); color: var(--ns-fg); transition: .12s;
}
.nyuchi-studio .ns-swatch-chip .ns-chip-color { display: block; width: 100%; height: 22px; border-radius: 5px; }
.nyuchi-studio .ns-swatch-chip .ns-chip-name { font-size: var(--fs-caption); text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nyuchi-studio .ns-swatch-chip.active { border-color: var(--ns-accent); }

.nyuchi-studio .ns-chk {
  display: flex; align-items: center; gap: var(--ns-gap); min-height: var(--ns-control);
  margin: var(--ns-label-gap) 0 0; font-size: var(--fs-small); color: var(--ns-fg); cursor: pointer;
}
.nyuchi-studio .ns-chk input { width: 18px; height: 18px; margin: 0; accent-color: var(--ns-accent); }

.nyuchi-studio .ns-act {
  display: flex; align-items: center; justify-content: center; width: 100%; min-height: var(--ns-control);
  padding-inline: var(--ns-inset); margin-top: var(--ns-gap);
  background: var(--ns-accent); color: #1a0d06; border: 1px solid var(--ns-accent); border-radius: 999px;
  font-weight: 700; font-size: var(--fs-small); cursor: pointer; font-family: var(--font-sans); transition: opacity .15s;
}
.nyuchi-studio .ns-grp h2 + .ns-act { margin-top: 0; }
.nyuchi-studio .ns-act:hover { opacity: .88; }
.nyuchi-studio .ns-act:disabled { opacity: .55; cursor: default; }
.nyuchi-studio .ns-act.sec { background: transparent; border-color: var(--ns-line); color: var(--ns-fg); }
.nyuchi-studio .ns-hint { font-size: var(--fs-caption); color: var(--ns-fg2); line-height: var(--leading-floor); margin-top: var(--ns-gap); }
.nyuchi-studio .ns-hide { display: none !important; }

/* Stage */
.nyuchi-studio .ns-stage {
  flex: 1; min-width: 0; padding: var(--ns-card-pad); display: flex; flex-direction: column; align-items: center; gap: var(--inset-floor);
  min-height: calc(100dvh - 4rem);
}
.nyuchi-studio .ns-topbar { display: flex; gap: var(--ns-gap); align-items: center; justify-content: flex-end; width: 100%; max-width: 1100px; }
.nyuchi-studio .ns-topbtn {
  display: inline-flex; align-items: center; min-height: var(--ns-control); padding-inline: var(--ns-inset);
  background: var(--ns-panel); border: 1px solid var(--ns-line); color: var(--ns-fg2);
  border-radius: 999px; font-size: var(--fs-caption); font-weight: 600; cursor: pointer; font-family: var(--font-mono);
}
.nyuchi-studio .ns-topbtn:hover { color: var(--ns-fg); }
.nyuchi-studio .ns-preview-frame {
  width: 100%; max-width: 1100px; flex: 1; min-height: 240px;
  display: flex; align-items: center; justify-content: center; padding: var(--ns-inset);
  background: repeating-conic-gradient(var(--ns-card) 0 25%, transparent 0 50%) 0 0 / 22px 22px;
  border-radius: 10px;
}
.nyuchi-studio .ns-card-host { box-shadow: 0 6px 36px rgba(0,0,0,.45); border-radius: 3px; overflow: hidden; flex-shrink: 0; }
.nyuchi-studio .ns-card-host svg { display: block; width: 100%; height: 100%; }
.nyuchi-studio .ns-meta {
  width: 100%; max-width: 1100px; display: flex; justify-content: space-between; align-items: center;
  flex-wrap: wrap; gap: var(--ns-gap) var(--inset-floor); padding-top: var(--inset-floor); border-top: 1px solid var(--ns-line);
  font-family: var(--font-mono); font-size: var(--fs-caption); color: var(--ns-fg2); line-height: 1.7;
}
.nyuchi-studio .ns-meta b { color: var(--ns-fg); font-weight: 600; }
.nyuchi-studio .ns-actions { display: flex; flex-wrap: wrap; gap: var(--ns-gap); }
.nyuchi-studio .ns-dot {
  display: inline-block; width: 8px; height: 8px; border-radius: 99px;
  vertical-align: middle; margin-right: 6px;
}
.nyuchi-studio .ns-btn-act {
  display: inline-flex; align-items: center; justify-content: center; min-height: var(--ns-control); padding-inline: var(--ns-inset);
  border-radius: 999px; border: 1px solid transparent;
  font-family: var(--font-sans); font-size: var(--fs-small); font-weight: 600; cursor: pointer; transition: opacity .15s;
}
.nyuchi-studio .ns-btn-act.primary { background: var(--ns-accent); color: #1a0d06; }
.nyuchi-studio .ns-btn-act.ghost { background: transparent; border-color: var(--ns-line); color: var(--ns-fg); }
.nyuchi-studio .ns-btn-act:hover { opacity: .82; }
.nyuchi-studio .ns-btn-act:disabled { opacity: .5; cursor: default; }

/* On touch every control is drawn at the 49px hit region. */
@media (pointer: coarse) {
  .nyuchi-studio { --ns-control: var(--target-floor); }
}

@media (max-width: 768px) {
  .nyuchi-studio { flex-direction: column; }
  .nyuchi-studio .ns-panel { width: 100%; position: relative; top: 0; max-height: none; border-right: none; border-bottom: 1px solid var(--ns-line); }
  .nyuchi-studio .ns-stage { min-height: 60vh; padding-bottom: 28px; }
  .nyuchi-studio .ns-preview-frame { min-height: 200px; flex: none; }
  .nyuchi-studio .ns-meta { flex-direction: column; align-items: stretch; }
  .nyuchi-studio .ns-actions { justify-content: flex-end; }
}
`;

export default StudioPage;
