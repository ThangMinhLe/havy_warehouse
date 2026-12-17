import crypto from "node:crypto";
import EventEmitter from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_POLL_INTERVAL_MS,
  DEFAULT_SPREADSHEET_ID,
  TRACKED_SHEETS
} from "../config.js";
import { parseCsv } from "./csv.js";
import { buildDashboardReport, parseSheetRows } from "./sheetsParser.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "..", "data");
const SNAPSHOT_PATH = path.join(DATA_DIR, "snapshot.json");

export function extractSpreadsheetId(input) {
  const trimmed = String(input || "").trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

async function fetchPublicSheetCsv(spreadsheetId, sheet) {
  const urls = [
    `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${sheet.gid}`,
    `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&gid=${sheet.gid}`
  ];

  let lastError = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        redirect: "follow",
        headers: {
          "User-Agent": "HavySalesDashboard/1.0"
        },
        signal: AbortSignal.timeout(15000)
      });

      const contentType = res.headers.get("content-type") || "";
      const text = await res.text();
      const trimmed = text.trimStart();

      if (
        res.status === 401 ||
        res.status === 403 ||
        contentType.includes("text/html") ||
        trimmed.startsWith("<!DOCTYPE") ||
        trimmed.startsWith("<html")
      ) {
        return { ok: false, authBlocked: true, error: "Chưa bật chia sẻ công khai (Ai có đường liên kết đều xem được)" };
      }

      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        continue;
      }

      return { ok: true, csv: text };
    } catch (err) {
      lastError = err.message;
    }
  }

  return { ok: false, authBlocked: false, error: lastError || "Không thể kết nối Google Sheets" };
}

function computeDiff(prevItems = [], nextItems = [], timestamp) {
  if (!prevItems.length) return [];
  const prevMap = new Map(prevItems.map((item) => [item.id, item]));
  const changes = [];

  for (const next of nextItems) {
    const prev = prevMap.get(next.id);
    if (!prev) {
      changes.push({
        timestamp,
        type: "added",
        sheet: next.sheet,
        sku: next.sku,
        name: next.name,
        detail: `Thêm mới (Tồn: ${next.totalStock})`
      });
      continue;
    }

    const diffs = [];
    if (prev.totalStock !== next.totalStock) {
      diffs.push(`Tồn kho: ${prev.totalStock} -> ${next.totalStock}`);
    }
    if (prev.retailPrice !== next.retailPrice) {
      diffs.push(`Giá bán: ${prev.retailPrice ?? "-"} -> ${next.retailPrice ?? "-"}`);
    }
    if (prev.salePrice !== next.salePrice) {
      diffs.push(`Giá sale: ${prev.salePrice ?? "-"} -> ${next.salePrice ?? "-"}`);
    }
    if (diffs.length > 0) {
      changes.push({
        timestamp,
        type: "updated",
        sheet: next.sheet,
        sku: next.sku,
        name: next.name,
        detail: diffs.join(" | ")
      });
    }
  }
  return changes;
}

export class SyncService extends EventEmitter {
  constructor() {
    super();
    this.spreadsheetId = DEFAULT_SPREADSHEET_ID;
    this.pollIntervalMs = DEFAULT_POLL_INTERVAL_MS;
    this.timer = null;
    this.isSyncing = false;
    this.state = {
      spreadsheetId: this.spreadsheetId,
      pollIntervalMs: this.pollIntervalMs,
      syncMode: "initializing", // "live" | "cached" | "error"
      requiresPublicShare: false,
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: null,
      dataHash: null,
      recentChanges: [],
      report: buildDashboardReport([], [])
    };
  }

  async init(startPolling = true) {
    await this.loadSnapshot();
    if (startPolling) {
      this.startPolling();
      // Keep the existing local-server behavior.
      this.syncNow().catch(() => {});
    }
  }

  async loadSnapshot() {
    try {
      const raw = await fs.readFile(SNAPSHOT_PATH, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed?.report?.items) {
        this.state = {
          ...this.state,
          ...parsed,
          spreadsheetId: this.spreadsheetId,
          pollIntervalMs: this.pollIntervalMs,
          syncMode: "cached"
        };
      }
    } catch {
      // No snapshot yet
    }
  }

  async saveSnapshot() {
    try {
      await fs.mkdir(DATA_DIR, { recursive: true });
      const payload = {
        spreadsheetId: this.spreadsheetId,
        lastSuccessAt: this.state.lastSuccessAt,
        dataHash: this.state.dataHash,
        recentChanges: this.state.recentChanges,
        report: this.state.report
      };
      await fs.writeFile(SNAPSHOT_PATH, JSON.stringify(payload), "utf8");
    } catch (err) {
      console.error("Không thể lưu snapshot:", err.message);
    }
  }

  startPolling() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.pollIntervalMs > 0) {
      this.timer = setInterval(() => {
        this.syncNow().catch(() => {});
      }, this.pollIntervalMs);
    }
  }

  setConfig({ spreadsheetUrlOrId, pollIntervalMs }) {
    let changed = false;
    if (spreadsheetUrlOrId) {
      const nextId = extractSpreadsheetId(spreadsheetUrlOrId);
      if (!nextId) {
        throw new Error("Link hoặc Spreadsheet ID không hợp lệ.");
      }
      if (nextId !== this.spreadsheetId) {
        this.spreadsheetId = nextId;
        this.state.spreadsheetId = nextId;
        changed = true;
      }
    }
    if (pollIntervalMs !== undefined) {
      const ms = Number(pollIntervalMs);
      if (Number.isFinite(ms) && ms >= 0) {
        this.pollIntervalMs = ms;
        this.state.pollIntervalMs = ms;
        this.startPolling();
        changed = true;
      }
    }
    if (changed) {
      this.emit("update", this.getPublicState());
    }
  }

  getPublicState() {
    return {
      spreadsheetId: this.state.spreadsheetId,
      spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${this.state.spreadsheetId}/edit`,
      pollIntervalMs: this.state.pollIntervalMs,
      isSyncing: this.isSyncing,
      syncMode: this.state.syncMode,
      requiresPublicShare: this.state.requiresPublicShare,
      lastAttemptAt: this.state.lastAttemptAt,
      lastSuccessAt: this.state.lastSuccessAt,
      lastError: this.state.lastError,
      dataHash: this.state.dataHash,
      recentChanges: this.state.recentChanges,
      report: this.state.report
    };
  }

  async syncNow() {
    if (this.isSyncing) return this.getPublicState();
    this.isSyncing = true;
    const now = new Date().toISOString();
    this.state.lastAttemptAt = now;
    this.emit("status", { isSyncing: true, lastAttemptAt: now });

    try {
      const results = await Promise.all(
        TRACKED_SHEETS.map(async (meta) => {
          const fetched = await fetchPublicSheetCsv(this.spreadsheetId, meta);
          if (!fetched.ok) {
            return { meta, ok: false, authBlocked: fetched.authBlocked, error: fetched.error };
          }
          const rows = parseCsv(fetched.csv);
          const items = parseSheetRows(rows, meta);
          return { meta, ok: true, items };
        })
      );

      const succeeded = results.filter((r) => r.ok);
      const authBlocked = results.some((r) => r.authBlocked);

      if (succeeded.length === 0) {
        this.state.syncMode = this.state.report.items.length > 0 ? "cached" : "error";
        this.state.requiresPublicShare = authBlocked;
        this.state.lastError = authBlocked
          ? "File Google Sheets chưa bật chế độ chia sẻ 'Bất kỳ ai có đường liên kết đều xem được'."
          : results[0]?.error || "Không thể đồng bộ dữ liệu.";
        this.emit("update", this.getPublicState());
        return this.getPublicState();
      }

      const allItems = succeeded.flatMap((r) => r.items);
      const sheetStatuses = results.map((r) => ({
        title: r.meta.title,
        gid: r.meta.gid,
        ok: r.ok,
        count: r.ok ? r.items.length : 0,
        error: r.ok ? null : r.error
      }));

      const report = buildDashboardReport(allItems, sheetStatuses);
      const nextHash = crypto
        .createHash("sha1")
        .update(JSON.stringify(allItems))
        .digest("hex");

      const prevItems = this.state.report?.items || [];
      const newChanges =
        this.state.dataHash && this.state.dataHash !== nextHash
          ? computeDiff(prevItems, allItems, now)
          : [];

      this.state.syncMode = "live";
      this.state.requiresPublicShare = false;
      this.state.lastSuccessAt = now;
      this.state.lastError = null;
      this.state.dataHash = nextHash;
      this.state.report = report;
      if (newChanges.length > 0) {
        this.state.recentChanges = [...newChanges, ...this.state.recentChanges].slice(0, 30);
      }

      await this.saveSnapshot();
      this.emit("update", this.getPublicState());
      return this.getPublicState();
    } finally {
      this.isSyncing = false;
      this.emit("status", { isSyncing: false, lastAttemptAt: this.state.lastAttemptAt });
    }
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
