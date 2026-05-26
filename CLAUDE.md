# Obsidian Spectacles Sync — Plugin Spec

## Project

Obsidian community plugin that exports the user's vault as a JSON graph and uploads it to a backend, so a Spectacles AR Lens can fetch it and render the vault as a 3D knowledge graph. Pairing between Obsidian and the Lens uses a 6-digit PIN.

**This doc covers the Obsidian plugin only.** Backend and Lens are separate projects.

## Stack

- TypeScript, Obsidian Plugin API
- esbuild (standard Obsidian plugin tooling)
- Target: Obsidian desktop + mobile, min API version 1.4.0
- No runtime deps beyond Obsidian API and `node-fetch` polyfill (Obsidian provides `requestUrl`)

## What the plugin does

1. On command or on save (configurable), walks the vault
2. Builds a JSON graph: notes (nodes) + links (edges) + tags + frontmatter
3. Generates a 6-digit PIN on first sync
4. POSTs `{ pin, vault }` to backend
5. Shows the PIN in a modal so user can type it into the Lens
6. Subsequent syncs reuse the PIN until it expires or user resets

## Data shape

The JSON payload sent to backend:

```ts
type VaultPayload = {
  pin: string;                    // 6-digit string
  vaultId: string;                // stable UUID per vault, stored in plugin settings
  vaultName: string;              // from app.vault.getName()
  syncedAt: number;               // unix ms
  notes: Note[];
  stats: { noteCount: number; linkCount: number; tagCount: number };
};

type Note = {
  id: string;                     // file path, normalized
  title: string;                  // basename without .md
  path: string;                   // full vault-relative path
  excerpt: string;                // first 280 chars of body, no frontmatter
  tags: string[];                 // ["#idea", "#project/x"]
  links: string[];                // resolved target paths (ids), deduped
  frontmatter: Record<string, unknown>;
  headings: { level: number; text: string }[];
  wordCount: number;
  createdAt: number;              // file.stat.ctime
  modifiedAt: number;             // file.stat.mtime
};
```

**Important:** do NOT send full note body in v1. Excerpt only. Reasons:
- Privacy: user opts into "full body sync" later as separate toggle
- Payload size: 2000-note vaults stay under 5MB
- Lens doesn't need full body for graph visualization

Add a `syncFullBody: boolean` setting (default false). When true, include `body: string` on each note.

## File structure

```
obsidian-spectacles-sync/
  manifest.json
  package.json
  tsconfig.json
  esbuild.config.mjs
  styles.css
  src/
    main.ts              # Plugin class, command registration
    settings.ts          # Settings interface + tab
    vault-serializer.ts  # Vault → VaultPayload
    sync-client.ts       # HTTP client
    pin.ts               # PIN generation + storage
    modal.ts             # PIN display modal
  README.md
```

## manifest.json

```json
{
  "id": "spectacles-sync",
  "name": "Spectacles Sync",
  "version": "0.1.0",
  "minAppVersion": "1.4.0",
  "description": "Sync your vault to Spectacles AR glasses to explore your notes as a 3D knowledge graph.",
  "author": "Max",
  "isDesktopOnly": false
}
```

## main.ts responsibilities

- Register command: "Sync vault to Spectacles" → runs full sync, opens PIN modal
- Register command: "Reset Spectacles PIN" → clears PIN, next sync generates new one
- Register settings tab
- If `autoSyncOnSave` enabled, debounce `vault.on('modify')` by 30s and sync
- Ribbon icon (glasses or sparkles lucide icon) → triggers sync command

## settings.ts

Settings interface:

```ts
type Settings = {
  backendUrl: string;             // default "https://api.spectacles-sync.app"
  pin: string | null;             // current PIN, null until first sync
  vaultId: string;                // generated once, persisted
  autoSyncOnSave: boolean;        // default false
  syncFullBody: boolean;          // default false
  excludeFolders: string[];       // default []
  excludeTags: string[];          // default []
  lastSyncAt: number | null;
};
```

Settings tab fields:
- Backend URL (text input, advanced)
- Auto-sync on save (toggle)
- Sync full note body (toggle, with warning text about privacy)
- Excluded folders (textarea, one per line)
- Excluded tags (textarea, one per line)
- "Show current PIN" button
- "Reset PIN" button (with confirmation)
- "Sync now" button
- Last sync timestamp (read-only)

## vault-serializer.ts

```ts
async function serializeVault(app: App, settings: Settings): Promise<VaultPayload>
```

Logic:
1. Get all markdown files via `app.vault.getMarkdownFiles()`
2. Filter out files in excludeFolders
3. For each file:
   - Get metadata via `app.metadataCache.getFileCache(file)` — this gives links, tags, frontmatter, headings already parsed
   - Read body via `app.vault.cachedRead(file)` (faster than `read`)
   - Strip frontmatter from body before computing excerpt
   - Resolve links: use `app.metadataCache.resolvedLinks[file.path]` for fast resolution
   - Skip note if any of its tags are in excludeTags
4. Compute stats
5. Return VaultPayload

**Performance:** for vaults > 5000 notes, show a Notice with progress. Use `setTimeout(0)` every 100 files to yield to UI thread.

## pin.ts

```ts
function generatePin(): string  // 6 random digits, "000000" to "999999"
```

Use `crypto.getRandomValues` not `Math.random`. PIN persisted in settings. Reset on user request only.

`vaultId` is a UUID v4 generated once and persisted. Backend uses (vaultId, pin) as the pairing key — vaultId is the stable identity, pin is the human-typeable handle.

## sync-client.ts

```ts
async function uploadVault(url: string, payload: VaultPayload): Promise<void>
```

Use Obsidian's `requestUrl` (NOT `fetch` — `requestUrl` bypasses CORS and works on mobile).

```ts
await requestUrl({
  url: `${backendUrl}/sync`,
  method: 'POST',
  contentType: 'application/json',
  body: JSON.stringify(payload),
});
```

Handle errors: show Notice on failure with the HTTP status. Retry once on network error.

## modal.ts

Custom modal showing the PIN in large monospace text. Buttons:
- "Copy PIN"
- "Done"

Style: PIN should be 48px font, letter-spacing 0.2em, centered. Show "Enter this PIN in the Spectacles Lens" as subtitle. Show vault name and note count below.

## Obsidian API reference notes for Claude Code

- `app.vault.getMarkdownFiles(): TFile[]`
- `app.vault.cachedRead(file: TFile): Promise<string>`
- `app.metadataCache.getFileCache(file): CachedMetadata | null`
  - `.links: LinkCache[]` — `{ link, original, displayText, position }`
  - `.tags: TagCache[]` — `{ tag, position }`
  - `.frontmatter: any`
  - `.headings: HeadingCache[]` — `{ heading, level, position }`
- `app.metadataCache.resolvedLinks: Record<string, Record<string, number>>`
  - Maps source path → target path → reference count
  - Use this for fast link resolution
- `normalizePath(path: string): string` from 'obsidian' — REQUIRED for any constructed path, this is the #1 review-rejection reason
- `requestUrl(req): Promise<RequestUrlResponse>` from 'obsidian' — use instead of `fetch`
- `Notice` from 'obsidian' for toasts
- `Modal` from 'obsidian' as base class
- `PluginSettingTab`, `Setting` from 'obsidian'

## Build / test workflow

1. Clone Obsidian's sample plugin: `git clone https://github.com/obsidianmd/obsidian-sample-plugin`
2. Strip it down, replace with files above
3. `npm install`
4. `npm run dev` — esbuild watches and rebuilds `main.js` in place
5. For testing: symlink the plugin folder into a test vault's `.obsidian/plugins/spectacles-sync/`
6. In Obsidian: Settings → Community plugins → enable "Spectacles Sync"
7. After code changes: Cmd+R in Obsidian (or use the "Hot Reload" community plugin)

## Mock backend for testing

Until real backend exists, point `backendUrl` at a local mock. Two-minute setup:

```bash
# Run in a separate terminal
npx http-echo-server 3000
```

Set backendUrl to `http://localhost:3000/sync` to confirm payload shape. Move to real backend after.

## Acceptance criteria for v0.1.0

- [ ] Plugin loads in Obsidian without errors
- [ ] "Sync vault to Spectacles" command appears in command palette
- [ ] Running command on a 100-note test vault produces correct JSON
- [ ] PIN modal shows 6 digits, copy button works
- [ ] PIN persists across Obsidian restarts
- [ ] Reset PIN command generates new PIN
- [ ] Excluded folders setting actually excludes
- [ ] Settings tab renders all fields, saves correctly
- [ ] Auto-sync on save debounces and triggers within 30s of last edit
- [ ] Works on Obsidian mobile (test on iOS)
- [ ] Uses `normalizePath()` everywhere a path is constructed
- [ ] No `console.log` left in production build
- [ ] README.md explains what plugin does, privacy policy link, setup steps

## Submission readiness (do NOT submit in v0.1, but build toward this)

- All paths normalized with `normalizePath()`
- No `eval`, no `Function()` constructor, no remote code loading
- Privacy disclosure in README: what data is sent, where, how to delete
- Clear "Reset & delete remote data" button in settings (calls `DELETE /vault/:vaultId`)
- Funding/sponsorship link optional

## Out of scope for v0.1

- Incremental sync (always full sync for now)
- Attachment upload (images, PDFs)
- End-to-end encryption (add in v0.3)
- Conflict resolution
- Sync status indicator in status bar
- Multiple Lens devices per vault

## Style preferences

- Direct, minimal code. No abstractions you don't need yet.
- TypeScript strict mode on
- No unnecessary classes; functions where functions suffice
- No comments explaining what code does; comments only for non-obvious *why*
- Match Obsidian's own plugin code style (look at obsidian-sample-plugin)

## First task for Claude Code

Scaffold the project structure, write all six source files per spec above, get it building with `npm run dev`, confirm it loads in a test vault. Stop and report before implementing auto-sync or settings tab — those are step 2.
