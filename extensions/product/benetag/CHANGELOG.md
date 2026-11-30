# Changelog: product/benetag

## [Unreleased]

## [0.16.0] - 2026-11-30

Completes the vocabulary for the next release (planned as 0.16.0). Everything is additive: no
published term changes its `@id`, `@type` or `@container`, and stored wire values stay as they are.

- Framing: BeneTag is benelog's freely available approach (Apache-2.0) to bind NFC data carriers to
  GS1 identifiers on the GS1 Digital Link, publish their verification keys as sealed EPCIS extension
  fields and record each verified tap as an EPCIS 2.0 event. It is not a GS1 standard.
- Value lists are SKOS concepts (`rdfs:subClassOf skos:Concept`) whose `skos:notation` is the wire
  value; the properties stay string-valued. `benetag:AuthStatus` gains `verification_unavailable`
  (answer only, never recorded, no disposition). `benetag:AuthScheme` gains the reserved
  `ntag22x-sun`, `icode-dna-tam1`, `originality-signature`, `ndef-link`.
- New value lists `benetag:SecurityLevel` (`linked`, `genuine_chip`, `dynamic_mac`),
  `benetag:TamperState` (`closed`, `open`, `opened_and_closed`, `invalid`, `not_enabled`),
  `benetag:Diversification` (`identifier`, `uid`, deprecated `sgtin`), `benetag:BindingMode`
  (`single`, `multiple`), `benetag:CarrierKind` (`tap`, `bound`), `benetag:NfcForumType`,
  `benetag:TamperSupport`; `benetag:ChipModel` individuals for NTAG21x, MIFARE Ultralight EV1,
  NTAG 223/224 DNA (StatusDetect), NTAG 424 DNA (TagTamper), ICODE SLI/SLIX/SLIX2/DNA and ST25TV
  with NFC Forum type, tamper support and reachable security level.
- New properties: `benetag:accountRef` (pseudonymous account, Restricted), `benetag:deviceID`,
  `benetag:tag` (the tag's own GIAI), `benetag:securityLevel`, `benetag:tamperStatus`; for the verdict
  `benetag:tappedIdentifier`, `benetag:tappedAt`, `benetag:tapDisposition`, `benetag:itemState`,
  `benetag:recordedAs`; the link relation `benetag:tapVerdict`.
- New classes `benetag:Carrier`, `benetag:KeyRecord`, `benetag:Binding`, `benetag:PossessionProof`,
  `benetag:Tap` (the JSON-LD verdict resource; `benetag:Verification` stays as a deprecated
  equivalent class), `benetag:ChipModel`; existing properties get their domains.
- Profiles (W3C Profiles Vocabulary): `benetag:SunVerifierProfile` (HTTP headers
  `Carrier-Auth-Status`, `Carrier-Read-Counter`, `Carrier-Tap-Token`, RFC 9651),
  `benetag:LinkContextProfile`, `benetag:PossessionTokenProfile`, `benetag:TapVerdictProfile`,
  `benetag:AnnotatedLinksetProfile` (one `profile` target attribute, on request only), and the class
  `benetag:ServiceProfile`.
- GS1 anchoring corrected: GS1 Web Vocabulary does have authenticity terms
  (`gs1:AuthenticityDetails`, `gs1:SecurityMarking`, ...); anchored with `skos:relatedMatch` /
  `rdfs:seeAlso` only. `benetag:uid` no longer points at `gs1:hasSerialNumber`.
- Standard context: type hints for `benetag:tappedAt`, `benetag:tappedIdentifier`,
  `benetag:recordedAs` (new terms only).
- Examples: reserving events use disposition `reserved`, encoding events `encoded` with
  bizTransaction type `prodorder`; tap eventIDs are the deterministic UUIDv5 of
  `identifier|readCounter`; new `epcis/inspecting-tamper.jsonld`, `epcis/installing.jsonld` and the
  verdict `examples/verdict/tap-verdict.jsonld`; `accountRef` and `deviceID` shown.
- README: tap record, tag lifecycle, actions, owner attribution, HTTP headers, link contexts, token
  claims, annotated linkset, verdict, GS1 notes.

## [0.15.0] - 2026-11-22

- Renamed to BeneTag and moved from `common/carrier` to `product/benetag`. New namespace
  `https://ref.openepcis.org/extensions/product/benetag/`, prefix `benetag`. The old namespace
  `https://ref.openepcis.org/extensions/common/carrier/` is removed without an alias; tags written
  against it are re-encoded.

## [0.10.0] - 2026-11-07

- Any GS1 key can be bound, not only an SGTIN: LGTIN and GTIN (01), ITIP (8006), SSCC (00), GLN
  with or without extension (414, 254), party GLN (417), GRAI (8003), GIAI (8004), GDTI (253),
  GINC (401), GSIN (402), GCN (255), CPID (8010, 8011), GMN (8013). GSRN (8017, 8018) is excluded.
  The identifier is the canonical Digital Link of the key.
- Instances and GLNs stand in `epcList`, classes in `quantityList` as `epcClass`. Instances bind one
  carrier (the youngest encoding), classes and places every encoded carrier.
- `benetag:diversification` value `identifier` replaces `sgtin`; `benetag:urlTemplate` writes the
  identifier's canonical path as `{id}`.
- Examples: GIAI set `epcis/reserving-giai.jsonld`, `epcis/encoding-giai.jsonld`,
  `epcis/inspecting-giai.jsonld`; the SGTIN reserving example uses `identifier` and `{id}`.

## 0.9.9 (2026-10-23)

- New extension: data carrier authentication. NTAG 424 DNA Secure Unique NFC (AN12196) key
  records in reserving events (`benetag:keyRef`, `benetag:authProfile`, sealed
  `benetag:sdmMetaReadKey` / `benetag:sdmFileReadKey`), chip binding in encoding events
  (`benetag:uid`, `benetag:carrierType`), scan verdicts in inspecting events
  (`benetag:readCounter`, `benetag:authStatus`).
- Enumerations `benetag:AuthStatus`, `benetag:AuthScheme`, `benetag:MacInput`; classes
  `benetag:AuthProfile`, `benetag:Verification`.
- Access tiers: key fields AuthorizedOnly (locked), binding and profile Restricted, verdict Public.
