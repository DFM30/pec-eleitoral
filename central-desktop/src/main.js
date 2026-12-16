import './style.css';
import {allocate, accept, methods} from './engine.js';
import QRCode from 'qrcode';
import {BrowserQRCodeReader} from '@zxing/browser';
import {jsPDF} from 'jspdf';
import {invoke,isTauri} from '@tauri-apps/api/core';
import {getCurrentWindow} from '@tauri-apps/api/window';
import {configFor,verifyReport,MAX_CODE} from './protocol.js';
import {encryptBackup,decryptBackup,validateBackup,parseCsv,csvResults} from './desktop-tools.js';
import {validateConfig} from './urna-protocol.js';


const root = document.querySelector('#app');
const uid = () => crypto.randomUUID();
const safeColor = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#5b7289';
const labels = {
  A01:'Maioria simples', A02:'Maioria absoluta', A03:'Dois turnos (1ª etapa)', A04:'Maioria qualificada',
  A06:'Voto em bloco', A07:'Voto limitado', A08:'Voto único não transferível',
  B01:'D’Hondt', B02:'Sainte-Laguë', B03:'Sainte-Laguë modificado', B04:'Hare', B05:'Droop', B06:'Imperiali'
};
const supportsVotesAllowed = new Set(['A06','A07']);
const appIcon = '<svg viewBox="0 0 96 96" aria-hidden="true"><rect x="8" y="14" width="80" height="66" rx="14" fill="#173553"/><path d="M20 56h56" stroke="#dfe9f4" stroke-width="4"/><path d="M27 48c6-8 13-14 21-17 9-3 18-2 28 4" fill="none" stroke="#dfe9f4" stroke-width="4" stroke-linecap="round"/><circle cx="30" cy="56" r="5" fill="#87a8c6"/><circle cx="42" cy="56" r="5" fill="#87a8c6"/><circle cx="54" cy="56" r="5" fill="#87a8c6"/><circle cx="66" cy="56" r="5" fill="#87a8c6"/><circle cx="78" cy="56" r="5" fill="#87a8c6"/><rect x="18" y="68" width="60" height="4" rx="2" fill="#87a8c6"/></svg>';

const party = (name='Partido A', color='#2868ba', votes=0) => ({ id: uid(), name, color, votes });
const contest = () => ({
  id: uid(),
  name: 'Parlamento',
  section: '',
  seats: 100,
  method: 'B01',
  barrier: 0,
  layout: 'arc',
  votesAllowed: 1,
  parties: [party('Partido A', '#2868ba', 350), party('Partido B', '#bd3948', 250)]
});

let state;
try { state = JSON.parse(localStorage.getItem('pec-central-v2')) || null; } catch {}
state ??= { sim: contest(), elections: [] };
let mode = 'sim';
let selected = null;
let notice = '';
let scanner = null;
let scannerEpoch = 0;
let qrFocus = null;
let receiveText = '';
let receiving=false;
let dark=localStorage.getItem('pec-theme')==='dark';
let storageSnapshot=localStorage.getItem('pec-central-v2');

const save = () => {
 const previous=storageSnapshot;
 try{if(localStorage.getItem('pec-central-v2')!==previous)throw Error('Dados alterados por outra janela. Reabra o aplicativo.');const next=JSON.stringify(state);localStorage.setItem('pec-central-v2',next);storageSnapshot=next;}
 catch(e){state=previous?JSON.parse(previous):{sim:contest(),elections:[]};throw Error('Não foi possível salvar. Operação revertida. '+e.message);}
};
async function saveFile(name,blob){
 if(isTauri()){const ok=await invoke('save_export',{name,data:Array.from(new Uint8Array(await blob.arrayBuffer()))});if(!ok)return false;notice='Arquivo salvo.';return true;}
 const url=URL.createObjectURL(blob);const a=el('a',null,{download:name,href:url});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);return true;
}
function pickFile(accept,max,fn){const f=el('input',null,{type:'file',accept});f.onchange=async()=>{try{const file=f.files[0];if(!file)return;if(file.size>max)throw Error('Arquivo excede o limite.');await fn(file);}catch(e){notice=e.message;render();}};f.click();}

const currentElection = () => state.elections.find(e => e.id === selected) || null;
const el = (tag, txt, attrs={}) => { const n=document.createElement(tag); if(txt!=null) n.textContent=txt; for(const [k,v] of Object.entries(attrs)) n.setAttribute(k,String(v)); return n; };
const add = (p, ...children) => { p.append(...children); return p; };
const card = (title='', subtitle='') => { const s=el('section', null, {class:'card'}); if(title){ add(s, el('h2', title)); if(subtitle) add(s, el('p', subtitle, {class:'muted'})); } return s; };
const button = (label, fn, kind='secondary', disabled=false) => { const b=el('button', label, {type:'button', class:kind}); b.disabled=!!disabled; b.onclick=async()=>{ try{ await fn(); }catch(e){ notice=e?.message||'Falha na operação.'; render(); } }; return b; };
const input = (value, attrs={}) => { const n=el('input', null, attrs); if(value!=null) n.value = value; return n; };
const copyText = async text => { if(!navigator.clipboard?.writeText)throw Error('Selecione e copie o texto manualmente.'); await navigator.clipboard.writeText(text); notice = 'Código copiado.'; render(); };

function stopScanner(){
  scannerEpoch++;
  try { scanner?.stop?.(); } catch {}
  scanner = null;
  for(const v of root.querySelectorAll('video')){ v.srcObject?.getTracks?.().forEach(t=>t.stop()); v.srcObject = null; }
}

function groupedContests(contests){
  const groups = [];
  for(const c of contests){
    const key = (c.section || '').trim() || 'Sem seção';
    let group = groups.at(-1)?.key===key?groups.at(-1):null;
    if(!group){ group = { key, items: [] }; groups.push(group); }
    group.items.push(c);
  }
  return groups;
}

function field(container, labelText, value, onChange, type='text', attrs={}){
  const lab = el('label');
  add(lab, el('span', labelText));
  const n = input(value, { type, ...attrs });
  n.onchange = () => {
    const next = type === 'number' ? Number(n.value) : n.value;
    try{onChange(next);save();render();}catch(e){notice=e.message;render();}
  };
  add(lab, n);
  add(container, lab);
  return n;
}

function choice(container, labelText, value, options, onChange){
  const lab = el('label');
  add(lab, el('span', labelText));
  const s = el('select');
  for(const [val, txt] of options) add(s, el('option', txt, {value:val}));
  s.value = value;
  s.onchange = () => { onChange(s.value); save(); render(); };
  add(lab, s);
  add(container, lab);
  return s;
}

function methodOptions(){ return methods.map(m => [m, labels[m] || m]); }

function renderContestEditor(c, parent, options={registered:false,index:0,election:null}){
  const s = card(options.registered ? `Cargo ${options.index+1}` : 'Configuração da simulação', options.registered ? 'Defina o cargo, sua posição e o método eleitoral.' : 'Ajuste livremente os votos e o formato do parlamento.');
  field(s, 'Nome do cargo / órgão', c.name, v=>c.name=(v||'Cargo').trim() || 'Cargo');
  if(options.registered) field(s, 'Seção / título', c.section || '', v=>c.section=v);
  field(s, 'Quantidade de vagas', c.seats, v=>{ if(!Number.isInteger(v)||v<1||v>10000) throw Error('Vagas: 1 a 10000.'); c.seats=v; if(c.method.startsWith('A') && ['A01','A02','A03','A04'].includes(c.method)) c.seats=1; if(c.votesAllowed>c.parties.length) c.votesAllowed=c.parties.length; }, 'number', {min:'1', max:'10000'});
  choice(s, 'Método eleitoral', c.method, methodOptions(), v=>{ c.method=v; if(['A01','A02','A03','A04'].includes(v)) c.seats=1; if(v==='A07' && (!Number.isInteger(c.votesAllowed) || c.votesAllowed<1)) c.votesAllowed=1; if(v==='A06' && (!Number.isInteger(c.votesAllowed) || c.votesAllowed<1)) c.votesAllowed=Math.min(c.seats, Math.max(1, c.parties.length)); });
  field(s, 'Cláusula de barreira (%)', c.barrier ?? 0, v=>{ if(!Number.isFinite(v)||v<0||v>100) throw Error('Barreira inválida.'); c.barrier=v; }, 'number', {min:'0', max:'100', step:'0.1'});
  choice(s, 'Visualização parlamentar', c.layout || 'arc', [['arc','Meia-lua'],['face','Confronto']], v=>c.layout=v);
  if(supportsVotesAllowed.has(c.method)){
    const max = c.method==='A06' ? Math.max(1, Math.min(c.seats, c.parties.length)) : Math.max(1, Math.min(Math.max(1,c.seats-1), c.parties.length));
    field(s, c.method==='A06' ? 'Votos permitidos por cédula' : 'Votos distintos permitidos por cédula', c.votesAllowed ?? 1, v=>{
      if(!Number.isInteger(v)||v<1||v>max) throw Error(`Esse método permite entre 1 e ${max} voto(s).`);
      c.votesAllowed=v;
    }, 'number', {min:'1', max:String(max)});
  }
  const actions = el('div', null, {class:'toolbar'});
  if(options.registered && options.election){
    add(actions,
      button('Subir', ()=>{ const arr=options.election.contests; if(options.index>0) [arr[options.index-1], arr[options.index]] = [arr[options.index], arr[options.index-1]]; save(); render(); }, 'secondary', options.index===0),
      button('Descer', ()=>{ const arr=options.election.contests; if(options.index<arr.length-1) [arr[options.index+1], arr[options.index]] = [arr[options.index], arr[options.index+1]]; save(); render(); }, 'secondary', options.index===options.election.contests.length-1),
      button('Excluir cargo', ()=>{ if(options.election.contests.length===1) throw Error('A eleição precisa ter pelo menos um cargo.'); options.election.contests.splice(options.index,1); save(); render(); }, 'danger')
    );
  }
  if(actions.childNodes.length) add(s, actions);
  add(parent, s);

  const partyCard = card('Opções / partidos', options.registered ? 'Essas opções serão distribuídas às urnas.' : 'No simulador, você pode digitar os votos manualmente.');
  for(const p of c.parties){
    const row = el('div', null, {class:'party-row'});
    const color = input(safeColor(p.color), {type:'color'});
    color.onchange = ()=>{ p.color = color.value; save(); render(); };
    const name = input(p.name, {type:'text', maxlength:'120','aria-label':'Nome da opção'});
    name.onchange = ()=>{ p.name = name.value.trim() || 'Opção'; save(); render(); };
    const acronym=input(p.acronym||'',{type:'text',maxlength:'24',placeholder:'Sigla','aria-label':'Sigla'});acronym.onchange=()=>{p.acronym=acronym.value.trim();save();render();};row.append(color, name, acronym);
    if(!options.registered){
      const votes = input(p.votes ?? 0, {type:'number', min:'0'});
      votes.onchange = ()=>{ const v=Number(votes.value); if(!Number.isSafeInteger(v)||v<0){notice='Votos inválidos.';render();return;} p.votes=v; save(); render(); };
      row.append(votes);
    }
    row.append(button('Remover', ()=>{ if(c.parties.length===1) throw Error('É necessário manter ao menos uma opção.'); c.parties=c.parties.filter(x=>x.id!==p.id); save(); render(); }, 'danger'));
    add(partyCard, row);
  }
  add(partyCard, button('+ Adicionar opção', ()=>{ if(c.parties.length>=300)throw Error('Limite de 300 opções.');c.parties.push(party('Nova opção','#557799',0)); save(); render(); }));
  add(partyCard,button('Importar opções CSV',()=>pickFile('.csv,text/csv',200000,async f=>{const rows=parseCsv(await f.text());if(!confirm('Substituir as opções deste cargo pelo CSV?'))return;c.parties=rows.map(p=>({...p,votes:options.registered?0:p.votes}));save();render();})),el('small','CSV UTF-8: nome;sigla;cor;votos. Na eleição registrada, os votos importados serão zerados.'));
  add(parent, partyCard);
}

function buildParliamentSvg(c, allocation){
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 740 420');
  const bg = document.createElementNS(svg.namespaceURI, 'rect');
  bg.setAttribute('width', '740'); bg.setAttribute('height', '420'); bg.setAttribute('rx', '18'); bg.setAttribute('fill', '#f6f9fc');
  svg.append(bg);
  const title = document.createElementNS(svg.namespaceURI, 'text');
  title.setAttribute('x', '24'); title.setAttribute('y', '38'); title.setAttribute('font-size', '22'); title.setAttribute('font-weight', '700'); title.setAttribute('fill', '#173553'); title.textContent = c.name;
  svg.append(title);
  const subtitle = document.createElementNS(svg.namespaceURI, 'text');
  subtitle.setAttribute('x', '24'); subtitle.setAttribute('y', '62'); subtitle.setAttribute('font-size', '14'); subtitle.setAttribute('fill', '#5b7289'); subtitle.textContent = `${c.seats} vagas • ${labels[c.method] || c.method}`;
  svg.append(subtitle);

  const seats = [];
  for(const row of allocation){ for(let i=0;i<row.seats;i++) seats.push(safeColor(row.color)); }
  while(seats.length < c.seats) seats.push('#dbe4ed');

  if(c.layout === 'face'){
    const perSide = Math.ceil(seats.length/2);
    const cols = Math.max(4, Math.ceil(Math.sqrt(perSide)));
    const rows = Math.ceil(perSide/cols);
    const cellW = 300/cols, cellH = 260/rows;
    seats.forEach((color, i)=>{
      const left = i < perSide;
      const idx = left ? i : i - perSide;
      const rect = document.createElementNS(svg.namespaceURI, 'rect');
      rect.setAttribute('x', String((left?32:408) + (idx%cols)*cellW));
      rect.setAttribute('y', String(110 + Math.floor(idx/cols)*cellH));
      rect.setAttribute('width', String(Math.max(8,cellW-4)));
      rect.setAttribute('height', String(Math.max(8,cellH-4)));
      rect.setAttribute('rx', '4');
      rect.setAttribute('fill', color);
      svg.append(rect);
    });
    const aisle = document.createElementNS(svg.namespaceURI, 'rect');
    aisle.setAttribute('x','348'); aisle.setAttribute('y','100'); aisle.setAttribute('width','44'); aisle.setAttribute('height','280'); aisle.setAttribute('rx','12'); aisle.setAttribute('fill','#eef3f8');
    svg.append(aisle);
  } else {
    const rings = Math.max(2, Math.ceil(Math.sqrt(seats.length / 4)));
    const points = [];
    let remaining = seats.length;
    for(let r=0;r<rings;r++){
      const ringCount = Math.max(1, Math.round(remaining / (rings-r)));
      for(let j=0;j<ringCount;j++){
        const angle = Math.PI + ((j+0.5) * Math.PI / ringCount);
        const radius = 70 + 220*(r+1)/rings;
        points.push([370 + radius*Math.cos(angle), 370 + radius*Math.sin(angle), angle]);
      }
      remaining -= ringCount;
      if(remaining<=0) break;
    }
    points.sort((a,b)=>a[2]-b[2]);
    seats.forEach((color, i)=>{
      const circle = document.createElementNS(svg.namespaceURI, 'circle');
      const [x,y] = points[i] || [370, 370, 0];
      circle.setAttribute('cx', String(x));
      circle.setAttribute('cy', String(y));
      circle.setAttribute('r', String(Math.max(1, Math.min(9, 115/Math.sqrt(seats.length)))));
      circle.setAttribute('fill', color);
      svg.append(circle);
    });
    
  }
  return svg;
}

async function exportResult(c, allocation, svg, asPdf){
  const canvas = document.createElement('canvas');
  canvas.width = 1400;
  canvas.height = 920 + allocation.length*42;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = '#173553'; ctx.font = 'bold 36px sans-serif'; ctx.fillText('PEC Eleitoral — Resultado', 40, 50);
  ctx.font = '24px sans-serif'; ctx.fillText(c.name, 40, 88);
  ctx.fillStyle = '#5b7289'; ctx.font = '18px sans-serif'; ctx.fillText(`${labels[c.method] || c.method} • ${c.seats} vagas • Barreira ${c.barrier || 0}%`, 40, 118);

  const copy = svg.cloneNode(true);
  copy.setAttribute('width', '1320'); copy.setAttribute('height', '720');
  const blobUrl = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], {type:'image/svg+xml'}));
  try {
    const img = new Image(); img.src = blobUrl; await img.decode(); ctx.drawImage(img, 40, 140, 1320, 720);
  } finally { URL.revokeObjectURL(blobUrl); }

  allocation.forEach((row, i)=>{
    const y = 890 + i*42;
    ctx.fillStyle = safeColor(row.color); ctx.fillRect(40, y-18, 20, 20);
    ctx.fillStyle = '#173553'; ctx.font = '20px sans-serif'; ctx.fillText(`${row.name}${row.acronym?' ('+row.acronym+')':''} — ${row.votes} votos — ${row.seats} vaga(s)`, 72, y, 1240);
  });

  if(asPdf){
    const pdf = new jsPDF({orientation:'portrait', unit:'px', format:[canvas.width, canvas.height]});
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, canvas.width, canvas.height);
    await saveFile('pec-resultado.pdf',pdf.output('blob'));
  } else {
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('Exportação PNG falhou.');await saveFile('pec-resultado.png',blob);
  }
}

function resultView(c, parent, votesOverride=null,status='SIMULAÇÃO'){
  let allocation;
  const parties = votesOverride || c.parties;
  try { allocation = allocate(parties, c.seats, c.method, c.barrier || 0); }
  catch(e){ add(parent, el('p', e.message, {class:'notice danger'})); return; }

  c={...c,name:`${c.name} — ${status}`};
  const s = card(c.name, `${labels[c.method] || c.method} • ${c.seats} vagas • Maioria absoluta: ${Math.floor(c.seats/2)+1}`);s.classList.add('result-card');
  const svg = buildParliamentSvg(c, allocation);
  add(s, svg);

  const table = el('table');
  const thead = el('thead'); const htr = el('tr'); ['Opção','Votos','% dos votos','Vagas'].forEach(t=>add(htr, el('th', t))); add(thead,htr); add(table,thead);
  const tbody = el('tbody');
  for(const row of allocation){
    const tr = el('tr');
    const name = el('td');
    const dot = el('span', '', {class:'dot'}); dot.style.background = safeColor(row.color);
    add(name, dot, document.createTextNode(row.name+(row.acronym?' ('+row.acronym+')':'')));
    const total=allocation.reduce((n,p)=>n+p.votes,0);add(tr, name, el('td', row.votes.toLocaleString('pt-BR')), el('td',total?(100*row.votes/total).toFixed(2).replace('.',',')+'%':'0%'),el('td', String(row.seats)));
    add(tbody, tr);
  }
  add(table, tbody);
  add(s, table,el('p',`Vagas distribuídas: ${allocation.reduce((n,p)=>n+p.seats,0)} de ${c.seats}`));
  add(s, el('div', `Empates e critérios finos ainda seguem regra provisória por ordem estável de ID.`, {class:'muted'}));
  const bar = el('div', null, {class:'toolbar'});
  add(bar, button('Exportar PNG', ()=>exportResult(c, allocation, svg, false), 'primary'), button('Exportar PDF', ()=>exportResult(c, allocation, svg, true), 'secondary'),button('Exportar CSV',()=>saveFile('pec-resultado.csv',new Blob([csvResults(c,allocation)],{type:'text/csv;charset=utf-8'}))),button('Modo projeção',()=>projectResult(s), 'secondary'));
  add(s, bar);
  add(parent, s);
}

function makeElection(){
  const c = contest();
  c.parties.forEach(p => p.votes = 0);
  return { id: uid(), name: 'Nova eleição', contests: [c], urns: [], reports: [], locked: false };
}

function electionStats(e){
  return { contests:e.contests.length, urns:e.urns.length, reports:e.reports.length, pending: Math.max(0, e.urns.length - e.reports.length) };
}

function summarizeResults(e, c){
  return c.parties.map(p => ({ ...p, votes: e.reports.reduce((sum, report)=>{
    const contestResult = report.results.find(r=>r.contestId===c.id);
    const vote = contestResult?.votes.find(v=>v.id===p.id);
    return sum + (vote?.votes || 0);
  }, 0) }));
}

function renderQrCode(container,title,raw){
 const box=card(title,'Privado: contém a chave da urna. Não publique este código.');
 const ta=el('textarea',null,{readonly:'',rows:'6',spellcheck:'false'});ta.value=raw;
 const img=el('img',null,{alt:title,class:'qr'});const fallback=el('p','');
 add(box,ta,button('Copiar código',()=>copyText(raw),'primary'),button('Selecionar texto',()=>{ta.focus();ta.select();}),img,fallback);
 QRCode.toDataURL(raw,{errorCorrectionLevel:'M',width:420,margin:4}).then(url=>{img.src=url}).catch(()=>{img.hidden=true;fallback.textContent='Código grande demais para um QR único. Copie o texto para importar na Urna.'});add(container,box);
}
function projectResult(s){
 const overlay=el('div',null,{class:'projection'});const clone=s.cloneNode(true);clone.querySelector('.toolbar')?.remove();const exit=button('Sair da apresentação',async()=>{overlay.remove();if(isTauri()){await getCurrentWindow().setFullscreen(false);}else if(document.fullscreenElement)await document.exitFullscreen();});add(overlay,exit,clone);document.body.append(overlay);
 if(isTauri())getCurrentWindow().setFullscreen(true).catch(()=>{});else overlay.requestFullscreen?.().catch(()=>{});
 const esc=event=>{if(event.key==='Escape'){document.removeEventListener('keydown',esc);exit.click();}};document.addEventListener('keydown',esc);exit.addEventListener('click',()=>document.removeEventListener('keydown',esc));
}
function appHeader(){
  const h = el('header');
  const icon = el('div', null, {class:'header-icon'}); icon.innerHTML = appIcon;
  const text = el('div', null, {class:'header-copy'});
  add(text, el('div','PEC ELEITORAL',{class:'eyebrow'}), el('h1','Central'), el('p','Desktop • 0.2.0 Pré-Alpha • Uso experimental'));
  add(h, icon, text);
  return h;
}

function renderSimMode(){
  const hero = card('Simular parlamento', 'Experimente livremente votos, cores, métodos e formatos de visualização.');
  add(hero, el('p', 'Esse modo é independente das urnas. Ele serve para projeções, estudos e simulações rápidas.'));
  add(root,hero);const split=el('div',null,{class:'sim-grid'}),edit=el('div'),results=el('div',null,{class:'sim-results'});renderContestEditor(state.sim,edit,{registered:false});resultView(state.sim,results);add(split,edit,results);add(root,split);
}

function renderElectionList(parent){
  const left = card('Eleições registradas', 'Cada eleição pode ter vários cargos, seções e urnas próprias.');
  add(left, button('+ Nova eleição', ()=>{ const e = makeElection(); state.elections.push(e); selected=e.id; save(); render(); }, 'primary'));
  if(!state.elections.length) add(left, el('p', 'Nenhuma eleição registrada ainda.', {class:'muted'}));
  for(const e of state.elections){
    const stats = electionStats(e);
    const item = el('div', null, {class:'election-item'});
    const meta = el('div', null, {class:'election-meta'});
    add(meta, el('strong', e.name), el('small', `${stats.contests} cargo(s) • ${stats.urns} urna(s) • ${stats.reports} boletim(ns)`));
    add(item, meta,
      button(selected===e.id?'Selecionada':'Abrir', ()=>{ selected=e.id; render(); }, selected===e.id?'primary':'secondary'),
      button('Excluir', ()=>{ if(e.urns.length||e.reports.length)throw Error('Eleição distribuída não pode ser excluída nesta versão.');if(!confirm(`Excluir a eleição "${e.name}"?`)) return; state.elections = state.elections.filter(x=>x.id!==e.id); if(selected===e.id) selected=state.elections[0]?.id||null; save(); render(); }, 'danger')
    );
    add(left, item);
  }
  add(parent, left);
}

function renderConfigMode(e, parent){
  const summary = card(e.name, 'Monte os cargos, seções e regras. Ao confirmar, a configuração fica bloqueada e pronta para gerar urnas.');
  const groups = groupedContests(e.contests);
  add(summary, el('p', `Organização atual: ${groups.map(g => `${g.key} (${g.items.length})`).join(' • ')}`));
  field(summary, 'Nome da eleição', e.name, v=>e.name=(v||'Eleição').trim()||'Eleição');
  add(parent, summary);

  e.contests.forEach((c,i)=>renderContestEditor(c, parent, {registered:true,index:i,election:e}));
  const actions = card('Finalizar configuração', 'Revise tudo antes de distribuir às urnas.');
  add(actions,
    button('+ Adicionar cargo', ()=>{ const c=contest(); c.parties.forEach(p=>p.votes=0); e.contests.push(c); save(); render(); }, 'secondary'),
    button('Confirmar configuração', ()=>{
      if(!e.contests.length) throw Error('Cadastre pelo menos um cargo.');
      for(const c of e.contests){
        if(!c.parties.length) throw Error(`O cargo "${c.name}" precisa ter opções.`);
        if(supportsVotesAllowed.has(c.method)){
          const max = c.method==='A06' ? Math.max(1,Math.min(c.seats,c.parties.length)) : Math.max(1,Math.min(Math.max(1,c.seats-1), c.parties.length));
          if(!Number.isInteger(c.votesAllowed) || c.votesAllowed<1 || c.votesAllowed>max) throw Error(`O cargo "${c.name}" tem votos permitidos inválidos.`);
        }
      }
      validateConfig({name:e.name,electionId:e.id,urnId:'preflight',contests:e.contests},false);configFor(e,{id:'preflight',key:'0'.repeat(64)});if(confirm('Bloquear a configuração desta eleição?')){ e.locked = true; save(); render(); }
    }, 'primary')
  );
  add(parent, actions);
}

function configEnvelope(e,u){return configFor(e,u);}
async function receiveReport(raw,election){
 if(receiving)throw Error('Já existe uma importação em andamento.');receiving=true;
 try{const current=state.elections.find(e=>e.id===election.id);if(!current?.locked)throw Error('Eleição indisponível.');const updated=await verifyReport(current,raw);if(state.elections.find(e=>e.id===current.id)!==current)throw Error('Eleição alterada durante a importação. Tente novamente.');state.elections=state.elections.map(e=>e.id===current.id?updated:e);save();notice='Boletim recebido com sucesso.';receiveText='';render();}finally{receiving=false;}
}
function receivePanel(e, parent){
  const panel = card('Receber boletins', 'A leitura pode ser feita por câmera ou pelo código textual copiado da urna.');
  const video = el('video', null, {playsinline:'', muted:''});
  video.hidden = true;
  const ta = el('textarea', null, {rows:'8', placeholder:'Cole aqui o conteúdo do boletim autenticado', spellcheck:'false',maxlength:String(MAX_CODE)});
  ta.value = receiveText;
  ta.oninput = ()=>receiveText=ta.value;
  add(panel,
    button('Ler QR pela câmera', async()=>{
      stopScanner();
      const epoch = ++scannerEpoch;
      video.hidden = false;
      let handled = false;
      const ctl = await new BrowserQRCodeReader().decodeFromVideoDevice(undefined, video, async(result, err, controls)=>{
        if(!result || handled || epoch !== scannerEpoch) return;
        handled = true;
        controls.stop();
        try { await receiveReport(result.getText(), e); } catch(error){ notice = error.message; render(); }
      });
      if(epoch!==scannerEpoch)ctl.stop();else scanner=ctl;
    }, 'primary'),
    button('Ler QR de uma imagem',()=>pickFile('image/png,image/jpeg,image/webp',8000000,async f=>{const url=URL.createObjectURL(f);try{const r=await new BrowserQRCodeReader().decodeFromImageUrl(url);await receiveReport(r.getText(),e);}finally{URL.revokeObjectURL(url);}})),
    button('Importar boletim JSON',()=>pickFile('.json,application/json',400000,async f=>receiveReport(await f.text(),e))),
    video,
    el('label','Importação manual do código textual'),
    ta,
    button('Validar código colado', ()=>receiveReport(receiveText, e), 'secondary')
  );
  add(parent, panel);
}

function renderLockedMode(e, parent){
  const stats = electionStats(e);
  const dashboard = card(e.name, 'Configuração bloqueada. Agora a Central atua como distribuidora de urnas e totalizadora.');
  const strip = el('div', null, {class:'stats-grid'});
  for(const [label, value] of [['Cargos', stats.contests], ['Urnas', stats.urns], ['Boletins recebidos', stats.reports], ['Pendentes', stats.pending]]){
    const box = el('div', null, {class:'stat-box'});
    add(box, el('strong', String(value)), el('span', label));
    add(strip, box);
  }
  const topBar = el('div', null, {class:'toolbar'});
  add(topBar,
    button('Gerar nova urna', ()=>{ if(e.urns.length>=1000)throw Error('Limite de urnas.');e.urns.push({id:uid(), key:Array.from(crypto.getRandomValues(new Uint8Array(32)), x=>x.toString(16).padStart(2,'0')).join('')}); save(); render(); }, 'primary'),
    button('Desbloquear configuração', ()=>{ if(!confirm('Voltar à edição apagará o fluxo de distribuição? Essa ação só é recomendada antes de usar urnas.')) return; e.locked=false; save(); render(); }, 'danger', e.urns.length>0 || e.reports.length>0)
  );
  add(dashboard, strip, topBar);
  add(parent, dashboard);

  const urns = card('Urnas autorizadas', 'Cada urna possui um QR próprio e um código textual equivalente.');
  if(!e.urns.length) add(urns, el('p', 'Nenhuma urna foi gerada ainda.', {class:'muted'}));
  e.urns.forEach((u, i)=>{
    const received = e.reports.some(r=>r.urnId===u.id);
    const item = el('div', null, {class:'urn-item'});
    add(item,
      el('strong', `Urna ${i+1}`),
      el('small', `${u.id}`),
      el('span', received?'Boletim recebido':'Aguardando boletim', {class:`pill ${received?'ok':'warn'}`}),
      button(qrFocus===u.id?'Ocultar código':'Mostrar código', async()=>{ qrFocus = qrFocus===u.id ? null : u.id; render(); }, 'secondary')
    );
    add(urns, item);
    if(qrFocus===u.id){
      const code = configEnvelope(e, u);
      const preview = card(`Código da urna ${i+1}`, 'Use o QR ou o texto equivalente. A urna também pode importar esse conteúdo manualmente.');
      add(urns, preview);
      renderQrCode(urns, `QR da urna ${i+1}`, code);
    }
  });
  add(parent, urns);

  receivePanel(e, parent);

  const partial = card('Parciais e resultados', 'A totalização cresce à medida que novos boletins são aceitos.');
  add(parent, partial);
  groupedContests(e.contests).forEach(group=>{
    const sec = card(group.key, '');
    group.items.forEach(c => resultView(c, sec, summarizeResults(e,c),e.urns.length&&e.reports.length===e.urns.length?'TODOS OS BOLETINS RECEBIDOS':`PARCIAL ${e.reports.length}/${e.urns.length}`));
    add(parent, sec);
  });
}

function renderElectionsMode(){
  const grid = el('div', null, {class:'layout-grid'});
  renderElectionList(grid);
  const detail = el('div', null, {class:'detail-column'});
  const e = currentElection();
  if(!e){ add(detail, card('Selecione uma eleição', 'Crie uma nova eleição ou abra uma existente para continuar.')); }
  else if(!e.locked) renderConfigMode(e, detail);
  else renderLockedMode(e, detail);
  add(grid, detail);
  add(root, grid);
}

function renderSettings(){
 const s=card('Configurações e backup','Os arquivos de backup incluem chaves privadas de urnas. Use uma senha forte e guarde o arquivo com segurança.');
 const pw=input('',{type:'password',autocomplete:'new-password',placeholder:'Senha do backup — mínimo 12 caracteres','aria-label':'Senha do backup'});
 add(s,pw,button('Salvar backup criptografado',async()=>{const raw=await encryptBackup(state,pw.value);if(raw.length>20000000)throw Error('Backup excede o limite.');await saveFile('pec-backup.pecbak',new Blob([raw],{type:'application/json'}));pw.value='';},'primary'),button('Restaurar backup',()=>{const password=pw.value;pickFile('.pecbak',20000000,async file=>{const next=await validateBackup(await decryptBackup(await file.text(),password));if(!confirm('Substituir TODOS os dados atuais por este backup? Uma cópia antiga pode perder boletins posteriores.'))return;if(state.elections.some(e=>e.reports.length)&&!confirm('Existem boletins recebidos neste computador. Confirma a substituição?'))return;state=next;save();selected=null;notice='Backup restaurado.';render();});}),el('p','AES-GCM com senha; os dados de trabalho ainda ficam no perfil local, sem criptografia própria. Não restaure cópias antigas em eleições ativas.'),button(dark?'Ativar tema claro':'Ativar tema escuro',()=>{dark=!dark;localStorage.setItem('pec-theme',dark?'dark':'light');render();}));add(root,s);
}
function render(){
 stopScanner();root.replaceChildren();document.documentElement.dataset.theme=dark?'dark':'light';
 const nav=el('nav',null,{class:'main-nav'});
 add(nav,appHeader(),button('Simular parlamento',()=>{mode='sim';render();},mode==='sim'?'primary':'secondary'),button('Registrar eleição / apuração',()=>{mode='elections';render();},mode==='elections'?'primary':'secondary'),button('Configurações / backup',()=>{mode='settings';render();},mode==='settings'?'primary':'secondary'),el('small','● Operação local • Sem servidor'));
 add(root,nav);if(notice)add(root,el('p',notice,{class:'notice',role:'status'}));
 if(mode==='sim')renderSimMode();else if(mode==='elections')renderElectionsMode();else renderSettings();
}
window.addEventListener('pagehide', stopScanner);
document.addEventListener('visibilitychange', ()=>{ if(document.hidden) stopScanner(); });
render();
