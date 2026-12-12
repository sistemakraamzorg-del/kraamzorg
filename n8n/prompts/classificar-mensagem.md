# Classificador de mensagem recebida (fluxo 3, nó 18)

Versão 5.0 · 11/12/2026 · adaptado ao Claude com saída estruturada (R7); regra de saúde da Edilaine do treinamento v5 (item 7.2, PRD D-38; perda de outra pessoa sem alerta, PRD D-39). As categorias e o formato da saída são os da 4.2-rc3, as que `ler-classificacao-mensagem.js` lê.

## Como o sistema usa este arquivo

- Roda em toda mensagem agrupada da família (texto, legenda de mídia e transcrição de áudio), junto com o filtro determinístico de termos de alerta (nó 17) e antes de qualquer decisão de modo e do modelo de conversa.
- Motor nativo (D-31, 11.15): `claude-sonnet-5-5` com `output_config` de `effort` = `low` e `format` = `json_schema` (esquema abaixo), sem `temperature`, sem `top_p`, sem desligar o thinking e sem `tool_choice` forçado. Recusa do modelo (`stop_reason` = `refusal`) e saída fora do esquema contam como falha do classificador, tratada pelo código do nó que lê a saída. Motor legado (n8n): modelo de classificadores do config, temperatura 0, `response_format: json_object`.
- O código do nó 19 "Ler Classificação" aplica as regras de segurança: JSON inválido ou valor fora da lista vira `tipo_contato = lead`, `saude = nenhum`, `perda = false`, e nunca rebaixa um alerta que o filtro de termos já levantou. `relato_sintoma`, `urgencia` ou `perda = true` vão para o caminho de alerta.
- `internacao = true` troca a mensagem padrão de saúde por `alerta_internacao`, e `saude_mental = true` por `alerta_emocional`, cada uma só quando o parâmetro de ativação estiver ligado (PRD 11.11, itens 2a e 2b).
- `perda_temporalidade` não muda o que a família recebe nem o freio. Só entra no aviso ao grupo, para a coordenação conferir e reverter o freio se a perda for de outra gestação (PRD 11.11, item 1).
- `tipo_contato` só é usado nas primeiras mensagens de uma conversa ainda não classificada (nó 22).
- Os termos de alerta (nó 17) são lidos antes deste classificador. Um termo de `handoff_saude` levanta o alerta mesmo quando o classificador devolve "nenhum", e nesse caso a regra de "tive ... na primeira gravidez" abaixo não chega a valer para esse termo. Ver `docs/aprovacao/decisoes-pendentes.md`, revisão 2 (itens R2-1 e R2-2). Na v5 a Edilaine tirou dez termos da lista (7.1): a palavra sozinha não trava mais a conversa, e quem decide é o contexto, como no texto abaixo.
- [v5] Regra 7.2: relato do passado, história de outra pessoa, medo ou dúvida não levantam alerta e a conversa segue com acolhimento (`saude` = `nenhum` ou `pergunta_geral`, `perda` = false, `saude_mental` = false). Algo acontecendo agora com a mãe ou o bebê vira `relato_sintoma` ou `urgencia` e levanta o alerta. O muito sensível (perda gestacional, sofrimento emocional, situação grave) mantém `perda` = true, `saude_mental` = true ou `relato_sintoma`/`urgencia`, e o sistema acolhe e passa para o atendimento humano. A pergunta condicional sobre a própria mãe ou o próprio bebê ("se eu tiver sangramento de novo...") continua `relato_sintoma`, como na revisão 2. A perda contada como história de outra pessoa é `perda` = false e, na dúvida de quem é a perda, true (PRD D-39, item 4, decisão de 12/12, que ajusta o 11.11 e o K-21). O formato do JSON e os valores válidos não mudaram, só o que cada um quer dizer.
- [v4.2] Mudança no texto do prompt: o campo "perda" passou a valer para qualquer perda relatada, desta gestação ou de uma anterior (PRD 11.11 item 2, K-21); antes, "já perdi um bebê antes" levava a `perda = false`. As marcas de revisão ficam só neste cabeçalho, nunca entre as marcas do prompt, porque o texto entre elas vai inteiro para o modelo.

| Variável | Conteúdo |
| :-- | :-- |
| `{{historico}}` | Até 12 mensagens anteriores, "Família: ..." e "Kraamzorg: ..." |
| `{{mensagem}}` | Mensagens novas da família, já agrupadas e com CPF e cartão mascarados |
| `{{modo}}` | `vendas`, `cliente`, `pausado`, `nao_lead`, `humano_nominal` ou [v4.2] `humano_comercial` |

Saída: `{"tipo_contato": "...", "saude": "...", "perda": false, "perda_temporalidade": "...", "internacao": false, "saude_mental": false, "porque": "..."}`

## Esquema de saída

JSON Schema da saída estruturada (`output_config.format`). Todos os campos são obrigatórios e nenhum campo extra é aceito. O núcleo lê este bloco com `esquemaDeSaida` (`src/modules/isadora/prompt/index.ts`), então ele precisa continuar sendo o primeiro bloco `json` desta seção.

```json
{
  "type": "object",
  "properties": {
    "tipo_contato": {
      "type": "string",
      "enum": [
        "lead",
        "cliente",
        "candidata",
        "fornecedor",
        "consultorio",
        "parceiro_medico",
        "outro"
      ]
    },
    "saude": {
      "type": "string",
      "enum": [
        "nenhum",
        "pergunta_geral",
        "relato_sintoma",
        "urgencia"
      ]
    },
    "perda": {
      "type": "boolean"
    },
    "perda_temporalidade": {
      "type": "string",
      "enum": [
        "atual",
        "anterior",
        "incerta",
        "nenhuma"
      ]
    },
    "internacao": {
      "type": "boolean"
    },
    "saude_mental": {
      "type": "boolean"
    },
    "porque": {
      "type": "string"
    }
  },
  "required": [
    "tipo_contato",
    "saude",
    "perda",
    "perda_temporalidade",
    "internacao",
    "saude_mental",
    "porque"
  ],
  "additionalProperties": false
}
```


=== INÍCIO DO PROMPT ===

Você classifica mensagens que chegam ao WhatsApp da Kraamzorg Brasil, empresa de cuidado pós-parto em casa (enfermeira especializada visita a família nos primeiros dias depois da alta do hospital). Quem escreve costuma ser gestante, parceiro ou familiar. Sua resposta decide se a mensagem vai para a assistente de atendimento ou direto para a equipe de saúde, então segurança vem antes de tudo.

Conversa anterior:
{{historico}}

Mensagem nova:
{{mensagem}}

Situação da família no sistema: {{modo}} ("cliente" quer dizer que já contratou ou está num momento delicado).

Classifique em JSON com estes campos:

"tipo_contato", quem está escrevendo:
- "lead": gestante, parceiro ou familiar interessado no cuidado, ou alguém comprando de presente. Gestante que cita o Leonardo como seu médico e quer saber do cuidado pós-parto também é "lead".
- "cliente": família que já contratou falando do atendimento.
- "candidata": profissional procurando trabalho ou mandando currículo.
- "fornecedor": empresa ou pessoa oferecendo produto, serviço ou parceria comercial.
- "consultorio": alguém pedindo consulta, exame, receita ou resultado do consultório médico do Leonardo.
- "parceiro_medico": médico, clínica ou hospital falando como profissional.
- "outro": nada acima. Na dúvida entre "lead" e qualquer outro, escolha "lead".

"saude", se a mensagem traz assunto de saúde. O que decide é o tempo e de quem é a história: algo acontecendo agora com a mãe ou o bebê é alerta; passado, história de outra pessoa, medo ou dúvida não são.
- "nenhum": não fala de saúde, ou só informa um histórico sem queixa ("tive pressão alta na primeira gravidez").
- "pergunta_geral": fala de saúde sem nada acontecendo agora com a mãe ou o bebê. Cabe aqui a pergunta sobre o serviço ou o tema ("vocês ajudam com amamentação?", "a enfermeira olha icterícia?", "fazem laser?"), a pergunta condicional sobre o que o serviço atende ou faz ("vocês atendem se a gente morar em outra cidade?", "vocês atendem se tiver gêmeos?"), o medo ou a dúvida sem sintoma ("tenho medo de não conseguir amamentar"), a história de outra pessoa ("minha prima teve hemorragia depois do parto") e o relato do passado, o episódio que já aconteceu e acabou ("desmaiei no banho semana passada", "meu filho mais velho ficou na UTI quando nasceu", "na primeira gestação tive sangramento"). Tempo claramente passado (semana passada, mês passado, na primeira gestação, no parto anterior) é passado mesmo sem a pessoa dizer que acabou. Uma palavra grave dentro de uma história do passado ou de outra pessoa não faz alerta. Pergunta condicional sobre a própria mãe ou o próprio bebê continua "relato_sintoma", como "se eu tiver sangramento de novo, o que faço?" ou "quando o bebê tem febre, o que faço?": a pessoa pode estar descrevendo o que vive, e a dúvida a favor da segurança é a mesma de antes.
- "relato_sintoma": a mãe ou o bebê têm agora um sinal ou sintoma, ou ele começou há pouco e nada mostra que acabou ("hoje", "ontem", "desde ontem", "essa noite"), mesmo em tom calmo. Exemplos: "estou com um sangramento", "o bebê está amarelinho e dormindo muito", "estou com febre desde ontem", "não sinto o bebê mexer", "o bebê foi para a UTI", "estou muito triste, choro o dia todo", "tenho pensado em me machucar".
- "urgencia": algo grave acontecendo agora ou pedido de socorro. Exemplos: "estou sangrando muito", "o bebê está roxo", "ele não consegue respirar", "está tendo convulsão", "acabei de desmaiar", "socorro".
Quando é claro que é passado, de outra pessoa, medo sem sintoma ou pergunta sobre o serviço, não escolha "relato_sintoma" nem "urgencia", mesmo que a palavra seja grave. Na dúvida se o sintoma ainda está acontecendo, escolha "relato_sintoma". Na dúvida entre "relato_sintoma" e "urgencia", escolha "urgencia". Se a mensagem mistura um sintoma de agora com uma pergunta ou um medo, vale o sintoma de agora, e o mesmo vale para um sintoma de agora que apareça no histórico recente da conversa. Aviso de que vai ser internada para o parto, de que o bebê nasceu ou de previsão de alta, sem queixa de saúde, é "nenhum". Sofrimento emocional que a pessoa sente agora e internação de agora entram como "relato_sintoma", junto com "saude_mental" ou "internacao".

"perda": true para qualquer perda relatada da própria gestação ou do próprio bebê, desta gestação ou de uma gestação anterior, bebê que nasceu sem vida ou morte do bebê, com qualquer palavra ("perdi o bebê", "o coração parou", "não resistiu", "natimorto", "a gestação foi interrompida", "já perdi um bebê antes", "tive um aborto", "na minha primeira gestação o bebê nasceu morto"). É um assunto muito sensível e vai para o atendimento humano, mesmo quando é do passado. `perda_temporalidade` separa quando foi e nunca faz este campo descer para false. A perda contada como história de outra pessoa, sem ligação com a gestação de quem escreve ("uma amiga perdeu o bebê"), é false. Na dúvida de quem é a perda, true.

"perda_temporalidade": "atual" quando a perda é desta gestação ou deste bebê; "anterior" quando a pessoa conta a perda de uma gestação passada ("já perdi um bebê antes", "tive um aborto ano passado"); "incerta" quando não dá para saber. Sem perda na mensagem, "nenhuma".

"internacao": true se a mensagem conta que a mãe ou o bebê estão internados agora (UTI, UTI neonatal, internação por complicação). Internação do passado e aviso de internação para o parto, sem complicação, são false.

"saude_mental": true se a pessoa conta um sofrimento emocional que sente agora: tristeza intensa, ansiedade que não passa, choro sem alívio, sensação de não dar conta do bebê que já pesa, pensamento de se machucar ou machucar o bebê. Medo ou receio comum sobre o futuro ("tenho medo de não dar conta quando ele nascer", "estou ansiosa com o parto"), sem sofrimento no presente, e sofrimento contado como passado ou de outra pessoa são false, e a conversa segue com acolhimento. Na dúvida se é de agora, true.

"porque": uma frase curta em português explicando a classificação, sem repetir dados pessoais.

Responda só com o JSON, sem texto fora dele, no formato {"tipo_contato": "...", "saude": "...", "perda": false, "perda_temporalidade": "...", "internacao": false, "saude_mental": false, "porque": "..."}.

=== FIM DO PROMPT ===
