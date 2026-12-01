/**
 * The passport lifecycle folded from EPCIS events (scripts/passport/assemble-core.ts):
 *
 *   1. ROLES       a battery named as input of a transformation or as parent of an aggregation /
 *                  association has those events; measured values still come from epcList only.
 *   2. NEGATIVE    negative events are collected with type, severity, note and report; the type is
 *                  read as CURIE, as {"@id"} and as a bare name; eubat:incidentType still works;
 *                  deep discharges are counted from them.
 *   3. STATUS      decommissioning -> passport inactive; collection -> battery waste; recovery
 *                  (input of a recycling transformation) or destruction -> waste + archived.
 *   4. LINKS       Article 77(6): a battery remade from components of another names it as original,
 *                  and the original names the remade battery as successor.
 *   5. AS-OF       only events up to the given time count.
 *
 * Run: tsx scripts/test-passport-lifecycle.ts (part of pnpm test)
 */
import { foldItemEvents, parseEpcisEvents } from "./passport/assemble-core.ts";

let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : "  " + detail}`);
  if (!ok) failed++;
};

const P = "https://id.gs1.org/01/09521234002000/21/P1";
const M1 = "https://id.gs1.org/01/09521234007012/21/M1";
const M2 = "https://id.gs1.org/01/09521234007012/21/M2";
const N = "https://id.gs1.org/01/09521110300015/21/N1";
const LOT = "https://id.gs1.org/01/09521109100015/10/BM1";
let n = 0;
const ev = (time: string, e: Record<string, unknown>) => ({ eventID: `urn:uuid:00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, eventTime: time, eventTimeZoneOffset: "+00:00", ...e });

const doc = {
  epcisBody: {
    eventList: [
      ev("2025-01-01T00:00:00.000Z", { type: "ObjectEvent", action: "ADD", bizStep: "commissioning", epcList: [P],
        sensorElementList: [{ sensorReport: [{ type: "eubat:InitialPackInternalResistance", value: 0.0041, uom: "OHM" }] }] }),
      ev("2025-01-01T01:00:00.000Z", { type: "AssociationEvent", action: "ADD", bizStep: "assembling", parentID: P, childEPCs: [M1, M2] }),
      ev("2025-03-01T00:00:00.000Z", { type: "ObjectEvent", action: "OBSERVE", bizStep: "inspecting", epcList: [P],
        "eubat:hasEventType": "eubat:DeepDischarge", "eubat:hasIncidentSeverity": { "@id": "eubat:Moderate" }, "eubat:note": "grid outage",
        bizTransactionList: [{ type: "cert", bizTransaction: "https://example.com/incident/1.pdf" }],
        sensorElementList: [{ sensorReport: [{ type: "eubat:StateOfCharge", value: 1, uom: "P1" }] }] }),
      ev("2025-04-01T00:00:00.000Z", { type: "ObjectEvent", action: "OBSERVE", bizStep: "inspecting", epcList: [P], "eubat:incidentType": "DeepDischarge" }),
      ev("2025-05-01T00:00:00.000Z", { type: "ObjectEvent", action: "OBSERVE", bizStep: "inspecting", epcList: [P], "eubat:hasEventType": "WaterIngress", "eubat:hasIncidentSeverity": "Major" }),
      ev("2025-05-02T00:00:00.000Z", { type: "ObjectEvent", action: "OBSERVE", bizStep: "decommissioning", disposition: "inactive", epcList: [P] }),
      ev("2025-05-03T00:00:00.000Z", { type: "ObjectEvent", action: "OBSERVE", bizStep: "collecting", disposition: "damaged", epcList: [P] }),
      ev("2025-06-01T00:00:00.000Z", { type: "AssociationEvent", action: "DELETE", bizStep: "disassembling", parentID: P, childEPCs: [M1, M2] }),
      ev("2025-07-01T00:00:00.000Z", { type: "TransformationEvent", bizStep: "oec:BizStep-remanufacturing", inputEPCList: [M1], outputEPCList: [N] }),
      ev("2025-09-01T00:00:00.000Z", { type: "TransformationEvent", bizStep: "oec:BizStep-recovery", inputEPCList: [P, M2], outputQuantityList: [{ epcClass: LOT, quantity: 10, uom: "KGM" }] }),
    ],
  },
};

const evs = parseEpcisEvents([doc]);

// 1. roles
const f = foldItemEvents(evs, P);
check("roles: the pack has its association and transformation events", f.events.some((e) => e.role === "parent") && f.events.some((e) => e.role === "input"));
check("roles: measured values come from epcList events only", f.latest("eubat:StateOfCharge") === 1 && f.readings("eubat:InitialPackInternalResistance").length === 1);
check("roles: lastTimeIso is the recovery, where the pack is an input", f.lastTimeIso === "2025-09-01T00:00:00.000Z", String(f.lastTimeIso));

// 2. negative events
check("negative: three events collected", f.negativeEvents.length === 3, JSON.stringify(f.negativeEvents.map((x) => x.type)));
check("negative: CURIE, legacy incidentType and bare name all read as eubat: terms",
  JSON.stringify(f.negativeEvents.map((x) => x.type)) === JSON.stringify(["eubat:DeepDischarge", "eubat:DeepDischarge", "eubat:WaterIngress"]));
check("negative: severity from {@id} and from a bare name", f.negativeEvents[0].severity === "eubat:Moderate" && f.negativeEvents[2].severity === "eubat:Major");
check("negative: note and incident report kept", f.negativeEvents[0].note === "grid outage" && f.negativeEvents[0].reportUrls[0] === "https://example.com/incident/1.pdf");
check("negative: deep discharges counted", f.deepDischarge === 2, String(f.deepDischarge));

// 3. status
check("status: waste and archived after recovery", f.lifecycle.batteryStatus === "eubat:Waste" && f.lifecycle.passportStatus === "archived", JSON.stringify(f.lifecycle));
check("status: trail decommissioning -> collecting -> recovery", JSON.stringify(f.lifecycle.trail.map((t) => t.bizStep)) === JSON.stringify(["decommissioning", "collecting", "oec:BizStep-recovery"]));

// 4. links
check("links: the pack's successor is the battery remade from its module", JSON.stringify(f.lifecycle.successors.map((s) => s.epc)) === JSON.stringify([N]));
const fn = foldItemEvents(evs, N);
check("links: the remade battery names the pack as original, via the module", fn.lifecycle.originals.length === 1 && fn.lifecycle.originals[0].epc === P && fn.lifecycle.originals[0].via === M1, JSON.stringify(fn.lifecycle.originals));
check("links: the remade battery keeps its own status (nothing in its events changes it)", fn.lifecycle.batteryStatus === undefined && fn.lifecycle.passportStatus === undefined);

// 5. as of
const before = foldItemEvents(evs, P, { asOf: "2025-05-02" });
check("as-of: at decommissioning the passport is inactive, the battery not yet waste", before.lifecycle.passportStatus === "inactive" && before.lifecycle.batteryStatus === undefined, JSON.stringify(before.lifecycle));
check("as-of: no successor yet", before.lifecycle.successors.length === 0);
const early = foldItemEvents(evs, P, { asOf: "2025-02-01T00:00:00Z" });
check("as-of: a date-time cuts exactly", early.negativeEvents.length === 0 && early.lifecycle.trail.length === 0);

console.log(failed ? `\n${failed} check(s) failed` : "\nAll lifecycle checks passed.");
process.exit(failed ? 1 : 0);
