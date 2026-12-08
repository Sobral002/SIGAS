-- Execute uma vez em um projeto Supabase novo.
create table public.unidades(id uuid primary key default gen_random_uuid(), nome text not null, zona text not null check(zona in ('urbana','rural','secretaria')), secos int not null default 0 check(secos>=0), cheios int not null default 0 check(cheios>=0), secos_sme int not null default 0 check(secos_sme>=0), cheios_sme int not null default 0 check(cheios_sme>=0), transito int not null default 0 check(transito>=0), pedidos int not null default 0 check(pedidos>=0), entrega int not null default 0 check(entrega>=0), atualizado timestamptz default now());
create unique index unica_sme on public.unidades(zona) where zona='secretaria';
create table public.perfis(id uuid primary key references auth.users(id), unidade uuid references public.unidades(id), admin boolean not null default false, check(admin or unidade is not null));
create table public.historico(id bigint generated always as identity primary key, unidade uuid references public.unidades(id), autor uuid references auth.users(id), acao text not null, quantidade int not null, antes jsonb, depois jsonb, data timestamptz default now());
create table public.pedidos(id bigint generated always as identity primary key, data timestamptz default now(), autor uuid references auth.users(id), itens jsonb not null);
create function public.e_admin() returns boolean language sql stable security definer set search_path=public as $$ select coalesce((select admin from perfis where id=auth.uid()),false) $$;
create function public.minha_unidade() returns uuid language sql stable security definer set search_path=public as $$ select unidade from perfis where id=auth.uid() $$;
alter table unidades enable row level security; alter table perfis enable row level security; alter table historico enable row level security; alter table pedidos enable row level security;
create policy ler_unidades on unidades for select to authenticated using(e_admin() or id=minha_unidade());
create policy ler_perfis on perfis for select to authenticated using(id=auth.uid() or e_admin());
create policy ler_historico on historico for select to authenticated using(e_admin() or unidade=minha_unidade());
create policy ler_pedidos on pedidos for select to authenticated using(e_admin());
revoke insert,update,delete on unidades,perfis,historico,pedidos from anon,authenticated;
create function public.cadastrar(p_nome text,p_zona text,p_secos int,p_cheios int) returns uuid language plpgsql security definer set search_path=public as $$ declare u unidades; begin if not e_admin() then raise exception 'Sem permissão'; end if; insert into unidades(nome,zona,secos,cheios) values(p_nome,p_zona,p_secos,p_cheios) returning * into u; insert into historico(unidade,autor,acao,quantidade,depois) values(u.id,auth.uid(),'cadastro',0,to_jsonb(u)); return u.id; end $$;
create function public.movimentar(p_id uuid,p_acao text,p_q int) returns void language plpgsql security definer set search_path=public as $$ declare u unidades; a jsonb; begin
if auth.uid() is null or not (e_admin() or coalesce(minha_unidade()=p_id,false)) then raise exception 'Sem permissão'; end if;
if p_q is null or p_q<=0 then raise exception 'Quantidade inválida'; end if;
select * into strict u from unidades where id=p_id for update; a:=to_jsonb(u);
if p_acao not in ('consumo','confirmar') and not e_admin() then raise exception 'Somente Secretaria'; end if;
case p_acao
when 'consumo' then u.cheios:=u.cheios-p_q; u.secos:=u.secos+p_q;
when 'recolher' then if u.zona<>'rural' then raise exception 'Somente rural'; end if; u.secos:=u.secos-p_q; u.secos_sme:=u.secos_sme+p_q;
when 'troca' then u.pedidos:=u.pedidos-p_q; if u.zona='rural' then u.secos_sme:=u.secos_sme-p_q; u.cheios_sme:=u.cheios_sme+p_q; else u.secos:=u.secos-p_q; u.entrega:=u.entrega+p_q; end if;
when 'transportar' then u.cheios_sme:=u.cheios_sme-p_q; u.transito:=u.transito+p_q;
when 'entregar' then u.transito:=u.transito-p_q; u.entrega:=u.entrega+p_q;
when 'confirmar' then u.entrega:=u.entrega-p_q; u.cheios:=u.cheios+p_q;
when 'cancelar_pedido' then u.pedidos:=u.pedidos-p_q;
else raise exception 'Ação inválida'; end case;
update unidades set secos=u.secos,cheios=u.cheios,secos_sme=u.secos_sme,cheios_sme=u.cheios_sme,transito=u.transito,pedidos=u.pedidos,entrega=u.entrega,atualizado=now() where id=p_id returning * into u;
insert into historico(unidade,autor,acao,quantidade,antes,depois) values(p_id,auth.uid(),p_acao,p_q,a,to_jsonb(u)); end $$;
create function public.gerar_pedido() returns jsonb language plpgsql security definer set search_path=public as $$ declare u unidades; q int; itens jsonb:='[]'; begin if not e_admin() then raise exception 'Sem permissão'; end if; if extract(isodow from now() at time zone 'America/Fortaleza') not in (1,3,5) then raise exception 'Pedidos somente segunda, quarta e sexta'; end if;
for u in select * from unidades order by id for update loop q:=greatest(0,(case when u.zona='rural' then u.secos_sme else u.secos end)-u.pedidos); if q>0 then itens:=itens||jsonb_build_array(jsonb_build_object('nome',u.nome,'zona',u.zona,'quantidade',q)); update unidades set pedidos=pedidos+q,atualizado=now() where id=u.id; insert into historico(unidade,autor,acao,quantidade,antes,depois) select u.id,auth.uid(),'pedido',q,to_jsonb(u),to_jsonb(x) from unidades x where x.id=u.id; end if; end loop; if jsonb_array_length(itens)>0 then insert into pedidos(autor,itens) values(auth.uid(),itens); end if; return itens; end $$;
revoke execute on function cadastrar(text,text,int,int),movimentar(uuid,text,int),gerar_pedido() from public,anon;
grant execute on function cadastrar(text,text,int,int),movimentar(uuid,text,int),gerar_pedido() to authenticated;
