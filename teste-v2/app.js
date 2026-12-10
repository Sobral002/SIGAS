import {makeHistoryXlsx} from './history-xlsx.js?v=28';
import {reportOps,aggregateReports,pieChart,barsChart,monthlyChart} from './reports.js?v=28';
const $=id=>document.getElementById(id);
let pedidoAtivo=null;
let db=null, perfil=null, unidades=[], hist=[], pedidos=[], profiles=[], page='geral', busy=false, ready=false;
const tz='America/Fortaleza', preview=/\/teste-v2\/?(?:index\.html)?$/.test(location.pathname);
const el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n};
let msgTimer=null;
function msg(t='',ok=false){
 if(msgTimer!==null){clearTimeout(msgTimer);msgTimer=null;}
 const n=$('msg');n.classList.toggle('ok',ok);
 $('msgText').textContent=t;n.hidden=!t;
 if(t)msgTimer=setTimeout(()=>msg(),ok?5000:10000);
}
$('msgClose').onclick=()=>msg();
const check=r=>{if(r.error)throw r.error;return r.data};
const rpc=async(n,p)=>check(await db.rpc(n,p));
const errorText=e=>e?.message||String(e);
const run=fn=>async e=>{e?.preventDefault();if(busy)return;busy=true;msg();try{await fn(e)}catch(err){console.error(err);msg(errorText(err))}finally{busy=false}};
const labels={consumo:'Registrar consumo',recolher:'Receber seco na SME',troca:'Registrar troca pelo fornecedor',transportar:'Enviar à escola rural',entregar:'Registrar chegada à escola',confirmar:'Confirmar recebimento',cancelar_pedido:'Cancelar quantidade pedida',cadastro:'Cadastro de unidade',pedido:'Pedido ao fornecedor'};
const campos={secos:'Secos na unidade',cheios:'Cheios na unidade',secos_sme:'Secos na SME',cheios_sme:'Cheios na SME',transito:'Em transporte',pedidos:'Pedidos em aberto',entrega:'Aguardando confirmação'};
const icones={count:'school',secos:'cylinder',cheios:'flame',secos_sme:'warehouse',cheios_sme:'warehouse',transito:'truck',pedidos:'clipboard',entrega:'clock'};
const operacoes={consumo:['flame','Nenhum botijão cheio na unidade.'],recolher:['warehouse','Nenhum seco disponível na escola rural.'],troca:['repeat','Necessário pedido em aberto e secos disponíveis.'],transportar:['truck','Nenhum cheio reservado na SME.'],entregar:['pin','Nenhum botijão em transporte.'],confirmar:['check','Nenhuma entrega aguardando confirmação.'],cancelar_pedido:['cancel','Nenhum pedido em aberto.']};
const nav=[['GERENCIAMENTO',[['geral','Visão geral','dashboard'],['unidades','Unidades escolares','school'],['estoque','Controle de estoque','boxes'],['sme','Consumo próprio SME','building']]],['DISTRIBUIÇÃO',[['rotas','Rotas e Distribuição Semanal','calendar'],['pedidos','Pedidos ao fornecedor','clipboard'],['rural','Distribuição rural','truck'],['entregas','Confirmação de entregas','check']]],['ADMINISTRAÇÃO',[['historico','Histórico de movimentações','history'],['relatorios','Relatórios gerenciais','chart'],['usuarios','Usuários e acessos','users'],['config','Configurações','settings']]]];
const schoolPages=new Set(['geral','estoque','historico','config']);
const canOpenPage=id=>!!perfil&&(perfil.admin===true||schoolPages.has(id));
function syncAccess(){const admin=perfil?.admin===true;$('page-usuarios').inert=!admin;if(!admin){$('page-usuarios').hidden=true;$('profiles').replaceChildren();}}
const zoneName=z=>({urbana:'Zona urbana',rural:'Zona rural',secretaria:'Consumo próprio da SME'}[z]||z);
const place=z=>z==='urbana'?'Entrega direta na escola':'Entrega na SME';
const sum=(a,k)=>a.reduce((s,u)=>s+(Number(u[k])||0),0);
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const nome=id=>unidades.find(u=>u.id===id)?.nome||id||'—';
const fmt=d=>new Date(d).toLocaleString('pt-BR',{timeZone:tz});
function dateKey(d=new Date()){const p=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(d));return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-')}
function addDate(k,n){const d=new Date(k+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function dow(k){return new Date(k+'T12:00:00Z').getUTCDay()}
function monday(k){return addDate(k,-((dow(k)+6)%7))}
function nextRoute(k){for(let i=0;i<7;i++){let d=addDate(k,i);if([1,3,5].includes(dow(d)))return d}}
const shortDate=k=>k.slice(8,10)+'/'+k.slice(5,7), fullDate=k=>shortDate(k)+'/'+k.slice(0,4);
let week=monday(dateKey()), selected=nextRoute(dateKey()); if(monday(selected)!==week)week=monday(selected);
const demanda=u=>Math.max(0,(u.zona==='rural'?u.secos_sme:u.secos)-u.pedidos);
function limite(u,k){switch(k){case 'consumo':return u.cheios;case 'recolher':return u.zona==='rural'?u.secos:0;case 'troca':return Math.min(u.pedidos,u.zona==='rural'?u.secos_sme:u.secos);case 'transportar':return u.zona==='rural'?u.cheios_sme:0;case 'entregar':return u.zona==='rural'?u.transito:0;case 'confirmar':return u.entrega;case 'cancelar_pedido':return u.pedidos;default:return 0}}
function indicator(k,label,value){let d=el('div','','estoque-item estoque-'+k), l=el('span','','estoque-label');l.append(iconNode(icones[k]||'boxes'),document.createTextNode(label));d.append(l,el('strong',value));return d}
function empty(t){return el('p',t,'empty')}
function row(a,b,detail){const d=el('div','','rowline'), x=el('div');x.append(el('strong',a));if(detail)x.append(el('div',detail,'muted'));d.append(x,el('strong',b));return d}
function showPage(id){if(!canOpenPage(id))return;page=id;document.querySelectorAll('.page').forEach(n=>n.hidden=n.id!=='page-'+id);document.querySelectorAll('.nav-link').forEach(n=>{n.classList.toggle('active',n.dataset.page===id);if(n.dataset.page===id)n.setAttribute('aria-current','page');else n.removeAttribute('aria-current')});$('titulo').textContent=nav.flatMap(g=>g[1]).find(x=>x[0]===id)?.[1]||'Visão geral';if(matchMedia('(max-width:680px)').matches)collapse(true);if(id==='rotas')renderRoutes();if(id==='historico')renderHistory();if(id==='relatorios')renderReports();window.scrollTo(0,0)}
function collapse(v){$('app').classList.toggle('collapsed',v);$('menuToggle').setAttribute('aria-expanded',String(!v));$('overlay').hidden=v}
function buildNav(){const out=[];for(const [group,items] of nav){const available=items.filter(([id])=>canOpenPage(id));if(!available.length)continue;out.push(el('div',!perfil.admin&&group==='ADMINISTRAÇÃO'?'CONTA E HISTÓRICO':group,'nav-group'));for(const [id,title,icon] of available){const b=el('button','','nav-link');b.type='button';b.dataset.page=id;b.append(iconNode(icon,'nav-icon'),el('span',title));b.onclick=()=>showPage(id);out.push(b)}}$('nav').replaceChildren(...out)}
async function fetchAll(table,ascending=true){const result=[];for(let i=0;;i+=500){const rows=check(await db.from(table).select('*').order(table==='unidades'?'nome':'id',{ascending}).range(i,i+499));result.push(...rows);if(rows.length<500)return result}}
function resetView(){document.body.classList.add('signed-out');setPasswordVisible(false);$('passwordHelp').hidden=true;$('forgotPassword').setAttribute('aria-expanded','false');pedidoAtivo=null;showSelectedOrder(null);perfil=null;unidades=[];hist=[];pedidos=[];profiles=[];page='geral';syncAccess();$('nav').replaceChildren();$('app').hidden=true;$('login').hidden=false;$('menuToggle').hidden=true;$('who').textContent='';$('senha').value=''}
async function load(){const session=check(await db.auth.getSession()).session;if(!session){resetView();return}const user=check(await db.auth.getUser()).user;if(!user){resetView();return}const p=check(await db.from('perfis').select('*').eq('id',user.id).single());const [u,h,orders,ps]=await Promise.all([fetchAll('unidades'),fetchAll('historico',false),p.admin?fetchAll('pedidos',false):Promise.resolve([]),p.admin?fetchAll('perfis'):Promise.resolve([])]);perfil=p;unidades=u;hist=h;pedidos=orders;profiles=ps;syncAccess();$('login').hidden=true;document.body.classList.remove('signed-out');setPasswordVisible(false);$('app').hidden=false;$('menuToggle').hidden=false;$('who').textContent=p.admin?'Administrador • SME':(u[0]?.nome||'Unidade escolar');buildNav();render();showPage(canOpenPage(page)?page:'geral')}
function unitCard(u,context){
 const d=el('article','','unit'),head=el('div','','unit-head');
 head.append(el('h3',u.nome),el('span',zoneName(u.zona),'unit-zone'));d.append(head);
 const stock=el('div','','unit-stock compact-stock');
 for(const k of ['secos','cheios'])stock.append(indicator(k,campos[k],u[k]));
 d.append(stock);
 const details=el('dl','','stock-details');
 for(const [k,v] of Object.entries(campos)){
  if(['secos','cheios'].includes(k)|| (u.zona!=='rural'&&['secos_sme','cheios_sme','transito'].includes(k)))continue;
  const item=el('div','','stock-detail'),label=el('dt');label.append(iconNode(icones[k]),document.createTextNode(v));item.append(label,el('dd',u[k]));details.append(item);
 }
 d.append(details);
 let keys=perfil.admin?(u.zona==='rural'?['consumo','recolher','troca','transportar','entregar','confirmar','cancelar_pedido']:['consumo','troca','confirmar','cancelar_pedido']):['consumo','confirmar'];
 if(context==='rural')keys=keys.filter(k=>['recolher','troca','transportar','entregar','cancelar_pedido'].includes(k));
 if(context==='entregas')keys=keys.filter(k=>k==='confirmar');
 keys=keys.filter(k=>limite(u,k)>0);
 if(!keys.length){d.append(el('p','Nenhuma movimentação disponível no momento.','movement-note'));return d;}
 const form=el('form','','movement-form'),title=el('h4','Realizar movimentação'),fields=el('div','','movement-fields');
 const actionLabel=el('label','Operação'),action=el('select');action.required=true;
 const placeholder=el('option','Selecione uma operação');placeholder.value='';placeholder.disabled=true;placeholder.selected=true;action.append(placeholder);
 for(const k of keys){const opt=el('option',labels[k]);opt.value=k;action.append(opt)}
 if(keys.length===1)action.value=keys[0];
 actionLabel.append(action);
 const quantityLabel=el('label','Quantidade'),qty=el('input');qty.type='number';qty.min='1';qty.step='1';qty.placeholder='Ex.: 5';qty.inputMode='numeric';qty.required=true;quantityLabel.append(qty);
 const b=el('button','Registrar','movement-submit');b.type='submit';b.prepend(iconNode('check'));
 const note=el('p','','movement-note');note.id=`nota-${context}-${u.id}`;note.setAttribute('aria-live','polite');qty.setAttribute('aria-describedby',note.id);
 fields.append(actionLabel,quantityLabel,b);form.append(title,fields,note);d.append(form);
 const hasAvailable=keys.some(k=>limite(u,k)>0);action.disabled=!hasAvailable;
 function update(){const k=action.value,available=keys.includes(k)?limite(u,k):0,q=qty.valueAsNumber;qty.disabled=!(available>0);b.disabled=!(available>0&&Number.isSafeInteger(q)&&q>0&&q<=available);b.classList.toggle('action-cancel',k==='cancelar_pedido');if(available>0){note.textContent=`Disponível para esta operação: ${available} botijão(ões).`+(Number.isFinite(q)&&q>available?' A quantidade informada supera o saldo.':'');}else{note.textContent=hasAvailable?'Escolha uma operação para informar a quantidade.':'Nenhuma movimentação disponível neste momento.';}}
 action.onchange=()=>{qty.value='';update();if(!qty.disabled)qty.focus()};qty.oninput=update;update();
 form.onsubmit=run(async()=>{const k=action.value,q=qty.valueAsNumber;if(!keys.includes(k)||!Number.isSafeInteger(q)||q<=0||q>limite(u,k))throw Error('Quantidade indisponível. Atualize os dados.');if(!confirm(`${labels[k]} — ${u.nome}\nQuantidade: ${q}\nConfirma a movimentação?`))return;b.disabled=true;action.disabled=true;qty.disabled=true;try{await rpc('movimentar',{p_id:u.id,p_acao:k,p_q:q});await load();msg('Movimentação registrada.',true)}finally{action.disabled=!hasAvailable;update()}});
 return d;
}
function renderStock(){if(!perfil)return;const search=norm($('search').value), filter=$('zoneFilter').value;const schools=unidades.filter(u=>u.zona!=='secretaria'&&norm(u.nome).includes(search)&&(!filter||u.zona===filter));$('unidades').replaceChildren(...(schools.length?schools.map(u=>unitCard(u,'estoque')):[empty('Nenhuma unidade encontrada.')]));$('smeUnits').replaceChildren(...(unidades.some(u=>u.zona==='secretaria')?unidades.filter(u=>u.zona==='secretaria').map(u=>unitCard(u,'sme')):[empty('Cadastre a unidade Secretaria em Unidades escolares para controlar o consumo próprio.')]));$('ruralUnits').replaceChildren(...(unidades.some(u=>u.zona==='rural')?unidades.filter(u=>u.zona==='rural').map(u=>unitCard(u,'rural')):[empty('Nenhuma escola rural cadastrada.')]));const deliveries=unidades.filter(u=>u.entrega>0);$('deliveryUnits').replaceChildren(...(deliveries.length?deliveries.map(u=>unitCard(u,'entregas')):[empty('Nenhuma entrega aguardando confirmação.')]));}
function renderOverview(){const schools=unidades.filter(u=>u.zona!=='secretaria'), own=unidades.filter(u=>u.zona==='secretaria');$('lastLoad').textContent='Dados consultados em '+fmt(new Date());const stats=[['count','Unidades escolares',schools.length],['secos','Secos nas escolas',sum(schools,'secos')],['cheios','Cheios nas escolas',sum(schools,'cheios')],['secos_sme','Secos na SME — rural',sum(schools,'secos_sme')],['cheios_sme','Cheios na SME — rural',sum(schools,'cheios_sme')],['transito','Em transporte',sum(unidades,'transito')],['pedidos','Pedidos em aberto',sum(unidades,'pedidos')],['entrega','Aguardando confirmação',sum(unidades,'entrega')]];$('resumo').replaceChildren(...stats.map(x=>indicator(...x)));$('zones').replaceChildren(...['urbana','rural'].map(z=>{const a=schools.filter(u=>u.zona===z),s=sum(a,'secos'),c=sum(a,'cheios'),d=el('div','','zone-line');d.append(row(zoneName(z),`${s} secos / ${c} cheios`));const bar=el('div','','bar'), dry=el('div','','dry'),full=el('div','','full');dry.style.width=(s+c?s/(s+c)*100:0)+'%';full.style.width=(s+c?c/(s+c)*100:0)+'%';bar.append(dry,full);d.append(bar);return d}));$('ownPanel').hidden=!perfil.admin;$('weekPanel').hidden=!perfil.admin;$('ownSummary').replaceChildren(...(own.length?[row('Botijões secos',sum(own,'secos')),row('Botijões cheios',sum(own,'cheios')),row('Aguardando confirmação',sum(own,'entrega'))]:[empty('Consumo próprio ainda não cadastrado.')]));$('recent').replaceChildren(...(hist.length?hist.slice(0,5).map(h=>row(labels[h.acao]||h.acao,h.quantidade+' un.',nome(h.unidade)+' • '+fmt(h.data))):[empty('Nenhuma movimentação registrada.')]));}
// O banco original não armazena data futura programada por item. Reconstrução FIFO a partir do histórico; não representa agendamento persistido.
function routeLots(){const lots=[];for(const h of [...hist].reverse()){if(h.acao==='pedido'){lots.push({id:h.unidade,nome:h.depois?.nome||nome(h.unidade),zona:h.depois?.zona||unidades.find(u=>u.id===h.unidade)?.zona||'',date:dateKey(h.data),q:h.quantidade,open:h.quantidade,received:0,canceled:0});continue}if(!['troca','cancelar_pedido'].includes(h.acao))continue;let remaining=h.quantidade;for(const lot of lots){if(lot.id!==h.unidade||lot.open<=0||remaining<=0)continue;const n=Math.min(remaining,lot.open);lot.open-=n;lot[h.acao==='troca'?'received':'canceled']+=n;remaining-=n}}return lots}
function routeData(day){const lots=routeLots();const next=nextRoute(dateKey());const result=lots.filter(l=>l.date===day).map(l=>({...l,kind:'Registrado',show:l.q}));if(day===next){for(const l of lots.filter(l=>l.date<day&&l.open>0))result.push({...l,kind:'Pendente anterior',show:l.open});for(const u of unidades){const q=demanda(u);if(q>0)result.push({id:u.id,nome:u.nome,zona:u.zona,date:day,q,show:q,open:0,received:0,canceled:0,kind:'Previsão'})}}return result}
function dayButtons(target,base,quick=false){const dates=[0,2,4].map(n=>addDate(base,n));$(target).replaceChildren(...dates.map((d,i)=>{const a=routeData(d),b=el('button','','day'+(!quick&&d===selected?' selected':''));b.type='button';b.append(el('span',['Segunda','Quarta','Sexta'][i]),el('small',shortDate(d)),el('strong',sum(a,'show')),el('small','botijões listados'));b.onclick=()=>{week=base;selected=d;if(quick)showPage('rotas');else renderRoutes()};return b}))}
function routeStatus(l){return l.kind==='Previsão'?'Previsão • ainda não pedida':l.kind==='Pendente anterior'?'Pendente de '+fullDate(l.date):`Registrado • ${l.received} trocados / ${l.open} em aberto / ${l.canceled} cancelados`}
function shownRoute(){const z=$('routeFilter').value;return routeData(selected).filter(l=>!z||l.zona===z)}
function renderRoutes(){if(!perfil?.admin)return;dayButtons('weekQuick',monday(dateKey()),true);dayButtons('weekDays',week);$('weekLabel').textContent=fullDate(week)+' a '+fullDate(addDate(week,6));$('routeTitle').textContent='Distribuição — '+fullDate(selected);$('routeInfo').textContent='Pedidos registrados por data de emissão, pendências anteriores e previsão para a próxima reposição. A previsão não é um pedido confirmado; a troca do fornecedor não significa recebimento final pela escola.';const a=shownRoute();$('routeTotals').replaceChildren(...[['count','Total listado',sum(a,'show')],['secos','Entrega direta',sum(a.filter(l=>l.zona==='urbana'),'show')],['cheios_sme','Entrega na SME — rural',sum(a.filter(l=>l.zona==='rural'),'show')],['count','Consumo próprio',sum(a.filter(l=>l.zona==='secretaria'),'show')],['pedidos','Previsão não pedida',sum(a.filter(l=>l.kind==='Previsão'),'show')],['entrega','Pendências anteriores',sum(a.filter(l=>l.kind==='Pendente anterior'),'show')],['cheios','Trocados pelo fornecedor',sum(a.filter(l=>l.kind==='Registrado'),'received')],['pedidos','Pedidos em aberto na lista',sum(a.filter(l=>l.kind!=='Previsão'),'open')]].map(x=>indicator(...x)));$('routeRows').replaceChildren(...(a.length?a.map(l=>{const d=el('div','','route-row'), name=el('div');name.append(el('strong',l.nome),el('span',zoneName(l.zona)+' • '+place(l.zona),'muted'));const q=el('div',l.show,'route-qty');q.append(el('small','botijões'));d.append(name,el('span',routeStatus(l),'route-meta'),q);return d}):[empty('Nenhuma distribuição registrada ou prevista para este dia.')])) ;$('copyRoute').disabled=!a.length;$('printRoute').disabled=!a.length}
function pedidoText(items){return ['PEDIDO SIGÁS',...['urbana','rural','secretaria'].flatMap(z=>[zoneName(z)+' — '+place(z),...items.filter(i=>i.zona===z).map(i=>`${i.nome}: ${i.quantidade}`)]),`Total: ${sum(items,'quantidade')} botijões`].join('\n')}
function showSelectedOrder(p){pedidoAtivo=p?.id??null;$('pedidoSelecionado').hidden=!p;$('pedidoSelecionado').textContent=p?`Pedido nº ${p.id} • Registrado em ${fmt(p.data)} • ${sum(p.itens,'quantidade')} botijões`:'';$('pedidoTexto').textContent=p?pedidoText(p.itens):'';$('pdfPedido').disabled=!p;document.querySelectorAll('#pedidos button').forEach(b=>{const active=!!p&&b.dataset.orderId===String(p.id);b.classList.toggle('order-active',active);b.setAttribute('aria-pressed',String(active))});$('pedidoNota').textContent=p?'O PDF reproduz o pedido original registrado. Cancelamentos e entregas posteriores não alteram este documento. Confira o histórico antes de reenviar.':'Selecione um pedido registrado para baixar o PDF. A lista de demandas acima é uma previsão, não um pedido.'}
function renderPedidos(){const items=unidades.filter(u=>demanda(u)>0).map(u=>({nome:u.nome,zona:u.zona,quantidade:demanda(u)})), dayOK=[1,3,5].includes(dow(dateKey()));$('pedido').disabled=!dayOK||!items.length;$('pedidoAviso').textContent=`${sum(items,'quantidade')} botijões elegíveis. ${dayOK?'Dia de reposição.':'Próxima reposição: '+fullDate(nextRoute(dateKey()))+'.'}`;$('previewPedido').replaceChildren(...(items.length?items.map(i=>row(i.nome,i.quantidade,zoneName(i.zona))):[empty('Nenhuma demanda nova.')]));$('pedidos').replaceChildren(...(pedidos.length?pedidos.map(p=>{const b=el('button',`Nº ${p.id} • ${fmt(p.data)} • ${sum(p.itens,'quantidade')} un.`,'secondary');b.prepend(iconNode('clipboard'));b.dataset.orderId=String(p.id);b.onclick=()=>showSelectedOrder(p);return b}):[empty('Nenhum pedido registrado.')]));showSelectedOrder(pedidos.find(p=>String(p.id)===String(pedidoAtivo))||null);}
function filteredHistory(){const s=norm($('histSearch').value.trim()),from=$('from').value,to=$('to').value;return hist.filter(h=>norm(nome(h.unidade)).includes(s)&&(!from||dateKey(h.data)>=from)&&(!to||dateKey(h.data)<=to))}
function renderHistory(){const rows=filteredHistory().map(h=>{const tr=el('tr');for(const v of [fmt(h.data),nome(h.unidade),labels[h.acao]||h.acao,h.quantidade,historyAuthor(h)])tr.append(el('td',v));return tr});$('historico').replaceChildren(...rows);$('xlsx').disabled=$('pdfHistory').disabled=!rows.length;if(!rows.length){const tr=el('tr'),td=el('td','Nenhuma movimentação encontrada.');td.colSpan=5;tr.append(td);$('historico').append(tr)}}
function render(){renderOverview();renderStock();renderHistory();if(perfil.admin){renderRoutes();renderPedidos();$('registry').replaceChildren(...(unidades.length?unidades.map(u=>row(u.nome,`${u.secos} secos / ${u.cheios} cheios`,zoneName(u.zona))):[empty('Nenhuma unidade cadastrada.')]));$('profiles').replaceChildren(...profiles.map(p=>row(p.admin?'Administrador':nome(p.unidade),p.admin?'Admin':'Escola',p.id)));renderReports()}}
function reportScope(){
 const from=$('reportFrom').value,to=$('reportTo').value,zone=$('reportZone').value,unit=$('reportUnit').value,op=$('reportOp').value;
 const valid=!(from&&to&&from>to),lookup=new Map(unidades.map(u=>[u.id,u]));
 const rows=valid?hist.filter(h=>(!from||dateKey(h.data)>=from)&&(!to||dateKey(h.data)<=to)&&(!zone||lookup.get(h.unidade)?.zona===zone)&&(!unit||h.unidade===unit)&&(!op||h.acao===op)):[];
 return {valid,data:aggregateReports(rows,unidades,dateKey),period:(from?fullDate(from):'Início do histórico')+' a '+(to?fullDate(to):'Último registro'),filter:[zone?zoneName(zone):'Todas as localizações',unit?nome(unit):'Todas as unidades',op?reportOps.find(o=>o[0]===op)?.[1]:'Todas as operações'].join(' • ')};
}
function renderReports(){
 if(!perfil?.admin)return;
 const select=$('reportUnit'),prev=select.value,z=$('reportZone').value;
 const option=(v,t)=>{const n=el('option',t);n.value=v;return n};
 select.replaceChildren(option('','Todas as unidades'),...unidades.filter(u=>!z||u.zona===z).map(u=>option(u.id,u.nome)));if([...select.options].some(o=>o.value===prev))select.value=prev;
 const s=reportScope(),d=s.data,qty=k=>d.ops.find(o=>o.key===k)?.q||0;
 $('reportScope').textContent=s.valid?`${s.period} • ${s.filter}`:'A data inicial não pode ser posterior à data final.';
 $('reportStats').replaceChildren(...[['cheios','Botijões consumidos',qty('consumo')],['pedidos','Botijões solicitados',qty('pedido')],['cheios_sme','Trocados pelo fornecedor',qty('troca')],['entrega','Recebimentos confirmados',qty('confirmar')]].map(x=>indicator(...x)));
 $('reportPie').replaceChildren(pieChart(d));$('reportBars').replaceChildren(barsChart(d.ops.filter(o=>o.n).sort((a,b)=>b.q-a.q)));
 $('reportSchools').replaceChildren(barsChart(d.schools));$('reportMonths').replaceChildren(monthlyChart(d.months));
 const mode=$('reportMode').value;$('reportPiePanel').hidden=mode==='bars';$('reportBarPanel').hidden=mode==='pie';$('reportPdf').disabled=!s.valid||!d.total;
}
for(const [k,label] of reportOps){const o=el('option',label);o.value=k;$('reportOp').append(o)}
for(const id of ['reportFrom','reportTo','reportZone','reportUnit','reportOp','reportMode'])$(id).onchange=renderReports;
$('reportClear').onclick=()=>{for(const id of ['reportFrom','reportTo','reportZone','reportUnit','reportOp'])$(id).value='';$('reportMode').value='both';renderReports()};
$('reportPdf').onclick=run(async()=>{if(!perfil?.admin)return;const s=reportScope();if(!s.valid||!s.data.total)throw Error('Nenhuma movimentação válida para exportar.');const blob=await makeManagerPdf(s);downloadHistory(blob,'relatorio-gerencial-sigas-'+dateKey()+'.pdf');msg('Relatório gerencial gerado.',true)});

async function copy(t){if(!t)throw Error('Nenhum texto para copiar.');await navigator.clipboard.writeText(t);msg('Texto copiado.',true)}
$('menuToggle').onclick=()=>collapse(!$('app').classList.contains('collapsed'));$('overlay').onclick=()=>collapse(true);if(matchMedia('(max-width:680px)').matches)collapse(true);
$('search').oninput=$('zoneFilter').onchange=renderStock;$('histSearch').oninput=$('from').onchange=$('to').onchange=renderHistory;$('routeFilter').onchange=renderRoutes;$('prevWeek').onclick=()=>{week=addDate(week,-7);selected=week;renderRoutes()};$('nextWeek').onclick=()=>{week=addDate(week,7);selected=week;renderRoutes()};$('todayWeek').onclick=()=>{week=monday(dateKey());selected=week;renderRoutes()};$('reportHistory').onclick=()=>showPage('historico');
$('copyRoute').onclick=run(()=>copy('SIGÁS — Distribuição '+fullDate(selected)+'\n'+shownRoute().map(l=>`${l.nome}: ${l.show} — ${place(l.zona)} — ${routeStatus(l)}`).join('\n')));$('printRoute').onclick=()=>window.print();
$('cadastro').onsubmit=run(async()=>{if(!perfil?.admin)return;const a=$('secos').valueAsNumber,b=$('cheios').valueAsNumber,n=$('nome').value.trim(),z=$('zona').value;if(!n||![a,b].every(v=>Number.isSafeInteger(v)&&v>=0))throw Error('Preencha nome e quantidades inteiras não negativas.');await rpc('cadastrar',{p_nome:n,p_zona:z,p_secos:a,p_cheios:b});$('cadastro').reset();await load();msg('Unidade cadastrada.',true)});
$('pedido').onclick=run(async()=>{if(!perfil?.admin||![1,3,5].includes(dow(dateKey()))||!unidades.some(u=>demanda(u)>0))return;if(!confirm('Registrar todas as demandas elegíveis para o fornecedor?'))return;const before=new Set(pedidos.map(p=>String(p.id)));const items=await rpc('gerar_pedido');await load();const signature=items=>JSON.stringify(items.map(i=>[i.nome,i.zona,i.quantidade]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));const found=items.length?pedidos.filter(p=>!before.has(String(p.id))&&p.autor===perfil.id&&signature(p.itens)===signature(items)):[];showSelectedOrder(found.length===1?found[0]:null);msg(items.length?(found.length===1?'Pedido registrado. O PDF está disponível.':'Pedido registrado. Selecione o pedido correspondente em Pedidos anteriores.'):'Sem novas demandas.',true)});
$('pdfPedido').onclick=run(async()=>{const p=pedidos.find(p=>String(p.id)===String(pedidoAtivo));if(!perfil?.admin||!p)throw Error('Selecione um pedido registrado.');await downloadOrder(p);msg('PDF gerado.',true)});
function historyAuthor(h){if(!h.autor)return 'Não identificado';const p=profiles.find(p=>p.id===h.autor)||(perfil?.id===h.autor?perfil:null);if(p?.admin===true)return 'Administrador • SME';if(p?.unidade)return nome(p.unidade);return 'Usuário '+h.autor;}
function historyScope(){const from=$('from').value,to=$('to').value,search=$('histSearch').value.trim();if(from&&to&&from>to)throw Error('A data inicial não pode ser posterior à data final.');const rows=filteredHistory();if(!rows.length)throw Error('Nenhuma movimentação encontrada para exportar.');return {rows,from,to,search,period:(from?fullDate(from):'Início do histórico')+' a '+(to?fullDate(to):'Último registro'),unit:search|| (perfil.admin?'Todas as unidades acessíveis':nome(perfil.unidade))};}
function downloadHistory(blob,filename){const href=globalThis.URL.createObjectURL(blob),a=el('a');a.href=href;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>globalThis.URL.revokeObjectURL(href),30000);}
$('xlsx').onclick=run(async()=>{if(!perfil)return;const {rows}=historyScope();const records=rows.map(h=>{const date=new Date(h.data);return [fullDate(dateKey(date)),date.toLocaleTimeString('pt-BR',{timeZone:tz,hour12:false}),nome(h.unidade),labels[h.acao]||h.acao,Number(h.quantidade)||0,historyAuthor(h)]});downloadHistory(makeHistoryXlsx(records),'historico-sigas-'+dateKey()+'.xlsx');msg('Planilha Excel gerada.',true)});
$('pdfHistory').onclick=run(async()=>{if(!perfil)return;const scope=historyScope();const blob=await makeHistoryPdf(scope);downloadHistory(blob,'resumo-historico-sigas-'+dateKey()+'.pdf');msg('Resumo em PDF gerado.',true)});
$('passwordForm').onsubmit=run(async()=>{const p=$('newPassword').value;if(p.length<12||p!==$('confirmPassword').value)throw Error('As senhas devem coincidir e ter pelo menos 12 caracteres.');check(await db.auth.updateUser({password:p}));$('passwordForm').reset();msg('Senha alterada.',true)});
$('refresh').onclick=run(load);$('sair').onclick=run(async()=>{check(await db.auth.signOut());resetView()});
function setPasswordVisible(show){$('senha').type=show?'text':'password';const b=$('togglePassword');b.setAttribute('aria-pressed',String(show));b.setAttribute('aria-label',show?'Ocultar senha':'Mostrar senha');b.title=show?'Ocultar senha':'Mostrar senha';b.querySelector('.eye-slash').toggleAttribute('hidden',!show)}
$('togglePassword').onclick=()=>setPasswordVisible($('senha').type==='password');
$('forgotPassword').onclick=()=>{const show=$('passwordHelp').hidden;$('passwordHelp').hidden=!show;$('forgotPassword').setAttribute('aria-expanded',String(show))};
$('loginForm').onsubmit=run(async()=>{if(!ready||!db)throw Error('Conexão ainda não inicializada. Verifique a mensagem acima.');$('entrar').disabled=true;try{check(await db.auth.signInWithPassword({email:$('email').value.trim(),password:$('senha').value}));$('senha').value='';await load()}finally{$('entrar').disabled=!ready}});
async function init(){try{const config=await import(preview?'../config.js':'./config.js');const url=String(config.URL||'').trim(),key=String(config.KEY||'').trim();if(!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/i.test(url))throw Error('URL do Supabase inválida no config.js. Copie a URL completa, incluindo https://, do painel do projeto.');if(!key.startsWith('sb_publishable_')&&!key.startsWith('eyJ'))throw Error('Chave publicável ausente ou inválida no config.js.');const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');db=createClient(url,key);ready=true;$('entrar').disabled=false;$('entrar').textContent='Entrar';const s=check(await db.auth.getSession());if(s.session){try{await load()}catch(e){resetView();msg('Não foi possível carregar o perfil: '+errorText(e))}}}catch(e){console.error(e);ready=false;$('entrar').disabled=true;$('entrar').textContent='Conexão indisponível';msg('Falha na inicialização: '+errorText(e))}}
// Ícones SVG locais: sem dependência de fontes externas.
const svgPaths={
 dashboard:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 school:'<path d="M3 21h18M5 21V10l7-6 7 6v11M9 21v-6h6v6M12 4V1m0 1h6l-2 2h-4"/><circle cx="12" cy="10" r="1.5"/>',
 boxes:'<rect x="8" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M12 3v3M7 13v3m10-3v3"/>',
 building:'<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 7h.01M15 7h.01M9 11h.01M15 11h.01M10 21v-5h4v5"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M7 14h3m4 0h3m-10 4h3"/>',
 clipboard:'<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="2" width="6" height="5" rx="1"/><path d="M9 12h6m-6 4h6"/>',
 truck:'<path d="M2 4h13v13H2zM15 9h4l3 4v4h-7"/><circle cx="6" cy="18" r="2.5" fill="var(--icon-wheel,white)"/><circle cx="18" cy="18" r="2.5" fill="var(--icon-wheel,white)"/>',
 check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
 history:'<path d="M3 12a9 9 0 1 1 3 6.7M3 5v7h7M12 7v5l4 2"/>',
 chart:'<path d="M3 3v18h18M7 17v-5m5 5V8m5 9V5"/>',
 users:'<circle cx="9" cy="8" r="3"/><path d="M2 21v-3a7 7 0 0 1 14 0v3M16 5a3 3 0 0 1 0 6m3 3a6 6 0 0 1 3 5v2"/>',
 settings:'<path d="m10 2-1 3-3 1-3-1-2 4 3 2v2l-3 2 2 4 3-1 3 1 1 3h4l1-3 3-1 3 1 2-4-3-2v-2l3-2-2-4-3 1-3-1-1-3z"/><circle cx="12" cy="12" r="3"/>',
 cylinder:'<rect x="6" y="6" width="12" height="15" rx="5"/><path d="M9 6V3h6v3M9 21v1h6v-1M6 13h12"/>',
 flame:'<path d="M12 2c1 6 7 7 7 13a7 7 0 0 1-14 0c0-4 2-6 4-8 0 3 1 4 2 4 2-3 2-6 1-9z"/><path d="M12 14c-3 3-3 6 0 7 3-1 3-4 0-7z"/>',
 warehouse:'<path d="M2 10 12 3l10 7v11H2zM6 21V11h12v10M6 15h12m-12 3h12"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 repeat:'<path d="M4 7h15l-4-4m4 4-4 4M20 17H5l4-4m-4 4 4 4"/>',
 pin:'<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
 cancel:'<circle cx="12" cy="12" r="9"/><path d="m8 8 8 8m0-8-8 8"/>',
 refresh:'<path d="M20 11a8 8 0 1 0-2 7M20 4v7h-7"/>',
 copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
 pdf:'<path d="M5 2h9l5 5v15H5zM14 2v6h5M8 12h8m-8 4h8m-8 3h5"/>',
 plus:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 7v10m-5-5h10"/>',
 menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
 exit:'<path d="M10 3H4v18h6m4-14 5 5-5 5m-5-5h10"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/>'
};
function iconNode(name,extra=''){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false',class:'ui-icon '+extra}))svg.setAttribute(k,v);svg.innerHTML=svgPaths[name]||svgPaths.boxes;return svg}
for(const [id,ico] of Object.entries({menuToggle:'menu',sair:'exit',refresh:'refresh',pedido:'plus',pdfPedido:'pdf',copyRoute:'copy',printRoute:'pdf',xlsx:'chart',pdfHistory:'pdf',todayWeek:'calendar',reportHistory:'history',reportPdf:'pdf',reportClear:'refresh'})){const b=$(id);if(!b)continue;b.textContent=b.textContent.replace(/^[☰↪↻]\s*/,'');b.prepend(iconNode(ico))}
// PDF A4 nativo: fonte padrão PDF (WinAnsi, com acentos em português), paginação e logo JPEG.
// O arquivo é produzido localmente, exclusivamente a partir do pedido persistido selecionado.
const enc=new TextEncoder();
const cp1252={'€':128,'‘':145,'’':146,'“':147,'”':148,'–':150,'—':151,'…':133,'•':149};
function pdfHex(value){return '<'+Array.from(String(value).normalize('NFC'),c=>{const n=c.charCodeAt(0);return (n>=32&&n<=255?n:(cp1252[c]||63)).toString(16).padStart(2,'0')}).join('')+'>'}
async function logoPdf(){try{const img=new Image();img.src=new URL('./assets/logo.png',import.meta.url).href;await img.decode();const c=document.createElement('canvas');c.width=420;c.height=Math.round(420*img.naturalHeight/img.naturalWidth);const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);return {w:c.width,h:c.height,bytes:Uint8Array.from(atob(c.toDataURL('image/jpeg',.87).split(',')[1]),v=>v.charCodeAt(0))}}catch{return null}}
async function makeOrderPdf(order){
 const logo=await logoPdf(), W=595.28,H=841.89,M=42, R=W-M;
 const sections=[['urbana','Zona urbana','Entrega diretamente nas unidades escolares.'],['rural','Zona rural','Entrega dos botijões na Secretaria Municipal de Educação.'],['secretaria','Consumo próprio da SME','Entrega na Secretaria Municipal de Educação.']];
 if(!Array.isArray(order.itens)||!order.itens.length||order.itens.some(i=>!sections.some(s=>s[0]===i.zona)||!Number.isSafeInteger(Number(i.quantidade))||Number(i.quantidade)<=0))throw Error('Pedido registrado inválido. Confira os dados antes de exportar.');
 const navy='0.09 0.24 0.39', teal='0.09 0.43 0.54', muted='0.32 0.39 0.45', ink='0.13 0.21 0.28';
 const pages=[];let ops=[],y=0;
 const txt=(x,t,s,size=11,bold=false,color=ink)=>ops.push(`BT /${bold?'F2':'F1'} ${size} Tf ${color} rg 1 0 0 1 ${x.toFixed(2)} ${(H-t).toFixed(2)} Tm ${pdfHex(s)} Tj ET`);
 const rect=(x,t,w,h,c)=>ops.push(`${c} rg ${x} ${(H-t-h).toFixed(2)} ${w.toFixed(2)} ${h} re f`);
 const line=(t)=>rect(M,t,R-M,.65,'0.82 0.86 0.90');
 const measure=document.createElement('canvas').getContext('2d');measure.font='10px Arial';const wrap=(s)=>{const max=R-M-95,out=[];let row='';for(const word of String(s).split(/\s+/)){if(!word)continue;const candidate=row?row+' '+word:word;if(measure.measureText(candidate).width<=max){row=candidate;continue}if(row){out.push(row);row=''}for(const ch of word){if(row&&measure.measureText(row+ch).width>max){out.push(row);row=''}row+=ch}}if(row)out.push(row);return out.length?out:['—']};
 function start(){ops=[];if(logo){const w=140,h=Math.min(54,w*logo.h/logo.w),aw=h*logo.w/logo.h;ops.push(`q ${aw.toFixed(2)} 0 0 ${h.toFixed(2)} ${M} ${(H-42-h).toFixed(2)} cm /Logo Do Q`)}else txt(M,65,'SME',24,true,navy);txt(210,53,'SIGÁS',21,true,navy);txt(210,70,'Secretaria Municipal de Educação',11,true);txt(210,86,'João Câmara/RN',10,false,muted);rect(M,108,R-M,3,teal);txt(M,142,'PEDIDO DE REPOSIÇÃO DE GÁS',19,true,navy);txt(M,163,`Pedido nº ${order.id}  |  Registro: ${fmt(order.data)}`,10,false,muted);y=189;}
 function finish(){pages.push(ops);}
 function ensure(h){if(y+h>H-75){finish();start()}}
 function heading(title,desc,continued=false){ensure(72);rect(M,y,R-M,27,navy);txt(M+10,y+18,title+(continued?' (continuação)':''),11,true,'1 1 1');y+=41;txt(M,y,desc,9,false,muted);y+=13;rect(M,y,R-M,22,'0.93 0.95 0.97');txt(M+9,y+15,'Unidade / destino',10,true);txt(R-65,y+15,'Qtd. (un.)',10,true);y+=22;}
 start();
 for(const [z,title,desc] of sections){const items=order.itens.filter(i=>i.zona===z);if(!items.length)continue;heading(title,desc);for(const i of items){const lines=wrap(i.nome,59), height=Math.max(28,lines.length*14+12);if(y+height>H-93){finish();start();heading(title,desc,true)}lines.forEach((s,j)=>txt(M+9,y+17+j*14,s,10));txt(R-55,y+17,String(i.quantidade),11,true);y+=height;line(y)}ensure(32);txt(M+9,y+19,'Subtotal',10,true,navy);txt(R-55,y+19,String(sum(items,'quantidade')),11,true,navy);y+=39;}
 ensure(100);rect(M,y,R-M,45,'0.90 0.95 0.96');txt(M+12,y+18,'TOTAL GERAL DO PEDIDO',10,true,teal);txt(M+12,y+35,`${sum(order.itens,'quantidade')} botijões de gás`,16,true,navy);y+=65;txt(M,y,'Solicitamos a reposição conforme as quantidades e os destinos acima.',10);y+=16;txt(M,y,'Documento gerado a partir do pedido original registrado no SIGÁS.',9,false,muted);finish();
 const objects=[null,null,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
 const stream=(content,attrs='')=>{const b=typeof content==='string'?enc.encode(content):content;return [enc.encode(`<< /Length ${b.length} ${attrs} >>\nstream\n`),b,enc.encode('\nendstream')]};
 let logoId=0;if(logo){objects.push(stream(logo.bytes,`/Type /XObject /Subtype /Image /Width ${logo.w} /Height ${logo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`));logoId=objects.length;}
 const refs=[];for(let i=0;i<pages.length;i++){ops=pages[i];line(H-54);txt(M,H-37,'SIGÁS • Secretaria Municipal de Educação',9,false,muted);txt(R-75,H-37,`Página ${i+1} de ${pages.length}`,9,false,muted);objects.push(stream(ops.join('\n')));const cid=objects.length;objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> ${logoId?`/XObject << /Logo ${logoId} 0 R >>`:''} >> /Contents ${cid} 0 R >>`);refs.push(objects.length+' 0 R');}
 objects[0]='<< /Type /Catalog /Pages 2 0 R >>';objects[1]=`<< /Type /Pages /Kids [${refs.join(' ')}] /Count ${refs.length} >>`;
 const parts=[];let len=0;const add=v=>{const b=typeof v==='string'?enc.encode(v):v;parts.push(b);len+=b.length};add('%PDF-1.4\n');const offsets=[0];objects.forEach((obj,i)=>{offsets.push(len);add(`${i+1} 0 obj\n`);if(Array.isArray(obj))obj.forEach(add);else add(obj);add('\nendobj\n')});const xref=len;add(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);for(const o of offsets.slice(1))add(`${String(o).padStart(10,'0')} 00000 n \n`);add(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);return new Blob(parts,{type:'application/pdf'});
}
async function downloadOrder(p){const blob=await makeOrderPdf(p),href=globalThis.URL.createObjectURL(blob),a=el('a');a.href=href;a.download=`pedido-sigas-${p.id}-${dateKey(p.data)}.pdf`;document.body.append(a);a.click();a.remove();setTimeout(()=>globalThis.URL.revokeObjectURL(href),30000)}

async function makeHistoryPdf({rows,period,unit}){
 const logo=await logoPdf(),W=595.28,H=841.89,M=42,R=W-M;
 const navy='0.09 0.24 0.39',teal='0.09 0.43 0.54',muted='0.32 0.39 0.45',ink='0.13 0.21 0.28';
 const pages=[];let ops=[],y=0;
 const txt=(x,t,s,size=11,bold=false,color=ink)=>ops.push(`BT /${bold?'F2':'F1'} ${size} Tf ${color} rg 1 0 0 1 ${x.toFixed(2)} ${(H-t).toFixed(2)} Tm ${pdfHex(s)} Tj ET`);
 const rect=(x,t,w,h,c)=>ops.push(`${c} rg ${x} ${(H-t-h).toFixed(2)} ${w.toFixed(2)} ${h} re f`);
 const line=t=>rect(M,t,R-M,.65,'0.82 0.86 0.90');
 const measure=document.createElement('canvas').getContext('2d');measure.font='10px Arial';
 function wrap(s,max=R-M-12){const out=[];let line='';for(const c of String(s)){if(line&&measure.measureText(line+c).width>max){out.push(line);line='';}line+=c;}if(line)out.push(line);return out.length?out:['—'];}
 function start(){ops=[];if(logo){const w=140,h=Math.min(54,w*logo.h/logo.w),aw=h*logo.w/logo.h;ops.push(`q ${aw.toFixed(2)} 0 0 ${h.toFixed(2)} ${M} ${(H-42-h).toFixed(2)} cm /Logo Do Q`)}else txt(M,65,'SME',24,true,navy);txt(210,53,'SIGÁS',21,true,navy);txt(210,70,'Secretaria Municipal de Educação',11,true);txt(210,86,'João Câmara/RN',10,false,muted);rect(M,108,R-M,3,teal);txt(M,142,'RESUMO DE MOVIMENTAÇÕES',19,true,navy);y=165;for(const s of ["Período: "+period,"Unidade / filtro: "+unit,"Gerado em: "+fmt(new Date())]){for(const l of wrap(s)){txt(M,y,l,10,false,muted);y+=14}}y+=12;}
 const grouped=new Map();for(const h of rows){const g=grouped.get(h.acao)||{n:0,q:0};g.n++;g.q+=Number(h.quantidade)||0;grouped.set(h.acao,g);}
 const keys=[...Object.keys(labels).filter(k=>grouped.has(k)),...[...grouped.keys()].filter(k=>!Object.hasOwn(labels,k))];
 function tableHead(){rect(M,y,R-M,26,navy);txt(M+10,y+17,'Tipo de movimentação',10,true,'1 1 1');txt(R-162,y+17,'Lançamentos',10,true,'1 1 1');txt(R-88,y+17,'Total de botijões',10,true,'1 1 1');y+=26;}
 start();rect(M,y,R-M,52,'0.90 0.95 0.96');txt(M+12,y+17,'LANÇAMENTOS NO PERÍODO',10,true,teal);txt(M+12,y+39,String(rows.length),19,true,navy);txt(M+260,y+17,'UNIDADES COM MOVIMENTAÇÕES',10,true,teal);txt(M+260,y+39,String(new Set(rows.map(h=>h.unidade).filter(Boolean)).size),19,true,navy);y+=68;tableHead();
 for(const [idx,k] of keys.entries()){const g=grouped.get(k),ls=wrap(labels[k]||k,R-M-182),height=Math.max(26,ls.length*13+11);if(y+height>H-100){pages.push(ops);start();tableHead()}if(idx%2===0)rect(M,y,R-M,height,'0.95 0.97 0.98');ls.forEach((l,j)=>txt(M+10,y+16+j*13,l,10));txt(R-140,y+16,String(g.n),10);txt(R-54,y+16,k==='cadastro'?'—':String(g.q),10,true);y+=height;line(y);}
 if(y+84>H-65){pages.push(ops);start();}y+=23;txt(M,y,'Lançamentos: quantidade de vezes que a operação apareceu no histórico.',9,false,muted);y+=14;txt(M,y,'Total de botijões: soma das quantidades informadas nessa operação.',9,false,muted);y+=14;txt(M,y,'Observação: essas quantidades não representam o estoque atual.',9,false,muted);pages.push(ops);
 const objects=[null,null,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
 const stream=(content,attrs='')=>{const b=typeof content==='string'?enc.encode(content):content;return [enc.encode(`<< /Length ${b.length} ${attrs} >>\nstream\n`),b,enc.encode('\nendstream')]};
 let logoId=0;if(logo){objects.push(stream(logo.bytes,`/Type /XObject /Subtype /Image /Width ${logo.w} /Height ${logo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`));logoId=objects.length;}
 const refs=[];for(let i=0;i<pages.length;i++){ops=pages[i];line(H-54);txt(M,H-37,'SIGÁS • Secretaria Municipal de Educação',9,false,muted);txt(R-75,H-37,`Página ${i+1} de ${pages.length}`,9,false,muted);objects.push(stream(ops.join('\n')));const cid=objects.length;objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> ${logoId?`/XObject << /Logo ${logoId} 0 R >>`:''} >> /Contents ${cid} 0 R >>`);refs.push(objects.length+' 0 R');}
 objects[0]='<< /Type /Catalog /Pages 2 0 R >>';objects[1]=`<< /Type /Pages /Kids [${refs.join(' ')}] /Count ${refs.length} >>`;
 const parts=[];let len=0;const add=v=>{const b=typeof v==='string'?enc.encode(v):v;parts.push(b);len+=b.length};add('%PDF-1.4\n');const offsets=[0];objects.forEach((obj,i)=>{offsets.push(len);add(`${i+1} 0 obj\n`);if(Array.isArray(obj))obj.forEach(add);else add(obj);add('\nendobj\n')});const xref=len;add(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);for(const o of offsets.slice(1))add(`${String(o).padStart(10,'0')} 00000 n \n`);add(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);return new Blob(parts,{type:'application/pdf'});
}

async function makeManagerPdf({data,period,filter}){
 const logo=await logoPdf(),W=595.28,H=841.89,M=42,R=W-M;
 const navy='0.09 0.24 0.39',teal='0.09 0.43 0.54',muted='0.32 0.39 0.45',ink='0.13 0.21 0.28';
 const pages=[];let ops=[],y=0;
 const txt=(x,t,s,size=11,bold=false,color=ink)=>ops.push(`BT /${bold?'F2':'F1'} ${size} Tf ${color} rg 1 0 0 1 ${x.toFixed(2)} ${(H-t).toFixed(2)} Tm ${pdfHex(s)} Tj ET`);
 const rect=(x,t,w,h,c)=>ops.push(`${c} rg ${x} ${(H-t-h).toFixed(2)} ${w.toFixed(2)} ${h} re f`);
 const line=t=>rect(M,t,R-M,.65,'0.82 0.86 0.90');
 const rgb=hex=>[1,3,5].map(i=>(parseInt(hex.slice(i,i+2),16)/255).toFixed(3)).join(' ');
 const measure=document.createElement('canvas').getContext('2d');measure.font='10px Arial';
 function wrap(s,max=R-M-12){const out=[];let l='';for(const c of String(s)){if(l&&measure.measureText(l+c).width>max){out.push(l);l=''}l+=c}if(l)out.push(l);return out.length?out:['—']}
 function start(){ops=[];if(logo){const w=140,h=Math.min(54,w*logo.h/logo.w),aw=h*logo.w/logo.h;ops.push(`q ${aw.toFixed(2)} 0 0 ${h.toFixed(2)} ${M} ${(H-42-h).toFixed(2)} cm /Logo Do Q`)}else txt(M,65,'SME',24,true,navy);txt(210,53,'SIGÁS',21,true,navy);txt(210,70,'Secretaria Municipal de Educação',11,true);txt(210,86,'João Câmara/RN',10,false,muted);rect(M,108,R-M,3,teal);txt(M,139,'RELATÓRIO GERENCIAL',19,true,navy);y=159;for(const s of ['Período: '+period,'Filtros: '+filter,'Gerado em: '+fmt(new Date())])for(const l of wrap(s)){txt(M,y,l,10,false,muted);y+=13}y+=10;}
 const next=()=>{pages.push(ops);start()};
 const heading=(t)=>{txt(M,y,t,13,true,navy);y+=19};
 const items=data.ops.filter(o=>o.n),qty=k=>data.ops.find(o=>o.key===k)?.q||0;
 start();rect(M,y,R-M,47,'0.90 0.95 0.96');const kpis=[['Consumidos',qty('consumo')],['Solicitados',qty('pedido')],['Trocados',qty('troca')],['Recebidos',qty('confirmar')]];kpis.forEach(([t,v],i)=>{const x=M+10+i*(R-M)/4;txt(x,y+15,t,10,true,teal);txt(x,y+35,String(v),18,true,navy)});y+=68;
 heading('Distribuição das operações — percentual de lançamentos');
 txt(M,y,'Total de lançamentos: '+data.total+'  |  Unidades com movimentações: '+data.units,10,false,muted);y+=12;
 const cy=y+70,cx=M+75,r=65;let offset=-Math.PI/2;
 items.forEach((o,i)=>{const angle=2*Math.PI*o.n/data.total;const points=[];const steps=Math.max(2,Math.ceil(angle*28));for(let j=0;j<=steps;j++){const a=offset+angle*j/steps;points.push(`${(cx+r*Math.cos(a)).toFixed(2)} ${(H-cy-r*Math.sin(a)).toFixed(2)} l`)}ops.push(`${rgb(o.color)} rg ${cx} ${(H-cy).toFixed(2)} m ${points.join(' ')} h f`);offset+=angle;rect(M+160,y+7+i*15,8,8,rgb(o.color));txt(M+173,y+14+i*15,o.label,9);txt(R-75,y+14+i*15,(100*o.n/data.total).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%',9,true)});y+=151;
 heading('Quantidade de botijões por operação');const sorted=[...items].sort((a,b)=>b.q-a.q),max=Math.max(1,...sorted.map(o=>o.q));
 function barRow(o,max){const ls=wrap(o.label,260);const h=ls.length*12+17;ls.forEach((l,i)=>txt(M,y+10+i*12,l,10));const top=y+ls.length*12+2;rect(M,top,R-M-45,9,'0.91 0.94 0.96');rect(M,top,(R-M-45)*o.q/max,9,rgb(o.color||'#237da1'));txt(R-35,top+9,String(o.q),10,true);y+=h;}
 for(const o of sorted){if(y+35>H-92){next();heading('Quantidade de botijões por operação (continuação)')}barRow(o,max)}
 if(y+34>H-70)next();txt(M,y+12,'As etapas são distintas: não some as quantidades como estoque.',9,false,muted);y+=28;
 if(data.schools.length||data.months.length){next();heading('Consumo por escola');if(!data.schools.length){txt(M,y,'Nenhum consumo escolar registrado.',10,false,muted);y+=20}const maxSchool=Math.max(1,...data.schools.map(o=>o.q));for(const o of data.schools){const h=wrap(o.label,260).length*12+17;if(y+h>H-80){next();heading('Consumo por escola (continuação)')}barRow(o,maxSchool)}
 if(y+200>H-80)next();heading('Evolução mensal do consumo');txt(M,y,'Meses com consumo registrado.',10,false,muted);y+=16;
 const maxMonth=Math.max(1,...data.months.map(o=>o.q));for(let i=0;i<data.months.length;i+=10){const a=data.months.slice(i,i+10);if(y+170>H-80){next();heading('Evolução mensal do consumo (continuação)')}const x0=M+18,x1=R-18,bottom=y+117,points=a.map((o,j)=>[a.length===1?(x0+x1)/2:x0+(x1-x0)*j/(a.length-1),bottom-100*o.q/maxMonth]);rect(M,bottom,R-M,.6,'0.82 0.86 0.90');if(points.length>1)ops.push(`${teal} RG 1.5 w ${points.map(([x,t],j)=>`${x.toFixed(2)} ${(H-t).toFixed(2)} ${j?'l':'m'}`).join(' ')} S`);points.forEach(([x,t],j)=>{rect(x-2,t-2,4,4,teal);txt(x-5,t-7,String(a[j].q),9,true);txt(x-17,bottom+13,a[j].label,8)});y+=150;}
 }
 pages.push(ops);
 const objects=[null,null,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
 const stream=(content,attrs='')=>{const b=typeof content==='string'?enc.encode(content):content;return [enc.encode(`<< /Length ${b.length} ${attrs} >>\nstream\n`),b,enc.encode('\nendstream')]};
 let logoId=0;if(logo){objects.push(stream(logo.bytes,`/Type /XObject /Subtype /Image /Width ${logo.w} /Height ${logo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`));logoId=objects.length;}
 const refs=[];for(let i=0;i<pages.length;i++){ops=pages[i];line(H-54);txt(M,H-37,'SIGÁS • Secretaria Municipal de Educação',9,false,muted);txt(R-75,H-37,`Página ${i+1} de ${pages.length}`,9,false,muted);objects.push(stream(ops.join('\n')));const cid=objects.length;objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> ${logoId?`/XObject << /Logo ${logoId} 0 R >>`:''} >> /Contents ${cid} 0 R >>`);refs.push(objects.length+' 0 R');}
 objects[0]='<< /Type /Catalog /Pages 2 0 R >>';objects[1]=`<< /Type /Pages /Kids [${refs.join(' ')}] /Count ${refs.length} >>`;
 const parts=[];let len=0;const add=v=>{const b=typeof v==='string'?enc.encode(v):v;parts.push(b);len+=b.length};add('%PDF-1.4\n');const offsets=[0];objects.forEach((obj,i)=>{offsets.push(len);add(`${i+1} 0 obj\n`);if(Array.isArray(obj))obj.forEach(add);else add(obj);add('\nendobj\n')});const xref=len;add(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);for(const o of offsets.slice(1))add(`${String(o).padStart(10,'0')} 00000 n \n`);add(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);return new Blob(parts,{type:'application/pdf'});
}

init();
