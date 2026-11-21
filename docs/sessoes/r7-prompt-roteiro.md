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

Modelo: `claude-opus-5-5`, sem `temperature` e sem `top_p`, sem desligar o thinking, sem `tool_choice` forçado. Classificadores com `output_config: { effort: "low", format: { type: "json_schema", schema } }` e o esquema de `esquemaDeSaida(nome)`; follow-up com `effort: "medium"`. `stop_reason` = `refusal` é falha que vira a transferência "IA fora do ar".

O que o roteiro espera do pipeline (encaixe em `tests/agente-nativo/executor.ts`, o único arquivo a ajustar se os nomes mudarem):
- `src/modules/isadora/pipeline.ts` exporta `processarConversa({ conversaId }, deps)` e `src/modules/isadora/proativos/index.ts` exporta `processarProativos({ conversaId, rotina }, deps)`.
- `deps` injetáveis: `banco` (BancoAgente), `envio` (EnvioWhatsApp), `executarAgenda`, `agora()` (relógio simulado: a "hora" do prompt, a janela do dia seguinte e a hora de envio vêm dele), `esperar(ms)` (no roteiro não se dorme no agrupamento nem no "digitando"), `numero` e `jid`.
- O que o roteiro registra, em ordem global (`seq`): envios (texto ou documento, para a família, a coordenadora ou a equipe), chamadas da agenda com a resposta, chamadas do banco com os argumentos e, opcionalmente, chamadas ao modelo (para o caso 37 conferir que o modelo de conversa não rodou). Com o pipeline escolhendo outras formas, só `executor.ts` e `ambiente.ts` mudam.
- A mensagem da família entra já com CPF e cartão mascarados (`mascararDocumentos`), como a rota do webhook entrega.

## Como testar

```bash
pnpm vitest run tests/agente-nativo                      # grátis: catálogo, asserções, agenda simulada, juiz com dublê, executor roteirizado
node --test n8n/*.test.mjs                               # o n8n legado segue verde
RODAR_ISADORA_REAL=1 ANTHROPIC_API_KEY=... \
  pnpm vitest run tests/agente-nativo/roteiro.test.ts    # os 38 casos com o Claude de verdade e o juiz (gasta dinheiro)
```

Sem a chave e sem `RODAR_ISADORA_REAL=1` os 38 casos reais são pulados e o teste diz como rodar. Com a chave, caso cuja peça ainda não existe (pipeline, proativos, agenda real, banco real) é pulado com aviso e o resumo final mostra "N de 38" e "NÃO APROVADO (o critério é 38 de 38)". Os casos 18 (aviso à coordenadora, exige a agenda do R7 com Google injetado), 19, 21 e 32 (proativos), 16 (proativos) e 33 e 34 (regra do Postgres, cobertura de pgTAP) dependem de peças de outras frentes. Os casos 33 e 34 só provam a regra com o banco real: a cadência e o limite de um follow-up por dia moram em `agente.followups_devidos`.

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

- Núcleo: alinhar `processarConversa` e as dependências injetáveis com `executor.ts`; dividir a resposta por linha em branco (até 4); tool `consultar_equipe` com `mesmo_dia`; ler o prompt pelo carregador. Se o núcleo também adicionou `@anthropic-ai/sdk`, o `package.json` e o `pnpm-lock.yaml` vão conflitar: manter uma versão só (aqui 1.6.0, exata).
- Núcleo, deploy: o carregador lê `n8n/prompts/*.md` de `process.cwd()` em tempo de execução, e o rastreamento de arquivos do Next não enxerga um `readFileSync` dinâmico. O núcleo precisa incluir `n8n/prompts/**` na saída do servidor (por exemplo com `outputFileTracingIncludes` no `next.config`), senão o prompt não existe em produção.
- Proativos: `agente_cadencia_dias` no seed está em `[1,3,14]` e precisa virar `[1,3,7,14]`; falta o `mensagem_modelo` do D+7 (disponibilidade real, sem número de vagas); `processarProativos` com as rotinas `followup_d1`, `followup_d3`, `followup_d7`, `followup_d14`, `lembrete_sessao`, `nao_compareceu`, `opcoes_vencidas` e `varredura`.
- Agenda: o aviso à coordenadora precisa passar pelo `EnvioWhatsApp` injetado ou por `agente.aviso_coordenacao_reuniao` para o caso 18 provar; título do evento sem nome de família.
- Banco e seed (sem migration nesta frente): parcelas sem juros em 4, valores de parcela recalculados, `taxa_visivel_agente` ligado só no ambiente de teste com as taxas do capítulo 6 depois da confirmação do Leonardo, linha "Reunião inicial" com 15 a 20 minutos.
- `.env.example` não foi tocado: `ANTHROPIC_API_KEY` e `RODAR_ISADORA_REAL` ficam para o núcleo documentar.
