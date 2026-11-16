# R6 · F2 Nomes, origem e médicos

Revisão 2 da interface (reunião de 10/11/2026), ações 38 a 42. PRD v4.8: D-26, D-27, 6.2, 6.10 item 1, 9.1 (K-32), 20.4.
Branch `r6-nomes-origem-medicos`, a partir de `r6-ata-revisao2`.

## O que foi feito, por ação

### Ação 38 · nome completo da paciente no lugar de "Família X"

Mudança de exibição, não de modelo. `familia.nome_exibicao` continua gravado como está e a família continua a entidade raiz.

- A regra mora num lugar só: `src/lib/dados/nome-cliente.ts` (`nomeAExibir`: o nome da pessoa com papel `mae`; sem ela, o nome de cadastro).
- A fábrica dos repositórios (`src/lib/dados/fabrica.ts` com `nomes-a-exibir.ts`) aplica a regra a tudo o que as duas implementações devolvem, supabase e demonstração. Nenhuma tela monta o nome. Os campos trocados são `nomeFamilia`, `familiaNome` e `nomeExibicao` ao lado de `familiaId`, e `nome` ou `nomeExibicao` do objeto na chave `familia` (e da raiz em `familias.listarFamilias`).
- Fonte dos nomes no banco: `api.nomes_de_clientes(uuid[])` (0072b), com os mesmos leitores de `pessoa` e a enfermeira nas famílias atribuídas. Na demonstração: as pessoas da loja (`demonstracao/nomes-de-clientes.ts`).
- Se a função ainda não existir no banco, ou falhar, a tela fica com o nome de cadastro, sem erro.
- Ordem alfabética: a lista de Clientes já ordenava na tela pelo nome recebido; `listarFamilias` (equipe e portal) é reordenada depois da troca.
- Busca: acha pelo nome da paciente e continua achando pelo nome de cadastro (supabase: `filtroDeNome` em `supabase/familias.ts`; demonstração: `pacienteCombina`).
- Quem lê fora dos repositórios usa `exibirNomesDeClientes` (feito na conversa aberta do agente).
- Textos: subtítulo e campo de busca de Clientes falam em "nome da paciente". Tour de Clientes atualizado.
- Revisão: três superfícies que tinham o nome sem o id ao lado passaram a levar `familiaId` e entram na regra central: cabeçalho do documento de evolução (`BaseEvolucao`), pagamentos da equipe (`PagamentoEquipe`) e extrato (`LinhaExtrato`). No banco, `privado.pagamento_equipe_json` e `api.extrato` devolvem `familia_id` (0072b). Em `meusPagamentos` (enfermeira) id e nome continuam nulos.
- Revisão: `api.nomes_de_clientes` repete a regra do MFA da política `exige_mfa_do_perfil`. Enfermeira, financeiro, coordenação e diretoria só recebem nome em AAL2; comercial puro lê em AAL1, como na tabela.

Conferido que o nome trocado não chega a nome de arquivo, `Content-Disposition`, assunto de e-mail, metadado de PDF, log nem URL: os PDFs e as rotas de arquivo usam id, e o contrato usa as pessoas do contrato, não o nome da família.

### Ação 39 · aba "Clientes"

Menu, título da tela, volta da ficha e tour. A rota `/familias` não muda. No portal da enfermeira a aba continua "Famílias" (O-22).

### Ação 40 · classificação de médico parceiro fora da tela

Saem o filtro, o selo e o campo na aba Médicos, na escolha de médico e nos rótulos. A coluna `medico.classificacao` e a lógica da 0064 ficam; a gravação manda o valor padrão. Aba Médicos e registro de quem indicou continuam.

Revisão:

- "Quem indicou" oferece todos os médicos da base, não só quem tinha linha de relacionamento. `api.parceiros_listar` devolve a chave `medicos` e `api.indicacao_registrar` aceita qualquer médico sem família, criando a linha de `privado.parceiro_medico` sob demanda (0072b). Assim o médico gravado como assistente antes da mudança pode ser escolhido sem nenhum passo escondido. Depois da primeira indicação ele aparece em Parceiros médicos como "Em conversa inicial".
- A expressão "médico parceiro" saiu dos textos da tela Parceiros médicos, das frases de erro e do aviso de sucesso. A frase de `classificacao_invalida` foi reescrita (o campo não existe mais).

### Ações 41 e 42 · origem com obstetra, pediatra e "Outro" com texto livre

- Enum `origem_lead` ganha `indicacao_obstetra` e `indicacao_pediatra` (0072a). `indicacao_medica` fica para o histórico e sai da lista do formulário.
- `familia.origem_outro` (0072b), com limite de tamanho, gatilho que zera o texto fora de "outro" e entrada na lista de colunas ocultas da auditoria.
- Formulário de lead: "Outro" abre a caixa de texto; ação, tipos, supabase e demonstração.
- Painel: as origens novas aparecem separadas e somam em indicação médica; `privado.painel_experiencia` conta as duas como indicação.
- Revisão: registrar quem indicou não desfaz mais a separação. `api.indicacao_registrar` (e a demonstração) gravam a origem pela especialidade do médico: obstetra, pediatra ou, nas outras, a origem médica que a família já tinha, senão `indicacao_medica`. A regra em TypeScript é `origemDaIndicacao` (`src/lib/gestao/painel.ts`).
- Revisão: a despesa de marketing aceita os canais "Indicação do obstetra" e "Indicação do pediatra" (formulário e validação da ação), para o custo por canal casar com os leads novos.
- DOC 1 (campo `como_chegou`, clínico): só proposta. `supabase/dados/instrumentos/doc1-v2-proposta.json` e o insert da 0072b com `vigente = false`. A entrevista continua na versão vigente.

## O que ficou de fora e por quê

- Título da aba e da tela "Parceiros médicos": a reunião não tratou dele, fica como está.
- `mensagem_modelo.parceiros_aviso_vedacao`: não foi tocado, espera o jurídico (O-14).
- Quadro de tarefas por equipe e cartão de oferta da enfermeira: ficaram com o nome de cadastro nesta frente. Resolvido na R6b (abaixo), exceto a oferta, que fica assim de propósito.
- Tela de duplicatas (`crm/deduplicacao`): continua com o nome de cadastro, que é o que se compara ao mesclar.
- Títulos de tarefa já gravados no banco com "Família X" no texto não mudam (são dado, não exibição).
- Exportação de marketing (CSV): continua com o nome de cadastro.
- Com mais famílias que o limite da consulta (200), o recorte de `listarFamilias` ainda é pelo nome de cadastro; a ordem do que veio é pelo nome exibido.

## Decisões

- A troca fica na fábrica, por cima das duas camadas de dados, e não tela a tela (PRD 6.10 item 1).
- Mais de uma pessoa com papel `mae`: vale a de contato principal, depois a mais antiga.
- Falha na fonte dos nomes nunca derruba a tela: cai no nome de cadastro.
- O código de recusa `parceiro_inexistente` foi mantido (só a frase mudou), para não mexer em quem já trata o código.
- Médico de especialidade "outro" não tem origem própria: mantém obstetra ou pediatra se o comercial já tinha escolhido, senão fica a genérica.
- Antes da 0072b aplicada, `parceiros_listar` não devolve `medicos`: a tela usa quem tem relacionamento, como era.
- Portal da enfermeira também mostra o nome da paciente (ela já recebe os nomes das pessoas da família); só o rótulo da aba espera a O-22.

## Pendências novas

- Aplicar à mão, nesta ordem e em execuções separadas do SQL Editor: 0072a, depois 0072b. Até lá a homologação com Supabase continua mostrando "Família X" e o formulário de lead falha ao gravar as origens novas.
- pgTAP `supabase/tests/072_origem_nomes_clientes.sql` (38 testes, com os casos de AAL, enfermeira atribuída, financeiro com contrato e indicação por especialidade): escrito, não rodado.
- pgTAP `supabase/tests/027_p50_indicacoes.sql`: duas asserções trocadas de `indicacao_medica` para `indicacao_obstetra` (a médica do teste é obstetra). Não rodado.
- `familia_id` em `privado.pagamento_equipe_json` e `api.extrato` não tem caso de pgTAP próprio; o mapeamento está coberto em `nome-cliente.test.ts`.
- Busca pelo nome da paciente (Supabase): usa as 100 primeiras pacientes que combinam com o termo, em ordem alfabética (antes o recorte variava a cada consulta). Termo muito comum numa base maior que isso corta o resto; a saída é levar o filtro para uma função de `api`.
- `pnpm test -- --maxWorkers=2` não limita os workers: o script é `vitest run` e o que vem depois do `--` vira filtro de arquivo, não opção. Para limitar de verdade: `pnpm vitest run --maxWorkers=2`.
- Confirmar com a cliente o título "Parceiros médicos" da aba, já que a classificação saiu da tela.
- Caminho Supabase nunca rodado contra banco: `filtroDeNome` (`.or` com `referencedTable`) e a RPC `nomes_de_clientes`.
- E2E (`tests/e2e/p16-ficha`, `p15-p17-pipeline`, `tests/e2e-relacao`) atualizados para os nomes novos, não rodados.
- K-32: a coordenadora precisa aprovar formalmente a versão `v2-2026-11` do DOC 1 antes de ela virar vigente.
- O-22: confirmar se a aba do portal da enfermeira também vira "Clientes".
- Arquivos compartilhados tocados: `src/lib/db/types.ts` (enum, coluna e as duas funções, em bloco próprio), `src/modules/crm/pipeline/estagios.ts` (lista de origens), `src/modules/tour/passos.ts`, `src/lib/navegacao/index.ts`, `src/lib/dados/fabrica.ts`, `src/lib/gestao/painel.ts`, `src/lib/dados/tipos-gestao.ts`. Depois de aplicar as migrations, regenerar `types.ts`.
- Testes de outras frentes que procuram a família por "Família Teste X" numa saída de `criarRepositorios` ou `obterRepositorios` precisam trocar para o nome da paciente ao juntar os branches.

## Migrations

| Arquivo | O que faz |
| :-- | :-- |
| `0072a_origem_obstetra_pediatra.sql` | `alter type origem_lead add value` para `indicacao_obstetra` e `indicacao_pediatra`. Sozinho, porque o valor novo não pode ser usado na mesma transação. |
| `0072b_origem_outro_nomes_clientes.sql` | `familia.origem_outro` (limite, gatilho de coerência, coluna oculta na auditoria, grants de inclusão e alteração); `api.lead_origem` devolvendo o texto livre; `privado.painel_experiencia` contando as origens novas; `api.nomes_de_clientes` (com a regra do MFA); `api.indicacao_registrar` recriada (qualquer médico da base, origem pela especialidade); `api.parceiros_listar` recriada (chave `medicos`); `privado.pagamento_equipe_json` e `api.extrato` recriadas com `familia_id`; proposta v2 do DOC 1 com `vigente = false`. |

Nenhuma foi aplicada.

## Comandos para testar

```bash
pnpm typecheck && pnpm lint
pnpm vitest run src/lib/dados/nome-cliente.test.ts src/lib/dados/fabrica.test.ts \
  src/modules/crm/ficha src/modules/crm/pipeline src/modules/medicos \
  src/lib/gestao/indicacao-medica.test.ts src/lib/instrumentos/proposta-doc1.test.ts \
  src/lib/dados/demonstracao/relacao.test.ts
pnpm test -- --maxWorkers=2
# depois de aplicar 0072a e 0072b num banco local:
supabase test db   # inclui supabase/tests/072_origem_nomes_clientes.sql
```

Roteiro manual (demonstração, 390 px e computador): abrir Clientes e ver a lista pelo nome da paciente em ordem alfabética; buscar pelo primeiro nome; abrir a ficha e o quadro de vendas; cadastrar um lead com origem "Outro" e texto; abrir Médicos e conferir que não há filtro nem selo de parceiro; em Parceiros médicos, registrar uma indicação escolhendo um médico que não está na lista de relacionamento e conferir que a família fica com a origem da especialidade dele.

## R6b (16/11) · ação 38, o que sobrou

Frente `r6b-nomes-restantes`, a partir de `r6-ata-revisao2`. PRD sem mudança: D-27 já diz "em toda lista, cartão e cabeçalho"; aqui só se fecham superfícies que a regra central não alcançava.

### O que mudou

- **Quadro de tarefas por equipe.** `api.tarefas_por_equipe` passa a devolver `familia_id` em cada tarefa (migration `0082_tarefas_equipe_familia_id.sql`, `create or replace`, mesma assinatura e jsonb de retorno, mesmos grants e a mesma checagem de coordenação e diretoria em AAL2 antes de tudo). `TarefaEquipe.familia` virou `familiaNome`, com `familiaId` ao lado: assim a fábrica troca pelo nome da paciente no ponto único (`nome-cliente.ts`), nas duas camadas (supabase e demonstração). Antes da 0082 aplicada o banco não manda o id: `familiaId` fica nulo e a tela mostra o nome de cadastro, sem erro.
- **Radar, nascidos e lista do pré-natal.** Achado da varredura: `RadarFamilia`, `RadarNasceu` e `ConsultaPrenatalResumo` guardavam o nome da família em `nome`, ao lado de `familiaId`. A regra central só troca `nomeFamilia`, `familiaNome` e `nomeExibicao` (trocar `nome` solto seria arriscado: há objetos com `familiaId` e `nome` de outra pessoa), então essas três telas ainda mostravam "Família X". O campo virou `nomeFamilia` nos três tipos, no mapeador do banco, na demonstração, nas telas (radar em lista e em cronograma, cartão da consulta, lista de nascidos, início da gestão, aviso de chegadas do pré-natal) e na ordenação, que agora segue o nome mostrado. Sem migration: as funções do banco já devolviam `familia_id` e `nome`.
- **Conferidos, sem mudança** (já cobertos pela R6, com asserção no teste): cabeçalho do documento de evolução (`familiaId` e `familiaNome`), pagamentos da equipe e extrato (0072b).
- **Oferta da enfermeira (`Oferta.familia`): de propósito, não muda.** O pgTAP `024_seguranca_onda` exige que a oferta não traga `familia_id` antes do aceite, e `api.nomes_de_clientes` só devolve nome à enfermeira nas famílias atribuídas (`privado.familias_atribuidas` conta só designação `aceita`). Pôr o id não trocaria nada e poria um id onde a regra proíbe; resolver o nome dentro de `api.minhas_ofertas` mostraria o nome completo da paciente antes do aceite. A oferta fica com o nome de cadastro, e a oferta pelo app está desligada por padrão (O-21).
- **Ficam com o nome de cadastro de propósito:** duplicatas (`crm/deduplicacao`), exportação CSV de marketing, portal da própria família (`PortalFamiliaCompleto.nomeFamilia`).

### Decisões

- Renomear o campo em vez de ensinar `nome` à regra central: a regra continua cega a campos genéricos, e o compilador acusa qualquer uso esquecido.
- Título com o nome de cadastro gravado no texto (revisão da ação 38): a regra central agora troca, no campo `titulo` de qualquer objeto com `familiaId`, o nome de cadastro (lido do `familiaNome`, `nomeFamilia` ou `nomeExibicao` do mesmo objeto, antes da troca) pelo nome da paciente. O dado gravado não muda; só a exibição. No quadro de equipes a linha auxiliar da paciente some quando o título já a traz.
- Rótulos de coluna e de campo "Família" ficam como a R6 deixou; o que mudou é o valor.

### Testes

- pgTAP novo `supabase/tests/082_tarefas_equipe_familia_id.sql` (13 testes): comercial, contadora, conta sem papel e coordenação ou diretoria em AAL1 recusados (42501); coordenação e diretoria em AAL2 recebem `familia_id` e o nome de cadastro, nulo na tarefa sem família; segurança da função preservada. A suíte inteira de pgTAP (64 arquivos, 5924 testes) passou num banco local novo com as migrations até a 0082.
- Vitest: mapeador de `tarefasEquipeDoBanco`, `nome-cliente.test.ts` (as três formas novas, e a demonstração de ponta a ponta com quadro, radar e consultas).

### Pendências

- Aplicar à mão a `0082` (qualquer momento depois da 0072b); `src/lib/db/types.ts` não muda (retorno continua `Json`).
- Roteiro manual (demonstração, 390 px e computador): em Tarefas da equipe, a linha de cada tarefa e o painel "Família" mostram a paciente; em Radar e em Pré-natal, os cartões e o cronograma mostram a paciente, em ordem alfabética onde há ordenação.
- Texto livre dentro de `corpo` e `resumo` (notificação, evento) ainda leva o nome de cadastro quando foi gravado assim; só `titulo` é trocado. Título de objeto sem `familiaId` e sem campo de nome ao lado também fica como gravado.
