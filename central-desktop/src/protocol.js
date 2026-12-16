import {accept} from './engine.js';
import {validateConfig} from './urna-protocol.js';
export const MAX_CODE=100000;
const hex=/^[a-f0-9]{64}$/;
const bytes=h=>Uint8Array.from(h.match(/../g),x=>parseInt(x,16));
export function configFor(e,u){
 const c={type:'PEC-CONFIG',version:1,electionId:e.id,urnId:u.id,key:u.key,name:e.name,contests:e.contests};
 validateConfig(c,true);const text=JSON.stringify(c);if(text.length>MAX_CODE)throw Error('Configuração excede o limite do aplicativo Urna.');return text;
}
export async function verifyReport(e,raw){
 if(typeof raw!=='string'||!raw.trim()||raw.length>MAX_CODE)throw Error('Código ausente ou muito grande.');
 let env,b;try{env=JSON.parse(raw);b=JSON.parse(env.payload)}catch{throw Error('Código JSON inválido.');}
 if(!env||typeof env.payload!=='string'||typeof env.mac!=='string'||!hex.test(env.mac)||!b)throw Error('Envelope inválido.');
 if(typeof b!=='object'||Array.isArray(b))throw Error('Boletim inválido.');
 const u=e.urns.find(u=>u.id===b.urnId);if(!u||!hex.test(u.key))throw Error('Urna não autorizada.');
 const key=await crypto.subtle.importKey('raw',bytes(u.key),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('HMAC',key,bytes(env.mac),new TextEncoder().encode(env.payload)))throw Error('Autenticação do boletim falhou.');
 const next=accept(e,b);
 if(!Number.isSafeInteger(b.ballots)||b.ballots<0||b.ballots>1000000000)throw Error('Total de cédulas inválido.');
 for(const c of e.contests){
  const r=b.results.find(x=>x.contestId===c.id), limit=c.method==='A06'?(c.votesAllowed??Math.min(c.seats,c.parties.length)):c.method==='A07'?c.votesAllowed:1;
  if(!Number.isSafeInteger(limit)||limit<1||!Number.isSafeInteger(r.blank)||r.blank<0||r.blank>b.ballots)throw Error('Contagem incompatível.');
  const nonblank=b.ballots-r.blank; const total=r.votes.reduce((s,v)=>s+v.votes,0);
  if(r.votes.some(v=>v.votes>nonblank)||total<nonblank||total>nonblank*limit)throw Error('Votos incompatíveis com o total de cédulas.');
 }
 return {...next,reports:[...e.reports,{...b,envelope:raw}]};
}
