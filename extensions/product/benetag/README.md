# BeneTag Carrier Authentication Extension

**Namespace:** `https://ref.openepcis.org/extensions/product/benetag/`
**Prefix:** `benetag`
**Status:** Preview
**Scope:** product extension of BeneTag by benelog. It implements no regulation and replaces the former `https://ref.openepcis.org/extensions/common/carrier/` without an alias.

BeneTag is benelog's freely available approach (Apache-2.0) to bind NFC data carriers to GS1
identifiers on the GS1 Digital Link, publish their verification keys as sealed EPCIS extension
fields and record each verified tap as an EPCIS 2.0 event. It is not a GS1 standard.

Terms for binding a physical data carrier to a GS1 identifier (any GS1 key, see below) through
EPCIS events, publishing the carrier's authentication keys to authorised parties, recording each
tap and answering it. Verified today: NTAG 424 DNA Secure Unique NFC (SUN, NXP AN12196). Other NFC
chips reach the level their silicon allows ([Security levels](#security-levels)); RAIN RFID
(ISO/IEC 29167) and signed QR are reserved through the same profile and status terms.

Declare it in EPCIS captures:

```
GS1-Extensions: benetag=https://ref.openepcis.org/extensions/product/benetag/
```

## Why

With SUN the truth sits at the verifier, not in the tag. Whoever holds the keys and controls
resolution decides what a tap means. Publishing the keys as sealed fields of EPCIS events lets
an authorised party pull them with an ordinary EPCIS query and verify on its own, and lets the
resolver answer three questions in one call: is the item physically genuine (SUN), may the
sender speak for the GTIN (licence credential chain), is the history plausible (EPCIS).

## Identifiers

A carrier can be bound to any GS1 key the GS1 Digital Link resolver resolves. The identifier is
always the canonical GS1 Digital Link `https://id.gs1.org/<ai>/<key>[/<qualifier>/<value>]`: key
values in the AI's format (a GTIN padded to 14 digits), every character outside the RFC 3986
unreserved set percent-encoded in upper case, qualifiers in GS1 Digital Link order, only the
qualifiers that make up the identity (an SGTIN is GTIN + serial: lot and CPV are dropped; an LGTIN
is GTIN + lot).

| Key | AI | Kind | In EPCIS events | Binding |
|---|---|---|---|---|
| SGTIN | 01 + 21 | instance | `epcList` | single |
| LGTIN | 01 + 10 | class | `quantityList[].epcClass` | multiple |
| GTIN | 01 | class | `quantityList[].epcClass` | multiple |
| ITIP | 8006 (+ 21 / + 10) | instance with serial, class without | `epcList` / `quantityList[].epcClass` | single / multiple |
| SSCC | 00 | instance | `epcList` | single |
| GLN with extension | 414 + 254 | instance (a sub-location) | `epcList` | single |
| GLN | 414 | place | `epcList` | multiple |
| Party GLN | 417 | party | `epcList` | multiple |
| GRAI | 8003 | instance with serial, asset type without | `epcList` / `quantityList[].epcClass` | single / multiple |
| GIAI | 8004 | instance | `epcList` | single |
| GDTI | 253 | instance with serial, document type without | `epcList` / `quantityList[].epcClass` | single / multiple |
| GINC | 401 | instance (a consignment) | `epcList` | single |
| GSIN | 402 | instance (a shipment) | `epcList` | single |
| GCN | 255 | instance with serial, coupon type without | `epcList` / `quantityList[].epcClass` | single / multiple |
| CPID | 8010 (+ 8011) | instance with serial, class without | `epcList` / `quantityList[].epcClass` | single / multiple |
| GMN | 8013 | class (a model) | `quantityList[].epcClass` | multiple |

GSRN (8017, 8018) is excluded by design: it identifies a person, and a carrier that proves
possession of a person is not what this extension is for.

**Placement.** What EPCIS treats as an EPC (every instance, and GLN / party GLN, which have EPC
schemes) stands in `epcList`; a class stands in `quantityList` as `epcClass`, with `epcList` empty.
That holds for every event of the lifecycle, the tap record included, and a verifier looks the key
record up with `MATCH_anyEPC` or `MATCH_anyEPCClass` accordingly.

**Binding** (`benetag:BindingMode`). An instance (`single`) has one carrier at a time: the youngest
encoding event wins, and re-labelling replaces the tag. A class or a place (`multiple`) binds every
encoded carrier: many labels of one lot, many tags at one site; each encoding event adds a chip UID,
and a tap is accepted from any of them.

**Diversification** (`benetag:diversification`, values `benetag:Diversification`). `identifier`:
the per-carrier keys derive from the canonical identifier
(`CMAC(master, 0x01 || usage || SHA-256(identifier)[0..30))`, AN10922), so an owner can reserve
identifiers with keys before any tag exists; `uid`: from the chip UID (AN10922 classic); `sgtin`:
the pre-0.10.0 spelling of `identifier`, still read in stored key records, never written. With
`multiple` binding every carrier of the class shares the keys of its identifier, and the chip UID
bound at encoding tells them apart.

**URL template.** `benetag:urlTemplate` writes the identifier's canonical path as `{id}`
(`https://id.epc.is/{id}?picc={picc}&cmac={cmac}` gives `https://id.epc.is/8004/40681941000001?...`).
For a GTIN-based key `{gtin}` and, with a serial, `{serial}` may spell the path out.

## Event lifecycle

Each step is an ordinary EPCIS 2.0 event with CBV business steps and dispositions; BeneTag adds
only extension fields. The role an event plays for a carrier has a class of its own
(`benetag:KeyRecord`, `benetag:Binding`, `benetag:PossessionProof`), so the fields can carry a
domain without claiming that the event is anything but an EPCIS event.

### The identifier

| Step | Event | bizStep / disposition | Carries |
|---|---|---|---|
| reserving | ObjectEvent ADD (owner of the key: brand owner, asset owner, ...) | `reserving` / `reserved` | `benetag:keyRef`, `benetag:authProfile`, sealed `benetag:sdmMetaReadKey`, `benetag:sdmFileReadKey`; source `owning_party`, destination the labeller as `possessing_party` |
| encoding | TransactionEvent ADD (labeller) | `encoding` / `encoded`; bizTransaction `prodorder` (the labeller's own order, one URI per run) | `benetag:uid`, `benetag:carrierType`, optionally `benetag:deviceID` |
| commissioning | ObjectEvent ADD (manufacturer) | `commissioning` / `active` | nothing carrier-specific |
| inspecting | ObjectEvent OBSERVE (verifier): the [tap record](#tap-record) | `inspecting` / `conformant` or `non_conformant` | `benetag:authStatus`, `benetag:readCounter`, `benetag:keyRef`, `benetag:uid` when the PICC data decrypts, where known `benetag:securityLevel`, `benetag:tamperStatus` |

CBV 2.0 defines `reserving` / `reserved` for identifiers provided for use by another party, and
`encoding` / `encoded` for writing an identifier to a tag not yet associated with an object.

A verifier takes the youngest event carrying `benetag:sdmFileReadKey` and, for an instance, the
youngest carrying `benetag:uid` (for a class or a place: every one), whatever their bizStep.
Re-keying is a new reserving-style event.

### The tag itself

The tag can be tracked as an asset of its own: a GIAI under the labeller's GS1 Company Prefix with
the chip UID as individual asset reference (`https://id.gs1.org/8004/<prefix><UID>`).

| Step | Event | bizStep / disposition | Carries |
|---|---|---|---|
| tag commissioning | ObjectEvent ADD on the tag's GIAI | `commissioning` / `active` | `benetag:uid`, `benetag:carrierType` |
| tag association | AssociationEvent ADD / DELETE, item as `parentID`, tag in `childEPCs` (instance-level item); ObjectEvent OBSERVE on the class for a class-level item | `installing` / `removing` | `benetag:uid`, `benetag:tag` |
| tag retired | ObjectEvent DELETE on the tag's GIAI | `destroying` / `destroyed` (fully rendered non-usable) or `decommissioning` / `inactive` (may be reintroduced) | `benetag:uid` |

Every lifecycle event may name the device that acted in `benetag:deviceID` (a GIAI). When the
device also measured something, the same GIAI is the `deviceID` of the event's `sensorMetadata`;
EPCIS 2.0 requires a sensor report per sensor element, so a device that only acted has no place
there.

## Tap record

A tap is recorded as an EPCIS ObjectEvent OBSERVE with bizStep `inspecting`. Its disposition is
`conformant` for `verified` and `non_conformant` for every other recorded status: **the disposition
describes the read, not the item**. Whether the item is recalled, sold or stolen comes from its own
events; an opened seal is reported in `benetag:tamperStatus`, never as a disposition of the tap.

The eventID of a verified tap is deterministic: `urn:uuid:` + UUIDv5 of
`<identifier>|<readCounter>` under the namespace UUID `5a6c0b2e-3f0d-5e4a-9c1b-7d2e8f4a6b3c`, so a
counter can be recorded only once however often the answer is repeated. Other statuses get a
random UUIDv4.

**One tag, all its events.** When the PICC data decrypts, the tap record names the chip in
`benetag:uid`, as the encoding, installing and removing events do. A standard EPCIS 2.0 query
then returns the whole history of one physical tag:

```
GET /events?EQ_benetag:uid=04DE5F1EACC040
GS1-Extensions: benetag=https://ref.openepcis.org/extensions/product/benetag/
```

The UID is Restricted: it stays in the owner's events and never appears in a public tap answer,
where it would make the tag trackable, which is what SUN's encrypted PICC data prevents.

**Owner attribution.** A tap record belongs only to the product owner: it is captured into the
data of the master-data owner of the GTIN (for a GTIN-based key) or, without one, of the party
whose stamped GS1 Company Prefix is the longest prefix of the key. That is the owner a resolver
already answers for (`gs1:brandOwner`, CBV `owning_party`); a key record of another party never
judges the tap. The capturing identity (EPCIS `userID`) is the platform's verifier, not the
person who tapped: a scanner is anonymous unless it binds the tap to its account
([possession proof](#business-steps-resting-on-a-tap)).

## Business steps resting on a tap

A party that holds the item can rest a business event on a verified tap: `benetag:tapId` names the
tap record, `benetag:boundAt` when tap and account were paired, `benetag:accountRef` the account
pseudonymously (`sha256:<lower-case hex>` of `<issuer>|<subject>` of the identity provider; never a
name or an e-mail address). When the account has a GS1 Company Prefix, the event also names the
party (`https://id.gs1.org/417/<gln>`) in the source or destination list and its place as
`readPoint` (`https://id.gs1.org/414/<gln>`).

| Action | bizStep | disposition | Party list, type | Needs |
|---|---|---|---|---|
| REGISTER | `accepting` | (none) | destination, `owning_party` | a verified tap |
| REPORT | `inspecting` | `non_conformant` | source, `possessing_party` | a verified tap |
| RECEIVE | `receiving` | `in_progress` | destination, `possessing_party` | repairer role and a GS1 Company Prefix |
| REPAIR | `repairing` | `in_progress` | source, `possessing_party` | repairer role and a GS1 Company Prefix |
| FINISH | `inspecting` | `conformant` | source, `possessing_party` | repairer role and a GS1 Company Prefix |
| SHIP | `shipping` | `in_transit` | source, `possessing_party` | repairer role and a GS1 Company Prefix |

Each is one ObjectEvent OBSERVE naming the held item, placed like the tap record (`epcList` for an
instance, `quantityList` for a class).

## Sealed key fields

```
enc:a256gcm:<kid>:<base64url(nonce || ciphertext || tag)>
```

AES-256-GCM under the wrapping key that `benetag:keyRef` names; the canonical identifier
(`https://id.gs1.org/01/<gtin14>/21/<serial>`, `https://id.gs1.org/8004/<giai>`, ...) is the
associated data, so a ciphertext copied onto another identifier's event does not decrypt.
Document-level security decides who sees the event; the wrapping key decides who can use it.

## Value vocabularies

Every value list is a set of SKOS concepts (`rdfs:subClassOf skos:Concept`, `owl:oneOf`), and the
`skos:notation` of a concept is the wire value. The properties that carry them stay string-valued:
events and verdicts carry the bare notation (`"benetag:authStatus": "verified"`), and no context
maps it to an IRI.

| Scheme | Property | Values (`skos:notation`) |
|---|---|---|
| `benetag:AuthStatus` | `benetag:authStatus` | `verified`, `unknown_carrier`, `picc_invalid`, `mac_invalid`, `uid_mismatch`, `replay`, `verification_unavailable` (answer only) |
| `benetag:AuthScheme` | `benetag:scheme` | `ntag424-sdm`; reserved `ntag22x-sun`, `icode-dna-tam1`, `originality-signature`, `ndef-link`, `rain-iso29167`, `qr-signed` |
| `benetag:MacInput` | `benetag:macInput` | `none`, `enc_file_data` |
| `benetag:Diversification` | `benetag:diversification` | `identifier`, `uid`, deprecated `sgtin` |
| `benetag:SecurityLevel` | `benetag:securityLevel` | `linked`, `genuine_chip`, `dynamic_mac` |
| `benetag:TamperState` | `benetag:tamperStatus` | `closed`, `open`, `opened_and_closed`, `invalid`, `not_enabled` |
| `benetag:BindingMode` | (derived from the key) | `single`, `multiple` |
| `benetag:CarrierKind` | token claim `carrier_kind` | `tap`, `bound` |

### Scan verdicts

| `benetag:authStatus` | Meaning | Tap disposition |
|---|---|---|
| `verified` | PICC data decrypted, MAC matched, read counter advanced | `conformant` |
| `unknown_carrier` | no key record for the identifier | `non_conformant` |
| `picc_invalid` | PICC data did not decrypt (wrong key, foreign tag, malformed URL) | `non_conformant` |
| `mac_invalid` | PICC data fine, MAC wrong (wrong key, tampered URL) | `non_conformant` |
| `uid_mismatch` | the chip UID differs from the UID bound at encoding | `non_conformant` |
| `replay` | cryptographically fine, counter did not advance (copied URL) | `non_conformant` |
| `verification_unavailable` | the verifier could not judge the tap | none: never recorded, only answered |

### Security levels

| Level | Display | What a tap proves |
|---|---|---|
| `linked` | verlinkt | nothing about the tag: a static GS1 Digital Link, copyable |
| `genuine_chip` | echter Chip | the manufacturer's originality signature over the UID is valid and the UID is the one registered at encoding; static, so it can be emulated (an app reads the signature, a browser cannot) |
| `dynamic_mac` | verifiziert | a MAC new on every tap, over UID and counter, checked by the platform |

### Tamper status

A tamper loop (NTAG 424 DNA TagTamper, NTAG 22x DNA StatusDetect) reports its state inside the MAC
of the tap. `closed` (424 DNA TT status `CC`), `open` (`OO`), `opened_and_closed` (`OC`: the
permanent status remembers the opening), `not_enabled` (`II`), `invalid` (expected but unreadable
or not covered by the MAC). It is carried only in `benetag:tamperStatus`; the tap's disposition
stays the verdict of the read.

### Chip models

`benetag:ChipModel` individuals, with `skos:notation` the chip id of the BeneTag app and
`skos:altLabel` the designation a stored `benetag:carrierType` carries (`NTAG424DNA`).

| Chip | `benetag:nfcForumType` | `benetag:tamperSupport` | `benetag:reachableSecurityLevel` |
|---|---|---|---|
| NTAG213 / 215 / 216 | type2 | none | genuine_chip |
| MIFARE Ultralight EV1 (MF0UL11, MF0UL21) | type2 | none | genuine_chip |
| NTAG 223 DNA, NTAG 224 DNA | type2 | none | dynamic_mac (`ntag22x-sun`) |
| NTAG 223 DNA StatusDetect, NTAG 224 DNA StatusDetect | type2 | in_mac | dynamic_mac (`ntag22x-sun`) |
| NTAG 424 DNA | type4 | none | dynamic_mac (`ntag424-sdm`) |
| NTAG 424 DNA TagTamper | type4 | in_mac | dynamic_mac (`ntag424-sdm`) |
| ICODE SLI, ICODE SLIX | type5 | none | linked |
| ICODE SLIX2 | type5 | none | genuine_chip |
| ICODE DNA | type5 | none | dynamic_mac (`icode-dna-tam1`)¹ |
| ST25TV02KC / ST25TV512C | type5 | unsigned (the -T variant) | linked² |
| ST25TV02K / ST25TV512 | type5 | none | linked² |

¹ Through a challenge-response the platform issues and checks via the app; there is no MAC in the
URL. The BeneTag app treats ICODE DNA as `genuine_chip` today, until the challenge-response is
implemented. ² The TruST25 signature would lift these to `genuine_chip` once its specification is
in hand.

## Answering a tap

A SUN verifier answers on the request that carries the SUN parameters. What it answers is fixed by
the profiles below; a service announces what it implements as a `dcat:DataService` with
`dcterms:conformsTo` the profile:

```turtle
<https://id.example.com/> a dcat:DataService ;
    dcat:endpointURL <https://id.example.com/> ;
    dcterms:conformsTo benetag:SunVerifierProfile , benetag:LinkContextProfile ,
        benetag:TapVerdictProfile , benetag:AnnotatedLinksetProfile .
```

| Profile (`prof:Profile`) | What it fixes |
|---|---|
| `benetag:SunVerifierProfile` | the HTTP headers and query-string handling of a SUN verifier |
| `benetag:LinkContextProfile` | the link contexts a resolver selects links by after a tap |
| `benetag:PossessionTokenProfile` | the claims of the tap token and the bound token |
| `benetag:TapVerdictProfile` | the JSON-LD verdict resource |
| `benetag:AnnotatedLinksetProfile` | the linkset with a `profile` target attribute, on request only |

`benetag:SunVerifierProfile`, `benetag:PossessionTokenProfile` and `benetag:TapVerdictProfile` are
also `benetag:ServiceProfile`s, profiles a link target can conform to. `gs1:verificationService`
is not reused for a SUN verifier: GS1 binds that link type to GS1 Lightweight Messaging.

### HTTP headers

Three response headers, RFC 9651 Structured Fields, without an `X-` prefix (RFC 6648):

| Header | Type | Present |
|---|---|---|
| `Carrier-Auth-Status` | sf-token, a `benetag:AuthStatus` notation | on every answer to a SUN scan the verifier took up, `verification_unavailable` included |
| `Carrier-Read-Counter` | sf-integer | when the PICC data was readable: `verified`, `replay`, `uid_mismatch` |
| `Carrier-Tap-Token` | sf-string, a compact JWS (RFC 7515) | only for `verified` with HTTP 200 |

Further information travels as parameters of `Carrier-Auth-Status`, so a receiver that knows only
the token keeps working: `level` (a `benetag:SecurityLevel` notation) and `tamper` (a
`benetag:TamperState` notation) are defined; a receiver ignores parameters it does not know. An
absent `Carrier-Auth-Status` means the request was no SUN scan or was not judged (for instance a
foreign GTIN asked on a customer domain, judged by nobody's keys). Every answer to a SUN scan
carries `Cache-Control: no-store`: the input is single-use and the answer must never be replayed
by a cache.

```http
HTTP/1.1 302 Found
Location: https://brand.example/owner
Cache-Control: no-store
Carrier-Auth-Status: verified;level=dynamic_mac;tamper=closed
Carrier-Read-Counter: 61
Link: <(tap resource)>; rel="https://ref.openepcis.org/extensions/product/benetag/tapVerdict"; type="application/ld+json"
```

On a redirect the tap token, when issued, travels in the fragment of the target URI, never in its
query, so it reaches neither a log nor a `Referer`.

### Link contexts

After a judged tap a resolver selects links by two link contexts (GS1 Digital Link link attribute
`context`):

- `auth:<notation>`, the verdict (`auth:verified`, `auth:replay`, ...);
- `state:<disposition>`, the bare CBV disposition of the item's youngest event other than a tap
  record (`state:retail_sold`, `state:recalled`, ...).

Selection order: a link carrying both `{auth, state}`, then `{auth}` alone, then the context the
request named with `?context=`. A carrier context is earned by the tap and **never honoured from
the request**: `?context=auth:verified` earns nothing, and a default link made for verified taps is
no default for anyone else. A resolver declares the contexts it uses in its resolver description
file (GS1-Conformant Resolver Standard, section 2.5.6). This lets a linkset send a verified owner
to the owner experience, a replayed URL to a clone warning and a recalled item to the recall page,
all through standard link attributes.

### Token claims

A verified tap can become an access token (OpenID Connect, issued by the identity provider at the
resolver's request, single-use per tap id). Two kinds, told apart by the claim `carrier_kind`
(`benetag:CarrierKind`):

| | Tap token | Bound token |
|---|---|---|
| `carrier_kind` | `tap` | `bound` |
| Subject | a transient possessor (no user record) | the signed-in account |
| Life | short (minutes; 300 s by default) | 900 s by default |
| Issued | to the resolver, for a verified tap | when a signed-in account hands in a valid, unexpired tap token; the tap is consumed |

Claims of both kinds (names as issued):

| Claim | Value |
|---|---|
| `carrier` | object: `identifier`, `type` (the key type), `sgtin` (SGTIN only), `gtin` (GTIN-based keys), `readCounter`, `authStatus`, `tapId`; bound tokens also `boundAt` |
| `identifier` | the canonical GS1 Digital Link of the item |
| `possessionType` | the key type: `sgtin`, `giai`, `sscc`, ... |
| `possessionItemPath` | the canonical path without host, the linkset path of the item |
| `possessionClassPath` | the path of what it is an instance of (`01/<gtin14>` for an SGTIN; the item path for a key without a class) |
| `possessionLevel` | `instance` or `class` |
| `gtin` | GTIN-14, for a GTIN-based key |
| `sgtin`, `possessionSerial` | for an SGTIN: the canonical link and the decoded serial, as master data stores it |
| `possessionTenant` | the item owner's tenant, the claim the possessor's document-level security reads |
| `carrier_kind` | `tap` or `bound` |
| `roles` | the possessor roles the item grants (beside the account's own roles on a bound token) |

The item claims are **top-level** on purpose: OpenSearch document-level security substitutes only
top-level claims of the token into its queries, so a possessor's rule can name exactly the item
(`identifier`, `possessionItemPath`) and what it is an instance of (`possessionClassPath`, `gtin`,
`possessionSerial`). A token carries a possessor role only when it carries every claim that role's
rule names. The owner's tenant is a claim of its own, not group membership: the transient
possessor is nobody's member.

### Tap verdict

`benetag:Tap` answers one tap as a JSON-LD resource, a resource per tap id (the exact path is not
fixed yet), under the benetag context. It is advertised in the answer to the scan with a Link
header of relation `benetag:tapVerdict`
(`https://ref.openepcis.org/extensions/product/benetag/tapVerdict`). It is not a synonym for the
EPCIS event: a verdict exists also for a tap that is never recorded (`verification_unavailable`).
`benetag:Verification` (0.9.9 to 0.15.x) is kept as an equivalent, deprecated class.

| Field | Meaning | Tier |
|---|---|---|
| `benetag:tappedIdentifier` | the canonical GS1 Digital Link | Public |
| `benetag:tappedAt` | when the tap was judged | Restricted |
| `benetag:authStatus` | the verdict | Public |
| `benetag:securityLevel` | the level reached | Public |
| `benetag:tamperStatus` | the tamper loop's state, for chips with one | Public |
| `benetag:readCounter` | the read counter | Restricted |
| `benetag:keyRef` | the key record that judged | Restricted |
| `benetag:tapDisposition` | the tap's CBV disposition (`conformant`, `non_conformant`; absent for `verification_unavailable`) | Public |
| `benetag:itemState` | the item's state, the bare CBV disposition behind `state:` | Public |
| `benetag:recordedAs` | the eventID of the tap record, when one exists | Restricted |

Example: [`examples/verdict/tap-verdict.jsonld`](./examples/verdict/tap-verdict.jsonld).

### Annotated linkset

The default GS1 linkset stays exactly valid against the GS1 linkset schema, which sets
`additionalProperties: false`. A client that wants to know which link targets implement a
BeneTag profile asks for the annotated linkset explicitly (RFC 9264, section 5):

```http
GET /01/09521234000013/21/A1?linkType=all
Accept: application/linkset+json; profile="https://ref.openepcis.org/extensions/product/benetag/AnnotatedLinksetProfile"
```

The answer equals the default linkset plus ONE target attribute, `profile`, an array of profile
IRIs the link target conforms to, in the shape of an RFC 9264 extension target attribute:

```json
{
  "linkset": [{
    "anchor": "https://id.gs1.org/01/09521234000013/21/A1",
    "https://gs1.org/voc/epcis": [{
      "href": "https://epcis.example.com/events?MATCH_anyEPC=https://id.gs1.org/01/09521234000013/21/A1",
      "title": "Events",
      "profile": ["https://ref.openepcis.org/extensions/product/benetag/PossessionTokenProfile"]
    }]
  }]
}
```

Here the EPCIS endpoint accepts a possession token as bearer. The RDF reading of `profile` is
`dcterms:conformsTo` from the link target to the profile. Everything of this profile lives under
benetag, not under the OpenEPCIS core.

## GS1 notes

- **NFC as a data carrier.** GS1 General Specifications change notice 25-282 (section 4.15.3) lets
  an NFC tag carry a GS1 Digital Link URI with the same GS1 data elements as the 2D code on the
  item. A SUN tag does exactly that: its URI holds the same Application Identifiers as the printed
  code. `picc` and `cmac` are not GS1 data elements: they have no Application Identifier and carry
  no GS1 data, they are SUN parameters, non-GS1 query parameters that GS1 Digital Link URI syntax
  admits beside the AI data and that a GS1 Digital Link parser leaves aside. The tag and the
  printed code therefore identify the same thing; the SUN parameters only add a proof of the read.
  (Exact clause wording of the change notice: to be confirmed against the published text.)
- **Query-string forwarding.** The GS1-Conformant Resolver Standard (section 2.12) has a resolver
  pass the request's query string on to the redirect target. SUN parameters are single-use: once a
  counter is verified, the same URI is a `replay` for every later check, so a target could do
  nothing with them but log a per-tap counter. A BeneTag resolver judges them on the request itself
  and strips `picc`, `cmac` (and the profile's `encParam`) from the forwarded query string; every
  other parameter is forwarded as the standard says. (Whether the standard allows a resolver to
  drop parameters it has consumed: to be confirmed.)
- **What GS1 already has.** GS1 Web Vocabulary describes authenticity features of a product
  (`gs1:AuthenticityDetails`, `gs1:authenticity`, `gs1:authenticitySecurityFeatureType`) with
  static markings (`gs1:SecurityMarking`: hologram, microprinting, UV ink, watermark) and packaging
  functions such as `gs1:PackagingFunctionCode-TAMPER_EVIDENT`. BeneTag anchors to them with
  `skos:relatedMatch` and `rdfs:seeAlso` only: a level of cryptographic proof and a tamper loop
  read through a MAC are related to, not narrower than, a static marking.

## Examples

- SGTIN `https://id.gs1.org/01/09521234000013/21/A1`: [`epcis/reserving.jsonld`](./epcis/reserving.jsonld),
  [`epcis/encoding.jsonld`](./epcis/encoding.jsonld), [`epcis/installing.jsonld`](./epcis/installing.jsonld)
  (the tag's own GIAI attached to the item), [`epcis/inspecting.jsonld`](./epcis/inspecting.jsonld),
  and the business steps resting on a tap, [`epcis/accepting.jsonld`](./epcis/accepting.jsonld) and
  [`epcis/repairing.jsonld`](./epcis/repairing.jsonld)
- SGTIN `https://id.gs1.org/01/09521234000013/21/A2` on an NTAG 424 DNA TagTamper: the tap record
  [`epcis/inspecting-tamper.jsonld`](./epcis/inspecting-tamper.jsonld) and its verdict
  [`examples/verdict/tap-verdict.jsonld`](./examples/verdict/tap-verdict.jsonld)
- GIAI `https://id.gs1.org/8004/40681941000001` (an individual asset, single binding):
  [`epcis/reserving-giai.jsonld`](./epcis/reserving-giai.jsonld),
  [`epcis/encoding-giai.jsonld`](./epcis/encoding-giai.jsonld),
  [`epcis/inspecting-giai.jsonld`](./epcis/inspecting-giai.jsonld)

A class carries its identifier in `quantityList` instead, e.g. for the lot
`https://id.gs1.org/01/09521234000013/10/LOT1`:

```json
"epcList": [],
"quantityList": [{ "epcClass": "https://id.gs1.org/01/09521234000013/10/LOT1" }]
```

## Implementation

`openepcis-carrier-auth` (Java core, Quarkus extension, verifier service, identity provider
extension for the possession tokens) and the provisioning CLI in the `cli` module of
`openepcis-carrier-auth`; the OpenEPCIS GS1 Digital Link resolver; the BeneTag app
(`openepcis-carrier-app`).
