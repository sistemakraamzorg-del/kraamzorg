# Tutorial: campanhas e canais de captação

Para a equipe da Kraamzorg e para a agência. Mostra como fazer cada lead chegar ao CRM com a origem certa (PRD D-39, item 5).

A mesma explicação, mais curta, aparece no próprio sistema, no bloco "Como usar" da tela de canais.

## Onde fica

- **Configurações, aba Canais de captação** (diretoria).
- **Marketing, aba Canais e custos** (marketing e diretoria).

As duas telas mostram a mesma lista. O que se muda numa aparece na outra.

## 1. Criar um canal

Crie um canal para cada lugar onde o link vai aparecer: a bio do Instagram, uma campanha da Meta, o Google, um evento.

1. Abra a tela de canais e role até **Novo canal**.
2. **Código**: de 3 a 12 letras maiúsculas ou números, sem espaço nem hífen. Exemplo: `METADEZ`. Depois que o código sai num link ou numa conversa, ele não muda mais. Se precisar de outro, crie outro canal.
3. **Nome do canal**: como a equipe vai reconhecer. Exemplo: "Meta, campanha de dezembro".
4. **Origem**: o que o canal grava no lead (Instagram orgânico, Meta Ads, Google, site, evento ou outro).
5. Toque em **Salvar canal**.

Em cada canal, a tela mostra, prontos para copiar:

| O que | Para que serve |
| :-- | :-- |
| Página de captação | Endereço `/c/<código>` do sistema. Abre o WhatsApp com o código e guarda as etiquetas UTM do link. |
| Página com o modelo de UTM | O mesmo endereço com `utm_source=FONTE&utm_medium=MEIO&utm_campaign=CAMPANHA` no fim, para trocar pelas palavras da campanha. |
| Texto pronto da mensagem | A mensagem que a família manda, com o código no fim (exemplo: `KZ-METADEZ`). |
| Link direto do WhatsApp | Link `wa.me` que já abre a conversa com esse texto. |

Também dá para **editar o nome e a origem** do canal e **desativar** ou **reativar**. Canal desativado tira a página do ar, mas o código continua valendo para quem já tem o link antigo.

## 2. Anúncio da Meta que abre o WhatsApp

No Gerenciador de Anúncios, em um anúncio com destino WhatsApp:

1. Copie o **Texto pronto da mensagem** do canal.
2. No anúncio, cole o texto no campo da mensagem pré-preenchida (a mensagem que já aparece escrita para a pessoa).
3. Publique.

Quando a família manda a mensagem, o sistema lê o código no texto e grava no lead a origem do canal.

Neste tipo de anúncio não há link, então não há UTM. A origem vem só do código.

## 3. Bio do Instagram e anúncio que leva a um link

- **Bio do Instagram**: copie a **Página de captação** do canal da bio e cole no campo de site do perfil.
- **Anúncio com destino a um site**: use a **Página de captação** do canal como endereço do anúncio e preencha os parâmetros de URL (passo 4).

A página mostra uma explicação curta e o botão do WhatsApp. A família toca e a conversa abre com o código.

## 4. Etiquetas UTM

UTM são etiquetas que vão no fim de um link e dizem de onde a pessoa veio:

- `utm_source`: a fonte (meta, google, instagram);
- `utm_medium`: o meio (paid para anúncio pago, bio, email);
- `utm_campaign`: o nome da campanha;
- `utm_content`: o anúncio;
- `utm_term`: a palavra buscada (Google).

No Gerenciador de Anúncios da Meta, no anúncio, procure o campo **Parâmetros de URL** e cole:

```
utm_source=meta&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}
```

A Meta troca `{{campaign.name}}` e `{{ad.name}}` pelos nomes da campanha e do anúncio.

**Regra de nome**: campanha e anúncio só com letras sem acento, números, espaço, traço baixo (`_`) e hífen. Exemplo bom: `dezembro_2026 video parto`. Com acento, barra vertical, colchetes ou parênteses, a etiqueta é descartada e o lead fica só com a origem do canal. Cada etiqueta tem um tamanho máximo, que mora no parâmetro `captacao`.

## 5. Formulário do site

O formulário do site também aceita os UTM (`utm_source`, `utm_medium`, `utm_campaign`, `utm_content` e `utm_term`). O webdesigner manda esses campos junto com o formulário, lendo do endereço da página. O contrato está em `docs/sessoes/R9-webhook-site.md`.

A origem do lead do site segue esta ordem:

1. Se o UTM bate com o mapa do parâmetro `site_lead` (chave `utm_origem`), vale a origem do mapa. Hoje: fonte meta, facebook, fb, instagram ou ig com meio pago (paid, paid_social, cpc, ppc, ads ou anuncio) vira **Meta Ads**; fonte google vira **Google**.
2. Senão, vale o "como conheceu" do formulário.
3. Sem nenhum dos dois, fica **site**.

O mapa pode mudar na tela de Configurações, aba Parâmetros, sem mexer no código.

## 6. Onde ver a origem no CRM

- **Vendas**: o cartão do lead mostra a origem.
- **Ficha da família, linha do tempo**: o evento **Origem registrada pelo link do canal** (ou **pelo formulário do site**) mostra o canal e as etiquetas da campanha (fonte, meio, campanha, anúncio e termo). O formulário do site aparece também no evento **Formulário do site**, com todas as respostas.
- **Marketing**: o relatório soma leads, qualificados e contratos por origem e por canal.

## 7. Quando a família muda o texto

O código vai no fim da mensagem pronta. Se a família apagar ou mudar o código antes de enviar, o sistema não tem como saber de onde ela veio, e a origem fica **desconhecida**. A conversa segue normal com a Isadora. A equipe pode perguntar na conversa como ela conheceu a Kraamzorg.

## Ainda não funciona

- **Anúncio que abre o WhatsApp direto, sem o código**: a Meta manda junto da primeira mensagem uma informação do anúncio, mas ainda não temos um exemplo real dessa entrega pela UAZAPI para saber o nome do campo. Até lá, a origem desses leads vem só do código no texto pronto.
