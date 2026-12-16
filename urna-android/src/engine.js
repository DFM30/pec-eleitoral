export const labels={A01:'Maioria simples',A02:'Maioria absoluta',A03:'Dois turnos (etapa atual)',A04:'Maioria qualificada',A06:'Voto em bloco',A07:'Voto limitado',A08:'Voto único não transferível',B01:'D’Hondt',B02:'Sainte-Laguë',B03:'Sainte-Laguë modificado',B04:'Hare',B05:'Droop',B06:'Imperiali'};
const fail=s=>{throw new Error(s)};
const str=(v,max=150)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const identifier=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const hex=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
export const uid=()=>crypto.randomUUID();
export function parseConfig(raw){if(typeof raw!=='string'||raw.length>100000)fail('Configuração excede o limite.');let c;try{c=JSON.parse(raw)}catch{fail('JSON inválido.')}return validateConfig(c,true)}
export function validateConfig(c,integrated=false){
 if(!c||!str(c.name)||!identifier(c.electionId)||!identifier(c.urnId)||!Array.isArray(c.contests)||c.contests.length<1||c.contests.length>50)fail('Configuração inválida.');
 if(integrated&&(c.type!=='PEC-CONFIG'||c.version!==1||!hex(c.key)))fail('Protocolo ou chave inválidos.');
 const ids=new Set();const contests=c.contests.map(x=>{
 if(!x||!identifier(x.id)||ids.has(x.id)||!str(x.name)||!Object.hasOwn(labels,x.method)||!integer(x.seats,1,10000)||!Number.isFinite(x.barrier)||x.barrier<0||x.barrier>100||!Array.isArray(x.parties)||x.parties.length<1||x.parties.length>300)fail('Cargo inválido ou método não suportado.');ids.add(x.id);
 if(['A01','A02','A03','A04'].includes(x.method)&&x.seats!==1)fail('Este método exige uma vaga.');
 const pids=new Set();const parties=x.parties.map(p=>{if(!p||!identifier(p.id)||pids.has(p.id)||!str(p.name))fail('Opção inválida ou repetida.');pids.add(p.id);return {id:p.id,name:p.name,color:typeof p.color==='string'&&/^#[0-9a-f]{6}$/i.test(p.color)?p.color:'#467568'}});
 let limit=x.method==='A06'?Math.min(x.seats,parties.length):1;
 if(x.method==='A07'){if(!integer(x.votesAllowed,1,Math.min(x.seats-1,parties.length)))fail('Voto limitado exige quantidade de votos explícita; a Central 0.1 ainda não envia esse campo.');limit=x.votesAllowed;}
 if(x.method==='A06'&&x.votesAllowed!==undefined){if(!integer(x.votesAllowed,1,Math.min(x.seats,parties.length)))fail('Limite de votos inválido.');limit=x.votesAllowed;}
 if(x.section!==undefined&&(typeof x.section!=='string'||x.section.length>150))fail('Seção inválida.');
 return {id:x.id,name:x.name,section:x.section||'',method:x.method,seats:x.seats,barrier:x.barrier,parties,limit,...(x.method==='A07'||x.method==='A06'?{votesAllowed:limit}:{})};
 });return {type:integrated?'PEC-CONFIG':'PEC-LOCAL',version:1,electionId:c.electionId,urnId:c.urnId,name:c.name,contests,...(integrated?{key:c.key}:{})};
}
export function openSession(config,integrated=false){const c=validateConfig(config,integrated);return {config:c,integrated,status:'open',ballots:0,results:c.contests.map(x=>({contestId:x.id,blank:0,votes:x.parties.map(p=>({id:p.id,votes:0}))})),envelope:null};}
export function cast(session,choices){if(session.status!=='open')fail('Urna encerrada.');if(!Array.isArray(choices)||choices.length!==session.config.contests.length||session.ballots>=1000000000)fail('Cédula incompleta ou limite excedido.');const results=session.results.map((r,i)=>{
 const c=session.config.contests[i],a=choices[i];if(!Array.isArray(a)||a.length>c.limit||new Set(a).size!==a.length||a.some(id=>!c.parties.some(p=>p.id===id)))fail('Seleção inválida.');
 return {...r,blank:r.blank+(a.length===0?1:0),votes:r.votes.map(v=>({...v,votes:v.votes+(a.includes(v.id)?1:0)}))};});return {...session,ballots:session.ballots+1,results};}
export const bytes=h=>Uint8Array.from(h.match(/../g),x=>parseInt(x,16));
export async function closeSession(s){if(s.status!=='open')fail('Urna encerrada.');const body={type:s.integrated?'PEC-BU':'PEC-LOCAL-BU',version:1,electionId:s.config.electionId,urnId:s.config.urnId,results:s.results,ballots:s.ballots};const payload=JSON.stringify(body);let envelope=payload;if(s.integrated){const key=await crypto.subtle.importKey('raw',bytes(s.config.key),{name:'HMAC',hash:'SHA-256'},false,['sign']);const sig=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload));const mac=Array.from(new Uint8Array(sig),x=>x.toString(16).padStart(2,'0')).join('');envelope=JSON.stringify({payload,mac});}return {...s,status:'closed',envelope};}
