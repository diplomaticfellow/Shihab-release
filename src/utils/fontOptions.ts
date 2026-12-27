export type FontLanguageGroup = "english" | "arabic";
export interface FontFamilyOption { value:string; group:FontLanguageGroup; labelEn:string; labelAr:string; cssFamily:string; }
export const FONT_FAMILY_OPTIONS: readonly FontFamilyOption[] = [
 {value:"system",group:"english",labelEn:"Shihab / System",labelAr:"شهاب / النظام",cssFamily:'"Manrope","Segoe UI",Arial,sans-serif'},
 {value:"lora",group:"english",labelEn:"Lora",labelAr:"Lora",cssFamily:'"Shihab Lora",Georgia,serif'},
 {value:"arial",group:"english",labelEn:"Arial",labelAr:"Arial",cssFamily:'Arial,sans-serif'},
 {value:"georgia",group:"english",labelEn:"Georgia",labelAr:"Georgia",cssFamily:'Georgia,serif'},
 {value:"times",group:"english",labelEn:"Times New Roman",labelAr:"Times New Roman",cssFamily:'"Times New Roman",serif'},
 {value:"calibri",group:"english",labelEn:"Calibri",labelAr:"Calibri",cssFamily:'Calibri,"Segoe UI",sans-serif'},
 {value:"verdana",group:"english",labelEn:"Verdana",labelAr:"Verdana",cssFamily:'Verdana,sans-serif'},
 {value:"courier",group:"english",labelEn:"Courier New",labelAr:"Courier New",cssFamily:'"Courier New",monospace'},
 {value:"amiri",group:"arabic",labelEn:"Amiri · Naskh",labelAr:"أميري · نسخ",cssFamily:'"Shihab Amiri","Traditional Arabic",serif'},
 {value:"noto-naskh",group:"arabic",labelEn:"Noto Naskh Arabic",labelAr:"Noto Naskh Arabic",cssFamily:'"Shihab Noto Naskh Arabic","Shihab Amiri",serif'},
 {value:"noto-sans-arabic",group:"arabic",labelEn:"Noto Sans Arabic",labelAr:"Noto Sans Arabic",cssFamily:'"Shihab Noto Sans Arabic","Segoe UI",Tahoma,sans-serif'},
 {value:"arabic-typesetting",group:"arabic",labelEn:"Arabic Typesetting",labelAr:"Arabic Typesetting",cssFamily:'"Arabic Typesetting","Traditional Arabic","Shihab Amiri",serif'},
 {value:"traditional-arabic",group:"arabic",labelEn:"Traditional Arabic",labelAr:"Traditional Arabic",cssFamily:'"Traditional Arabic","Simplified Arabic","Shihab Amiri",serif'},
 {value:"simplified-arabic",group:"arabic",labelEn:"Simplified Arabic",labelAr:"Simplified Arabic",cssFamily:'"Simplified Arabic",Tahoma,sans-serif'}
] as const;
const FONT_STACKS=new Map(FONT_FAMILY_OPTIONS.map(option=>[option.value,option.cssFamily]));
export function resolveFontFamilyStack(value?:string|null,hasArabic=false):string {
 if(!value||value==="auto")return hasArabic?'"Shihab Amiri","Shihab Noto Naskh Arabic","Traditional Arabic",serif':'"Manrope","Segoe UI",Arial,sans-serif';
 if(value==="sans")return 'Arial,"Segoe UI",sans-serif';
 if(value==="serif")return 'Georgia,"Times New Roman",serif';
 if(value==="arabic")return '"Shihab Amiri","Shihab Noto Naskh Arabic","Traditional Arabic",serif';
 const builtin=FONT_STACKS.get(value);if(builtin)return builtin;
 if(/^ShihabCustom_[a-f0-9]{32}$/i.test(value))return '"'+value+'","Segoe UI",sans-serif';
 return hasArabic?'"Shihab Amiri","Shihab Noto Naskh Arabic","Traditional Arabic",serif':'"Manrope","Segoe UI",Arial,sans-serif';
}
