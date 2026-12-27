/**
 * Läser den publicerade releasen från data.mandatorn.se, eller från en lokal katalog i tester.
 * Varje fil kontrolleras mot manifestets storlek och SHA-256, precis som på sajten.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { SCHEMA_VERSION, type Manifest } from "@contracts/contracts";

export const DEFAULT_DATA = "https://data.mandatorn.se";
const MANIFEST_TTL_MS = 60_000;
const TIMEOUT_MS = 10_000;
const MAX_CACHED_FILES = 100;

/** Fel vars text får visas för användaren. */
export class UserError extends Error {}

export class Release {
  private manifestCache: { at: number; value: Manifest } | null = null;
  private pending: Promise<Manifest> | null = null;
  /** Filerna är innehållsadresserade och ändras aldrig, så de kan sparas tills platsen tar slut. */
  private files = new Map<string, Promise<unknown>>();

  constructor(private readonly base: string = DEFAULT_DATA) {}

  private async bytes(key: string): Promise<Buffer> {
    if (!/^https?:\/\//.test(this.base)) return readFile(path.join(this.base, key));
    const res = await fetch(`${this.base.replace(/\/$/, "")}/${key}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": "mandatorn-mcp" },
    });
    if (!res.ok) throw new Error(`${key}: HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  async manifest(): Promise<Manifest> {
    if (this.manifestCache && Date.now() - this.manifestCache.at < MANIFEST_TTL_MS) return this.manifestCache.value;
    this.pending ??= this.loadManifest().finally(() => { this.pending = null; });
    return this.pending;
  }

  private async loadManifest(): Promise<Manifest> {
    let value: Manifest;
    try {
      value = JSON.parse((await this.bytes("manifest.json")).toString("utf-8")) as Manifest;
    } catch (e) {
      // Tillfälligt avbrott: den senast lästa releasen är fortfarande giltig, och svaret anger dess datum.
      if (this.manifestCache) return this.manifestCache.value;
      throw new UserError(`Mandatorns data går inte att nå just nu (${(e as Error).message}). Försök igen om en stund.`);
    }
    if (value.schemaVersion !== SCHEMA_VERSION) {
      throw new UserError("Mandatorns dataformat har ändrats och servern behöver uppdateras.");
    }
    this.manifestCache = { at: Date.now(), value };
    return value;
  }

  async has(logicalPath: string): Promise<boolean> {
    return (await this.manifest()).files.some((f) => f.path === logicalPath);
  }

  async paths(prefix: string): Promise<string[]> {
    return (await this.manifest()).files.map((f) => f.path).filter((p) => p.startsWith(prefix));
  }

  json<T>(logicalPath: string): Promise<T> {
    return this.file(logicalPath, (b) => JSON.parse(b.toString("utf-8")) as T);
  }

  text(logicalPath: string): Promise<string> {
    return this.file(logicalPath, (b) => b.toString("utf-8"));
  }

  private async file<T>(logicalPath: string, parse: (b: Buffer) => T): Promise<T> {
    const entry = (await this.manifest()).files.find((f) => f.path === logicalPath);
    if (!entry) throw new Error(`${logicalPath} saknas i releasen`);
    const cached = this.files.get(entry.sha256);
    if (cached) return cached as Promise<T>;
    const loading = this.bytes(entry.object).then((b) => {
      if (b.length !== entry.size || createHash("sha256").update(b).digest("hex") !== entry.sha256) {
        throw new Error(`${logicalPath}: kontrollsumman stämmer inte`);
      }
      return parse(b);
    });
    this.files.set(entry.sha256, loading);
    loading.catch(() => this.files.delete(entry.sha256));
    if (this.files.size > MAX_CACHED_FILES) this.files.delete(this.files.keys().next().value!);
    return loading;
  }
}
