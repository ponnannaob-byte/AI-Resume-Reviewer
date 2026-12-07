const $=s=>document.querySelector(s);
const esc=s=>s.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const ROLES={
"Software Developer":"java,python,c++,javascript,git,api,sql,algorithm,data structure,testing,oop,docker,linux,debug,deploy",
"Web Developer":"html,css,javascript,react,node,responsive,api,git,rest,typescript,accessib,performance,sql,deploy,ui",
"Data Analyst":"sql,python,excel,tableau,power bi,statistic,visuali,dashboard,pandas,report,insight,etl,analys,metric,a/b test",
"ML / AI Engineer":"python,machine learning,tensorflow,pytorch,nlp,model,training,accuracy,scikit,deep learning,data,deploy,prompt,evaluat,pandas"};
const VERBS="built,developed,designed,implemented,led,created,launched,optimized,reduced,increased,automated,analyzed,managed,delivered,improved,engineered,deployed,migrated,mentored,streamlined,established,coordinated,tested,integrated,researched,trained,presented,wrote,achieved,drove,applied,contributed".split(",");
const BAD_ED=["worked","used","involved","assisted","helped","need","speed","hundred"];
const WEAK=[[/^(worked on|working on)\s+/i,"Built "],[/^(responsible for|in charge of)\s+/i,"Managed "],[/^(helped( with| to)?|assisted( in| with)?)\s+/i,"Supported "],[/^(involved in|participated in|part of)\s+/i,"Contributed to "],[/^(did|made|handled)\s+/i,"Delivered "],[/^used\s+/i,"Applied "]];
const VAGUE=/\b(various|several|many|some|things?|stuff|etc|good|great|hard[- ]working|team player|worked on)\b/i;
const GENERIC=/\b(a|the|some) (project|task|work|thing)s?\b/i;
const MPH=/\[add measurable[^\]]*\]/;
const STOP=new Set("the and for with you our are will that this from have has your their who can all not but about into out per use using work team role job experience skills ability strong years year including must also such other more able within across new need developer engineer web looking candidate responsible".split(" "));

const strongVal=t=>{
  if(/^\[Strong verb/i.test(t))return .5;
  const w=t.split(/\s+/)[0].toLowerCase().replace(/[^a-z]/g,"");
  return VERBS.includes(w)||(/ed$/.test(w)&&!BAD_ED.includes(w))?1:0;};
const metricVal=t=>MPH.test(t)?.5:(/\d|%|\$/.test(t)?1:0);
const clearVal=t=>{const clean=t.replace(/\[[^\]]*\]/g,"");
  return t.split(/\s+/).length>=6&&!VAGUE.test(clean)&&!GENERIC.test(clean)?1:0;};

function getBullets(text){
  const lines=text.split(/\n/).map(l=>l.trim()).filter(Boolean);
  let b=lines.filter(l=>/^[-•*–▪]\s*/.test(l));
  if(!b.length)b=lines.filter(l=>l.split(/\s+/).length>=5&&!/@/.test(l)&&!/^[A-Z ]{3,}:?$/.test(l));
  return b.map(raw=>({raw,text:raw.replace(/^[-•*–▪]\s*/,"")}));}

function rewrite(t){
  if(strongVal(t)===1&&metricVal(t)===1&&clearVal(t)===1)return t;
  let r=t.replace(/\.$/,"");
  for(const[re,v]of WEAK){if(re.test(r)){r=r.replace(re,v);break;}}
  r=r.replace(GENERIC,"[what you built or solved]").replace(/\b(various|many|several|some)?\s*(stuff|things?)\b/i," [specific tasks]").replace(/\s+/g," ").trim();
  if(!strongVal(r))r="[Strong verb: built/led/improved] "+r.charAt(0).toLowerCase()+r.slice(1);
  if(r.split(/\s+/).length<6)r+=" using [tools/tech] for [who it served]";
  if(!metricVal(r))r+=", [add measurable result: users, % or time saved]";
  return r;}

function jdKeywords(jd){
  const c={};(jd.toLowerCase().match(/[a-z+#.\/]{3,}/g)||[]).forEach(w=>{w=w.replace(/\.$/,"");if(!STOP.has(w))c[w]=(c[w]||0)+1;});
  return Object.entries(c).sort((a,b)=>b[1]-a[1]||b[0].length-a[0].length).slice(0,25).map(e=>e[0]);}

function structure(text){
  const c=[["Email address",/\S+@\S+\.\S+/],["Phone number",/\+?\d[\d\s\-()]{8,}/],["Education section",/education|b\.?tech|\bb\.?e\b|degree|university|college/i],
  ["Experience or projects section",/experience|projects?|internship/i],["Skills section",/skills/i],["Dates (years)",/\b(19|20)\d{2}\b/]];
  return c.map(([n,re])=>({n,ok:re.test(text)}));}

function score(bullets,text,role,jd){
  const n=Math.max(bullets.length,1),avg=f=>bullets.reduce((s,b)=>s+f(b.text),0)/n;
  const st=structure(text),low=text.toLowerCase();
  const terms=ROLES[role].split(","),hits=terms.filter(t=>low.includes(t));
  let kw=Math.min(1,hits.length/8),jdk=null;
  if(jd.trim()){const k=jdKeywords(jd);jdk={k,hit:k.filter(w=>low.includes(w))};kw=(kw+jdk.hit.length/Math.max(k.length,1))/2;}
  const parts=[["Action verbs",avg(strongVal)*20,20],["Measurable results",avg(metricVal)*25,25],["Clarity",avg(clearVal)*20,20],
   ["Structure",15*st.filter(s=>s.ok).length/st.length,15],["Keywords",kw*20,20]];
  return{total:Math.round(parts.reduce((s,p)=>s+p[1],0)),parts,st,hits,terms,jdk,words:text.split(/\s+/).length};}

function analyse(text,role,jd){
  const bullets=getBullets(text).map(b=>({...b,after:rewrite(b.text)}));
  const before=score(bullets,text,role,jd);
  const map=new Map(bullets.map(b=>[b.raw,(/^[-•*–▪]\s*/.test(b.raw)?"- ":"")+b.after]));
  const improved=text.split("\n").map(l=>map.get(l.trim())||l).join("\n");
  const after=score(bullets.map(b=>({text:b.after})),improved,role,jd);
  return{bullets,before,after,improved};}

const ph=s=>esc(s).replace(/\[[^\]]+\]/g,m=>`<span class="ph">${m}</span>`);
function issues(t){const i=[];if(!strongVal(t))i.push("No action verb");if(!metricVal(t))i.push("No measurable result");if(!clearVal(t))i.push("Vague or too short");return i;}

let LAST=null;
const ALT={built:["Engineered","Developed","Designed"],managed:["Led","Coordinated","Oversaw"],supported:["Enabled","Partnered with","Assisted"],delivered:["Shipped","Completed","Produced"],developed:["Built","Engineered","Created"],worked:["Built","Contributed to"],made:["Created","Produced"],created:["Designed","Launched"],used:["Applied","Leveraged"],analyzed:["Evaluated","Examined","Modelled"]};
const CLICHE=/hard[- ]?working|team player|detail[- ]oriented|go-getter|self[- ]motivated|results[- ]driven|passionate|synergy|references available/gi;
const HK="p11-history";
const hist=()=>{try{return JSON.parse(localStorage.getItem(HK)||"[]")}catch(e){return[]}};

function polish(text,bl){
  const w=t=>t.split(/\s+/).length,notes=[];let pts=100;
  const add=(ok,good,bad,cost)=>{notes.push({ok,msg:ok?good:bad});if(!ok)pts-=cost;};
  const cl=[...new Set((text.match(CLICHE)||[]).map(c=>c.toLowerCase()))];
  add(!cl.length,"No cliché phrases","Cliché phrases: "+cl.join(", ")+". Prove it with a result instead.",12);
  const fp=bl.filter(b=>/\b(I|my|me)\b/.test(b)).length;
  add(!fp,"No first-person pronouns",fp+" bullet(s) use I, my or me. Start with a verb instead.",8);
  const lo=bl.filter(b=>w(b)>25).length,sh=bl.filter(b=>w(b)<6).length;
  add(!lo&&!sh,"Bullet length is balanced (6–25 words)",lo+" bullet(s) are over 25 words and "+sh+" are under 6. Aim for one line or two.",10);
  const pa=bl.filter(b=>/\b(was|were|been|being)\s+\w+ed\b/i.test(b)).length;
  add(!pa,"No passive voice",pa+" bullet(s) use passive voice. Say what you did, not what was done.",8);
  const c={};bl.forEach(b=>{const k=b.split(/\s+/)[0].toLowerCase();c[k]=(c[k]||0)+1});
  const rep=Object.entries(c).filter(e=>e[1]>1);
  add(!rep.length,"Opening verbs are varied","Repeated openers: "+rep.map(e=>`${e[0]} (×${e[1]}${ALT[e[0]]?" → try "+ALT[e[0]].join(", "):""})`).join("; "),10);
  const nd=bl.filter(b=>/\d|%/.test(b)).length/Math.max(bl.length,1);
  add(nd>=.5,"At least half the bullets carry numbers","Only "+Math.round(nd*100)+"% of bullets have numbers. Aim for 50% or more.",12);
  add(/summary|objective|profile/i.test(text),"Has a summary line","No summary. Add a 2-line summary with your role, strongest skill and one result.",6);
  add(/linkedin|github|portfolio/i.test(text),"Has a profile link","Add a GitHub, LinkedIn or portfolio link.",6);
  return{pts:Math.max(0,pts),notes};}

function plan(r){
  const m={"Action verbs":"Start every bullet with a strong past-tense verb","Measurable results":"Add a number, percentage or scale to each bullet","Clarity":"Replace vague words with the specific tool, task or outcome","Structure":"Add the missing contact details or sections listed in the ATS tab","Keywords":"Work in missing role or job description keywords, only where true"};
  return r.before.parts.map(p=>({m:m[p[0]],g:p[2]-p[1]})).filter(x=>x.g>=1).sort((a,b)=>b.g-a.g)
    .map(x=>`<li>${x.m} <span class="tag">+${Math.round(x.g)} pts available</span></li>`).join("")||"<li>Nothing major left. Fill any [brackets] and you're done.</li>";}

function dial(v,l,cls){return`<div class="dial ${cls||""}" style="--p:0" data-v="${v}"><div><span><b>0</b><small>${l}</small></span></div></div>`;}

function overview(r,role){
  const b=r.before,g=r.after.total-b.total;
  const bars=b.parts.map((p,i)=>{const a=r.after.parts[i];return`<div class="bar"><span>${p[0]}</span><div class="track"><i class="b" data-w="${p[1]/p[2]*100}" style="width:0"></i><i class="a" data-w="${a[1]/a[2]*100}" style="width:0"></i></div><span>${p[1].toFixed(0)} → ${a[1].toFixed(0)} / ${p[2]}</span></div>`}).join("");
  return`<div class="card"><h2>Rule-based ATS score for ${role} <span class="tag">${b.total>=75?"Strong":b.total>=55?"Getting there":"Needs work"}</span></h2><div class="dials">${dial(b.total,"before")}<div class="gain">+${g}</div>${dial(r.after.total,"after rewrite","after")}${dial(polish(LAST.text,r.bullets.map(x=>x.text)).pts,"elegance","after")}</div>
  <div class="bars">${bars}</div><p class="note">Coral is before, pink is after. [Bracketed] slots count as half credit until you fill them with real numbers.</p></div>
  <div class="card"><h2>Action plan</h2><p class="note">Fix these in order for the biggest score gain.</p><ol>${plan(r)}</ol></div>`;}

function bulletsPanel(r){
  const bl=r.bullets.map(b=>{const is=issues(b.text);
    return is.length?`<div class="bullet"><p class="before">${esc(b.text)}</p><p class="after-t">${ph(b.after)}</p>${is.map(i=>`<span class="tag">${i}</span>`).join("")}</div>`
    :`<div class="bullet ok"><p class="after-t">${esc(b.text)}</p><span class="tag">Strong as written</span></div>`}).join("")||"<p>No bullet points found. Start lines with - or •.</p>";
  return`<div class="card"><h2>Bullet rewrites</h2><p class="note">Rewrites never invent facts. Replace each <span class="ph">[bracket]</span> with something true.</p>
  <label style="font-weight:400"><input type="checkbox" id="weak"> Show weak bullets only</label><div id="bl" style="margin-top:12px">${bl}</div>
  <button class="ghost" id="copy" type="button">Copy improved resume</button></div>`;}

function atsPanel(r,role){
  const b=r.before,jd=b.jdk;
  return`<div class="card"><h2>ATS optimizer</h2><h3>Format and structure checks</h3><ul class="checks">${b.st.map(s=>`<li class="${s.ok?"":"bad"}">${s.n}</li>`).join("")}
  <li class="${b.words>=250&&b.words<=800?"":"bad"}">Length: ${b.words} words (aim for 250–800)</li><li class="${r.bullets.length>=5?"":"bad"}">${r.bullets.length} bullet points (aim for 5 or more)</li></ul>
  <h3 style="margin-top:18px">${role} keywords</h3><div class="chips">${b.terms.map(t=>`<span class="chip ${b.hits.includes(t)?"hit":"miss"}">${t}</span>`).join("")}</div>`
  +(jd?`<h3 style="margin-top:18px">Job description match: ${Math.round(jd.hit.length/Math.max(jd.k.length,1)*100)}%</h3><div class="chips">${jd.k.map(t=>`<span class="chip ${jd.hit.includes(t)?"hit":"miss"}">${esc(t)}</span>`).join("")}</div><p class="note">Outlined terms are missing. Add them only where they are true for you.</p>`:`<p class="note">Paste a job description to get a keyword match score.</p>`)+`</div>`;}

function polishPanel(r){
  const p=polish(LAST.text,r.bullets.map(x=>x.text));
  return`<div class="card"><h2>Polish dashboard</h2><div class="dials">${dial(p.pts,"elegance","after")}<p class="note" style="max-width:34ch">How clean and professional the writing reads, separate from the role score.</p></div>
  <ul class="checks" style="margin-top:16px">${p.notes.map(n=>`<li class="${n.ok?"":"bad"}">${esc(n.msg)}</li>`).join("")}</ul></div>`;}

function paper(text,tpl){
  const L=text.split("\n").map(l=>l.trim()).filter(Boolean),SEC=/^(education|skills|projects?|experience|internship|summary|certifications?|achievements)\b/i;let h="",ul=false;
  L.forEach((l,i)=>{const b=/^[-•]\s/.test(l);
    if(b&&!ul){h+="<ul>";ul=true}if(!b&&ul){h+="</ul>";ul=false}
    const m=l.match(/^([A-Za-z ]+):\s*(.+)$/);
    if(i===0)h+=`<h4>${esc(l)}</h4>`;
    else if(i===1&&/@/.test(l))h+=`<p class="ct">${esc(l)}</p>`;
    else if(b)h+=`<li>${ph(l.replace(/^[-•]\s*/,""))}</li>`;
    else if(m&&SEC.test(m[1]))h+=`<p><strong>${esc(m[1])}:</strong> ${esc(m[2])}</p>`;
    else if(SEC.test(l))h+=`<h5>${esc(l)}</h5>`;
    else h+=`<p>${esc(l)}</p>`;});
  return`<div id="paper" class="paper ${tpl}">${h}${ul?"</ul>":""}</div>`;}

function previewPanel(r){
  return`<div class="card"><h2 class="no-print">Resume preview</h2><div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
  <select id="pv-src" style="width:auto"><option value="imp">Improved bullets</option><option value="orig">Original text</option></select>
  <select id="pv-tpl" style="width:auto"><option value="classic">Classic template</option><option value="modern">Modern template</option></select>
  <button class="ghost" id="pv-print" type="button">Print or save as PDF</button></div>
  <div id="pv-box">${paper(r.improved,"classic")}</div><p class="note no-print">Fill every highlighted [bracket] with a true detail before you send this out.</p></div>`;}

function historyPanel(){const h=hist();
  return`<div class="card"><h2>Progress</h2><p class="note">Save a snapshot after each revision. Stored only in this browser.</p><button class="go" id="snap" type="button" style="margin:0 0 16px">Save snapshot</button>
  ${h.length?`<div>${h.map(x=>`<div class="bar"><span>${x.d}</span><div class="track"><i class="b" style="width:${x.b}%"></i><i class="a" style="width:${x.a}%"></i></div><span>${x.b} → ${x.a}</span></div>`).join("")}</div><button class="ghost" id="clr" type="button" style="margin-top:12px">Clear history</button>`:"<p>No snapshots yet.</p>"}</div>`;}

function aiPanel(){
  return`<div class="card ai-card"><h2>AI analysis</h2>
    <p class="note">Gemini evaluates the resume against your selected role and optional job description. AI assessments are separate from the rule-based ATS score.</p>
    <button class="go ai-run" id="ai-run" type="button">Analyze with Gemini</button>
    <div id="ai-result" aria-live="polite"><p class="note">Run a resume review, then start AI analysis when you're ready.</p></div>
  </div>`;}

function aiReport(data){
  const list=(items,renderItem=x=>esc(x))=>Array.isArray(items)&&items.length
    ?`<ul>${items.map(x=>`<li>${renderItem(x)}</li>`).join("")}</ul>`:"<p class=\"note\">None identified.</p>";
  const items=(values)=>list(values,x=>esc(x));
  const rows=(values,fields)=>list(values,x=>`<strong>${esc(x[fields[0]]||"")}</strong>${x[fields[1]]?` — ${esc(x[fields[1]])}`:""}${x[fields[2]]?`<p class="note">${esc(x[fields[2]])}</p>`:""}`);
  const rewrites=list(data.bulletRewrites,x=>`<div class="ai-rewrite"><p class="before">${esc(x.original||"")}</p><p class="after-t">${ph(x.suggested||"")}</p>${x.rationale?`<p class="note">${esc(x.rationale)}</p>`:""}</div>`);
  const sections=Array.isArray(data.sectionSuggestions)?data.sectionSuggestions.map(s=>`<h4>${esc(s.section||"Section")}</h4>${items(s.suggestions)}`).join(""):"";
  const jd=data.jobDescriptionMatch;
  return`<div class="ai-report">
    <div class="ai-score"><strong>${Number.isFinite(data.roleMatchScore)?Math.round(data.roleMatchScore):"—"}%</strong><span>AI role match</span></div>
    <p>${esc(data.overallAssessment||"")}</p>
    <h3>Role match</h3><p>${esc(data.roleMatchExplanation||"")}</p>
    <div class="ai-columns"><section><h3>Strengths</h3>${items(data.strengths)}</section><section><h3>Areas to improve</h3>${items(data.weaknesses)}</section></div>
    <h3>Technical skills</h3><p>${esc(data.technicalSkillsAssessment||"")}</p>
    <h3>Soft skills</h3><p>${esc(data.softSkillsAssessment||"")}</p>
    <h3>Relevant skills not evidenced</h3>${rows(data.missingSkills,["skill","reason"])}
    <h3>Projects and experience</h3><p>${esc(data.projectExperienceAssessment||"")}</p>
    <h3>Grammar and professional language</h3><p>${esc(data.grammarLanguage||"")}</p>
    <h3>Vague descriptions</h3>${rows(data.vagueDescriptions,["original","suggestion","rationale"])}
    <h3>Professional summary suggestion</h3><div class="ai-suggestion">${ph(data.professionalSummary||"")}</div>
    <h3>Improved bullet suggestions</h3>${rewrites}
    <h3>Skills recommendations</h3>${items(data.skillsRecommendations)}
    <h3>Achievement details to consider adding</h3>${items(data.achievementPrompts)}
    <h3>Role-specific section suggestions</h3>${sections||"<p class=\"note\">None identified.</p>"}
    ${jd?`<h3>Job description match: ${Number.isFinite(jd.score)?Math.round(jd.score):"—"}%</h3>
      <div class="ai-columns"><section><h4>Matching requirements</h4>${items(jd.matchingRequirements)}</section><section><h4>Missing or unclear requirements</h4>${rows(jd.missingRequirements,["requirement","reason"])}</section></div>
      <h4>Relevant keywords</h4>${items(jd.recommendedKeywords)}
      <p class="note">Only include a keyword if it accurately describes your real skills or experience. Missing requirements are not claims to add.</p>`:""}
    <p class="note">Suggestions are grounded in the supplied resume. Replace bracketed placeholders only with facts you can verify; do not claim skills or achievements you don't have.</p>
  </div>`;}

function wireHist(){
  const s=$("#snap");if(!s)return;
  s.onclick=()=>{const h=hist();h.push({d:new Date().toLocaleString([],{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"}),b:LAST.r.before.total,a:LAST.r.after.total});
    try{localStorage.setItem(HK,JSON.stringify(h.slice(-12)))}catch(e){}$("#tp-hi").innerHTML=historyPanel();wireHist();};
  const c=$("#clr");if(c)c.onclick=()=>{try{localStorage.removeItem(HK)}catch(e){}$("#tp-hi").innerHTML=historyPanel();wireHist();};}

function render(r,role){
  LAST={r,role,text:$("#resume").value};
  const T=[["ov","Overview",overview(r,role)],["bu","Bullets",bulletsPanel(r)],["ats","ATS and keywords",atsPanel(r,role)],["ai","AI analysis",aiPanel()],["po","Polish",polishPanel(r)],["pv","Resume preview",previewPanel(r)],["hi","Progress",historyPanel()]];
  $("#out").innerHTML=`<nav class="tabs">${T.map((t,i)=>`<button type="button" data-k="${t[0]}" aria-selected="${i==0}">${t[1]}</button>`).join("")}</nav>`+T.map((t,i)=>`<div class="tp" id="tp-${t[0]}" ${i?"hidden":""}>${t[2]}</div>`).join("");
  document.querySelectorAll(".tabs button").forEach(b=>b.onclick=()=>{
    document.querySelectorAll(".tabs button").forEach(x=>x.setAttribute("aria-selected",x===b));
    document.querySelectorAll(".tp").forEach(p=>p.hidden=p.id!=="tp-"+b.dataset.k);});
  $("#copy").onclick=e=>{navigator.clipboard.writeText(r.improved);e.target.textContent="Copied";};
  $("#weak").onchange=e=>$("#tp-bu").classList.toggle("weak",e.target.checked);
  const upd=()=>{$("#pv-box").innerHTML=paper($("#pv-src").value==="imp"?r.improved:LAST.text,$("#pv-tpl").value)};
  $("#pv-src").onchange=upd;$("#pv-tpl").onchange=upd;$("#pv-print").onclick=()=>window.print();
  $("#ai-run").onclick=()=>runAiAnalysis();
  wireHist();}

const SAMPLES=[
{n:"Asha (fresher, web)",role:"Web Developer",t:`Asha Rao | asha.rao@mail.com | +91 98765 43210
Education: B.Tech Computer Science, 2026
Skills: HTML, CSS, JavaScript
Projects
- Worked on a project for college.
- Responsible for the website frontend.
- Helped with testing various things.
- Built a responsive portfolio in React with 3 pages.`},
{n:"Ravi (backend)",role:"Software Developer",t:`Ravi K | ravi.k@mail.com | 9123456780
Education: B.E. Information Technology, 2025
Skills: Java, SQL, Git
Experience
- Built a Java library system used by 200 students.
- Did bug fixing in many modules.
- Worked on database stuff.
- Was part of the team that made APIs.
- Deployed REST API on Docker, cutting setup time by 40%.`},
{n:"Meera (analyst)",role:"Data Analyst",t:`Meera S | meera.s@mail.com | +91 90000 11111
Education: B.Sc Statistics, 2025
Skills: Excel, SQL, Power BI
Internship 2025
- Made reports for the team.
- Responsible for dashboards.
- Analyzed sales data in SQL and found 3 low-margin products.
- Helped with data cleaning.`},
{n:"Karan (ML)",role:"ML / AI Engineer",t:`Karan P | karan.p@mail.com | 9988776655
Education: B.Tech AI and Data Science, 2026
Skills: Python, TensorFlow, pandas
Projects
- Worked on a machine learning model.
- Trained a CNN in TensorFlow reaching 92% accuracy.
- Used Python for data work.
- Participated in a hackathon.`},
{n:"Neha (weak format)",role:"Software Developer",t:`Neha J
Hard-working team player seeking a good job.
Worked on many projects and did various tasks.
Good at programming and learning things fast.
- Handled coding work
- Part of a group project`}];

SAMPLES.forEach((s,i)=>$("#sample").add(new Option(s.n,i)));
Object.keys(ROLES).forEach(r=>$("#role").add(new Option(r,r)));
$("#sample").onchange=e=>{const s=SAMPLES[e.target.value];if(s){$("#resume").value=s.t;$("#role").value=s.role;}};
$("#run").onclick=()=>{const t=$("#resume").value;if(t.trim().length<30){$("#out").innerHTML='<div class="empty">Add your resume text first (at least a few lines).</div>';return;}
  render(analyse(t,$("#role").value,$("#jd").value),$("#role").value);};
$("#batch-btn").onclick=()=>{const rows=SAMPLES.map(s=>{const r=analyse(s.t,s.role,"");return`<tr><td>${s.n}</td><td>${s.role}</td><td>${r.before.total}</td><td>${r.after.total}</td><td>+${r.after.total-r.before.total}</td></tr>`}).join("");
  $("#out").innerHTML=`<div class="card"><h2>Before and after on 5 sample resumes</h2><table><tr><th>Resume</th><th>Role</th><th>Before</th><th>After</th><th>Gain</th></tr>${rows}</table>
  <p class="note">These are synthetic samples. Replace them with real resumes (with owners' permission) in the SAMPLES list in app.js.</p></div>`;};
