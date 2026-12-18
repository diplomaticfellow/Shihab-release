import React,{useEffect,useState} from "react";
import {BookOpen,FileText,Upload} from "lucide-react";
import {PDFAnnotationPanel} from "./components/PDFAnnotationPanel";
import type {PDFAnnotation,NewPDFAnnotationInput} from "./components/pdfTypes";
import pdfManifest from "./pdf-manifest.json";
type PDFEntry={path:string;name:string};
const initialFiles=pdfManifest as PDFEntry[];
const storageKey=(path:string)=>`pdf-study-lab:annotations:${path}`;
function readAnnotations(path:string):PDFAnnotation[]{try{return JSON.parse(localStorage.getItem(storageKey(path))||"[]") as PDFAnnotation[]}catch{return []}}
function fileUrl(path:string){return "/pdfs/"+path.split("/").map(encodeURIComponent).join("/")}
type LocalUrlMap=Record<string,string>;
export default function App(){
 const [files,setFiles]=useState<PDFEntry[]>(initialFiles);
 const [selected,setSelected]=useState(initialFiles[0]?.path??"");
 const [annotationsByFile,setAnnotationsByFile]=useState<Record<string,PDFAnnotation[]>>({});
 const [localUrls,setLocalUrls]=useState<LocalUrlMap>({});
 const [uploadMessage,setUploadMessage]=useState("");
 const [search,setSearch]=useState("");
 const annotations=annotationsByFile[selected]??[];
 useEffect(()=>{if(selected&&!Object.prototype.hasOwnProperty.call(annotationsByFile,selected))setAnnotationsByFile(current=>({...current,[selected]:readAnnotations(selected)}))},[selected,annotationsByFile]);
 const save=(next:PDFAnnotation[])=>{setAnnotationsByFile(current=>({...current,[selected]:next}));localStorage.setItem(storageKey(selected),JSON.stringify(next))};
 const add=(input:NewPDFAnnotationInput)=>{const now=Date.now();save([...annotations,{...input,id:crypto.randomUUID(),createdAt:now,updatedAt:now} as PDFAnnotation])};
 const update=(id:string,updates:{text?:string;x?:number;y?:number;w?:number;h?:number;fontSize?:number})=>save(annotations.map(item=>item.id===id?{...item,...updates,updatedAt:Date.now()} as PDFAnnotation:item));
 const remove=(id:string)=>save(annotations.filter(item=>item.id!==id));
 const upload=(event:React.ChangeEvent<HTMLInputElement>)=>{const picked=Array.from(event.target.files??[]).filter(file=>file.type==="application/pdf"||file.name.toLowerCase().endsWith(".pdf"));if(!picked.length)return;const additions=picked.map(file=>({path:`local:${crypto.randomUUID()}`,name:file.name,url:URL.createObjectURL(file)}));setFiles(current=>[...current,...additions.map(({path,name})=>({path,name}))]);setLocalUrls(current=>({...current,...Object.fromEntries(additions.map(({path,url})=>[path,url]))}));setSelected(additions[0]!.path);setUploadMessage("Local uploads are temporary. For permanent PDFs, place files in public/pdfs and run npm run pdfs:scan.")};
 const selectedFile=files.find(file=>file.path===selected);
 const visibleFiles=files.filter(file=>`${file.name} ${file.path}`.toLowerCase().includes(search.trim().toLowerCase()));
 const activeUrl=selected.startsWith("local:")?localUrls[selected]??"":selected?fileUrl(selected):"";
 return <main className="app-shell">
  <header className="topbar"><div className="brand"><BookOpen size={22}/><div><strong>PDF Study Lab</strong><small>Independent PDF reader & annotation sandbox</small></div></div><label className="upload-button"><Upload size={15}/> Add local PDF<input type="file" accept="application/pdf,.pdf" multiple onChange={upload} hidden/></label></header>
  <section className="workspace"><aside className="library"><div className="section-title"><FileText size={15}/> PDF LIBRARY <span className="file-count">{files.length}</span></div>
   <input className="library-search" type="search" placeholder="Search PDFs…" aria-label="Search PDFs" value={search} onChange={event=>setSearch(event.target.value)}/>
   {files.length===0?<p className="empty">No PDFs found in public/pdfs. Add PDFs to that folder; the library is rebuilt automatically when the dev server starts or the site builds.</p>:visibleFiles.length===0?<p className="empty">No matching PDFs.</p>:visibleFiles.map(file=><button key={file.path} className={selected===file.path?"file active":"file"} onClick={()=>setSelected(file.path)} title={file.path}><FileText size={16}/><span><strong>{file.name}</strong><small>{file.path.includes("/")?file.path.slice(0,file.path.lastIndexOf("/")):"PDF library"}</small></span></button>)}
   <div className="hint">All PDFs under <code>public/pdfs/</code> are indexed automatically on dev startup and production builds. You can also run <code>npm run pdfs:scan</code> manually.</div>{uploadMessage&&<p className="upload-message">{uploadMessage}</p>}
  </aside><div className="viewer">{selected&&activeUrl?<PDFAnnotationPanel key={selected} pdfUrl={activeUrl} pdfFilename={selectedFile?.name??selected} annotations={annotations} onAddAnnotation={add} onUpdateAnnotation={update} onDeleteAnnotation={remove} onUndoAnnotation={()=>save(annotations.slice(0,-1))} onClearAnnotations={()=>save([])}/>:<div className="empty-view"><FileText size={42}/><h2>Choose a PDF to begin</h2><p>Drop PDFs into <code>public/pdfs</code>, or use Add local PDF.</p></div>}</div></section>
 </main>
}
