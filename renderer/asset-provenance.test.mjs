import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAssetProvenance, summarizeAssetRights } from "./asset-provenance.mjs";

const valid={assetId:"forest-texture",assetType:"texture",license:"CC-BY-4.0",sourceUrl:"https://assets.example.org/forest.png",sha256:"a".repeat(64),creator:"Studio Example",attribution:"Forest texture by Studio Example",commercialUse:true,derivativeWorks:true,verifiedAt:"2026-12-29T00:00:00.000Z"};

test("normalizes auditable asset provenance and computes rights summary",()=>{
 const result=summarizeAssetRights([valid]);
 assert.equal(result.assetCount,1);
 assert.equal(result.unknownLicenseCount,0);
 assert.equal(result.commercialUseBlocked,false);
 assert.equal(result.assets[0].sha256,"a".repeat(64));
});
test("requires a valid license URL for custom licenses",()=>{
 assert.throws(()=>normalizeAssetProvenance([{...valid,license:"custom"}]),/license URL/);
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
