/**
 * Pure, browser-safe core for assembling an item-level battery passport by
 * folding its EPCIS lifecycle event stream. No `fs`, no exporter, no Node APIs —
 * it takes already-parsed EPCIS documents and returns the folded item-level
 * values plus per-metric PROVENANCE (which event fed each value).
 *
 * Used by both:
 *   - the CLI (scripts/reconstruct-passport-from-epcis.ts), which reads files +
 *     runs the GEFEG exporter around this fold, and
 *   - the Passport Explorer demo (bundled by esbuild), which animates the
 *     item-level values folding in as the timeline advances.
 *
 * Mirrors the pure/CLI split of scripts/en18223/derive-core.ts.
 */

export type Obj = Record<string, any>;

export interface SensorReport {
  type: string;
  value: number;
  uom?: string;
  /** EPCIS sensorReport.exception, e.g. ALARM_CONDITION. */
  exception?: string;
  /** Length of the sensor element's startTime..endTime window, in minutes. */
  windowMinutes?: number;
}

/** How an object takes part in an event: the EPCIS field it is named in. */
export type EpcRole = "subject" | "input" | "output" | "parent" | "child";

/** A negative event (eubat:NegativeEvent) stated on an EPCIS event. */
export interface NegativeEventInfo {
  /** eubat: CURIE of the eubat:NegativeEventType, e.g. eubat:DeepDischarge. */
  type: string;
  /** eubat: CURIE of the eubat:IncidentSeverity, e.g. eubat:Major. */
  severity?: string;
  note?: string;
  /** Documents the event points to (bizTransactionList), e.g. the incident report. */
  reportUrls: string[];
}

/** One EPCIS event flattened to (epc, role, time, bizStep, disposition, reports). */
export interface FoldEvent {
  epc: string;
  /** subject = epcList; input/output = TransformationEvent; parent/child = Aggregation/AssociationEvent. */
  role: EpcRole;
  eventID?: string;
  time: number;
  timeIso: string;
  eventType?: string;
  bizStep?: string;
  disposition?: string;
  /** Aggregation/AssociationEvent action (ADD/DELETE/OBSERVE). */
  action?: string;
  /** The other side of the event: outputs of a transformation, children of a parent, ... */
  outputs: string[];
  children: string[];
  negative?: NegativeEventInfo;
  /** @deprecated read negative.type; kept for callers of the earlier shape. */
  incidentType?: string;
  reports: SensorReport[];
}

/** Deep merge (later source wins; arrays replace). Pure. */
export function deepMerge(a: Obj, b: Obj): Obj {
  const out: Obj = Array.isArray(a) ? [...a] : { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

/**
 * A sensor report's numeric value, accepting the JSON string form.
 *
 * An xsd:decimal value is carried as a JSON STRING on purpose: a native JSON
 * number is serialized in canonical xsd:double form, so `94.2` under an
 * xsd:decimal coercion becomes the ill-typed literal "9.42E1"^^xsd:decimal. The
 * events therefore legitimately say `"value": "94.2"`.
 *
 * This used to require `typeof r.value === "number"` and DROPPED anything else
 * without a word, so a correctly-typed decimal reading vanished from the fold and
 * the reconstructed passport simply lacked the metric. Silence is the wrong
 * failure mode here; accepting both forms is the right one.
 */
function sensorValue(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v === "string" && /^[+-]?\d+(\.\d+)?$/.test(v.trim())) {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/**
 * A vocabulary value as an eubat: CURIE. EPCIS user extensions carry it as a CURIE
 * ("eubat:DeepDischarge"), an object ({"id": ...} / {"@id": ...}) or, in older examples, a
 * bare local name ("DeepDischarge").
 */
function eubatTerm(v: unknown): string | undefined {
  const raw = typeof v === "string" ? v : v && typeof v === "object" ? ((v as Obj)["@id"] ?? (v as Obj).id) : undefined;
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  const t = raw.trim().replace("https://ref.openepcis.org/extensions/eu/battery/", "eubat:");
  return t.includes(":") ? t : `eubat:${t}`;
}

function negativeOf(e: Obj): NegativeEventInfo | undefined {
  // eubat:hasEventType is the ontology term; eubat:incidentType was read here before and is kept as an alias
  const type = eubatTerm(e["eubat:hasEventType"] ?? e["eubat:incidentType"]);
  if (!type) return undefined;
  const note = e["eubat:note"];
  return {
    type,
    severity: eubatTerm(e["eubat:hasIncidentSeverity"]),
    note: typeof note === "string" ? note : note?.["@value"],
    reportUrls: (e.bizTransactionList ?? []).map((t: Obj) => t?.bizTransaction).filter((u: unknown) => typeof u === "string"),
  };
}

const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

/**
 * Flatten parsed EPCIS documents to per-EPC FoldEvents: one per object the event names, with the
 * object's role. Before, only epcList was read, so a battery consumed by a TransformationEvent
 * (recycling, repurposing) or named as parentID (repair, disassembly) had no such events at all.
 */
export function parseEpcisEvents(docs: Obj[]): FoldEvent[] {
  const evs: FoldEvent[] = [];
  for (const doc of docs) {
    const list_ = doc?.epcisBody?.eventList ?? [];
    for (const e of list_) {
      const named: [string, EpcRole][] = [
        ...list(e.epcList).map((x): [string, EpcRole] => [x, "subject"]),
        ...list(e.inputEPCList).map((x): [string, EpcRole] => [x, "input"]),
        ...list(e.outputEPCList).map((x): [string, EpcRole] => [x, "output"]),
        ...(typeof e.parentID === "string" ? [[e.parentID, "parent"] as [string, EpcRole]] : []),
        ...list(e.childEPCs).map((x): [string, EpcRole] => [x, "child"]),
      ];
      const reports: SensorReport[] = [];
      for (const se of e.sensorElementList ?? []) {
        const start = Date.parse(se.sensorMetadata?.startTime);
        const end = Date.parse(se.sensorMetadata?.endTime);
        const windowMinutes = Number.isFinite(start) && Number.isFinite(end) && end > start ? (end - start) / 60000 : undefined;
        for (const r of se.sensorReport ?? []) {
          const value = sensorValue(r.value);
          if (value !== undefined && typeof r.type === "string") {
            reports.push({ type: r.type, value, uom: r.uom, exception: r.exception, windowMinutes });
          }
        }
      }
      const negative = negativeOf(e);
      const outputs = list(e.outputEPCList);
      const children = list(e.childEPCs);
      for (const [epc, role] of named) {
        evs.push({
          epc,
          role,
          eventID: e.eventID,
          time: Date.parse(e.eventTime),
          timeIso: e.eventTime,
          eventType: e.type,
          bizStep: e.bizStep,
          disposition: e.disposition,
          action: e.action,
          outputs,
          children,
          negative,
          incidentType: negative?.type,
          reports,
        });
      }
    }
  }
  return evs;
}

/** The serialized (01+21) EPC that is the subject of the most events. */
export function inferTargetEpc(evs: FoldEvent[]): string | undefined {
  const counts = new Map<string, number>();
  for (const e of evs) if (e.role === "subject" && /\/21\//.test(e.epc)) counts.set(e.epc, (counts.get(e.epc) ?? 0) + 1);
  let best: string | undefined;
  let n = -1;
  for (const [epc, c] of counts) if (c > n) { best = epc; n = c; }
  return best;
}

export function parseDigitalLink(epc: string): { gtin?: string; serial?: string } {
  const m = epc.match(/\/01\/(\d{14})(?:\/21\/([^/#?]+))?/);
  return { gtin: m?.[1], serial: m?.[2] };
}

/** A single contributing sensor reading, for provenance display. */
export interface Reading { value: number; timeIso: string; bizStep?: string; eventID?: string; uom?: string; windowMinutes?: number }

/** A time-in-band histogram (Annex VII Part B): bins over `edges`, hours per bin. */
export interface Histogram {
  /** Bin bounds: bin i is [edges[i], edges[i+1]); the last bin includes its upper bound. */
  edges: number[];
  /** Hours spent per bin. */
  hours: number[];
  /** Readings that contributed (those with a startTime..endTime window). */
  readings: number;
}

/** Standard bands: state of charge in 10 % steps, battery temperature in 10 °C steps from -20 to 60 °C. */
export const SOC_EDGES = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
export const TEMPERATURE_EDGES = [-20, -10, 0, 10, 20, 30, 40, 50, 60];

/** A negative event of the battery, for eubat:hasNegativeEvents. */
export interface NegativeEventRecord extends NegativeEventInfo {
  eventID?: string;
  timeIso: string;
}

/** Battery status (eubat:BatteryStatus) and passport status (EN 18223 dppStatus) as the events leave them. */
export interface Lifecycle {
  /** eubat:Original, eubat:Waste, ... ; undefined when no event changes it. */
  batteryStatus?: string;
  /** active, inactive, archived; undefined when no event changes it. */
  passportStatus?: string;
  /** Objects made from the battery or from components taken out of it (Art. 77(6): their passports link back). */
  successors: { epc: string; bizStep?: string; eventID?: string; timeIso: string }[];
  /** For a battery made by remanufacturing / refurbishing / repurposing: the batteries its inputs came from. */
  originals: { epc: string; via?: string; eventID?: string; timeIso: string }[];
  /** Each event that changed the state, for provenance. */
  trail: { eventID?: string; timeIso: string; bizStep?: string; batteryStatus?: string; passportStatus?: string }[];
}

export interface FoldResult {
  /** Events naming the target EPC (any role), ascending by time. */
  events: FoldEvent[];
  /** Negative events stated on events where the target is the subject, ascending. */
  negativeEvents: NegativeEventRecord[];
  lifecycle: Lifecycle;
  latest(type: string): number | undefined;
  maxVal(type: string): number | undefined;
  /** All readings of a metric type, ascending — the provenance trail. */
  readings(type: string): Reading[];
  /**
   * Time spent per band of a metric: each reading that states a window (sensorMetadata startTime..
   * endTime, e.g. a weekly BMS aggregate) adds the window's hours to the band of its value (for an
   * aggregate, its mean). Values outside the edges count in the first / last band.
   */
  histogram(type: string, edges: number[]): Histogram;
  /** Readings of `type` taken together with a eubat:StateOfChargeLevel report in the same event, latest per level. */
  atStateOfCharge(type: string): { soc: number; value: number; uom?: string; timeIso: string; eventID?: string }[];
  buckets: { above: number; below: number; chargingAbove: number; chargingBelow: number };
  deepDischarge: number;
  /** Latest representative operating temperature (from a non-excursion reading). */
  opTemp: number | undefined;
  /** ISO time of the most recent event (for Date-timeOfLatestUpdateOfDPP). */
  lastTimeIso: string | undefined;
}

/**
 * Fold the event stream for one battery into item-level aggregates + provenance.
 * `idleMin`/`idleMax` (from the model's temperatureRangeIdleState) bound the
 * temperature-excursion buckets. Pure: same inputs -> same result.
 */
export function foldItemEvents(
  allEvents: FoldEvent[],
  target: string | undefined,
  opts: { idleMin?: number; idleMax?: number; asOf?: string } = {},
): FoldResult {
  // asOf: the passport as it stood at that time; a date alone means the end of that day (UTC)
  const asOfMs = opts.asOf ? Date.parse(/T/.test(opts.asOf) ? opts.asOf : `${opts.asOf}T23:59:59.999Z`) : Infinity;
  const known = allEvents.filter((e) => e.time <= asOfMs);
  const evs = known.filter((e) => e.epc === target).sort((a, b) => a.time - b.time);
  // measured values come only from events about the battery itself (epcList), as before
  const subj = evs.filter((e) => e.role === "subject");

  const readings = (type: string): Reading[] =>
    subj.flatMap((e) => e.reports.filter((r) => r.type === type).map((r) => ({ value: r.value, timeIso: e.timeIso, bizStep: e.bizStep, eventID: e.eventID, uom: r.uom, windowMinutes: r.windowMinutes })));
  const histogram = (type: string, edges: number[]): Histogram => {
    const hours = new Array(Math.max(edges.length - 1, 0)).fill(0);
    let n = 0;
    for (const r of readings(type)) {
      if (!r.windowMinutes || hours.length === 0) continue;
      let i = edges.findIndex((lo, k) => k < edges.length - 1 && r.value >= lo && r.value < edges[k + 1]);
      if (i < 0) i = r.value < edges[0] ? 0 : hours.length - 1;
      hours[i] += r.windowMinutes / 60;
      n++;
    }
    return { edges, hours: hours.map((h) => Math.round(h * 10) / 10), readings: n };
  };
  const atStateOfCharge = (type: string) => {
    const byLevel = new Map<number, { soc: number; value: number; uom?: string; timeIso: string; eventID?: string }>();
    for (const e of subj) {
      const soc = e.reports.find((r) => r.type === "eubat:StateOfChargeLevel")?.value;
      if (soc === undefined) continue;
      for (const r of e.reports.filter((x) => x.type === type)) byLevel.set(soc, { soc, value: r.value, uom: r.uom, timeIso: e.timeIso, eventID: e.eventID });
    }
    return [...byLevel.values()].sort((a, b) => b.soc - a.soc);
  };
  const latest = (type: string): number | undefined => { const xs = readings(type); return xs.length ? xs[xs.length - 1].value : undefined; };
  const maxVal = (type: string): number | undefined => { const xs = readings(type); return xs.length ? Math.max(...xs.map((x) => x.value)) : undefined; };

  const { idleMin, idleMax } = opts;
  const idleMid = idleMin !== undefined && idleMax !== undefined ? (idleMin + idleMax) / 2 : 25;

  const buckets = { above: 0, below: 0, chargingAbove: 0, chargingBelow: 0 };
  let deepDischarge = 0;
  const excursionEventTimes = new Set<number>();
  for (const e of subj) {
    // An excursion states its exposure (eubat:exposureDurationMinutes), or is a temperature alarm
    // (exception ALARM_CONDITION) lasting the sensor element's window.
    const tempReport = e.reports.find((r) => r.type === "Temperature");
    const temp = tempReport?.value;
    const dur = e.reports.find((r) => r.type === "eubat:exposureDurationMinutes")?.value ??
      (tempReport?.exception === "ALARM_CONDITION" ? tempReport.windowMinutes : undefined);
    if (temp !== undefined && dur !== undefined) {
      excursionEventTimes.add(e.time);
      const above = idleMax !== undefined && temp > idleMax ? true : idleMin !== undefined && temp < idleMin ? false : temp >= idleMid;
      const charging = /charg/i.test(e.bizStep ?? "");
      if (charging) buckets[above ? "chargingAbove" : "chargingBelow"] += dur;
      else buckets[above ? "above" : "below"] += dur;
    }
    if (/deep.?discharge/i.test(e.negative?.type ?? "")) deepDischarge += 1;
  }
  const opTemp = subj.filter((e) => !excursionEventTimes.has(e.time)).flatMap((e) => e.reports.filter((r) => r.type === "Temperature").map((r) => r.value)).pop();
  const lastTimeIso = evs.length ? evs[evs.length - 1].timeIso : undefined;

  const negativeEvents: NegativeEventRecord[] = subj
    .filter((e) => e.negative)
    .map((e) => ({ ...(e.negative as NegativeEventInfo), eventID: e.eventID, timeIso: e.timeIso }));

  return { events: evs, negativeEvents, lifecycle: lifecycleOf(known, target, evs), latest, maxVal, readings, histogram, atStateOfCharge, buckets, deepDischarge, opTemp, lastTimeIso };
}

const RECOVERY = /BizStep-recovery$|(^|\/|:)recycling$/;
const REMAKE = /BizStep-(remanufacturing|refurbishing|repurposing)$/;

/**
 * Battery and passport status from the events (EU 2023/1542 Art. 77(6), EN 18223 dppStatus):
 * decommissioning puts the passport out of force (inactive); collection as waste or a waste
 * disposition makes the battery waste; destruction, or the battery consumed by a recovery
 * (recycling) transformation, ends it: waste, passport archived. Objects made from the battery or
 * from components removed from it by remanufacturing / refurbishing / repurposing are its successors.
 */
function lifecycleOf(known: FoldEvent[], target: string | undefined, evs: FoldEvent[]): Lifecycle {
  const lc: Lifecycle = { successors: [], originals: [], trail: [] };
  const set = (e: FoldEvent, batteryStatus?: string, passportStatus?: string) => {
    if (batteryStatus) lc.batteryStatus = batteryStatus;
    if (passportStatus) lc.passportStatus = passportStatus;
    lc.trail.push({ eventID: e.eventID, timeIso: e.timeIso, bizStep: e.bizStep, batteryStatus, passportStatus });
  };
  for (const e of evs) {
    const step = e.bizStep ?? "";
    const disp = e.disposition ?? "";
    if (e.role === "subject" && /(^|\/|-)destroying$/.test(step) || e.role === "subject" && /(^|-)destroyed$/.test(disp)) set(e, "eubat:Waste", "archived");
    else if (e.role === "input" && RECOVERY.test(step)) set(e, "eubat:Waste", "archived");
    else if (e.role === "subject" && /(^|\/|-)collecting$/.test(step)) set(e, "eubat:Waste", undefined);
    else if (e.role === "subject" && /(^|\/|-)decommissioning$/.test(step)) set(e, undefined, "inactive");
  }
  // components the battery ever held, and objects remade from the battery or those components
  const parts = new Set<string>(target ? [target] : []);
  for (const e of evs) if (e.role === "parent" && e.action === "ADD") e.children.forEach((c) => parts.add(c));
  const seen = new Set<string>();
  for (const e of known.filter((x) => x.role === "input" && parts.has(x.epc) && REMAKE.test(x.bizStep ?? "")).sort((a, b) => a.time - b.time)) {
    for (const o of e.outputs) {
      if (seen.has(o)) continue;
      seen.add(o);
      lc.successors.push({ epc: o, bizStep: e.bizStep, eventID: e.eventID, timeIso: e.timeIso });
    }
  }
  // the other direction: the battery was made from inputs that were components of other batteries
  const made = evs.find((e) => e.role === "output" && REMAKE.test(e.bizStep ?? ""));
  if (made) {
    const inputs = known.filter((x) => x.eventID === made.eventID && x.role === "input").map((x) => x.epc);
    const holders = new Map<string, string>();
    for (const x of known) if (x.role === "child" && x.action === "ADD" && x.time <= made.time) {
      const parent = known.find((y) => y.eventID === x.eventID && y.role === "parent")?.epc;
      if (parent) holders.set(x.epc, parent);
    }
    const seenO = new Set<string>();
    for (const i of inputs) {
      const original = holders.get(i) ?? i;
      if (seenO.has(original)) continue;
      seenO.add(original);
      lc.originals.push({ epc: original, via: holders.has(i) ? i : undefined, eventID: made.eventID, timeIso: made.timeIso });
    }
  }
  return lc;
}
