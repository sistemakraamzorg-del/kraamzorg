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

Neste tipo de anúncio não há link, então não há UTM. A origem vem do código.

**Sem o código, o sistema ainda reconhece o anúncio** (D-42, migration 0116). A mensagem de quem tocou num anúncio que abre o WhatsApp chega com os dados do anúncio. O sistema lê esses dados (nunca o texto da conversa), põe a conversa no canal **METAWPP** (Anúncio da Meta que abre o WhatsApp) e marca o lead como **Meta Ads**, com o título e o código do anúncio na linha do tempo. Regras:

- Se a mensagem trouxe o código de um canal, vale o canal do código. Os dados do anúncio ficam guardados junto.
- Se a família já tinha outra origem, a origem fica. A linha do tempo ganha o evento **Mensagem veio de anúncio da Meta**.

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
2. Senão, se o site mandou o identificador de clique do anúncio, vale o mapa da chave `clique_origem` do mesmo parâmetro. Hoje: `fbclid` vira **Meta Ads**; `gclid`, `gbraid` e `wbraid` viram **Google**. O site pode mandar o identificador num campo próprio ou mandar o endereço completo da página num campo `pagina` ou `url`; o sistema lê os dois.
3. Senão, vale o "como conheceu" do formulário.
4. Sem nenhum deles, fica **site**.

Atenção: o `fbclid` também aparece quando a pessoa toca num link de publicação ou da bio, sem anúncio. Se a Kraamzorg não quiser contar esses como Meta Ads, basta tirar a regra do `fbclid` do mapa. Com UTM no link do anúncio (seção 4), a origem fica certa de qualquer jeito.

O mapa pode mudar na tela de Configurações, aba Parâmetros, sem mexer no código.

## 6. Onde ver a origem no CRM

- **Vendas**: o cartão do lead mostra a origem como etiqueta (Meta Ads, Google, Site, Instagram...). Ao abrir o cartão, aparece também a campanha ou o anúncio, quando houver.
- **Ficha da família, cabeçalho**: a mesma etiqueta, com a campanha ou o anúncio ao lado. A etiqueta aparece para o comercial e a diretoria.
- **Ficha da família, linha do tempo**: o evento **Origem registrada pelo link do canal** (ou **pelo formulário do site**) mostra o canal e as etiquetas da campanha (fonte, meio, campanha, anúncio e termo). O formulário do site aparece também no evento **Formulário do site**, com todas as respostas.
- **Marketing**: o relatório soma leads, qualificados e contratos por origem e por canal.

## 7. Quando a família muda o texto

O código vai no fim da mensagem pronta. Se a família apagar ou mudar o código antes de enviar, o sistema não tem como saber de onde ela veio, e a origem fica **desconhecida**. A conversa segue normal com a Isadora. A equipe pode perguntar na conversa como ela conheceu a Kraamzorg.

## Ainda não funciona

- **Conferência com um anúncio real**: a leitura do anúncio que abre o WhatsApp foi feita pelo formato que o WhatsApp usa, mas ainda não foi conferida com uma mensagem real entregue pela UAZAPI. No primeiro teste com um anúncio no ar, confira se o lead aparece como Meta Ads. Se não aparecer, avise o Gabriel.
