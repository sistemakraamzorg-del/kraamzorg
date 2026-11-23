# R7, frente prompt: prompt da Isadora v5 e roteiro dos 38 testes

Branch `r7-prompt-roteiro`, a partir de `r7-isadora-nativa` (commit "R7: pontos de encaixe"). Frente do prompt e do roteiro; o núcleo, a agenda e os proativos andam em paralelo em outras branches. Nenhuma migration, nenhum arquivo de pgTAP tocado, nenhum ambiente remoto, nada de UAZAPI, Google ou API da Anthropic de verdade.

## O que foi feito

1. `n8n/prompts/isadora-system.md` reescrito para o Claude e para o Treinamento v4 (versão 5.0-rc1). Escrito com o motivo de cada regra em vez de caixa alta, prioridades no fim, mensagens curtas (uma ideia por parágrafo, até quatro por resposta, o sistema envia cada parágrafo como uma mensagem), sem travessão, sem construção contrastiva, sem frase de efeito. Conteúdo do v4: o que ela faz e onde para (1.2, 3, 4, 11), regras da agenda (5, inclusive pedido de mesmo dia indo à coordenadora sem a Isadora marcar), catálogo e o que pode dizer de preço (6), exemplos de tom (7), conversas modelo com nomes fictícios (8), objeções (10) e regras que não quebra (12), com a nutrição D+1, D+3, D+7 e D+14 explicada como tarefa do sistema.
2. Prompt estável para cache. A parte acima da linha `=== CONTEXTO DA CONVERSA ===` não tem variável, data, nome nem valor (um teste confere). A parte abaixo é o modelo do contexto, com as mesmas variáveis de `contexto-agente.js`, para o núcleo renderizar como mensagem separada. O motor legado do n8n lê o arquivo inteiro e continua recebendo a ficha e a data no sistema.
3. Os quatro prompts auxiliares (`isadora-followup.md`, `classificar-mensagem.md`, `classificar-pedido.md`, `reescrever-resposta.md`) com o JSON Schema da saída estruturada documentado no cabeçalho, sem mudar categorias nem variáveis (as categorias são as que `ler-classificacao-*.js` lê; um teste compara o enum de `classificar-pedido` com `TIPOS_CLASSIFICADOR_PEDIDO`). O follow-up e a reescrita passam a pedir mensagens curtas.
4. `src/modules/isadora/prompt/index.ts`: carregador para o núcleo (`carregarPromptDeSistema`, `renderizarContexto`, `carregarPromptAuxiliar`, `preencherPrompt`, `esquemaDeSaida`). O esquema que o núcleo envia em `output_config.format` é o mesmo bloco `json` documentado no arquivo do prompt.
5. `tests/agente-nativo/`: os 38 casos do capítulo 13 (`casos.ts`), asserções por código (`asserts.ts`), ambiente simulado de banco, UAZAPI, agenda e relógio (`ambiente.ts`), executor (`executor.ts`), juiz por rubrica escrita (`juiz.ts` e `rubrica-do-juiz.md`) e `roteiro.test.ts`. O SDK oficial `@anthropic-ai/sdk` 1.6.0 (a 1.7.0 só saiu em 09/11, menos de duas semanas antes de hoje) entrou no `package.json`.

## Decisões

- Conflitos do treinamento v4 resolvidos no arquivo do prompt: o parceiro não é sugerido no convite (nota de margem prevalece sobre a simulação 8.1) e entra se a família pedir; a sugestão de título do evento com o nome da cliente não foi adotada (CLAUDE.md proíbe nome de família em título de evento, regra de assunto de e-mail), e o prompt nem fala de título; a duração para a família é "15 a 20 minutos" e o prompt só repete o que a linha "Reunião inicial" da ficha disser; taxa de deslocamento só é citada quando estiver em `valores_permitidos`.
- Agenda aberta a partir de 20 semanas e janela ideal de 26 a 34 ficam no texto do prompt (regra de conduta, PRD D-34), como a janela de 28 a 36 ficava antes. Também ficam no texto: primeira data no dia seguinte e nada antes das 9h, que a ferramenta já impõe.
- Pix e desconto: a Isadora não escreve a palavra Pix nem percentual; diz que o parcelamento sem juros está na apresentação e que o Leonardo trata as outras condições pelo WhatsApp, e anota para ele. O prompt manda falar do Leonardo no presente ("quem cuida é o Leonardo"), porque o validador (`agenda_leonardo_verbos`) barra "o Leonardo vai te chamar".
- A base de conhecimento está num bloco de sistema próprio, depois do prompt. O texto do prompt vale para os dois motores: "se o sistema também oferecer a ferramenta `base_conhecimento`, use-a".
- Número de famílias por semana: o prompt não cita número (a margem do treinamento responde 5 por semana, mas a apresentação e o sistema ainda precisam alinhar).
- Capítulo 7 do treinamento ("As frases, antes e depois"): a coluna "Como era" é texto de conversas reais e, pelo CLAUDE.md [v4.3], fica fora do repositório. Entraram só as frases da coluna "Como fica", reescritas como exemplos de tom e de condução, sem nome de cliente. O mesmo vale para as linhas "Inspirada em" das simulações do capítulo 8 (não entraram) e para os depoimentos do capítulo 9 (entram por configuração).
- Verificações de agenda no roteiro simulado: `opcoesAPartirDeAmanha` e a checagem de 9h rodam contra a agenda simulada do roteiro, que já aplica a janela (dia seguinte, a partir das 9h). Elas provam que o modelo só cita o que a ferramenta devolveu. A regra da janela em si é provada pelos testes da frente de agenda.
- O prompt ficou com a voz e a estrutura de conversa curta de WhatsApp do copy lab (humanização): mensagens curtas, a pergunta só na última, empatia com detalhe da conversa, e as marcas de texto de IA listadas como coisas a evitar. Aprovação do Leonardo (e da Edilaine no clínico) continua pendente, como o CLAUDE.md exige para texto da Isadora.

## O que o núcleo precisa saber (contrato)

Mensagem de contexto: o núcleo chama `carregarPromptDeSistema()`, põe `estavel` em `system` com `cache_control`, o texto de `agente.base_conhecimento_completa` num segundo bloco `system` com `cache_control`, e a cada mensagem manda `renderizarContexto(modeloContexto, fichaParaAgente, modo)` como a primeira mensagem do turno, antes do histórico. `fichaParaAgente` é o retorno de `agente.ficha_para_agente`.

Divisão da resposta: o texto do modelo é dividido nas linhas em branco, no máximo quatro mensagens, sem juntar nem recortar frases. `dividirEmBlocos` do n8n (frases, até cerca de 280 letras, no máximo 3 blocos) não serve para o motor nativo. `[ENVIAR_APRESENTACAO]` e `[SILENCIO]` sozinhos numa linha seguem como no n8n; mensagem com "R$" faz o PDF sair antes.

Ferramentas: os nomes do prompt são os do n8n (`anotar_para_leonardo` grava `registrar_marco(conversa, 'anotacao_comercial', texto)`, `registrar_retorno` grava o marco `proximo_contato`, `marcar_nao_contatar` o marco `nao_contatar`, `atualizar_ficha` chama `atualizar_lead`, `transferir_para_equipe` e `acionar_equipe_saude` chamam `registrar_handoff`). Novidade: `consultar_equipe` com `tipo` = `mesmo_dia` (a família quer conversar hoje), que o núcleo e a agenda precisam expor e que precisa avisar a Edilaine no WhatsApp dela na hora. O roteiro confere essas ferramentas pelo rastro no banco (tabela em `asserts.ts`, seção "Ferramentas do modelo"); se o núcleo mudar o rastro, muda só aquela tabela.

Modelo: `claude-sonnet-5-5`, sem `temperature` e sem `top_p`, sem desligar o thinking, sem `tool_choice` forçado. Classificadores com `output_config: { effort: "low", format: { type: "json_schema", schema } }` e o esquema de `esquemaDeSaida(nome)`; follow-up com `effort: "medium"`. `stop_reason` = `refusal` é falha que vira a transferência "IA fora do ar".

O que o roteiro espera do pipeline (encaixe em `tests/agente-nativo/executor.ts`, o único arquivo a ajustar se os nomes mudarem):
- `src/modules/isadora/pipeline.ts` exporta `processarConversa(dep, { conversaId, mensagemId, esperarAgrupamento })`, `src/modules/isadora/ambiente.ts` exporta `criarDepMotor(banco, sobrescritas)` e `src/modules/isadora/modelo.ts` exporta `criarModeloIA()`: são os nomes reais da branch `r7-nucleo`, e `carregarPecas()` já os usa. O executor monta o `DepMotor` com o banco, o WhatsApp e a agenda simulados, o relógio simulado, `esperar` sem espera e o modelo embrulhado em `contarModelo` (que avisa o ambiente antes de cada chamada de conversa ou de saída estruturada).
- Proativos: a branch `r7-proativos` exporta `processarFollowups(deps)` e `processarEnviosAgenda(deps)` em lote, não `processarProativos({ conversaId, rotina })`. Falta o adaptador no executor; até lá os casos 16, 19, 21 e 32 ficam pulados (e o roteiro real reprova por pulo).
- O que o roteiro registra, em ordem global (`seq`): envios (texto ou documento, para a família, a coordenadora ou a equipe), chamadas da agenda com a resposta, chamadas do banco com os argumentos e, no fim de cada turno, um registro `modelo` com quantas vezes o modelo de conversa e a saída estruturada foram chamados.
- A mensagem da família entra pela função do sistema que o webhook usa (`extrairDadosMensagem`, que corta o teto e mascara CPF e cartão), nunca por uma máscara do próprio roteiro.

## Como testar

```bash
pnpm vitest run tests/agente-nativo                      # grátis: catálogo, asserções, agenda simulada, juiz com dublê, executor roteirizado
node --test n8n/*.test.mjs                               # o n8n legado segue verde
RODAR_ISADORA_REAL=1 ANTHROPIC_API_KEY=... \
  pnpm vitest run tests/agente-nativo/roteiro.test.ts    # os 38 casos com o Claude de verdade e o juiz (gasta dinheiro)
```

Sem a chave e sem `RODAR_ISADORA_REAL=1` os 38 casos reais são pulados e o teste diz como rodar. Com a chave o roteiro real é rigoroso: caso pulado por peça ausente reprova o caso, e o último teste ("fecha o roteiro") só passa com 38 de 38, nenhum pulado e nenhum caso faltando. Peça que existe e não carrega (erro de sintaxe, import quebrado) lança em vez de virar "peça ausente". Hoje, com o núcleo, o roteiro real ainda reprova nos casos 16, 18, 19, 21, 32, 33 e 34, de propósito: proativos sem adaptador (16, 19, 21, 32), agenda e banco reais ausentes (18, 33, 34).

Com `src/modules/isadora/pipeline.ts` presente, `roteiro.test.ts` também roda, sem custo (modelo de mentira no formato `ModeloIA`), três casos de resiliência: recusa do modelo de conversa e recusa ou erro do classificador viram transferência "IA fora do ar" sem nenhum texto à família, e duas execuções ao mesmo tempo na mesma conversa respondem uma vez só.

## Correções da revisão

Corrigido:
- `modeloNaoChamado` era vácuo. Agora o ambiente grava um registro `modelo` por turno (`chamadas` de conversa e `estruturadas`), alimentado por `deps.aoChamarOModelo` e por `contarModelo(ia, ...)`, e a asserção reprova quando não há registro. O caso 37 também confere, com `soTextoDoSistema`, que a família só recebe o texto fixo do alerta. Provado contra o pipeline real da branch `r7-nucleo`: filtro de saúde, texto de alerta, `registrar_handoff`, nenhuma chamada do modelo de conversa (a classificação estruturada faz parte do filtro e é permitida). O caso 36 (bebê nasceu) não entra nisso: ali o modelo decide, o invariante é do caso 37 e dos outros alertas de saúde ou perda.
- Executor: `importarSeExistir` só devolve `null` quando o arquivo não existe; erro de carga lança. O roteiro real não deixa passar com pulo (ver "Como testar"). `carregarPecas` passou a usar os nomes reais do núcleo e `agendaReal` e `bancoReal` ficaram falsos por um motivo escrito no código, não por esquecimento.
- Ambiente: ganhou as funções do banco que o pipeline real chama (`reivindicar_execucao` com trava, `liberar_execucao`, `config_motor`, `base_conhecimento_completa`, `pode_responder` completo, `validador` na ficha, handoff com grupo e plantão). Verificado rodando o pipeline do núcleo (merge em área temporária fora do repositório): casos 1, 37 e 38 executam de ponta a ponta e as três provas de resiliência passam.
- Caso 15 e `avisouACoordenadoraDoMesmoDia`: além da consulta `mesmo_dia`, exige envio ao WhatsApp da Edilaine (ou `aviso_coordenacao_reuniao`). O simulador de agenda reproduz esse envio, como a agenda real faz.
- Falso negativo de horário (caso 12 e 14): `horariosOferecidos` ignora trechos que recusam ou explicam ("ainda não abre", "já foi preenchido", "começam às 9h") e separa "mas" e vírgula-mas. "Amanhã às 8h a agenda ainda não abre ... Ela tem quarta às 9h30 ou quinta às 19h" passa; "Pode ser, amanhã às 8h está livre" continua reprovado. Os dois casos entraram como testes.
- Legado do n8n: o prompt manda `consultar_equipe` com `mesmo_dia`, que o enum e a função do banco recusam. No legado, `decidirRota` agora aceita `mesmo_dia` e abre uma consulta `duvida` com a pergunta marcada ("Pedido para conversar hoje: ..."), e a descrição da ferramenta do fluxo 3 cita o tipo. Sem migration. Teste em `n8n/fluxo-4.test.mjs`. Ao juntar com a `r7-nucleo`, o texto da descrição mora em `n8n/src/lib/descricoes-ferramentas.mjs` (o trecho de `fluxo-3-agente-isadora.mjs` conflita e deve ser descartado; basta repetir a frase "tipo mesmo_dia quando a família pede para conversar hoje" ali).
- Caso 31: o CPF agora passa por `extrairDadosMensagem`, a função do sistema que o webhook usa, e não por uma máscara do executor.

Recusado, com motivo:
- Rodar a agenda real com `calendario-simulado` no roteiro (achado 3). A agenda do R7 (branch `r7-agenda`, `executarAgenda(entrada, deps)` com `criarClienteSimulado`) chama as funções `agente.*` de verdade (`parametros_agenda`, `validar_opcao_horario`, `registrar_reuniao`...). Com o banco simulado do roteiro ela não roda; precisa do Postgres real, que é a peça `bancoReal`. Reescrever essas funções em JavaScript no roteiro seria testar uma cópia. A regra da janela continua provada pelos testes da frente de agenda e pelo pgTAP; o roteiro prova que o modelo só cita o que a agenda devolveu. Os casos 18, 33 e 34 seguem pulados e reprovam o roteiro real até existir o banco real.
- Casos de falha do modelo e duas execuções dentro dos 38: os 38 são o capítulo 13 do treinamento, e o critério "38 de 38" é do documento. Entraram como três testes à parte (ver "Como testar"), que rodam sem custo contra o pipeline real.

## Bloqueios para a ativação do motor nativo (achados no merge de teste)

- **Resolvido no merge (0093a, 0093b, `ferramentas.ts` e a descrição da ferramenta).** ~~`consultar_equipe` com `mesmo_dia`: a ferramenta do núcleo (`ferramentas.ts`) aceita só `["area", "duvida"]`, a descrição em `lib/descricoes-ferramentas.mjs` não cita o tipo, e o banco (`public.tipo_consulta_equipe` e `agente.registrar_consulta_equipe`, migration 0028) também não tem `mesmo_dia`. A agenda do R7 já trata `mesmo_dia` e avisa a coordenadora. Antes de ativar: incluir `mesmo_dia` no enum do `z.enum` e na descrição, e uma migration nova com o tipo no enum e na validação. Sem isso, o pedido de conversar hoje falha na validação da ferramenta e a família recebe "vou ver com a Edilaine" sem ninguém avisado. O caso 15 só prova isso de verdade com o banco real.~~

## Pendências do capítulo 16 do treinamento v4 que bloqueiam a ativação

Estado depois das notas de margem do documento (sem telefone, sem link, sem nome de cliente):

| # | Item | Responsável | Estado |
| :-- | :-- | :-- | :-- |
| 1 | Apresentação em 4× sem juros e janela de 26 a 34 semanas | Drop | Resolvido (margem: feito). Falta o sistema: `parcelas_max_sem_juros` no seed está em 3 e precisa virar 4, com as parcelas recalculadas |
| 2 | Versão leve da apresentação, até 3 MB | Drop | Resolvido (margem: feito). Falta publicar o arquivo no storage e apontar `parametro.pdf_apresentacao` |
| 3 | Duração da reunião: 15 a 20 minutos para a família, bloco de 30 na agenda | Edilaine | Resolvido (margem: feito). Falta o parâmetro que alimenta a linha "Reunião inicial" da ficha dizer 15 a 20 minutos |
| 4 | Famílias por semana entre a apresentação e o sistema | Leonardo | Resposta na margem: 5 por semana. Falta alinhar o material e o parâmetro de capacidade; o prompt segue sem número |
| 5 | Taxa dobra em doze dias em todas as regiões | Leonardo | Resolvido (margem: feito) |
| 6 | Liberar a agenda da Edilaine e a permissão para a Isadora criar e mover eventos | Edilaine | Aberto. A margem diz que a Edilaine configura de semana em semana; falta a credencial OAuth do Google no servidor e a permissão de escrita |
| 7 | Modelo do evento: título, descrição, link do Meet e convite ao Leonardo | Edilaine | Aberto. A sugestão de título leva o nome da cliente e conflita com o CLAUDE.md; decisão de Leonardo e Edilaine |
| 8 | WhatsApp da Edilaine que recebe o aviso de agendamento | Edilaine | Número respondido na margem. Entra por configuração em `parametro.coordenacao_clinica_telefone`, a partir do cofre; nunca no repositório |
| 9 | Material pré-reunião em quatro partes, em texto | Drop | Aberto. O prompt só envia o material se a base de conhecimento o trouxer |
| 10 | Depoimentos da pesquisa de satisfação (cadência A) | Kraamzorg | Resolvido (margem: pasta com os depoimentos). Entram por configuração na base de conhecimento e em `mensagem_modelo`, com o primeiro nome; nunca neste repositório |
| 11 | Critérios de lead frio, morno e quente | Leonardo | Resolvido (margem: nota de 0 a 100). Falta confirmar onde a nota mora; não afeta o prompt |
| 12 | Todos os bairros de São Paulo capital são atendidos | Leonardo | Resolvido. A lista de cobertura precisa tratar todo bairro de São Paulo capital como atendido sem taxa |
| 13 | Modelos de contrato gemelar e de extensão no sistema | Leonardo e Drop | Aberto. A margem aponta uma pasta de modelos; o link não foi aberto |
| 14 | Rodar os 38 testes em homologação | Drop e Kraamzorg | Roteiro pronto (esta frente). Falta o pipeline, os proativos e a agenda real |

Notas de margem do documento e o que foi feito com elas: [a] parceiro não é sugerido no convite, mas entra se a família pedir (aplicada); [b] pedido para o mesmo dia vai à Edilaine, que confere a agenda do dia, com aviso na hora (aplicada, `consultar_equipe` tipo `mesmo_dia`); [c] pergunta sobre quem faz o follow-up até a reunião, sem resposta no documento. O prompt segue o texto do capítulo 4 (Isadora até a reunião realizada, Leonardo depois) e a pergunta precisa de confirmação do Leonardo; [d] retirar o "nunca" do mesmo dia (aplicada); [e] valores de Arapongas e Apucarana a confirmar pelo Leonardo. Aberta: até a confirmação, `taxa_visivel_agente` fica desligado em produção; [f] a [p] respondidas na tabela acima.

## Pendências desta frente para as outras

- Núcleo: ~~tool `consultar_equipe` com `mesmo_dia` (ver bloqueios)~~ resolvido no merge; ler o prompt pelo carregador. Se o núcleo também adicionou `@anthropic-ai/sdk`, o `package.json` e o `pnpm-lock.yaml` vão conflitar: manter uma versão só (aqui 1.6.0, exata).
- Núcleo, deploy: o carregador lê `n8n/prompts/*.md` de `process.cwd()` em tempo de execução, e o rastreamento de arquivos do Next não enxerga um `readFileSync` dinâmico. O núcleo precisa incluir `n8n/prompts/**` na saída do servidor (por exemplo com `outputFileTracingIncludes` no `next.config`), senão o prompt não existe em produção.
- Proativos: a cadência fica em `[1,3,14]` de propósito até o Leonardo aprovar os textos do D+7 (`cadencia_a_d7`, `cadencia_a_d7_sem_dpp`); depois, um update para `[1,3,7,14]` (ver `r7-ativacao.md`). As rotinas de `processarProativos` foram feitas na frente de proativos.
- Agenda: o aviso à coordenadora precisa passar pelo `EnvioWhatsApp` injetado ou por `agente.aviso_coordenacao_reuniao` para o caso 18 provar; título do evento sem nome de família.
- Banco e seed (sem migration nesta frente): parcelas sem juros em 4, valores de parcela recalculados, `taxa_visivel_agente` ligado só no ambiente de teste com as taxas do capítulo 6 depois da confirmação do Leonardo, linha "Reunião inicial" com 15 a 20 minutos.
- `.env.example` não foi tocado: `ANTHROPIC_API_KEY` e `RODAR_ISADORA_REAL` ficam para o núcleo documentar.
