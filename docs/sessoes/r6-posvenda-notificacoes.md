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
- **Onde a preferência vale (revisão de 16/11).** Na lista "Avisos recentes" da própria tela `/mais/notificacoes`, que é a central: `central.ts` lê `notificacao` direto (RLS da 0007, como antes da R6) e tira no filtro da consulta as áreas que a pessoa desligou. É o único caminho de entrega que existe hoje: todo aviso do banco nasce só com o canal "app". O despacho de push, WhatsApp interno e e-mail (`/api/interno/notificar`) também respeita a área, mas **nenhum fluxo chama essa rota**, então por esses três canais nada sai hoje, com ou sem preferência.
- **Tela.** `/mais/notificacoes`: os interruptores por área e, embaixo, os 50 avisos mais recentes que a pessoa pode ler (título, data e "Abrir"). Desligar uma área tira os avisos dela da lista na hora. Título que ainda é código interno (`visita_reagendada`, `handoff_aviso_reenviado`) aparece como "Aviso do sistema". O corpo do aviso não aparece (pode trazer detalhe de saúde). Entrada pela aba Mais (celular) e pela barra lateral (computador).
- **Piso clínico fora do parâmetro (revisão de 16/11).** A chave `clinico` e os começos de link clínicos (`/alertas`, `/alertas-clinicos`, `/transferencias`, `/conversas`, `/agente`, `/prenatal`, `/ocorrencias` e `/familias`, a ficha, para onde apontam os avisos de saúde e de freio que não são de prioridade máxima) são fixos em `privado.notificacao_regras`. A diretoria continua editando `notificacao_areas` em Configurações (rótulos, áreas comuns e os links delas), mas tirar a marca de clínica ou mover um link clínico para outra área não muda nada. Mesmo caminho da 0029, que fixa em função as chaves que a tela não pode mexer.
- **Demonstração.** Mesma regra em memória (`preferencias.ts`), com as áreas espelhadas do valor que a 0078 grava, e cinco avisos fictícios (um por área) para a lista mostrar o efeito.

Arquivos: `src/modules/mensageria/notificacoes/` (`preferencias.ts`, `central.ts`, `despachar.ts`, `tipos.ts`, `acoes.ts`, `componentes/preferencias-areas.tsx`, `areas.test.ts`), `src/app/(app)/mais/notificacoes/page.tsx`, `src/app/api/interno/notificar/route.ts`.

### Ação 47 · Pesquisa de satisfação enviada sozinha

Caminho (PRD 7.4, D-11 ajustada):

1. O pós-venda nasce como antes (0024, quando o registro do último dia entra). A tarefa humana `enviar_pesquisa` **continua nascendo**, como antes.
2. Um gatilho novo em `pos_venda` (`pedir_envio_pesquisa`), com `parametro.pesquisa_envio_automatico` ligado, pede o envio à rota interna do app por `privado.chamar_rota_automacao` (a base vem de `parametro.automacao_rota_interna`, o token do Vault). Se o pedido falhar (sem parâmetro, sem segredo, `pg_net` fora do ar), nada é desfeito: o registro do último dia fica gravado e a tarefa humana cuida do envio.
3. A rota `POST /api/interno/automacao/pesquisa` confere o token em tempo constante e recebe só o id do pós-venda. Telefone, texto, canal e freio vêm do banco. O link que vai para a família usa só `APP_BASE_URL`: quem chama a rota é o banco, por um endereço que pode ser interno. Sem `APP_BASE_URL` a rota responde 503 antes de preparar, a tentativa automática não é gasta e a tarefa humana segue aberta.
4. `public.pesquisa_envio_preparar` (só `service_role`): parâmetro ligado, pós-venda aguardando envio, **uma tentativa automática por pós-venda** (reserva em `automacao_execucao`, com a linha do pós-venda travada e `agendada_para` no infinito até o registro, para o motor de automações de 5 em 5 minutos não fechar a reserva no meio do envio), texto `pesquisa_convite` com status `aprovado`, `privado.pode_executar` e `privado.pode_enviar_mensagem` no canal vigente (`whatsapp_canal_agente`: `uazapi` ou `cloud_api`, padrão `cloud_api`). Gera o link de uso único (só o sha256 fica no banco).
5. O adaptador de mensageria (`src/lib/messaging`) envia. O verificador que ele recebe chama `public.pesquisa_envio_liberado`, que reconsulta `pode_executar` e `pode_enviar_mensagem` naquele instante. No `cloud_api`, a janela de 24 horas e o modelo aprovado pela Meta vêm do preparo: fora da janela, sem modelo aprovado, nada sai.
6. `public.pesquisa_envio_registrar`. Enviado: anda o pipeline 4 para `pesquisa_enviada`, conclui a tarefa `enviar_pesquisa`, grava a mensagem na conversa **sem o link** e loga. Não enviado: invalida o link gerado, marca a execução como `falhou` com o motivo e deixa a tarefa aberta. **Captura de homologação não é envio**: quando o `cloud_api` está sem credencial e só captura a mensagem, o registro é "não enviado" (motivo `capturado`) e a tarefa humana segue aberta. Se a mensagem sair e o banco recusar o registro, a rota responde `enviado: true, motivo: registro_recusado`, em vez de um resultado limpo (quem chama a rota é o `pg_net`, e hoje ninguém lê essa resposta: serve para o log do servidor e para quem for monitorar).
7. **Só com o banco real.** Na demonstração os pós-vendas são fixos e nenhum evento abre um, então o envio automático nunca dispara ali: a porta de demonstração existe para os testes. Para mostrar a ação 47 à cliente é preciso homologação com Supabase e um canal com credencial.

O link manual (`api.gerar_link_pesquisa`) e o novo link continuam como estavam. O tour do pós-venda foi atualizado: dizia que a pesquisa não sai sozinha.

Arquivos: `src/modules/operacao/ocorrencias/envio-pesquisa.ts` (orquestração, porta supabase e porta de demonstração), `src/app/api/interno/automacao/pesquisa/route.ts`, `.env.example` (`AUTOMACAO_INTERNO_TOKEN`).

### Ação 48 · Cartão com todas as respostas

- `api.respostas_pos_venda(id)`: coordenação e diretoria, AAL2, grava a leitura em `log_auditoria` antes de devolver.
- No cartão de cada pesquisa respondida, o botão "Ver todas as respostas" abre pergunta por pergunta: o texto da pergunta como a família leu, o rótulo da opção (nunca o valor interno), "Sim" ou "Não", "9 de 10". A resposta a uma pergunta que já saiu do formulário continua aparecendo, como "Pergunta que saiu do formulário". As respostas só vêm do servidor quando a pessoa pede.
- Pesquisa respondida sem nenhuma resposta escrita continua mostrando as enfermeiras que a família indicou (antes o bloco sumia junto).
- A enfermeira continua vendo só as próprias avaliações em "Minhas avaliações" (já existia, 0069). O sistema não encaminha nem avisa a enfermeira de cada resposta, como decidido.

Arquivos: `src/lib/dados/respostas-pesquisa.ts`, `tipos-ocorrencia.ts`, `supabase/ocorrencia.ts`, `demonstracao/ocorrencia.ts`, `src/modules/operacao/ocorrencias/acoes.ts`, `componentes/lista-pos-venda.tsx`.

### Ação 52 · Desempenho

- **Retorno imediato do toque em toda rota.** Ponto pulsando no item do menu (barra lateral e abas do celular) enquanto a tela de destino carrega (`useLinkStatus` do Next, componente `IndicadorDoLink`).
- **`loading.tsx` nas 11 listas que têm tela de detalhe (revisão de 16/11).** `/pipeline`, `/familias`, `/ocorrencias`, `/radar`, `/prenatal`, `/evolucoes`, `/cobrancas`, `/notas`, `/talentos`, `/manuais` e `/minhas-evolucoes`: a `page.tsx` da lista foi para um grupo de rota `(lista)/`, com o `loading.tsx` ao lado. A URL não muda e o esqueleto vale só para a lista: as telas de detalhe continuam respondendo 404 de verdade (guia do Next, "Opting for loading skeletons on a specific route"). O conteúdo das páginas não mudou, só o caminho do arquivo.
- **`loading.tsx` em 18 rotas de lista** que não tinham: 16 da equipe (alertas clínicos, auditoria, capacidade, configurações, copiloto, financeiro, início, marketing, médicos, painel, parceiros, portal da família, pós-venda, sessões, tarefas da equipe e notificações) e 2 do portal da enfermeira (minhas avaliações e treinamentos).
- **Consultas em paralelo em `/agente`.** A conversa pedida pela URL e os dados da aba (números do mês, limites) saíam em fila depois das listas; agora saem junto. Cada consulta continua falhando sozinha.
- **`/pipeline`.** Só a ordem: a lista de pessoas (visões Lista e Tabela) saía sozinha antes das outras duas consultas; agora as três saem juntas. Nada mais mudou no arquivo.

### Retomada de 16/11 · dois consertos na 0078, achados lendo o SQL contra as migrations antigas

- **O registro do envio seria recusado.** `privado.transicionar` só deixa o sistema (chamada sem usuário) fazer transição marcada como automática, e a 0006 criou `protocolo_ultimo_dia_concluido` para `pesquisa_enviada` como manual. Como estava, a pesquisa sairia para a família e o registro falharia em seguida: o pós-venda não andava, a tarefa ficava aberta e alguém mandaria a pesquisa de novo. A 0078 agora marca essa transição como automática (mesmo caminho da 0028). Para quem está logado nada muda.
- **Aviso de ocorrência podia ser desligado.** `/ocorrencias` estava na área Pós-venda. Ocorrência pode ser intercorrência, que o PRD 6.7 põe entre os avisos que nunca se desligam, e o link não diz o tipo. O começo `/ocorrencias` foi para a área clínica: todo aviso de ocorrência fica sempre ligado. A área Pós-venda ficou só com `/pos-venda`.
- Conferidas, uma a uma, as origens de aviso das migrations 0012 a 0063: alerta do checklist (`/alertas-clinicos`), pré-natal urgente (`/prenatal`, prioridade máxima), alertas da Isadora (prioridade máxima), transferências (o link é o endereço completo da ficha, fora de qualquer área) e 34 semanas (`/familias/...`, fora de qualquer área) ficam sem área, ou seja, nunca se desligam. Desligáveis ficam só avisos de rotina: financeiro, candidatura, capacidade, radar e escala, evolução no prazo.
- O pgTAP ganhou duas asserções (50 no total), ainda sem rodar.

### Revisão de 16/11 · achados do revisor

Corrigidos (causa, não sintoma):

1. **Corrida com o motor de automações.** A reserva do envio nascia `agendada` com data de agora, e o motor (`privado.processar_automacoes`, a cada 5 minutos) marca como executada toda execução vencida de automação que não é do agente. Entre o preparo e o registro há um envio HTTP: o motor podia fechar a reserva e o registro era recusado depois de a mensagem sair. Agora o preparo põe `agendada_para = 'infinity'` (o motor só pega data vencida) e o registro devolve a data real. O `freio_reavaliar` continua abortando pela família. Se a rota cair entre preparar e registrar, a reserva fica `agendada` no infinito, o link gerado fica gravado sem ter ido a ninguém e a tarefa humana segue aberta (gerar o link à mão troca o token).
2. **Captura contada como envio.** Ver ação 47.
3. **`api.minhas_notificacoes` como security invoker.** Saiu da migration (com um `drop function if exists`, caso alguém tenha colado a versão anterior). A central voltou ao select direto com a RLS da 0007.
4. **Testes de catálogo.** `notificacao_preferencia` ganhou `criado_por` (coluna padrão do PRD 5.2, com o índice que o teste 004 exige em toda chave estrangeira), preenchida por `api.definir_preferencia_notificacao`. Teste 004: 39 vira 40 tabelas. Teste 007: linha da tabela na matriz e as três funções novas de `api` na lista exata. ADR 0002: linha da tabela e parágrafo das funções da 0078.
5. **Preferência sem efeito.** Ver ação 46 (lista de avisos na tela).
6. **Piso clínico no parâmetro.** Ver ação 46.
7. Menores: enfermeiras indicadas fora da condição de lista vazia; a validade do link na demonstração lê `PARAMETROS_PESQUISA` em vez de 30 escrito no código; o tour diz que fora do horário de envio vale a tarefa.

Não mudou, e por quê:

- **Nova tentativa quando o envio cai fora da janela de horário** (achado menor). Continua uma tentativa só. Tentar de novo na abertura da janela pede um job novo de `pg_cron` e um limite de idade do pós-venda (parâmetro novo), sem como testar nesta rodada. O tour agora avisa que fora do horário fica a tarefa. Pendência registrada abaixo.
- **Chamar o envio automático na demonstração** (achado menor). Não há evento na demonstração que abra um pós-venda; criar um só para isso seria inventar fluxo. Ficou documentado que a ação 47 só vale com o banco real.

## O que ficou de fora e por quê

- **Otimização de banco e plano pago (resto da ação 52).** Sem medição em homologação não há índice a propor com segurança; nenhum índice especulativo entrou. Avaliar o plano pago do Supabase depende do Gabriel.
- **Push, WhatsApp interno e e-mail por pessoa.** A rota `/api/interno/notificar` respeita a área, mas ninguém a chama (nem o banco, nem o n8n), e já era assim antes da R6. Ligar o banco a ela é comportamento novo de entrega para cerca de 45 origens de aviso; não entrou nesta rodada. A ação 46 vale hoje para os avisos do app (a lista da tela).
- **Sino no cabeçalho.** A lista de avisos mora só em `/mais/notificacoes`. Sem contador de não lidos e sem marcar como lido na tela (`marcarNotificacaoLida` existe, sem botão).
- **Rótulo dos avisos com título em código.** Aparecem como "Aviso do sistema" até a origem (migrations 0012 a 0060) gravar um texto de verdade.
- **Preferências no portal da enfermeira.** A tela fica na casca da equipe. Para a enfermeira, desligar "Operação" esconderia aviso de visita reagendada e de ficha pendente; fica para a confirmação da O-22.
- **Nova tentativa automática.** Se o envio não sai (fora da janela de horário, canal fora do ar, captura de homologação), não há segunda tentativa automática: a tarefa humana é a reserva.

## Decisões

1. **A tarefa humana sempre nasce.** O PRD diz que, sem envio, "nasce a tarefa humana, como antes". Aqui ela nasce sempre e o envio que sai a conclui em seguida. É mais seguro: se o app estiver fora do ar ou o pedido se perder, ninguém fica sem tarefa. Por alguns segundos a tarefa existe mesmo quando o envio vai sair.
2. **Gatilho novo em vez de trocar função antiga.** `privado.iniciar_pos_conclusao` e `api.pos_vendas` não foram tocadas, para não colidir com outras frentes.
3. **Área pelo link, com falha para "sempre avisa".** Ver ação 46. A lista de áreas comuns e de links é parâmetro; o piso que não depende do parâmetro é a prioridade máxima, a chave `clinico` e os começos de link clínicos, fixos em `privado.notificacao_regras`. É uma lista dentro de função, de propósito: regra de segurança clínica não pode ser desligada por edição de JSON na tela. Link clínico novo entra por migration.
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
- `/api/interno/notificar` continua sem quem a chame do banco (já era assim antes desta sessão). Quando alguém ligar, mandar `area` no corpo. Até lá, push, WhatsApp interno e e-mail por pessoa não saem.
- **Testes 004 e 007 e ADR 0002 mexidos por esta frente** (contagem 39 para 40, matriz, lista de funções). As outras frentes da R6 que criarem tabela pública ou função de `api` mexem nas mesmas linhas: na junção dos branches, somar as contagens e unir as listas, não escolher um lado.
- **11 `page.tsx` de lista mudaram de pasta** (`<rota>/page.tsx` para `<rota>/(lista)/page.tsx`), sem mudar o conteúdo. O git segue a mudança de nome no merge, mas quem editou essas páginas em outra frente deve conferir que a edição caiu no arquivo novo e que não sobrou uma `page.tsx` antiga ao lado (duas páginas para a mesma URL quebram o build).
- **Envio fora da janela de horário.** Registro do último dia feito depois do fim de `agente_janela_envio` não gera envio automático nem nova tentativa: fica a tarefa humana. Se a cliente quiser que saia sozinho na manhã seguinte, é um job novo.
- **PRD 6.8** descreve `notificacao_areas` como a lista das áreas "com a marca de clínica". Com o piso fixo no banco, a marca do parâmetro virou reforço, não a regra. Vale ajustar a frase do PRD num commit próprio.
- Base do worktree: o worktree nasceu de `d8bdaa2`, anterior à homologação. O merge do `r6-ata-revisao2` conflitou e foi resolvido com a árvore igual à do `r6-ata-revisao2`. Os cinco commits antigos já estavam lá com outra numeração, menos o `6610446` ("recorta de novo o símbolo da barra lateral"), que não está no `r6-ata-revisao2` e por isso não está nesta árvore.
- Medir as telas lentas em homologação antes de decidir índice ou plano pago.
- A contadora não tem a aba Mais, então não abre `/mais/notificacoes` e não vê o link (ela só recebe aviso das notas).
- **Nenhuma tela foi aberta em navegador nesta sessão** (regra da rodada: sem `next dev`, sem Playwright). O celular (390 px) e o computador foram conferidos só pelo código e pelos testes de componente; o roteiro manual abaixo ainda precisa ser feito.
- O pgTAP `078` (58 asserções) foi escrito sem rodar, e os ajustes no `004` e no `007` também. O caso novo que roda `privado.processar_automacoes()` no meio do envio depende do que o motor materializa com os dados do teste. As linhas de apoio dele (`conversa`, `pessoa`, `tarefa`, o `update` de `estado_sensivel` e de `agente_janela_envio`) não foram conferidas contra o banco: quem rodar pode precisar ajustar o preparo antes de olhar as asserções.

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
| `0078_posvenda_notificacoes.sql` | Parâmetros `pesquisa_envio_automatico` e `notificacao_areas`. Coluna `notificacao.area` e gatilho `definir_area`. Piso clínico fixo em `privado.notificacao_regras`. Tabela `notificacao_preferencia` (colunas padrão, com `criado_por`) com RLS, gatilho `guardar` (recusa desligar área clínica) e auditoria. Marca como automática a transição do pipeline 4 para `pesquisa_enviada`. Funções `api.minhas_preferencias_notificacao`, `api.definir_preferencia_notificacao`, `api.respostas_pos_venda`; `public.notificacao_area_ligada`, `public.pesquisa_envio_preparar`, `public.pesquisa_envio_liberado`, `public.pesquisa_envio_registrar` (só `service_role`); gatilho `pedir_envio_pesquisa` em `pos_venda`. Não troca nenhuma função de migration anterior. |

## Comandos para testar

```bash
pnpm typecheck && pnpm lint
pnpm vitest run src/modules/tour src/modules/mensageria src/modules/operacao/ocorrencias src/app/api/interno src/lib/db src/modules/configuracoes
pnpm test -- --maxWorkers=2
supabase/sem-docker/scripts/testar.sh     # roda o 078 com os demais (não rodado nesta sessão)
```

Roteiro manual (`pnpm dev:demo`), no celular (390 px) e no computador:

1. **Tour.** Fazer o tour, arrastar o cartão pela alça "Passo N de M" com o dedo e com o mouse. Avançar: o cartão volta ao lugar padrão.
2. **Notificações.** Mais, Notificações (ou a barra lateral), como coordenação ou diretoria. Em "Avisos recentes" aparecem os avisos de exemplo. Desligar "Pós-venda": o aviso da pesquisa some da lista. Ligar de novo: volta. A área clínica aparece como "Sempre ligada", sem botão, e o aviso clínico nunca some.
3. **Pós-venda.** Numa pesquisa respondida, "Ver todas as respostas".
4. **Configurações.** Entrar como coordenação e abrir `/configuracoes?aba=parametros`: aparece o aviso de que a seção é da diretoria. Como diretoria, editar uma mensagem aprovada: o diálogo avisa que ela volta para rascunho.
5. **Navegação.** Tocar em qualquer item do menu: o ponto pulsa até a tela abrir.

Envio automático, com o banco (depois de aplicar a 0078): concluir o protocolo do último dia de um acompanhamento de teste com `pesquisa_convite` aprovado (Configurações, Mensagens, botão Aprovar) e a rota configurada. Com canal de verdade (UAZAPI, ou Cloud API com credencial), a pesquisa sai, o pós-venda vai para "pesquisa enviada" e a tarefa de enviar fecha. Com a Cloud API sem credencial em homologação, a mensagem só aparece em `/api/teste/cloud-api` (captura): o pós-venda **não** anda e a tarefa fica aberta, porque a família não recebeu nada. Com a família em atenção, com o texto em rascunho ou fora do horário de envio, nada sai e a tarefa fica aberta.

## R6b (16/11) · Central de notificações na tela e despacho por pessoa (ações 36 e 46)

Branch `r6b-central-notificacoes`, a partir de `r6-ata-revisao2` (ae082d5). Migration `0081_central_notificacoes.sql` **escrita, não aplicada**; pgTAP `081` escrito e rodado (48 asserções) num Postgres local, junto com a suíte inteira da pasta `supabase/tests` (64 arquivos, verde).

### O que foi feito

- **Sino no topo das duas cascas** (equipe e enfermeira). Contador de não lidas neutro (areia com texto marinho: vermelho é só de alerta clínico e transferência vencendo, DESIGN 2.9), lista dos avisos recentes num painel (a tela toda no celular, faixa de 420 px no computador), "Marcar todas como lidas", e tocar num aviso o marca como lido e abre a tela dele. Estado vazio com o sino calmo. O sino não aparece dentro do checklist da visita (`/visita/...`), onde a navegação também se esconde, nem para a contadora (O-22).
  - Celular: canto direito do topo, 40 px, com o espaço reservado à direita do cabeçalho (`--reserva-sino`). Computador: no fim da fila de chips do topo (busca, data, Copiloto), com a reserva do cabeçalho de 430 para 480 px.
  - A consulta roda dentro de um `Suspense` e com `catch`: se a central não responder (sem sinal, MFA pendente, banco ainda sem a 0081), o sino some e a casca abre do mesmo jeito.
  - Marcar como lido atualiza o contador pelo `revalidatePath("/", "layout")` da própria ação (o contador mora no layout, que não renderiza de novo ao navegar).
- **Central por pessoa, no banco (0081).** `api.minhas_notificacoes()` devolve os avisos mais novos (sem o corpo, que pode trazer detalhe de saúde) e o contador, só do que é endereçado a quem chama (dele, ou do papel dele sem dono), dentro da janela e sem as áreas que ele desligou. `api.marcar_notificacoes_lidas(uuid[])` marca só para quem chama. O sino **não** usa mais `lida_em`, que é da linha: aviso para o papel coordenação ficaria lido para todas quando uma abrisse, e a diretoria, que a RLS da 0007 deixa marcar tudo, apagaria o "pode enviar ao médico" da enfermeira. O lido por pessoa mora em `notificacao.lido_por uuid[]` (coluna nova, sem tabela nova, então os testes 004 não mudam); só a função de `api` grava nela, e quem está logado não tem grant de update nessa coluna. Para aviso pessoal a função também preenche `lida_em`, para quem a lia antes. A 0078 derruba `api.minhas_notificacoes(integer)`; a de agora é sem argumento, e recolar uma não apaga a outra.
- **Tamanho e janela da central são parâmetro** (`central_notificacoes_limite`, 50; `central_notificacoes_dias`, 60).
- **Título em código vira texto.** Origens antigas gravam `visita_reagendada` no lugar do texto. A central troca por `mensagem_modelo` de mesma chave quando existe, e a 0081 cadastra o de `visita_reagendada` (rascunho, como manda o 008; aviso interno sai com o texto cadastrado). Os outros códigos continuam como "Aviso do sistema" até ganharem texto.
- **Despacho por pessoa (ação 46).** O ponto único é `despacharNotificacao` (`despachar.ts`): com `usuarioId`, ele pergunta se a pessoa deixou a área ligada e, se desligou, nenhum canal sai. A área vem pronta (`area`) ou do `link` e da `prioridade`, resolvida no banco por `public.notificacao_ligada_por_link` (só `service_role`, em cima de `privado.notificacao_area` e `privado.notificacao_ligada`): nenhuma chave de área mora no código. Alerta clínico, de saúde e de freio, prioridade máxima e aviso sem área nunca são barrados; consulta que falha deixa sair. Antes, só a rota `/api/interno/notificar` checava (e só se o chamador mandasse a área); o furo real era `avisos.ts`, o despacho direto da evolução, que mandava o push da enfermeira mesmo com Assistencial desligada. Agora ele manda o link do aviso e é barrado como os demais. A rota aceita `link` e `prioridade` além de `area`, e a flag `areaDesligada` saiu.
- **Preferências na casca da enfermeira (c).** `/perfil/notificacoes` mostra a mesma tela de `/mais/notificacoes` (um componente só, `TelaNotificacoes`). Fica sob `/perfil` porque a navegação do papel já abre esse caminho e ele não tem a aba Mais; duas páginas na mesma URL quebrariam o build. Atalho "Ver os avisos" no Perfil e o sino leva para lá.
- **Demonstração.** Mesma regra: aviso por pessoa e por papel, lido por pessoa em memória, área desligada fora da lista e do contador, a diretoria sem ver o aviso alheio, a área do link calculada como no banco (tabela espelho em `preferencias.ts`). Dois avisos de exemplo novos: a evolução entregue (coordenação) e a aprovada (enfermeira).
- **Tour.** Dica nas telas Mais, Evoluções e Evoluções da enfermeira sobre o sino, e o atalho dos avisos no Perfil.

### O que ficou parcial, e por quê

- **`privado.whatsapp_interno_enviar` (0073) não mudou.** O único chamador é o aviso das 34 semanas, que vai ao telefone de `coordenacao_clinica_telefone` (um parâmetro, não uma pessoa) e aponta para `/familias`, piso clínico que nunca se desliga. Quando um aviso por pessoa passar por ali, a função precisa mandar `usuarioId` e `link` no corpo; hoje não há quem o faça.
- **Não existe despacho geral do banco para push, WhatsApp e e-mail.** Nenhum gatilho de `notificacao` chama `/api/interno/notificar`, e ligar isso agora duplicaria o aviso que `avisos.ts` já despacha. Por isso a preferência vale para o que sai pelo servidor do app (a evolução à enfermeira, a rota interna) e para o app (sino e tela). O aviso à coordenação inteira no aparelho continua sem destino (o push pede uma pessoa).
- **Título em código.** Só `visita_reagendada` ganhou texto, e a central só troca o código por texto de `mensagem_modelo` com destinatário `equipe` (texto para a família ou para o médico nunca entra). As outras origens (cerca de 45) dependem de texto aprovado.
- **O contador do sino não se atualiza sozinho.** O sino mora no layout, que não renderiza de novo ao navegar: um aviso novo aparece ao recarregar ou depois de uma ação que revalida (marcar como lido, ligar ou desligar uma área). É o mesmo comportamento dos contadores da navegação (Conversas, Início). Atualizar sozinho pede polling ou Realtime, que não foram pedidos.
- **e2e não rodou** (regra da rodada). A casca da enfermeira e a do painel mudaram (o sino entra no topo): o invariante 4 (`pnpm e2e:offline`) fica sem prova nesta rodada. Nenhum teste e2e do repositório cita o rótulo "Notificações", mas quem rodar deve olhar se algum seletor genérico de botão passou a casar com o sino.
- **Nenhuma tela foi aberta no navegador** (regra da rodada: sem `next dev`, `next build` nem Playwright). O celular (390 px) e o computador foram conferidos só pelo código e pelos testes de componente. O encaixe do sino sobre `CabecalhoTela` e `CabecalhoSaudacao` (40 px, a 8 px do topo, contra o bloco do Hoje que começa em cerca de 52 px) precisa de olho humano antes de publicar.

### Avisos da enfermeira e a O-22

Os avisos que chegam a uma enfermeira hoje: `visita_reagendada` (link `/hoje`, área Operação), a evolução aprovada (`/minhas-evolucoes`, área Assistencial) e as ofertas. As três áreas são desligáveis. Desligar Operação esconde o aviso de visita reagendada, e desligar Assistencial esconde o "pode enviar ao médico". Isso é a pergunta da O-22 (quais áreas a enfermeira pode desligar); nenhum parâmetro foi mexido e a lista é da diretoria em Configurações.

### Segurança (colinha, o que a R6b tocou)

- Controle de acesso e privilégio mínimo: `api.minhas_notificacoes` e `api.marcar_notificacoes_lidas` começam por `privado.autorizar` (sem a contadora, que recebe 42501, e sem MFA pendente); `execute` revogado de `public`, `anon` e `service_role`, só `authenticated`. `privado.notificacoes_da_pessoa` sem grant nenhum. `public.notificacao_ligada_por_link` é o único `service_role` novo e só responde verdadeiro ou falso sobre a preferência de uma pessoa. `lido_por` não tem grant de update para quem está logado.
- Dado pessoal e de saúde: o corpo do aviso não sai da central (nem pelo banco, nem pela tela); o título que é código só vira texto de `mensagem_modelo` para a equipe. Nenhum nome de paciente em título, link ou rótulo.
- Validação de entrada: `zod` na ação de marcar (lista de ids de até 500) e na rota interna (`link` e `prioridade`); o banco limita a lista a 500 e ignora aviso que não é da pessoa.
- Migrations e rollback: arquivo novo, idempotente (rodada duas vezes no banco local), sem trocar função antiga. Para voltar atrás: o app deixa de chamar as duas funções (o sino some sozinho se elas não responderem) e `lido_por` pode ficar na tabela sem efeito.

### Migration

| Arquivo | O que faz |
| :-- | :-- |
| `0081_central_notificacoes.sql` | Parâmetros `central_notificacoes_limite` e `central_notificacoes_dias`. Texto `visita_reagendada` em `mensagem_modelo` (rascunho). Coluna `notificacao.lido_por` (com o preenchimento do que já estava lido por pessoa). `privado.notificacoes_da_pessoa(uuid)`, `api.minhas_notificacoes()`, `api.marcar_notificacoes_lidas(uuid[])` e `public.notificacao_ligada_por_link(uuid, text, text)` (só `service_role`). Não troca função de migration anterior. Idempotente: rodada duas vezes no banco local sem erro. |

### Comandos para testar

```bash
pnpm typecheck && pnpm lint
pnpm vitest run src/modules/mensageria src/app/api/interno/notificar src/modules/assistencial/evolucao/avisos.test.ts src/modules/tour src/modules/agente/atendimento.test.ts
# banco (sem Docker): 000_harness primeiro, depois
pg_prove ... supabase/tests/000_harness.sql supabase/tests/081_central_notificacoes.sql supabase/tests/007_permissoes.sql supabase/tests/078_posvenda_notificacoes.sql
```

Roteiro manual (`pnpm dev:demo`), no celular (390 px) e no computador:

1. Entrar como coordenação: o sino mostra o contador; abrir a lista, ver a evolução entregue e o alerta clínico; tocar na evolução marca como lida e abre `/evolucoes`; "Marcar todas como lidas" zera o contador.
2. Em Mais, Notificações, desligar Assistencial: a evolução some da lista e do contador; o alerta clínico fica.
3. Entrar como enfermeira: o sino mostra "Evolução aprovada. Já pode enviar ao médico."; o atalho "Ver os avisos" do Perfil abre as áreas.
4. Dentro de uma visita (`/visita/...`) o sino não aparece.

### Revisão da R6b (16/11)

- Prioridade máxima agora nunca é barrada em `avisoLigadoPara`, também quando o aviso traz `area` (antes só valia com `link`); teste novo em `areas.test.ts`.
- `marcarNotificacoesLidas` (modo Supabase) descarta id que não é uuid antes do `rpc`, em vez de deixar o 22P02 virar "Tente de novo". Feito aí e não no zod da ação porque os ids da demonstração (`demo-aviso-N`) não são uuid; lista que sobra vazia não marca nada e nunca vira "todas". Teste em `central.supabase.test.ts`.
- README do módulo e da rota atualizados (sino, leitura por pessoa, `link` e `prioridade`).
- Recusado: "Co-Authored-By Sonnet 5.5" (já documentado nas pendências) e a altura do sino contra o respiro de 42 px (precisa de olho humano, sem navegador nesta rodada).

### Pendências novas

Dependem do Gabriel:

- Revisar e aplicar a `0081_central_notificacoes.sql` depois da 0078 e rodar o pgTAP `081`. Depois de aplicada, `pnpm db:types:local` (as funções novas entram por `rpcPendente`, `types.ts` não foi tocado).
- Olhar o sino no celular e no computador, nas cascas da equipe e da enfermeira (item acima).
- Juntar com as outras frentes: `src/lib/db/cliente-servico.ts` (só o comentário do motivo `rotas_internas`), `supabase/tests/007_permissoes.sql` (duas funções na lista exata), `docs/adr/0002-permissoes.md` (parágrafo da 0081 e a linha da tabela `notificacao`), `src/modules/tour/passos.ts` (quatro textos) e `PRD.md` (a coluna `lido_por` no 6.7 e uma frase no capítulo 13).
- Se alguém ligar o banco ao despacho de push, WhatsApp e e-mail, tirar o despacho direto de `avisos.ts`, senão o aviso chega em dobro; e mandar `usuarioId`, `link` e `prioridade` no corpo da rota.
- Os commits da R6b terminam com `Co-Authored-By: Claude Sonnet 5.5`, o modelo que escreveu; o pedido do fluxo dizia `Opus 5.5`, que é o que os commits da R6 anterior trazem. Se o repositório quer o rodapé uniforme, é uma reescrita de mensagem, sem mudar código.
- Confirmar o texto de `visita_reagendada` e aprovar os demais em Configurações, Mensagens (C-43).

Dependem da cliente:

- [confirmar: Edilaine, O-22] a enfermeira pode desligar Operação e Assistencial? Hoje pode.
