# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed — Cloudflare logs, traces and issues are on (2026-12-24)

- The Worker's logs, traces and issues are on. A trace covers one request in
  ten, and stored addresses keep no query, because one can carry a sign-in
  code or an email.

### Fixed — Studio and Signature layout and spacing (2026-12-18)

Nyuchi Studio, the signature generator and its admin console lost 31 style
rules and declarations in the browser: the spacing exemptions added in #164
were written as `//` lines inside the pages' CSS strings, and `//` is not a
comment in CSS, so each one dropped the rule or declaration after it. That
broke the palette and brand chip grids, the segmented pickers, the action rows
and the preview frame. The CSS is rewritten on the Mzizi spacing tokens
(`--inset-floor`, `--gap-floor`, `--leading-floor`) instead of exemptions:
14px text inset, 9px between controls, 7px from a label to its field, 14px
captions, controls drawn at 40px on a desktop and 49px on touch. The tool
pages drop the breadcrumb above their full-height layout, the header theme
toggle is drawn at 48px, and a test fails any `//` line in the scoped CSS.

### Fixed — sign-in no longer loops back to the login page (2026-12-18)

After the clock fix, signing in to tools.nyuchi.com sent the browser back to
auth.nyuchi.dev without end, and every `/mcp` call answered 403. The gate looked
for `tools:marketing` in the tokens' `permissions` claim, but WorkOS Connect
tokens carry no permissions claim
(<https://workos.com/docs/authkit/connect/token-claims>), so every login was
denied and `/login` started a new round trip at once. `/callback` and `/mcp`
now read the user's roles in the token's organization from the WorkOS API (the
memberships list, then each role's permissions) with a new `WORKOS_API_KEY`
secret, and cache the answer per user and organization for 5 minutes. A denied
login shows an access-denied page with the reason instead of looping, and each
denial is logged with its reason code.

### Fixed — sign-in no longer crashes on /callback (2026-12-18)

Signing in to tools.nyuchi.com ended on Cloudflare error 1101 (Worker threw
exception) when WorkOS sent the user back to `/callback`. The Worker read the
clock with `std::time::SystemTime::now()`, which is not implemented on
`wasm32-unknown-unknown` and panics ("time not implemented on this
platform"). The panic hit the token-expiry check right after the id_token's
signature passed, and the same call sat in session minting and session-cookie
checks. `auth::unix_now` now reads the Workers clock (`Date.now()`) on wasm and
keeps std on the host. The other panics on the login path are now handled
errors: the JWKS cache lock is no longer held across the fetch (a second
concurrent request would have panicked on it), missing WebCrypto or
randomness answers with an error instead of `expect`, and an R2 object
without a body answers 404. The committed `crates/worker/build` is rebuilt.

### Changed — deploy the committed Worker on purpose, checked by CI (2026-12-17)

Workers Builds has no Rust toolchain: every deploy logged `cargo: not found`
and fell back, without failing, to the committed `crates/worker/build`. The
build command no longer tries to compile Rust or falls back. It builds the
site and deploys the committed Worker, as wrangler.toml now says. A new CI job,
"worker build", rebuilds the Worker from source with the pinned toolchain
(`rust-toolchain.toml` 1.97.0, worker-build 0.8.7) and fails the PR when the
committed build differs, so a stale Worker can't merge. `scripts/build-worker.sh`
is the one way to rebuild it: it remaps `CARGO_HOME` so the wasm is the same
on every machine (dependency panic paths embedded `/root/.cargo`, and CI's
cargo home differs). `NYUCHI_ORG_ID` is
removed: the committed build no longer reads it. Refs #200.

### Fixed — restore NYUCHI_ORG_ID for the committed build (2026-12-17)

Removing `NYUCHI_ORG_ID` made `/mcp` answer 503: production serves the
committed `crates/worker/build` fallback, which predates the permission-only
gate and still requires the var. The var is back (the source ignores it)
until that artifact is rebuilt.

### Fixed — Nyuchi Tools connects from any organization (2026-12-17)

The site login gate and `/mcp` no longer pin the WorkOS organization in
`NYUCHI_ORG_ID`. The gate is now the `tools:marketing` permission alone
(`WORKOS_REQUIRED_PERMISSION`, which falls back to `tools:marketing` when
unset, so it never opens), granted by a role on any organization membership.
Claude's connector was signing in through "Nyuchi Marketing", whose token the
old org check refused with a 403 straight after authorization. The site login
no longer sends `organization_id`, and `NYUCHI_ORG_ID` is removed from
`wrangler.toml`.

### Fixed — deploys build the Rust Worker again (2026-12-17)

The build command installed the latest `worker-build` (0.9), which refuses
the crate's `worker` 0.8, so every deploy fell back to the committed
`crates/worker/build` artifact from 2026-11-16 and source changes since then
never reached production. `worker-build` is pinned to `^0.8`, and the
committed artifact is rebuilt from current source, so the permission-only
gate is what serves.

### Changed — staging wording removed (2026-11-28)

The release workflow comments, AGENTS.md and CONTRIBUTING.md no longer describe a `staging` branch; the repo is trunk-based. No behaviour changes.

### Changed

- **The Rust Worker serves production** — the cut-over shipped. `crates/worker`
  (workers-rs → wasm) answers `tools.nyuchi.com` and `tools.nyuchi.dev`: the
  full WorkOS gate ported to Rust (PKCE login, HS256 session, JWKS/RS256
  bearer verification via WebCrypto, the Nyuchi org claim, one MCP URL with
  410 off-host, Origin validation), `/api/signature` (serde aliases accept
  the Apps Script shape), the public `/images/*` R2 surface, the OAuth and
  MCP discovery documents, and the Astro site behind the gate. The
  TypeScript Worker (`mcp/`) is retired — git history keeps it at v0.9.x.
  Still porting (honest 501s): the Google-console APIs; `nyuchi_upload_asset`
  and `nyuchi_report_issue` follow. `typecheck:worker`/`test:worker` now run
  cargo clippy -D warnings and the crate suites.

## [v0.9.0] — 2026-11-15

### Changed

- **The brand registry follows the canon taxonomy** ([#147](https://github.com/nyuchi/workspace-tools/issues/147)):
  Lingo is a Mukoko sub-app (Mukoko Lingo, lingo.mukoko.com, cobalt),
  Mukoko Events joins as a division, every entry carries its Mzizi
  mineral, and one shared `DOMAIN_TO_BRAND_SLUG` map replaces the
  hand-synced domain copies. Signature wording follows the registry
  (owner decision 2, issue 70): Mukoko's tagline is "Africa's
  privacy-first social super-app", Learning's "Education for All". The
  site registry derives from `engines/brands` — no second copy.
- **`next/` retired** ([#149](https://github.com/nyuchi/workspace-tools/issues/149)):
  the undeployed Astro + workers-rs rebuild is removed (~17k lines) with
  its CI jobs; the canon it carried lives in `engines/brands`.
- **`signature-generator/` retired** ([#151](https://github.com/nyuchi/workspace-tools/issues/151)):
  `site/` is the front end and the engines' test home (the 154-test
  suite moved to `site/tests`); CI drops the legacy build steps.
- **@bundu/ui 0.14.0** — both repos now build on the same version
  (marketing bumped in bundu-labs/marketing).

## [v0.5.0] — 2026-11-14

### Changed

- **One MCP URL, permanently: `tools.nyuchi.com/mcp` answers `410 Gone`.**
  The off-host `/mcp` (and `/images/*`) response was a `404` with a hint;
  it is now a `410` whose body names the one endpoint that exists,
  `https://tools.nyuchi.dev/mcp` (`mcpHostOnly` in `mcp/src/index.ts`).
  Clients and connectors registered against the old URL get a permanent,
  machine-readable signal to move.
- **Dependencies refreshed to the latest published versions across all three
  npm projects** (root Worker, `signature-generator`, `next/site`):
  wrangler 4.158, vite-plus 1.5 (oxfmt/oxlint within), workers-types
  5.20261108, hono 4.13, jose 6.2, zod 4.6.7, Astro 7.4.7 with
  @astrojs/react 7.1.4, vitest 5.1, and @bundu/ui 0.13. `signature-generator`
  stays on TypeScript `~6.0.3` (typescript-eslint 8.x peers `<6.1.0`); the
  Worker typechecks on TypeScript 7. vitest is now a declared root dev
  dependency (the worker tests import it), and `mcp/tests` gets its own
  tsconfig so the type-aware linter sees both Node and Workers globals.
- **The nyuchi-tools MCP server runs on the official MCP TypeScript SDK v2**
  ([#129](https://github.com/nyuchi/workspace-tools/issues/129)). The
  hand-rolled `WorkerHttpTransport` is gone. `/mcp` is now served by
  `createMcpHandler` from `@modelcontextprotocol/server` (2.4.0, replacing
  `@modelcontextprotocol/sdk` 1.x): stateless Streamable HTTP with a fresh
  server per request, serving 2026-07-28 clients and, through the SDK's
  stateless path, 2025-era clients. The SDK now owns protocol-version checks,
  batches and notifications. What clients see differently:
  - `GET /mcp` answers `405` as the transport spec requires. It no longer
    returns a JSON identity document; `/.well-known/mcp/server-card.json`
    still does.
  - 2025-era responses arrive as one SSE `message` event. POSTs must send
    `Accept: application/json, text/event-stream`, as every MCP client does.
  - An invalid tool argument comes back as an `isError` result with the
    SDK's "Input validation error" text.
- **`/mcp` validates `Origin`** (MUST in the Streamable HTTP spec). A request
  without an Origin passes. A browser Origin other than the MCP host,
  `tools.nyuchi.com`, localhost or a host named in the new optional
  `MCP_ALLOWED_ORIGINS` var gets `403`. The bearer-token and Nyuchi-org gates
  are unchanged and run first.
- **The 401 challenge on `/mcp` follows RFC 6750.** With no token there is no
  `error` code; a token that fails verification gets
  `error="invalid_token"`. `resource_metadata` still points at
  `https://tools.nyuchi.dev/.well-known/oauth-protected-resource`.
- **Tool inputs are bounded**: maximum lengths on the signature fields, the
  card text, `svg` (2 MB) and `pngBase64` (sized to the 10 MB upload cap).
  `nyuchi_generate_email_signature` has a when-to-use description and all
  four annotations.
- **Upstream timeouts**: the GitHub issues call (15 s) and the Cloudflare
  Images upload (30 s) abort, returning an actionable tool error instead of
  hanging.
- **`mcp/evals/evals.xml` rewritten to the evaluation guide**: ten
  multi-step, read-only questions with single string-comparable answers, each
  verified through the SDK client.

- **New Bundu Foundation icon.** `bundu-icon-light.png` and
  `bundu-icon-dark.png` under `signature-generator/public/assets/brand-icons/`
  are replaced with the refreshed pair (brown ring and navy mark on light
  surfaces, tan ring and pale mark on dark), kept as supplied. Their `.b64.txt`
  embed companions are cut to the circle with transparent corners and downscaled
  to 192px, so Studio lockups for the Bundu brand show no box behind the mark on
  dark surfaces and the embedded data stays small.
- **Internal only: WorkOS org gate, one MCP URL, R2 images, portrait cards**
  ([#120](https://github.com/nyuchi/workspace-tools/issues/120)). The site login
  and `/mcp` now require membership of the WorkOS organization in
  `NYUCHI_ORG_ID` (the token's `org_id` claim); a valid sign-in from another
  org, or a consumer Mukoko account, is refused (a 403 on `/mcp`, with no
  re-auth challenge). Session cookies carry `org`, so
  sessions minted before this change end; with `NYUCHI_ORG_ID` unset everything
  fails closed. `/mcp` and `/images/*` are served only on `tools.nyuchi.dev`;
  `tools.nyuchi.com/mcp` is a 404 (a connector added against it advertised a
  resource that did not match its URL and failed authorization — re-add it with
  the `.dev` URL). `nyuchi_generate_studio_card` defaults to
  `returnFormat: 'both'` (SVG, then the PNG inline); `upload`/`url` stores the
  PNG in the R2 bucket bound as `IMAGES` and returns a public
  `https://tools.nyuchi.dev/images/<key>` link (Cloudflare Images stays a
  fallback). New 4:5 `portrait` Studio canvas (1080×1350).
- **Shamwari AI is the intelligence pillar, not the community pillar**
  ([mzizi-dev/mzizi-registry#543](https://github.com/mzizi-dev/mzizi-registry/issues/543)).
  Aligns the brand registry with Mzizi, which is the rule for brand taxonomy:
  the `mzizi-design` skill names shamwari ai "the intelligence pillar", and
  its colour, sodalite, carries the role "Intelligence" (terracotta is
  "Community"). `PillarRole`'s `'community'` becomes `'intelligence'`, so
  `TOP_BRANDS.shamwari.pillar` and the `nyuchi://brands` MCP resource now
  report `intelligence`. The pillar set (nyuchi, mukoko, shamwari under the
  Bundu Foundation) and every pillar colour (bundu copper, nyuchi gold,
  mukoko tanzanite, shamwari sodalite) already matched `/v1/brand`. The
  signature engine and the Apps Script copies carry no pillar role, so emitted
  signature HTML is unchanged.
- **Dependencies are declared as minimums, and vite-plus is 1.3.0.** Owner
  direction, 2026-10-21. Every dependency, devDependency and override in the
  root `package.json` and in `signature-generator/package.json` is now written
  as `>=x.y.z` with no upper bound. Most `x.y.z` values are the version the
  lockfile already resolved; the security floors in the next entry are higher.
  One exception: owner decision 2026-10-24, typescript stays `~6.0.3` in
  `signature-generator`, so the site is held on TypeScript 6.0.x while the
  root is on TypeScript 7 (resolved 6.0.3). The deliberate tooling move is vite-plus, from `^1.0.0` (resolved 1.0.0) to
  `>=1.3.0` (resolved 1.3.0), which brings oxfmt 0.73.0, oxlint 1.88.0 and
  vitest 5.0.5 into the root tree. It is not the only resolved version that
  moved: in the root lock `@modelcontextprotocol/sdk` goes from 1.29.0 to
  1.32.1, `wrangler` from 4.147.0 to 4.152.0 (with miniflare
  5.20261019.2-beta) and `@cloudflare/workers-types` from 5.20261003.1 to
  5.20261023.1. `signature-generator/package-lock.json` changes too: the new
  overrides below move astro, `@astrojs/react` and vitest onto one vite 8.3.5
  (vite 7.3.6 and 8.1.3, and rollup 4.62.2 with them, are gone), with
  rolldown 1.2.15, postcss 8.5.31, nanoid 3.3.20, picomatch 4.0.7,
  source-map-js 1.2.2, http-cache-semantics 4.3.0 and a second lightningcss
  at 1.33.0; no direct dependency of the site changed its resolved version.
- **Security floors for the audit gate.** Root: `@modelcontextprotocol/sdk`
  `>=1.32.1` (resolved 1.32.1; 1.31.0 and older carry five high advisories),
  `wrangler` `>=4.149.0` (resolved 4.152.0, whose miniflare no longer pulls a
  vulnerable sharp), and new overrides `proxy-addr` `>=2.0.8`, `sharp`
  `>=0.35.5` and `vite@>=8.0.0 <8.3.5` `>=8.3.5` (resolved 8.3.5).
  `signature-generator`: new overrides `http-cache-semantics@<4.3.0`
  `>=4.3.0`, `source-map-js@<1.2.2` `>=1.2.2`, `vite@>=7.0.0 <7.3.7`
  `>=7.3.7` and `vite@>=8.0.0 <8.3.5` `>=8.3.5`, so astro, `@astrojs/react`
  and vitest all resolve vite 8.3.5. Every override is a minimum with no
  maximum. The root lockfile is regenerated with npm 10.9, the npm CI's Node
  22 ships, so `npm ci` there accepts it again (npm 11 had pruned the nested
  `@google/clasp/node_modules/typescript@5.9.3` that npm 10 requires); npm
  11.12.1's `npm ci` accepts it too. The Worker test for an unknown brand now
  asserts on the field name only, because SDK 1.32 words its validation error
  differently.
- **Floors for the advisories published on 2026-10-23.** The org audit blocks
  a high advisory whenever a fixed release exists. Root: `zod` `>=4.6.6`
  (GHSA-mrhx-c7xc-m3w5) as the direct dependency and as a nested override
  under `@google/clasp`, whose own range is `^3.25.76` and so has no fixed
  release on 3.x (clasp 3.3.0 still runs on zod 4: `clasp status` and the
  `clasp mcp` server's `tools/list` both work); `body-parser` `>=2.4.0`
  (GHSA-27r3-jxmh-p828, via the MCP SDK's express); and
  `undici@>=7.0.0 <7.30.1` `>=7.30.1` (GHSA-4qv8-2p9j-2685,
  GHSA-f72v-6w45-q472, GHSA-xjj6-f33q-929c, via miniflare, which pins
  7.29.1). The lockfile holds the patched 7.30.1, miniflare's own major; a
  resolve without the lockfile may pick undici 8.
  `signature-generator`: `undici@>=8.0.0 <8.12.3` `>=8.12.3` (via astro's
  unifont, which asks for `^8`) and `zod@<4.6.6` `>=4.6.6`. Resolved: zod
  4.6.7 in both trees, undici 7.30.1 in the root and 8.12.3 in the site, and
  body-parser 2.4.0 (with content-type 2.1.0, iconv-lite 0.7.3 and qs 6.16.1)
  in the root.
- **Dependabot waits seven days before proposing a new release.** Every
  `updates:` entry in `.github/dependabot.yml` now sets
  `cooldown: { default-days: 7 }`, the org rule, so a freshly published (and
  possibly malicious or broken) version is never proposed on day one.
- **Vite+ for the root checks and Worker tests** (tooling only). `vite-plus`
  1.0 replaces `vitest` as a root dev dependency, `vite.config.ts` carries the
  org format settings and turns on type-aware linting and type checking, and
  `npm run test:worker` runs `vp test`. The org-required `vite-plus / check`
  runs the transitional `ci:check` (`vp lint`) until the sources are
  formatted.

### Added

- **`mcp/tests/sdk-client.test.ts`** drives the server through the SDK's own
  `Client` and Streamable HTTP transport: tools/list (titles, annotations,
  bounded schemas), tool calls including the PNG raster path, `isError`
  results, resources and prompts. The worker suite also gains Origin tests.
- **Mukoko Events in the brand list and the release pipeline**
  ([mukoko-dev/nhimbe#155](https://github.com/mukoko-dev/nhimbe/issues/155)).
  Owner decision, 2026-10-04: the nhimbe brand is retired, and the events
  platform is Mukoko Events at events.mukoko.com, in malachite.
  `brands.toml` gains the `mukokoEvents` division under Mukoko, with
  `events` and `nhimbe` as aliases. `nyuchi-imaging` gains a malachite
  `mukoko-events` theme. `releases/channels.toml` maps `mukokoEvents` to the
  Mukoko Blog, so an events release posts through the Mukoko channels.
- **Release marketing pipeline** (#83). `next/crates/release`
  (`nyuchi-release`) and `releases/`: a release that is live in production
  becomes a Sanity draft, one Postiz draft per channel and three images (OG,
  square, story), with a review comment on the tracking issue. Drafts only;
  checks for the live gate, privacy, British spelling and channel limits; a
  ledger keeps re-runs idempotent. The `market-release` skill runs it.
- **Bundu theme and official logos** in `nyuchi-imaging`: a `bundu` theme in
  copper and terracotta, signed with the published Bundu Foundation logo.

### Fixed

- **A release to `main` is tagged.** Nothing tagged one before: the repository had `staging-version.yml` (patch tags on `staging`) but no release workflow, so the 2026-10-21 releases (#104, #111) have no tag and no GitHub release. The new `.github/workflows/release.yml` runs after CI passes on a push to `main`. It tags `main`'s tip as the next minor above the highest `v*` tag (org policy, nyuchi/.github#80) and creates the GitHub release, with this file's section for that version followed by GitHub's list of merged pull requests. It commits nothing to `main`. A major is only made by hand, with `workflow_dispatch` and `bump: major`.

### Security

- **`ip-address` 10.7.3 -> 10.7.5** in the root lockfile (transitive, reached through the MCP SDK's express stack). This ports Dependabot security PR #126, which targets `main` because security updates ignore `target-branch`. The lockfile changes in this one package only.
- **The site login reads its WorkOS client ID from configuration.** `/login`
  and `/callback` now use the `WORKOS_CLIENT_ID` Worker secret instead of a
  compiled-in client ID. With it unset, `/login` answers `503`
  "WORKOS_CLIENT_ID is not configured" and `/callback` denies without
  attempting a token exchange; there is no fallback client.
- **`/mcp` fails closed when `AUTHKIT_DOMAIN` is not configured.** It used to
  run without its bearer-token gate ("open mode"), so a missing secret served
  every tool unauthenticated. It now answers `503` "AUTHKIT_DOMAIN is not
  configured", as does the protected-resource metadata. Local development can
  still opt out explicitly with `ALLOW_UNAUTHENTICATED_DEV=true`, honoured only
  for requests to `localhost` and never set in a deployed environment.

## [2.0.0] - 2025-12-15

### Added

#### Tabbed Interface

- **User Tab**: Self-service signature generation for individual users
- **Admin Tab**: Enterprise signature deployment for administrators
- Tab switching with visual indicators and persistent state

#### Full Web Dashboard

- Complete administrative dashboard (`Dashboard.html`)
- Sidebar navigation with 5 sections: Overview, Users, Signatures, Brands, Settings
- Statistics cards showing total users, signatures, aliases, brands
- Searchable user management table
- Live signature template preview by brand
- Visual brand configuration grid
- Settings for scheduled updates and promotional banners
- Activity logging with timestamps
- Modal confirmations for destructive actions
- Nyuchi design system with Zimbabwe flag accent

#### Admin Features

- List all domain users and their email aliases
- Preview signature for any user
- Update single user signature (including all aliases)
- Bulk update all domain signatures
- Enable/disable daily automatic updates (2 AM)
- Web app deployment (`doGet()` entry point)

#### Dashboard Server Functions

- `getCurrentUserInfo()` - Get logged-in user details
- `getDashboardData()` - Fetch all users and statistics
- `getSignaturePreview(brandKey)` - Preview template by brand
- `getUserSignaturePreview(email)` - Preview specific user's signature
- `updateSingleUserFromDashboard(email)` - Update one user
- `updateAllFromDashboard()` - Bulk deployment
- `createDailyTriggerFromDashboard()` - Enable scheduling
- `removeDailyTriggerFromDashboard()` - Disable scheduling

#### Universal Actions

- "Open Dashboard" action in Gmail add-on menu

#### OAuth & Permissions

- Added Admin SDK Directory API dependency
- Added `gmail.settings.sharing` scope for admin operations
- Added `admin.directory.user.readonly` scope
- Added `script.scriptapp` scope for triggers
- Web app configuration for domain access

### Changed

- Renamed `generateSignatureHtml()` to `generateUserSignatureHtml()` for clarity
- Updated `onHomepage()` to use tabbed interface
- Consolidated brand configurations from both projects
- Unified color system using `COLORS` constant
- Improved signature HTML structure for better email client compatibility

### Fixed

- Brand detection for all 10 supported email domains
- Phone number formatting for international numbers
- HTML escaping for user-provided content

## [1.0.0] - 2025-12-14

### Added

#### Gmail Add-on

- Initial Gmail add-on implementation
- Brand selection dropdown with 9 brands
- Personal information form (name, title, email, phone)
- Profile image URL support
- Social media links (LinkedIn, X, Facebook, Instagram, WhatsApp)
- Promotional banner with custom link
- Signature preview card
- One-click Gmail signature application
- Compose trigger for signature insertion
- Reset settings functionality
- Help link to brand guidelines

#### Email Signature Generator

- Standalone batch deployment script
- Domain-wide signature deployment
- Automatic brand detection by email domain
- User alias support
- Zimbabwe flag accent strip (4px vertical)
- Job title extraction from Google Directory
- Phone number extraction and formatting
- Promotional banner configuration
- Daily trigger for automatic updates
- Comprehensive test suite

#### Brand Support

- Nyuchi Africa (nyuchi.com)
- Nyuchi Lingo (lingo.nyuchi.com)
- Nyuchi Learning (learning.nyuchi.com)
- Nyuchi Development (services.nyuchi.com)
- Nyuchi Foundation (foundation.nyuchi.com)
- Mukoko (mukoko.com)
- Mukoko News (news.mukoko.com, hararemetro.co.zw)
- Zimbabwe Travel Information (travel-info.co.zw)
- Technology Leaders of Africa (techdirectors.africa)

#### Design System

- Nyuchi purple primary color (#5f5873)
- Plus Jakarta Sans typography
- Noto Serif for brand names
- Zimbabwe flag gradient (5 colors, 20% each)
- Consistent spacing and styling

#### Infrastructure

- npm workspace configuration
- clasp deployment scripts
- Apps Script manifests
- Project documentation

### Security

- OAuth scope minimization
- HTML input escaping
- User properties isolation

---

## Version History Summary

| Version | Date       | Highlights                               |
| ------- | ---------- | ---------------------------------------- |
| 2.0.0   | 2025-12-15 | Tabbed UI, Admin features, Web dashboard |
| 1.0.0   | 2025-12-14 | Initial release with Gmail add-on        |

## Upgrade Guide

### From 1.x to 2.x

1. **Pull latest code**:

   ```bash
   git pull origin main
   ```

2. **Push to Apps Script**:

   ```bash
   npm run push:gmail
   ```

3. **Re-authorize** the add-on (new scopes required):
   - Gmail settings sharing
   - Admin directory read
   - Script app triggers

4. **Configure domain-wide delegation** (for Admin features):
   - Add OAuth Client ID to Google Admin Console
   - Grant required scopes

5. **Deploy web app** (for Dashboard):
   - Deploy > New deployment > Web app
   - Set access to domain users

## Links

- [GitHub Repository](https://github.com/nyuchi/workspace-tools)
- [Issue Tracker](https://github.com/nyuchi/workspace-tools/issues)
- [Security Policy](./SECURITY.md)
