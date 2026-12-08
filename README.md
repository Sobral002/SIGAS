# SIGÁS — primeira versão funcional para homologação

## Configuração
1. Crie um projeto em https://supabase.com/dashboard. No SQL Editor, execute database/schema.sql uma única vez em projeto novo.
2. Em Authentication > Users, crie o usuário administrador com e-mail e senha forte, confirmando o e-mail. Desative inscrições públicas nas configurações de Auth. Copie o UUID do usuário e execute: `insert into public.perfis(id,admin) values ('UUID_DO_ADMIN',true);` (substitua o UUID).
3. Em config.js, preencha URL do projeto e chave publicável (ou anon). NUNCA use service_role ou chave secreta no GitHub.
4. Crie um repositório GitHub, envie o conteúdo desta pasta para a raiz. Em Settings > Pages, escolha Deploy from a branch, main, /root. Abra o endereço publicado. Configure Site URL e redirect URLs no Supabase para esse endereço.
5. Entre como administrador e cadastre as escolas e a unidade Secretaria (estoque inicial real). Para cada escola, crie o usuário em Authentication > Users, copie seu UUID e o UUID da unidade em Table Editor > unidades. Execute `insert into public.perfis(id,unidade,admin) values ('UUID_USUARIO','UUID_UNIDADE',false);`. Distribua as credenciais por canal privado. Oriente alteração da senha no primeiro acesso. Não há cadastro de contas diretamente pelo painel nesta versão.

## Operação
- Consumo: converte cheio em seco. Inclua o botijão em uso no saldo cheio até ficar vazio.
- Rural: recolher seco para SME; gerar pedido; registrar troca; transportar; registrar chegada; escola confirma. Só secos fisicamente na SME entram no pedido rural.
- Urbana e consumo próprio: gerar pedido; registrar troca; confirmar recebimento. A Secretaria pode confirmar seu próprio consumo.
- Pedido geral: permitido segunda, quarta e sexta no horário de Brasília/Fortaleza. Quantidades já pedidas não são pedidas novamente. Cancelamento libera saldo; registre apenas se o fornecedor não entregará aquela quantidade. Pedidos anteriores são retratos históricos, não documentos atualizados.
- Histórico: registra autor UUID, data e saldos antes/depois. CSV exportável. Use impressão do navegador para PDF, se necessário.

## Homologação antes de uso real
Crie duas escolas fictícias e usuários distintos. Verifique que uma não lê nem modifica a outra, inclusive por API. Teste consumo sem saldo, troca parcial, pedido repetido, fluxo rural completo, confirmação duplicada, cancelamento e concorrência. Verifique totais físicos e histórico. Faça backup regular do banco e teste restauração. Valide política de armazenamento e transporte de GLP com responsáveis competentes.

## Limites desta entrega
Código inicial não executado contra Supabase real. Não é implantação de produção. Ainda faltam cadastro/reset de contas pelo painel via função de servidor, correção justificada de estoque, relatórios PDF/XLSX próprios, filtros e paginação de pedidos, recuperação de senha por e-mail e exigência automática de troca de senha inicial. Histórico não pode ser alterado por usuários comuns, mas administradores do banco podem fazê-lo. O plano gratuito tem limites e não garante retenção/backup permanente. Não inclua dados reais antes da homologação.
