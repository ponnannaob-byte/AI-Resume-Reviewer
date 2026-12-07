const REDUCE=matchMedia("(prefers-reduced-motion:reduce)").matches;
const AI_REQUEST_TIMEOUT_MS=50000;
const toast=(m,bad)=>{const t=document.createElement("div");t.className="toast"+(bad?" bad":"");t.textContent=m;document.body.appendChild(t);
  setTimeout(()=>t.classList.add("show"),10);setTimeout(()=>{t.classList.remove("show");setTimeout(()=>t.remove(),300)},3400)};

async function runAiAnalysis(){
  const result=$("#ai-result"),button=$("#ai-run");
  if(!result||!button)return;
  const resume=$("#resume").value.trim(),role=$("#role").value;
  if(resume.length<30){result.innerHTML='<p class="ai-error">Add at least 30 characters of resume text before requesting AI analysis.</p>';return;}
  button.disabled=true;button.textContent="Analyzing…";result.innerHTML='<div class="ai-loading" role="status"><span></span><span></span><span></span> Gemini is analyzing your resume. This may take a few seconds.</div>';
  const controller=new AbortController(),timeoutId=setTimeout(()=>controller.abort(),AI_REQUEST_TIMEOUT_MS);
  try{
    const response=await fetch("/api/analyze",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({resumeText:resume,role,jobDescription:$("#jd").value.trim()}),signal:controller.signal});
    const payload=await response.json().catch(()=>({}));
    if(!response.ok){
      const status=payload.providerStatus||response.status;
      const reason=typeof payload.error==="string"&&payload.error.trim()?payload.error:"No further details were provided by the server.";
      throw Error(`Gemini analysis failed (HTTP ${status}): ${reason}`);
    }
    result.innerHTML=aiReport(payload);
  }catch(e){
    result.innerHTML=`<p class="ai-error">${esc(e.name==="AbortError"?"The analysis timed out. Please try again.":e.message||"Unable to reach the AI service. Check that the backend is running and try again.")}</p>`;
  }finally{clearTimeout(timeoutId);button.disabled=false;button.textContent="Regenerate suggestions";}
}

function animate(){
  document.querySelectorAll("[data-w]").forEach(e=>requestAnimationFrame(()=>requestAnimationFrame(()=>e.style.width=e.dataset.w+"%")));
  document.querySelectorAll(".dial[data-v]").forEach(d=>{const v=+d.dataset.v,b=d.querySelector("b");
    if(REDUCE){d.style.setProperty("--p",v);b.textContent=v;return}
    const t0=performance.now();(function f(t){const k=Math.min(1,(t-t0)/900),e=1-Math.pow(1-k,3);
      d.style.setProperty("--p",v*e);b.textContent=Math.round(v*e);if(k<1)requestAnimationFrame(f)})(t0)});}
const _render=render;
render=function(r,role){_render(r,role);animate();};

async function readPdf(file){
  pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const pdf=await pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise,out=[];
  for(let p=1;p<=pdf.numPages;p++){
    const c=await(await pdf.getPage(p)).getTextContent(),rows=[];
    c.items.forEach(i=>{if(!i.str.trim())return;const y=Math.round(i.transform[5]);
      let r=rows.find(r=>Math.abs(r.y-y)<=3);if(!r){r={y,items:[]};rows.push(r)}r.items.push(i)});
    rows.sort((a,b)=>b.y-a.y).forEach(r=>out.push(r.items.sort((a,b)=>a.transform[4]-b.transform[4]).map(i=>i.str).join(" ").replace(/\s+/g," ").trim()));
  }
  const lines=out.join("\n").replace(/^[•●▪◦‣▶➢]\s*/gm,"- ").split("\n"),merged=[];
  lines.forEach(l=>{const prev=merged[merged.length-1];
    if(prev&&/^- /.test(prev)&&/^[a-z]/.test(l))merged[merged.length-1]=prev+" "+l;else merged.push(l)});
  return merged.join("\n");}

async function handleFile(f){
  if(!f)return;const n=f.name.toLowerCase(),dt=$("#drop-t"),ds=$("#drop-s");
  dt.textContent="Reading "+f.name+"…";$("#drop").classList.add("busy");
  try{
    let t="";
    if(n.endsWith(".pdf")){if(!window.pdfjsLib)throw Error("pdfjs");t=await readPdf(f);}
    else if(n.endsWith(".docx")){if(!window.mammoth)throw Error("mammoth");t=(await mammoth.extractRawText({arrayBuffer:await f.arrayBuffer()})).value;}
    else t=await f.text();
    if(t.trim().length<30){toast("No readable text found. The file may be a scan. Paste the text instead.",true);dt.textContent="Drop your resume here";}
    else{$("#resume").value=t;dt.textContent=f.name;ds.textContent="Loaded. Drop another file to replace it.";toast("Resume loaded");$("#run").click();}
  }catch(e){toast(e.message==="pdfjs"||e.message==="mammoth"?"The file reader couldn't load. Check your internet connection.":"Couldn't read that file. Try pasting the text.",true);dt.textContent="Drop your resume here";}
  $("#drop").classList.remove("busy");$("#file").value="";}

const drop=$("#drop");
drop.onclick=()=>$("#file").click();
$("#file").onchange=e=>handleFile(e.target.files[0]);
["dragenter","dragover"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add("over")}));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.remove("over")}));
drop.addEventListener("drop",e=>handleFile(e.dataTransfer.files[0]));

let tm;const live=()=>{if(!LAST||!$("#live").checked)return;clearTimeout(tm);tm=setTimeout(()=>{
  const act=document.querySelector(".tabs [aria-selected=true]"),k=act&&act.dataset.k;
  if(k==="pv")return;$("#run").click();const b=document.querySelector(`.tabs [data-k="${k}"]`);if(b)b.click();},700)};
["#resume","#jd"].forEach(s=>$(s).addEventListener("input",live));$("#role").addEventListener("change",live);

const EX=[["Worked on a project.","Built a Java library system used by 200 students."],["Responsible for sales reports.","Automated weekly sales reports, saving 6 hours per week."],["Helped with testing.","Cut regression bugs by 35% by writing 120 unit tests."]];
let ei=0;const showEx=()=>{const c=document.querySelector(".ex");c.classList.remove("in");
  setTimeout(()=>{$("#ex-b").textContent=EX[ei][0];$("#ex-a").textContent=EX[ei][1];c.classList.add("in");ei=(ei+1)%EX.length},250)};
showEx();if(!REDUCE)setInterval(showEx,4200);
