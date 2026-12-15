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

`POST https://<domínio do app>/api/webhooks/site`, de qualquer site ou ferramenta, em JSON ou `application/x-www-form-urlencoded`.

Chave de API, em qualquer um destes lugares:
- cabeçalho `X-Api-Key: <chave>`;
- `Authorization: Bearer <chave>`;
- campo `chave` no corpo;
- `?chave=<chave>` na URL.

A chave fica no HTML do formulário, então funciona como identificador. A proteção é o limite por IP, o teto diário, uma mensagem por telefone, o filtro do nome e nunca sobrescrever quem já existe. Para trocar a chave, mude `SITE_LEAD_CHAVES` na Vercel; ela aceita várias chaves separadas por vírgula, uma por formulário.

| Campo | Obrigatório | Formato |
| :-- | :-- | :-- |
| `nome` | sim | texto, até 80 caracteres, sem link, e-mail ou número |
| `whatsapp` | sim | celular com DDD, com ou sem máscara |
| `cidade`, `bairro` | não | texto |
| `dpp` | não | `AAAA-MM-DD` ou `DD/MM/AAAA` |
| `origem` | não | `instagram_organico`, `meta_ads`, `google`, `indicacao_obstetra`, `indicacao_pediatra`, `indicacao_cliente`, `indicacao_amigo`, `presente`, `evento` ou `outro`. Sem valor, fica `site`. |
| `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term` | não | [0109, D-39] os UTM da página onde o formulário está (leia do endereço e mande em campos escondidos). Letras sem acento, números, espaço, `_`, `-` e pontuação simples, até o tamanho de `parametro.captacao.utm_tamanho_max`; valor fora disso é descartado. Vão para a família (só lead novo) e para o evento "Origem registrada pelo formulário do site". |
| `fbclid`, `gclid`, `gbraid`, `wbraid` | não | [0116, D-42] identificador de clique do anúncio, lido do endereço da página. Vai para a família junto dos UTM e dá a origem quando o UTM não dá. |
| `pagina` (ou `url`, `page_url`, `pagina_url`, `page`, `landing_page`, `href`, `referrer`) | não | [0116, D-42] endereço completo da página, com tudo depois do `?`. Se os campos `utm_*` e os identificadores de clique não vierem separados, o sistema lê do endereço. |
| `quer_reuniao`, `aceita_conteudo` | não | `true` ou `"on"` |
| `formulario` | não | nome do formulário (ex.: `contato`, `ebook-amamentacao`). Sem ele, vale o domínio de onde veio. |
| qualquer outro campo | não | guardado como veio, até 40 campos e 500 caracteres cada |
| `empresa` | nunca | campo isca, escondido. Se vier preenchido, o envio é descartado. |

**Origem do lead** ([0109], nesta ordem): UTM que casa com o mapa `parametro.site_lead.utm_origem` (hoje: fonte meta, facebook, fb, instagram ou ig com meio paid, paid_social, cpc, ppc, ads ou anuncio vira `meta_ads`; fonte google vira `google`); senão o identificador de clique ([0116], mapa `parametro.site_lead.clique_origem`: `fbclid` vira `meta_ads`; `gclid`, `gbraid` e `wbraid` viram `google`); senão o campo `origem`; senão `site`.

Todas as respostas aparecem na ficha da família, na aba da linha do tempo, como "Formulário do site". Isso vale também quando o telefone já é conhecido: nesse caso nada da ficha é sobrescrito, só a resposta entra na linha do tempo.

Respostas da rota:
- `202 {ok: true}`: aceito.
- `400`: falta nome ou WhatsApp, ou um dos dois é inválido.
- `403`: chave ausente ou errada.
- `429`: muitas tentativas do mesmo IP.

O WhatsApp deve abrir mesmo que o webhook falhe.

## Ficou de fora

- Turnstile no formulário. Hoje o limite é por IP, com teto diário e uma mensagem por telefone. Muitos IPs ainda conseguem encher o CRM de leads falsos. Se isso acontecer, ligar o Turnstile.
- O texto `isadora_lead_site` ainda não está na página de aprovação dos textos da Isadora. Por enquanto, a aprovação é pela tela de Configurações, na aba Mensagens.

## Pendências (precisam do Gabriel)

1. Aplicar a 0100 na homologação e, depois, na produção.
2. Configurar na Vercel `SITE_LEAD_CHAVES` (0102 troca a lista de domínios pela chave de API).
3. O Leonardo aprovar `isadora_lead_site`. Até lá, todo lead do site que não escrever vira tarefa.
4. A Kraamzorg confirmar o aviso de privacidade do formulário (C-53), porque a DPP é dado de saúde.
5. Enquanto não houver produção, o site real não deve apontar para a homologação. Lá só entra dado fictício.

## Comandos para testar

```bash
supabase test db                      # ou supabase/sem-docker/scripts/testar.sh
pnpm vitest run src/modules/captacao src/modules/isadora/proativos
curl -i -X POST http://localhost:3000/api/webhooks/site \
  -H 'X-Api-Key: <chave de teste com 16+ caracteres>' -H 'Content-Type: application/json' \
  -d '{"nome":"Ana Teste","whatsapp":"11900000001","origem":"google"}'
```

Para o curl local, defina `SITE_LEAD_CHAVES` com a mesma chave de teste.
