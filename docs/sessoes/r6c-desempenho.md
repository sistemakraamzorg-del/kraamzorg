# R6c, ação 52 · Desempenho do banco e plano do Supabase

Data: 16/11/2026. Branch `r6c-desempenho-banco`, a partir de `r6-ata-revisao2` (ae082d5). Ação 52 da Revisão 2 (reunião de 10/11/2026): "otimizar o banco de dados e avaliar a migração para plano pago", por causa da lentidão ao trocar de tela. Autorização do Gabriel (16/11): "Sim, fecha" e "finaliza tudo da ata".

A frente R6 já tinha feito o retorno imediato do toque, os `loading.tsx` e duas paralelizações (`/agente`, `/pipeline`). Faltava o que o `r6-posvenda-notificacoes.md` deixou de fora: medir o banco e propor índices.

## Resumo em seis linhas

1. Com 300 famílias, quase toda consulta das telas responde em 1 a 10 ms no banco local. O banco, sozinho, não explica a lentidão ao trocar de tela nesse volume.
2. As exceções são as contas de capacidade (Radar, Capacidade, painel executivo e Início): 75 a 240 ms com 300 famílias, de 1,4 a 7,7 s com 3.000. Isso é CPU, não falta de índice, e um índice não resolve (seção 4).
3. Dois índices entraram na migration 0088, os únicos que o plano usa sem ser forçado e que baixam tempo e páginas lidas: avisos (3 a 7 vezes mais rápido com 300 famílias, cerca de 10 vezes com 3.000) e a distribuição do nascimento (cerca de 70 vezes mais rápida com 3.000 famílias, sem efeito com 300).
4. No app, quatro leituras em fila viraram paralelas e a tela de Tarefas deixou de chamar o freio uma vez por tarefa.
5. Plano pago: produção precisa ser Pro (o PRD 21.4 já diz isso). Trocar de plano não acelera as contas de capacidade (seção 7).
6. Nada foi aplicado em homologação nem em produção.

## 1. Como medi

- Postgres 17.11 local (Homebrew), porta 54365, `shared_buffers` 128 MB, `work_mem` 4 MB, sem Docker, com as migrations 0001 a 0088 e o seed. Máquina compartilhada com outros agentes rodando testes ao mesmo tempo: os tempos absolutos oscilam muito de uma rodada para outra (a mesma consulta variou até 4 vezes). Valem as comparações alternadas no mesmo banco (antes, depois, antes, depois) e o mínimo de várias execuções, não o número isolado. **Os milissegundos não valem para o Supabase** (outro hardware e outra rede): servem para comparar antes e depois e para ver o que cresce mais rápido que o volume.
- Volume sintético, determinístico, só dado fictício (`supabase/sem-docker/carga/volume-sintetico.sql`, fora do seed e dos testes). Escala 1: 312 famílias e 312 oportunidades, 2.013 mensagens, 627 tarefas, 1.030 avisos, 492 visitas, 7.564 linhas de `log_auditoria`. Escala 10 (medição à parte, rotulada "x10"): 3.012 famílias, 20.013 mensagens, 5.003 tarefas, 10.000 avisos, 4.812 visitas.
- As consultas (`supabase/sem-docker/carga/medir-telas.sql`): as chamadas `api.*` que as telas fazem, e, para as telas que leem tabela direto (vendas, famílias, conversas, tarefas, avisos), o mesmo SQL que o PostgREST monta (filtros, ordem e junção com `familia`), todas com `testes.autenticar_authenticated(..., 'aal2')` e o papel certo, como nos pgTAP. Dois modos: tempo (1 aquecimento e N medidas, mediana e mínimo) e plano (`auto_explain` com análise, buffers e instruções aninhadas, que mostra o que acontece dentro das funções).
- Para repetir: `supabase/sem-docker/scripts/medir-telas.sh` (`ESCALA=10`, `MODO=plano SO=30`).

## 2. Tempos no banco local, antes e depois da 0088 (escala 1, 300 famílias)

Mínimo de 18 execuções (9 por rodada, 2 rodadas alternadas), em ms. Só as linhas com diferença ou com peso estão destacadas na leitura abaixo.

| Tela | Consulta | Antes | Depois |
| :-- | :-- | --: | --: |
| Vendas | cartões do pipeline 1 e 2, `lead_origem`, `pipeline_pendencias`, `pipeline_colunas` | 0,1 a 1,4 | igual |
| Clientes | lista de 200, busca por nome, por telefone, `nomes_de_clientes` | 0,6 a 2,4 | igual |
| Radar | `api.radar_nascimentos` | 75 | 78 |
| Conversas | lista da Isadora, transferências, mensagens, `atendimento_conversas` | 0,2 a 1,3 | igual |
| Início | `api.equipe` | 9,3 | 8,7 |
| Início | `api.capacidade` | 193 | 176 |
| Início | `api.painel_executivo` | 80 | 70 |
| Início | `api.dre`, `agenda`, `alertas_clinicos`, `sessoes_venda`, `pos_vendas` | 0,3 a 3,8 | igual |
| Tarefas | tarefas abertas (comercial, coordenação) | 4,7 e 6,4 | igual |
| Evoluções | `api.evolucoes` abertas e todas | 1,6 | igual |
| Avisos | 50 últimos, comercial | 3,8 | 1,3 |
| Avisos | 50 últimos, diretoria | 3,6 | 0,5 |
| Avisos | 50 últimos, enfermeira, financeiro, marketing | 3,4 a 4,1 | 1,2 a 1,4 |

Leitura: com 300 famílias só os avisos ganham com o índice. As diferenças em Radar, Capacidade e painel estão dentro do ruído da máquina.

## 3. Com 10 vezes o volume (escala 10, 3.012 famílias)

Mínimo, em ms, da rodada mais calma antes da 0088, e o que cada índice fez em comparação alternada (antes, depois, antes, depois):

| Tela | Consulta | Antes (mínimo) | Observação |
| :-- | :-- | --: | :-- |
| Vendas | cartões, origem, pendências | 3 a 6 | sem problema |
| Clientes | lista, buscas | 1,5 a 4 | sem problema |
| Conversas | lista, transferências, mensagens | 0,7 a 3,6 | sem problema |
| Evoluções | `api.evolucoes` | 11 a 19 | por linha, `privado.data_conclusao_atendimento` no filtro |
| Tarefas | tarefas abertas | 53 a 121 | a política de leitura (seção 5) |
| Início | `api.equipe` | 47 a 135 | |
| Radar | `api.radar_nascimentos` | 1.434 a 5.043 | conta de capacidade |
| Início | `api.capacidade` | 4.464 a 7.733 | conta de capacidade |
| Início | `api.painel_executivo` | 1.769 a 4.708 | conta de capacidade |
| Avisos | 50 últimos | 44 a 82 | com o índice, 5 a 7 (todos os papéis medidos) |
| Capacidade | `privado.distribuicao_nascimento()` | 166 a 171 | com o índice, 2,2 a 2,3 |

A faixa larga é o ruído da máquina compartilhada. O que importa é o crescimento: do volume 1 ao 10 as consultas simples ficam em milissegundos e as de capacidade passam de 0,1 a 0,2 s para vários segundos. O PostgREST do Supabase corta consulta do papel `authenticated` em 8 s por padrão (documentação oficial, seção 7). Em volume maior que o medido aqui, `api.capacidade` pode chegar a esse corte.

## 4. O que não é problema de índice: a projeção de capacidade

`privado.capacidade_semanal` (PRD 6.10) é chamada por `api.radar_nascimentos`, `api.capacidade` e `api.painel_executivo`; o Início da diretoria dispara as três na mesma carga, em paralelo. Perfil por função (`track_functions = 'all'`, escala 1): o Radar gasta 184 ms, dos quais 143 ms em `capacidade_semanal` (109 ms só dela) e 27 ms em `capacidade_cenarios`; o resto do Radar (famílias, designações, último contato) soma menos de 30 ms. No plano de `capacidade_semanal` com 3.000 famílias aparece o motivo: o cenário de cada família é multiplicado por cada dia da faixa de nascimento (41.188 linhas), ordenado em disco (`Sort Method: external merge  Disk: 3312kB` com `work_mem` de 4 MB) e passa por uma janela. É trabalho de CPU proporcional a famílias vezes dias, que nenhum índice reduz.

Duas saídas, nenhuma implementada nesta frente porque a 0088 é só de índices e mexe em cálculo de capacidade que o pgTAP e os sócios já conferem (`[confirmar]`, O-24):

- reescrever a projeção para contar por semana em vez de por família e dia (mesma resposta, menos linhas); exige teste de equivalência número a número contra a função atual;
- guardar o resultado por alguns minutos (as quatro telas mostram um retrato semanal, não um número em tempo real); exige decidir a frescura aceitável.

Dentro dessa conta há um único ponto que índice resolve, e ele entrou na 0088: `privado.distribuicao_nascimento` contava as famílias de cada faixa com uma varredura completa de `familia` por dia de faixa (77 varreduras de 3.012 linhas por chamada). Com o índice por expressão cada varredura vira uma leitura de índice: 166 a 171 ms viram 2,2 a 2,3 ms por chamada com 3.000 famílias. Com 300 famílias a função já custa 0,4 ms e o índice não muda nada.

## 5. A política de leitura de avisos e tarefas (achado, sem mudança)

`public.notificacao` e `public.tarefa` têm políticas que chamam `privado.tem_papel(papel)` com uma coluna da linha como argumento. O Postgres não consegue guardar esse resultado: ele roda a função em cada linha avaliada (2.168 chamadas na lista de avisos com 1.030 linhas, escala 1). Sem índice, a consulta "50 últimos avisos" lê e avalia a tabela inteira para depois ordenar. Com `notificacao_criado_em_idx` o Postgres percorre do mais novo e para ao juntar 50 avisos visíveis. Ficou assim porque a 0088 não mexe em política. Duas notas:

- quem enxerga menos de 50 avisos continua percorrendo todos (como antes);
- reescrever a política para comparar com a lista de papéis da pessoa (uma subconsulta fora da linha) tiraria o custo por linha também de Tarefas (hoje 5 a 7 ms com 300 famílias e 53 a 121 ms com 3.000). É mudança de política de segurança: fica para revisão humana, não entrou.

## 6. App: idas ao banco por tela

Contado no código, não medido. "Etapas" são idas em fila; paralelas contam uma.

| Tela | Etapas antes | Etapas depois | O que mudou |
| :-- | :-: | :-: | :-- |
| Vendas, quadro 1 | 4 (cartões, transferências, origem, agenda) | 2 | agenda sai com os cartões; transferências e origem saem juntas |
| Vendas, quadro 2 | 4 a 5 (cartões, transferências, origem, assinatura e pagamento, estágio de antes da pausa) | 3 | transferências e origem juntas; assinatura e pagamento juntas com o estágio de antes da pausa |
| Tarefas | 1 + uma ida ao freio por tarefa com texto para WhatsApp | 1 + uma por (família, categoria) | `listarTarefasTela` lembra a resposta só durante a abertura da tela; recusa e erro continuam recusa e a memória nunca passa de uma requisição |
| Início da diretoria (painel) | 3 (painel do mês, mês anterior, respostas da pesquisa) | 2 | respostas da pesquisa saem junto com o painel do mês |
| Clientes | 3 (famílias, quadros 1 e 2 em paralelo, depois transferências e origem de cada quadro) | 2 | ganha com a mudança de Vendas, que usa a mesma leitura; com `?busca=` a lista inteira ainda é lida duas vezes (ver pendências) |
| Radar, Evoluções, Conversas, Avisos | 1 | 1 | já eram uma leitura só |

Em todas as telas há ainda o que a casca faz antes: o proxy e a tela leem sessão, perfil e papéis (a "segunda barreira" do `exigirSessao`), e a fábrica dos repositórios chama `api.nomes_de_clientes` depois de cada leitura que devolve famílias (ação 38, da outra frente). São idas em fila a cada troca de tela que não toquei: casca e nomes são de outro fluxo de trabalho. Registrado em "Pendências".

Testes novos: `src/modules/mensageria/tarefas/dados.test.ts` (freio uma vez por família e categoria; recusa vale para todas; nada guardado entre aberturas) e `src/modules/painel/dados.test.ts` (as respostas da pesquisa começam antes de o painel do mês voltar; falha delas não derruba o painel; sem MFA nem chega ao banco).

## 7. Plano pago do Supabase

Fonte: páginas oficiais do Supabase, lidas em 16/11/2026 (supabase.com/pricing; supabase.com/docs/guides/platform/compute-and-disk; supabase.com/docs/guides/database/postgres/timeouts). Preço e limite mudam: conferir as três páginas antes de decidir. Reconferidas uma segunda vez na revisão (seção 11): todos os valores da tabela e do parágrafo abaixo batem com o que as páginas mostram.

| | Free | Pro |
| :-- | :-- | :-- |
| Preço | US$ 0 | a partir de US$ 25 por mês |
| Computação | CPU compartilhada, 500 MB de RAM (Nano) | Micro, CPU compartilhada, 1 GB de RAM, coberto por crédito de US$ 10 por mês |
| Banco | 500 MB | 8 GB de disco por projeto, depois US$ 0,125 por GB |
| Pausa por inatividade | pausa depois de 1 semana sem uso | não pausa |
| Backup diário | não incluído | 7 dias; recuperação ponto a ponto é extra (US$ 100 por mês por 7 dias) |
| Log | 1 dia | 7 dias |
| Projetos ativos | 2 | não informado |
| Suporte | comunidade | e-mail |

Outra informação oficial: em organização paga uma instância Nano é cobrada pelo preço da Micro, e o tamanho nunca sobe sozinho (a troca causa uma parada de poucos minutos).

Outras duas informações oficiais: Micro e Nano têm 60 conexões diretas no máximo; as maiores cargas de disco "estouram" por um orçamento de IO que acaba, e o desempenho volta ao nível-base (5 MB/s no Nano, 11 MB/s no Micro). CPU dedicada só a partir do tamanho Large (2 vCPUs); até o Medium a CPU é compartilhada. O papel `authenticated` tem corte de 8 s por consulta; `anon`, 3 s.

Recomendação objetiva:

1. **Produção: Pro, sempre.** Não por velocidade: sem backup diário e com pausa por inatividade, um sistema que guarda dado de saúde de gestantes e recém-nascidos (LGPD art. 11) não pode ir ao ar no Free. O PRD 21.4 já prevê Pro em produção e em homologação.
2. **Homologação: confirmar qual plano está hoje** (não consigo ver daqui). Se estiver no Free, duas coisas são explicadas pelo plano: o projeto pausado depois de 1 semana sem uso (a primeira abertura depois disso demora), e 500 MB de RAM e 5 MB/s de disco-base, que são o menor degrau possível. Nenhuma das duas explica toda troca de tela ficar lenta; só a primeira depois da pausa.
3. **Trocar o plano não conserta a capacidade.** Pro/Micro dobra a RAM (500 MB para 1 GB) mas continua CPU compartilhada, e as contas de capacidade são CPU. CPU dedicada só vem no Large (2 vCPUs), um passo caro para um problema que a reescrita da seção 4 resolve na origem. Trocar o plano antes de medir em homologação seria gastar para não resolver.
4. **Quando subir a computação (Small ou maior):** depois de medir em homologação com o volume real, se o `pg_stat_statements` (relatório de consultas do painel do Supabase) mostrar a projeção de capacidade ainda lenta depois da reescrita, ou as conexões (60 no Micro) esgotando em horário de pico do agente. Sem esses números, não subir.
5. **O que medir em homologação antes de decidir** (pede só leitura, sem número inventado): `api.capacidade`, `api.radar_nascimentos` e `api.painel_executivo` com o volume real de famílias, pelo próprio `pg_stat_statements`; tempo da primeira abertura depois de um período parado.

## 8. Resumo do que mudou no repositório

- Migration `0088_indices_desempenho.sql` (escrita, não aplicada): `notificacao_criado_em_idx` e `familia_nascimento_menos_dpp_idx`. `create index if not exists`, sem `concurrently` (o SQL Editor roda em transação; o aviso está no cabeçalho: bloqueia gravação na tabela durante a montagem, milissegundos neste porte, e em produção vale rodar em momento calmo).
- pgTAP `supabase/tests/088_indices_desempenho.sql` (10 asserções): forma dos índices, predicado igual ao da função, idempotência e o que a RLS deixa ler.
- `supabase/sem-docker/carga/volume-sintetico.sql`, `carga/medir-telas.sql` e `scripts/medir-telas.sh`.
- App: `src/lib/dados/supabase/familias.ts` (transferências e origem em paralelo), `src/modules/crm/pipeline/dados.ts` (agenda com os cartões; assinatura e pagamento com o estágio de antes da pausa), `src/modules/mensageria/tarefas/dados.ts` (freio uma vez por família e categoria), `src/modules/painel/dados.ts`.
- Nenhuma mudança de dado, de tela, de texto ou de tour: nada a espelhar na demonstração, nada a mudar em 390 px ou no computador.

## 9. O que ficou de fora e por quê

- **Reescrita ou cache da projeção de capacidade** (seção 4): é o maior ganho que existe e não é de índice. Pede decisão sobre frescura e teste de equivalência. [confirmar: Leonardo, O-24].
- **Política de leitura de avisos e tarefas** (seção 5): é política de segurança, fica para revisão humana.
- **`api.nomes_de_clientes` depois de cada leitura e a leitura de sessão em dobro** (proxy e tela): são da frente de nomes (ação 38) e da casca; fora do meu escopo e sem medição.
- **Índices testados e descartados**, por não serem usados sem forçar ou não mudarem o tempo (comparação alternada, escala 10): `conversa (ultima_entrada_em desc nulls last)`, `visita (data)`, `tarefa (prioridade desc, vence_em) where aberta`, `oportunidade (pipeline, atualizado_em desc)`, `handoff (conversa_id) where aberto`. Com 300 famílias, nenhum teria efeito.
- **Busca por telefone com `ilike '%dígitos%'`**: varre `pessoa` (3 ms com 3.000 famílias). Um índice de trigramas só valeria bem acima disso.

## 10. Pendências e comandos

Pendências:

1. Aplicar a 0088 em homologação depois de revisão humana (aviso de bloqueio de escrita no cabeçalho).
2. Decidir a reescrita ou o cache da projeção de capacidade (O-24 do PRD).
3. Medir em homologação (seção 7, item 5) antes de qualquer troca de plano; confirmar o plano atual de homologação.
4. `/familias?busca=` lê a lista de famílias, e com ela os quadros 1 e 2, duas vezes na mesma abertura (uma sem busca, outra com). Está em `src/modules/crm/ficha/dados.ts`, arquivo da ficha do cliente; o conserto (guardar a leitura dos quadros por requisição com `cache` do React) não entrou para não pisar na outra frente.
5. O PostgREST manda a lista de ids de família na URL (`familiasComTransferenciaAberta`, `.in("familia_id", ids)`): cerca de 37 bytes por família. Confirmar o limite de tamanho de URL do gateway do Supabase antes de a base chegar a milhares de famílias. A função também é usada pela ficha (`ficha.ts`), por isso não mexi.
6. A pontuação do lead (`privado.recalcular_score`) roda em cada família, oportunidade, conversa e mensagem; a carga sintética de 3.000 famílias passou de 5 minutos com ela ligada. Não medi o custo por mensagem recebida no caminho do agente: vale medir antes do volume de produção.

Comandos:

```bash
# banco local e tudo que roda aqui
export PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(whoami) PGDATA=/tmp/kz-pg-54365 PGPORT=54365 LC_ALL=C
supabase/sem-docker/scripts/iniciar.sh
supabase/sem-docker/scripts/medir-telas.sh                  # 300 famílias; ESCALA=10 para 3.000
P=~/.cpan/build/TAP-Parser-SourceHandler-pgTAP-3.37-0
(cd supabase/tests && PERL5LIB=$P/blib/lib $P/blib/script/pg_prove --host 127.0.0.1 --port 54365 --dbname kraamzorg --username postgres *.sql)
pnpm vitest run src/modules/mensageria/tarefas src/modules/painel src/modules/crm/pipeline
supabase/sem-docker/scripts/parar.sh
```

Resultado desta frente: pgTAP 64 arquivos e 5.921 asserções verdes; Vitest 286 arquivos e 3.987 testes verdes (1 arquivo e 80 testes já ignorados antes); `pnpm typecheck` limpo; `pnpm lint` sem erro (dois avisos antigos em arquivos que não toquei).

## 11. Revisão (16/11/2026): o que foi conferido e o que ficou como está

Conferido de novo, sem achado novo:

- **Preços e limites do Supabase**: as três páginas foram lidas outra vez. Batem: Pro a partir de US$ 25, crédito de computação de US$ 10 (cobre uma Micro), 8 GB de disco e US$ 0,125 por GB acima, sem pausa, backup diário de 7 dias, recuperação ponto a ponto a US$ 100 por mês por 7 dias, log de 7 dias contra 1, Free pausa depois de 1 semana, 2 projetos ativos; Nano 0,5 GB e 5 MB/s, Micro 1 GB e 11 MB/s de base, ambas com CPU compartilhada e 60 conexões diretas; Large é a primeira com CPU dedicada (2 vCPUs, 8 GB); corte de 8 s para `authenticated` e 3 s para `anon`.
- **Medidas**: a escala 1 foi refeita no banco local (mínimo de 5 execuções): Radar 77 ms, Capacidade 130 ms, painel executivo 56 ms, avisos 0,4 a 1,4 ms, Tarefas 4 a 5 ms. Estão na mesma ordem de grandeza da seção 2. A escala 10 não foi repetida (mais de 5 minutos só para carregar); os valores dela seguem como medidos e valem como ordem de grandeza.
- **pgTAP**: 000, 003, 004, 007, 025, 053 (as duas), 066 e 088 verdes (1.858 asserções).

Duas coisas ficam como estão, de propósito:

- **Reescrita ou cache da projeção de capacidade**: a 0088 é só de índices e mexe em número que o pgTAP e os sócios conferem. Exige teste de equivalência número a número e decidir a frescura aceitável. Continua [confirmar] no O-24.
- **Política de leitura de avisos e tarefas**: é política de segurança (RLS); só com revisão humana.
