import type { Importance } from "./importance";

export type Category = "macro" | "crypto" | "earnings";
export type ExpectationKind = "data_consensus" | "rate_path" | "none";
export type EventStatus = "dated" | "undated";
export type MarketScope = "macro_crypto" | "stock" | "crypto";

export type CatalogEvent = {
  id: string;
  title: string;
  category: Category;
  importance: Importance;
  beijingDate: string | null;
  beijingTime: string | null;
  usDate: string | null;
  usTime: string | null;
  summary: string;
  expectationKind: ExpectationKind;
  marketScope: MarketScope;
  symbol: string | null;
  sourceName: string;
  sourceUrl: string | null;
  notes: string;
  hasMaxPain: boolean;
  status: EventStatus;
  provisionalThreshold: boolean;
};

export type WatchItem = {
  symbol: string;
  name: string;
  nameEn: string;
  listing: "listed" | "private";
  trackPrice: boolean;
  note: string;
};

export type EventRecord = CatalogEvent & {
  createdAt: string;
  updatedAt: string;
};

export type ConsensusLine = { label: string; value: string };

export type ExpectationSnapshot = {
  id: string;
  eventId: string;
  kind: Exclude<ExpectationKind, "none">;
  recordedAt: string;
  sourceName: string;
  sourceUrl: string | null;
  lines: ConsensusLine[];
  holdText: string | null;
  hikeText: string | null;
  cutText: string | null;
  basisPointsText: string | null;
  summary: string;
};

export type ExpectationChange = {
  id: string;
  eventId: string;
  kind: Exclude<ExpectationKind, "none">;
  summary: string;
  sourceUrl: string | null;
  beforeText: string;
  afterText: string;
  recordedAt: string;
};

export type Observation = {
  id: string;
  eventId: string;
  instrument: string;
  windowKey: "plus_1h" | "us_cash_close" | "utc_day" | "next_cash_session";
  windowLabel: string;
  windowRange: string;
  valueText: string;
  sourceUrl: string | null;
  note: string;
  recordedAt: string;
};

export type Assessment = {
  id: string;
  eventId: string;
  summary: string;
  beforeImportance: string | null;
  afterImportance: string;
  recordedAt: string;
};

export type ScheduleRevision = {
  id: string;
  eventId: string;
  summary: string;
  beforeText: string;
  afterText: string;
  sourceUrl: string | null;
  recordedAt: string;
};

export type ReleaseRecord = {
  id: string;
  eventId: string;
  summary: string;
  valueText: string;
  sourceUrl: string | null;
  recordedAt: string;
};

export type ReleaseComment = {
  id: string;
  eventId: string;
  text: string;
  sourceName: string;
  sourceUrl: string;
  recordedAt: string;
};

export type MaxPainRecord = {
  id: string;
  eventId: string;
  summary: string;
  valueText: string;
  sourceUrl: string | null;
  recordedAt: string;
};

export type QuoteRecord = {
  symbol: string;
  sessionDate: string;
  closeText: string;
  sourceUrl: string | null;
  note: string;
  recordedAt: string;
};

export type JobRun = {
  id: string;
  jobName: string;
  trigger: string;
  status: string;
  log: string;
  startedAt: string;
  finishedAt: string | null;
};
