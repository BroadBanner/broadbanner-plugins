#!/usr/bin/env node
/**
 * collect-tasks.mjs
 *
 * Deterministic enumerator for the `bb-scheduled-manager` skill (broadbanner-scheduled-tasks).
 *
 * It does the parts that should NOT be left to a language model: find the
 * project root, derive per-project template variables from
 * broadbanner.config.json, read every scheduled-task spec, substitute
 * {{VARS}}, validate, and emit a normalized JSON plan. The skill then loops
 * over the plan and calls the Cowork scheduler MCP tools (create/update),
 * which only Claude can do.
 *
 * Written as plain Node ESM (no TypeScript build step, no external deps) so it
 * runs cold in any environment that has `node` — a scheduled-task installer
 * must not depend on `npx tsx` + a package install to function.
 *
 * Usage:
 *   node collect-tasks.mjs [--project <path>] [--scaffold] [--list]
 *                          [--brand-slug <s>] [--substack-username <s>] ...
 *
 * Options:
 *   --project <path>  Project root (default: walk up from CWD to the nearest
 *                     broadbanner.config.json).
 *   --scaffold        Copy any shipped templates that the project is missing
 *                     into <root>/.broadbanner/scheduled-tasks/, then continue.
 *   --templates-dir <path>  Scaffold/refresh from THIS directory instead of the
 *                     engine's bundled references/templates/. A tier plugin (e.g.
 *                     broadbanner-pre-production) passes its own templates dir here
 *                     to install its task specs through the shared engine.
 *   --refresh         Like --scaffold, but ALSO overwrite existing specs from the
 *                     shipped templates (picks up template updates after a plugin
 *                     upgrade). Replaces local edits to those specs — reported in
 *                     `refreshed`.
 *   --list            Human-readable table instead of JSON.
 *   --only <list>     Install only the runs the user named: a comma list of desks
 *                     (writing | checking | library), personas (ki | bucky | mo |
 *                     bruce) or task ids/file names. "writing desk", "Ki & Bucky",
 *                     "the checking desk" all work. A spec matches when any name in
 *                     the list is its `desk`, one of its `personas`, its id, its file
 *                     name or the old name it `replaces`. Applies to scaffolding AND
 *                     to the emitted tasks; specs left out are listed in `skipped`.
 *                     A template with `optIn: true` (the Restream lane tasks, desk
 *                     `restream`) is scaffolded ONLY when --only names it.
 *
 *   Renamed tasks: a template's `replaces: <old-name>` frontmatter names the spec
 *   (and task id prefix `<old-name>-`) it supersedes. Scaffolding the new template
 *   moves the old spec to `.broadbanner/scheduled-tasks/retired/` so it can't
 *   register a duplicate, and every renamed task is reported in `migrations[]`
 *   ({ newId, oldName, oldIdPrefix, oldSpec?, oldCron?, retiredTo? }, or for a brand-bound copy
 *   whose id gained the project basename { newId, oldName, oldId, oldCopies } with an exact
 *   `oldId` and no `oldIdPrefix`) so the skill
 *   deletes the old live task and creates the new one.
 *
 *   Connector/no-CLI mode — broadbanner.config.json is OPTIONAL. When it is
 *   absent (a creator who never ran `banner-admin init`), the brand-scoped
 *   template vars come from these flags instead, which the manage
 *   skill fills from the MCP connector's whoami action context:
 *     --basename <s>           PROJECT_BASENAME / task-id label (default: dir name)
 *     --brand-slug <s>         BRAND_SLUG / BRAND_ID / POD_PREFIX
 *     --brand-display <s>      BRAND_DISPLAY
 *     --substack-username <s>  SUBSTACK_USERNAME
 *     --pod-ids <a,b,c>        POD_IDS (comma-separated)
 *   Flags win over config when both are present.
 *
 *   Release cadence — the release-substack-{text,clips} templates pull their
 *   cronExpression from {{TEXT_RELEASE_CRON}} / {{CLIP_RELEASE_CRON}}, resolved
 *   from a named preset so a low-frequency creator isn't stuck on the heavy
 *   default. Pick one of high | medium | low (default: medium):
 *     --cadence <preset>       high (busy) | medium (default) | low (light)
 *     --text-cron <expr>       raw override for {{TEXT_RELEASE_CRON}} (advanced)
 *     --clip-cron <expr>       raw override for {{CLIP_RELEASE_CRON}} (advanced)
 *   Config equivalent: { "scheduling": { "cadence": "low", "textCron"?, "clipCron"? } }.
 *   Resolution: raw flag > raw config > preset. A literal cron typed straight
 *   into a scaffolded spec also still wins (it's not a {{VAR}}).
 *
 * Output (default): a JSON object
 *   { projectRoot, projectBasename, specDir, vars, scheduleExplicit, tasks[], migrations[], skipped[], warnings[] }
 * where each task is
 *   { id, description, cronExpression?|fireAt?, enabled, runLocation, prompt, sourceFile,
 *     copyOf?, copies? }
 * A cron that fires more than once an hour (the scheduler's limit) comes out as hourly
 * copies: `copyOf` is the spec's id, `copies` every copy's id (`<id>`, `<id>-<mm>`, max 4).
 * scheduleExplicit is true when this run named --cadence / --text-cron / --clip-cron.
 * runLocation is "any" (default — no browser step, may run locally or in the cloud)
 * or "local" (the spec declared it must run on the operator's own computer).
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
// Default scaffold source: this engine's own bundled templates. A tier plugin can
// override it with --templates-dir <path> to scaffold ITS templates through the
// shared engine (var resolution, cadence, --refresh, the regression guard all reused).
const DEFAULT_TEMPLATES_DIR = path.resolve(SCRIPT_DIR, "..", "references", "templates");
const SPEC_SUBPATH = path.join(".broadbanner", "scheduled-tasks");

// ── arg parsing ──────────────────────────────────────────────────────────────
// String-valued flags map to opts keys; both `--flag value` and `--flag=value`
// forms are accepted. Override flags let the skill supply connector-derived vars
// when there is no broadbanner.config.json.
const STRING_FLAGS = {
  "--project": "project",
  "--templates-dir": "templatesDir",
  "--basename": "basename",
  "--brand-slug": "brandSlug",
  "--brand-display": "brandDisplay",
  "--substack-username": "substackUsername",
  "--pod-ids": "podIds",
  "--cadence": "cadence",
  "--text-cron": "textCron",
  "--clip-cron": "clipCron",
  "--only": "only",
};

function parseArgs(argv) {
  const opts = {
    project: null,
    templatesDir: null,
    scaffold: false,
    refresh: false,
    list: false,
    basename: null,
    brandSlug: null,
    brandDisplay: null,
    substackUsername: null,
    podIds: null,
    cadence: null,
    textCron: null,
    clipCron: null,
    only: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    let matched = false;
    for (const [flag, key] of Object.entries(STRING_FLAGS)) {
      if (a === flag) {
        opts[key] = argv[++i];
        matched = true;
        break;
      }
      if (a.startsWith(flag + "=")) {
        opts[key] = a.slice(flag.length + 1);
        matched = true;
        break;
      }
    }
    if (matched) continue;
    if (a === "--scaffold") opts.scaffold = true;
    else if (a === "--refresh") opts.refresh = true;
    else if (a === "--list") opts.list = true;
    else if (a === "--help" || a === "-h") opts.help = true;
    else process.stderr.write(`warning: unknown option ${a}\n`);
  }
  return opts;
}

// ── project resolution ───────────────────────────────────────────────────────
function findProjectRoot(start) {
  let dir = path.resolve(start);
  const { root } = path.parse(dir);
  while (true) {
    if (fs.existsSync(path.join(dir, "broadbanner.config.json"))) return dir;
    if (dir === root) return null;
    dir = path.dirname(dir);
  }
}

function loadConfig(root) {
  const p = path.join(root, "broadbanner.config.json");
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch (err) {
    process.stderr.write(`warning: could not parse ${p}: ${err.message}\n`);
    return {};
  }
}

// ── release cadence presets ───────────────────────────────────────────────────
// The release-substack-{text,clips} templates reference {{TEXT_RELEASE_CRON}} /
// {{CLIP_RELEASE_CRON}} instead of a hard-coded cron, so a creator picks one word
// (high | medium | low) instead of hand-tuning two cron strings. Text release
// fast-exits when nothing is pending, so its cost scales with run count — the
// reason a low-frequency creator wants a lighter cadence than the busy default.
// The Cowork scheduler runs a task at most once an hour, so a cron that fires more
// often is registered as hourly staggered copies (see splitHourly); the presets name
// the minutes, off the round hour so they don't pile onto other tasks.
const CADENCE_PRESETS = {
  // Busy publication: text every 15 min (4 hourly copies), clips every 30 min 8am–10pm.
  high: { TEXT_RELEASE_CRON: "12,27,42,57 * * * *", CLIP_RELEASE_CRON: "0,30 8-22 * * *" },
  // Default: text every 30 min (2 hourly copies), clips hourly 8am–10pm.
  medium: { TEXT_RELEASE_CRON: "12,42 * * * *", CLIP_RELEASE_CRON: "0 8-22 * * *" },
  // Light: a handful of passes a day — lowest usage, highest lag.
  low: { TEXT_RELEASE_CRON: "0 9-21 * * *", CLIP_RELEASE_CRON: "0 10,14,18 * * *" },
};
const DEFAULT_CADENCE = "medium";

// Resolve the two release crons from (in order): a raw override (flag/config),
// then the named preset. An unknown cadence name warns and falls back to medium.
function resolveReleaseCrons(cfg, opts, warnings) {
  const sched = (cfg && cfg.scheduling) || {};
  let name = opts.cadence || sched.cadence || DEFAULT_CADENCE;
  if (!Object.prototype.hasOwnProperty.call(CADENCE_PRESETS, name)) {
    warnings.push(
      `unknown cadence "${name}" — expected high|medium|low; using ${DEFAULT_CADENCE}`,
    );
    name = DEFAULT_CADENCE;
  }
  const preset = CADENCE_PRESETS[name];
  return {
    TEXT_RELEASE_CRON: opts.textCron || sched.textCron || preset.TEXT_RELEASE_CRON,
    CLIP_RELEASE_CRON: opts.clipCron || sched.clipCron || preset.CLIP_RELEASE_CRON,
  };
}

// ── hourly staggered copies ───────────────────────────────────────────────────
// The scheduler refuses a task more often than hourly. A cron whose minute field
// names more than one minute (`*/30`, `12,42`, `0-59/15`) becomes one hourly task
// per minute: the first keeps the spec's id, the others are `<id>-<mm>`. More than
// MAX_COPIES minutes are thinned to MAX_COPIES evenly spaced ones (with a warning).
const MAX_COPIES = 4;
function minutesOf(field) {
  const out = new Set();
  for (const part of String(field).split(",")) {
    const m = /^(\*|\d{1,2}(?:-\d{1,2})?)(?:\/(\d{1,2}))?$/.exec(part.trim());
    if (!m) return null;
    const step = m[2] ? Number(m[2]) : 1;
    let lo, hi;
    if (m[1] === "*") [lo, hi] = [0, 59];
    else if (m[1].includes("-")) [lo, hi] = m[1].split("-").map(Number);
    else [lo, hi] = m[2] ? [Number(m[1]), 59] : [Number(m[1]), Number(m[1])];
    if (!(step >= 1) || lo > hi || hi > 59) return null;
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  return [...out].sort((a, b) => a - b);
}
function splitHourly(cron, warnings, file) {
  const fields = String(cron).trim().split(/\s+/);
  if (fields.length !== 5) return null;
  let mins = minutesOf(fields[0]);
  if (!mins || mins.length < 2) return null;
  if (mins.length > MAX_COPIES) {
    const kept = Array.from({ length: MAX_COPIES }, (_, i) => mins[Math.floor((i * mins.length) / MAX_COPIES)]);
    warnings.push(
      `${file}: "${cron}" runs ${mins.length} times an hour; the scheduler allows hourly at most, so it becomes ${MAX_COPIES} hourly copies at :${kept.map(pad2).join(", :")}`,
    );
    mins = kept;
  }
  const rest = fields.slice(1).join(" ");
  return mins.map((m) => ({ minute: m, cron: `${m} ${rest}` }));
}
function pad2(n) {
  return String(n).padStart(2, "0");
}
// What each copy's prompt adds, so copies sharing one queue never post an item twice.
function copiesNote(ids, minutes) {
  return (
    `\n\n## Staggered copies\n\nThe scheduler runs a task at most once an hour, so this task runs as ${ids.length} hourly copies ` +
    `(${ids.map((id, i) => `\`${id}\` at :${pad2(minutes[i])}`).join(", ")}) that share one queue. ` +
    `Take only items the connector still lists as pending, and right before posting each one check that it is still pending. ` +
    `If a note on the account from the last hour has exactly the same full text and the same media (image or video present or absent, the same file) ` +
    `and was posted after the item was queued, another copy posted it but didn't get to mark it: mark it posted and don't post it again. ` +
    `If you're not sure it's the same post, leave it pending, don't post it this run, and say so in the run report, ` +
    `with the way out: check the account's notes, then mark it posted (ask Claude to) or cancel it in the BannerBlast Queue.\n`
  );
}

// ── template variables, derived from config + override flags ──────────────────
// Override flags (opts.*) win over broadbanner.config.json, which is itself
// optional — a creator on the connector/no-CLI path has no config, so the skill
// passes the brand-scoped vars in from the MCP connector's whoami action context.
function deriveVars(root, cfg, opts = {}, warnings = []) {
  const basename = opts.basename || path.basename(root);
  // Brand isolation is OPT-IN. Only an explicit --brand-slug/--brand-display sets
  // it — we intentionally do NOT fall back to the first configured/onboarded brand.
  // A multi-brand creator installs BRANDLESS by default, so the schedule-live tasks
  // process ready shows across ALL series they host instead of being silently pinned
  // to whichever brand happened to sort first (which mis-scoped installs to BABM).
  const brandSlug = opts.brandSlug || "";
  const brandDisplay = opts.brandDisplay || "";
  const podIds =
    opts.podIds != null
      ? opts.podIds.split(",").map((s) => s.trim()).filter(Boolean)
      : (cfg.user && cfg.user.effectivePodIds) || [];
  const podIdsStr = podIds.join(", ");
  // Adaptive phrasing so the schedule-live templates read correctly whether the
  // install is brandless (default) or scoped to one brand via --brand-slug.
  const brandIsolation = brandSlug
    ? "**Brand isolation:** ALSO require the show's `podId` to start with `" +
      brandSlug +
      "-` (" +
      (brandDisplay || brandSlug) +
      " series" +
      (podIdsStr ? ": " + podIdsStr : "") +
      "). Never process shows from other brands."
    : "**All your brands:** do NOT restrict by brand — process every ready show across all series you host" +
      (podIdsStr ? " (" + podIdsStr + ")" : "") +
      ". Make sure the connected browser is logged into the Substack publication that matches each show's brand before it runs.";
  const publicationTarget = brandDisplay
    ? "the " + brandDisplay + " Substack publication"
    : "the Substack publication that matches each show's brand";
  const brandLabel = brandDisplay || "your onboarded brands";
  return {
    PROJECT_BASENAME: basename,
    PROJECT_ROOT: `~/${basename}`,
    CREDS_DIR: `~/.broadbanner/${basename}`,
    BRAND_SLUG: brandSlug,
    BRAND_ID: opts.brandSlug || "",
    BRAND_DISPLAY: brandDisplay,
    BRAND_LABEL: brandLabel,
    POD_PREFIX: brandSlug ? `${brandSlug}-` : "",
    POD_IDS: podIdsStr,
    BRAND_ISOLATION: brandIsolation,
    PUBLICATION_TARGET: publicationTarget,
    SUBSTACK_USERNAME: opts.substackUsername || (cfg.user && cfg.user.substackUsername) || "",
    ...resolveReleaseCrons(cfg, opts, warnings),
  };
}

function substitute(str, vars, warnings, where) {
  return String(str).replace(/\{\{\s*([A-Z0-9_]+)\s*\}\}/g, (m, name) => {
    if (Object.prototype.hasOwnProperty.call(vars, name)) return vars[name];
    warnings.push(`unresolved variable {{${name}}} in ${where}`);
    return m;
  });
}

// ── minimal frontmatter parser (no YAML dependency) ──────────────────────────
function parseSpec(raw) {
  if (!raw.startsWith("---")) {
    return { frontmatter: {}, body: raw.trim() };
  }
  // Find the closing '---' on its own line.
  const lines = raw.split(/\r?\n/);
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      end = i;
      break;
    }
  }
  if (end === -1) return { frontmatter: {}, body: raw.trim() };

  const fm = {};
  for (let i = 1; i < end; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    // Strip a matching pair of surrounding quotes.
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    fm[key] = val;
  }
  const body = lines.slice(end + 1).join("\n").trim();
  return { frontmatter: fm, body };
}

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Where a task may run. Cowork cloud sessions have no browser, so any spec that
// drives Substack/Restream must be "local" (all shipped templates are). "any" is
// only for a spec with no browser step.
const CLOUD_BROWSER_TEXT = /cloud environment's own browser|## Runs in the cloud|\*\*Runs in the cloud\.\*\*/i;
const BROWSER_STEP_TEXT = /browser automation|Claude[- ]in[- ]Chrome|drives? (a|the|your) .*browser/i;

function coerceRunLocation(v, warnings, file) {
  if (v === undefined || v === null || v === "") return "any";
  const s = String(v).trim().toLowerCase();
  if (s === "any" || s === "local") return s;
  warnings.push(`${file}: unknown runLocation "${v}" (expected any | local); using "any"`);
  return "any";
}

function coerceBool(v, dflt) {
  if (v === undefined || v === null || v === "") return dflt;
  if (typeof v === "boolean") return v;
  return /^(true|yes|1|on)$/i.test(String(v).trim());
}

// ── selection (--only) ───────────────────────────────────────────────────────
// Persona and desk names as people say them. Kilo and Mochi are Ki's and Mo's
// full names.
const NAME_ALIASES = { kilo: "ki", mochi: "mo", reference: "library", references: "library" };
const FILLER = new Set(["the", "desk", "desks", "runs", "run", "nightly", "tasks", "task", "and", "for", "scheduled"]);

function listOf(v) {
  if (!v) return [];
  return String(v)
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
}

// "the writing desk, Ki & Bucky" → [{ raw: "the writing desk", words: ["writing"] }, …]
function parseSelection(only) {
  if (!only) return null;
  return listOf(only).map((raw) => {
    const words = raw
      .split(/[\s+&/]+/)
      .map((w) => w.replace(/[^a-z0-9-]/g, ""))
      .filter((w) => w && !FILLER.has(w))
      .map((w) => NAME_ALIASES[w] || w.replace(/-desk$/, ""));
    return { raw, slug: slugify(raw), words };
  });
}

// What a spec answers to: its desk, personas, id, file stem and the old name it replaces.
function specNames(fm, id, file) {
  return {
    tags: new Set([...listOf(fm.desk), ...listOf(fm.personas)]),
    // A brand-bound copy also answers to the template it came from (`boundFrom`).
    ids: new Set([id, file.replace(/\.md$/, ""), ...listOf(fm.replaces), ...listOf(fm.boundFrom)].filter(Boolean)),
  };
}

function selectionMatches(sel, names) {
  if (!sel) return true;
  return sel.some(
    (s) => names.ids.has(s.slug) || (s.words.length > 0 && s.words.some((w) => names.tags.has(w))),
  );
}

function readFrontmatter(file) {
  try {
    return parseSpec(fs.readFileSync(file, "utf8")).frontmatter;
  } catch {
    return {};
  }
}

// ── scaffold ─────────────────────────────────────────────────────────────────
// Default: copy only MISSING templates (never clobber a project's own specs).
// With `refresh`, OVERWRITE existing specs from the shipped templates too — the
// escape hatch for when a plugin update ships new template content but the
// project's already-scaffolded specs are stale. Refreshed files are reported
// separately so the skill can tell the user what was overwritten.
// A `bindsBrand: true` template (the brand-account release task) is written into the project
// with the brand fixed in it (`<stem>-<slug>.md`, `boundBrand: <slug>`), so the brand it acts
// for never depends on the flags of a later, unrelated install or update (Review F1.1).
const BOUND_BRAND_RE = /^[a-z0-9][a-z0-9_-]{0,62}$/;
function bindBrand(raw, slug, stem) {
  const text = raw.replace(/\{\{\s*(BRAND_SLUG|BRAND_ID)\s*\}\}/g, slug);
  return text.replace(/^---\n/, `---\nboundBrand: ${slug}\nboundFrom: ${stem}\n`);
}

function scaffold(specDir, templatesDir, warnings, refresh = false, sel = null, brandSlug = "") {
  const copied = [];
  const refreshed = [];
  const retired = [];
  if (!fs.existsSync(templatesDir)) {
    warnings.push(`no templates dir at ${templatesDir}`);
    return { copied, refreshed, retired };
  }
  fs.mkdirSync(specDir, { recursive: true });
  // Old names already replaced by a spec in this project: never scaffold them back
  // (an opt-in replacement, e.g. the Restream lane tasks, stays in charge).
  const replacedHere = new Set();
  for (const f of fs.readdirSync(specDir)) {
    if (f.endsWith(".md")) for (const old of listOf(readFrontmatter(path.join(specDir, f)).replaces)) replacedHere.add(old);
  }
  const shipped = new Set(fs.readdirSync(templatesDir).filter((f) => f.endsWith(".md")).map((f) => f.replace(/\.md$/, "")));
  for (const f of fs.readdirSync(templatesDir).sort()) {
    if (!f.endsWith(".md")) continue;
    const fm = readFrontmatter(path.join(templatesDir, f));
    const id = slugify(fm.id || f.replace(/\.md$/, ""));
    const names = specNames(fm, id, f);
    // `--only schedule-restream-live` means that template, which still ships, not the opt-in lanes that can replace it.
    if (coerceBool(fm.optIn, false)) for (const old of listOf(fm.replaces)) if (shipped.has(old)) names.ids.delete(old);
    if (!selectionMatches(sel, names)) continue; // --only: not asked for
    if (coerceBool(fm.bindsBrand, false)) {
      const stem = f.replace(/\.md$/, "");
      const raw = fs.readFileSync(path.join(templatesDir, f), "utf8");
      // Refresh: rewrite each copy already here for its OWN brand, never the run's flag.
      if (refresh) {
        for (const g of fs.readdirSync(specDir)) {
          if (!g.startsWith(`${stem}-`) || !g.endsWith(".md")) continue;
          const bound = String(readFrontmatter(path.join(specDir, g)).boundBrand ?? "");
          if (!BOUND_BRAND_RE.test(bound) || g !== `${stem}-${bound}.md`) continue;
          fs.writeFileSync(path.join(specDir, g), bindBrand(raw, bound, stem));
          refreshed.push(g);
        }
      }
      // A new copy only when --only names it, and only with an explicit --brand-slug.
      if (!sel) continue;
      if (!brandSlug) {
        warnings.push(`${f} needs --brand-slug <brand> (the brand account it releases); not installed`);
        continue;
      }
      if (!BOUND_BRAND_RE.test(brandSlug)) {
        warnings.push(`${f}: --brand-slug "${brandSlug}" isn't a brand id; not installed`);
        continue;
      }
      const name = `${stem}-${brandSlug}.md`;
      const dest = path.join(specDir, name);
      if (fs.existsSync(dest) && !refresh) continue;
      if (!fs.existsSync(dest)) {
        fs.writeFileSync(dest, bindBrand(raw, brandSlug, stem));
        copied.push(name);
      }
      continue;
    }
    const dest = path.join(specDir, f);
    const exists = fs.existsSync(dest);
    // optIn: true → installed only when --only names it (refreshed once it's here).
    if (!sel && coerceBool(fm.optIn, false) && !exists) continue;
    if (!exists && replacedHere.has(f.replace(/\.md$/, ""))) continue;
    // A renamed task: move the old spec aside so it can't register a duplicate.
    for (const old of listOf(fm.replaces)) {
      const oldSpec = path.join(specDir, `${old}.md`);
      if (!fs.existsSync(oldSpec)) continue;
      const retiredDir = path.join(specDir, "retired");
      fs.mkdirSync(retiredDir, { recursive: true });
      const to = path.join(retiredDir, `${old}.md`);
      fs.renameSync(oldSpec, to);
      retired.push({ from: `${old}.md`, to: path.relative(specDir, to), replacedBy: f });
    }
    if (exists && !refresh) continue; // default: never clobber project specs
    fs.copyFileSync(path.join(templatesDir, f), dest);
    (exists ? refreshed : copied).push(f);
  }
  if (refreshed.length) {
    warnings.push(
      `--refresh overwrote ${refreshed.length} existing spec(s) from the shipped templates: ${refreshed.join(", ")}. Any local edits to those specs were replaced.`,
    );
  }
  return { copied, refreshed, retired };
}

// ── main ─────────────────────────────────────────────────────────────────────
function main() {
  const opts = parseArgs(process.argv);
  if (opts.help) {
    process.stdout.write(
      "Usage: node collect-tasks.mjs [--project <path>] [--templates-dir <path>] [--scaffold] [--refresh] [--list]\n" +
        "                              [--only writing|checking|library|ki|bucky|mo|bruce|<task id>,...]\n" +
        "                              [--cadence high|medium|low] [--text-cron <expr>] [--clip-cron <expr>]\n",
    );
    return;
  }

  const root = opts.project
    ? path.resolve(opts.project.replace(/^~(?=$|\/)/, os.homedir()))
    : findProjectRoot(process.cwd());

  if (!root) {
    process.stderr.write(
      "error: no project root found (pass --project <path>)\n",
    );
    process.exit(1);
  }

  // broadbanner.config.json is OPTIONAL. With it (CLI path), vars are derived
  // from it. Without it (connector/no-CLI path), vars come from the override
  // flags the skill fills from the MCP connector's whoami action context.
  const hasConfig = fs.existsSync(path.join(root, "broadbanner.config.json"));
  const cfg = hasConfig ? loadConfig(root) : {};
  const warnings = [];
  const vars = deriveVars(root, cfg, opts, warnings);
  const specDir = path.join(root, SPEC_SUBPATH);
  if (!hasConfig) {
    warnings.push(
      "no broadbanner.config.json — connector/no-CLI mode; brand-scoped vars come from override flags (the skill supplies them from whoami action context).",
    );
    if (!vars.BRAND_SLUG) {
      warnings.push(
        "Brandless install (the default): the schedule-live tasks will process ready shows across ALL brands you host — not pinned to one brand. The release tasks (text + clips) are brandless too. Pass --brand-slug <slug> ONLY to restrict a single-brand workspace to that one brand.",
      );
    }
  }

  // Scaffold source: --templates-dir if given (a tier plugin scaffolding ITS own
  // templates through this engine), else this engine's bundled templates.
  const templatesDir = opts.templatesDir
    ? path.resolve(opts.templatesDir.replace(/^~(?=$|\/)/, os.homedir()))
    : DEFAULT_TEMPLATES_DIR;

  const sel = parseSelection(opts.only);
  if (opts.only && (!sel.length || sel.every((s) => !s.words.length && !s.slug))) {
    warnings.push(`--only "${opts.only}" names nothing; installing nothing`);
  }

  let scaffolded = [];
  let refreshed = [];
  let retired = [];
  if (opts.scaffold || opts.refresh) {
    ({ copied: scaffolded, refreshed, retired } = scaffold(
      specDir,
      templatesDir,
      warnings,
      opts.refresh,
      sel,
      opts.brandSlug || "",
    ));
  }

  // Old name → the template/spec that replaces it, from the shipped templates and
  // from specs already in the project (both carry `replaces:`).
  const replacedBy = new Map();
  for (const dir of [templatesDir, specDir]) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".md")) continue;
      const fm = readFrontmatter(path.join(dir, f));
      // An opt-in template replaces nothing until it is installed in the project.
      if (dir === templatesDir && coerceBool(fm.optIn, false)) continue;
      const id = slugify(substitute(fm.id || f.replace(/\.md$/, ""), vars, [], f));
      for (const old of listOf(fm.replaces)) {
        if (!replacedBy.has(old)) replacedBy.set(old, { id, file: f, fm });
      }
    }
  }
  const skipped = [];
  const migrations = [];
  const matchedSel = new Set();

  const tasks = [];
  const seenIds = new Set();
  if (fs.existsSync(specDir)) {
    const files = fs
      .readdirSync(specDir)
      .filter((f) => f.endsWith(".md"))
      .sort();
    for (const f of files) {
      const full = path.join(specDir, f);
      const raw = fs.readFileSync(full, "utf8");
      const { frontmatter, body } = parseSpec(raw);
      const stem = f.replace(/\.md$/, "");

      // An old spec whose renamed replacement is already in the project: never
      // register it (that would duplicate the run). Without the replacement yet,
      // keep it and say how to migrate.
      if (replacedBy.has(stem)) {
        const r = replacedBy.get(stem);
        if (fs.existsSync(path.join(specDir, r.file))) {
          warnings.push(`${f}: renamed to ${r.file}; not registered (the old task is in migrations[])`);
          continue;
        }
        warnings.push(
          `${f}: this run was renamed to ${r.id}. Re-run with --scaffold to migrate it (the old spec moves to retired/).`,
        );
      }

      const rawId = frontmatter.id
        ? substitute(frontmatter.id, vars, warnings, f)
        : f.replace(/\.md$/, "");
      let id = slugify(rawId);
      // A brand-bound copy's id ends with the project's basename (`<stem>-<brand>-<basename>`),
      // so "uninstall all of this project's tasks" (basename suffix) finds it and two projects
      // never mint the same id. Copies written before that (`id: <stem>-<brand>`) register under
      // the new id without a --refresh (spec file and prompt untouched), and every bound copy
      // reports the old id as an exact rename, so the skill deletes that live task if it's there.
      let legacyBoundId = "";
      const boundBrand = String(frontmatter.boundBrand ?? "");
      const boundFrom = String(frontmatter.boundFrom ?? "");
      if (boundBrand && boundFrom) {
        legacyBoundId = slugify(`${boundFrom}-${boundBrand}`);
        if (id === legacyBoundId) id = slugify(`${legacyBoundId}-${vars.PROJECT_BASENAME}`);
        if (id === legacyBoundId) legacyBoundId = "";
      }
      if (!id) {
        warnings.push(`${f}: could not derive a task id; skipped`);
        continue;
      }
      const names = specNames(frontmatter, id, f);
      if (!selectionMatches(sel, names)) {
        skipped.push({ id, sourceFile: path.relative(root, full) });
        continue;
      }
      if (sel) {
        for (const s of sel) {
          if (names.ids.has(s.slug) || s.words.some((w) => names.tags.has(w))) matchedSel.add(s.raw);
        }
      }
      if (seenIds.has(id)) {
        warnings.push(`${f}: duplicate task id "${id}"; skipped`);
        continue;
      }
      const cron = frontmatter.cronExpression
        ? substitute(frontmatter.cronExpression, vars, warnings, f).trim()
        : "";
      const fireAt = frontmatter.fireAt
        ? substitute(frontmatter.fireAt, vars, warnings, f).trim()
        : "";
      if (cron && fireAt) {
        warnings.push(`${f}: has both cronExpression and fireAt; using cronExpression`);
      }
      const prompt = substitute(body, vars, warnings, f);
      if (!prompt.trim()) {
        warnings.push(`${f}: empty prompt body; skipped`);
        continue;
      }
      const description = substitute(
        frontmatter.description || id,
        vars,
        warnings,
        f,
      );

      const runLocation = coerceRunLocation(frontmatter.runLocation, warnings, f);
      // Specs scaffolded by the short-lived cloud-only build (scheduled-tasks 0.5.0 /
      // pre-production 0.3.0) tell the run to use the cloud environment's browser,
      // which doesn't exist, so the run stops before posting anything.
      if (CLOUD_BROWSER_TEXT.test(body) || runLocation !== "local" && BROWSER_STEP_TEXT.test(body)) {
        warnings.push(
          `${f}: this spec drives a browser but isn't set up to run on this computer (scaffolded from the cloud-only templates?). Cowork cloud sessions have no browser — re-run with --refresh and install it with Home's cloud mode OFF.`,
        );
      }

      const task = {
        id,
        description,
        desk: listOf(frontmatter.desk)[0] || null,
        personas: listOf(frontmatter.personas),
        enabled: coerceBool(frontmatter.enabled, true),
        runLocation,
        prompt,
        sourceFile: path.relative(root, full),
      };
      if (cron) task.cronExpression = cron;
      else if (fireAt) task.fireAt = fireAt;
      // neither => ad-hoc (manual-run-only) task

      // More often than hourly → hourly staggered copies (`<id>`, `<id>-<mm>`, …).
      const copies = task.cronExpression ? splitHourly(task.cronExpression, warnings, f) : null;
      if (copies) {
        const copyIds = copies.map((c, i) => (i === 0 ? id : slugify(`${id}-${pad2(c.minute)}`)));
        const minutes = copies.map((c) => c.minute);
        copies.forEach((c, i) => {
          if (seenIds.has(copyIds[i])) {
            warnings.push(`${f}: duplicate task id "${copyIds[i]}"; skipped`);
            return;
          }
          tasks.push({
            ...task,
            id: copyIds[i],
            cronExpression: c.cron,
            prompt: task.prompt + copiesNote(copyIds, minutes),
            copyOf: id,
            copies: copyIds,
          });
          seenIds.add(copyIds[i]);
        });
      } else {
        tasks.push(task);
        seenIds.add(id);
      }

      if (legacyBoundId) {
        // Exact id, this project only: no prefix (the new id starts with the old one).
        // `oldCopies`: the old id's hand-made hourly copies (`<oldId>-<mm>`) go with it.
        migrations.push({ newId: id, oldName: stem, oldId: legacyBoundId, oldCopies: true });
      }

      for (const old of listOf(frontmatter.replaces)) {
        const m = { newId: id, oldName: old, oldIdPrefix: `${old}-` };
        const oldSpec = path.join(specDir, `${old}.md`);
        const ret = retired.find((r) => r.from === `${old}.md`);
        const oldFile = fs.existsSync(oldSpec)
          ? oldSpec
          : ret
            ? path.join(specDir, ret.to)
            : fs.existsSync(path.join(specDir, "retired", `${old}.md`))
              ? path.join(specDir, "retired", `${old}.md`)
              : null;
        if (oldFile) {
          m.oldSpec = path.relative(root, oldFile);
          const oldFm = readFrontmatter(oldFile);
          if (oldFm.cronExpression) {
            const oldCron = substitute(oldFm.cronExpression, vars, [], old).trim();
            m.oldCron = oldCron;
            if (task.cronExpression && oldCron !== task.cronExpression) {
              warnings.push(
                `${old}: the old task ran on "${oldCron}"; ${id} ships with "${task.cronExpression}". Ask which to keep.`,
              );
            }
          }
        }
        if (ret) m.retiredTo = path.relative(root, path.join(specDir, ret.to));
        migrations.push(m);
      }
    }
    if (sel) {
      for (const s of sel) {
        if (!matchedSel.has(s.raw)) {
          warnings.push(
            `--only: "${s.raw}" matched no spec here (desks: writing, checking, library, restream; personas: ki, bucky, mo, bruce). Is it shipped by another plugin's templates?`,
          );
        }
      }
    }
  } else if (!opts.scaffold && !opts.refresh) {
    warnings.push(
      `no spec dir at ${path.relative(root, specDir)} — run with --scaffold to create it from templates`,
    );
  }

  if (opts.list) {
    process.stdout.write(`\nProject: ${vars.PROJECT_BASENAME}  (${root})\n`);
    process.stdout.write(`Spec dir: ${path.relative(root, specDir)}\n`);
    process.stdout.write(
      `Release cadence: text ${vars.TEXT_RELEASE_CRON} | clips ${vars.CLIP_RELEASE_CRON}\n`,
    );
    if (scaffolded.length) {
      process.stdout.write(`Scaffolded: ${scaffolded.join(", ")}\n`);
    }
    if (refreshed.length) {
      process.stdout.write(`Refreshed (overwritten from templates): ${refreshed.join(", ")}\n`);
    }
    if (opts.only) process.stdout.write(`Only: ${opts.only}\n`);
    for (const r of retired) {
      process.stdout.write(`Retired old spec: ${r.from} → ${r.to} (replaced by ${r.replacedBy})\n`);
    }
    process.stdout.write(`\nResolved tasks (${tasks.length}):\n`);
    for (const t of tasks) {
      const when = t.cronExpression
        ? `cron "${t.cronExpression}"`
        : t.fireAt
          ? `once @ ${t.fireAt}`
          : "ad-hoc (manual only)";
      process.stdout.write(
        `  • ${t.id}\n      ${when}   enabled=${t.enabled}   runLocation=${t.runLocation}\n      ${t.description}\n      ← ${t.sourceFile}\n`,
      );
    }
    if (migrations.length) {
      process.stdout.write(`\nRenamed (delete the old live task, create the new one):\n`);
      for (const m of migrations) {
        process.stdout.write(
          `  • ${m.oldId ? `${m.oldId} + its -<mm> copies (this project)` : `${m.oldIdPrefix}*`} → ${m.newId}${m.oldCron ? `   (old cron "${m.oldCron}")` : ""}\n`,
        );
      }
    }
    if (skipped.length) {
      process.stdout.write(`\nNot selected by --only: ${skipped.map((x) => x.id).join(", ")}\n`);
    }
    if (warnings.length) {
      process.stdout.write(`\nWarnings:\n`);
      for (const w of warnings) process.stdout.write(`  ! ${w}\n`);
    }
    process.stdout.write("\n");
    return;
  }

  const out = {
    projectRoot: root,
    projectBasename: vars.PROJECT_BASENAME,
    specDir: path.relative(root, specDir),
    only: opts.only || null,
    scaffolded,
    refreshed,
    retired,
    vars,
    // true when this run named a schedule (--cadence / --text-cron / --clip-cron): only
    // then may the skill change a live task's schedule or remove its extra copies.
    scheduleExplicit: Boolean(opts.cadence || opts.textCron || opts.clipCron),
    tasks,
    migrations,
    skipped,
    warnings,
  };
  process.stdout.write(JSON.stringify(out, null, 2) + "\n");
}

main();
