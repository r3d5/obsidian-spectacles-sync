import { App, CachedMetadata, getAllTags, normalizePath, Notice } from "obsidian";
import { Settings } from "./settings";

export interface Note {
  id: string;
  title: string;
  path: string;
  excerpt: string;
  tags: string[];
  links: string[];
  frontmatter: Record<string, unknown>;
  headings: { level: number; text: string }[];
  wordCount: number;
  createdAt: number;
  modifiedAt: number;
  body?: string;
}

export interface VaultPayload {
  vaultName: string;
  syncedAt: number;
  notes: Note[];
  stats: { noteCount: number; linkCount: number; tagCount: number };
}

export async function serializeVault(app: App, settings: Settings): Promise<VaultPayload> {
  const files = app.vault.getMarkdownFiles();
  const excludeFolders = settings.excludeFolders
    .map((f) => f.trim())
    .filter((f) => f.length > 0)
    .map((f) => normalizePath(f));
  const excludeTags = new Set(settings.excludeTags.map(normalizeTag).filter((t) => t.length > 1));

  const notes: Note[] = [];
  const allTags = new Set<string>();
  let linkCount = 0;
  let processed = 0;
  const showProgress = files.length > 5000;

  for (const file of files) {
    if (isInExcludedFolder(file.path, excludeFolders)) continue;

    const cache = app.metadataCache.getFileCache(file);
    const tags = cache ? [...new Set(getAllTags(cache) ?? [])] : [];
    if (tags.some((t) => excludeTags.has(t))) continue;

    const raw = await app.vault.cachedRead(file);
    const body = stripFrontmatter(raw, cache);
    const links = resolveLinks(app, file.path);

    const note: Note = {
      id: normalizePath(file.path),
      title: file.basename,
      path: file.path,
      excerpt: body.trimStart().slice(0, 280),
      tags,
      links,
      frontmatter: cleanFrontmatter(cache),
      headings: (cache?.headings ?? []).map((h) => ({ level: h.level, text: h.heading })),
      wordCount: countWords(body),
      createdAt: file.stat.ctime,
      modifiedAt: file.stat.mtime,
    };
    if (settings.syncFullBody) note.body = body;

    notes.push(note);
    tags.forEach((t) => allTags.add(t));
    linkCount += links.length;

    if (showProgress && ++processed % 100 === 0) {
      new Notice(`Spectacles Sync: ${processed}/${files.length} notes…`);
      await yieldToUI();
    }
  }

  return {
    vaultName: app.vault.getName(),
    syncedAt: Date.now(),
    notes,
    stats: { noteCount: notes.length, linkCount, tagCount: allTags.size },
  };
}

function isInExcludedFolder(path: string, excludeFolders: string[]): boolean {
  return excludeFolders.some((folder) => path === folder || path.startsWith(folder + "/"));
}

function normalizeTag(tag: string): string {
  const t = tag.trim();
  return t.startsWith("#") ? t : "#" + t;
}

function resolveLinks(app: App, path: string): string[] {
  const resolved = app.metadataCache.resolvedLinks[path] ?? {};
  return [...new Set(Object.keys(resolved).map((p) => normalizePath(p)))];
}

function stripFrontmatter(raw: string, cache: CachedMetadata | null): string {
  const end = cache?.frontmatterPosition?.end?.offset;
  if (typeof end === "number") return raw.slice(end).replace(/^\n/, "");
  if (raw.startsWith("---")) {
    const close = raw.indexOf("\n---", 3);
    if (close !== -1) {
      const nl = raw.indexOf("\n", close + 1);
      return nl !== -1 ? raw.slice(nl + 1) : "";
    }
  }
  return raw;
}

function cleanFrontmatter(cache: CachedMetadata | null): Record<string, unknown> {
  if (!cache?.frontmatter) return {};
  const { position, ...rest } = cache.frontmatter as Record<string, unknown>;
  return rest;
}

function countWords(text: string): number {
  const matches = text.match(/\S+/g);
  return matches ? matches.length : 0;
}

function yieldToUI(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
