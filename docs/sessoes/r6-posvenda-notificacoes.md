# Sessão R6, frente F8 · Pós-venda, notificações, tour e desempenho

Branch `r6-posvenda-notificacoes`, a partir de `r6-ata-revisao2` (f0a940e, PRD v4.8). Revisão 2 da interface, reunião de 10/11/2026: ações 44, 45, 46, 47, 48 e 52 do plano de ação.

Migration `0078_posvenda_notificacoes.sql` **escrita, não aplicada** (depende de revisão humana do SQL). Teste de banco `supabase/tests/078_posvenda_notificacoes.sql` **escrito, não rodado** nesta sessão.

## O que foi feito, por ação

### Ação 44 · Configurações que apareciam travadas

Conferência no código: nenhum campo de Configurações fica travado para a diretoria. O que parecia travado tinha três causas, e agora cada uma diz o motivo na tela (PRD 20, item 8):

- **Papel sem permissão.** A coordenação só edita os termos de alerta. A tela agora diz quais seções são só da diretoria. Quem chega por um link de outra seção (`?aba=parametros`, por exemplo) vê o aviso "A seção X é editada só pela diretoria", em vez de cair calado em outra aba.
- **Parâmetro da equipe de implantação.** O aviso dos ajustes da Isadora passa a dizer que eles não aparecem na lista e não se editam ali, e que todos os outros se editam pelo lápis.
- **Texto já aprovado.** O texto aprovado nunca esteve travado, mas mudar tem efeito: ele volta para rascunho e para de ser enviado. O diálogo de edição avisa isso antes de salvar (e o equivalente para texto arquivado).

Arquivos: `src/app/(app)/configuracoes/page.tsx`, `src/modules/configuracoes/componentes/formulario-mensagem.tsx`, `secao-parametros.tsx`.

### Ação 45 · Balão do tour movível

- Alça no alto do cartão (a linha "Passo N de M", com o ícone de arrastar). Funciona com mouse e com toque (eventos de ponteiro com captura; `touch-action: none` só na alça, para o dedo mover o cartão e não a página).
- Com o foco na alça, as setas do teclado movem o cartão em vez de trocar de passo.
- O cartão nunca sai da parte visível da tela (margem de 16 px, respeita zoom).
- O deslocamento vale só para o passo em que foi feito: no passo seguinte o cartão volta ao lugar padrão. Vale para todos os papéis, inclusive o portal da enfermeira (o cartão é o mesmo).
- Sem parâmetro (PRD: "Ligado. Sem parâmetro.").

Arquivos: `src/modules/tour/cartao-tour.tsx` (`limitarDeslocamento` é a conta, pura e testada), `passos.ts` (textos `mover` e `moverTeclado`), `arrastar.test.tsx`.

### Ação 46 · Desligar notificações por área

- **Banco (0078).** `notificacao.area`; `parametro.notificacao_areas` (lista de áreas, cada uma com rótulo, marca de clínica e os começos de link que pertencem a ela); tabela `notificacao_preferencia` com RLS (cada pessoa lê e grava só as próprias linhas; sem linha = ligada).
- **Como o aviso ganha a área.** Um gatilho `before insert` em `notificacao` deriva a área pelo começo do link. Assim nenhuma das cerca de 45 origens de aviso das migrations anteriores precisou ser reescrita, e os avisos que as outras frentes criarem entram na regra sozinhos.
- **O que nunca se desliga.** A regra falha para o lado de "sempre avisa": fica sem área (e sem área não se desliga) todo aviso de prioridade máxima, todo aviso sem link, todo aviso cujo link é de área clínica (alertas, alertas clínicos, transferências, conversas, agente, pré-natal) e todo aviso cujo link não está em nenhuma área (a ficha da família, o Início). Marca de clínica mal escrita no parâmetro conta como clínica. O banco recusa `ativa = false` em área clínica, tanto pela função `api.definir_preferencia_notificacao` quanto por gravação direta na tabela (gatilho `guardar`). A tela não mostra o botão nessas áreas: mostra "Sempre ligada".
- **Onde a preferência vale.** Na central (`api.minhas_notificacoes`, que `central.ts` passou a usar: mesma RLS de antes, menos as áreas desligadas) e no despacho de push, WhatsApp interno e e-mail (`/api/interno/notificar` aceita `area` e pergunta ao banco por `public.notificacao_area_ligada`; só aviso de uma pessoa respeita a área, aviso a grupo ou papel sai sempre).
- **Tela.** `/mais/notificacoes`: lista das áreas com um interruptor por área. Entrada pela aba Mais (celular) e pela barra lateral, ao lado de "Fazer o tour" (computador).
- **Demonstração.** Mesma regra em memória (`preferencias.ts`), com as áreas espelhadas do valor que a 0078 grava.

Arquivos: `src/modules/mensageria/notificacoes/` (`preferencias.ts`, `central.ts`, `despachar.ts`, `tipos.ts`, `acoes.ts`, `componentes/preferencias-areas.tsx`, `areas.test.ts`), `src/app/(app)/mais/notificacoes/page.tsx`, `src/app/api/interno/notificar/route.ts`.

### Ação 47 · Pesquisa de satisfação enviada sozinha

Caminho (PRD 7.4, D-11 ajustada):

1. O pós-venda nasce como antes (0024, quando o registro do último dia entra). A tarefa humana `enviar_pesquisa` **continua nascendo**, como antes.
2. Um gatilho novo em `pos_venda` (`pedir_envio_pesquisa`), com `parametro.pesquisa_envio_automatico` ligado, pede o envio à rota interna do app por `privado.chamar_rota_automacao` (a base vem de `parametro.automacao_rota_interna`, o token do Vault). Se o pedido falhar (sem parâmetro, sem segredo, `pg_net` fora do ar), nada é desfeito: o registro do último dia fica gravado e a tarefa humana cuida do envio.
3. A rota `POST /api/interno/automacao/pesquisa` confere o token em tempo constante e recebe só o id do pós-venda. Telefone, texto, canal e freio vêm do banco. O link que vai para a família usa só `APP_BASE_URL`: quem chama a rota é o banco, por um endereço que pode ser interno. Sem `APP_BASE_URL` a rota responde 503 antes de preparar, a tentativa automática não é gasta e a tarefa humana segue aberta.
4. `public.pesquisa_envio_preparar` (só `service_role`): parâmetro ligado, pós-venda aguardando envio, **uma tentativa automática por pós-venda** (reserva em `automacao_execucao`, com a linha do pós-venda travada), texto `pesquisa_convite` com status `aprovado`, `privado.pode_executar` e `privado.pode_enviar_mensagem` no canal vigente (`whatsapp_canal_agente`: `uazapi` ou `cloud_api`, padrão `cloud_api`). Gera o link de uso único (só o sha256 fica no banco).
5. O adaptador de mensageria (`src/lib/messaging`) envia. O verificador que ele recebe chama `public.pesquisa_envio_liberado`, que reconsulta `pode_executar` e `pode_enviar_mensagem` naquele instante. No `cloud_api`, a janela de 24 horas e o modelo aprovado pela Meta vêm do preparo: fora da janela, sem modelo aprovado, nada sai.
6. `public.pesquisa_envio_registrar`. Enviado: anda o pipeline 4 para `pesquisa_enviada`, conclui a tarefa `enviar_pesquisa`, grava a mensagem na conversa **sem o link** e loga. Não enviado: invalida o link gerado, marca a execução como `falhou` com o motivo e deixa a tarefa aberta.

O link manual (`api.gerar_link_pesquisa`) e o novo link continuam como estavam. O tour do pós-venda foi atualizado: dizia que a pesquisa não sai sozinha.

Arquivos: `src/modules/operacao/ocorrencias/envio-pesquisa.ts` (orquestração, porta supabase e porta de demonstração), `src/app/api/interno/automacao/pesquisa/route.ts`, `.env.example` (`AUTOMACAO_INTERNO_TOKEN`).

### Ação 48 · Cartão com todas as respostas

- `api.respostas_pos_venda(id)`: coordenação e diretoria, AAL2, grava a leitura em `log_auditoria` antes de devolver.
- No cartão de cada pesquisa respondida, o botão "Ver todas as respostas" abre pergunta por pergunta: o texto da pergunta como a família leu, o rótulo da opção (nunca o valor interno), "Sim" ou "Não", "9 de 10". A resposta a uma pergunta que já saiu do formulário continua aparecendo, como "Pergunta que saiu do formulário". As respostas só vêm do servidor quando a pessoa pede.
- A enfermeira continua vendo só as próprias avaliações em "Minhas avaliações" (já existia, 0069). O sistema não encaminha nem avisa a enfermeira de cada resposta, como decidido.

Arquivos: `src/lib/dados/respostas-pesquisa.ts`, `tipos-ocorrencia.ts`, `supabase/ocorrencia.ts`, `demonstracao/ocorrencia.ts`, `src/modules/operacao/ocorrencias/acoes.ts`, `componentes/lista-pos-venda.tsx`.

### Ação 52 · Desempenho

- **Retorno imediato do toque em toda rota.** Ponto pulsando no item do menu (barra lateral e abas do celular) enquanto a tela de destino carrega (`useLinkStatus` do Next, componente `IndicadorDoLink`).
- **`loading.tsx` em 18 rotas de lista** que não tinham: 16 da equipe (alertas clínicos, auditoria, capacidade, configurações, copiloto, financeiro, início, marketing, médicos, painel, parceiros, portal da família, pós-venda, sessões, tarefas da equipe e notificações) e 2 do portal da enfermeira (minhas avaliações e treinamentos).
- **Consultas em paralelo em `/agente`.** A conversa pedida pela URL e os dados da aba (números do mês, limites) saíam em fila depois das listas; agora saem junto. Cada consulta continua falhando sozinha.
- **`/pipeline`.** Só a ordem: a lista de pessoas (visões Lista e Tabela) saía sozinha antes das outras duas consultas; agora as três saem juntas. Nada mais mudou no arquivo.

### Retomada de 16/11 · dois consertos na 0078, achados lendo o SQL contra as migrations antigas

- **O registro do envio seria recusado.** `privado.transicionar` só deixa o sistema (chamada sem usuário) fazer transição marcada como automática, e a 0006 criou `protocolo_ultimo_dia_concluido` para `pesquisa_enviada` como manual. Como estava, a pesquisa sairia para a família e o registro falharia em seguida: o pós-venda não andava, a tarefa ficava aberta e alguém mandaria a pesquisa de novo. A 0078 agora marca essa transição como automática (mesmo caminho da 0028). Para quem está logado nada muda.
- **Aviso de ocorrência podia ser desligado.** `/ocorrencias` estava na área Pós-venda. Ocorrência pode ser intercorrência, que o PRD 6.7 põe entre os avisos que nunca se desligam, e o link não diz o tipo. O começo `/ocorrencias` foi para a área clínica: todo aviso de ocorrência fica sempre ligado. A área Pós-venda ficou só com `/pos-venda`.
- Conferidas, uma a uma, as origens de aviso das migrations 0012 a 0063: alerta do checklist (`/alertas-clinicos`), pré-natal urgente (`/prenatal`, prioridade máxima), alertas da Isadora (prioridade máxima), transferências (o link é o endereço completo da ficha, fora de qualquer área) e 34 semanas (`/familias/...`, fora de qualquer área) ficam sem área, ou seja, nunca se desligam. Desligáveis ficam só avisos de rotina: financeiro, candidatura, capacidade, radar e escala, evolução no prazo.
- O pgTAP ganhou duas asserções (50 no total), ainda sem rodar.

## O que ficou de fora e por quê

- **`loading.tsx` em `/pipeline`, `/familias`, `/ocorrencias`, `/radar`, `/prenatal`, `/evolucoes`, `/cobrancas`, `/notas`, `/talentos`, `/manuais` e `/minhas-evolucoes`.** Essas rotas têm tela de detalhe embaixo. Um `loading.tsx` na pasta vale também para as filhas: o Next devolve 200 antes de resolver a página, e o detalhe que a pessoa não pode ver deixaria de responder 404 (o mesmo motivo já registrado em `carregando-portal.tsx` para a visita). O caminho para essas é mover a `page.tsx` da lista para um grupo de rota (`(lista)/page.tsx` + `(lista)/loading.tsx`), que não muda a URL. Não foi feito agora porque são arquivos de outras frentes, em edição ao mesmo tempo. Enquanto isso, elas têm o ponto pulsando no menu.
- **Otimização de banco e plano pago (resto da ação 52).** Sem medição em homologação não há índice a propor com segurança; nenhum índice especulativo entrou. Avaliar o plano pago do Supabase depende do Gabriel.
- **Lista dos avisos na tela.** A central ganhou o filtro por área, mas continua sem sino na casca: vários títulos de `notificacao` ainda são códigos internos (`handoff_aviso_reenviado`, `visita_reagendada`) e precisam de rótulo antes de ir para a tela.
- **Preferências no portal da enfermeira.** A tela fica na casca da equipe. Para a enfermeira, desligar "Operação" esconderia aviso de visita reagendada e de ficha pendente; fica para a confirmação da O-22.
- **Nova tentativa automática.** Se o envio não sai (fora da janela de horário, canal fora do ar), não há segunda tentativa automática: a tarefa humana é a reserva.

## Decisões

1. **A tarefa humana sempre nasce.** O PRD diz que, sem envio, "nasce a tarefa humana, como antes". Aqui ela nasce sempre e o envio que sai a conclui em seguida. É mais seguro: se o app estiver fora do ar ou o pedido se perder, ninguém fica sem tarefa. Por alguns segundos a tarefa existe mesmo quando o envio vai sair.
2. **Gatilho novo em vez de trocar função antiga.** `privado.iniciar_pos_conclusao` e `api.pos_vendas` não foram tocadas, para não colidir com outras frentes.
3. **Área pelo link, com falha para "sempre avisa".** Ver ação 46. A lista de áreas e de links é parâmetro; o piso que não depende do parâmetro é a prioridade máxima.
4. **`pesquisa_convite` não foi aprovado pela migration** (C-43). O texto está em rascunho no seed e em homologação, então o envio automático só passa a sair, em qualquer ambiente, quando a diretoria aprovar o `pesquisa_convite` em Configurações, Mensagens. Até lá vale a tarefa humana, como hoje. (O PRD 6.8 diz que o seed de homologação marca os textos como aprovados; para este texto isso não acontece, e esta sessão não mexeu no seed.)
5. **Canal do envio.** O da conversa da família com a Kraamzorg: `parametro.whatsapp_canal_agente` (0048).
6. **Nome da variável do token.** `AUTOMACAO_INTERNO_TOKEN`, que o `supabase/LIGAR.md` deixava para a sessão que criasse a rota.

## Arquivos compartilhados tocados (menor mudança, bloco próprio)

- `src/lib/db/cliente-servico.ts` e `cliente-servico.test.ts`: motivo novo `rotas_internas` e dois arquivos autorizados.
- `src/components/shell/navegacao-app.tsx` e `casca-app.tsx`: link "Notificações" na barra lateral, só para quem tem a aba Mais.
- `supabase/LIGAR.md`: o nome da variável do token das rotas internas.
- `src/components/ui/barra-lateral.tsx` e `abas-inferiores.tsx`: uma linha cada (`IndicadorDoLink`).
- `src/app/(app)/mais/page.tsx`: link "Notificações".
- `src/app/(app)/agente/page.tsx` e `src/app/(app)/pipeline/page.tsx`: só a ordem das consultas.
- `src/lib/dados/tipos-ocorrencia.ts`, `supabase/ocorrencia.ts`, `demonstracao/ocorrencia.ts`: o método `respostas` do repositório do pós-venda.
- `.env.example`: `AUTOMACAO_INTERNO_TOKEN`.
- `src/lib/db/types.ts`, `supabase/seed.sql`, `src/lib/navegacao/index.ts` e `PRD.md`: **não tocados**. As funções novas são chamadas por `rpcPendente`; depois de aplicar a 0078, rodar `pnpm db:types:local`.

## Pendências novas

Dependem do Gabriel:

- Revisar e aplicar a `0078_posvenda_notificacoes.sql` (depois das outras da R6, na ordem dos números). Rodar o pgTAP `078`.
- Para o envio automático sair de verdade: `AUTOMACAO_INTERNO_TOKEN` no servidor do app com o mesmo valor do segredo `automacao_interno_token` do Vault; `parametro.automacao_rota_interna` com o endereço real do app (`https://.../api/interno/automacao`); `APP_BASE_URL` com o endereço público (obrigatório: sem ele a rota não envia); `pg_net` ativo.
- `/api/interno/notificar` continua sem quem a chame do banco (já era assim antes desta sessão). Quando alguém ligar, mandar `area` no corpo.
- Base do worktree: o worktree nasceu de `d8bdaa2`, anterior à homologação. O merge do `r6-ata-revisao2` conflitou e foi resolvido com a árvore igual à do `r6-ata-revisao2`. Os cinco commits antigos já estavam lá com outra numeração, menos o `6610446` ("recorta de novo o símbolo da barra lateral"), que não está no `r6-ata-revisao2` e por isso não está nesta árvore.
- Mover as listas com detalhe para grupo de rota, depois da junção dos branches, para dar `loading.tsx` a `/pipeline` e `/familias`.
- Medir as telas lentas em homologação antes de decidir índice ou plano pago.
- A contadora não tem a aba Mais, então não abre `/mais/notificacoes` e não vê o link (ela só recebe aviso das notas).
- **Nenhuma tela foi aberta em navegador nesta sessão** (regra da rodada: sem `next dev`, sem Playwright). O celular (390 px) e o computador foram conferidos só pelo código e pelos testes de componente; o roteiro manual abaixo ainda precisa ser feito.
- O pgTAP `078` foi escrito sem rodar. As linhas de apoio dele (`conversa`, `pessoa`, `tarefa`, o `update` de `estado_sensivel` e de `agente_janela_envio`) não foram conferidas contra o banco: quem rodar pode precisar ajustar o preparo antes de olhar as asserções.

Dependem da cliente:

- [confirmar: Leonardo, O-22] a lista de áreas e quais links pertencem a cada uma (`notificacao_areas`).
- [confirmar: Leonardo e Edilaine, C-45] o gatilho do envio (hoje, o que já abre o pós-venda) e `pesquisa_envio_automatico` ligado.
- [confirmar: Leonardo, C-43] aprovar o texto `pesquisa_convite` em produção. Na API oficial, o modelo correspondente precisa estar aprovado pela Meta para sair fora da janela de 24 horas (T-12).
- [confirmar: Edilaine] se a enfermeira também desliga áreas no portal dela.

## Segurança (colinha dos 19 itens, o que esta sessão tocou)

- Controle de acesso e privilégio mínimo: RLS na tabela nova; `execute` revogado de `public` em toda função nova; as três funções do envio e `notificacao_area_ligada` só para `service_role`; `api.respostas_pos_venda` só coordenação e diretoria com AAL2.
- Validação de entrada: `zod` nas duas rotas e na ação; a rota do envio ignora telefone e texto do corpo.
- Segredos: token comparado em tempo constante; nada de segredo em código, teste ou migration; o token do link nunca fica em claro no banco nem na mensagem gravada.
- Logs: leitura das respostas e envio (ou falha) da pesquisa em `log_auditoria`, só com ids.
- Migrations e rollback: arquivo novo, idempotente, sem trocar função antiga. Para voltar atrás: `pesquisa_envio_automatico` = falso desliga o envio sem migration; remover o gatilho `definir_area` devolve a `notificacao` ao comportamento anterior.
- Dependem do Gabriel: MFA da conta administradora, backups, monitoramento, rate limit das rotas internas na borda e o `/security-review` antes de publicar. Nada foi publicado nesta sessão.

## Migrations

| Arquivo | O que faz |
| :-- | :-- |
| `0078_posvenda_notificacoes.sql` | Parâmetros `pesquisa_envio_automatico` e `notificacao_areas`. Coluna `notificacao.area` e gatilho `definir_area`. Tabela `notificacao_preferencia` com RLS, gatilho `guardar` (recusa desligar área clínica) e auditoria. Funções `api.minhas_preferencias_notificacao`, `api.definir_preferencia_notificacao`, `api.minhas_notificacoes`, `api.respostas_pos_venda`; `public.notificacao_area_ligada`, `public.pesquisa_envio_preparar`, `public.pesquisa_envio_liberado`, `public.pesquisa_envio_registrar` (só `service_role`); gatilho `pedir_envio_pesquisa` em `pos_venda`. Não troca nenhuma função de migration anterior. |

## Comandos para testar

```bash
pnpm typecheck && pnpm lint
pnpm vitest run src/modules/tour src/modules/mensageria src/modules/operacao/ocorrencias src/app/api/interno src/lib/db src/modules/configuracoes
pnpm test -- --maxWorkers=2
supabase/sem-docker/scripts/testar.sh     # roda o 078 com os demais (não rodado nesta sessão)
```

Roteiro manual (`pnpm dev:demo`), no celular (390 px) e no computador:

1. **Tour.** Fazer o tour, arrastar o cartão pela alça "Passo N de M" com o dedo e com o mouse. Avançar: o cartão volta ao lugar padrão.
2. **Notificações.** Mais, Notificações (ou a barra lateral). Desligar "Financeiro" e ligar de novo. A área clínica aparece como "Sempre ligada", sem botão.
3. **Pós-venda.** Numa pesquisa respondida, "Ver todas as respostas".
4. **Configurações.** Entrar como coordenação e abrir `/configuracoes?aba=parametros`: aparece o aviso de que a seção é da diretoria. Como diretoria, editar uma mensagem aprovada: o diálogo avisa que ela volta para rascunho.
5. **Navegação.** Tocar em qualquer item do menu: o ponto pulsa até a tela abrir.

Envio automático, com o banco (depois de aplicar a 0078): concluir o protocolo do último dia de um acompanhamento de teste com `pesquisa_convite` aprovado (Configurações, Mensagens, botão Aprovar) e a rota configurada. A pesquisa aparece em `/api/teste/cloud-api` (captura de homologação) ou sai pela UAZAPI, o pós-venda vai para "pesquisa enviada" e a tarefa de enviar fecha. Com a família em atenção, ou com o texto em rascunho, nada sai e a tarefa fica aberta.
