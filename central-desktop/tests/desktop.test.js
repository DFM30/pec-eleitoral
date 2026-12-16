import test from 'node:test';
import assert from 'node:assert/strict';
import {configFor,verifyReport} from '../src/protocol.js';
import {encryptBackup,decryptBackup,validateBackup,parseCsv,csvResults} from '../src/desktop-tools.js';
import {parseConfig,openSession,cast,closeSession} from '../src/urna-protocol.js';
const c={id:'cargo',name:'Senado',section:'Legislativo',seats:2,method:'A06',votesAllowed:2,barrier:0,layout:'arc',parties:[{id:'a',name:'A',color:'#113355',votes:0},{id:'b',name:'B',color:'#aa3355',votes:0},{id:'c',name:'C',color:'#118855',votes:0}]};
const u={id:'urna1',key:'ab'.repeat(32)};
const e={id:'eleicao',name:'Teste',locked:true,contests:[c],urns:[u],reports:[]};
async function sample(){let s=openSession(parseConfig(configFor(e,u)),true);s=cast(s,[['a','b']]);s=cast(s,[['a']]);s=cast(s,[[]]);return (await closeSession(s)).envelope;}
async function sign(b){const payload=JSON.stringify(b),key=await crypto.subtle.importKey('raw',Uint8Array.from({length:32},()=>171),{name:'HMAC',hash:'SHA-256'},false,['sign']);return JSON.stringify({payload,mac:Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload))).toString('hex')});}
test('Protocolo v1: integração com motor original da Urna 0.1.1, voto em bloco e branco',async()=>{const next=await verifyReport(e,await sample());assert.equal(next.reports[0].ballots,3);assert.equal(next.reports[0].results[0].blank,1);assert.deepEqual(next.reports[0].results[0].votes.map(v=>v.votes),[2,1,0]);});
test('Reenvio do mesmo boletim é rejeitado',async()=>{const raw=await sample();await assert.rejects(verifyReport(await verifyReport(e,raw),raw),/duplicado/);});
test('Adulteração de payload e urna não autorizada são rejeitadas',async()=>{const x=JSON.parse(await sample());let b=JSON.parse(x.payload);b.ballots++;x.payload=JSON.stringify(b);await assert.rejects(verifyReport(e,JSON.stringify(x)),/Autenticação/);b.urnId='intrusa';await assert.rejects(verifyReport(e,await sign(b)),/não autorizada/);});
test('Mesmo com HMAC válido, votos impossíveis são rejeitados',async()=>{const b=JSON.parse(JSON.parse(await sample()).payload);b.results[0].votes[0].votes=3;await assert.rejects(verifyReport(e,await sign(b)),/incompatíveis/);});
test('Voto limitado exige regra coerente',()=>{assert.throws(()=>configFor({...e,contests:[{...c,method:'A07',votesAllowed:2}]},u));});
test('Backup AES-GCM: restauração e revalidação do boletim',async()=>{const state={sim:c,elections:[await verifyReport(e,await sample())]};const raw=await encryptBackup(state,'senha-de-teste-123');assert.ok(!raw.includes(u.key));assert.deepEqual(await validateBackup(await decryptBackup(raw,'senha-de-teste-123')),state);await assert.rejects(decryptBackup(raw,'senha-errada-123'));});
test('Backup com boletim duplicado ou sem envelope rejeitado',async()=>{const next=await verifyReport(e,await sample());await assert.rejects(validateBackup({sim:c,elections:[{...next,reports:[...next.reports,...next.reports]}]}));await assert.rejects(validateBackup({sim:c,elections:[{...next,reports:[{...next.reports[0],envelope:undefined}]}]}));});
test('CSV lê acentos e aspas, preserva sigla, bloqueia números inválidos e neutraliza fórmulas',()=>{const a=parseCsv('nome;sigla;cor;votos\n"Partido; A";PA;#123456;30');assert.equal(a[0].name,'Partido; A');assert.equal(a[0].acronym,'PA');assert.throws(()=>parseCsv('nome;sigla;cor;votos\nX;X;#123456;-1'));assert.ok(csvResults(c,[{...a[0],name:'=1+1',seats:1}]).includes("'=1+1"));});
