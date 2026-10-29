# Sessão ajustes-revisao1 · ajustes pequenos da reunião de 15/10

Branch `claude/local-ajustes-revisao1-0420c4`, a partir de `drop/redesenho-camila-v2` (2c509f9). Sessão encerrada a pedido do Gabriel no meio do trabalho: o que está aqui é a parte de banco dos itens 1 a 4. Nada foi aplicado, nada foi publicado.

## Pronto (banco, commit WIP)

Migration `supabase/migrations/0050_ajustes_revisao1.sql`, **escrita e testada no Postgres local, não aplicada. Precisa de revisão do Gabriel antes do `supabase db push`.**

1. Taxa de deslocamento proporcional aos dias. `parametro.taxa_deslocamento_dias_base = 6` e `privado.taxa_deslocamento(cidade_id, dias)`: taxa da cidade (ou da região quando a cidade tem zero, mesma regra da cobertura da Isadora) x dias / 6, arredondada ao centavo. 6 dias R$ 350, 12 dias R$ 700, 8 dias R$ 466,67. `api.salvar_proposta` grava o valor proporcional no contrato; `api.proposta` devolve a taxa de cada pacote (`pacotes[].taxa_centavos`) e a base (`familia.cidade.taxa_dias_base`).
2. Pacote fora do padrão: coluna `pacote.sob_medida`. Entra na proposta como qualquer pacote ativo, com taxa proporcional; fica fora de `privado.agente_planos` (a Isadora só oferece os planos da apresentação).
3. Cartão em até 4x sem juros: a migration abre uma versão nova de cada pacote vigente com `parcelas_max_sem_juros < 4` (fecha a atual ontem, abre a nova hoje, mesmo preço). Versão usada em contrato nunca é editada em preço ou parcelas. Texto `mensagem_modelo.link_pagamento` passa de 3x para 4x (só o número). Não existe opção de juros por conta do cliente.
4. Pix 5% automático: condição "Pix à vista" com `requer_aprovacao = false`. `api.salvar_proposta` agora só pede aprovação para desconto manual ou condição marcada com `requer_aprovacao` (antes, todo percentual pedia).

Seed atualizado (pacotes já com 4x, Pix sem aprovação, texto do link). Testes: novo `supabase/tests/050_ajustes_revisao1.sql` (19); `008`, `018`, `019` ajustados (o fluxo de aprovação do 018 usa agora uma condição de teste com `requer_aprovacao`). Rodados no Postgres local: 000, 008, 018, 019 e 050 verdes. A suíte inteira não rodou depois da mudança. Antes da mudança, só o `016_seguranca` falhava (tempo de máquina, não lógica).

## Feito na retomada de 27/10 (app)

Commits WIP em ordem: `2a3d229`, `b35f189`, `3ed3cf6` (PRD, separado), `d54a0ea`, e os três que aproveitaram as worktrees dos agentes. Último commit no fim deste arquivo.

1. Proposta (itens 1 a 4, lado do app). `PacoteProposta` ganhou `sobMedida` e `taxaCentavos` (taxa proporcional que a 0050 devolve por pacote). O formulário da proposta usa a taxa do pacote escolhido, não a da cidade, e marca "pacote sob medida" na descrição. Demonstração: pacotes vigentes em 4x, Pix sem aprovação, `taxa_deslocamento_dias_base` = 6 e `taxaProporcional` espelhando `privado.taxa_deslocamento`; o texto `link_pagamento` diz 4x. Testes: `calculo.test.ts` (Pix sem aprovação, condição marcada pede), `venda.test.ts` (Pix entra sem aprovação e gera o link; 12 dias pagam o dobro da taxa de 6; desconto manual barra o link), `acoes.test.ts` (idem pela ação). A paridade dos parâmetros procura também na 0050, porque o parâmetro novo nasce na migration e não no seed.
2. Configurações: botão "Novo pacote" (nome, dias, horas, preço, parcelas, vigência, gemelar, sob medida marcado por padrão) com `criarPacoteAction`; `sob_medida` no `types.ts`, no repositório Supabase e na demonstração; "sob medida" aparece na linha do pacote. Teste em `configuracoes/dados/demonstracao.test.ts`. Na demonstração o pacote novo não aparece na proposta (a loja de Configurações é separada da loja de venda); no Supabase aparece, porque `api.proposta` lê `pacote`.
3. PRD (commit separado `3ed3cf6`): 3.2 (4x, tabela de parcelas em 4x, pacote sob medida), 3.3 (taxa proporcional), condições comerciais, 6.3 (`pacote.sob_medida`), seed, C-04 e C-05 resolvidos, C-30 e `link_pagamento` em 4x, C-37 novo (parâmetro da base de dias, com [confirmar] para Apucarana e Arapongas).
4. Item 5, Famílias: etiquetas de motivo no lugar do filtro "Com freio": "Aguardando resposta" (P2 proposta enviada, em negociação), "Aguardando contrato" (ganho, contrato gerado, aguardando assinatura) e "Aguardando pagamento" (assinado, cobrança gerada). Saem do estágio da oportunidade (`etiquetaDoEstagio`, sem campo novo), aparecem como selo na linha e como filtro em pílula; o número "Com freio" virou "Aguardando a família". O freio do capítulo 8 não mudou: botão no cabeçalho da família, selo de atenção na linha e o grupo "Com o freio puxado" no fim da lista continuam; família em freio fica sem etiqueta.
5. Itens 6, 7 e 11, aproveitados das worktrees dos agentes (que partiam de `d8bdaa2`, anterior ao redesenho; os patches foram lidos e encaixados no código atual, as worktrees ficaram intactas):
   - Item 6, pipeline: coluna "Sessão não realizada" logo depois de "Sessão agendada", com quem teve a última sessão cancelada, sem comparecimento ou remarcada (`sessao-nao-realizada.ts`, lido de `api.sessoes_venda`, sem migration), selo da situação no cartão e filtro "Sessão de venda" no computador e na folha do celular. A coluna não é estágio do banco: não recebe cartão arrastado; o cartão sai dela arrastando para um estágio de verdade. Na demonstração a coluna fica vazia (não há sessão nessa situação no seed); a regra tem teste próprio.
   - Item 7, Tarefas por equipe: abas Kanban e Lista e filtro por pessoa, na URL (`?visao=lista&pessoa=`). A pessoa é da equipe (nome de quem é responsável), nunca de família. A lista é só leitura; as ações seguem no Kanban. e2e novo `tests/e2e/p18-tarefas/tarefas-equipe.spec.ts`; o axe achou a região rolável da lista sem foco por teclado, corrigido.
   - Item 11, Painel: rótulos do eixo x do gráfico de colunas não se sobrepõem (passo mínimo pelo rótulo mais longo) e o número grande quebra em vez de estourar no celular.

6. Correções da revisão (subagente revisor, sem achado grave): o cartão movido sai na hora da coluna "Sessão não realizada"; soltar nessa coluna avisa que ela é só uma visão; falha da agenda de sessões deixa a coluna vazia em vez de derrubar o pipeline; `taxaDiasBase` (com 6 fixo no app) saiu, porque nada lia. Ficaram como estão, anotados: o filtro de pessoa das Tarefas usa o nome da pessoa da equipe na URL (o tipo `TarefaEquipe` não traz o id do responsável), e "Novo pacote" grava pacote e primeira versão em duas chamadas, como o `criarPacote` que já existia.
7. Item 10, portal da família só para a equipe: interruptor `parametro.portal_familia.externo_ativo`, que nasce falso (ausente também vale fechado). Migration `0055_portal_familia_fechado.sql`, **escrita e testada no Postgres local, não aplicada**: redefine `privado.portal_acesso` (42501 com o portal fechado, o que fecha `api.portal_familia`), `public.portal_familia_localizar` (responde `fechado` antes do limite de taxa, sem e-mail) e `api.portal_familia_liberar` (recusa `portal_fechado`: nenhum convite sai). Nada é apagado; a equipe segue vendo `/portal-familia` e a prévia. Seed com a chave falsa; demonstração espelha a regra; a página de entrada diz "O portal da família ainda não está aberto. Quando abrir, a equipe da Kraamzorg avisa você por aqui." (frase no componente, como as vizinhas; se for para `mensagem_modelo`, precisa do Leonardo). Os testes do portal aberto ligam o interruptor: pgTAP 027 dentro da transação, Vitest no `beforeEach`, e o e2e da relação sobe a demonstração com `KZ_PORTAL_EXTERNO_DEMO=1` (só em `playwright.relacao.config.ts`). pgTAP novo `055` (14).
8. pgTAP `013_agente_parte1` estava vermelho desde a 0050 (esperava "3x de R$ 2.700"); agora espera "4x de R$ 2.025". O prompt da Isadora (`n8n/prompts/isadora-system.md`) cita "3x de R$ 2.700" só como exemplo do formato da variável; não mexi (texto do Leonardo).

Verificado: `pnpm typecheck` e `pnpm lint` limpos (1 aviso que já existia). Vitest dos módulos mexidos verde. e2e só das telas mexidas, celular e computador: Configurações/pacotes, proposta e formulário (P29/P30), lista de Famílias, pipeline (P15 a P17) e Tarefas por equipe. pgTAP no Postgres local (banco recriado com 0050 e 0055): 008, 013, 018, 019, 027 (P49), 050 e 055 sem `not ok`; o subagente rodou a suíte inteira e só o 013 falhava, já corrigido. `e2e:offline` não rodou. O e2e do portal (`tests/e2e-relacao/portal-familia.spec.ts`) tem 6 falhas em 12, as mesmas na base `ec6cd77` antes do item 10 (axe em `definition-list` na tela da família, 25 px de rolagem lateral em `/portal-familia` no celular e dois timeouts): vêm de antes, não desta frente.

## Falta, em ordem

1. Item 9 (vários papéis por usuário, enfermeira só vê família designada, Edilaine vê tudo, designação por seleção do cadastro de equipe): parado para revisão. Desenho e SQL na seção abaixo. Nada foi escrito em `supabase/migrations/`.
2. Revisar e aplicar a 0050 e a 0055 (Gabriel). A 0055 depende da 0027; ela redefine três funções do portal, e quem mexer nelas parte desta versão.
3. Leonardo: frase do portal fechado e quando abrir o portal (trocar `externo_ativo` para verdadeiro).
4. Falhas antigas do e2e do portal da família (axe e rolagem lateral, ver acima): ninguém cuida delas ainda.
5. Item 8 está na kz-visita.

## Item 9: desenho para revisão (não codado)

### O que já existe

- `usuario_papel` já guarda vários papéis por pessoa (0002) e o convite já deixa marcar mais de um (`(auth)/_componentes/formularios.tsx`). Falta editar os papéis de quem já entrou: não existe tela, e as políticas `incluir` e `excluir` de `usuario_papel` (0007) já deixam só a diretoria fazer.
- A enfermeira já só vê família designada: `privado.familias_atribuidas()` (0007) devolve as famílias com designação aceita da profissional cujo `profissional.usuario_id = auth.uid()`. Como as políticas somam papéis com `or`, quem tem também coordenação ou diretoria vê tudo, que é o caso da Edilaine. Quem tem enfermeira e comercial vê a família inteira pelo lado comercial, mas o assistencial continua só o designado (as `assistencial.ler_*` não abrem por comercial).
- A designação na tela do radar já é por seleção (`EscolhaUnica` com as candidatas da tabela `profissional`). O texto livre está um passo antes: o cadastro da profissional na Equipe tem o nome digitado e não liga o cadastro ao login. O formulário só repassa `usuarioId` escondido quando ele já existe; não há como escolher. Sem o vínculo, `familias_atribuidas()` não acha a profissional e a enfermeira não vê nenhuma família, nem a designada.

### O que proponho

1. Equipe, formulário da profissional: campo "Login da profissional" com seleção entre as pessoas com papel `enfermeira` (ou `coordenacao`, para a Edilaine fazer visita) ainda sem cadastro ligado. Ao escolher, o nome do cadastro pode vir do perfil. `api.salvar_profissional` já valida o perfil e recusa login ligado a duas profissionais.
2. Para a coordenação montar essa lista ela precisa ler quem tem papel de enfermeira, e hoje não pode: a política `ler` de `usuario_papel` só mostra os próprios papéis, e todos só para a diretoria. Em vez de abrir a tabela, uma função de `api` devolve só id e nome, só de quem pode ser ligado.
3. Trocar o login de uma profissional que já tem login muda quem lê o prontuário das famílias dela. Proponho que só a diretoria troque, que a coordenação só ligue quando o campo está vazio, e que o perfil ligado precise ter papel `enfermeira` ou `coordenacao`.
4. Configurações ou Usuários: tela da diretoria para marcar e desmarcar papéis de quem já existe, usando as políticas atuais de `usuario_papel` (sem SQL novo). Tirar o último papel de alguém deixa a pessoa sem acesso a nada; a tela avisa antes.

### SQL proposto (migration 0051, ainda não escrita em arquivo)

```sql
-- 1. Lista para o vínculo login x profissional (coordenação e diretoria, AAL2).
create function api.usuarios_para_vincular_profissional()
  returns table (usuario_id uuid, nome text)
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  return query
    select p.id, p.nome
    from public.perfil p
    where p.ativo
      and exists (select 1 from public.usuario_papel up
                  where up.usuario_id = p.id and up.papel in ('enfermeira', 'coordenacao'))
      and not exists (select 1 from public.profissional pr where pr.usuario_id = p.id)
    order by p.nome;
end;
$$;
comment on function api.usuarios_para_vincular_profissional() is 'Revisão 1 item 9: pessoas ativas com papel enfermeira ou coordenacao ainda sem cadastro de profissional, para o campo de seleção da Equipe. Só id e nome. Coordenação e diretoria, AAL2.';
revoke execute on function api.usuarios_para_vincular_profissional() from public, anon;
grant execute on function api.usuarios_para_vincular_profissional() to authenticated;

-- 2. Regra do vínculo, dentro de api.salvar_profissional (create or replace a
--    partir da versão da 0022, acrescentando depois de 'usuario_ja_vinculado'):
--
--   if salvar_profissional.usuario_id is not null and not exists (
--        select 1 from public.usuario_papel up
--        where up.usuario_id = salvar_profissional.usuario_id
--          and up.papel in ('enfermeira', 'coordenacao')) then
--     perform privado.equipe_recusar('usuario_sem_papel_de_visita');
--   end if;
--   if not v_novo
--      and v_antes.usuario_id is not null
--      and v_antes.usuario_id is distinct from salvar_profissional.usuario_id
--      and not privado.tem_papel('diretoria') then
--     perform privado.equipe_recusar('troca_de_login_so_diretoria');
--   end if;
--
--   (v_antes hoje é lido só no ramo de update: a leitura passa para antes
--   dessas checagens.)

-- 3. Auditoria: nada novo. profissional já tem o gatilho auditar (0005, toda
--    tabela de public), e usuario_id não está na lista de colunas ocultas: a
--    troca de login fica no log com antes e depois.
```

Testes pgTAP que acompanham: enfermeira sem vínculo não lê nada pelas `assistencial.ler_*`; com vínculo e designação aceita lê só a família dela; enfermeira com coordenação lê todas; coordenação não troca login já ligado; diretoria troca e o log grava; a função nova recusa comercial e AAL1.

Perguntas para o Gabriel: (a) a coordenação pode ligar login vazio ou só a diretoria? (b) a Edilaine também tem cadastro de profissional (faz visita)? Se sim, ela entra na lista pelo papel `coordenacao`.

## Decisões

- "Pacote fora do padrão" virou pacote cadastrado pela diretoria com `sob_medida`, não uma duração digitada na proposta: o preço continua vindo de `pacote_versao` (nada de preço proporcional no código) e a geração de visitas já lê `pacote.dias`.
- Taxa base da cidade com zero cai para a da região, igual à cobertura da Isadora; antes a proposta só lia a cidade. No seed todas as regiões têm zero, então nada muda nos dados de teste.
- A condição "3x sem juros no cartão" ficou ativa (desligar quebraria propostas já salvas com ela); com o pacote em 4x ela não limita nada. A diretoria pode desligar pela tela.
- Texto da Isadora não mudou: por C-17 ela não diz valor de taxa (`taxa_visivel_agente` falso). Se um dia ligar, a linha "Taxa de deslocamento" de `agente.ficha_para_agente` (0028) precisa dizer que é a cada 6 dias. Não redefini essa função para não conflitar com a sessão da agenda.
- Pix 5% vale na proposta (a condição escolhida). Desconto automático na hora de pagar, se a família escolher Pix no link, não existe: a cobrança tem um valor só.

## Depende do Gabriel ou da Kraamzorg

- Revisar e aplicar a 0050 (`supabase db push`). Ela redefine `api.proposta`, `api.salvar_proposta` e `privado.agente_planos`; sessão que também mexer nelas (ficha de pedido, contratante x pagador) parte desta versão. Aviso deixado na pasta de notas compartilhada.
- Leonardo: texto do link de pagamento com 4x.

## Como retomar

```bash
cd ~/kraamzorg/.claude/worktrees/local-ajustes-revisao1-0420c4
pnpm install --frozen-lockfile
pnpm vitest run src/modules/crm/proposta src/lib/dados --maxWorkers=2
```

Banco local sem Docker nesta máquina: pgTAP e pg_cron foram compilados para o Postgres 17 do Homebrew (o pgvector só existe para o 17). Para subir:

```bash
export PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(id -un) PGDATA=/tmp/kz-pg17-ajustes PGPORT=54351 LC_ALL=en_US.UTF-8
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
psql -h 127.0.0.1 -p 54351 -U postgres -d kraamzorg -f supabase/tests/000_harness.sql -f supabase/tests/050_ajustes_revisao1.sql
```

(`pg_prove` não instalou; `testar.sh` espera `/usr/bin/pg_prove`. Rodar cada arquivo com `psql` e procurar `not ok`.)

Primeiro passo ao voltar: a resposta do Gabriel sobre o item 9; depois o item 10.

Último commit: ver `git log -1` (atualizado no commit deste arquivo).
