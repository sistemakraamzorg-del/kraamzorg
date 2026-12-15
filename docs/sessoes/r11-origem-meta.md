# R11 · Origem do lead pela evidência do anúncio (D-42)

Pedido da Kraamzorg (15/12): "muitas estão marcadas como vindo do site, mas como temos as campanhas de META ADS ativas, no CRM não mostra a tag de META ADS".

## Por que acontecia

- O anúncio da Meta que abre o WhatsApp direto não leva o código do canal. Sem o código, o lead ficava sem origem ("Não informada", sem etiqueta no cartão).
- O formulário do site só olhava os campos `utm_*`. Quem chegava ao site por um anúncio e preenchia o formulário sem UTM ficava como "site".
- A etiqueta de origem já existia no cartão de Vendas (para comercial e diretoria). A ficha da família não mostrava a origem no cabeçalho.

## O que foi feito

1. **Anúncio que abre o WhatsApp** (`src/modules/isadora/anuncio.ts`, chamado em `webhook.ts`).
   - A mensagem da família passa por `detectarAnuncio`, que procura em qualquer nível do corpo, sem diferenciar caixa nem `_`: `externalAdReply` (`sourceType`, `sourceId`, `sourceUrl`, `title`), `ctwaClid`, `conversionSource` e `entryPointConversionSource`.
   - Conta como anúncio: `sourceType` igual a "ad", um `ctwaClid`, ou origem de conversão de anúncio ("FB_Ads", "ctwa_ad"). Prévia de link (que também usa `externalAdReply`) e mensagem citada não contam.
   - Com anúncio, o webhook chama `agente.registrar_anuncio(conversa_id, dados)` logo depois de gravar a mensagem. O `conversa_id` vem do banco. Só vão o código, o link, o título e a fonte do anúncio e o identificador do clique. O texto da conversa não vai, e o log leva só o id da conversa.
   - No banco (0116): conversa sem canal vai para o canal `METAWPP` e a família ainda `desconhecida` e sem código vira `meta_ads`, com o evento "Origem registrada pelo anúncio que abre o WhatsApp". Se a família ainda não existe, o gatilho de `conversa.familia_id` aplica quando ela nascer. Conversa que já tem canal (código do link, página de captação, formulário do site) e família que já tem origem só guardam os dados do anúncio; nesse caso a linha do tempo ganha "Mensagem veio de anúncio da Meta". Uma vez por conversa.
   - Os dados ficam onde a 0109 guarda UTM e canal: `privado.conversa_origem.utm` e `familia.utm`, nas chaves `anuncio_id`, `anuncio_url`, `anuncio_titulo`, `anuncio_fonte` e `ctwa_clid`.
2. **Formulário do site** (`src/modules/captacao/site-lead.ts` e 0116).
   - Hoje `site_lead_receber` recebia só os cinco `utm_*` (em `dados.utm`) e as respostas cruas. Agora a rota também manda `dados.clique` com `fbclid`, `gclid`, `gbraid` e `wbraid`, lidos do campo próprio ou do endereço da página (`pagina`, `url`, `page_url`, `pagina_url`, `page`, `landing_page`, `href`, `referrer`, `referer`). Os `utm_*` também são lidos desse endereço quando não vêm separados.
   - A origem sai do mapa `parametro.site_lead.clique_origem` (`fbclid` vira `meta_ads`; `gclid`, `gbraid` e `wbraid` viram `google`). Ordem: UTM mapeado, identificador de clique, "como conheceu", `site`.
   - O identificador fica guardado junto dos UTM (família, conversa e evento de origem).
3. **Etiqueta no CRM**.
   - Rótulo de `meta_ads` passou de "Anúncio (Meta)" para **Meta Ads**.
   - Cartão de Vendas: a etiqueta de origem já existia; agora a dica leva a campanha, e o painel de detalhes (toque no cartão) ganhou a linha "Campanha ou anúncio".
   - Ficha da família: etiqueta de origem no cabeçalho, com a campanha (`utm_campaign`) ou o título do anúncio ao lado.
   - Linha do tempo: o evento de origem mostra título, código e link do anúncio e de quem é o clique (Meta ou Google), nunca o código do clique. O evento "Formulário do site" segue mostrando as respostas como vieram: se o site mandar o endereço completo da página (campo `pagina`), o `fbclid` aparece ali. Não é dado pessoal e não foi filtrado.
   - A origem continua visível só para comercial e diretoria (`api.lead_origem`, PRD 13). Não houve mudança de SQL para a tela.
4. **Documentos**: `docs/homologacao/tutorial-campanhas.md` e o contrato do formulário em `docs/sessoes/R9-webhook-site.md`.

## Migration

`supabase/migrations/0116_origem_anuncio.sql`. **Não foi aplicada em banco remoto.** Depende da 0109.

- Parâmetro `site_lead.clique_origem` e canal `METAWPP` (origem `meta_ads`).
- `privado.captacao_anuncio`, `privado.captacao_clique`, `privado.captacao_origem_por_clique` (sem grant).
- `agente.registrar_anuncio(uuid, jsonb)` (só `n8n_agente`).
- `privado.captacao_aplicar` e `public.site_lead_receber`: corpo da 0109 com as trocas acima. **Cuidado na junção dos branches**: se a 0113, a 0114 ou a 0115 também recriarem uma dessas duas funções, a de número maior vence e as trocas da outra precisam ser juntadas à mão.

## Decisões

- **Primeiro contato continua valendo.** O anúncio no WhatsApp só preenche origem `desconhecida`. Não troca `site`, `instagram_organico` nem o que a família declarou. O anúncio fica guardado e aparece na linha do tempo.
- **Canal próprio `METAWPP`** em vez de afrouxar `conversa_origem.canal_id`: o relatório de Marketing passa a contar essas conversas num canal, sem mudar nenhuma consulta.
- **Não é só na primeira mensagem.** Conversa antiga de família ainda sem origem que escreve a partir de um anúncio também vira `meta_ads`. Assim o teste com um número que já conversou funciona. O custo: cliente antiga sem origem registrada que toca num anúncio passa a contar para a Meta no relatório de Marketing. Decisão aberta.
- **`fbclid` vira Meta Ads**, como pedido. O mapa é parâmetro, então dá para tirar a regra sem deploy.
- **Só o motor nativo.** O n8n não foi mexido.
- Rodapé dos commits: a sessão pede "Claude Fable 5.2"; a tarefa pedia "Claude Opus 5.5". Foi usada a linha da sessão.

## Pendências

1. Gabriel: revisar e aplicar a 0116 na homologação (depois da 0109).
2. **Conferir com um anúncio real.** Ainda não vimos uma mensagem de anúncio entregue pela UAZAPI (PRD C-58). A leitura segue o formato do WhatsApp e procura as chaves em qualquer nível, mas só um teste com anúncio no ar confirma. Se o lead não virar Meta Ads, o sistema não tem o corpo guardado: copiar essa entrega do painel da UAZAPI (histórico de webhooks da instância) ou apontar por um instante o webhook para um coletor de teste, e mandar o corpo sem o texto da conversa para ajustar.
3. Kraamzorg e agência: `fbclid` sem UTM conta como anúncio? Ele também aparece em toque de publicação e de link da bio. E o anúncio pode trocar a origem `site`? (PRD C-58.)
4. Webdesigner: mandar no formulário os `utm_*` e o endereço completo da página (campo `pagina`) ou os campos `fbclid` e `gclid`.
5. Agência: pôr UTM nos links dos anúncios que levam ao site. É a evidência mais firme.
6. O ID `C-58` do capítulo 22 pode colidir com outro branch desta rodada. Renumerar na junção, se for o caso.
7. A página de captação `/c/<canal>` continua lendo só os `utm_*`; `fbclid` e `gclid` no endereço dela ainda não contam (ali a origem já vem do canal do link).
8. Tela não foi conferida com captura em 390 px e desktop nesta sessão (só testes de componente). Conferir na homologação, com uma campanha de nome longo: o selo da ficha corta a campanha em 28 caracteres (nome inteiro no `title`) para não estourar o cabeçalho.
9. Em perda ou intercorrência (bloqueio total, encerrado sensível) a origem e a campanha também saem do cartão de Vendas e do painel de detalhes, como já saíam da ficha.

## Leads antigos: duas consultas para o Gabriel rodar à mão

Rodar no editor SQL, como `postgres`, **depois de aplicar a 0116** (usam `privado.captacao_origem_por_clique`). Só entra família que hoje está como `site` ou `desconhecida` e que tem evidência guardada de Meta Ads ou Google. Nada é reclassificado por suposição. Evidência, da mais forte para a mais fraca: código de canal, UTM (pelo mapa `utm_origem`), identificador de clique (pelo mapa `clique_origem`). As fontes: `familia.utm`, `familia.codigo_origem`, `privado.conversa_origem`, o evento de origem e as respostas guardadas do formulário do site (campo próprio ou endereço da página).

Para deixar o `fbclid` de fora, apague o bloco 3 de `evidencia` nas duas consultas.

**Dado de anúncio que abre o WhatsApp fica de fora para família `site`.** O pedido falava em "dados de anúncio" como evidência; aqui eles (`anuncio_id`, `anuncio_fonte`, `ctwa_clid`, e o canal `METAWPP` que a 0116 dá à conversa) só reclassificam família `desconhecida`. Família `site` que também tocou num anúncio continua `site`, porque a D-42 manteve o primeiro contato, e o anúncio fica só guardado e na linha do tempo. Se a Kraamzorg quiser que o anúncio troque `site`, é a C-58: aí a consulta passa a ler essas chaves de `familia.utm` e `conversa_origem.utm` e a tirar o filtro `METAWPP`, e a regra da 0116 muda junto. Hoje não é assim, de propósito.

Mensagem de anúncio no WhatsApp anterior a esta entrega não tem evidência guardada (o corpo do webhook não é gravado), então esses leads não entram.

### (a) Prévia, só leitura

```sql
with alvo as (
  -- só família que hoje está como "site" ou sem origem
  select f.id, f.origem, f.codigo_origem, coalesce(f.utm, '{}'::jsonb) as utm, f.criado_em
  from public.familia f
  where f.origem in ('site', 'desconhecida') and f.mesclada_em_id is null
),
respostas as (
  -- respostas guardadas dos formulários do site (evento "Formulário do site")
  select e.familia_id, r.key as campo, r.value as valor
  from public.evento_familia e
  join alvo a on a.id = e.familia_id
  cross join lateral jsonb_each_text(
    case when jsonb_typeof(e.dados -> 'respostas') = 'object' then e.dados -> 'respostas' else '{}'::jsonb end) r
  where e.tipo = 'formulario_site'
),
guardado as (
  -- tudo o que está guardado de UTM, clique e anúncio, por família
  select a.id as familia_id, 'dados da família' as fonte, a.utm as dados from alvo a where a.utm <> '{}'::jsonb
  union all
  select coalesce(o.familia_id, c.familia_id), 'dados da conversa', o.utm
  from privado.conversa_origem o join public.conversa c on c.id = o.conversa_id
  where o.utm <> '{}'::jsonb
  union all
  select e.familia_id, 'evento de origem', e.dados -> 'utm'
  from public.evento_familia e
  where e.tipo = 'origem' and jsonb_typeof(e.dados -> 'utm') = 'object'
  union all
  select r.familia_id, 'campo do formulário', jsonb_object_agg(lower(r.campo), r.valor)
  from respostas r
  where lower(r.campo) in ('utm_source', 'utm_medium', 'utm_campaign', 'fbclid', 'gclid', 'gbraid', 'wbraid')
  group by r.familia_id
  union all
  select r.familia_id, 'endereço da página no formulário',
         jsonb_strip_nulls(jsonb_build_object(
           'utm_source',   substring(r.valor from '[?&]utm_source=([^&#[:space:]]+)'),
           'utm_medium',   substring(r.valor from '[?&]utm_medium=([^&#[:space:]]+)'),
           'utm_campaign', substring(r.valor from '[?&]utm_campaign=([^&#[:space:]]+)'),
           'fbclid',       substring(r.valor from '[?&]fbclid=([A-Za-z0-9_.-]+)'),
           'gclid',        substring(r.valor from '[?&]gclid=([A-Za-z0-9_.-]+)'),
           'gbraid',       substring(r.valor from '[?&]gbraid=([A-Za-z0-9_.-]+)'),
           'wbraid',       substring(r.valor from '[?&]wbraid=([A-Za-z0-9_.-]+)')))
  from respostas r
  where r.valor ~ '[?&](utm_source|fbclid|gclid|gbraid|wbraid)='
),
evidencia as (
  -- 1. código de canal gravado na família ou na conversa
  select a.id as familia_id, 1 as ordem, 'código de canal na família' as fonte, k.origem as origem_nova, k.codigo as detalhe
  from alvo a join privado.canal_captacao k on k.codigo = a.codigo_origem
  union all
  -- METAWPP é o canal que a 0116 dá à conversa de anúncio: em família "site" ele não vale (D-42, C-58)
  select a.id, 1, 'canal da conversa', k.origem, k.codigo
  from privado.conversa_origem o
  join public.conversa c on c.id = o.conversa_id
  join alvo a on a.id = coalesce(o.familia_id, c.familia_id)
  join privado.canal_captacao k on k.id = o.canal_id
  where k.codigo <> 'METAWPP' or a.origem = 'desconhecida'
  union all
  -- 2. UTM, pelo mesmo mapa que o formulário usa (parametro.site_lead.utm_origem)
  select g.familia_id, 2, g.fonte || ': UTM', privado.captacao_origem_por_utm(privado.captacao_utm(g.dados)),
         concat_ws(' / ', g.dados ->> 'utm_source', g.dados ->> 'utm_medium', g.dados ->> 'utm_campaign')
  from guardado g
  union all
  -- 3. identificador de clique, pelo mapa parametro.site_lead.clique_origem
  select g.familia_id, 3, g.fonte || ': identificador de clique', privado.captacao_origem_por_clique(privado.captacao_clique(g.dados)),
         (select string_agg(k, ', ') from jsonb_object_keys(privado.captacao_clique(g.dados)) k)
  from guardado g
),
escolhida as (
  -- uma linha por família: a evidência mais forte que aponta Meta Ads ou Google
  select distinct on (a.id) a.id as familia_id, a.origem as origem_atual, e.origem_nova, e.fonte, e.detalhe, a.criado_em
  from alvo a join evidencia e on e.familia_id = a.id
  where e.origem_nova in ('meta_ads', 'google')
  order by a.id, e.ordem
)
select familia_id, origem_atual, origem_nova, fonte, detalhe, criado_em
from escolhida
order by criado_em;
```

### (b) Atualização

Mesma seleção da prévia, então rode a (a) antes e confira a lista. Esta consulta roda de uma vez só, sem `begin` nem `commit` (o editor do painel do Supabase abre uma conexão por execução, e um `commit` separado cairia em outra sessão). Ela muda a origem, grava na linha do tempo o evento "Origem corrigida pela evidência guardada", com a origem anterior e a evidência, e devolve as linhas alteradas. Fica gravado na hora; para desfazer há a consulta (c).

```sql
with alvo as (
  -- só família que hoje está como "site" ou sem origem
  select f.id, f.origem, f.codigo_origem, coalesce(f.utm, '{}'::jsonb) as utm, f.criado_em
  from public.familia f
  where f.origem in ('site', 'desconhecida') and f.mesclada_em_id is null
),
respostas as (
  -- respostas guardadas dos formulários do site (evento "Formulário do site")
  select e.familia_id, r.key as campo, r.value as valor
  from public.evento_familia e
  join alvo a on a.id = e.familia_id
  cross join lateral jsonb_each_text(
    case when jsonb_typeof(e.dados -> 'respostas') = 'object' then e.dados -> 'respostas' else '{}'::jsonb end) r
  where e.tipo = 'formulario_site'
),
guardado as (
  -- tudo o que está guardado de UTM, clique e anúncio, por família
  select a.id as familia_id, 'dados da família' as fonte, a.utm as dados from alvo a where a.utm <> '{}'::jsonb
  union all
  select coalesce(o.familia_id, c.familia_id), 'dados da conversa', o.utm
  from privado.conversa_origem o join public.conversa c on c.id = o.conversa_id
  where o.utm <> '{}'::jsonb
  union all
  select e.familia_id, 'evento de origem', e.dados -> 'utm'
  from public.evento_familia e
  where e.tipo = 'origem' and jsonb_typeof(e.dados -> 'utm') = 'object'
  union all
  select r.familia_id, 'campo do formulário', jsonb_object_agg(lower(r.campo), r.valor)
  from respostas r
  where lower(r.campo) in ('utm_source', 'utm_medium', 'utm_campaign', 'fbclid', 'gclid', 'gbraid', 'wbraid')
  group by r.familia_id
  union all
  select r.familia_id, 'endereço da página no formulário',
         jsonb_strip_nulls(jsonb_build_object(
           'utm_source',   substring(r.valor from '[?&]utm_source=([^&#[:space:]]+)'),
           'utm_medium',   substring(r.valor from '[?&]utm_medium=([^&#[:space:]]+)'),
           'utm_campaign', substring(r.valor from '[?&]utm_campaign=([^&#[:space:]]+)'),
           'fbclid',       substring(r.valor from '[?&]fbclid=([A-Za-z0-9_.-]+)'),
           'gclid',        substring(r.valor from '[?&]gclid=([A-Za-z0-9_.-]+)'),
           'gbraid',       substring(r.valor from '[?&]gbraid=([A-Za-z0-9_.-]+)'),
           'wbraid',       substring(r.valor from '[?&]wbraid=([A-Za-z0-9_.-]+)')))
  from respostas r
  where r.valor ~ '[?&](utm_source|fbclid|gclid|gbraid|wbraid)='
),
evidencia as (
  -- 1. código de canal gravado na família ou na conversa
  select a.id as familia_id, 1 as ordem, 'código de canal na família' as fonte, k.origem as origem_nova, k.codigo as detalhe
  from alvo a join privado.canal_captacao k on k.codigo = a.codigo_origem
  union all
  -- METAWPP é o canal que a 0116 dá à conversa de anúncio: em família "site" ele não vale (D-42, C-58)
  select a.id, 1, 'canal da conversa', k.origem, k.codigo
  from privado.conversa_origem o
  join public.conversa c on c.id = o.conversa_id
  join alvo a on a.id = coalesce(o.familia_id, c.familia_id)
  join privado.canal_captacao k on k.id = o.canal_id
  where k.codigo <> 'METAWPP' or a.origem = 'desconhecida'
  union all
  -- 2. UTM, pelo mesmo mapa que o formulário usa (parametro.site_lead.utm_origem)
  select g.familia_id, 2, g.fonte || ': UTM', privado.captacao_origem_por_utm(privado.captacao_utm(g.dados)),
         concat_ws(' / ', g.dados ->> 'utm_source', g.dados ->> 'utm_medium', g.dados ->> 'utm_campaign')
  from guardado g
  union all
  -- 3. identificador de clique, pelo mapa parametro.site_lead.clique_origem
  select g.familia_id, 3, g.fonte || ': identificador de clique', privado.captacao_origem_por_clique(privado.captacao_clique(g.dados)),
         (select string_agg(k, ', ') from jsonb_object_keys(privado.captacao_clique(g.dados)) k)
  from guardado g
),
escolhida as (
  -- uma linha por família: a evidência mais forte que aponta Meta Ads ou Google
  select distinct on (a.id) a.id as familia_id, a.origem as origem_atual, e.origem_nova, e.fonte, e.detalhe, a.criado_em
  from alvo a join evidencia e on e.familia_id = a.id
  where e.origem_nova in ('meta_ads', 'google')
  order by a.id, e.ordem
)
, mudou as (
  update public.familia f
     set origem = e.origem_nova
    from escolhida e
   where f.id = e.familia_id and f.origem in ('site', 'desconhecida') and f.mesclada_em_id is null
  returning f.id, e.origem_atual, e.origem_nova, e.fonte, e.detalhe
)
insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito)
select m.id, 'origem', 'Origem corrigida pela evidência guardada',
       jsonb_build_object('origem', m.origem_nova, 'origem_anterior', m.origem_atual, 'evidencia', m.fonte, 'detalhe', m.detalhe), false
from mudou m
returning familia_id, dados;
```

### (c) Desfazer a (b)

Devolve a origem anterior, só das famílias que a (b) mexeu e que ainda estão com a origem que ela pôs, e marca o desfazer na linha do tempo.

```sql
with volta as (
  update public.familia f
     set origem = (e.dados ->> 'origem_anterior')::public.origem_lead
    from public.evento_familia e
   where e.familia_id = f.id and e.tipo = 'origem' and e.titulo = 'Origem corrigida pela evidência guardada'
     and f.origem::text = e.dados ->> 'origem'
  returning f.id, e.dados ->> 'origem' as de, e.dados ->> 'origem_anterior' as para
)
insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito)
select v.id, 'origem', 'Origem corrigida desfeita', jsonb_build_object('origem', v.para, 'origem_anterior', v.de), false
from volta v
returning familia_id, dados;
```

## Testes

```bash
pnpm vitest run src/modules/isadora/anuncio.test.ts src/modules/isadora/webhook.test.ts \
  src/modules/captacao src/modules/crm/ficha src/modules/crm/pipeline src/lib/dados/campanha.test.ts --maxWorkers=2
pnpm typecheck && pnpm lint

# pgTAP local (sem Docker), só os arquivos tocados
export LC_ALL=en_US.UTF-8 PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(id -un) PGDATA=/tmp/kz-pg-r11c PGPORT=54363
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
PERL5LIB=~/.cpan/build/TAP-Parser-SourceHandler-pgTAP-3.37-0/blib/lib \
  ~/.cpan/build/TAP-Parser-SourceHandler-pgTAP-3.37-0/blib/script/pg_prove --psql-bin $PG_BIN/psql \
  --host 127.0.0.1 --port $PGPORT --dbname kraamzorg --username postgres \
  supabase/tests/000_harness.sql supabase/tests/116_origem_anuncio.sql supabase/tests/109_canais_captacao_tela.sql \
  supabase/tests/100_lead_site.sql supabase/tests/027_p47_marketing.sql supabase/tests/013_agente_parte1.sql supabase/tests/007_permissoes.sql
supabase/sem-docker/scripts/parar.sh
```

## Roteiro manual (homologação, depois da 0116)

1. Formulário do site: `curl` do R9 com `"pagina":"https://site.invalid/lp?fbclid=teste123"` e um telefone novo. Em Vendas, o cartão mostra a etiqueta **Meta Ads**; a linha do tempo mostra "Clique: Meta (fbclid)".
2. Anúncio real que abre o WhatsApp, de um número que ainda não tem origem: o cartão mostra **Meta Ads**, a ficha mostra a etiqueta com o título do anúncio, e Marketing conta a conversa no canal `METAWPP`.
3. Conferir em 390 px e no computador: cartão, painel de detalhes e cabeçalho da ficha.
