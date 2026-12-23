# Price options: one entry, several versions

## Goal

A controller sold in more than one version (Falcon F16V4: bare board $255, Ready to run $510) shows each
version and its price wherever the price shows, instead of burying the second one in the price's source note.
Connectors that are really different parts (XT60/90, MT30/60) become separate entries.

## Decisions already made (don't re-ask)

Cameron approved the recommendation ("sounds good"), then the connector split ("do it"), 2026-12-22.

- **One entry with price options** when the hardware and ratings are the same and the packaging, bundle, licence,
  or a minor option differs. **Separate entries linked by `related: variant`** when the parts don't mate, or have
  different ratings or datasheets.
- Options exclude each other. Add-ons that stack (case, warranty, SD card, remote) stay in `price_source.notes`,
  with sale prices, VAT, and other resellers.
- Shape: `price: [{name, price, form?, includes?, pixels?, sku?, url?}]` (`common.json#/definitions/price_options`).
- Headline: the range (`$255–$510`). Sort by the cheapest; a price filter matches if any option is in range.
- Designer: prices the cheapest option and names it and the others in the parts list. Only options with `pixels`
  are licence tiers.
- Compare lists every option; no price-source rows there, or in column pickers and table exports.
- `form` is recorded on options only, not on single-price entries (default taken; can be added later).

## Findings / gotchas

- `price_source.*` rows appeared because `/^price_source$/` in `SKIPPED_PATHS` (`app/lib/fields.ts`) missed nested
  leaves; `pricing.source.*` (pattern drivers) had the same bug.
- The designer treated every array price as licence tiers, so the LEDMX4 PRO read `"5V" tier`.
- Kulp's store carries every variant's price in the page (`data-product_variations`), so its boards list real
  figures. The SD card is a flat +$17: an add-on.
- XT60's pitch was recorded as 10 mm. Amass's PCB layouts say 5.0 mm (XT30PW), 7.2 mm (XT60PW), and 10.9 mm
  (XT90PW).
- LCSC doesn't list the MT30, so that entry has no price.
- The site had no redirects; `public/_redirects` (Cloudflare Pages) now carries the two split slugs.

- Compare decides "differs" from `column.values`, which for a list of versions is only their names: two boards with
  the same version names and other prices were folded away as matching. It now compares name and price.

## Left as notes on purpose

The entry describes one of the versions, and the other has a different name, chip, or rating:
`digidot-c4-extended-8`, `digidot-c4-live-12`, `elite-2d-exmu`, `pixelblaze-v3`, `8-port-led-distro` (V3.1 is
5-24 V), `ebyte-nrf-52840`, `t-eth-lite`.

## Progress

- [x] Schema, display, filters, designer, SEO, tests
- [x] Options migrated from notes (own commit, hash ignored)
- [x] Falcon and Kulp re-priced per option at the source (reviewing commit)
- [x] XT30, XT60, XT90, MT30, MT60 split
- [x] Docs, checks, Gemini review
- [x] Push, deploy verified
