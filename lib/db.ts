import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { WATCHLIST, buildCatalog } from "./catalog";
import type {
  Assessment,
  CatalogEvent,
  ConsensusLine,
  EventRecord,
  ExpectationChange,
  ExpectationSnapshot,
  JobRun,
  MaxPainRecord,
  Observation,
  QuoteRecord,
  ReleaseComment,
  ReleaseRecord,
  ScheduleRevision,
  WatchItem,
} from "./types";
import { isoNow } from "./time";

let singleton: Database.Database | null = null;

export function dataDir(): string {
  return process.env.DATA_DIR || path.join(process.cwd(), "data");
}

export function databasePath(): string {
  return path.join(dataDir(), "panli.sqlite");
}

export function getDb(): Database.Database {
  if (singleton) return singleton;
  fs.mkdirSync(dataDir(), { recursive: true });
  const db = new Database(databasePath());
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  db.pragma("foreign_keys = ON");
  migrate(db);
  seedIfEmpty(db);
  syncStoredWording(db);
  applyCollectionStandard(db);
  singleton = db;
  return db;
}

export function resetDbForTests(): void {
  if (singleton) {
    singleton.close();
    singleton = null;
  }
}

function migrate(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      importance TEXT NOT NULL,
      beijing_date TEXT,
      beijing_time TEXT,
      us_date TEXT,
      us_time TEXT,
      summary TEXT NOT NULL,
      expectation_kind TEXT NOT NULL,
      market_scope TEXT NOT NULL,
      symbol TEXT,
      source_name TEXT,
      source_url TEXT,
      notes TEXT NOT NULL,
      has_max_pain INTEGER NOT NULL,
      status TEXT NOT NULL,
      provisional_threshold INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_date ON events (beijing_date);
    CREATE TABLE IF NOT EXISTS expectation_snapshots (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      source_name TEXT NOT NULL,
      source_url TEXT,
      lines_json TEXT NOT NULL,
      hold_text TEXT,
      hike_text TEXT,
      cut_text TEXT,
      basis_points_text TEXT,
      summary TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS expectation_changes (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      summary TEXT NOT NULL,
      source_url TEXT,
      before_text TEXT NOT NULL,
      after_text TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS blackswan_candidates (
      id TEXT PRIMARY KEY,
      exchange TEXT NOT NULL,
      title TEXT NOT NULL,
      utc_date TEXT NOT NULL,
      status TEXT NOT NULL,
      detail TEXT NOT NULL,
      source_url TEXT,
      first_seen TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS observations (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      instrument TEXT NOT NULL,
      window_key TEXT NOT NULL,
      window_label TEXT NOT NULL,
      window_range TEXT NOT NULL,
      value_text TEXT NOT NULL,
      source_url TEXT,
      note TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS assessments (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      before_importance TEXT,
      after_importance TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS schedule_revisions (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      before_text TEXT NOT NULL,
      after_text TEXT NOT NULL,
      source_url TEXT,
      recorded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS release_records (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      value_text TEXT NOT NULL,
      source_url TEXT,
      recorded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS max_pain_records (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      value_text TEXT NOT NULL,
      source_url TEXT,
      recorded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS watchlist (
      symbol TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      name_en TEXT NOT NULL,
      listing TEXT NOT NULL,
      track_price INTEGER NOT NULL,
      note TEXT NOT NULL,
      sort_order INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS quotes (
      symbol TEXT PRIMARY KEY,
      session_date TEXT NOT NULL,
      close_text TEXT NOT NULL,
      source_url TEXT,
      note TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS job_runs (
      id TEXT PRIMARY KEY,
      job_name TEXT NOT NULL,
      trigger TEXT NOT NULL,
      status TEXT NOT NULL,
      log TEXT NOT NULL,
      started_at TEXT NOT NULL,
      finished_at TEXT
    );
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS release_comments (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      text TEXT NOT NULL,
      source_name TEXT NOT NULL,
      source_url TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_release_comments_event ON release_comments (event_id, recorded_at);
  `);
}

function seedIfEmpty(db: Database.Database): void {
  const eventCount = db.prepare("SELECT COUNT(*) AS n FROM events").get() as { n: number };
  if (eventCount.n === 0) {
    const insert = db.prepare(`
      INSERT INTO events (
        id, title, category, importance, beijing_date, beijing_time, us_date, us_time,
        summary, expectation_kind, market_scope, symbol, source_name, source_url, notes,
        has_max_pain, status, provisional_threshold, created_at, updated_at
      ) VALUES (
        @id, @title, @category, @importance, @beijingDate, @beijingTime, @usDate, @usTime,
        @summary, @expectationKind, @marketScope, @symbol, @sourceName, @sourceUrl, @notes,
        @hasMaxPain, @status, @provisionalThreshold, @createdAt, @updatedAt
      )
    `);
    const now = isoNow();
    const write = db.transaction((rows: CatalogEvent[]) => {
      for (const row of rows) {
        insert.run({
          ...row,
          hasMaxPain: row.hasMaxPain ? 1 : 0,
          provisionalThreshold: row.provisionalThreshold ? 1 : 0,
          createdAt: now,
          updatedAt: now,
        });
      }
    });
    write(buildCatalog());
  }
  const watchCount = db.prepare("SELECT COUNT(*) AS n FROM watchlist").get() as { n: number };
  if (watchCount.n === 0) {
    const insert = db.prepare(`
      INSERT INTO watchlist (symbol, name, name_en, listing, track_price, note, sort_order)
      VALUES (@symbol, @name, @nameEn, @listing, @trackPrice, @note, @sortOrder)
    `);
    const write = db.transaction((rows: WatchItem[]) => {
      rows.forEach((row, index) => {
        insert.run({ ...row, trackPrice: row.trackPrice ? 1 : 0, sortOrder: index });
      });
    });
    write(WATCHLIST);
  }
  db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('schema', '1')").run();
}


const STANDARD_CHILD_TABLES = [
  "expectation_snapshots",
  "expectation_changes",
  "observations",
  "assessments",
  "schedule_revisions",
  "release_records",
  "max_pain_records",
  "release_comments",
] as const;

function parseAbsMove(valueText: string): number | null {
  const match = /([+-]?\d+(?:\.\d+)?)%/.exec(valueText);
  if (!match) return null;
  const value = Math.abs(Number(match[1]) / 100);
  return Number.isFinite(value) ? value : null;
}

/** 美股期权不再收录；尚未到期的比特币季度期权改从关注起步。 */
function applyCollectionStandard(db: Database.Database): void {
  const equity = db.prepare("SELECT id FROM events WHERE id LIKE 'eq-opex-%'").all() as Array<{ id: string }>;
  if (equity.length > 0) {
    const write = db.transaction(() => {
      for (const { id } of equity) {
        for (const table of STANDARD_CHILD_TABLES) {
          db.prepare(`DELETE FROM ${table} WHERE event_id = ?`).run(id);
        }
        db.prepare("DELETE FROM events WHERE id = ?").run(id);
      }
    });
    write();
  }

  const rows = db.prepare("SELECT id, importance FROM events WHERE id LIKE 'btc-opex-%'").all() as Array<{
    id: string;
    importance: string;
  }>;
  const now = isoNow();
  const insertAssessment = db.prepare(
    `INSERT INTO assessments (id, event_id, summary, before_importance, after_importance, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const updateImportance = db.prepare("UPDATE events SET importance = ?, updated_at = ? WHERE id = ?");
  for (const row of rows) {
    const obs = db
      .prepare(
        "SELECT value_text FROM observations WHERE event_id = ? AND instrument = 'BTC' AND window_key = 'plus_1h' ORDER BY recorded_at DESC, rowid DESC LIMIT 1",
      )
      .get(row.id) as { value_text: string } | undefined;
    const move = obs ? parseAbsMove(obs.value_text) : null;
    let next = "yellow";
    let summary =
      "采集标准：比特币季度期权到期先标关注。事后 1 小时波动还没记下来，不标红，也不写成影响有限。";
    if (move != null && move >= 0.03) {
      next = "red";
      summary = "到期前后 1 小时波动达到门槛 3%，标为重大。";
    } else if (move != null) {
      next = "yellow";
      summary = "到期前后 1 小时波动低于门槛 3%，影响有限，不标红。";
    }
    if (row.importance === next) continue;
    updateImportance.run(next, now, row.id);
    insertAssessment.run(crypto.randomUUID(), row.id, summary, row.importance, next, now);
  }
}

function syncStoredWording(db: Database.Database): void {
  const updateSummary = db.prepare("UPDATE events SET summary = ? WHERE id = ?");
  const updateNotes = db.prepare("UPDATE events SET notes = ? WHERE id = ?");
  for (const item of buildCatalog()) {
    const row = db.prepare("SELECT summary, notes, status FROM events WHERE id = ?").get(item.id) as { summary: string; notes: string; status: string } | undefined;
    if (!row) continue;
    // 未定财报补上日期后，说明文字已由日期采集写成新的，不能再被目录里「未定」时的旧文字覆盖。
    if (item.status === "undated" && row.status === "dated") continue;
    if (row.notes !== item.notes) updateNotes.run(item.notes, item.id);
    const syncSummary =
      item.id.startsWith("btc-opex-") ||
      /美东 0?8:30|美东 14:00|时刻取|发布时刻为美东|会议次日美东|08:00 UTC 到期|日期是会合的第二天/.test(row.summary);
    if (row.summary !== item.summary && syncSummary) updateSummary.run(item.summary, item.id);
  }
  db.prepare(
    `UPDATE observations SET window_label = ?
     WHERE window_key = 'us_cash_close' AND (note LIKE '%前收%' OR note LIKE '%不是从公布瞬间起算%')`,
  ).run("该交易日现金盘（前收至收盘）");
}

function mapEvent(row: Record<string, unknown>): EventRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    category: row.category as EventRecord["category"],
    importance: row.importance as EventRecord["importance"],
    beijingDate: (row.beijing_date as string | null) ?? null,
    beijingTime: (row.beijing_time as string | null) ?? null,
    usDate: (row.us_date as string | null) ?? null,
    usTime: (row.us_time as string | null) ?? null,
    summary: String(row.summary),
    expectationKind: row.expectation_kind as EventRecord["expectationKind"],
    marketScope: row.market_scope as EventRecord["marketScope"],
    symbol: (row.symbol as string | null) ?? null,
    sourceName: row.source_name ? String(row.source_name) : "",
    sourceUrl: (row.source_url as string | null) ?? null,
    notes: String(row.notes),
    hasMaxPain: Boolean(row.has_max_pain),
    status: row.status as EventRecord["status"],
    provisionalThreshold: Boolean(row.provisional_threshold),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listEvents(): EventRecord[] {
  const rows = getDb().prepare("SELECT * FROM events").all() as Record<string, unknown>[];
  return rows.map(mapEvent);
}

export function listDatedBetween(start: string, end: string): EventRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM events
       WHERE beijing_date IS NOT NULL AND beijing_date >= ? AND beijing_date <= ?
       ORDER BY beijing_date, CASE WHEN beijing_time IS NULL THEN 1 ELSE 0 END, beijing_time, title`,
    )
    .all(start, end) as Record<string, unknown>[];
  return rows.map(mapEvent);
}

export function listUndated(): EventRecord[] {
  const rows = getDb()
    .prepare("SELECT * FROM events WHERE status = 'undated' OR beijing_date IS NULL ORDER BY title")
    .all() as Record<string, unknown>[];
  return rows.map(mapEvent);
}

export function getEvent(id: string): EventRecord | null {
  const row = getDb().prepare("SELECT * FROM events WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return row ? mapEvent(row) : null;
}

export function listExpectationChanges(eventId: string): ExpectationChange[] {
  const rows = getDb()
    .prepare("SELECT * FROM expectation_changes WHERE event_id = ? ORDER BY recorded_at, rowid")
    .all(eventId) as Record<string, unknown>[];
  return rows.map((row) => ({
    id: String(row.id),
    eventId: String(row.event_id),
    kind: row.kind as ExpectationChange["kind"],
    summary: String(row.summary),
    sourceUrl: (row.source_url as string | null) ?? null,
    beforeText: String(row.before_text),
    afterText: String(row.after_text),
    recordedAt: String(row.recorded_at),
  }));
}

export function appendExpectationChange(input: Omit<ExpectationChange, "id" | "recordedAt"> & { id?: string }): ExpectationChange {
  const row: ExpectationChange = {
    id: input.id ?? crypto.randomUUID(),
    eventId: input.eventId,
    kind: input.kind,
    summary: input.summary,
    sourceUrl: input.sourceUrl,
    beforeText: input.beforeText,
    afterText: input.afterText,
    recordedAt: isoNow(),
  };
  getDb()
    .prepare(
      `INSERT INTO expectation_changes (id, event_id, kind, summary, source_url, before_text, after_text, recorded_at)
       VALUES (@id, @eventId, @kind, @summary, @sourceUrl, @beforeText, @afterText, @recordedAt)`,
    )
    .run(row);
  return row;
}

function mapSnapshot(row: Record<string, unknown>): ExpectationSnapshot {
  let lines: ConsensusLine[] = [];
  try {
    const parsed = JSON.parse(String(row.lines_json)) as unknown;
    if (Array.isArray(parsed)) {
      lines = parsed.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const record = item as { label?: unknown; value?: unknown };
        if (typeof record.label !== "string" || typeof record.value !== "string") return [];
        return [{ label: record.label, value: record.value }];
      });
    }
  } catch {
    lines = [];
  }
  return {
    id: String(row.id),
    eventId: String(row.event_id),
    kind: row.kind as ExpectationSnapshot["kind"],
    recordedAt: String(row.recorded_at),
    sourceName: String(row.source_name),
    sourceUrl: (row.source_url as string | null) ?? null,
    lines,
    holdText: (row.hold_text as string | null) ?? null,
    hikeText: (row.hike_text as string | null) ?? null,
    cutText: (row.cut_text as string | null) ?? null,
    basisPointsText: (row.basis_points_text as string | null) ?? null,
    summary: String(row.summary),
  };
}

export function latestSnapshot(eventId: string, kind: ExpectationSnapshot["kind"]): ExpectationSnapshot | null {
  const row = getDb()
    .prepare(
      `SELECT * FROM expectation_snapshots
       WHERE event_id = ? AND kind = ?
       ORDER BY recorded_at DESC, rowid DESC LIMIT 1`,
    )
    .get(eventId, kind) as Record<string, unknown> | undefined;
  return row ? mapSnapshot(row) : null;
}

export function listSnapshots(eventId: string): ExpectationSnapshot[] {
  const rows = getDb()
    .prepare("SELECT * FROM expectation_snapshots WHERE event_id = ? ORDER BY recorded_at, rowid")
    .all(eventId) as Record<string, unknown>[];
  return rows.map(mapSnapshot);
}

export function appendSnapshotIfChanged(
  input: Omit<ExpectationSnapshot, "id" | "recordedAt">,
): "appended" | "unchanged" {
  const previous = latestSnapshot(input.eventId, input.kind);
  if (previous && previous.summary === input.summary && previous.sourceUrl === input.sourceUrl) return "unchanged";
  const recordedAt = isoNow();
  const row = {
    ...input,
    id: crypto.randomUUID(),
    recordedAt,
    linesJson: JSON.stringify(input.lines),
  };
  const db = getDb();
  const write = db.transaction(() => {
    db.prepare(
      `INSERT INTO expectation_snapshots (
        id, event_id, kind, recorded_at, source_name, source_url, lines_json,
        hold_text, hike_text, cut_text, basis_points_text, summary
      ) VALUES (
        @id, @eventId, @kind, @recordedAt, @sourceName, @sourceUrl, @linesJson,
        @holdText, @hikeText, @cutText, @basisPointsText, @summary
      )`,
    ).run(row);
    db.prepare(
      `INSERT INTO expectation_changes (id, event_id, kind, summary, source_url, before_text, after_text, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      input.eventId,
      input.kind,
      input.summary,
      input.sourceUrl,
      previous ? previous.summary : "尚未记录",
      input.summary,
      recordedAt,
    );
  });
  write();
  return "appended";
}

export function listObservations(eventId: string): Observation[] {
  const rows = getDb()
    .prepare("SELECT * FROM observations WHERE event_id = ? ORDER BY recorded_at, rowid")
    .all(eventId) as Record<string, unknown>[];
  return rows.map(mapObservation);
}

function mapObservation(row: Record<string, unknown>): Observation {
  return {
    id: String(row.id),
    eventId: String(row.event_id),
    instrument: String(row.instrument),
    windowKey: row.window_key as Observation["windowKey"],
    windowLabel: String(row.window_label),
    windowRange: String(row.window_range),
    valueText: String(row.value_text),
    sourceUrl: (row.source_url as string | null) ?? null,
    note: String(row.note),
    recordedAt: String(row.recorded_at),
  };
}

export function appendObservation(input: Omit<Observation, "id" | "recordedAt">): Observation {
  const row: Observation = { ...input, id: crypto.randomUUID(), recordedAt: isoNow() };
  getDb()
    .prepare(
      `INSERT INTO observations (
        id, event_id, instrument, window_key, window_label, window_range, value_text, source_url, note, recorded_at
      ) VALUES (
        @id, @eventId, @instrument, @windowKey, @windowLabel, @windowRange, @valueText, @sourceUrl, @note, @recordedAt
      )`,
    )
    .run(row);
  return row;
}

export function latestObservation(eventId: string, instrument: string, windowKey: string): Observation | null {
  const row = getDb()
    .prepare(
      `SELECT * FROM observations
       WHERE event_id = ? AND instrument = ? AND window_key = ?
       ORDER BY recorded_at DESC, rowid DESC LIMIT 1`,
    )
    .get(eventId, instrument, windowKey) as Record<string, unknown> | undefined;
  return row ? mapObservation(row) : null;
}

export function listAssessments(eventId: string): Assessment[] {
  const rows = getDb()
    .prepare("SELECT * FROM assessments WHERE event_id = ? ORDER BY recorded_at, rowid")
    .all(eventId) as Record<string, unknown>[];
  return rows.map((row) => ({
    id: String(row.id),
    eventId: String(row.event_id),
    summary: String(row.summary),
    beforeImportance: (row.before_importance as string | null) ?? null,
    afterImportance: String(row.after_importance),
    recordedAt: String(row.recorded_at),
  }));
}

export function setImportance(eventId: string, importance: string, summary: string): void {
  const current = getEvent(eventId);
  if (!current || current.importance === importance) return;
  const db = getDb();
  const now = isoNow();
  const write = db.transaction(() => {
    db.prepare("UPDATE events SET importance = ?, updated_at = ? WHERE id = ?").run(importance, now, eventId);
    db.prepare(
      `INSERT INTO assessments (id, event_id, summary, before_importance, after_importance, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(crypto.randomUUID(), eventId, summary, current.importance, importance, now);
  });
  write();
}

export function listScheduleRevisions(eventId: string): ScheduleRevision[] {
  const rows = getDb()
    .prepare("SELECT * FROM schedule_revisions WHERE event_id = ? ORDER BY recorded_at, rowid")
    .all(eventId) as Record<string, unknown>[];
  return rows.map((row) => ({
    id: String(row.id),
    eventId: String(row.event_id),
    summary: String(row.summary),
    beforeText: String(row.before_text),
    afterText: String(row.after_text),
    sourceUrl: (row.source_url as string | null) ?? null,
    recordedAt: String(row.recorded_at),
  }));
}

export function reviseEventSchedule(input: {
  eventId: string;
  summary: string;
  beforeText: string;
  afterText: string;
  sourceUrl: string | null;
  beijingDate: string;
  beijingTime: string | null;
  usDate: string;
  usTime: string | null;
  eventSummary?: string;
  sourceName?: string;
  notes?: string;
}): void {
  const db = getDb();
  const now = isoNow();
  const write = db.transaction(() => {
    db.prepare(
      `UPDATE events
       SET beijing_date = ?, beijing_time = ?, us_date = ?, us_time = ?, status = 'dated', updated_at = ?,
           summary = COALESCE(?, summary),
           source_name = COALESCE(?, source_name),
           source_url = COALESCE(?, source_url),
           notes = COALESCE(?, notes)
       WHERE id = ?`,
    ).run(
      input.beijingDate,
      input.beijingTime,
      input.usDate,
      input.usTime,
      now,
      input.eventSummary ?? null,
      input.sourceName ?? null,
      input.sourceUrl,
      input.notes ?? null,
      input.eventId,
    );
    db.prepare(
      `INSERT INTO schedule_revisions (id, event_id, summary, before_text, after_text, source_url, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(crypto.randomUUID(), input.eventId, input.summary, input.beforeText, input.afterText, input.sourceUrl, now);
  });
  write();
}

export function listReleases(eventId: string): ReleaseRecord[] {
  return listSimple("release_records", eventId);
}

export function appendRelease(input: Omit<ReleaseRecord, "id" | "recordedAt">): void {
  appendSimple("release_records", input);
}

function mapComment(row: Record<string, unknown>): ReleaseComment {
  return {
    id: String(row.id),
    eventId: String(row.event_id),
    text: String(row.text),
    sourceName: String(row.source_name),
    sourceUrl: String(row.source_url),
    recordedAt: String(row.recorded_at),
  };
}

export function listComments(eventId: string): ReleaseComment[] {
  const rows = getDb()
    .prepare("SELECT * FROM release_comments WHERE event_id = ? ORDER BY recorded_at, rowid")
    .all(eventId) as Record<string, unknown>[];
  return rows.map(mapComment);
}

export function latestComment(eventId: string): ReleaseComment | null {
  const row = getDb()
    .prepare("SELECT * FROM release_comments WHERE event_id = ? ORDER BY recorded_at DESC, rowid DESC LIMIT 1")
    .get(eventId) as Record<string, unknown> | undefined;
  return row ? mapComment(row) : null;
}

export function appendCommentIfChanged(input: Omit<ReleaseComment, "id" | "recordedAt">): "appended" | "unchanged" {
  const previous = latestComment(input.eventId);
  if (previous && previous.text === input.text && previous.sourceUrl === input.sourceUrl) return "unchanged";
  getDb()
    .prepare(
      `INSERT INTO release_comments (id, event_id, text, source_name, source_url, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(crypto.randomUUID(), input.eventId, input.text, input.sourceName, input.sourceUrl, isoNow());
  return "appended";
}

export function latestSnapshotsByEvents(eventIds: string[]): Map<string, ExpectationSnapshot> {
  const map = new Map<string, ExpectationSnapshot>();
  if (eventIds.length === 0) return map;
  const placeholders = eventIds.map(() => "?").join(",");
  const rows = getDb()
    .prepare(
      `SELECT s.* FROM expectation_snapshots s
       JOIN (
         SELECT event_id, kind, MAX(recorded_at) AS recorded_at
         FROM expectation_snapshots
         WHERE event_id IN (${placeholders})
         GROUP BY event_id, kind
       ) latest
         ON s.event_id = latest.event_id AND s.kind = latest.kind AND s.recorded_at = latest.recorded_at`,
    )
    .all(...eventIds) as Record<string, unknown>[];
  for (const row of rows) {
    const snap = mapSnapshot(row);
    map.set(snap.eventId, snap);
  }
  return map;
}

export function latestReleasesByEvents(eventIds: string[]): Map<string, ReleaseRecord> {
  const map = new Map<string, ReleaseRecord>();
  if (eventIds.length === 0) return map;
  const placeholders = eventIds.map(() => "?").join(",");
  const rows = getDb()
    .prepare(
      `SELECT r.* FROM release_records r
       JOIN (
         SELECT event_id, MAX(recorded_at) AS recorded_at
         FROM release_records
         WHERE event_id IN (${placeholders})
         GROUP BY event_id
       ) latest
         ON r.event_id = latest.event_id AND r.recorded_at = latest.recorded_at`,
    )
    .all(...eventIds) as Record<string, unknown>[];
  for (const row of rows) {
    map.set(String(row.event_id), {
      id: String(row.id),
      eventId: String(row.event_id),
      summary: String(row.summary),
      valueText: String(row.value_text),
      sourceUrl: (row.source_url as string | null) ?? null,
      recordedAt: String(row.recorded_at),
    });
  }
  return map;
}

export function latestCommentsByEvents(eventIds: string[]): Map<string, ReleaseComment> {
  const map = new Map<string, ReleaseComment>();
  if (eventIds.length === 0) return map;
  const placeholders = eventIds.map(() => "?").join(",");
  const rows = getDb()
    .prepare(
      `SELECT c.* FROM release_comments c
       JOIN (
         SELECT event_id, MAX(recorded_at) AS recorded_at
         FROM release_comments
         WHERE event_id IN (${placeholders})
         GROUP BY event_id
       ) latest
         ON c.event_id = latest.event_id AND c.recorded_at = latest.recorded_at`,
    )
    .all(...eventIds) as Record<string, unknown>[];
  for (const row of rows) map.set(String(row.event_id), mapComment(row));
  return map;
}

export function observationsByEvents(eventIds: string[]): Map<string, Observation[]> {
  const map = new Map<string, Observation[]>();
  if (eventIds.length === 0) return map;
  const placeholders = eventIds.map(() => "?").join(",");
  const rows = getDb()
    .prepare(
      `SELECT * FROM observations WHERE event_id IN (${placeholders}) ORDER BY recorded_at, rowid`,
    )
    .all(...eventIds) as Record<string, unknown>[];
  for (const row of rows) {
    const item = mapObservation(row);
    const list = map.get(item.eventId) ?? [];
    list.push(item);
    map.set(item.eventId, list);
  }
  return map;
}

export function listMaxPain(eventId: string): MaxPainRecord[] {
  return listSimple("max_pain_records", eventId);
}

export function appendMaxPain(input: Omit<MaxPainRecord, "id" | "recordedAt">): void {
  appendSimple("max_pain_records", input);
}

function listSimple(table: "release_records" | "max_pain_records", eventId: string): ReleaseRecord[] {
  const rows = getDb()
    .prepare(`SELECT * FROM ${table} WHERE event_id = ? ORDER BY recorded_at, rowid`)
    .all(eventId) as Record<string, unknown>[];
  return rows.map((row) => ({
    id: String(row.id),
    eventId: String(row.event_id),
    summary: String(row.summary),
    valueText: String(row.value_text),
    sourceUrl: (row.source_url as string | null) ?? null,
    recordedAt: String(row.recorded_at),
  }));
}

function appendSimple(table: "release_records" | "max_pain_records", input: Omit<ReleaseRecord, "id" | "recordedAt">): void {
  getDb()
    .prepare(
      `INSERT INTO ${table} (id, event_id, summary, value_text, source_url, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(crypto.randomUUID(), input.eventId, input.summary, input.valueText, input.sourceUrl, isoNow());
}

export function listWatchlist(): WatchItem[] {
  const rows = getDb().prepare("SELECT * FROM watchlist ORDER BY sort_order, symbol").all() as Record<string, unknown>[];
  return rows.map((row) => ({
    symbol: String(row.symbol),
    name: String(row.name),
    nameEn: String(row.name_en),
    listing: row.listing as WatchItem["listing"],
    trackPrice: Boolean(row.track_price),
    note: String(row.note),
  }));
}

export function listQuotes(): QuoteRecord[] {
  const rows = getDb().prepare("SELECT * FROM quotes ORDER BY symbol").all() as Record<string, unknown>[];
  return rows.map((row) => ({
    symbol: String(row.symbol),
    sessionDate: String(row.session_date),
    closeText: String(row.close_text),
    sourceUrl: (row.source_url as string | null) ?? null,
    note: String(row.note),
    recordedAt: String(row.recorded_at),
  }));
}

export function upsertQuote(input: Omit<QuoteRecord, "recordedAt">): void {
  getDb()
    .prepare(
      `INSERT INTO quotes (symbol, session_date, close_text, source_url, note, recorded_at)
       VALUES (@symbol, @sessionDate, @closeText, @sourceUrl, @note, @recordedAt)
       ON CONFLICT(symbol) DO UPDATE SET
         session_date = excluded.session_date,
         close_text = excluded.close_text,
         source_url = excluded.source_url,
         note = excluded.note,
         recorded_at = excluded.recorded_at`,
    )
    .run({ ...input, recordedAt: isoNow() });
}

export function findUndatedEarnings(symbol: string): EventRecord | null {
  const row = getDb()
    .prepare("SELECT * FROM events WHERE symbol = ? AND category = 'earnings' AND status = 'undated' ORDER BY id LIMIT 1")
    .get(symbol) as Record<string, unknown> | undefined;
  return row ? mapEvent(row) : null;
}

export function findEarningsByUsDate(symbol: string, usDate: string): EventRecord | null {
  const row = getDb()
    .prepare("SELECT * FROM events WHERE symbol = ? AND category = 'earnings' AND us_date = ? LIMIT 1")
    .get(symbol, usDate) as Record<string, unknown> | undefined;
  return row ? mapEvent(row) : null;
}

export function insertEvent(event: CatalogEvent): void {
  const now = isoNow();
  getDb()
    .prepare(
      `INSERT INTO events (
        id, title, category, importance, beijing_date, beijing_time, us_date, us_time,
        summary, expectation_kind, market_scope, symbol, source_name, source_url, notes,
        has_max_pain, status, provisional_threshold, created_at, updated_at
      ) VALUES (
        @id, @title, @category, @importance, @beijingDate, @beijingTime, @usDate, @usTime,
        @summary, @expectationKind, @marketScope, @symbol, @sourceName, @sourceUrl, @notes,
        @hasMaxPain, @status, @provisionalThreshold, @createdAt, @updatedAt
      )`,
    )
    .run({
      ...event,
      hasMaxPain: event.hasMaxPain ? 1 : 0,
      provisionalThreshold: event.provisionalThreshold ? 1 : 0,
      createdAt: now,
      updatedAt: now,
    });
}

export function startJobRun(jobName: string, trigger: string): string {
  const id = crypto.randomUUID();
  getDb()
    .prepare(
      `INSERT INTO job_runs (id, job_name, trigger, status, log, started_at, finished_at)
       VALUES (?, ?, ?, 'running', '', ?, NULL)`,
    )
    .run(id, jobName, trigger, isoNow());
  return id;
}

export function finishJobRun(id: string, status: string, log: string): void {
  getDb()
    .prepare("UPDATE job_runs SET status = ?, log = ?, finished_at = ? WHERE id = ?")
    .run(status, log.slice(0, 20000), isoNow(), id);
}

export function listJobRuns(limit = 12): JobRun[] {
  const rows = getDb()
    .prepare("SELECT * FROM job_runs ORDER BY started_at DESC LIMIT ?")
    .all(limit) as Record<string, unknown>[];
  return rows.map((row) => ({
    id: String(row.id),
    jobName: String(row.job_name),
    trigger: String(row.trigger),
    status: String(row.status),
    log: String(row.log),
    startedAt: String(row.started_at),
    finishedAt: (row.finished_at as string | null) ?? null,
  }));
}


export type BlackSwanCandidate = {
  id: string;
  exchange: string;
  title: string;
  utcDate: string;
  /** pending 线索未确认或还没法测量；below_threshold 已测量但不足 3%；listed 已列入日历。 */
  status: "pending" | "below_threshold" | "listed";
  detail: string;
  sourceUrl: string | null;
  firstSeen: string;
  updatedAt: string;
};

type CandidateRow = {
  id: string;
  exchange: string;
  title: string;
  utc_date: string;
  status: BlackSwanCandidate["status"];
  detail: string;
  source_url: string | null;
  first_seen: string;
  updated_at: string;
};

function candidateFromRow(row: CandidateRow): BlackSwanCandidate {
  return {
    id: row.id,
    exchange: row.exchange,
    title: row.title,
    utcDate: row.utc_date,
    status: row.status,
    detail: row.detail,
    sourceUrl: row.source_url,
    firstSeen: row.first_seen,
    updatedAt: row.updated_at,
  };
}

export function getBlackSwanCandidate(id: string): BlackSwanCandidate | null {
  const row = getDb().prepare("SELECT * FROM blackswan_candidates WHERE id = ?").get(id) as CandidateRow | undefined;
  return row ? candidateFromRow(row) : null;
}

export function listBlackSwanCandidates(): BlackSwanCandidate[] {
  const rows = getDb().prepare("SELECT * FROM blackswan_candidates ORDER BY utc_date DESC, id").all() as CandidateRow[];
  return rows.map(candidateFromRow);
}

export function saveBlackSwanCandidate(input: Omit<BlackSwanCandidate, "firstSeen" | "updatedAt">): void {
  const now = isoNow();
  getDb()
    .prepare(
      `INSERT INTO blackswan_candidates (id, exchange, title, utc_date, status, detail, source_url, first_seen, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET status = excluded.status, detail = excluded.detail, source_url = excluded.source_url, updated_at = excluded.updated_at`,
    )
    .run(input.id, input.exchange, input.title, input.utcDate, input.status, input.detail, input.sourceUrl, now, now);
}


export function setEventWording(eventId: string, summary: string, notes: string): void {
  getDb().prepare("UPDATE events SET summary = ?, notes = ?, updated_at = ? WHERE id = ?").run(summary, notes, isoNow(), eventId);
}
