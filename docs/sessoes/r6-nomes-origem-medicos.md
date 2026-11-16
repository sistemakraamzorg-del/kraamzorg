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

Conferido que o nome trocado não chega a nome de arquivo, `Content-Disposition`, assunto de e-mail, metadado de PDF, log nem URL: os PDFs e as rotas de arquivo usam id, e o contrato usa as pessoas do contrato, não o nome da família.

### Ação 39 · aba "Clientes"

Menu, título da tela, volta da ficha e tour. A rota `/familias` não muda. No portal da enfermeira a aba continua "Famílias" (O-22).

### Ação 40 · classificação de médico parceiro fora da tela

Saem o filtro, o selo e o campo na aba Médicos, na escolha de médico e nos rótulos. A coluna `medico.classificacao` e a lógica da 0064 ficam; a gravação manda o valor padrão. Aba Médicos e registro de quem indicou continuam.

### Ações 41 e 42 · origem com obstetra, pediatra e "Outro" com texto livre

- Enum `origem_lead` ganha `indicacao_obstetra` e `indicacao_pediatra` (0072a). `indicacao_medica` fica para o histórico e sai da lista do formulário.
- `familia.origem_outro` (0072b), com limite de tamanho, gatilho que zera o texto fora de "outro" e entrada na lista de colunas ocultas da auditoria.
- Formulário de lead: "Outro" abre a caixa de texto; ação, tipos, supabase e demonstração.
- Painel: as origens novas aparecem separadas e somam em indicação médica; `privado.painel_experiencia` conta as duas como indicação.
- DOC 1 (campo `como_chegou`, clínico): só proposta. `supabase/dados/instrumentos/doc1-v2-proposta.json` e o insert da 0072b com `vigente = false`. A entrevista continua na versão vigente.

## O que ficou de fora e por quê

- Quadro de tarefas por equipe (`TarefaEquipe.familia`) e cartão de oferta da enfermeira (`Oferta.familia`): as funções do banco devolvem só o nome, sem o id da família, então a regra central não alcança. Continuam com o nome de cadastro. Corrigir pede recriar essas funções SQL; a oferta sai da tela por outra frente (F3).
- Tela de duplicatas (`crm/deduplicacao`): continua com o nome de cadastro, que é o que se compara ao mesclar.
- Títulos de tarefa já gravados no banco com "Família X" no texto não mudam (são dado, não exibição).
- Exportação de marketing (CSV): continua com o nome de cadastro.
- Com mais famílias que o limite da consulta (200), o recorte de `listarFamilias` ainda é pelo nome de cadastro; a ordem do que veio é pelo nome exibido.

## Decisões

- A troca fica na fábrica, por cima das duas camadas de dados, e não tela a tela (PRD 6.10 item 1).
- Mais de uma pessoa com papel `mae`: vale a de contato principal, depois a mais antiga.
- Falha na fonte dos nomes nunca derruba a tela: cai no nome de cadastro.
- Portal da enfermeira também mostra o nome da paciente (ela já recebe os nomes das pessoas da família); só o rótulo da aba espera a O-22.

## Pendências novas

- Aplicar à mão, nesta ordem e em execuções separadas do SQL Editor: 0072a, depois 0072b. Até lá a homologação com Supabase continua mostrando "Família X" e o formulário de lead falha ao gravar as origens novas.
- pgTAP `supabase/tests/072_origem_nomes_clientes.sql`: escrito, não rodado.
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
| `0072b_origem_outro_nomes_clientes.sql` | `familia.origem_outro` (limite, gatilho de coerência, coluna oculta na auditoria, grants de inclusão e alteração); `api.lead_origem` devolvendo o texto livre; `privado.painel_experiencia` contando as origens novas; `api.nomes_de_clientes`; proposta v2 do DOC 1 com `vigente = false`. |

Nenhuma foi aplicada.

## Comandos para testar

```bash
pnpm typecheck && pnpm lint
pnpm vitest run src/lib/dados/nome-cliente.test.ts src/lib/dados/fabrica.test.ts \
  src/modules/crm/ficha src/modules/crm/pipeline src/modules/medicos \
  src/lib/gestao/indicacao-medica.test.ts src/lib/instrumentos/proposta-doc1.test.ts
pnpm test -- --maxWorkers=2
# depois de aplicar 0072a e 0072b num banco local:
supabase test db   # inclui supabase/tests/072_origem_nomes_clientes.sql
```

Roteiro manual (demonstração, 390 px e computador): abrir Clientes e ver a lista pelo nome da paciente em ordem alfabética; buscar pelo primeiro nome; abrir a ficha e o quadro de vendas; cadastrar um lead com origem "Outro" e texto; abrir Médicos e conferir que não há filtro nem selo de parceiro.
