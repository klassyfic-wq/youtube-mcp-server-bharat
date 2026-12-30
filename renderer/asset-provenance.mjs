const SAFE_ID=/^[a-z0-9][a-z0-9._-]{0,63}$/i;
const SHA256=/^[a-f0-9]{64}$/i;
const LICENSES=new Set(["CC0-1.0","CC-BY-4.0","CC-BY-SA-4.0","MIT","Apache-2.0","BSD-3-Clause","GPL-3.0-only","public-domain","custom","unknown"]);
const TYPES=new Set(["model","texture","image","audio","font","motion","reference","other"]);
const MAX_ASSETS=100;
const CANONICAL_LICENSE_URLS=Object.freeze({
 "CC0-1.0":"https://creativecommons.org/publicdomain/zero/1.0/",
 "CC-BY-4.0":"https://creativecommons.org/licenses/by/4.0/",
 "CC-BY-SA-4.0":"https://creativecommons.org/licenses/by-sa/4.0/",
 "Apache-2.0":"https://www.apache.org/licenses/LICENSE-2.0",
 "GPL-3.0-only":"https://www.gnu.org/licenses/gpl-3.0.html"
});

function cleanText(value,max,label,{required=false}={}){
 if(value===undefined||value===null){if(required)throw new Error(label+" is required.");return null;}
 if(typeof value!=="string"||value.length>max|| (required&&!value.trim()))throw new Error("Invalid "+label+".");
 return value.trim()||null;
}
function httpsUrl(value,label,{required=false}={}){
 const text=cleanText(value,2048,label,{required});if(!text)return null;
 let url;try{url=new URL(text);}catch{throw new Error(label+" must be a valid HTTPS URL.");}
 if(url.protocol!=="https:"||url.username||url.password||url.hash)throw new Error(label+" must be a credential-free HTTPS URL without a fragment.");
 return url.toString();
}
export function normalizeAssetProvenance(input){
 if(input===undefined||input===null)return [];
 if(!Array.isArray(input)||input.length>MAX_ASSETS)throw new Error("Asset provenance must be an array of at most "+MAX_ASSETS+" records.");
 const ids=new Set();
 return input.map((item,index)=>{
  if(!item||typeof item!=="object"||Array.isArray(item))throw new Error("Invalid asset provenance record at index "+index+".");
  const assetId=cleanText(item.assetId,64,"asset ID",{required:true});
  if(!SAFE_ID.test(assetId)||ids.has(assetId))throw new Error("Asset IDs must be safe and unique.");ids.add(assetId);
  const assetType=cleanText(item.assetType,24,"asset type",{required:true});
  if(!TYPES.has(assetType))throw new Error("Unsupported asset type: "+assetType+".");
  const license=cleanText(item.license,64,"asset license",{required:true});
  if(!LICENSES.has(license))throw new Error("Unsupported license identifier: "+license+".");
  const licenseUrl=httpsUrl(item.licenseUrl,"license URL",{required:true});
  const canonicalLicenseUrl=CANONICAL_LICENSE_URLS[license];
  if(canonicalLicenseUrl){
   const supplied=new URL(licenseUrl),canonical=new URL(canonicalLicenseUrl);
   if(supplied.hostname!==canonical.hostname||supplied.pathname.replace(/\\/$/,"")!==canonical.pathname.replace(/\\/$/,""))throw new Error("License URL does not match the declared "+license+" identifier.");
  }
  const sourceUrl=httpsUrl(item.sourceUrl,"source URL",{required:true});
  const sha256=cleanText(item.sha256,64,"asset SHA-256",{required:true});
  if(!SHA256.test(sha256))throw new Error("Asset SHA-256 must be 64 hexadecimal characters.");
  const commercialUse=item.commercialUse;
  const derivativeWorks=item.derivativeWorks;
  if(typeof commercialUse!=="boolean"||typeof derivativeWorks!=="boolean")throw new Error("Asset commercialUse and derivativeWorks must be explicit booleans.");
  const restrictions=cleanText(item.restrictions,1000,"asset restrictions");
  const creator=cleanText(item.creator,200,"asset creator");
  const attribution=cleanText(item.attribution,1000,"asset attribution");
  if (["CC-BY-4.0","CC-BY-SA-4.0"].includes(license) && !creator && !attribution) throw new Error("Attribution-required licenses must include a creator or attribution statement.");
  const verifiedAt=cleanText(item.verifiedAt,40,"asset verification timestamp",{required:true});
  const verifiedTime=Date.parse(verifiedAt);
  if(!Number.isFinite(verifiedTime)||new Date(verifiedTime).toISOString()!==verifiedAt)throw new Error("Asset verifiedAt must be a valid ISO-8601 UTC timestamp.");
  if(verifiedTime>Date.now()+86400000)throw new Error("Asset verifiedAt cannot be in the future.");
  return {assetId,assetType,license,licenseUrl,sourceUrl,sha256:sha256.toLowerCase(),creator,attribution,commercialUse,derivativeWorks,restrictions,verifiedAt};
 });
}
export function summarizeAssetRights(records=[],{maxVerificationAgeDays=180,now=Date.now()}={}){
 const assets=normalizeAssetProvenance(records);
 if(!Number.isFinite(maxVerificationAgeDays)||maxVerificationAgeDays<1||maxVerificationAgeDays>3650||!Number.isFinite(now))throw new Error("Asset verification-age policy is invalid.");
 const staleBefore=now-maxVerificationAgeDays*24*60*60*1000;
 const staleAssets=assets.filter(asset=>Date.parse(asset.verifiedAt)<staleBefore);
 return {assetCount:assets.length,unknownLicenseCount:assets.filter(a=>a.license==="unknown").length,commercialUseBlocked:assets.some(a=>!a.commercialUse),derivativesBlocked:assets.some(a=>!a.derivativeWorks),staleVerificationCount:staleAssets.length,staleAssetIds:staleAssets.map(asset=>asset.assetId),assets};
}
