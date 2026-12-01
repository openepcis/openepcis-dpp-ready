/**
 * Call the live GEFEG BatteryPass-Ready validation API from the CLI.
 *
 * The web UI POSTs the uploaded passport to:
 *   POST /automation-console/api/ValidateJSON?tag=<TAG>&version=<V>&variant=""&language=EN
 * with an `Authorization: Bearer <token>` header (the logged-in Keycloak
 * session token). The static .json schemas mirrored under docs/reference are
 * lenient, but this server-side endpoint additionally enforces `required`
 * properties — so this is the authoritative conformance check.
 *
 * The bearer token is YOUR session credential. Provide it one of two ways:
 *   1. Directly:  BPASS_TOKEN=eyJ...
 *   2. Let the script fetch one from Keycloak with your login:
 *        BPASS_USER=you@example.com BPASS_PASSWORD=…
 *      (realm/client default to the GEFEG values; override with BPASS_REALM_URL
 *      and BPASS_CLIENT_ID if they change.) Measured 2026-11-12: the batterypass-ui client
 *      answers "Client not allowed for direct access grants", so in practice only 1. works.
 * Pass credentials via env, never on the command line.
 *
 * Usage:
 *   BPASS_TOKEN=eyJ... tsx scripts/validate-batterypass-live.ts <file.json> [tag] [version]
 *   BPASS_USER=… BPASS_PASSWORD=… tsx scripts/validate-batterypass-live.ts <file.json> [tag] [version]
 *
 * Defaults: the 2.0.1 schema for the document's batteryCategoryValue, taken from the schemaBy
 * table of the crosswalk profile (extensions/common/interop/crosswalk/batterypass/profile.json),
 * e.g. tag=Stationary_Industrial_Above_2kWh_2.0.1; the server files 2.0.1 schemas under
 * version "Guide". Pass tag and version to override (the Feb 2027 subsets are <Category>_Feb27_2.0.1).
 *
 * 3.0.0 documents (the flat EU DPP Registry shape, scripts/export-batterypass-ready-3.ts) are
 * recognised and checked against EV / LMT or the industrial minimum + sub-category schema
 * (BPASS_V3_SUBCATEGORY=stationary|other, default stationary; BPASS_V3_VERSION for the server's label).
 *
 * Which schemas (tag, version) the server offers: --list (GET /Schemas).
 *
 * The same 2.0.1 schemas are validated offline, with no login, by `pnpm run validate:target` and by
 * the OpenEPCIS GITB validator (types x.bpr-2.0.1.*); this script is the comparison with GEFEG.
 */

import { readFileSync } from "fs";

const BASE = "https://batterypass-ready.gefeg.com/automation-console/api/ValidateJSON";
const REALM_URL =
  process.env.BPASS_REALM_URL ??
  "https://batterypass-ready.gefeg.com/auth/realms/batterypass";
const CLIENT_ID = process.env.BPASS_CLIENT_ID ?? "batterypass-ui";

/**
 * Resource-Owner-Password-Credentials grant against the GEFEG Keycloak realm.
 * Returns the access_token. Throws with the server detail on failure (e.g. the
 * public client may not have direct-access-grants enabled, in which case fall
 * back to BPASS_TOKEN copied from DevTools).
 */
async function fetchToken(user: string, password: string): Promise<string> {
  const tokenUrl = `${REALM_URL}/protocol/openid-connect/token`;
  const form = new URLSearchParams({
    grant_type: "password",
    client_id: CLIENT_ID,
    username: user,
    password,
    scope: "openid",
  });
  const res = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(
      `Keycloak token request failed: HTTP ${res.status} ${res.statusText} — ${text.slice(0, 400)}\n` +
        `If this says the grant is not allowed, set BPASS_TOKEN from DevTools instead.`
    );
  }
  const json = JSON.parse(text) as { access_token?: string };
  if (!json.access_token) throw new Error(`No access_token in Keycloak response: ${text.slice(0, 400)}`);
  return json.access_token;
}

/**
 * Authorization-Code + PKCE token exchange. The `batterypass-ui` public client
 * only allows this flow (direct password grants are disabled), so the `code`
 * must first be obtained by hitting the authorize endpoint in an
 * already-authenticated browser session (see scripts/get-batterypass-code.* or
 * the README). Supply the resulting code + the matching verifier here.
 */
async function fetchTokenByCode(code: string, verifier: string, redirectUri: string): Promise<string> {
  const tokenUrl = `${REALM_URL}/protocol/openid-connect/token`;
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: CLIENT_ID,
    code,
    code_verifier: verifier,
    redirect_uri: redirectUri,
  });
  const res = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Keycloak code exchange failed: HTTP ${res.status} ${res.statusText} — ${text.slice(0, 400)}`);
  }
  const json = JSON.parse(text) as { access_token?: string };
  if (!json.access_token) throw new Error(`No access_token in Keycloak response: ${text.slice(0, 400)}`);
  return json.access_token;
}

async function resolveToken(): Promise<string> {
  if (process.env.BPASS_TOKEN) return process.env.BPASS_TOKEN;
  if (process.env.BPASS_CODE && process.env.BPASS_VERIFIER) {
    const redirectUri = process.env.BPASS_REDIRECT_URI ?? "https://batterypass-ready.gefeg.com/#/battery-validation";
    console.error("Exchanging authorization code for token…");
    return fetchTokenByCode(process.env.BPASS_CODE, process.env.BPASS_VERIFIER, redirectUri);
  }
  const user = process.env.BPASS_USER;
  const password = process.env.BPASS_PASSWORD;
  if (user && password) {
    console.error(`Fetching token from Keycloak (${REALM_URL}, client ${CLIENT_ID})…`);
    return fetchToken(user, password);
  }
  throw new Error(
    "Provide BPASS_TOKEN, or BPASS_CODE + BPASS_VERIFIER (PKCE), or BPASS_USER + BPASS_PASSWORD."
  );
}

async function listSchemas(): Promise<void> {
  const token = await resolveToken();
  const res = await fetch(BASE.replace(/ValidateJSON$/, "Schemas"), { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
  console.log(`HTTP ${res.status} ${res.statusText}`);
  console.log((await res.text()).slice(0, 8000));
}

/**
 * The GEFEG tags for a 3.0.0 document (flat, EU DPP Registry shape): EV / LMT, or for an industrial
 * battery the registry minimum plus the sub-category schema. The sub-category is not in the document
 * (the Registry knows only "industrial"); BPASS_V3_SUBCATEGORY=stationary|other picks it, default
 * stationary.
 */
function tagsForV3(doc: any): string[] | undefined {
  const specs: string[] = Array.isArray(doc?.contentSpecificationIds) ? doc.contentSpecificationIds : [];
  if (!specs.length || doc.batteryPassportData) return undefined;
  if (specs.some((x) => x.includes("/subgroup/evb/"))) return ["EV_3.0.0"];
  if (specs.some((x) => x.includes("/subgroup/lmt/"))) return ["LMT_3.0.0"];
  const sub = (process.env.BPASS_V3_SUBCATEGORY ?? "stationary") === "other" ? "other" : "stationary";
  return ["Industrial_registry_minimum_requirements_3.0.0", `Industrial_${sub}_specific_requirements_3.0.0`];
}

/** The GEFEG tag for a 2.0.1 document: the schema file the crosswalk profile picks for its category. */
function tagFor(doc: any): string | undefined {
  const profile = JSON.parse(readFileSync(new URL("../extensions/common/interop/crosswalk/batterypass/profile.json", import.meta.url), "utf-8"));
  const by = findKey(profile, "schemaBy");
  const category = by?.path.split(".").reduce((o: any, k: string) => o?.[k], doc);
  const file: string | undefined = typeof category === "string" ? by.files[category] : undefined;
  return file?.replace(/.*\//, "").replace(/\.json$/, "");
}

function findKey(o: any, key: string): any {
  if (!o || typeof o !== "object") return undefined;
  if (key in o) return o[key];
  for (const v of Object.values(o)) {
    const r = findKey(v, key);
    if (r !== undefined) return r;
  }
  return undefined;
}

async function main() {
  if (process.argv[2] === "--list") return listSchemas();
  const [file, tagArg, versionArg] = process.argv.slice(2);
  if (!file) {
    console.error("usage: (BPASS_TOKEN=… | BPASS_USER=… BPASS_PASSWORD=…) tsx scripts/validate-batterypass-live.ts <file.json> [tag] [version]");
    process.exit(2);
  }
  const body = readFileSync(file, "utf-8");
  const doc = JSON.parse(body);
  const v3 = tagsForV3(doc);
  // the server files 2.0.1 schemas under version "Guide"; the 3.0.0 label is read from --list
  const version = versionArg ?? (v3 ? process.env.BPASS_V3_VERSION ?? "3.0.0" : "Guide");
  const tags = tagArg ? [tagArg] : v3 ?? [tagFor(doc)].filter((t): t is string => !!t);
  if (!tags.length) {
    console.error("no schema for this document; pass the tag explicitly (see --list)");
    process.exit(2);
  }
  const token = await resolveToken();
  let failed = false;
  for (const tag of tags) {
    console.error(`tag=${tag} version=${version}`);
    failed = (await validateOne(body, tag, version, token)) || failed;
  }
  if (failed) process.exit(1);
}

/** POST one document against one GEFEG schema; true when the validator reports errors. */
async function validateOne(body: string, tag: string, version: string, token: string): Promise<boolean> {
  const url = `${BASE}?tag=${encodeURIComponent(tag)}&version=${encodeURIComponent(version)}&variant=${encodeURIComponent('""')}&language=EN`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      // The endpoint rejects application/json (415); it expects the passport as
      // a plain-text body.
      "Content-Type": "text/plain;charset=UTF-8",
      Accept: "*/*",
    },
    body,
  });

  const text = await res.text();
  console.log(`POST ${url}`);
  console.log(`HTTP ${res.status} ${res.statusText}`);
  if (res.status === 401 || res.status === 403) {
    console.error("Unauthorized — the bearer token is missing/expired. Refresh it from DevTools and retry.");
    process.exit(1);
  }

  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    console.log(text.slice(0, 4000));
    return res.status >= 400;
  }

  // The response carries a GEFEG validation protocol as an XML string.
  const xml: string | undefined = parsed.validationLogXml ?? parsed.ValidationLogXml;
  if (typeof xml === "string") {
    const errors = [...xml.matchAll(/<Error\b[^>]*>([\s\S]*?)<\/Error>/g)].map((m) => {
      const block = m[1];
      const msg = (block.match(/<Message>([\s\S]*?)<\/Message>/)?.[1] ?? "").trim();
      const xpath = (block.match(/<XPath>([\s\S]*?)<\/XPath>/)?.[1] ?? "").trim();
      const level = (block.match(/<ErrorLevel>([\s\S]*?)<\/ErrorLevel>/)?.[1] ?? "").trim();
      return { msg: decodeEntities(msg), xpath, level };
    });
    if (!errors.length) {
      console.log(`\n✅ VALID (${tag}) — no errors reported by the GEFEG validator.`);
      return false;
    }
    console.log(`\n❌ ${errors.length} error(s) from the GEFEG validator:`);
    for (const e of errors) {
      console.log(`  [${e.level}] ${e.xpath}`);
      console.log(`        ${e.msg}`);
    }
    return true;
  }

  console.log("Unrecognised response shape:");
  console.log(JSON.stringify(parsed, null, 2).slice(0, 4000));
  return true;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
