# Sessão contadora-log · Auditoria 2, item 51 e achado S-06

Branch `r5-contadora-log`, a partir de `r4-junto` (d3d3e22). Migration 0066 (dois arquivos), escrita e testada no Postgres local, **não aplicada** em hml.

## O que foi feito

### 1. Papel contadora (item 51)

- **Banco** (`0066a` e `0066b`):
  - valor `contadora` no enum `papel_usuario`;
  - `privado.perfil_exige_mfa()` passa a contar a contadora (MFA obrigatório em toda função `api`);
  - as políticas restritivas `exige_mfa_do_perfil` de `tarefa` e `notificacao` passam a contar a contadora (são as duas tabelas em que ela alcança linhas, as próprias; ver "Decisões");
  - as sete funções de nota fiscal da 0024 aceitam a contadora. Quem só tem esse papel recebe o tomador (quem paga) e o que a emissão pede, **sem nome nem id da família e sem id do contrato** (`privado.nota_so_contadora`). CPF e endereço do tomador continuam saindo nota a nota, com a leitura no log;
  - nenhuma política de tabela nova para ela.
- **App:**
  - `PAPEIS_COM_MFA` e `ROTULO_PAPEL` com a contadora; ela aparece no convite e em "Alterar papéis" (as duas telas leem `PAPEIS`);
  - navegação própria: abas e menu só com Início e Notas fiscais; o guia mora em `/notas/guia`. Qualquer outra rota volta para o Início (proxy);
  - Início da contadora (`InicioContadora`): frase de ajuda com link para o guia, "O que pede ação agora" (notas com erro, notas a emitir) e os quatro números por situação, cada um abrindo a lista filtrada;
  - lista e detalhe da nota sem a família: a linha mostra quem paga, e no detalhe "Ver a cobrança" e "Ver o contrato" dão lugar a "Guia de emissão";
  - guia de emissão (`src/app/(app)/notas/guia/page.tsx`): página fixa, seis passos com os nomes dos botões da tela da nota, mais a lista "Combinar com a contadora", marcada **[confirmar: contadora]**. Link no alto da tela de notas para todos que a abrem;
  - pessoa de demonstração "Perfil Teste Contadora" (sem MFA cadastrado, entra pelo cadastro do código);
  - tour: verbete do Início e das Notas para a contadora.

### 2. Registro de auditoria (S-06)

- **Banco:** `api.log_auditoria_consulta(desde, ate, usuario_id, acao, entidade, pagina, por_pagina)`, diretoria e AAL2. Período obrigatório, filtros exatos, até 200 por página (a tela usa 50). Devolve quando, quem (nome do perfil), ação, entidade, id da entidade, origem e **só os nomes dos campos** gravados, nunca os valores nem o ip; omite parâmetro restrito, como `api.log_auditoria` (0029). Grava a própria consulta (com os filtros) como `leitura` em `log_auditoria` antes de devolver. Índice novo em `log_auditoria (criado_em desc)`.
- **Tela** `/auditoria` ("Registro de auditoria", grupo Sistema, só diretoria): filtros De, Até, Pessoa, Ação e Dado (as opções vêm do próprio período), tabela Quando, Ação, Quem, Dado, Campos, e páginas anterior e próxima. Sem AAL2 a tela pede o código antes de consultar.

### 3. Testes

- pgTAP novo `066_contadora_log_auditoria.sql` (32 testes): MFA da contadora; **varredura de todas as funções de `api`** que `authenticated` executa, chamadas como contadora em AAL2: só as sete de nota passam da checagem de papel; notas sem família para ela e com família para o financeiro e para quem tem os dois papéis; o CPF lido fica no log com o nome dela; consulta do log só pela diretoria em AAL2, filtros, página, nenhuma chave além das permitidas, nenhum CPF, parâmetro restrito fora, cada consulta registrada.
- `007_permissoes.sql`: contadora na matriz tabela por papel em AAL1 e AAL2 (só a própria linha de `perfil`, `usuario_papel`, e de `tarefa` e `notificacao` em AAL2), e `api.log_auditoria_consulta` na lista de funções de `authenticated`.
- `004_estrutura_modelo.sql`: rótulos de `papel_usuario` com a contadora no fim. A contagem de enums não muda (é valor novo, não tipo novo).
- Vitest: `papeis.test.ts` agora lê a versão **mais nova** de `privado.perfil_exige_mfa()` em todas as migrations (antes lia só a 0007); navegação da contadora e do registro; contadora nas notas da demonstração; log da demonstração e `paginaLogDoBanco`; filtro da tela (`src/modules/auditoria/filtro.test.ts`).
- Playwright **escrito, não rodado** (a sessão principal roda junto): `tests/e2e/contadora-log.spec.ts`.

## Como aplicar em hml (SQL Editor do Supabase)

O SQL Editor roda cada colagem numa transação só, e o Postgres não deixa usar um valor de enum na mesma transação que o criou. Por isso são dois arquivos, nesta ordem, cada um numa colagem:

1. `0066a_contadora_papel.sql` (só o `alter type ... add value`, fora de transação);
2. `0066b_contadora_log_auditoria.sql` (tem `begin; ... commit;` próprio).

Os dois também estão em `~/Downloads/migrations-hml/`. Depois das outras da rodada (0064, 0065, 0067), a ordem entre elas não importa: a 0066 só troca as sete funções de nota, `perfil_exige_mfa` e as duas políticas de `tarefa` e `notificacao`. Se outra migration da rodada também der `create or replace` numa função de nota, quem aplicar por último vence; nenhuma das outras três mexe nelas, pelo que as sessões descreveram.

Atenção ao `supabase db push`: o CLI só reconhece arquivo `<número>_<nome>.sql`; `0066a_...` e `0066b_...` podem ser ignorados ou recusados por ele. Para hml, o caminho é o SQL Editor. Se um dia a pasta for aplicada pelo CLI, renomeie para dois números (por exemplo `0066_` e `00661_`) antes.

## Como testar

```bash
pnpm typecheck
npx vitest run --maxWorkers=1 src/lib/auth src/lib/navegacao src/modules/tour src/modules/financeiro/notas src/modules/auditoria src/lib/dados/demonstracao/log.test.ts
supabase/sem-docker/scripts/resetar.sh   # com as variáveis do sem-docker
pg_prove ... supabase/tests/004_estrutura_modelo.sql supabase/tests/007_permissoes.sql supabase/tests/066_contadora_log_auditoria.sql
pnpm e2e tests/e2e/contadora-log.spec.ts
```

Roteiro manual em hml, depois de aplicar:

1. Diretoria convida uma pessoa com o papel Contadora. Ela entra, cadastra o código do aplicativo e cai no Início com as notas.
2. Ela tenta abrir `/familias`, `/cobrancas`, `/financeiro`: volta para o Início.
3. Em Notas fiscais, as linhas mostram quem paga, sem a família. Abrir uma nota a emitir, "Ver os dados para emitir": CPF e endereço aparecem.
4. A diretoria abre Sistema, Registro de auditoria, filtra pela contadora e vê a leitura do CPF que ela fez, com o nome dos campos e sem valores. A própria consulta aparece numa nova consulta.

## Decisões

- **Contadora sem família.** O pedido diz "nada de família"; a nota precisa do tomador, não da família. Ficou o tomador e a referência da cobrança (o id da cobrança vai como referência externa da NFS-e), sem nome nem id da família e sem id do contrato.
- **Ela pode emitir, não só olhar.** Entra nas funções de emitir, registrar resultado, registrar à mão e abrir PDF ou XML, como o financeiro. Se ela deve só preparar e o financeiro emitir, é tirar quatro funções da lista.
- **Políticas de MFA.** As restritivas `exige_mfa_do_perfil` (0007) escrevem a lista de papéis por extenso. Refazer todas (perto de 60 tabelas, assistenciais inclusive) só para ela seria mexer em RLS de tabela assistencial sem necessidade: nenhuma política permissiva cita a contadora, então ela não vê linha nenhuma nelas. Refiz só `tarefa` e `notificacao`, onde ela vê as próprias. Registrado no ADR 0002, seção 9: quem der a ela acesso a outra tabela põe `contadora` na restritiva também.
- **"Registro de auditoria" e não "log".** O teste do tour proíbe "log" em texto para a equipe. A rota é `/auditoria`.
- **Valores fora da tela.** O log guarda "[oculto]" e HMAC nas colunas sensíveis, mas as demais colunas têm valor em claro (por exemplo estágios e ids). A tela não mostra valor nenhum, só o nome dos campos, para não virar cópia do cadastro.
- **Sem exportar CSV.** Era opcional; tiraria o log do sistema como arquivo. Fica para quando alguém pedir.
- **Período obrigatório** (padrão: últimos 7 dias), com índice em `criado_em`, para a consulta não varrer o log inteiro a cada página.

## O que ficou de fora

- Dados reais da contadora (estão num documento da Kraamzorg; não entram no repositório) e o texto final do guia: [confirmar: contadora], PRD 22.4 O-19.
- Login da InfinitePay (Leonardo) continua travando a emissão automática; o guia cobre a emissão à mão.
- Exportação CSV do log.

## Pendências novas

- PRD 22.4 **O-19**: guia de emissão e acesso da contadora a confirmar com o Leonardo e a contadora.
- Observação: num banco local que ficou de pé alguns minutos apareceram sete tarefas `sessao_sem_agenda` do papel comercial, e o 007 (inclusive a versão de antes desta sessão) falhou em "comercial vê só a própria tarefa". Com o banco recém-resetado elas não existem e o 007 passa. Vale olhar se alguma rotina local cria essas tarefas sozinha.
- Supabase CLI e nomes `0066a`/`0066b` (acima).

## Verificação desta sessão

Máquina carregada, verificação leve combinada: `pnpm typecheck` limpo; ESLint e Prettier dos arquivos mexidos limpos (menos `demonstracao/index.ts`, que já estava fora do Prettier antes e não foi reformatado inteiro); Vitest dos módulos mexidos e dos que leem papéis e usuários de demonstração; pgTAP completo uma vez no fim, com banco recém-resetado: 51 arquivos, 5345 testes, todos passando (016 incluído). Playwright não rodado.
