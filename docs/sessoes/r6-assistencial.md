# R6, frente F4 Assistencial (ações 34, 35, 36 e 37 da Revisão 2)

Data: 16/11/2026. Branch `r6-assistencial`, a partir de `r6-ata-revisao2` (PRD v4.8). Regra de referência: PRD 9.5 ("Avisos, PDF e áudio"), 6.5 (`anexo_audio`), 23.3 (avisos internos novos), 21.3 e L-04.

Nada foi aplicado em banco nenhum, nada foi publicado, nenhum `git push`.

## O que foi feito, por ação

### Ação 34: o áudio de fechamento é gravado dentro do sistema e fica no prontuário

Conferido no código, sem mudança de comportamento na gravação:

- A enfermeira grava (ou anexa) pelo navegador, na ficha da visita (`src/modules/assistencial/componentes/gravador-audio.tsx`, usado em `checklist/tela-checklist.tsx`). Não passa pelo WhatsApp em ponto nenhum.
- O arquivo sobe por `POST /api/visitas/[visitaId]/audio` para o storage privado, em `visitas/<visita>/<arquivo>`, sem nome de paciente, e é registrado em `anexo_audio` por `api.registrar_anexo_audio` (sessão em AAL2, profissional da visita ou coordenação). Sem sinal, fica no aparelho e sobe sozinho.
- Ouvir é sempre por URL assinada curta, com leitura gravada no log (`api.audio_da_visita_para_ouvir`).

O que faltava era a coordenação e a diretoria ouvirem sem abrir a tela da enfermeira. Entrou:

- Bloco **"Áudios do atendimento"** na tela da evolução (`/evolucoes/...` e `/minhas-evolucoes/...`), abaixo do dia a dia: um item por áudio, com o dia, a data, a duração e o botão Ouvir. Componente `src/modules/assistencial/evolucao/componentes/audios-do-atendimento.tsx`.
- Banco: `api.audios_do_acompanhamento` (leitura por `assistencial.ler_audios_acompanhamento`, com linha de leitura no log; nunca devolve o caminho do arquivo).
- O texto de ajuda do gravador passou a dizer que o áudio é gravado dentro do sistema e fica no prontuário.
- Na demonstração, a primeira família com evolução tem dois áudios de exemplo (um tom curto gerado na hora, sem arquivo de ninguém no repositório).

### Ação 35: áudio em formato de áudio e de transcrição

- O áudio está disponível (ação 34).
- A transcrição ficou com o **caminho pronto e desligado**, como manda o PRD 21.3 e o L-04: mandar áudio clínico a um provedor externo exige a aprovação da controladora.
  - `parametro.transcricao_audio_ativa` continua `false`. Com ele desligado, a lista não devolve transcrição, a tela mostra uma frase calma explicando por quê, e `api.iniciar_transcricao_audio` e `api.gravar_transcricao_audio` recusam. Quem decide é o banco, antes de o arquivo sair do storage.
  - Com ele ligado: a coordenação vê o botão "Transcrever" em cada áudio; o servidor lê o arquivo, manda ao provedor (`src/modules/assistencial/evolucao/transcricao-audio.ts`, OpenAI, com `OPENAI_API_KEY` e `OPENAI_MODELO_TRANSCRICAO`), grava o texto em `anexo_audio.transcricao` e a tela passa a mostrar o texto abaixo do áudio. Falha do provedor deixa o áudio em "erro", para tentar de novo.
  - Sem a chave ou sem o modelo, nada sai e o áudio nem é marcado.
  - A coluna `transcricao` já era oculta no log de auditoria (0005).

### Ação 36: aviso de retorno à enfermeira quando a evolução é aprovada

- `api.aprovar_evolucao` passa a gravar a notificação para a enfermeira do documento (canais app e aviso no aparelho), com o texto de `mensagem_modelo` (`enfermeira_evolucao_aprovada`).
- `api.enviar_evolucao_para_revisao` passa a avisar a coordenação com app, aviso no aparelho e WhatsApp interno (`coordenacao_evolucao_entregue`), no lugar do aviso só no app.
- Os dois textos nascem em rascunho (C-43), não têm variável e não levam nome de paciente. São avisos internos: saem com o texto cadastrado, como os avisos ao grupo. Sem texto, a entrega cai no aviso antigo (só app) e a aprovação vale sem aviso.
- As duas funções devolvem o aviso, e o servidor do app despacha os canais que só ele alcança (`src/modules/assistencial/evolucao/avisos.ts`): WhatsApp interno para `coordenacao_clinica_telefone` (vazio, o canal não sai) e aviso no aparelho da enfermeira, respeitando as preferências dela. Falha de despacho nunca derruba a entrega nem a aprovação. Na demonstração nada sai.
- Tela: as frases de sucesso dizem quem foi avisado; o selo do documento aprovado passou a dizer "Aprovada, pode enviar ao médico"; o tour das duas telas de evolução foi ajustado.

### Ação 37: PDF só da versão final aprovada

- `abrirPdfEvolucao` (`pdf-rota.ts`, usado pelas duas rotas de PDF) recusa com 409 qualquer documento fora de `aprovado`, `enviado` ou `erro_envio`, com ou sem `?previa=1`. Antes, a "prévia" imprimia o rascunho.
- `api.pdf_evolucao` ganhou a mesma trava no banco (`evolucao:nao_aprovada`), e a demonstração também.
- O link "Ver o PDF" só aparece depois da aprovação; antes, a tela diz que o PDF é gerado só depois da aprovação da coordenação.
- O Compartilhar relatório já exigia a aprovação (`api.compartilhar_evolucao` e a ação); não mudou.

## Migrations

| Arquivo | O que faz | Situação |
| :-- | :-- | :-- |
| `supabase/migrations/0074_evolucao_avisos_audio.sql` | Dois textos em `mensagem_modelo` (rascunho); troca `api.enviar_evolucao_para_revisao` (corpo da 0024) e `api.aprovar_evolucao` (corpo da 0052) para gravar e devolver os avisos; troca `api.pdf_evolucao` para só responder depois da aprovação; cria `privado.transcricao_audio_ativa`, `assistencial.ler_audios_acompanhamento`, `api.audios_do_acompanhamento`, `api.iniciar_transcricao_audio` e `api.gravar_transcricao_audio`, com revoke e grant explícitos; cria o bucket privado `audios-visita` no storage (só onde o schema `storage` existe), sem política para quem está logado. Sem tabela nova, sem coluna nova, sem campo clínico. Idempotente. | **Escrita, não aplicada.** Depende de revisão humana |

pgTAP: `supabase/tests/074_evolucao_avisos_audio.sql`, **escrito, não rodado**. O `024_evolucao_ocorrencia_nf.sql` teve uma linha ajustada (o título do aviso da entrega passou a vir de `mensagem_modelo`) e o `007_permissoes.sql` ganhou as três funções novas de `api`, também sem rodar.

## Decisões

1. **Base do branch.** O worktree nasceu num commit antigo, com cinco commits que são cópias anteriores de commits já presentes em `r6-ata-revisao2` (o dia a dia renumerado para 0047, entre outros). O merge pedido deu doze conflitos entre as duas cópias. Em vez de resolver conflito de trabalho que não é desta frente, o branch `r6-assistencial` foi apontado direto para `r6-ata-revisao2` (o log contém "R6: PRD v4.8"). Os cinco commits antigos seguem intactos nos branches de onde vieram.
2. **Canais do aviso à enfermeira.** O pedido da frente falava em "app e WhatsApp interno" para os avisos da evolução; o PRD 9.5 e 23.3 dão app e aviso no aparelho para a enfermeira e WhatsApp interno só para a coordenadora. Valeu o PRD.
3. **Texto em rascunho sai no aviso interno.** O C-43 diz que os avisos novos entram em rascunho. Como nunca chegam à família, saem com o texto cadastrado, seguindo o que os avisos ao grupo já fazem (`privado.agente_texto(chave, false)`). O seed não foi tocado: o `008_seed.sql` exige exatamente três textos aprovados.
4. **Despacho pelo servidor do app.** Hoje nenhum gatilho do banco chama `/api/interno/notificar` (registrado em `auditoria-criticos.md`), então gravar só os canais em `notificacao` não faria o WhatsApp nem o aviso no aparelho saírem. O despacho destes dois avisos sai da própria ação. Está marcado no código para sair quando existir um despacho geral.
5. **Link do aviso.** Aponta para a lista (`/evolucoes` e `/minhas-evolucoes`), que já abre nas que pedem ação, e não para o documento.
6. **Áudios numa função própria.** `api.audios_do_acompanhamento` em vez de reescrever `assistencial.ler_base_evolucao` inteira. Se a leitura falhar (banco ainda sem a 0074), o bloco some e a evolução abre do mesmo jeito.
7. **Transcrição só pela coordenação**, um áudio por vez, a pedido. Não há transcrição automática ao gravar.

## O que ficou de fora e por quê

- **Atalho na ficha do cliente para os áudios.** O PRD 6.5 diz que coordenação e diretoria escutam "pela ficha do cliente e pelas evoluções". Entrou nas evoluções. A ficha do cliente (`src/app/(app)/familias/[id]`) é de outra frente e hoje não tem o id do acompanhamento nem atalho para a evolução; ficou como pendência.
- **Áudio de atendimento ainda em curso.** A lista de Evoluções (`api.evolucoes`) só traz atendimento concluído. Enquanto o atendimento está em curso, o bloco "Áudios do atendimento" já responde pelo endereço da evolução, mas nenhuma tela leva até ele: o áudio do dia se ouve pela tela da visita. O atalho na ficha do cliente resolve os dois casos de uma vez.
- **Duas arestas pequenas.** (1) A lista de áudios segue o acesso da evolução (enfermeira com a família atribuída), e ouvir segue o da visita (a profissional daquela visita): uma colega atribuída à mesma família vê o item e recebe "não foi possível abrir o áudio" ao tocar em Ouvir. (2) Áudio que ficou em "transcrevendo" por queda do servidor no meio do pedido continua com o botão Transcrever, para pedir de novo.
- **Central de notificações na tela (sino).** A notificação "no app" é gravada em `notificacao`, mas nenhuma casca monta a central ainda (`src/modules/mensageria/notificacoes/central.ts` diz isso). A enfermeira vê o resultado pelo selo do documento e pelo aviso no aparelho. Montar o sino é da frente de notificações.
- **Aviso no aparelho para a coordenação inteira.** O despacho de push pede uma pessoa como destino; para o papel `coordenacao` o canal fica gravado na notificação e sai quando existir o despacho geral.
- **Rodar pgTAP, Playwright e build.** Fora do combinado desta etapa.

## Pendências novas

Dependem do Gabriel:

- Revisar e aplicar a `0074_evolucao_avisos_audio.sql`, depois da 0070 e das demais da R6, e rodar o pgTAP (074, 024 e 007).
- Na junção dos branches: `src/lib/db/types.ts` (três funções novas em `api`), `supabase/tests/007_permissoes.sql` (lista de funções), `docs/adr/0002-permissoes.md` (duas linhas novas na seção 5; a contagem em prosa da seção 6 não foi atualizada, porque as outras frentes também somam funções), `src/modules/tour/passos.ts` (textos de `/evolucoes` e `/minhas-evolucoes`) e `.env.example` (`OPENAI_MODELO_TRANSCRICAO`).
- Se alguma frente criar o despacho geral de `notificacao`, tirar o despacho direto de `avisos.ts`, senão o aviso chega em dobro.
- Preencher `coordenacao_clinica_telefone` em homologação e conferir `UAZAPI_*` e VAPID: sem eles o aviso fica só no app.
- Atalho da ficha do cliente para a evolução do acompanhamento (com os áudios).
- e2e `tests/e2e-evolucao-ocorrencia-nf/evolucao.spec.ts`: três frases ajustadas, não rodado.

Dependem da cliente:

- L-04: aprovação escrita da controladora (e contrato de tratamento com o provedor) para ligar `transcricao_audio_ativa`. Até lá a tela mostra só o áudio.
- C-43: aprovar os textos `coordenacao_evolucao_entregue` e `enfermeira_evolucao_aprovada` em Configurações, ou confirmar que aviso interno pode sair com texto em rascunho.
- O-03: prazo de retenção do áudio (`anexo_audio.retencao_ate`) continua a definir.

## Como testar

```bash
pnpm typecheck && pnpm lint
pnpm vitest run src/modules/assistencial/evolucao src/modules/tour
pnpm test -- --maxWorkers=2
# banco (outra etapa): supabase/sem-docker/scripts/testar.sh
```

Roteiro manual, `pnpm dev:demo`:

1. Entrar como enfermeira, abrir Evoluções, a primeira família, a evolução da mãe. Escrever, tocar em "Salvar e entregar para aprovação": na demonstração nenhum aviso sai, então a frase diz que o documento já está na lista da coordenação e que vale avisar se houver pressa (em ambiente com WhatsApp interno ou aviso no aparelho funcionando, diz "A coordenação foi avisada"). O link do PDF não aparece; a tela diz que o PDF sai depois da aprovação. Abrir `.../pdf` e `.../pdf?previa=1` na mão: resposta 409.
2. Entrar como coordenação, abrir a mesma evolução, tocar em Aprovar: a frase diz que o documento já aparece como aprovado na lista e na tela inicial da enfermeira (com o aviso funcionando, diz "A enfermeira foi avisada"). "Ver o PDF" passa a aparecer e abre.
3. Na mesma tela, bloco "Áudios do atendimento": dois áudios, Dia 1 e Dia 2, com Ouvir. Embaixo, a frase de que a transcrição está desligada. Não há botão Transcrever.
4. Entrar como diretoria: a evolução abre só para leitura e os áudios tocam. Vale para atendimento concluído, que é o que a lista de Evoluções mostra.
5. Voltar como enfermeira: na tela inicial (Hoje), o bloco "Evoluções para os médicos" mostra o selo Aprovada e a frase "A coordenação aprovou 1 evolução. Já pode enviar ao médico."; na lista, o documento aparece "Aprovada, pode enviar ao médico" e o Compartilhar relatório funciona.
6. Áudio gravado de verdade: como enfermeira, abrir a visita de hoje da Família Teste Aurora, gravar o áudio do resumo. Como coordenação ou diretoria, abrir Evoluções, Família Teste Aurora: o bloco "Áudios do atendimento" mostra os dois de exemplo (Dia 1 e Dia 2) e o gravado agora (Dia 4), e o Ouvir toca o que foi gravado. Vale para as famílias de exemplo que existem nas duas telas (Aurora, Brisa, Cedro e Estrela).
7. Celular (390 px): conferir que o bloco de áudios quebra a linha em vez de rolar de lado. **Não foi visto em navegador nesta sessão** (o combinado era não subir o app); o bloco usa as mesmas classes da lista de áudios da ficha da visita.

## Retomada e fechamento (16/11/2026)

A frente foi retomada depois de uma pausa. O que estava sem commit (o botão Transcrever continuar no áudio parado em transcrição, mais as arestas acima) foi terminado, ganhou teste e entrou em commit próprio.

Conferido no código antes de fechar:

- Ouvir funciona para coordenação e diretoria no banco de verdade: `api.audio_da_visita_para_ouvir` (0023) aceita os dois papéis sem exigir que sejam a profissional da visita. A 0074 não precisou mexer nela.
- A 0074 troca os corpos mais recentes: `api.enviar_evolucao_para_revisao` e `api.pdf_evolucao` só existiam na 0024; `api.aprovar_evolucao` teve a última versão na 0052. Nenhuma migration de 0053 a 0070 redefine as três.
- Nenhum valor novo de enum: `mensagem_modelo.canal` já aceita `outro`, `destinatario` já aceita `equipe`, e `notificacao.canais` é texto livre (`push` e `whatsapp_interno` já são usados na 0023 e na 0028).
- A demonstração aceita pedir a transcrição de novo a partir de "transcrevendo", igual ao banco.

Resultado dos testes nesta retomada:

- `pnpm typecheck`: sem erro.
- `pnpm lint`: 0 erros, 2 avisos antigos em arquivos que esta frente não tocou (`evolucao/rotina.test.ts` e `operacao/equipe/acoes.ts`).
- `pnpm vitest run src/modules/assistencial/evolucao src/modules/tour`: 12 arquivos, 148 testes, todos passaram.
- Suíte inteira (`pnpm test -- --maxWorkers=2`), com as outras frentes rodando ao mesmo tempo e a carga da máquina acima de 200: primeira rodada com 9 arquivos e 24 testes falhando, segunda com 5 arquivos e 6 testes falhando, todos por tempo esgotado (5 s) e nenhum em arquivo desta frente. Os cinco arquivos (`tarefas/page.test.tsx`, `design-system/page.test.tsx`, `instrumentos/formulario-instrumento.test.tsx`, `lib/pdf/contrato.test.ts`, `crm/contrato/acoes.test.ts`) passam sozinhos: 69 de 69. Vale rodar a suíte inteira de novo com a máquina livre.
- Observação: o que vem depois de `pnpm test --` chega ao vitest depois de um `--` literal e não é lido como opção. O `--maxWorkers=2` do combinado provavelmente não está valendo; `pnpm vitest run --maxWorkers=2` aplica de fato.

## Correções da revisão (16/11/2026)

Um revisor apontou três achados importantes e três menores. Os seis procedem. Cinco foram corrigidos; do menor sobre a transcrição, as frases entraram e o provedor configurável ficou de fora (motivo abaixo). O que mudou:

### Achado 1 (ação 34): o áudio no banco de verdade dependia de infraestrutura que ninguém criava

- **Causa.** O adaptador usava a sessão do usuário no bucket `audios-visita`, e nenhuma migration criava o bucket nem política de storage. Em homologação com as migrations coladas, gravar e ouvir falhariam. A pendência estava só no P39.
- **Correção.** A `0074` (ainda não aplicada) passou a criar o bucket privado `audios-visita`, no mesmo padrão do `documentos` (0063): idempotente, só onde existe o schema `storage`, sem política para `authenticated` ou `anon`. O adaptador (`src/lib/checklist/armazenamento-audio.ts`) passou a usar a chave de serviço (motivo `armazenamento_privado`), só em caminho `visitas/<visita>/<arquivo>.<ext>`. Tamanho e tipos continuam em `parametro.audio_visita`, conferidos no servidor; o bucket não repete esses limites.
- **Ordem das checagens.** Ouvir e transcrever já consultavam o banco antes do storage. No envio, o arquivo sobe antes do registro (o registro exige o caminho); agora a rota recusa quem não é enfermeira nem coordenação antes de subir e apaga o arquivo se `api.registrar_anexo_audio` recusar. Teste: `src/app/api/visitas/[visitaId]/audio/route.test.ts`.
- `supabase/config.toml` ganhou o bucket para o ambiente local. pgTAP 074 ganhou a checagem do bucket (privado e sem política), **escrita, não rodada**.
- A pendência "criar o bucket à mão" do `docs/sessoes/P39.md` fica resolvida quando a 0074 for aplicada.

### Achado 2 (ação 34): na demonstração o áudio gravado não aparecia na evolução

- **Causa.** A ficha da visita e a evolução são duas lojas separadas na demonstração, com ids diferentes para a mesma família de exemplo.
- **Correção.** `audios()` da demonstração soma os áudios gravados na ficha, casados pelo nome da família de exemplo (os ids não batem; os nomes Aurora, Brisa, Cedro e Estrela existem nas duas). O item leva o id da visita da ficha, então o Ouvir abre o arquivo que foi gravado. Está marcado no código como simplificação: esses áudios não têm transcrição na demonstração (ela está desligada de qualquer jeito).
- Com isso a ação 34 é verificável de ponta a ponta no modo em que a cliente homologa (passo 6 do roteiro).

### Achado 3 (ação 36): a tela dizia que avisou mesmo quando nada saía

- **Causa.** `despacharAvisoEvolucao` devolvia vazio e as frases eram fixas.
- **Correção.** A função devolve se algum canal de fora do app saiu de verdade. Com envio confirmado, a frase é a de antes. Sem envio (sem aviso, aparelho sem aviso ligado, ambiente sem VAPID, telefone da coordenação vazio, falha, demonstração), a frase diz onde o documento aparece e que vale avisar por fora se houver pressa, sem afirmar aviso nenhum. Os textos fixos que prometiam aviso (tela da evolução e dois passos do tour) foram ajustados.
- **Alerta dentro do app, sem depender do aparelho.** A tela inicial da enfermeira (Hoje) passou a mostrar, no bloco "Evoluções para os médicos", o selo Aprovada e a frase com quantas evoluções a coordenação aprovou e esperam o envio. Sai de `api.evolucoes` (as duas camadas de dados), some sozinho quando ela envia e nunca derruba a tela (falha vira zero). Custo conhecido: uma leitura auditada de `api.evolucoes` a cada abertura do Hoje.

### Achados menores

- **Frases da transcrição.** `audio:ja_transcrito`, `audio:fora_da_transcricao` e `audio:inexistente` ganharam frase própria (`FRASES_RECUSA_AUDIO` em `final-acoes.ts`).
- **Acesso ao áudio de exemplo.** Na demonstração, `audioParaOuvir` confere o acesso também no áudio de exemplo: coordenação e diretoria em todos, enfermeira só no acompanhamento que ela atende, como `api.audio_da_visita_para_ouvir`.
- **Teste instável.** `evolucao.test.ts` foi rodado sozinho e na suíte; resultado em "Resultado dos testes desta rodada", abaixo.
- **Provedor de transcrição fixo no código.** Não mudou: fica como pendência ligada à L-04 (abaixo). A transcrição está desligada e o provedor só se escolhe com a aprovação da controladora e o contrato de tratamento; parametrizar agora seria adivinhar.

### Situação de cada ação depois das correções

- **Ação 34: cumprida no que cabe a esta frente.** Gravação dentro do sistema, arquivo no prontuário, bucket criado por migration, coordenação e diretoria ouvem pela evolução, verificável na demonstração. **Fora, por ser de outra frente:** o atalho na ficha do cliente (`src/app/(app)/familias/[id]`, que hoje nem carrega o id do acompanhamento) e, com ele, o caminho de tela para o áudio de atendimento ainda em curso (a lista de Evoluções só traz atendimento concluído; mudar isso é mexer em `api.evolucoes`, que tem os prazos e as escaladas da evolução). Continua nas pendências.
- **Ação 35: cumprida até onde a regra deixa.** O áudio está disponível; a transcrição está construída e desligada. Ligar sem a aprovação escrita da controladora (L-04) seria afrouxar a regra, então não foi feito.
- **Ação 36: cumprida.** O alerta de retorno chega à enfermeira dentro do app (tela inicial e selo na lista) em qualquer ambiente, e no aparelho quando ela ligou o aviso e o ambiente tem VAPID. A tela da coordenação diz a verdade sobre o aviso. **Fora:** o sino da central (casca do app, de outra frente) e o aviso no aparelho para o papel coordenação (o despacho pede uma pessoa; o canal da coordenadora é o WhatsApp interno, que sai com `coordenacao_clinica_telefone` preenchido).
- **Ação 37: cumprida**, sem mudança nesta rodada.

### Pendências novas ou atualizadas

- Junção dos branches: além dos arquivos já listados, `docs/adr/0002-permissoes.md` (linha do áudio na seção 5), `src/lib/db/cliente-servico.ts` e `src/lib/db/cliente-servico.test.ts` (lista de arquivos autorizados), `supabase/config.toml` e `src/app/(enfermeira)/hoje/page.tsx`.
- Homologação: `SUPABASE_SERVICE_ROLE_KEY` precisa estar no servidor (já é exigida pelo bucket `documentos`). Depois de aplicar a 0074, gravar um áudio e ouvir como coordenação e como diretoria é a prova que faltou fazer com bucket real.
- Antes de ligar `transcricao_audio_ativa` (L-04): tirar do código a URL e o idioma do provedor de transcrição (`transcricao-audio.ts`) e levá-los para parâmetro ou variável de ambiente, conforme o provedor aprovado.
- Áudio órfão: se o servidor cair entre gravar o arquivo e registrar, o arquivo fica no bucket sem linha em `anexo_audio`. Entra na rotina de retenção quando ela existir (O-03).
- e2e `tests/e2e-evolucao-ocorrencia-nf/evolucao.spec.ts`: as três frases foram ajustadas de novo, não rodado.

### Resultado dos testes desta rodada

- `pnpm typecheck`: sem erro.
- `pnpm lint`: 0 erros, os mesmos 2 avisos antigos em arquivos que esta frente não tocou.
- Arquivos da frente (`pnpm vitest run --maxWorkers=2` em `src/modules/tour`, `src/modules/assistencial/evolucao`, `src/lib/checklist`, `src/lib/db`, `src/app/api/visitas` e `src/lib/dados/demonstracao`): 37 arquivos, 474 testes, todos passaram, com a máquina em carga 160.
- Suíte inteira, `pnpm test -- --maxWorkers=2`:
  - primeira rodada, com as outras frentes rodando (carga da máquina entre 70 e 180): 29 arquivos e 89 testes falhando, 80 deles por tempo esgotado de 5 s. Um era de verdade e era desta frente: o passo do tour de `/minhas-evolucoes` passou do limite de 180 letras; o texto foi encurtado.
  - `pnpm vitest run --maxWorkers=2`, ainda sob carga: 15 arquivos e 51 testes falhando (47 por tempo esgotado e 4 por espera de elemento na tela). Os 15 arquivos rodados sozinhos, com a máquina livre: 154 de 154.
  - última rodada, com a máquina livre (carga 7): **261 arquivos passaram e 1 foi pulado; 3642 testes passaram e 80 foram pulados; nenhuma falha**, em 95 s.
- `evolucao.test.ts` sozinho, sob carga: 2 falhas por tempo esgotado, nos dois casos que geram PDF de verdade ("o acompanhamento do seed gera os dois PDFs..." e "assunto com nome de paciente é barrado..."). Era o que o revisor viu. Os dois ganharam limite de 60 s, como o caso de PDF do `r6-assistencial.test.ts`; depois disso, 16 de 16 sob carga.
- pgTAP (074, com a checagem nova do bucket), Playwright e build: não rodados, fora do combinado desta etapa.

## R6b (16/11)

Ação 34 da ata, a parte que a R6 deixou de fora: o áudio de fechamento ficar acessível pela ficha do cliente (PRD 6.5: "a coordenação e a diretoria escutam pela ficha do cliente e pelas evoluções"), inclusive com o atendimento ainda em curso. Branch `r6b-audio-ficha`, a partir de `r6-ata-revisao2`. Nada foi aplicado em ambiente remoto, nada foi publicado.

### O que mudou

- **Aba "Áudios do atendimento" na ficha do cliente** (`/familias/[id]?aba=audios`), só para coordenação e diretoria com AAL2; os outros papéis nem veem a aba. Lista os áudios de todos os acompanhamentos da família, do mais antigo ao mais novo, com dia, data, duração, a marca "atendimento em curso", o Ouvir (URL assinada curta, pela rota que já grava a leitura) e a transcrição quando `transcricao_audio_ativa` estiver ligado (botão Transcrever só para a coordenação). Reaproveita o componente `AudiosDoAtendimento`, com a opção `embutido` (sem moldura nem título próprios, porque o cartão da ficha já tem). Em 390 px o componente quebra linha, como na evolução.
- **A leitura só roda com a aba aberta.** A leitura é auditada (uma linha no log por abertura); abrir a ficha na linha do tempo não grava nada a mais. Se a leitura falhar, a aba diz "Não foi possível abrir os áudios agora", e não finge que não há áudio.
- **Banco, `0080_audios_da_familia.sql`** (nova, sem tocar na 0074): `assistencial.ler_audios_familia(familia_id)` (sem grant, grava a leitura no log antes de devolver) e `api.audios_da_familia(familia_id)` (`privado.autorizar` coordenação e diretoria, AAL2; enfermeira e comercial recebem 42501). Resolve os acompanhamentos pela família, então a ficha não precisa do id do acompanhamento. Cada áudio traz `acompanhamento_id` e `em_curso` (estado fora de encerrado e das duas interrupções). Nunca devolve o caminho do arquivo. Sem tabela, coluna, enum nem campo clínico. Idempotente (aplicada duas vezes no banco local sem erro).
- **Demonstração**: `audiosDaFamilia` no repositório de evolução. As três lojas de exemplo (ficha do cliente, evolução, ficha da visita) casam pelo nome da família (Aurora, Brisa, Cedro, Estrela, Violeta, Jasmim), com a marca de simplificação no código. Na família Aurora a lista traz os dois áudios de exemplo (concluídos) e o que a enfermeira gravar na visita de hoje (em curso).
- `revalidar()` das ações de evolução passou a revalidar também `/familias`, para a transcrição pedida pela ficha aparecer.
- Texto do tour de `/familias` ajustado (uma frase sobre os áudios).

### Decisões

1. **Aba, não bloco fixo.** Evita uma leitura auditada a cada abertura da ficha e mantém a ficha leve; a aba é um endereço (`?aba=audios`), como as outras.
2. **A enfermeira não ganha caminho novo.** Ela não abre `/familias`; continua com os áudios da visita dela pela ficha da visita, e pela evolução nas famílias atribuídas, como na 0074.
3. **A 0074 ficou como está.** `api.audios_do_acompanhamento` segue valendo para a tela da evolução.

### Arquivos compartilhados tocados (menor mudança possível)

`src/lib/db/types.ts` (uma função em `api`), `supabase/tests/007_permissoes.sql` (uma linha na lista), `docs/adr/0002-permissoes.md` (uma linha na seção 5), `src/modules/tour/passos.ts` (frase de `/familias`).

### Testes

- vitest (arquivos tocados e vizinhos: `src/modules/assistencial/evolucao`, `src/lib/dados`, `src/modules/crm/ficha`, `src/modules/tour`): 44 arquivos, 570 testes passaram (inclui os novos de `r6-assistencial.test.ts` e `audios-do-atendimento.test.tsx`).
- pgTAP: `supabase/tests/080_audios_da_familia.sql` (novo) mais a suíte inteira no banco local sem Docker (porta 54353).

### Pendências

- Aplicar a `0080` em homologação junto das demais da R6 (depois da 0074, que ela usa só pelo helper `privado.transcricao_audio_ativa`), depois de revisão humana.
- Prova com bucket real, em homologação: gravar um áudio como enfermeira e ouvir pela ficha como coordenação e como diretoria.
- Conferir em navegador a aba em 390 px (não foi aberto navegador nesta sessão, por combinado).

Resultado:

- `pnpm typecheck`: sem erro. `pnpm lint`: 0 erros, os mesmos 2 avisos antigos.
- Suíte inteira (`pnpm vitest run --maxWorkers=2`), com a máquina em carga 42 por causa das outras frentes: 283 arquivos, 3980 testes passaram e 2 arquivos falharam só por tempo esgotado de 5 s (`formulario-instrumento.test.tsx` e `crm/contrato/acoes.test.ts`); rodados sozinhos, 37 de 37 passaram.
- pgTAP, banco local sem Docker, `pg_prove` em `supabase/tests/*.sql`: 64 arquivos, 5929 testes, todos passaram (inclui 080, 074, 007, 053 e 066). A 0080 foi aplicada duas vezes sem erro.

### Revisão da ação 34 (16/11)

- Procedeu: a formatação do tipo `AberturaLinkEvolucao` em `tipos-evolucao.ts` tinha mudado sem relação com a ação; voltou à forma anterior.
- Observação aceita: o log da leitura da família grava `anexo_audio` com o id da família; agora o escopo também traz `familia_id`, para a linha não ser lida como id de acompanhamento (0080, `create or replace`, pgTAP refeito).
- Não procedeu como defeito: `em_curso` conta `suspenso` e `intercorrencia` porque o atendimento ainda não foi concluído; só encerrado e as duas interrupções saem. O gate de AAL da aba fica na `page.tsx` e na função de banco (a função recusa sem AAL2, coberto no pgTAP); falta teste de página, não aberto aqui.
- Rodado: `pnpm typecheck` limpo, `pnpm lint` sem erro (2 avisos antigos), `pnpm vitest run --maxWorkers=2` verde, pgTAP na porta 54353 (000_harness, 080, 007, 053, 066) verde.
