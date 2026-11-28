// node --import tsx scripts/folha-elenco.mjs <diretório-novo>
// Usa as fontes do checkout e rsvg-convert (librsvg); não usa rede, GPU ou processo do jogo.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { NullEngine, Scene } from '@babylonjs/core';
import { avatarMaterials, buildAvatar } from '../packages/avatars/src/build.ts';
import { portraitSvg } from '../packages/avatars/src/portrait.ts';
import { AVATARS } from '../packages/avatars/src/spec.ts';
import { ROSTER } from '../packages/shared/src/roster.ts';
import { miniatura } from './folha-malhas.ts';

const [dest] = process.argv.slice(2);
if (!dest || process.argv.length!==3) throw Error('Uso: node --import tsx scripts/folha-elenco.mjs DIRETÓRIO-NOVO');
const out=resolve(dest);
if(existsSync(out)) throw Error('O diretório de saída deve ser novo: '+out);
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const nomes={rogerio:'Rogério',aurelio:'Áurelio'};
const mono='Andale Mono,DejaVu Sans Mono,monospace', sans='Verdana,DejaVu Sans,sans-serif';
const text=(x,y,s,size=16,c='#182e3b',weight=400,family=sans)=>`<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" font-weight="${weight}" fill="${c}">${xml(s)}</text>`;
const rect=(x,y,w,h,fill,rx=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
const words=(s,n)=>{const rows=['']; for(const w of s.split(' ')){let i=rows.length-1; if(rows[i]&&rows[i].length+w.length+1>n)rows.push(w);else rows[i]+=(rows[i]?' ':'')+w;} return rows;};
const propNames={'suit':'terno','kpi-aura':'aura de KPI','espresso':'espresso','retro-pc':'PC retrô','headset-left':'headset E','headset-right':'headset D','holo-tablet':'tablet holográfico','hud-visor':'visor HUD','drone-anima':'drone Anima','drone-forge':'drone Forge','drone-advisor':'drone Advisor','hoodie':'moletom','thin-glasses':'óculos finos','goatee':'cavanhaque','grey-temples':'têmporas grisalhas','plaid-shirt':'camisa xadrez','stubble':'barba estilizada','wired-earbuds':'fone com fio','half-blazer':'meio blazer','architect-helmet':'meio capacete','turtleneck':'gola alta','neon-ruler':'régua neon','rgb-glasses':'óculos RGB','hoverboard':'hoverboard','silicon-armor':'armadura de silício','pg-shield':'escudo PostgreSQL','hammer':'martelo','utility-belt':'cinto de utilidades','angular-badge':'emblema Angular','sql-badge':'emblema SQL','holo-stopwatch':'cronômetro holográfico','aws-clipboard':'prancheta AWS','cyber-magnifier':'lupa cibernética','reopened-stamp':'carimbo REOPENED'};
function collect(){
  const engine=new NullEngine(), scene=new Scene(engine);
  if(new Set(ROSTER.map(c=>c.id)).size!==ROSTER.length || Object.keys(AVATARS).length!==ROSTER.length)throw Error('Elenco divergente.');
  try{const mats=avatarMaterials(scene);return ROSTER.map(({id,name,role,supreme},idx)=>{
    const spec=AVATARS[id], obj=buildAvatar(scene,id,mats), portrait=portraitSvg(id);
    if(!portrait.includes(`data-character="${id}"`) || obj.props.size!==spec.props.length)throw Error(`Cobertura: ${id}`);
    for(const p of spec.props){
      const meshes=obj.props.get(p);
      if(!meshes?.length || !meshes.every(m=>m.getTotalVertices()>0))throw Error(`Acessório sem geometria: ${id}/${p}`);
    }
    const model=miniatura(obj), count=obj.meshes.length;
    obj.root.dispose(false,false);
    return {id,name:nomes[id]??name,role,gag:supreme.name,ordinal:idx+1,props:spec.props,accent:spec.accent,model,count,portrait};
  });}finally{engine.dispose();}
}
// Estudos deliberadamente não humanos; estes desenhos não entram em AVATARS, ROSTER ou nas regras.
const concepts=[
  {id:'A',name:'Marco Aurélio',props:'bússola prismática · capa plissada',color:'#e7b3ff',art:`<g stroke-linejoin="round"><path d="M36 51 19 89 42 83 51 92 61 82 78 89 65 51Z" fill="#745291"/><path d="m39 54-11 29 16-11 6 12 7-13 12 10-9-26" fill="#ab7bdd"/><path d="m33 67 3 20 11 0 3-18m2 0 4 18 11 0 1-21" fill="#394a69"/><path d="M34 82h13v8H30q-2-5 4-8m21 0h13l5 8H55Z" fill="#222e49"/><path d="M34 48 50 43 66 49 64 70 50 76 36 69Z" fill="#b894f2"/><path d="m50 52 7 7-7 8-7-8Z" fill="#fff3af"/><path d="m31 49-10 9 4 6 14-8m25-5 10 8-3 7-12-10" fill="#b894f2"/><path d="M30 25 39 15 53 11 68 22 73 37 62 49 44 52 29 40Z" fill="#b593ea"/><path d="m34 28 15-8 18 6 1 11-13 9-18-5Z" fill="#273a55"/><path d="m41 31 6-2 1 4-6 2m15-6 6 2-1 4-6-2" fill="#a3f7df"/><circle cx="78" cy="63" r="10" fill="#354864" stroke="#ffe7a2" stroke-width="2"/><path d="m80 55-1 8-6 6 2-8Z" fill="#ffe7a2"/><path d="m43 15 8-10 10 15-9-3Z" fill="#e2caff"/></g>`},
  {id:'B',name:'Marcos',props:'carretel de luz · mochila modular',color:'#8ee2c1',art:`<g stroke-linejoin="round"><path d="M27 41h15v30H24q-6-11 3-30Z" fill="#e88752"/><rect x="29" y="36" width="11" height="27" rx="4" fill="#60968a"/><path d="m33 68 1 16-5 5h17l3-18m4 0 3 18h16l-5-7V68Z" fill="#334b50"/><path d="M34 49q15-6 30 0l4 18q-15 11-36 0Z" fill="#56b9a0"/><rect x="39" y="55" width="18" height="11" rx="3" fill="#2e6863"/><path d="M42 59h11m-11 4h6" stroke="#f9de82" stroke-width="2"/><path d="M35 54 23 59l2 8 15-5m22-8 13 0 0 8-12 2" fill="#7fdac0"/><rect x="26" y="20" width="46" height="29" rx="11" fill="#a0e0c2"/><path d="M26 31q21-6 46-1v8q-23 8-46-1Z" fill="#26484b"/><path d="m35 33 7-1m11 0 8 1" stroke="#fce594" stroke-width="3" stroke-linecap="round"/><path d="M51 20v-8l9-4" fill="none" stroke="#446c66" stroke-width="3"/><circle cx="61" cy="8" r="4" fill="#ffbd72"/><g transform="rotate(20 77 64)"><rect x="69" y="58" width="16" height="15" rx="3" fill="#f6b86b"/><path d="M71 61h12m-12 4h12m-12 4h12" stroke="#ee8159" stroke-width="2"/><path d="M68 57h18m-18 16h18" stroke="#395c5a" stroke-width="4" stroke-linecap="round"/></g><path d="M81 72q9 6 4 11t8 2" fill="none" stroke="#fabb65" stroke-width="2"/></g>`}
];
const cardW=296, step=310, left=40, width=1616;
const legend=a=>a.props.map(p=>propNames[p]??p).join(' · ');
const nestedPortrait=a=>a.portrait.replace(/^<svg[^>]*>/,'').replace(/<\/svg>$/,'');
function card(x,y,a,tag){
  const inner=nestedPortrait(a);
  return `<g transform="translate(${x} ${y})">`+rect(0,0,cardW,221,'#ffffff',12)+rect(0,0,cardW,6,a.accent,2)
    +text(12,29,tag,12,'#415a66',700,mono)+text(12,55,a.name,24,'#152b36',700)
    +rect(10,65,276,109,'#e5edf1',9)+`<ellipse cx="85" cy="166" rx="42" ry="3" fill="#c5d1d9"/><image x="21" y="64" width="124" height="111" xlink:href="data:image/png;base64,${a.model}"/><svg x="174" y="69" width="94" height="94" viewBox="0 0 100 100">${inner}</svg>`
    +words(legend(a),37).map((s,i)=>text(12,190+i*14,s,12,'#273e49')).join('')+'</g>';
}
function conceptCard(x,y,c){return `<g transform="translate(${x} ${y})">`+rect(0,0,cardW,221,'#edf2f2',12)+rect(0,0,cardW,6,c.color,2)+text(12,29,`ESTUDO ${c.id}  /  SEM SLOT`,12,'#53616a',700,mono)+text(12,55,c.name,24,'#152b36',700)+rect(10,65,276,109,'#d9e3e8',9)+`<svg x="89" y="64" width="118" height="109" viewBox="0 0 100 100">${c.art}</svg>`+text(12,196,c.props,13,'#273e49')+'</g>';}
const seq=n=>String(n).padStart(2,'0');
{
 const current=collect(), focus=current.find(a=>a.id==='suleiman');
 if(!focus) throw Error('O elenco não contém o detalhe editorial: suleiman.');
 const band=210+Math.ceil(current.length/5)*232, height=band+491;
 let svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`+rect(0,0,width,height,'#f1f0ea')+rect(0,0,width,144,'#152d39')+text(40,39,'SEPTOWER    /    CADERNO DE ARTE    ·    FOLHA 01',16,'#89dccc',700,mono)+text(40,91,'Os bonecos da arena',49,'#f8f5e9',700)+text(41,122,'À esquerda de cada dupla: malha 3D do jogo, projetada em CPU. À direita: retrato SVG usado no controle.',18,'#d6e6e8');
 svg+=text(40,181,'01   ELENCO JOGÁVEL',22,'#173a43',700)+text(395,180,`${current.length} opções na ordem de seleção da arena de salas. As imagens vêm dos arquivos locais, não de uma partida ao vivo.`,16,'#39515b');
 current.forEach((a,i)=>{svg+=card(left+(i%5)*step,198+Math.floor(i/5)*232,a,`ELENCO ${seq(a.ordinal)}  /  ${a.id}`);});
 svg+=`<g transform="translate(0 ${band-674})">`+rect(0,674,width,405,'#233c49')+text(40,714,'02   DETALHE DO CONTROLE',23,'#bbebda',700)+text(40,741,'Ampliação dos mesmos arquivos do card; não é um modelo alternativo.',15,'#dae5e8')+text(970,714,'03   CONCEITOS FICCIONAIS',23,'#e6d0f0',700)+text(970,741,'Estudos gráficos, sem pessoa retratada ou vínculo com Áurelio.',15,'#dae5e8');
 svg+=rect(40,762,916,221,'#e5edf1',12)+`<image x="48" y="769" width="205" height="205" xlink:href="data:image/png;base64,${focus.model}"/><svg x="283" y="780" width="182" height="182" viewBox="0 0 100 100">${nestedPortrait(focus)}</svg>`+text(510,817,`ELENCO ${seq(focus.ordinal)} / DETALHE`,13,'#47636b',700,mono)+text(510,859,focus.name,32,'#152b36',700)+words(legend(focus),35).map((s,i)=>text(510,895+i*22,s,16)).join('');
 concepts.forEach((c,i)=>{svg+=conceptCard(left+(i+3)*step,762,c);});
 svg+=text(40,1023,'A arte dos personagens não altera habilidades, número de jogadores ou vagas.',16,'#e2ebed')+text(970,1023,'Sem retrato no controle, avatar 3D ou mecânica.',17,'#e2ebed')
 +text(40,1117,'LEITURA',14,'#44746d',700,mono)+text(148,1117,'Luz e pose são de estúdio. O índice e os identificadores de todos os acessórios estão em elenco.txt.',17)+text(148,1145,'Arte procedural. Nenhuma fotografia foi usada na geração da folha.',16,'#52666d')+'</g></svg>';
 const lines=['SEPTOWER — inventário de arte offline','Ordem da lista de seleção, não assentos simultâneos. Grafia da folha: Rogerio → Rogério; Aurelio → Áurelio.',
   'Fonte: arquivos do checkout no instante da exportação; não implica implantação ou publicação.',
   'LISTA: packages/shared/src/roster.ts [ROSTER]. Controle: apps/controller/src/main.ts seleciona por ROSTER e usa portraitUrl(c.id).',
   'ARENA: apps/arena/src/main.ts e scene.ts → packages/avatars/src/crew.ts → buildAvatar. Refere-se à arena de salas, não ao duelo LAN independente.',
   'ARTE: packages/avatars/src/spec.ts (AVATARS), build.ts (malhas), portrait.ts (retrato). Sem alteração nas regras.',
   'MÉTODO: projeção em CPU dos índices/cores/posições das malhas reais e inclusão do SVG gerado pelo controle. Luz, câmera e pose de estúdio, sem WebGL/PBR da arena.',
   'PAPEL e PIADA são ficção do elenco, não biografias, realizações profissionais ou relatos de incidentes reais.',
   '','SLOT | ID | NOME | PAPEL NO JOGO | PIADA DO JOGO | MALHAS 3D | PROPS (IDs do jogo) | LEGENDA'];
 for(const a of current)lines.push(`${seq(a.ordinal)} | ${a.id} | ${a.name} | ${a.role} | ${a.gag} | ${a.count} | ${a.props.join(', ')} | ${legend(a)}`);
 lines.push('','CONCEITOS FICCIONAIS — sem ID, vaga, retrato de controle, modelo do jogo, habilidades ou biografia.'); for(const c of concepts)lines.push(`${c.id} | ${c.name} | ${c.props}`);
 lines.push('São rótulos de estudos gráficos independentes, não de pessoas identificadas. Não se estabelece equivalência com Áurelio.');
 mkdirSync(out,{recursive:true});
 execFileSync('rsvg-convert',['--format=png','--output',join(out,'elenco.png')],{input:svg});writeFileSync(join(out,'elenco.txt'),lines.join('\n')+'\n');
 console.log(join(out,'elenco.png')); console.log(join(out,'elenco.txt'));
}
