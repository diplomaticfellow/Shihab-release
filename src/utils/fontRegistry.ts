import { invoke } from "@tauri-apps/api/core";
export interface RegisteredCustomFont { id:string; name:string; family:string; }
interface CustomFontAsset extends RegisteredCustomFont { dataUrl:string; }
let loadedFonts:Promise<RegisteredCustomFont[]>|null=null;
export async function loadRegisteredCustomFonts(forceReload=false):Promise<RegisteredCustomFont[]> {
 if(!forceReload&&loadedFonts)return loadedFonts;
 loadedFonts=(async()=>{
  try{
   const assets=await invoke<CustomFontAsset[]>("load_custom_fonts");
   if(typeof document!=="undefined"&&typeof FontFace!=="undefined"&&document.fonts){
    for(const asset of assets){try{const face=new FontFace(asset.family,'url("'+asset.dataUrl+'")',{display:"swap"});await face.load();document.fonts.add(face)}catch{/* bad fonts do not block others */}}
   }
   return assets.map(({id,name,family})=>({id,name,family}));
  }catch{return []}
 })();
 return loadedFonts;
}
function encodeBase64(bytes:Uint8Array):string{
 let binary="";for(let offset=0;offset<bytes.length;offset+=0x8000)binary+=String.fromCharCode(...bytes.subarray(offset,Math.min(bytes.length,offset+0x8000)));
 return btoa(binary);
}
export async function importCustomFontFile(file:File):Promise<RegisteredCustomFont>{
 const extension=file.name.split(".").pop()?.toLowerCase()??"";
 if(!["ttf","otf","woff2"].includes(extension))throw new Error("Choose a .ttf, .otf or .woff2 font file.");
 if(file.size<=0||file.size>20*1024*1024)throw new Error("Font files must be smaller than 20 MB.");
 const dataBase64=encodeBase64(new Uint8Array(await file.arrayBuffer()));
 const record=await invoke<RegisteredCustomFont>("import_custom_font",{fileName:file.name,dataBase64});
 loadedFonts=null;await loadRegisteredCustomFonts(true);return record;
}
