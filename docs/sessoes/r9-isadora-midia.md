# R9: a Isadora entende áudio e foto (D-36)

Branch `r9-isadora-midia`, a partir de `r8-envio-automatico`.

## O que foi feito

- PRD: D-36, C-52 e o nó 24 (2707), num commit separado.
- Áudio: `src/modules/isadora/transcricao-cloudflare.ts`. O motor baixa o áudio da UAZAPI (`/message/download` com `return_base64` e `generate_mp3`) e manda ao Whisper do Workers AI da Cloudflare (`@cf/openai/whisper-large-v3-turbo`, `language: pt`). Sem `CLOUDFLARE_ACCOUNT_ID` e `CLOUDFLARE_AI_TOKEN`, vale a transcrição da própria UAZAPI, como antes. Falha continua virando `audio_nao_transcrito` (a equipe é avisada).
- Foto: `baixarImagens` no pipeline. Com legenda, as fotos da entrada (até `agente_modelo.imagens_max`, cada uma até `imagem_max_bytes`, só jpeg, png, gif e webp) vão ao modelo como bloco de imagem antes do texto da família. Só na memória do servidor: nunca vão ao banco, ao storage nem ao log. Foto sem legenda segue como antes: aviso à equipe, texto do sistema e o modelo não é chamado.
- Migration `0097_isadora_imagem_contexto.sql` (escrita, **não aplicada**): `agente_modelo` ganha `imagens_max = 4` e `imagem_max_bytes = 3700000`. Sem a 0097 nenhuma foto é baixada.
- Prompt sem mudança: a linha aprovada ("responda à legenda, diga que a equipe vai olhar a imagem e nunca comente o que a imagem mostra") já é o comportamento "só contexto". Redação proposta para reforçar, **esperando o Leonardo (e a Edilaine, pela parte de saúde)**, para acrescentar ao fim da linha de mídia: "Quando a foto aparecer para você, use o que ela mostra só para entender a pergunta da família (um print de plano, um comprovante, um convite). Nunca descreva a foto, nunca avalie nada de saúde por ela e nunca diga que viu algo nela."
- Aplicar a 0097 **liga** o envio da foto à Anthropic (`imagens_max = 4`). Na homologação, em modo teste, só os números da lista chegam ao motor. Em produção, só depois da C-52.

## Decisões

- Gabriel escolheu: Cloudflare para o áudio e foto "só como contexto" (27/11). A regra de resposta à foto não mudou: toda foto abre `midia_recebida`.
- A API da Anthropic não recebe áudio; por isso o Whisper.
- O sinal de saúde numa foto sem texto não é detectado pela foto: a equipe já é avisada de toda foto. Se quiserem que a foto entre no filtro de saúde, é decisão clínica (Edilaine) e outra sessão.

## Pendências

- Gabriel: criar o token na Cloudflare ("Create a Workers AI API Token") e pôr `CLOUDFLARE_ACCOUNT_ID` e `CLOUDFLARE_AI_TOKEN` na Vercel; aplicar a 0097.
- Leonardo: aprovar a linha nova do prompt. Kraamzorg: C-52 (Cloudflare e Anthropic como processadoras).
- Prova real: áudio OGG do WhatsApp convertido em MP3 pela UAZAPI e aceito pelo Whisper; foto com legenda de um número de teste.

## Como testar

```bash
pnpm vitest run src/modules/isadora
node --test n8n/build.test.mjs
```

Na homologação, de um número de teste: mandar um áudio ("quero saber dos planos") e ver a Isadora responder ao conteúdo; mandar um print de plano com a legenda "é esse?" e ver a Isadora responder à pergunta, dizendo que a equipe vai olhar a imagem, sem descrever a foto.
