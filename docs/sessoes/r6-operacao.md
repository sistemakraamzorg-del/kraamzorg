# R6, frente F3 Operação (Revisão 2 da interface, reunião de 10/11/2026)

Branch `r6-operacao`, a partir de `r6-ata-revisao2` (PRD v4.8). Ações da ata: 23, 25, 26, 27, 28, 30, 31, 32 e 43. Nada foi aplicado, publicado ou enviado: a migration está só escrita e o pgTAP está escrito, não rodado.

## O que foi feito, por ação da ata

**23. Designação só depois do nascimento (D-25).**

- Banco (0073): `api.atribuir_designacao` e `api.oferecer_designacao` recusam família sem `data_nascimento` (`operacao:sem_nascimento`, regra em `parametro.designacao_exige_nascimento`). `api.prenatal_concluir` deixa de abrir a tarefa de designar (remendo no corpo vivo, ver "Correções da revisão"); quem abre é `privado.aplicar_nascimento`. O resumo das 7h15 da coordenação deixa de contar "sem titular".
- Tela: no Radar, "Sem titular" passa a ser de quem já nasceu. A tela da família (`/radar/[familiaId]`) registra o que foi combinado fora do sistema; a designação nasce aceita. A oferta com aceite pelo app fica atrás de `parametro.designacao_oferta_app_ativa` (falso).
- Mesma regra na demonstração, com testes.

**25. Enfermeira backup sai da tela.**

- Saiu de radar (cartão, lista, cronograma, pontos de atenção, tela de designar), equipe (selo, semana, legenda, síntese, ficha da profissional), escala, capacidade (coluna, rótulos, frases), resultados (link), ficha da família (painel da equipe), avaliações da enfermeira (selo "Cobertura"), tarefas (texto do check-in e da designação) e tour.
- Enum `papel_designacao`, estado `backup` de `status_profissional`, colunas e `parametro.backup_reserva_profissionais` ficam no banco. O parâmetro vai a 0, então a cobertura nunca fica "sem reserva"; se voltar a ser maior que zero, a tela lê "sem reserva" como "equipe cobre a semana" e não fala em backup.
- Um lugar só decide o que a equipe mostra: `src/lib/dados/equipe-na-tela.ts`, usado pelas duas camadas de dados.

**26. Troca no meio do atendimento pela mesma tela.**

- Banco (0073): `api.atribuir_designacao` com alguém já no papel é troca. Pede motivo, recusa a mesma profissional, espera a visita em andamento de quem sai (`operacao:visita_em_andamento`), cancela a designação anterior, passa à nova as visitas que ainda não começaram (de hoje em diante) e avisa quem saiu.
- Tela: "Trocar a enfermeira" na tela de designação, com motivo obrigatório. Mesma regra na demonstração.

**27 e 28. Capacidade: 5 por semana, 20 por mês, alerta em 80%.**

- Dados (0073): `capacidade_alerta_pct` 85 para 80 (só se ainda for 85), `capacidade_limite_familias_mes` = 20 (parâmetro novo), limite semanal continua em `regiao.limite_familias_semana` (5 em São Paulo, 3 em Londrina, sem mudança).
- `api.capacidade` devolve `meses` (famílias esperadas em atendimento em cada mês, somando as praças, contra o limite mensal, com nível folga, atenção ou acima) e `limites.familias_mes`.
- Tela de capacidade: bloco "Famílias por mês" no alto, e o alerta dito em famílias, calculado do limite e do percentual ("Alerta a partir de 4 famílias na semana (80% do limite de 5)", "16 famílias no mês"). Nenhum desses números mora no código.
- Demonstração: mesma conta (`capacidadeMensal` em `src/lib/gestao/capacidade.ts`), e a ocupação da semana passa a ser famílias sobre o limite, igual ao banco desde a 0053 (antes a demonstração ainda dividia por dias).

**30. Indicador "dias de profissional na semana" sai da escala.** Removido de `/equipe/escala`. A conta em dias continua por dentro.

**31. Check-in na data da DPP, para a diretoria (D-28).**

- Banco (0073): gatilho `dpp_menos_dias` da automação `checkin_dpp` com 0 dias (era 7); `privado.recalculo_alertas_dpp` abre a tarefa só para família sem nascimento registrado, com papel responsável `diretoria`. Continua interna: nada vai à família. O texto sugerido antigo ("a data está chegando") volta a rascunho.
- Tela: a tarefa explica "A data provável do parto chegou e o nascimento ainda não foi registrado"; some do radar ao concluir (já era assim). Demonstração com o check-in na data da DPP.

**32. Aviso das 34 semanas pede o agendamento e vai ao WhatsApp interno da coordenadora (D-10 ajustada).**

- Banco (0073): `mensagem_modelo.alerta_34s` (destinatário equipe, sem nome de família e sem dado clínico), `privado.whatsapp_interno_enviar` (chama `POST /api/interno/notificar` com o segredo do Vault) e `privado.recalculo_alerta_34s` usando os dois. Telefone (`coordenacao_clinica_telefone`), rota (`interno_notificar_rota`) ou segredo vazio: não envia e não quebra; o aviso continua no app e no aparelho.
- Tela: a faixa do pré-natal pede "Combine com a paciente e agende a consulta pré-natal".

**43. Papéis dos sócios.** Roteiro em `docs/homologacao/r6-papeis-dos-socios.md`, pela tela Acessos ao sistema e pelo login da profissional. Nenhum dado pessoal no repositório. Quem soma Enfermeira a outro papel continua na casca do app; para essa pessoa chegar ao atendimento, o menu ganha o item Hoje no grupo Operação (`gruposDe`, em `src/lib/navegacao/index.ts`, com teste).

## O que ficou de fora e por quê

- **Perfil da enfermeira ("Ver as ofertas") e tour de `/ofertas`**: a tela de ofertas continua existindo e abre vazia com a oferta desligada. São arquivos de outra frente e a decisão de apagar o fluxo está aberta (O-21). Fica como pendência.
- **Textos de `src/modules/operacao/designacao/acoes.ts`** (resposta da enfermeira à oferta) ainda citam backup: só aparecem com `designacao_oferta_app_ativa` ligado.
- **Nada no n8n**: o aviso das 34 semanas sai do banco pela rota do app, não por fluxo.
- **PRD**: não foi editado.
- **Não rodados** (ordem da tarefa): `next build`, `next dev`, Playwright, `supabase start` e pgTAP. Por isso nenhuma tela foi vista no navegador, nem em 390 px nem no computador: a conferência visual fica para a próxima etapa, com o roteiro manual do fim deste documento.
- **e2e**: `tests/e2e/p35-p36-operacao/designacao.spec.ts` testava oferta e backup; os dois primeiros testes foram reescritos para a regra nova (antes do nascimento, registrar e trocar) e o terceiro foi ajustado. **Reescrito, não rodado**: conferir os seletores na primeira rodada. `tests/e2e-gestao/1-capacidade.spec.ts` já estava desalinhado da tela antes desta frente (procura um gráfico por região e "Ver como tabela" com outro texto) e não foi mexido.
- **Navegação de quem soma papéis dentro do portal da enfermeira**: ao abrir o Hoje, as abas de baixo continuam as do papel principal (diretoria). Já era assim; serve para voltar à gestão, mas "Famílias" do portal não tem atalho para essa pessoa além dos cartões do Hoje.

## Decisões tomadas

1. **Medida do mês = famílias em atendimento no mês** (PRD 10.2 [v4.8]), não famílias que começam no mês. Uma família que atravessa a virada conta nos dois meses. A tela diz isso. Ver pendência 1.
2. **Alerta em famílias sempre calculado** (`familiasNoAlerta(limite, pct)`), nunca escrito: 80% de 3 em Londrina dá 3.
3. **Texto novo do aviso das 34 semanas entra em rascunho** (C-43), na migration e no seed. Em rascunho o aviso sai no app e no aparelho com o texto de antes e não vai ao WhatsApp. O pgTAP 073 aprova o texto dentro do próprio teste.
4. **"Reservada"** continua na legenda da equipe (O-21 pergunta à Edilaine se sai).
5. **Papel Contadora** fica fora de "todos os papéis" no roteiro da ação 43: é o acesso da contabilidade externa e não soma nada a quem já é Diretoria.
6. **Indicador "Ofertas sem resposta" do Início** só aparece se houver alguma (uma linha em `inicio-gestao.tsx`). O tour do Início ainda cita "ofertas sem resposta" em duas frases: é de outra frente e fica na pendência da O-21.
7. **A faixa das 34 semanas no pré-natal** só pede o agendamento quando alguma das famílias ainda está sem data.

## Pendências novas

Para o Gabriel:

1. Revisar e aplicar a `0073` em homologação (SQL Editor). Depois rodar o pgTAP (`073`, e `008` e `021`, que foram ajustados).
2. Preencher `parametro.interno_notificar_rota` (endereço completo de `/api/interno/notificar` do ambiente) e criar o segredo `interno_notificar_segredo` no Vault com o mesmo valor de `INTERNAL_ROUTES_SECRET` do app. Sem isso o WhatsApp interno não sai (o resto funciona).
3. Preencher `parametro.coordenacao_clinica_telefone` com o WhatsApp da coordenadora (hoje vazio) e aprovar o texto `alerta_34s` em Configurações.
4. Executar o roteiro da ação 43 em homologação.
5. Ao juntar os branches: a `0073` troca com `create or replace` as funções `api.alocacao_familia`, `api.oferecer_designacao`, `api.atribuir_designacao`, `privado.aplicar_nascimento`, `privado.recalculo_alertas_dpp`, `privado.recalculo_alerta_34s`, `privado.resumo_coordenacao` e `api.capacidade`. Se outra frente trocar a mesma função, vale a de número maior: conferir. As três de alerta e resumo já levam `aguardando_consulta_prenatal` na lista de estágios (o remendo da 0071b nelas vira nada). `api.prenatal_concluir` e `api.radar_nascimentos` não são recriadas: a 0073 as remenda no corpo vivo, em trechos diferentes dos da 0071b, e os remendos valem em qualquer ordem. Não é preciso rodar a 0071b de novo depois da 0073.
6. Arquivos compartilhados tocados, com mudança mínima: `supabase/seed.sql`, `supabase/dados/gestao_seed.sql`, `src/modules/tour/passos.ts` (radar e capacidade), `src/modules/mensageria/tarefas/origem.ts` (duas tarefas), `src/modules/crm/ficha/componentes/painel-equipe.tsx`, `src/modules/painel/componentes/painel-tela.tsx` (um link), `src/lib/gestao/painel.ts` (duas descrições), `src/app/(app)/inicio/inicio-gestao.tsx` (uma linha), `src/app/(app)/prenatal/page.tsx` (uma frase), `src/lib/navegacao/index.ts` (um bloco em `gruposDe`), `tests/e2e/p35-p36-operacao/` (ver abaixo), `src/app/(enfermeira)/ofertas/page.tsx` (comentário), `src/lib/dados/tipos-gestao.ts` e as duas camadas de `gestao`. `src/lib/db/types.ts` não mudou.

Para a cliente:

1. C-42: o limite de 20 por mês conta a equipe de hoje ou a projetada? 5 e 20 valem para a operação inteira ou só para São Paulo? E o mês conta famílias em atendimento (como está) ou famílias que começam no mês?
2. O-21: a oferta pelo app sai de vez? "Reservada" sai da legenda? Se sair, o atalho "Ver as ofertas" do perfil da enfermeira e o tour de `/ofertas` saem junto.
3. C-43: aprovar o texto do aviso das 34 semanas e o novo texto sugerido do check-in.
4. Ação 43: confirmar se "todos os papéis" inclui o papel Contadora.

## Migrations

| Arquivo                                          | O que faz                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| :----------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `supabase/migrations/0073_operacao_revisao2.sql` | Dados: alerta de capacidade em 80%, limite mensal de 20, oferta pelo app desligada, reserva de backup zerada, check-in com 0 dias, textos em rascunho, parâmetros `interno_notificar_rota` e `designacao_exige_nascimento`. Funções: `privado.whatsapp_interno_enviar` (nova), `privado.designacao_exige_nascimento` (nova), `privado.op_sem_titular_em_curso` (nova), designação só com nascimento e troca com motivo (que espera a visita em andamento de quem sai), remendo em `api.prenatal_concluir` (tira a abertura da tarefa de designar) e em `api.radar_nascimentos` (quem nasceu e está sem titular continua na lista depois da alta), check-in na data da DPP para a diretoria, aviso das 34 semanas com pedido de agendamento e WhatsApp interno, resumo da coordenação sem "sem titular", `api.capacidade` com a medida do mês. Não mexe em enum, coluna nem assinatura de função; `types.ts` não muda. Idempotente, pode ser colada duas vezes. **Escrita, não aplicada.** |

pgTAP: `supabase/tests/073_operacao_revisao2.sql` **escrito, não rodado**; `008_seed.sql` e `021_prenatal_nascimento.sql` ajustados, **não rodados**.

## Correções da revisão (16/11)

Um revisor leu a frente e achou oito pontos. Todos procediam e foram corrigidos; nenhum foi recusado.

1. **`api.prenatal_concluir` (integração com a frente Pipeline, ação 24).** A 0073 recriava a função inteira e apagava o remendo da 0071b que leva o P2 a `aguardando_nascimento`. Agora a 0073 só tira, no corpo vivo, o ramo que abria a tarefa de designar. O comentário da função também é corrigido sem sobrescrever o da 0071b.
2. **Início da gestão (ação 23).** A pendência "sem enfermeira" passou a contar só quem já nasceu (`semTitular` de `radar/agrupar.ts`), com o texto "bebê nascido, sem enfermeira". O tour do Início acompanha.
3. **Troca com visita em andamento (ação 26).** `api.atribuir_designacao` recusa a troca com `operacao:visita_em_andamento` enquanto quem sai tiver visita deste acompanhamento em `a_caminho`, `iniciada`, `concluida` ou `ficha_pendente` (ela perderia o acesso antes de fechar a ficha). Mesma regra na demonstração, que agora também só move visita `agendada` ou `confirmada`. Frase nova em `comum/mensagens.ts`.
4. **Alta antes da designação (ação 23).** Quem nasceu, tem acompanhamento em curso e está sem titular aceita continua na lista "Já nasceram" do radar mesmo em `atendimento_liberado`, no banco (remendo em `api.radar_nascimentos`) e na demonstração. Designar depois da alta gera as visitas (já era assim; agora tem teste nas duas camadas).
5. **Parâmetro da demonstração (ação 28).** `parametros.json` com 80 e com `capacidade_limite_familias_mes` = 20; o Copiloto da demonstração não tem mais 85 fixo de reserva (sem o parâmetro devolve nulo, como o banco).
6. **Tela de designar.** Na troca sai da lista só a enfermeira atual (a ex-backup do fluxo antigo pode assumir). Oferta que ficou pendente sai sem motivo, no banco e na demonstração: motivo só na troca de fato.
7. **Rótulos do check-in (ação 31).** `relacao/rotulos.ts` e `configuracoes/nomes-mensagens.ts` dizem a finalidade nova.
8. **Mês na demonstração.** `capacidadeMensal` recebe os atendimentos encerrados da loja, como `api.capacidade`.

Pendências que estas correções deixam:

- **Check-in feito offline e ainda não sincronizado.** Para o banco a visita ainda está agendada, então a troca passa e a visita vai para a nova enfermeira; o registro offline de quem saiu é recusado ao sincronizar. Não dá para resolver só no servidor. Orientação à coordenação: confirmar com a enfermeira que sai se ela está em visita antes de registrar a troca.
- **Enfermeira que some com a ficha pendente.** A troca fica travada até a ficha fechar. Se isso acontecer de fato, falta um caminho para a coordenação encerrar a visita por ela (decisão da Edilaine, não foi criado).
- **Loja de operação da demonstração não guarda o estado da visita** (o atendimento mora na loja assistencial). A regra da troca está lá e tem teste, mas em modo demonstração nenhuma tela põe a visita em andamento nessa loja: a recusa só aparece com o banco real.
- **Cartão de quem nasceu, depois da alta:** diz "A alta já foi registrada" no radar e "já teve alta e está sem enfermeira designada" no Início, sem a data (a lista não traz a data da alta; não mexi no tipo). O pino do cronograma do radar continua desenhando a previsão de alta.
- `radarDaSemana` (`inicio/textos-gestao.ts`) ficou sem uso fora do próprio teste; não apaguei por ser arquivo compartilhado.
- pgTAP `073` passou de 42 para 48 asserções, **escrito, não rodado**. O caso da visita em andamento desliga os gatilhos de `visita` dentro da transação do teste para pôr o estado direto; conferir na primeira rodada.

## Resultado dos testes

- **Depois das correções da revisão (16/11):** `pnpm typecheck` limpo; `pnpm lint` 0 erros e os mesmos 2 avisos de arquivos de outra frente; `pnpm test -- --maxWorkers=2`: 260 arquivos passaram e 1 pulado, 3646 testes passaram e 80 pulados, nenhuma falha, numa rodada só. Nada em `n8n/` foi tocado. As linhas abaixo são das rodadas anteriores.

- `pnpm typecheck`: limpo. `pnpm lint`: 0 erros e 2 avisos, em arquivos que esta frente não tocou (`rotina.test.ts` e `equipe/acoes.ts`). `gitleaks detect`: nenhum vazamento.
- `pnpm test -- --maxWorkers=2` no commit `078b62b`: 260 arquivos, 3642 testes passaram, 80 pulados, nenhuma falha.
- Depois do último commit de código (navegação, faixa do pré-natal e e2e), a suíte inteira foi rodada de novo com a máquina saturada pelas outras frentes (carga média perto de 95): 12 e depois 29 testes estouraram o tempo de 5 s, todos em arquivos que esta frente não tocou (PDF, contrato, instrumentos, tarefas) e diferentes a cada rodada. Uma amostra deles passou inteira com o tempo limite maior. Os arquivos tocados passam. **Rodar a suíte de novo com a máquina livre antes de juntar os branches.**

## Comandos para testar

```bash
pnpm typecheck && pnpm lint
pnpm vitest run src/lib/gestao src/modules/operacao src/lib/dados/demonstracao/gestao.test.ts \
  src/lib/dados/supabase/gestao.test.ts src/lib/dados/demonstracao/operacao.test.ts \
  src/lib/dados/demonstracao/equipe.test.ts src/lib/dados/equipe-na-tela.test.ts \
  src/modules/mensageria/tarefas src/modules/tour
pnpm test -- --maxWorkers=2

# depois de aplicar a 0073 num banco local (outra etapa)
supabase/sem-docker/scripts/testar.sh
```

Roteiro manual em modo demonstração (`pnpm dev:demo`), no celular (390 px) e no computador:

1. `/capacidade`: bloco "Famílias por mês" com o limite e o alerta em famílias; por região, "Alerta a partir de N famílias na semana"; nenhuma menção a backup; a tabela não tem a coluna Backup.
2. `/radar`: "Sem titular" só em quem já nasceu; abrir a família, registrar a enfermeira, depois "Trocar a enfermeira" com motivo.
3. `/equipe` e `/equipe/escala`: sem selo de backup, sem oferta, sem "dias de profissional na semana".
4. `/prenatal`: a faixa das 34 semanas pede o agendamento.
5. Tarefas: o check-in diz que a data provável chegou sem nascimento registrado.
6. Tour do Radar e da Capacidade: textos novos.
