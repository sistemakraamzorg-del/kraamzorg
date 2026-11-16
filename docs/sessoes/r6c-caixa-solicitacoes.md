# Sessão R6c · Caixa de solicitações do suporte (ação 59)

Branch `r6c-caixa-solicitacoes`, a partir de `r6-ata-revisao2` (ae082d5, "R6: fecha a junção das oito frentes com o pgTAP verde"). Revisão 2 da interface, reunião de 10/11/2026: ação 59 do plano de ação e capítulo 22.1 da ata (suporte pós-homologação).

A reunião desenhou o suporte dos primeiros 30 dias de homologação com um grupo exclusivo do sistema e uma caixa de solicitações com estado, para que cada pedido tenha situação conhecida pelos dois lados. Esta sessão constrói essa caixa dentro do sistema.

Migration `0089_caixa_solicitacoes.sql` **escrita, aplicada só no banco local de teste (porta 54366), não aplicada em homologação**. Teste de banco `supabase/tests/089_caixa_solicitacoes.sql`, rodado e verde no banco local.

## O que foi feito

- **Banco (0089).** Tabelas `solicitacao_suporte` (título, descrição, tela de origem opcional, prioridade, estado, quem abriu, quem respondeu por último, data de resolução) e `solicitacao_suporte_comentario` (histórico: comentário ou mudança de estado). Enums `estado_solicitacao_suporte` (aberta, aguardando, resolvida) e `prioridade_solicitacao_suporte` (baixa, normal, alta).
- **RLS.** Diretoria e coordenação leem todas; os demais papéis leem só as que abriram. O histórico segue a solicitação. Papel com MFA só lê em AAL2 (mesma política restritiva das outras tabelas). Ninguém grava pela tabela: nenhum `grant` de escrita, nem para `service_role`.
- **Funções de api**, todas começando por `privado.autorizar`: `api.solicitacoes_suporte` (lista com contagem por estado e limites), `api.solicitacao_suporte` (uma com o histórico e o que a pessoa pode fazer), `api.abrir_solicitacao_suporte`, `api.comentar_solicitacao_suporte`, `api.mudar_estado_solicitacao_suporte`. Os nomes de quem abriu e respondeu saem por função, porque quem abre não lê o perfil dos colegas.
- **Auditoria.** Gatilho `privado.auditar` nas duas tabelas. Título, descrição e texto do comentário entram no log como "[oculto]" mais HMAC (podem trazer nome por engano). O texto passa por `privado.mascarar_documentos` (CPF e cartão). A tela pede que ninguém escreva nome de família nem dado de saúde.
- **Histórico fixo.** Gatilho recusa editar e apagar comentário, e trocar quem abriu ou a data.
- **Aviso interno** em `public.notificacao`, para o outro lado de quem agiu: abrir avisa a diretoria; comentar ou mudar o estado avisa quem abriu; se quem abriu agiu, avisa a pessoa da diretoria que respondeu por último (ou toda a diretoria, se ninguém respondeu). Só a diretoria conta como resposta do suporte: o comentário da coordenação não troca o destino dos avisos seguintes. O aviso nunca leva título nem texto da solicitação. O link `/mais/solicitacoes/<id>` não pertence a nenhuma área de `notificacao_areas`, então o aviso nunca se desliga (não mexi no parâmetro da outra frente).
- **Parâmetro `solicitacoes_suporte`.** Limites de tamanho (título, descrição, comentário, caminho da tela, itens da lista), canais e o texto dos três avisos. Nada disso está no código das funções; a diretoria edita em Configurações. Parâmetro ausente ou incompleto recusa a operação inteira (nada é gravado pela metade).
- **Tela.** Mais, "Solicitações" (rota `/mais/solicitacoes`, grupo Sistema da barra lateral e do Mais): lista com filtro por estado e contagem, "Nova solicitação" (`/nova`), detalhe com histórico, comentário, mudança de estado (diretoria) e "Reabrir" (quem abriu). 390 px e computador, mesmos componentes das outras telas. Sem anexo de arquivo.
- **Demonstração.** Mesma regra em memória (`demonstracao.ts` usa as funções de `regras.ts` e o parâmetro da loja), com três exemplos fictícios (um por estado) e os avisos indo para a central de demonstração. Parâmetro espelhado em `parametros.json`.
- **Tour.** Verbete novo da rota `solicitacoes`, com texto próprio da coordenação e da diretoria; entra no tour de quem usa a caixa.
- **PRD** (commit "R6c: PRD", marcação `[v4.8, R6c]`): 6.7 (as duas tabelas), capítulo 12 (parágrafo da caixa), capítulo 13 (regra de acesso), linha 15 da tabela da v4.8 e a pendência **T-21** no 22.1.

## Decisões que a ata não fechou (padrão conservador, T-21, para confirmar)

| Ponto | O que o sistema faz hoje |
| :-- | :-- |
| Quem muda o estado | Só a diretoria (a Drop atende como diretoria). Coordenação lê todas e comenta, sem mudar o estado. |
| Quem abriu | Comenta e, se estava resolvida, reabre. Não encerra a própria. |
| Sentido de "aguardando" | A vez de quem abriu responder (o suporte pediu um retorno). Nenhuma mudança automática de estado: nem comentar tira do "aguardando". |
| Quem abre | Todos os papéis da equipe, enfermeira e contadora inclusive (o pedido era "os outros papéis da equipe"). A enfermeira chega pelo item "Pedir ajuda ao suporte" do Perfil (rota em `ocultas`); a contadora ganhou a aba Mais, que só tem Notificações e Solicitações. |
| Prioridade | Baixa, normal ou alta, escolhida por quem abre. |
| Prazo de resposta | Nenhum. Sem alarme por tempo parado. |
| Anexo | Nenhum, como pedido. |
| Aviso | Só no sino do app (canal `app`), sem título nem texto. Push, WhatsApp interno e e-mail dependem de a rota de despacho ser chamada por algum fluxo (hoje nenhum chama, ver 0078). |

## Arquivos compartilhados mexidos, cada um em bloco próprio

`PRD.md`, `supabase/tests/003`, `004`, `007` e `025` (contagem de enums públicos), `docs/adr/0002-permissoes.md`, `src/lib/navegacao/index.ts` (rota e item do grupo Sistema dos cinco papéis), `src/lib/navegacao/navegacao.test.ts`, `src/components/shell/icones-navegacao.tsx` (ícone), `src/modules/tour/passos.ts` e `montar.test.ts`, `src/lib/dados/demonstracao/parametros.json`.

Não tocados: `src/lib/db/types.ts` (as funções entram por `rpcPendente`; depois de aplicar a 0089, rodar `pnpm db:types:local` e trocar as chamadas por `cliente.schema("api").rpc(...)` tipado), `supabase/seed.sql` (a demonstração mora na camada em memória), `mais/page.tsx` e `navegacao-app.tsx` (o item entra pelo registro de navegação), `notificacao_areas`.

## Comandos para testar

```bash
pnpm vitest run src/modules/suporte src/lib/navegacao src/modules/tour
pnpm typecheck && pnpm lint

# banco local sem Docker (porta própria)
export PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(whoami) PGDATA=/tmp/kz-pg-54366 PGPORT=54366 LC_ALL=C
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
# pg_prove com supabase/tests/000_harness.sql seguido de 003, 004, 005, 007 e 089
supabase/sem-docker/scripts/parar.sh
```

Para ver na demonstração: entrar como diretoria (muda estado), como coordenação (lê todas, comenta) e como comercial (lê só a própria, reabre a resolvida).

## Pendências

- Aplicar a 0089 em homologação depois da revisão humana do SQL; rodar `pnpm db:types:local`.
- Confirmar o T-21 com Leonardo, Edilaine e a Drop (quem muda o estado, sentido de "aguardando", prazo, enfermeira e contadora, anexo).
- Confirmar com a Edilaine se a contadora aceita a aba Mais (Auditoria 2 item 51 pedia só Início e Notas) e ver a tela da caixa na casca do app aberta pela enfermeira (sem `next dev`, só conferida por leitura e teste).
- A demonstração não mascara CPF e cartão no texto (o banco mascara): só exemplos fictícios.
- O ID T-21 pode colidir com outra frente em paralelo: renumerar na junção, se for o caso.

## Revisão do código (achados e correções)

- **Enfermeira e contadora fora da caixa (importante, procedia).** As cinco funções de api, `PAPEIS_DA_CAIXA`, a navegação, o tour e os testes agora incluem os dois papéis. A RLS já deixava cada um ler as próprias (e já exigia AAL2 dos dois). Entrada: Perfil da enfermeira ganhou "Pedir ajuda ao suporte"; a contadora ganhou a aba Mais (`gruposDoMais` leva ao grupo Sistema). Verbete do tour com `ondeFica` próprio dos dois. PRD (commit "R6c: PRD"), ADR 0002 e T-21 ajustados, com [confirmar].
- **Reabrir sem botão (menor, procedia).** A frase "Para comentar, reabra" só aparece para quem pode reabrir; a diretoria lê "mude o estado para aberta" e os demais "só quem abriu ou a diretoria pode reabrir".
- **Mudar para o mesmo estado (menor, procedia).** A ação devolve `aviso` ("a solicitação já está neste estado, então nada foi registrado") e não limpa o campo. Quando grava, mostra "Pronto, registramos." e limpa só o comentário (o seletor segue no estado novo); o comentário também mostra a confirmação.
- **Lista cortada em lista_max sem aviso (menor, procedia).** `api.solicitacoes_suporte` devolve `truncada`; a tela mostra uma nota e a demonstração corta no mesmo limite do parâmetro.
- **Teste 066 (contadora).** A lista de funções que a contadora passa da checagem de papel ganhou as cinco da caixa.

Testes: pgTAP 089 com 95 asserções (enfermeira e contadora abrem e leem só as próprias, recusa em AAL1, `truncada`), suíte pgTAP inteira (64 arquivos, 6036 asserções) verde no banco local 54366; vitest da frente e suíte inteira verdes. Migration 0089 continua só no banco local.

