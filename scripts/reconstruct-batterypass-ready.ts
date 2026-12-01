/**
 * Reconstruct a BatteryPass-Ready 2.0.1 passport for one serialized battery from its OpenEPCIS
 * passport layers and its EPCIS event stream.
 *
 * passport(item) = model layer (+) batch layer (+) item layer (+) fold(events), all in the
 * OpenEPCIS model; the 2.0.1 document is then the crosswalk export of that one passport
 * (scripts/export-batterypass-ready.ts, profile extensions/common/interop/crosswalk/batterypass).
 *
 * - The layers are OpenEPCIS JSON-LD documents of the same battery at model (01), batch (01+10)
 *   and item (01+21) granularity, compacted with the same contexts. They are merged key by key,
 *   the finer layer winning; the result carries the item's id and item granularity.
 * - The fold (scripts/passport/assemble-core.ts, shared with reconstruct-passport-from-epcis.ts
 *   and the browser demo) reads the sensor reports of the item's events. A report's type is the
 *   eubat: performance parameter it measures, so each value becomes, or replaces, the result
 *   observing that parameter under eubat:hasBatteryState. Derived values: the full-cycle count is
 *   the maximum reading; SOCE given in kWh becomes a share of the rated energy; the internal
 *   resistance increase is against the initial pack resistance of the performance test; the time
 *   above / below the temperature boundaries (also while charging) and the deep-discharge events
 *   are summed over the stream; the battery temperature is the latest reading outside an excursion;
 *   oec:lastUpdated is the time of the latest event.
 *
 * The older GEFEG upload shape (data model 1.0, longlist v1.3) is reconstruct-passport-from-epcis.ts.
 *
 * Usage:
 *   tsx scripts/reconstruct-batterypass-ready.ts \
 *     --layers extensions/eu/battery/examples/amperia-staxwall-model.jsonld,…-batch.jsonld,…-item.jsonld \
 *     --events extensions/eu/battery/epcis/amperia-staxwall-lifecycle.jsonld \
 *     [--epc <item Digital Link>] [--as-of <date or date-time>] [--passport merged.jsonld]
 *     [--out passport.bpr.json] [--eu-dpp passport.eu-dpp.json]
 *
 * --as-of   the passport as it stood then: only events up to that time are folded (a date alone
 *           means the end of that day, UTC).
 * --eu-dpp  also write the EU DPP Registry document (crosswalk profile eu-dpp, scripts/export-eu-dpp.ts).
 * --note-language  language tag of the negative events' notes (EPCIS carries them untagged), default
 *           en; the EU DPP Registry accepts only language-region tags (en-GB).
 *
 * Besides the measured values, the events set the battery status (eubat:Waste on collection or
 * destruction), the passport status (inactive on decommissioning, archived when the battery is
 * destroyed or consumed by a recovery transformation), the negative events
 * (oec:hasPerformanceInfo / eubat:hasNegativeEvents) and the Article 77(6) links to the batteries
 * it was made from (eubat:hasOriginalBattery) or that were made from it (eubat:hasSuccessorBattery).
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { foldItemEvents, inferTargetEpc, parseEpcisEvents, SOC_EDGES, TEMPERATURE_EDGES, type FoldEvent, type Histogram } from "./passport/assemble-core.ts";
import { exportBatteryPassReadyDoc, type ReadyExport } from "./export-batterypass-ready.ts";
import { exportEuDppDoc, reportFindings, type EuDppExport } from "./export-eu-dpp.ts";

type Obj = Record<string, any>;

const STATE = "eubat:hasBatteryState";

/** Parameters whose latest reading is the current value. */
const LATEST = [
  "eubat:StateOfHealth",
  "eubat:StateOfCharge",
  "eubat:RemainingCapacity",
  "eubat:RemainingUsableEnergy",
  "eubat:CapacityFade",
  "eubat:PowerFade",
  "eubat:InternalResistance",
  "eubat:EnergyThroughput",
  "eubat:CapacityThroughput",
  "eubat:RemainingRoundTripEfficiency",
  "eubat:RoundTripEfficiencyFade",
  "eubat:SelfDischargeRate",
];

export interface ReadyReconstruction {
  passport: Obj;
  fold: ReturnType<typeof foldItemEvents>;
  export: ReadyExport;
  summary: { targetEpc?: string; eventCount: number; folded: Record<string, number> };
}

function loadEventDocs(pathArg: string): Obj[] {
  const files: string[] = [];
  for (const p of pathArg.split(",").map((s) => s.trim()).filter(Boolean)) {
    if (statSync(p).isDirectory()) files.push(...readdirSync(p).filter((f) => f.endsWith(".jsonld")).map((f) => join(p, f)));
    else files.push(p);
  }
  return files.map((f) => JSON.parse(readFileSync(f, "utf8")));
}

/** Merge the layers key by key (later = finer wins); comments are dropped. */
export function mergeLayers(layers: Obj[]): Obj {
  const out: Obj = {};
  for (const layer of layers) {
    for (const [k, v] of Object.entries(layer)) if (!k.startsWith("_comment")) out[k] = v;
  }
  out["oec:granularityLevel"] = "item";
  out["oec:hasReportingGranularity"] = { id: "oec:ItemLevel" };
  return out;
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};
const arr = (v: unknown): Obj[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]) as Obj[];
const idOf = (v: unknown): string | undefined => (typeof v === "string" ? v : (v as Obj)?.["@id"] ?? (v as Obj)?.id);

/** The measured value of the first result anywhere in `node` that observes `parameter`. */
function findResult(node: unknown, parameter: string): number | undefined {
  if (Array.isArray(node)) {
    for (const n of node) {
      const v = findResult(n, parameter);
      if (v !== undefined) return v;
    }
    return undefined;
  }
  if (!node || typeof node !== "object") return undefined;
  const o = node as Obj;
  if (idOf(o["oea:hasObservedParameter"]) === parameter) return num(o["oea:hasMeasuredValue"]?.["gs1:value"]);
  for (const v of Object.values(o)) {
    const r = findResult(v, parameter);
    if (r !== undefined) return r;
  }
  return undefined;
}

/** xsd:decimal travels as a JSON string (see assemble-core), whole numbers as JSON numbers. */
// Six significant digits, not three decimals: a pack resistance of 0.00428 ohm must not become 0.004.
const literal = (v: number): number | string => (Number.isInteger(v) ? v : String(Number(v.toPrecision(6))));

function upsertResult(state: Obj, parameter: string, value: number, unitCode: string): void {
  const results = arr(state["oea:hasResult"]);
  const measured = { type: "gs1:QuantitativeValue", "gs1:value": literal(value), "gs1:unitCode": unitCode };
  const existing = results.find((r) => idOf(r["oea:hasObservedParameter"]) === parameter && !r["oea:hasCondition"]);
  if (existing) existing["oea:hasMeasuredValue"] = measured;
  else results.push({ type: "oea:MeasurementResult", "oea:hasObservedParameter": { "@id": parameter }, "oea:hasMeasuredValue": measured });
  state["oea:hasResult"] = results;
}

/** The unit of the latest report of `type` in the item's events. */
function latestUom(evs: FoldEvent[], type: string): string | undefined {
  let uom: string | undefined;
  for (const e of evs) for (const r of e.reports) if (r.type === type && r.uom) uom = r.uom;
  return uom;
}

/** A value in ohm, or undefined for a unit this cannot convert (UN/ECE Rec. 20: OHM ohm, E45 milliohm). */
function toOhm(v: number | undefined, uom: string | undefined): number | undefined {
  if (v === undefined) return undefined;
  if (!uom || uom === "OHM") return v;
  if (uom === "E45") return v / 1000;
  return undefined;
}

/** The unit of a result of `parameter` in the passport (e.g. the model's initial pack resistance). */
function resultUom(o: unknown, parameter: string): string | undefined {
  if (!o || typeof o !== "object") return undefined;
  if (Array.isArray(o)) { for (const x of o) { const u = resultUom(x, parameter); if (u) return u; } return undefined; }
  const r = o as Obj;
  if (idOf(r["oea:hasObservedParameter"]) === parameter) return r["oea:hasMeasuredValue"]?.["gs1:unitCode"];
  for (const v of Object.values(r)) { const u = resultUom(v, parameter); if (u) return u; }
  return undefined;
}

function histogramNode(h: Histogram, rangeUnit: string): Obj {
  return {
    type: "eubat:Histogram",
    "eubat:binRangeUnitCode": rangeUnit,
    "eubat:binValueUnitCode": "HUR",
    "eubat:hasBin": h.hours.map((v, i) => ({
      type: "eubat:HistogramBin",
      "eubat:binLowerBound": String(h.edges[i]),
      "eubat:binUpperBound": String(h.edges[i + 1]),
      "eubat:binValue": String(v),
    })),
  };
}

/**
 * Annex VII Part B values of the battery state that come from the event stream as a whole: the
 * state-of-charge and temperature histograms (time in band), the remaining power capability per
 * state of charge (as sub-assessments, the model's form) and the remaining cycles (the model's
 * expected cycle life less the counted full cycles).
 */
function applyUsage(passport: Obj, state: Obj, fold: ReturnType<typeof foldItemEvents>): void {
  const soc = fold.histogram("eubat:StateOfCharge", SOC_EDGES);
  if (soc.readings) state["eubat:hasStateOfChargeHistogram"] = histogramNode(soc, "P1");
  const temp = fold.histogram("Temperature", TEMPERATURE_EDGES);
  if (temp.readings) state["eubat:hasTemperatureHistogram"] = histogramNode(temp, "CEL");
  const power = fold.atStateOfCharge("eubat:PowerCapability");
  if (power.length) {
    const base = String(passport.id ?? "");
    state["oea:hasSubAssessment"] = power.map((p) => ({
      id: `${base}#remaining-power-${p.soc}`,
      type: "oea:TestExecution",
      "oea:hasCondition": { type: "oea:AssessmentCondition", "oea:hasConditionType": { "@id": "eubat:StateOfChargeLevel" },
        "oea:hasConditionValue": { type: "gs1:QuantitativeValue", "gs1:value": p.soc, "gs1:unitCode": "P1" } },
      "oea:hasResult": { type: "oea:MeasurementResult", "oea:hasObservedParameter": { "@id": "eubat:PowerCapability" },
        "oea:hasMeasuredValue": { type: "gs1:QuantitativeValue", "gs1:value": literal(p.value), "gs1:unitCode": p.uom ?? "KWT" } },
    }));
  }
  const cycleLife = findResult(passport, "eubat:CycleLife");
  const cycles = fold.maxVal("eubat:FullCycleCount");
  if (cycleLife !== undefined && cycles !== undefined) {
    const indicators = arr(state["oea:hasIndicator"]).filter((i) => idOf(i["oea:hasIndicatorKind"]) !== "eubat:RemainingCycles");
    indicators.push({ type: "oea:Indicator", "oea:hasIndicatorKind": { "@id": "eubat:RemainingCycles" },
      "oea:hasIndicatorValue": { type: "gs1:QuantitativeValue", "gs1:value": Math.max(1, Math.round(cycleLife - cycles)), "gs1:unitCode": "C62" } });
    state["oea:hasIndicator"] = indicators;
  }
}

/**
 * Battery status, passport status and negative events from the event stream onto the passport.
 * Only what an event states is changed: a passport whose events say nothing keeps its layers' values.
 */
function applyLifecycle(passport: Obj, fold: ReturnType<typeof foldItemEvents>, noteLanguage = "en"): void {
  const lc = fold.lifecycle;
  if (lc.batteryStatus) passport["schema:status"] = { "@id": lc.batteryStatus };
  if (lc.passportStatus) passport["oec:passportStatus"] = lc.passportStatus;
  if (lc.originals.length) passport["eubat:hasOriginalBattery"] = lc.originals.map((o) => ({ "@id": o.epc }));
  if (lc.successors.length) passport["eubat:hasSuccessorBattery"] = lc.successors.map((s) => ({ "@id": s.epc }));
  if (fold.negativeEvents.length) {
    const perf: Obj = (passport["oec:hasPerformanceInfo"] ??= { type: "oec:PerformanceInfo" });
    perf["eubat:hasNegativeEvents"] = fold.negativeEvents.map((n) => ({
      type: "eubat:NegativeEvent",
      "eubat:hasEventType": { "@id": n.type },
      ...(n.severity ? { "eubat:hasIncidentSeverity": { "@id": n.severity } } : {}),
      "eubat:eventDate": n.timeIso,
      ...(n.eventID ? { "eubat:incidentId": n.eventID } : {}),
      ...(n.reportUrls[0] ? { "eubat:incidentReportUrl": n.reportUrls[0] } : {}),
      ...(n.note ? { "eubat:note": { "@value": n.note, "@language": noteLanguage } } : {}),
    }));
  }
}

/** `layers`: file paths or parsed JSON-LD documents, coarsest first. `asOf`: the passport as it stood then. */
export async function reconstructReady(opts: { layers: (string | Obj)[]; events: string; epc?: string; asOf?: string; noteLanguage?: string }): Promise<ReadyReconstruction> {
  const passport = mergeLayers(opts.layers.map((l) => (typeof l === "string" ? JSON.parse(readFileSync(l, "utf8")) : structuredClone(l))));
  const allEvs = parseEpcisEvents(loadEventDocs(opts.events));
  const targetEpc = opts.epc ?? passport.id ?? inferTargetEpc(allEvs);

  const ts = (passport["eubat:hasTechnicalSpecifications"] ?? {}) as Obj;
  const tempRange = (ts["eubat:hasTemperatureRangeIdleState"] ?? {}) as Obj;
  const idleMin = num(tempRange["eubat:hasMinimumTemperature"]?.["gs1:value"]);
  const idleMax = num(tempRange["eubat:hasMaximumTemperature"]?.["gs1:value"]);
  const ratedEnergy = num(ts["eubat:hasRatedEnergy"]?.["gs1:value"]);
  const fold = foldItemEvents(allEvs, targetEpc, { idleMin, idleMax, asOf: opts.asOf });

  // The reference for the resistance increase is this battery's own beginning-of-life measurement
  // when its events carry one, else the model's rated value; both in ohm. Comparing a pack reading
  // in ohm with a model value in another unit (or a type-test value of a different magnitude) gave
  // nonsense such as -99.8 %.
  const firstReading = fold.readings("eubat:InitialPackInternalResistance")[0];
  const initialR = firstReading
    ? toOhm(firstReading.value, latestUom(fold.events.filter((e) => e.eventID === firstReading.eventID), "eubat:InitialPackInternalResistance"))
    : toOhm(findResult(passport, "eubat:InitialPackInternalResistance"), resultUom(passport, "eubat:InitialPackInternalResistance"));
  const state: Obj = (passport[STATE] ??= { type: "eubat:BatteryStateAssessment" });
  const folded: Record<string, number> = {};
  const put = (parameter: string, value: number | undefined, unitCode: string | undefined) => {
    if (value === undefined || !unitCode) return;
    upsertResult(state, parameter, value, unitCode);
    folded[parameter] = value;
  };

  for (const p of LATEST) put(p, fold.latest(p), latestUom(fold.events, p));
  put("eubat:FullCycleCount", fold.maxVal("eubat:FullCycleCount"), "C62");

  const soce = fold.latest("eubat:StateOfCertifiedEnergy");
  const soceUom = latestUom(fold.events, "eubat:StateOfCertifiedEnergy");
  if (soce !== undefined && soceUom === "KWH" && ratedEnergy) put("eubat:StateOfCertifiedEnergy", Math.round((soce / ratedEnergy) * 1000) / 10, "P1");
  else if (soce !== undefined && soceUom === "P1") put("eubat:StateOfCertifiedEnergy", soce, "P1");

  const internalR = toOhm(fold.latest("eubat:InternalResistance"), latestUom(fold.events, "eubat:InternalResistance"));
  if (internalR !== undefined && initialR) {
    put("eubat:InternalResistanceIncrease", Math.round(((internalR - initialR) / initialR) * 1000) / 10, "P1");
  }

  const { above, below, chargingAbove, chargingBelow } = fold.buckets;
  if (above + below + chargingAbove + chargingBelow > 0) {
    put("eubat:TimeAboveTemperatureBoundary", above, "MIN");
    put("eubat:TimeBelowTemperatureBoundary", below, "MIN");
    put("eubat:ChargingTimeAboveTemperatureBoundary", chargingAbove, "MIN");
    put("eubat:ChargingTimeBelowTemperatureBoundary", chargingBelow, "MIN");
  }
  if (fold.deepDischarge > 0) put("eubat:DeepDischargeEvents", fold.deepDischarge, "C62");
  put("eubat:BatteryTemperature", fold.opTemp, "CEL");
  if (fold.lastTimeIso) passport["oec:lastUpdated"] = fold.lastTimeIso;
  applyUsage(passport, state, fold);
  applyLifecycle(passport, fold, opts.noteLanguage);

  return {
    passport,
    export: await exportBatteryPassReadyDoc(passport),
    fold,
    summary: { targetEpc, eventCount: fold.events.length, folded },
  };
}

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) out[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true";
  }
  return out;
}

if (process.argv[1]?.endsWith("reconstruct-batterypass-ready.ts")) {
  const a = parseArgs(process.argv.slice(2));
  const D = "extensions/eu/battery/examples";
  const layers = (a.layers ?? ["model", "batch", "item"].map((l) => `${D}/amperia-staxwall-${l}.jsonld`).join(","))
    .split(",")
    .map((s) => s.trim());
  const events = a.events ?? "extensions/eu/battery/epcis/amperia-staxwall-lifecycle.jsonld";
  const res = await reconstructReady({ layers, events, epc: a.epc, asOf: a["as-of"], noteLanguage: a["note-language"] });
  const { docs, findings } = res.export;
  if (a.passport) writeFileSync(a.passport, JSON.stringify(res.passport, null, 2) + "\n");
  if (a["eu-dpp"]) {
    const eu: EuDppExport = await exportEuDppDoc(res.passport);
    writeFileSync(a["eu-dpp"], JSON.stringify(eu.docs.length === 1 ? eu.docs[0] : eu.docs, null, 2) + "\n");
    console.error(`EU DPP Registry document: ${a["eu-dpp"]}`);
    reportFindings(eu.docs, eu.findings);
  }
  if (!docs.length) {
    console.error("no item-level battery passport with a category after the merge: nothing to export");
    process.exit(1);
  }
  const json = JSON.stringify(docs[0], null, 2) + "\n";
  if (a.out) writeFileSync(a.out, json);
  else process.stdout.write(json);
  const s = res.summary;
  console.error(`Reconstructed ${s.targetEpc ?? "(no serialized EPC)"} from ${layers.length} layer(s) and ${s.eventCount} event(s).`);
  for (const [k, v] of Object.entries(s.folded)) console.error(`  folded ${k} = ${v}`);
  const lc = res.fold.lifecycle;
  for (const step of lc.trail) console.error(`  status   ${step.timeIso} ${step.bizStep ?? ""}${step.batteryStatus ? " battery=" + step.batteryStatus : ""}${step.passportStatus ? " passport=" + step.passportStatus : ""}`);
  for (const n of res.fold.negativeEvents) console.error(`  negative ${n.timeIso} ${n.type}${n.severity ? " (" + n.severity + ")" : ""}`);
  for (const o of lc.originals) console.error(`  original ${o.epc}${o.via ? " via " + o.via : ""}`);
  for (const x of lc.successors) console.error(`  successor ${x.epc}`);
  for (const m of findings[0].missing) console.error(`  missing  ${m}`);
  for (const m of findings[0].form) console.error(`  FORM     ${m}`);
  if (findings[0].form.length) process.exit(1);
}
