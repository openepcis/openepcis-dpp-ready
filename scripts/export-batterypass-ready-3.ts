/**
 * Export OpenEPCIS battery passports as BatteryPass-Ready 3.0.0 documents
 * (vendor/batterypass-ready/3.0.0, git.gefeg.com/bp/BatteryPassDataModel).
 *
 * BatteryPass-Ready 3.0.0 is rebuilt on the EU DPP Registry - Semantic Data Artefacts 1.0.0: the same
 * flat JSON, the same element names and code IRIs, with stricter requirement checks and three
 * optional EN 18223 header elements. So the document is the EU DPP Registry document of the
 * crosswalk profile eu-dpp (scripts/export-eu-dpp.ts) with the differences 3.0.0 makes:
 *
 *   - dppStatus: 3.0.0 admits active / inactive / archived / invalid / marked-for-deletion of the
 *     instance-status scheme; the Registry release 1.0.0 (its SKOS vocabulary, SHACL shapes and
 *     conformance examples) only validStatus / invalidStatus. The EN 18223 value of the passport
 *     (oec:passportStatus) is used here; the EU document keeps the Registry's value.
 *   - dppSchemaVersion, economicOperatorId, facilityId (EN 18223 header, optional in 3.0.0) from the
 *     passport.
 *
 * Checked against the 3.0.0 schemas of the battery's category: EV, LMT, or for industrial batteries
 * the registry minimum plus the stationary or other-industrial sub-category schema.
 *
 * Usage:
 *   tsx scripts/export-batterypass-ready-3.ts <passport.jsonld> [out.json]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { exportEuDppDoc } from "./export-eu-dpp.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const V3 = join(ROOT, "vendor/batterypass-ready/3.0.0/JSONSchemaFiles");
const INST = "https://repository.product-passport.ec.europa.eu/core/vocabs/instance-status#";
const EN18223_STATUS = new Set(["active", "inactive", "archived", "invalid"]);

type Obj = Record<string, any>;

export interface Ready3Export {
  docs: Obj[];
  /** Per document: the schemas it was checked against, required values missing, wrong forms. */
  findings: { schemas: string[]; missing: string[]; form: string[]; accepted: string[] }[];
}

/** Wrong forms a defect of the EU Registry release makes unavoidable (eu-dpp profile, structure.accepted). */
const ACCEPTED: { gap: number; re: RegExp }[] = (JSON.parse(readFileSync(join(ROOT, "extensions/common/interop/crosswalk/eu-dpp/profile.json"), "utf8"))
  .structure?.accepted ?? []).map((a: { gap: number; match: string }) => ({ gap: a.gap, re: new RegExp(a.match) }));

const ajv = new Ajv2020({ allErrors: true, strict: false });
(addFormats as unknown as (a: unknown) => void)(ajv);
const validators = new Map<string, ReturnType<typeof ajv.compile>>();
function validator(name: string) {
  if (!validators.has(name)) validators.set(name, ajv.compile(JSON.parse(readFileSync(join(V3, `${name}_3.0.0.json`), "utf8"))));
  return validators.get(name)!;
}

const nodes = (passport: Obj): Obj[] => (Array.isArray(passport["@graph"]) ? passport["@graph"] : [passport]);
const idOf = (v: unknown): string | undefined => (typeof v === "string" ? v : (v as Obj)?.["@id"] ?? (v as Obj)?.id);

/** The schemas 3.0.0 checks a document against. */
export function schemasFor(doc: Obj, passport: Obj): string[] {
  const specs: string[] = doc.contentSpecificationIds ?? [];
  if (specs.some((s) => s.includes("/subgroup/evb/"))) return ["EV"];
  if (specs.some((s) => s.includes("/subgroup/lmt/"))) return ["LMT"];
  const stationary = nodes(passport).some((n) => /StationaryBattery$/.test(idOf(n["schema:category"]) ?? ""));
  return ["Industrial_registry_minimum_requirements", stationary ? "Industrial_stationary_specific_requirements" : "Industrial_other_specific_requirements"];
}

function headerFrom(passport: Obj): Obj {
  const p = nodes(passport).find((n) => n["oec:passportStatus"] !== undefined || n["oec:granularityLevel"] !== undefined) ?? passport;
  const out: Obj = {};
  const status = String(p["oec:passportStatus"] ?? "").toLowerCase();
  if (EN18223_STATUS.has(status)) out.dppStatus = INST + status;
  out.dppSchemaVersion = "EN 18223:2026";
  const op = p["eubat:operatorIdentifier"] ?? p["eubat:manufacturerIdentifier"];
  if (op) out.economicOperatorId = /^https?:/.test(String(op)) ? String(op) : `https://id.gs1.org/417/${op}`;
  const fac = p["eubat:facilityIdentifier"];
  if (fac) out.facilityId = /^https?:/.test(String(fac)) ? String(fac) : `https://id.gs1.org/414/${fac}`;
  return out;
}

export async function exportBatteryPassReady3Doc(passport: Obj): Promise<Ready3Export> {
  const eu = await exportEuDppDoc(passport);
  const header = headerFrom(passport);
  const docs = eu.docs.map((d) => ({ ...d, ...header }));
  const findings = docs.map((doc) => {
    const schemas = schemasFor(doc, passport);
    const missing: string[] = [];
    const form: string[] = [];
    for (const name of schemas) {
      const v = validator(name);
      if (v(doc)) continue;
      for (const e of v.errors ?? []) {
        const where = e.instancePath || "/";
        const msg = `${name} ${where} ${e.keyword}: ${e.message}${e.params && "missingProperty" in e.params ? "" : ""}`;
        (e.keyword === "required" || e.keyword === "dependentRequired" ? missing : form).push(msg);
      }
    }
    const accepted = form.filter((m) => ACCEPTED.some((a) => a.re.test(m)));
    return { schemas, missing: [...new Set(missing)], form: [...new Set(form.filter((m) => !accepted.includes(m)))], accepted: [...new Set(accepted)] };
  });
  return { docs, findings };
}

if (process.argv[1]?.endsWith("export-batterypass-ready-3.ts")) {
  const [file, out] = process.argv.slice(2);
  if (!file) {
    console.error("usage: tsx scripts/export-batterypass-ready-3.ts <passport.jsonld> [out.json]");
    process.exit(64);
  }
  const { docs, findings } = await exportBatteryPassReady3Doc(JSON.parse(readFileSync(file, "utf8")));
  if (!docs.length) {
    console.error(`${file}: no battery passport the eu-dpp profile can lift: nothing to export`);
    process.exit(1);
  }
  const json = JSON.stringify(docs.length === 1 ? docs[0] : docs, null, 2) + "\n";
  if (out) writeFileSync(out, json);
  else process.stdout.write(json);
  findings.forEach((f, i) => {
    console.error(`${docs[i].uniqueProductIdentifier ?? `document ${i + 1}`} (${f.schemas.join(" + ")}): ${f.missing.length} required value(s) missing, ${f.form.length} wrong form(s)`);
    for (const m of f.missing) console.error(`  missing  ${m}`);
    for (const m of f.form) console.error(`  FORM     ${m}`);
    for (const m of f.accepted) console.error(`  accepted ${m} (EU Registry release defect, eu-dpp profile)`);
  });
  if (findings.some((f) => f.form.length)) process.exit(1);
}
