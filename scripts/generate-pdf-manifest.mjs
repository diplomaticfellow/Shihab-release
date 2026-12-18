import {readdir,writeFile} from "node:fs/promises";
import path from "node:path";
const root=path.resolve("public/pdfs");
const output=path.resolve("src/pdf-manifest.json");
async function walk(dir,prefix=""){const entries=await readdir(dir,{withFileTypes:true}).catch(error=>error.code==="ENOENT"?[]:Promise.reject(error));const files=[];for(const entry of entries){const relative=prefix?path.posix.join(prefix,entry.name):entry.name;if(entry.isDirectory())files.push(...await walk(path.join(dir,entry.name),relative));else if(entry.isFile()&&entry.name.toLowerCase().endsWith(".pdf"))files.push({path:relative,name:entry.name});}return files;}
const files=(await walk(root)).sort((a,b)=>a.path.localeCompare(b.path));
await writeFile(output,JSON.stringify(files,null,2)+"\n");
console.log(`Indexed ${files.length} PDF(s) from public/pdfs → src/pdf-manifest.json`);
