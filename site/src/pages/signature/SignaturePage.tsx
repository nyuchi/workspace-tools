import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import {
  BRANDS,
  buildSignatureHtml,
  buildSignatureText,
  type BrandKey,
} from "@engines/signature";
import AdminPanel from "./AdminPanel";
import ControlPanel from "./ControlPanel";
import Preview from "./Preview";
import {
  errorMessage,
  getGoogleStatus,
  googleLoginUrl,
  insertSelfSignature,
  isNotConnected,
} from "./api";
import {
  BRAND_MINERAL,
  blocksReadout,
  socialDefaults,
  toSignatureParams,
  type SignatureFormData,
} from "./helpers";

type ThemeKey = "light" | "dark";
type CopyTarget = "gmail" | "html" | "text";
/** Console mode — Self (build your own) or Admin (domain-wide). Kept in
 * useState only: /signature-generator stays the single route. */
type ConsoleMode = "self" | "admin";
/** Phases of the "Insert into Gmail" flow (docs/signature-console-plan.md
 * Phase 1 self mode). 'connect' turns the button into the Google login. */
type InsertPhase = "idle" | "checking" | "connect" | "inserting" | "done";

const INITIAL_FORM: SignatureFormData = {
  name: "",
  title: "",
  email: "",
  phone: "",
  whatsapp: "",
  profileImage: "",
  promoBanner: "",
  promoLink: "",
  ...socialDefaults("nyuchi"),
};

function readDomTheme(): ThemeKey {
  if (typeof document === "undefined") return "light";
  return document.documentElement.getAttribute("data-theme") === "dark"
    ? "dark"
    : "light";
}

const SignaturePage = () => {
  const [mode, setMode] = useState<ConsoleMode>("self");
  const [brand, setBrand] = useState<BrandKey>("nyuchi");
  const [form, setForm] = useState<SignatureFormData>(INITIAL_FORM);
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState<CopyTarget | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [insertPhase, setInsertPhase] = useState<InsertPhase>("idle");
  const [insertedSendAs, setInsertedSendAs] = useState<string | null>(null);
  const [insertError, setInsertError] = useState<string | null>(null);

  /* The white preview card — the execCommand copy fallback selects it. */
  const signatureCardRef = useRef<HTMLDivElement | null>(null);

  /* Initial theme: restore persisted preference (same as studio/banner). */
  useEffect(() => {
    const saved = localStorage.getItem("nyuchi-theme");
    if (saved === "dark" || saved === "light") {
      document.documentElement.setAttribute("data-theme", saved);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ThemeKey = readDomTheme() === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("nyuchi-theme", next);
  }, []);

  /* Brand switch resets the social links to the brand defaults —
   * identical to the original component's brand effect, but applied where
   * brand actually changes instead of a downstream effect. */
  const handleBrandChange = useCallback((next: BrandKey) => {
    setBrand(next);
    setForm((f) => ({ ...f, ...socialDefaults(next) }));
  }, []);

  const handleImageError = useCallback((key: "profile" | "banner") => {
    setImageErrors((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

  /* New image URLs get a fresh chance to load — reset here, where the URL
   * actually changes, instead of a downstream effect. */
  const setField = useCallback(
    (key: keyof SignatureFormData, value: string) => {
      setForm((f) => ({ ...f, [key]: value }));
      if (key === "profileImage")
        setImageErrors((prev) =>
          prev.profile ? { ...prev, profile: false } : prev,
        );
      if (key === "promoBanner")
        setImageErrors((prev) =>
          prev.banner ? { ...prev, banner: false } : prev,
        );
    },
    [],
  );

  /* Live output — one code path (the pure engine) for preview AND copy.
   * Images that failed to load are dropped from the params, so they vanish
   * from both surfaces at once. */
  const params = useMemo(
    () => toSignatureParams(brand, form, imageErrors),
    [brand, form, imageErrors],
  );
  const html = useMemo(() => buildSignatureHtml(params), [params]);
  const text = useMemo(() => buildSignatureText(params), [params]);

  /* ── Insert into Gmail (Phase 1 self mode) ──
   * Check the Google session, then write the current signature to the
   * user's own send-as via the Worker. Not connected (up front or via a
   * mid-flight 401) turns the button into the Connect Google link; clipboard
   * copy stays untouched as the fallback path. */
  const handleInsert = useCallback(async () => {
    if (insertPhase === "checking" || insertPhase === "inserting") return;
    setInsertError(null);
    if (insertPhase === "connect") {
      window.location.assign(googleLoginUrl("self"));
      return;
    }
    try {
      setInsertPhase("checking");
      const status = await getGoogleStatus();
      if (!status.connected) {
        setInsertPhase("connect");
        return;
      }
      setInsertPhase("inserting");
      const result = await insertSelfSignature(params);
      setInsertedSendAs(result.sendAs);
      setInsertPhase("done");
      window.setTimeout(() => setInsertPhase("idle"), 5000);
    } catch (err) {
      if (isNotConnected(err)) {
        setInsertPhase("connect");
        return;
      }
      setInsertPhase("idle");
      setInsertError(errorMessage(err));
    }
  }, [insertPhase, params]);

  const insertLabel =
    insertPhase === "checking"
      ? "Checking…"
      : insertPhase === "connect"
        ? "Connect Google"
        : insertPhase === "inserting"
          ? "Inserting…"
          : insertPhase === "done"
            ? "✓ Inserted"
            : "Insert into Gmail";

  /* ── Clipboard ── */
  const flagCopied = useCallback((target: CopyTarget) => {
    setCopied(target);
    window.setTimeout(() => setCopied(null), 2000);
  }, []);

  const failCopy = useCallback((err: unknown) => {
    console.error("Failed to copy:", err);
    setCopyError(
      "Failed to copy. Try selecting the signature manually and pressing Ctrl+C.",
    );
    window.setTimeout(() => setCopyError(null), 5000);
  }, []);

  /* Rich copy for Gmail: text/html + text/plain via ClipboardItem, with the
   * legacy selection + execCommand fallback on the visible signature card. */
  const copyForGmail = useCallback(async () => {
    if (!signatureCardRef.current) return;
    setCopyError(null);
    try {
      if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
        const htmlBlob = new Blob([html], { type: "text/html" });
        const textBlob = new Blob([text], { type: "text/plain" });
        await navigator.clipboard.write([
          new ClipboardItem({ "text/html": htmlBlob, "text/plain": textBlob }),
        ]);
      } else {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(signatureCardRef.current);
        selection?.removeAllRanges();
        selection?.addRange(range);
        const success = document.execCommand("copy");
        selection?.removeAllRanges();
        if (!success) throw new Error("Copy command failed");
      }
      flagCopied("gmail");
    } catch (err) {
      failCopy(err);
    }
  }, [html, text, flagCopied, failCopy]);

  /* Plain-string copies (raw HTML source / plain-text signature). */
  const copyString = useCallback(
    async (value: string, target: CopyTarget) => {
      setCopyError(null);
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(value);
        } else {
          const ta = document.createElement("textarea");
          ta.value = value;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          const success = document.execCommand("copy");
          ta.remove();
          if (!success) throw new Error("Copy command failed");
        }
        flagCopied(target);
      } catch (err) {
        failCopy(err);
      }
    },
    [flagCopied, failCopy],
  );

  /* WebMCP: expose the same copy actions the UI buttons already call, so an
   * agent driving the browser can copy the signature without scraping the
   * DOM. Feature-detected — a silent no-op wherever document.modelContext
   * doesn't exist (i.e. every browser in this repo's test matrix today). */
  useEffect(() => {
    if (typeof document === "undefined" || !("modelContext" in document))
      return;
    const controller = new AbortController();
    document.modelContext?.registerTool(
      {
        name: "copy_signature_html",
        description:
          "Copy the current Nyuchi email signature as rich HTML to the clipboard.",
        inputSchema: { type: "object", properties: {} },
        execute: async () => {
          await copyString(html, "html");
          return { status: "copied", format: "html" };
        },
        annotations: { readOnlyHint: false },
      },
      { signal: controller.signal },
    );
    document.modelContext?.registerTool(
      {
        name: "copy_signature_text",
        description:
          "Copy the current Nyuchi email signature as plain text to the clipboard.",
        inputSchema: { type: "object", properties: {} },
        execute: async () => {
          await copyString(text, "text");
          return { status: "copied", format: "text" };
        },
        annotations: { readOnlyHint: false },
      },
      { signal: controller.signal },
    );
    return () => controller.abort();
  }, [copyString, html, text]);

  /* ── Meta strings ── */
  const brandData = BRANDS[brand];
  const mineral = BRAND_MINERAL[brand];
  const blocks = blocksReadout(params);

  const accentStyle = {
    "--sg-accent": `var(--color-${mineral})`,
  } as CSSProperties;

  return (
    <>
      <style>{signatureCss}</style>
      <div className="signature-studio" data-brand={brand} style={accentStyle}>
        {mode === "self" && (
          <ControlPanel
            brand={brand}
            form={form}
            imageErrors={imageErrors}
            onBrandChange={handleBrandChange}
            onField={setField}
          />
        )}
        <div className="sg-stage">
          <div className="sg-topbar">
            <div className="sg-modes" role="group" aria-label="Console mode">
              <button
                type="button"
                className={"sg-mode" + (mode === "self" ? " active" : "")}
                aria-pressed={mode === "self"}
                onClick={() => setMode("self")}
              >
                Self
              </button>
              <button
                type="button"
                className={"sg-mode" + (mode === "admin" ? " active" : "")}
                aria-pressed={mode === "admin"}
                onClick={() => setMode("admin")}
              >
                Admin
              </button>
            </div>
            <button type="button" className="sg-topbtn" onClick={toggleTheme}>
              ◐ Theme
            </button>
          </div>
          {mode === "admin" ? (
            <AdminPanel />
          ) : (
            <>
              <Preview
                ref={signatureCardRef}
                html={html}
                profileImage={form.profileImage}
                promoBanner={form.promoBanner}
                onImageError={handleImageError}
              />
              {copyError && (
                <div className="sg-error" role="alert">
                  {copyError}
                </div>
              )}
              {insertError && (
                <div className="sg-alert" role="alert">
                  {insertError}
                </div>
              )}
              {insertPhase === "done" && insertedSendAs && (
                <div className="sg-alert" role="status">
                  Signature inserted into Gmail for {insertedSendAs}.
                </div>
              )}
              <div className="sg-meta">
                <div>
                  <b>{brandData.name}</b> ·{" "}
                  <span>&ldquo;{brandData.tagline}&rdquo;</span>
                  <br />
                  <span>
                    <span
                      className="sg-dot"
                      style={{ background: `var(--color-${mineral})` }}
                    />
                    {mineral}
                  </span>{" "}
                  · <span>{blocks}</span>
                </div>
                <div className="sg-actions">
                  <button
                    type="button"
                    className="sg-btn-act ghost"
                    onClick={() => copyString(text, "text")}
                  >
                    {copied === "text" ? "✓ Copied" : "Copy plain text"}
                  </button>
                  <button
                    type="button"
                    className="sg-btn-act ghost"
                    onClick={() => copyString(html, "html")}
                  >
                    {copied === "html" ? "✓ Copied" : "Copy HTML"}
                  </button>
                  <button
                    type="button"
                    className="sg-btn-act primary"
                    onClick={copyForGmail}
                  >
                    {copied === "gmail" ? "✓ Copied!" : "Copy for Gmail"}
                  </button>
                  <button
                    type="button"
                    className="sg-btn-act primary"
                    disabled={
                      insertPhase === "checking" || insertPhase === "inserting"
                    }
                    onClick={handleInsert}
                  >
                    {insertLabel}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
};

/* Scoped CSS — mirrors the Nyuchi Studio layout system (fixed sticky panel,
 * stage with checkered preview frame + meta row). The accent mineral follows
 * the active brand via --sg-accent (set inline on the page root); the white
 * signature card is intentionally NOT theme-aware — emitted signatures render
 * in recipients' inboxes, which are light. */
const signatureCss = `
.signature-studio {
  --sg-fg: var(--foreground);
  --sg-fg2: var(--muted-foreground);
  --sg-bg: var(--background);
  --sg-panel: var(--surface);
  --sg-card-check: var(--overlay);
  --sg-line: var(--border);
  --sg-accent: var(--color-gold);
  --sg-input: var(--input);
  /* Mzizi spacing layers, as in Nyuchi Studio: 14px text inset, 9px between
     controls, 7px from a label to its field, 21px for cards, controls drawn
     at 40px on a desktop and grown to the 49px hit region by the token layer. */
  --sg-inset: var(--inset-floor);
  --sg-gap: 0.5625rem;
  --sg-label-gap: var(--gap-floor);
  --sg-card-pad: 1.3125rem;
  --sg-control: 2.5rem;
  display: flex;
  min-height: calc(100dvh - 4rem);
  background: var(--sg-bg);
  color: var(--sg-fg);
  font-family: var(--font-sans);
  font-size: var(--fs-small);
  line-height: var(--leading-floor);
}
.signature-studio *,
.signature-studio *::before,
.signature-studio *::after { box-sizing: border-box; }

/* Panel */
.signature-studio .sg-panel {
  width: 360px; flex-shrink: 0;
  background: var(--sg-panel);
  border-right: 1px solid var(--sg-line);
  padding: var(--sg-card-pad);
  overflow-y: auto;
  max-height: calc(100dvh - 4rem);
  position: sticky; top: 4rem;
}
.signature-studio .sg-panel h1 { font-family: var(--font-serif); font-size: var(--fs-h5); font-weight: 700; margin: 0; line-height: var(--lh-h5); }
.signature-studio .sg-tag {
  font-family: var(--font-mono); font-size: var(--fs-caption); color: var(--sg-fg2);
  margin: 2px 0 var(--sg-card-pad); display: block;
}
.signature-studio .sg-grp { margin-bottom: var(--sg-card-pad); border-bottom: 1px solid var(--sg-line); padding-bottom: var(--sg-card-pad); }
.signature-studio .sg-grp:last-child { border: none; margin-bottom: 0; }
.signature-studio .sg-grp h2 {
  font-size: var(--fs-caption); text-transform: uppercase; letter-spacing: .1em;
  color: var(--sg-fg2); margin: 0 0 var(--sg-gap); font-family: var(--font-mono); font-weight: 600;
}
.signature-studio .sg-panel label { display: block; font-size: var(--fs-caption); color: var(--sg-fg2); margin: var(--inset-floor) 0 var(--sg-label-gap); }
.signature-studio .sg-grp h2 + label { margin-top: 0; }
.signature-studio .sg-panel input {
  display: block; width: 100%; min-height: var(--sg-control);
  background: var(--sg-input); border: 1px solid var(--sg-line); color: var(--sg-fg);
  border-radius: 999px; padding: 8px var(--sg-inset); font-family: var(--font-sans); font-size: var(--fs-small);
  outline: none; transition: border-color .15s;
}
.signature-studio .sg-panel input:focus { border-color: var(--sg-accent); }
.signature-studio .sg-panel input.sg-input-error { border-color: var(--error); }
.signature-studio .sg-two { display: flex; gap: var(--sg-gap); }
.signature-studio .sg-two > div { flex: 1; min-width: 0; }
.signature-studio .sg-req { display: inline; margin: 0; color: var(--error); }
.signature-studio .sg-warn { font-size: var(--fs-caption); color: var(--error); line-height: var(--leading-floor); margin-top: var(--sg-label-gap); }

/* Brand chips: three a row, swatch over name. */
.signature-studio .sg-brands { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--sg-gap); }
.signature-studio .sg-brand-chip {
  display: flex; flex-direction: column; align-items: stretch; gap: var(--sg-label-gap);
  padding: 8px var(--sg-inset); min-width: 0;
  background: var(--sg-input); border: 1.5px solid transparent; border-radius: 10px; cursor: pointer;
  font-family: var(--font-sans); color: var(--sg-fg); transition: .12s;
}
.signature-studio .sg-brand-chip .sg-chip-color { display: block; width: 100%; height: 22px; border-radius: 5px; }
.signature-studio .sg-brand-chip .sg-chip-name { font-size: var(--fs-caption); text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.signature-studio .sg-brand-chip.active { border-color: var(--sg-accent); }

.signature-studio .sg-hint { font-size: var(--fs-caption); color: var(--sg-fg2); line-height: var(--leading-floor); margin-top: var(--sg-gap); }
.signature-studio .sg-grp h2 + .sg-hint { margin-top: 0; }
.signature-studio .sg-hint a { color: var(--sg-accent-text, var(--sg-accent)); text-decoration: none; font-weight: 600; }
.signature-studio .sg-hint a:hover { text-decoration: underline; }

/* Shamwari's dark-mode sodalite accent (#3d5afe) is too mid-toned to pair
 * safely with this app's fixed accent-foreground defaults — confirmed via
 * Mzizi's own contrast checker: near-black button text scores 3.42:1
 * (fails WCAG AA's 4.5:1), and the raw accent as link text on the dark
 * panel scores 3.73:1 (also fails). Every other brand's accent already
 * clears AA against both defaults, so this is a one-brand override, not a
 * global change. Plain white clears the button case (5.13:1); Mzizi's own
 * on_container_dark tone for sodalite (#c5cae9) — designed for exactly
 * this "accent-tinted text on a dark surface" case — clears the link case
 * (11.85:1). */
[data-theme='dark'] .signature-studio[data-brand='shamwari'] {
  --sg-accent-fg: #ffffff;
  --sg-accent-text: #c5cae9;
}

/* Stage */
.signature-studio .sg-stage {
  flex: 1; min-width: 0; padding: var(--sg-card-pad); display: flex; flex-direction: column; align-items: center; gap: var(--inset-floor);
  min-height: calc(100dvh - 4rem);
}
.signature-studio .sg-topbar { display: flex; flex-wrap: wrap; gap: var(--sg-gap); align-items: center; justify-content: space-between; width: 100%; max-width: 1100px; }

/* Self/Admin mode switch — two pills side by side. */
.signature-studio .sg-modes { display: inline-flex; gap: var(--sg-gap); }
.signature-studio .sg-mode {
  display: inline-flex; align-items: center; justify-content: center;
  min-height: var(--sg-control); min-width: 84px; padding-inline: var(--sg-card-pad); border-radius: 999px;
  background: var(--sg-panel); border: 1px solid var(--sg-line); color: var(--sg-fg2); cursor: pointer;
  font-family: var(--font-mono); font-size: var(--fs-caption); font-weight: 600;
  transition: color .15s, background .15s;
}
.signature-studio .sg-mode:hover { color: var(--sg-fg); }
.signature-studio .sg-mode.active { background: var(--sg-accent); border-color: var(--sg-accent); color: var(--sg-accent-fg, var(--primary-foreground)); }
.signature-studio .sg-topbtn {
  display: inline-flex; align-items: center; min-height: var(--sg-control); padding-inline: var(--sg-inset);
  background: var(--sg-panel); border: 1px solid var(--sg-line); color: var(--sg-fg2);
  border-radius: 999px; font-size: var(--fs-caption); font-weight: 600; cursor: pointer; font-family: var(--font-mono);
}
.signature-studio .sg-topbtn:hover { color: var(--sg-fg); }
.signature-studio .sg-preview-frame {
  width: 100%; max-width: 1100px; flex: 1; min-height: 240px;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--sg-gap); padding: var(--sg-card-pad) var(--sg-inset);
  background: repeating-conic-gradient(var(--sg-card-check) 0 25%, transparent 0 50%) 0 0 / 22px 22px;
  border-radius: 10px;
}
.signature-studio .sg-card {
  width: 100%; max-width: 600px; background: #FFFFFF; color: #141413;
  border-radius: 10px; padding: 24px 28px; overflow-x: auto;
  box-shadow: 0 6px 36px rgba(0,0,0,.35);
}
.signature-studio .sg-card-note {
  margin: 0; font-family: var(--font-mono); font-size: var(--fs-caption);
  color: var(--sg-fg2); text-align: center;
}
.signature-studio .sg-probe { display: none; }
.signature-studio .sg-error {
  width: 100%; max-width: 1100px; padding: 10px var(--sg-inset); border-radius: 10px;
  background: var(--destructive-container); color: var(--error); box-shadow: 0 0 0 1px var(--error);
  font-size: var(--fs-caption);
}
/* Muted alert — Worker {error, detail} messages and insert status land here
 * verbatim (distinct from the louder .sg-error copy failure). */
.signature-studio .sg-alert {
  width: 100%; max-width: 1100px; padding: 10px var(--sg-inset); border-radius: 10px;
  background: var(--sg-input); border: 1px solid var(--sg-line); color: var(--sg-fg2);
  font-size: var(--fs-caption); line-height: var(--leading-floor); overflow-wrap: anywhere;
}
.signature-studio .sg-meta {
  width: 100%; max-width: 1100px; display: flex; justify-content: space-between; align-items: center;
  flex-wrap: wrap; gap: var(--sg-gap) var(--inset-floor); padding-top: var(--inset-floor); border-top: 1px solid var(--sg-line);
  font-family: var(--font-mono); font-size: var(--fs-caption); color: var(--sg-fg2); line-height: 1.7;
}
.signature-studio .sg-meta b { color: var(--sg-fg); font-weight: 600; }
.signature-studio .sg-actions { display: flex; gap: var(--sg-gap); flex-wrap: wrap; }
.signature-studio .sg-dot {
  display: inline-block; width: 8px; height: 8px; border-radius: 99px;
  vertical-align: middle; margin-right: 6px;
}
.signature-studio .sg-btn-act {
  display: inline-flex; align-items: center; justify-content: center; min-height: var(--sg-control); padding-inline: var(--sg-inset);
  border-radius: 999px; border: 1px solid transparent;
  font-family: var(--font-sans); font-size: var(--fs-small); font-weight: 600; cursor: pointer; transition: opacity .15s;
}
.signature-studio .sg-btn-act.primary { background: var(--sg-accent); color: var(--sg-accent-fg, var(--primary-foreground)); }
.signature-studio .sg-btn-act.ghost { background: transparent; border-color: var(--sg-line); color: var(--sg-fg); }
.signature-studio .sg-btn-act:hover { opacity: .82; }
.signature-studio .sg-btn-act:disabled { opacity: .5; cursor: default; }

/* On touch every control is drawn at the 49px hit region. */
@media (pointer: coarse) {
  .signature-studio { --sg-control: var(--target-floor); }
}

@media (max-width: 768px) {
  .signature-studio { flex-direction: column; }
  .signature-studio .sg-panel { width: 100%; position: relative; top: 0; max-height: none; border-right: none; border-bottom: 1px solid var(--sg-line); }
  .signature-studio .sg-stage { min-height: 60vh; padding-bottom: 28px; }
  .signature-studio .sg-preview-frame { min-height: 200px; flex: none; }
  .signature-studio .sg-meta { flex-direction: column; align-items: stretch; }
  .signature-studio .sg-actions { justify-content: flex-end; }
}
`;

export default SignaturePage;
