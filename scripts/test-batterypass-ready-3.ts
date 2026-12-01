/**
 * BatteryPass-Ready 3.0.0 (vendor/batterypass-ready/3.0.0): the reconstructed Amperia StaxWall item
 * passport (the eu-dpp crosswalk case amperia-stationary-item, model + batch + item layers and its
 * EPCIS lifecycle) exports with no wrong form against the industrial minimum and the stationary
 * sub-category schema, and carries the 3.0.0 header values.
 *
 * Run: tsx scripts/test-batterypass-ready-3.ts (part of pnpm test)
 */
import { readFileSync } from "node:fs";
import { exportBatteryPassReady3Doc } from "./export-batterypass-ready-3.ts";

const passport = JSON.parse(readFileSync("extensions/common/interop/crosswalk/eu-dpp/tests/amperia-stationary-item/ours.jsonld", "utf8"));
const { docs, findings } = await exportBatteryPassReady3Doc(passport);
let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : "  " + detail}`);
  if (!ok) failed++;
};
check("one document", docs.length === 1, String(docs.length));
const f = findings[0];
check("checked against the industrial minimum + stationary schema",
  JSON.stringify(f.schemas) === JSON.stringify(["Industrial_registry_minimum_requirements", "Industrial_stationary_specific_requirements"]), JSON.stringify(f.schemas));
check("no wrong form", f.form.length === 0, f.form.join("; "));
check("dppStatus in the 3.0.0 values", /instance-status#(active|inactive|archived|invalid)$/.test(String(docs[0].dppStatus)), String(docs[0].dppStatus));
check("EN 18223 header elements", docs[0].dppSchemaVersion === "EN 18223:2026" && typeof docs[0].economicOperatorId === "string");
console.log(`  (${f.missing.length} required value(s) the example passport does not state: ${f.missing.map((m) => m.replace(/.*property '([^']+)'.*/, "$1")).join(", ")})`);
console.log(failed ? `\n${failed} check(s) failed` : "\nBatteryPass-Ready 3.0.0 export checks passed.");
process.exit(failed ? 1 : 0);
