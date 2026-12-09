import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {URL,KEY} from './config.js';
const $=id=>document.getElementById(id); let db,perfil,unidades=[],hist=[];
const msg=t=>$('msg').textContent=t; const el=(tag,t)=>{let x=document.createElement(tag);x.textContent=t;return x};
const run=fn=>async e=>{e?.preventDefault();try{msg('');await fn(e)}catch(err){msg(err.message||String(err))}};
const check=r=>{if(r.error)throw r.error;return r.data};
const rpc=async(n,p)=>check(await db.rpc(n,p));
const labels={consumo:'Registrar consumo',recolher:'Receber seco na SME',troca:'Registrar troca pelo fornecedor',transportar:'Enviar à escola rural',entregar:'Registrar chegada à escola',confirmar:'Confirmar recebimento',cancelar_pedido:'Cancelar quantidade pedida'};
function pedidoText(items){let total=items.reduce((a,b)=>a+b.quantidade,0);return ['PEDIDO SIGÁS',...['urbana','rural','secretaria'].flatMap(z=>[z==='urbana'?'Entrega direta nas escolas':z==='rural'?'Entrega na SME — zona rural':'Consumo próprio SME',...items.filter(i=>i.zona===z).map(i=>`${i.nome}: ${i.quantidade}`)]),`Total: ${total}`].join('\n')}
async function load(){let user=check(await db.auth.getUser()).user;if(!user){$('app').hidden=true;$('login').hidden=false;return}perfil=check(await db.from('perfis').select('*').eq('id',user.id).single());$('login').hidden=true;$('app').hidden=false;$('admin').hidden=!perfil.admin;$('titulo').textContent=perfil.admin?'Painel da Secretaria':'Portal da escola';unidades=check(await db.from('unidades').select('*').order('nome'));hist=[];for(let offset=0;;offset+=500){let page=check(await db.from('historico').select('*').order('id',{ascending:false}).range(offset,offset+499));hist.push(...page);if(page.length<500)break}render();if(perfil.admin){let p=check(await db.from('pedidos').select('*').order('id',{ascending:false}).limit(100));$('pedidos').replaceChildren(...p.map(i=>{let b=el('button',new Date(i.data).toLocaleString('pt-BR'));b.onclick=()=>$('pedidoTexto').textContent=pedidoText(i.itens);return b}))}}
// Limites iguais aos saldos usados pela função movimentar no Supabase.
const campos={secos:'Secos na unidade',cheios:'Cheios na unidade',secos_sme:'Secos na SME',cheios_sme:'Cheios na SME',transito:'Em transporte',pedidos:'Pedidos em aberto',entrega:'Aguardando confirmação'};
const icones={secos:'📦',cheios:'●',secos_sme:'📦',cheios_sme:'●',transito:'🚚',pedidos:'▤',entrega:'◷'};
const operacoes={
  consumo:{icone:'🔥',motivo:'Nenhum botijão cheio na unidade.',descricao:'Registrar um botijão que ficou vazio.'},
  recolher:{icone:'📦',motivo:'Nenhum botijão seco na unidade rural.',descricao:'Dar entrada dos secos na SME.'},
  troca:{icone:'↔',motivo:'É necessário ter secos disponíveis e pedido em aberto.',descricao:'Registrar a troca realizada pelo fornecedor.'},
  transportar:{icone:'🚚',motivo:'Nenhum cheio reservado na SME.',descricao:'Encaminhar os cheios à escola rural.'},
  entregar:{icone:'📍',motivo:'Nenhum botijão em transporte.',descricao:'Registrar a chegada à escola.'},
  confirmar:{icone:'✓',motivo:'Nenhuma entrega aguardando confirmação.',descricao:'Dar entrada dos cheios no estoque da unidade.'},
  cancelar_pedido:{icone:'×',motivo:'Nenhum pedido em aberto.',descricao:'Cancelar quantidade que o fornecedor não entregará.'}
};
function limite(u,k){
  switch(k){
    case 'consumo': return u.cheios;
    case 'recolher': return u.zona==='rural'?u.secos:0;
    case 'troca': return Math.min(u.pedidos,u.zona==='rural'?u.secos_sme:u.secos);
    case 'transportar': return u.zona==='rural'?u.cheios_sme:0;
    case 'entregar': return u.zona==='rural'?u.transito:0;
    case 'confirmar': return u.entrega;
    case 'cancelar_pedido': return u.pedidos;
    default:return 0;
  }
}
function demanda(u){return Math.max(0,(u.zona==='rural'?u.secos_sme:u.secos)-u.pedidos)}
function diaPedido(data=new Date()){
  const dia=new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:'America/Fortaleza'}).format(data);
  return ['Mon','Wed','Fri'].includes(dia);
}
function atualizarBotaoPedido(){
  if(!perfil.admin)return;
  const b=$('pedido'), total=unidades.reduce((s,u)=>s+demanda(u),0), dia=diaPedido();
  let aviso=$('pedidoAviso');
  if(!aviso){aviso=el('p','');aviso.id='pedidoAviso';aviso.className='pedido-aviso';aviso.setAttribute('role','status');b.after(aviso)}
  b.disabled=!dia||total===0;
  aviso.textContent=!dia?'Pedidos permitidos apenas segunda, quarta e sexta (horário de Fortaleza).':total===0?'Nenhuma demanda disponível para um novo pedido.':`Disponível para o pedido geral: ${total} botijão(ões).`;
}
function indicador(k,v,valor){
  const d=el('div','');d.className='estoque-item estoque-'+k+(valor>0?' tem-saldo':'');
  const label=el('span',icones[k]+' '+v);label.className='estoque-label';
  d.append(label,el('strong',valor));return d;
}
function render(){
  $('resumo').replaceChildren(...Object.entries(campos).map(([k,v])=>indicador(k,v,unidades.reduce((a,b)=>a+b[k],0))));
  atualizarBotaoPedido();
  $('unidades').replaceChildren(...unidades.map(u=>{
    const d=el('article','');d.className='unit';
    const cab=el('div','');cab.className='unit-head';
    const zona=u.zona==='rural'?'Zona rural':u.zona==='urbana'?'Zona urbana':'Consumo próprio da SME';
    cab.append(el('h3',u.nome));const tag=el('span',zona);tag.className='unit-zone';cab.append(tag);d.append(cab);
    const estoque=el('div','');estoque.className='unit-stock';
    for(const [k,v] of Object.entries(campos)){
      if(u.zona!=='rural'&&['secos_sme','cheios_sme','transito'].includes(k))continue;
      estoque.append(indicador(k,v,u[k]));
    }
    d.append(estoque);
    const barra=el('div','');barra.className='mov-toolbar';barra.append(el('h4','Realizar movimentação'));
    const label=el('label','Quantidade');label.className='mov-qty';
    const qty=document.createElement('input');qty.type='number';qty.min='1';qty.step='1';qty.value='1';qty.inputMode='numeric';qty.required=true;label.append(qty);barra.append(label);d.append(barra);
    const actions=el('div','');actions.className='actions action-grid';
    let keys=perfil.admin?(u.zona==='rural'?['consumo','recolher','troca','transportar','entregar','confirmar','cancelar_pedido']:['consumo','troca','confirmar','cancelar_pedido']):['consumo','confirmar'];
    let busy=false;const controles=[];
    function refreshButtons(){
      const q=qty.valueAsNumber, valid=Number.isInteger(q)&&q>0;
      qty.disabled=busy;
      for(const {k,b,nota} of controles){
        const max=limite(u,k);b.disabled=busy||!valid||q>max;
        nota.textContent=max===0?operacoes[k].motivo:!valid?'Informe uma quantidade inteira positiva.':q>max?`Quantidade máxima: ${max}.`:`Disponível: até ${max} — ${operacoes[k].descricao}`;
      }
    }
    for(const k of keys){
      const item=el('div','');item.className='action-item';
      const b=el('button',operacoes[k].icone+' '+labels[k]);b.type='button';b.className='action-button'+(k==='cancelar_pedido'?' action-cancel':'');
      const nota=el('small','');nota.className='action-note';nota.id=`nota-${u.id}-${k}`;b.setAttribute('aria-describedby',nota.id);
      controles.push({k,b,nota});item.append(b,nota);actions.append(item);
      b.onclick=run(async()=>{
        const q=qty.valueAsNumber,max=limite(u,k);
        if(busy||!Number.isInteger(q)||q<=0||q>max)throw Error(`Quantidade inválida. Disponível: ${max}.`);
        if(!confirm(`${labels[k]} — ${u.nome}\nQuantidade: ${q}\nConfirma a movimentação?`))return;
        busy=true;refreshButtons();
        try{await rpc('movimentar',{p_id:u.id,p_acao:k,p_q:q});await load();msg('Movimentação registrada com sucesso.')}finally{busy=false;refreshButtons()}
      });
    }
    qty.addEventListener('input',refreshButtons);refreshButtons();d.append(actions);return d;
  }));
  $('historico').replaceChildren(...hist.map(h=>{let tr=el('tr','');for(let v of [new Date(h.data).toLocaleString('pt-BR'),unidades.find(u=>u.id===h.unidade)?.nome||h.unidade,labels[h.acao]||h.acao,h.quantidade,h.autor])tr.append(el('td',v));return tr}));
}
$('loginForm').onsubmit=run(async()=>{check(await db.auth.signInWithPassword({email:$('email').value,password:$('senha').value}));$('senha').value='';await load()});$('sair').onclick=run(async()=>{check(await db.auth.signOut());location.reload()});$('refresh').onclick=run(load);$('senhaNova').onclick=run(async()=>{let p=prompt('Nova senha (mínimo 12 caracteres)');if(p===null)return;if(p.length<12)throw Error('Senha muito curta');check(await db.auth.updateUser({password:p}));msg('Senha alterada')});$('cadastro').onsubmit=run(async()=>{await rpc('cadastrar',{p_nome:$('nome').value,p_zona:$('zona').value,p_secos:Number($('secos').value),p_cheios:Number($('cheios').value)});await load()});$('pedido').onclick=run(async()=>{if(!diaPedido()||!unidades.some(u=>demanda(u)>0))return;if(!confirm('Registrar pedido de todas as demandas elegíveis?'))return;$('pedido').disabled=true;try{let items=await rpc('gerar_pedido');$('pedidoTexto').textContent=items.length?pedidoText(items):'Sem novas demandas';await load()}finally{atualizarBotaoPedido()}});$('copiar').onclick=run(()=>navigator.clipboard.writeText($('pedidoTexto').textContent));$('csv').onclick=()=>{let quote=v=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';let rows=[['data','unidade','acao','quantidade','autor','antes','depois'],...hist.map(h=>[h.data,h.unidade,h.acao,h.quantidade,h.autor,JSON.stringify(h.antes),JSON.stringify(h.depois)])];let a=document.createElement('a');a.href=window.URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(quote).join(';')).join('\n')],{type:'text/csv'}));a.download='historico-sigas.csv';a.click();setTimeout(()=>window.URL.revokeObjectURL(a.href),1000)};
if(KEY==='SUA_CHAVE_PUBLICAVEL'){msg('Configure config.js conforme o manual antes de entrar.');$('loginForm').querySelector('button').disabled=true}else{db=createClient(URL,KEY);db.auth.getSession().then(r=>{if(r.data.session)run(load)()})}
