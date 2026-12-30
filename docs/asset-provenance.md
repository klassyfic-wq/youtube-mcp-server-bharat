# Asset licensing and provenance

Character-library records may include `metadata.assetProvenance`, an auditable record for each externally sourced asset. Each record identifies the asset and type, SPDX-style license identifier (or `public-domain`, `custom`, or `unknown`), source URL and a required license URL, SHA-256 digest, creator/attribution, explicit commercial-use and derivative-work permissions, restrictions, and a required ISO-8601 UTC timestamp for the last manual rights check.

The renderer validates these records before saving a character. Sources and license links must be credential-free HTTPS URLs; hashes must be SHA-256; IDs must be unique; and usage permissions must be explicit booleans. Every asset requires an HTTPS license URL and a non-future UTC rights-check timestamp. CC-BY and CC-BY-SA assets also require a creator or attribution statement. Unknown or restricted rights are retained as such and are never interpreted as permission. The rights summary also flags verification records older than the default 180-day review window (configurable from 1 to 3650 days) so stale evidence can be re-reviewed before reuse.

This is provenance metadata and input validation, not a legal determination or automatic license verification. A fresh timestamp does not prove that the source still grants the recorded permissions. Operators remain responsible for reviewing the actual license terms and retaining evidence of permission.

Known Creative Commons, Apache-2.0 and GPL-3.0 identifiers are checked against their canonical HTTPS license host/path so a pasted unrelated license URL cannot silently accompany a different declared identifier. This is a consistency check only; it does not fetch the license, validate the source asset's rights, or replace legal review.
