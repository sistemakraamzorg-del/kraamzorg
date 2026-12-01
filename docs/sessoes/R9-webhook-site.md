# R9 · Formulário do site entra no CRM por webhook (D-37)

## O que foi feito

- PRD: D-37 (formulário do site por webhook, exceção à D-35), C-53 (texto e consentimento a confirmar), T-02 e a linha de captura de leads ajustadas. Commit separado.
- Migration `0100_lead_site.sql`:
  - `public.site_lead_receber(dados, origem)`, chamada só pelo servidor (service_role). Limita por IP com HMAC, grava o lead por `agente.atualizar_lead` (deduplica pelo telefone, cria família, pessoa e oportunidade em `novo`, cidade com cobertura, DPP e origem), atribui ao canal `SITE` e guarda a reunião desejada e o aceite de conteúdo.
  - Telefone já conhecido não é sobrescrito: quem preenche um formulário público não troca o nome de uma cliente.
  - `agente.leads_site_devidos` e `agente.fechar_lead_site` cuidam da primeira mensagem da Isadora.
  - Parâmetro `site_lead`, texto `isadora_lead_site` (em rascunho) e tabela `privado.site_lead`.
- Rota `POST /api/webhooks/site`: confere a origem (CORS) ou o segredo, o campo isca e o tamanho, normaliza os nomes de campo e devolve só a situação.
- Primeira mensagem da Isadora (`src/modules/isadora/proativos/lead-site.ts`): roda na rodada do follow-up, a cada 30 minutos.
- Listas de conferência dos testes pgTAP atualizadas. Elas já estavam vermelhas antes desta sessão por causa da 0099 (`agente.parada`) e da 0095 (funções do cartão).

## Como funciona para a família

1. Ela preenche o formulário. O site manda os dados para o webhook e abre o WhatsApp com a mensagem pronta.
2. O lead aparece na hora em Vendas, em Novo, com origem, cidade e DPP.
3. Se ela mandar a mensagem, a Isadora atende como sempre, já com a ficha preenchida.
4. Se ela não mandar em `minutos_espera` (30), a Isadora escreve primeiro, com o texto aprovado. Isso acontece uma vez por telefone a cada 30 dias, até 30 mensagens por dia, e só passa pelo freio, pela janela de horário e pelo modo do agente.
5. Sem texto aprovado, com o teto atingido ou se o envio falhar, o sistema cria uma tarefa "lead_site_chamar" para o comercial.

## Contrato para o webdesigner

`POST https://<domínio do app>/api/webhooks/site`, com corpo em JSON ou `application/x-www-form-urlencoded`.

| Campo | Obrigatório | Formato |
| :-- | :-- | :-- |
| `nome` | sim | texto, até 80 caracteres |
| `whatsapp` | sim | celular com DDD, com ou sem máscara |
| `cidade` | não | texto |
| `bairro` | não | texto |
| `dpp` | não | `AAAA-MM-DD` ou `DD/MM/AAAA` |
| `origem` | não | um destes valores: `instagram_organico`, `meta_ads`, `google`, `indicacao_obstetra`, `indicacao_pediatra`, `indicacao_cliente`, `indicacao_amigo`, `presente`, `evento`, `outro`. Sem valor, a origem fica `site`. |
| `quer_reuniao` | não | `true` ou `"on"` |
| `aceita_conteudo` | não | `true` ou `"on"` |
| `empresa` | nunca | campo isca, escondido no formulário. Se vier preenchido, o envio é descartado. |

Respostas:

- `202 {ok: true}`: aceito.
- `400`: falta nome ou WhatsApp, ou o WhatsApp é inválido.
- `429`: muitas tentativas do mesmo IP.
- `403`: origem não permitida.

O WhatsApp deve abrir mesmo que o webhook falhe.

Do navegador, a origem do site precisa estar em `SITE_LEAD_ORIGENS`. De um servidor, o pedido vai sem `Origin` e com o cabeçalho `Authorization: Bearer <SITE_LEAD_SEGREDO>`.

## Ficou de fora

- Turnstile no formulário. Hoje o limite é por IP, com teto diário e uma mensagem por telefone. Muitos IPs ainda conseguem encher o CRM de leads falsos. Se isso acontecer, ligar o Turnstile.
- O texto `isadora_lead_site` ainda não está na página de aprovação dos textos da Isadora. Por enquanto, a aprovação é pela tela de Configurações, na aba Mensagens.

## Pendências (precisam do Gabriel)

1. Aplicar a 0100 na homologação e, depois, na produção.
2. Configurar na Vercel `SITE_LEAD_ORIGENS`, com o domínio do site novo. `SITE_LEAD_SEGREDO` só é necessário se a ferramenta postar do servidor.
3. O Leonardo aprovar `isadora_lead_site`. Até lá, todo lead do site que não escrever vira tarefa.
4. A Kraamzorg confirmar o aviso de privacidade do formulário (C-53), porque a DPP é dado de saúde.
5. Enquanto não houver produção, o site real não deve apontar para a homologação. Lá só entra dado fictício.

## Comandos para testar

```bash
supabase test db                      # ou supabase/sem-docker/scripts/testar.sh
pnpm vitest run src/modules/captacao src/modules/isadora/proativos
curl -i -X POST http://localhost:3000/api/webhooks/site \
  -H 'Origin: http://localhost:3000' -H 'Content-Type: application/json' \
  -d '{"nome":"Ana Teste","whatsapp":"11900000001","origem":"google"}'
```

Para o curl local, defina `SITE_LEAD_ORIGENS=http://localhost:3000`.
