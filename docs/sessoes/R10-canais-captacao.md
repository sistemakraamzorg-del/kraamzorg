# R10 · Canais de captação nas Configurações e UTM do formulário do site (D-39, item 5)

## O que foi feito

- **Configurações, aba Canais de captação** (`/configuracoes?aba=canais`, diretoria). Mostra a mesma lista da aba Canais e custos do Marketing: criar canal (código, nome, origem), editar nome e origem, desativar e reativar. Em cada canal, prontos para copiar: a página `/c/<código>`, a página com o modelo de UTM, o texto pronto da mensagem com o código e o link `wa.me`. O endereço do app vem do cabeçalho do pedido (`enderecoDoApp`), nada fixo.
- **Como usar** dentro da tela (bloco recolhível, nas duas telas) e o tutorial longo em `docs/homologacao/tutorial-campanhas.md`.
- **Formulário do site com UTM** (migration `0109_canais_captacao_tela.sql`): `site_lead_receber` aceita `utm` (a rota junta `utm_source`, `utm_medium`, `utm_campaign`, `utm_content` e `utm_term`), limpa por `privado.captacao_utm`, grava na família nova e em `conversa_origem`, e tira a origem do mapa `parametro.site_lead.utm_origem` (`privado.captacao_origem_por_utm`). Ordem: UTM mapeado, "como conheceu", `site`.
- **UTM no CRM**: o evento de origem da linha do tempo ("Origem registrada pelo link do canal" ou "pelo formulário do site") leva o canal e os UTM (página de captação e formulário do site), e a ficha mostra os dois.
- Contrato do webhook atualizado em `docs/sessoes/R9-webhook-site.md`.

## Decisões

- **Sem funções novas de `api`.** O pedido falava em list/save/toggle novas, com comercial e diretoria. O PRD 13 dá "Parâmetros e configurações" só à diretoria (e termos de alerta à coordenação), e o comercial não chega a `/configuracoes`. Com diretoria (e marketing, na tela dele), as funções novas seriam cópia de `api.marketing_canais` e `api.marketing_canal_salvar`, que já criam, editam e ativam ou desativam com `privado.autorizar`. A tela usa essas duas. Abrir ao comercial pede mudar o PRD 13 primeiro.
- Mapa de UTM em `parametro.site_lead` (editável na aba Parâmetros), não em `captacao`, porque o seed (`relacao_seed.sql`) reescreve `captacao` depois das migrations.

## Ficou de fora

- **Anúncio da Meta que abre o WhatsApp direto**: nenhuma fixture, teste ou documento da UAZAPI no repositório traz o campo de referência do anúncio (procurado: `externalAdReply`, `contextInfo`, `conversionSource`, `ctwa`, `referral`, `entryPoint`). Nada foi adivinhado. Falta um payload real de uma mensagem vinda de um anúncio de clique para o WhatsApp, entregue pela UAZAPI, para ler o campo e gravar `meta_ads` na primeira mensagem.

## Pendências

1. Aplicar a 0109 na homologação depois da revisão (Gabriel).
2. Webdesigner mandar os `utm_*` no formulário do site.
3. Decidir se o comercial entra na tela de canais (muda o PRD 13).
4. Payload real de anúncio de clique para o WhatsApp (item acima).

## Comandos para testar

```bash
supabase test db        # ou supabase/sem-docker/scripts/testar.sh (109_canais_captacao_tela)
pnpm vitest run src/modules/marketing src/modules/captacao src/modules/crm/ficha
```
