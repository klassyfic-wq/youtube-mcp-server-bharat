import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAssetProvenance, summarizeAssetRights } from "./asset-provenance.mjs";

const valid={assetId:"forest-texture",assetType:"texture",license:"CC-BY-4.0",sourceUrl:"https://assets.example.org/forest.png",licenseUrl:"https://creativecommons.org/licenses/by/4.0/",sha256:"a".repeat(64),creator:"Studio Example",attribution:"Forest texture by Studio Example",commercialUse:true,derivativeWorks:true,verifiedAt:"2026-12-29T00:00:00.000Z"};

test("normalizes auditable asset provenance and computes rights summary",()=>{
 const result=summarizeAssetRights([valid]);
 assert.equal(result.assetCount,1);
 assert.equal(result.unknownLicenseCount,0);
 assert.equal(result.commercialUseBlocked,false);
 assert.equal(result.assets[0].sha256,"a".repeat(64));
});
test("requires a credential-free HTTPS license URL for every asset",()=>{
 assert.throws(()=>normalizeAssetProvenance([{...valid,licenseUrl:undefined}]),/license URL/);
 assert.throws(()=>normalizeAssetProvenance([{...valid,licenseUrl:"http://licenses.example.org/terms"}]),/HTTPS/);
});
test("requires a valid, non-future UTC rights verification timestamp",()=>{
 assert.throws(()=>normalizeAssetProvenance([{...valid,verifiedAt:undefined}]),/verification timestamp/);
 assert.throws(()=>normalizeAssetProvenance([{...valid,verifiedAt:"not-a-date"}]),/ISO-8601/);
 assert.throws(()=>normalizeAssetProvenance([{...valid,verifiedAt:"2999-01-01T00:00:00.000Z"}]),/future/);
});
test("rejects non-HTTPS sources, malformed hashes and implicit rights",()=>{
 assert.throws(()=>normalizeAssetProvenance([{...valid,sourceUrl:"http://assets.example.org/a"}]),/HTTPS/);
 assert.throws(()=>normalizeAssetProvenance([{...valid,sha256:"bad"}]),/SHA-256/);
 assert.throws(()=>normalizeAssetProvenance([{...valid,commercialUse:undefined}]),/explicit booleans/);
});
test("rejects duplicate asset IDs and unsafe license identifiers",()=>{
 assert.throws(()=>normalizeAssetProvenance([valid,valid]),/unique/);
 assert.throws(()=>normalizeAssetProvenance([{...valid,license:"free"}]),/Unsupported license/);
});
test("reports unknown or restricted rights instead of assuming permission",()=>{
 const result=summarizeAssetRights([{...valid,license:"unknown",commercialUse:false,derivativeWorks:false}]);
 assert.equal(result.unknownLicenseCount,1);
 assert.equal(result.commercialUseBlocked,true);
 assert.equal(result.derivativesBlocked,true);
});


test("requires creator or attribution for attribution-based Creative Commons licenses",()=>{
 assert.throws(()=>normalizeAssetProvenance([{...valid,creator:null,attribution:null}]),/creator or attribution/);
 assert.equal(normalizeAssetProvenance([{...valid,creator:"Artist"}])[0].creator,"Artist");
});

test("asset rights summary flags verification evidence older than the review window",()=>{
 const now=Date.parse("2026-12-30T00:00:00.000Z");
 const result=summarizeAssetRights([{...valid,verifiedAt:"2025-01-01T00:00:00.000Z"}],{maxVerificationAgeDays:180,now});
 assert.equal(result.staleVerificationCount,1);
 assert.deepEqual(result.staleAssetIds,["forest-texture"]);
 const fresh=summarizeAssetRights([{...valid,verifiedAt:"2026-12-29T00:00:00.000Z"}],{maxVerificationAgeDays:180,now});
 assert.equal(fresh.staleVerificationCount,0);
 assert.throws(()=>summarizeAssetRights([valid],{maxVerificationAgeDays:0}),/verification-age policy/);
});


test("asset provenance rejects a license URL that conflicts with its declared SPDX license", () => {
 const record={...valid,license:"CC-BY-4.0",licenseUrl:"https://creativecommons.org/licenses/by-sa/4.0/"};
 assert.throws(()=>normalizeAssetProvenance([record]),/does not match the declared CC-BY-4.0/);
});

test("canonical Creative Commons license URLs accept optional trailing slash only", () => {
 const withoutSlash={...valid,licenseUrl:"https://creativecommons.org/licenses/by/4.0"};
 assert.equal(normalizeAssetProvenance([withoutSlash])[0].license,"CC-BY-4.0");
 const wrongPath={...valid,licenseUrl:"https://creativecommons.org/licenses/by/4.0/extra/"};
 assert.throws(()=>normalizeAssetProvenance([wrongPath]),/does not match the declared CC-BY-4.0/);
});

test("canonical license URL validation rejects non-standard ports", () => {
 const nonStandardPort={...valid,licenseUrl:"https://creativecommons.org:8443/licenses/by/4.0/"};
 assert.throws(()=>normalizeAssetProvenance([nonStandardPort]),/does not match the declared CC-BY-4.0/);
});
