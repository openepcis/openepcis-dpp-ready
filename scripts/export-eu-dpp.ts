/**
 * Export OpenEPCIS passports as EU DPP Registry documents (DPP Registry - Semantic Data Artefacts
 * 1.0.0, vendor/eu-dpp/1.0.0), through the crosswalk profile `eu-dpp`
 * (extensions/common/interop/crosswalk/eu-dpp): lift, then the Registry JSON per passport, checked
 * against the Commission's JSON Schemas and SHACL shapes for the content specifications the
 * passport declares.
 *
 * Until now the Registry JSON was only written by the crosswalk test harness (check-crosswalk.ts,
 * lifted.eu-dpp.json); this makes it available for any passport, e.g. one reconstructed from its
 * EPCIS events (scripts/reconstruct-batterypass-ready.ts --eu-dpp).
 *
 * Findings: "missing" is a required value the passport does not have (its content); "form" is a
 * wrong datatype, code, pattern or key (the converter's responsibility) and fails the export.
 *
 * Usage:
 *   tsx scripts/export-eu-dpp.ts <passport.jsonld> [out.json]
 */
import { writeFileSync } from "node:fs";
import { convert, jsonldToQuads, loadBackground, loadInput, loadProfile } from "./lib/crosswalk.ts";
import { jsonSchemaFindings, targetShapeFindings, toTheirJson } from "./lib/crosswalk-target.ts";

export interface EuDppExport {
  docs: Record<string, unknown>[];
  /** Per document: JSON Schema findings, plus the SHACL findings of the lifted graph. */
  findings: { missing: string[]; form: string[] }[];
}

export async function exportEuDpp(file: string): Promise<EuDppExport> {
  return exportQuads(await loadInput(file));
}

export async function exportEuDppDoc(doc: unknown): Promise<EuDppExport> {
  return exportQuads(await jsonldToQuads(doc));
}

async function exportQuads(quads: Awaited<ReturnType<typeof loadInput>>): Promise<EuDppExport> {
  const p = loadProfile("eu-dpp");
  await loadBackground(p);
  const lifted = convert(p, "lift", quads);
  const docs = await toTheirJson(p, lifted.quads);
  const shapes = await targetShapeFindings(p, lifted.quads);
  return {
    docs,
    findings: docs.map((d) => {
      const s = jsonSchemaFindings(p, d);
      return { missing: [...s.missing, ...shapes.missing.map((m) => `SHACL ${m}`)], form: [...s.form, ...shapes.form.map((m) => `SHACL ${m}`)] };
    }),
  };
}

export function reportFindings(docs: Record<string, unknown>[], findings: EuDppExport["findings"]): void {
  findings.forEach((f, i) => {
    const id = docs[i]?.uniqueProductIdentifier ?? docs[i]?.digitalProductPassportId ?? `document ${i + 1}`;
    console.error(`${id}: ${f.missing.length} required value(s) missing, ${f.form.length} wrong form(s)`);
    for (const m of f.missing) console.error(`  missing  ${m}`);
    for (const m of f.form) console.error(`  FORM     ${m}`);
  });
}

if (process.argv[1]?.endsWith("export-eu-dpp.ts")) {
  const [file, out] = process.argv.slice(2);
  if (!file) {
    console.error("usage: tsx scripts/export-eu-dpp.ts <passport.jsonld> [out.json]");
    process.exit(64);
  }
  const { docs, findings } = await exportEuDpp(file);
  if (!docs.length) {
    console.error(`${file}: no passport the eu-dpp profile can lift: nothing to export`);
    process.exit(1);
  }
  const json = JSON.stringify(docs.length === 1 ? docs[0] : docs, null, 2) + "\n";
  if (out) writeFileSync(out, json);
  else process.stdout.write(json);
  reportFindings(docs, findings);
  if (findings.some((f) => f.form.length)) process.exit(1);
}
