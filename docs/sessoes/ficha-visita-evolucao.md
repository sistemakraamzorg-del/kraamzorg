# Sessão: ficha de visita e evolução final (reunião de 15/10)

Branch `claude/local-ficha-visita-7c06a5`, a partir de `drop/redesenho-camila-v2`
(2c509f9). Sem push, sem deploy, migration não aplicada.

## O que ficou pronto

### Parte A: ficha de visita (`/visita/[id]`)

- Abertura no alto (bloco 1). Depois de preenchida ela fica fechada ao
  voltar à visita; "Alterar a abertura" reabre e "Fechar a abertura" trava
  de novo.
- Três blocos em abas, um aberto por vez, navegação livre sem perder nada:
  Puérpera, Recém-nascido, Amamentação. O bloco aberto fica salvo no
  aparelho (`rascunho.etapa`).
- Encerramento embaixo: blocos finais, último dia, resumo, pendências e
  assinatura. A barra inferior ficou só com "Registrar outro sinal".
- A seção de cada bloco vem da definição do instrumento (`secoes` no DOC 2),
  não do código. Fonte: `supabase/dados/instrumentos/doc2-secoes.json`;
  entra no banco pela 0052. Bloco que nenhuma seção cita vira aba própria.
  Esquema validado em `src/lib/instrumentos/schema.ts` (bloco inexistente
  ou repetido é recusado). Nenhum campo clínico criado, removido ou
  renomeado.
- Tabela campo a campo para a Edilaine: `docs/aceite/mapeamento-ficha-visita.md`.

### Parte B: evolução final

- Dois documentos, cada um com um campo de texto livre: "Evolução final da
  puérpera" (obstetra) e "Evolução final do recém-nascido" (pediatra, um por
  bebê). Reaproveita `relatorio_medico` e o fluxo de status existente.
- Painel ao lado, só consulta: pesos por dia, ganho absoluto e ganho médio
  diário a partir do menor peso (K-11), menor e maior valor dos sinais
  vitais (`src/modules/assistencial/evolucao/final.ts`).
- PDF com folha de rosto (logo, título, paciente, recém-nascido, período,
  enfermeira) em Jost/Inter, depois o texto em parágrafos e a assinatura.
- Fluxo: enfermeira "Salvar e entregar para aprovação" (um toque),
  coordenação "Aprovar" ou "Devolver com o recado", enfermeira "Compartilhar
  relatório". O compartilhar gera e arquiva o PDF em `evolucoes/<id>.pdf`,
  pede um link curto e copia o texto de encaminhamento com o link. Depois
  oferece "Enviar pelo WhatsApp" (compartilhamento nativo do celular) e
  "Copiar de novo". O sistema não envia sozinho.
- Link curto `/r/<token>`: 18 bytes aleatórios, só o sha256 no banco
  (`link_evolucao`), validade em `parametro.evolucao_link`, limite de
  tentativas por origem, leitura no log. Abre o PDF por URL assinada de 60 s.
  Nenhum nome na URL nem no arquivo. Não usei `wa.me?text=`, porque poria o
  nome da paciente numa query string.

### Migration 0052 (escrita, PRECISA REVISÃO, não aplicada)

`supabase/migrations/0052_ficha_visita_evolucao_final.sql`:
1. Acrescenta `secoes` ao DOC 2 v1 (só se ainda não tem; campos intactos).
2. Tabela `public.link_evolucao` com RLS ligada e sem grant direto.
3. `parametro.evolucao_link` (30 dias) e `mensagem_modelo`
   `evolucao_compartilhar_puerperal` e `_neonatal` (texto PROVISÓRIO,
   status rascunho).
4. `api.compartilhar_evolucao` (enfermeira do acompanhamento ou
   coordenação, AAL2) e `public.evolucao_por_link` (só service_role).
5. `api.aprovar_evolucao` recriada: exige contato do médico (telefone ou
   e-mail), não mais e-mail.

Sem mudança de RLS em tabela assistencial; `registro_atendimento` intocado.

## Decisões tomadas

- Mantive a aprovação da Edilaine antes de compartilhar (PRD 9.5). Se a
  reunião tirou a aprovação, basta deixar o compartilhar aceitar o rascunho.
- Seções por bloco, não por campo. Mover um campo sozinho pede uma versão
  nova do instrumento.
- O código da evolução estruturada (editor, campos, montagem, envio por
  e-mail) ficou no repositório, sem uso na tela. Apagar depois do aceite.
- PRD atualizado em commit separado (a56024d): 9.2, 9.5, K-29 e K-30.

## Segunda sessão (27/10, repo em ~/kraamzorg)

- Item 1a: o horário de chegada (`1.horario`) não abre mais preenchido; só a
  data vem do check-in (`use-checklist.ts`).
- Item 1b: a `FaixaHorario` ganhou `parte`. No alto da ficha fica só a
  chegada; a saída (check-out) e o resumo de horas feitas ficam no
  encerramento, antes do resumo e da assinatura. A leitura de visita
  assinada continua mostrando as duas.
- 0052: `link_evolucao` foi para `privado` (como `privado.pesquisa_tentativa`:
  sem grant, só as funções leem). Os testes de estrutura (003, 004, 005,
  007) exigiam isso ou exceções novas. `api.compartilhar_evolucao` entrou no
  ADR 0002 (tabela da seção 5 e lista do `authenticated`) e na matriz do 007.
- pgTAP novo `supabase/tests/052_ficha_visita_evolucao_final.sql` (32
  testes): seções do DOC 2, grants, aprovação com telefone e recusa sem
  contato, compartilhar (só aprovado, caminho pelo id, MFA, enfermeira de
  outro caso), token só em sha256, link válido, vencido, errado e limite de
  tentativas. O 024 passou a provar a recusa sem nenhum contato do médico.
- `linha-evolucao.tsx`: a lista rolável recebeu `tabIndex={0}` (o axe
  reprovava `scrollable-region-focusable` no celular; vinha do redesenho).
- e2e da evolução reescrito para o texto livre: escrever com o painel,
  travessão bloqueia, entregar, devolver com recado, aprovar, compartilhar e
  abrir o link curto sem sessão (PDF), token errado dá 404.

Revisão independente (subagente, só leitura), sem achado sério de
segurança. Corrigido a partir dela:
- `api.compartilhar_evolucao`: validade mínima de um dia mesmo com parâmetro
  0 ou fração (teste novo no 052); relatório `enviado` pelo fluxo antigo sem
  PDF arquivado ganha o `pdf_path` na hora, senão o link nunca abriria.
- `acaoCompartilharEvolucao`: confere papel e status aprovado antes de gerar
  e gravar o PDF no storage (antes a recusa vinha só do banco, depois).
- `acaoSalvarEvolucaoFinal`: texto acima do limite é recusado com aviso, em
  vez de cortado em silêncio.
- `FaixaHorario`: saída igual ou anterior à chegada é recusada com aviso.

Resultado final: pgTAP 42 arquivos, 4868 testes; `pnpm test` inteiro 239
arquivos, 3396 testes; e2e checklist 24/24 e evolução 18/18 depois das
correções; `pnpm lint` sem erro (um aviso antigo em `rotina.test.ts`, fora
desta frente); `gitleaks` limpo nos commits da frente.

Resultado da primeira rodada: pgTAP 42 arquivos, 4867 testes, verde (banco local sem Docker,
Postgres 17 do Homebrew). Vitest de checklist, assistencial, instrumentos,
PDF e regras de alerta: 35 arquivos, 406 testes. e2e do checklist 24/24,
evolução 18/18, offline 5/5. `tsc` e eslint limpos nos arquivos mexidos.

## Item 1c: um valor por medida e por visita

Fonte: transcrição da reunião de 15/10, minuto 81, e ata 6.5: pressão,
frequência cardíaca, temperatura e peso têm "um campo por medida, por
visita. A variação entre menor e maior valor aparece apenas na evolução
final, calculada sobre a série de D1 a D6, não é um campo de preenchimento,
é um resultado."

Conferido em 27/10:
- Ficha (DOC 2): 2.1 e 3.1 são campos `numero` simples, um valor por visita
  (a pressão tem as partes sistólica e diastólica de uma aferição só).
  Nenhum campo de nenhum instrumento pede maior ou menor medida (o único
  "maior" é o tempo de amamentação da entrevista pré-natal, DOC 1).
- Evolução final: o "menor e maior" do painel (`final.ts`, `agregar.ts`) é
  calculado sobre a série das visitas; o texto é livre e não tem campo de
  faixa. O PDF neonatal calcula menor peso e ganho pela curva.
- O editor estruturado antigo (`campos.ts`, `editor-evolucao.tsx`,
  `montar-evolucao.tsx`) tinha campos de faixa para digitar, mas nenhuma
  rota o renderiza desde a 0052. Apagar depois do aceite, como já previsto.

## Terceira sessão (03/11, auditoria 2 da Camila, itens 26, 30 e 31)

- **31, texto ao médico:** a migration `0061_evolucao_texto_medico.sql` grava por
  upsert o texto validado da ata de 15/10 nas duas `mensagem_modelo`
  (`evolucao_compartilhar_puerperal` e `_neonatal`): saudação, apresentação,
  parágrafo institucional, paciente e recém-nascido, link, "Fico à
  disposição... combinado?", "Muito obrigada!" e a observação do Instagram.
  Variáveis: `{medico}`, `{enfermeira}`, `{paciente}`, `{bebe}`, `{link}`.
  `api.compartilhar_evolucao` recriada: o puerperal agora também recebe o nome
  do bebê (os da família, separados por " e "). Status segue `rascunho` (o 008
  reserva `aprovado` aos textos do agente; a função não filtra por status).
  Na demonstração o texto vem de `evolucao-fixtures.ts`.
- **30, link "não disponível":** `acaoCompartilharEvolucao` confere o arquivo no
  storage (`ler`) antes de pular o envio do PDF e grava de novo se faltar; a
  rota do PDF (`pdf-rota.ts`) gera na hora se o arquivo sumiu. Os relatórios de
  exemplo "enviados" apontam para PDF que nunca foi gravado: o primeiro
  "Compartilhar relatório" agora o cria.
- **26, horário de chegada:** vale a chegada informada à mão na ficha (ata 6.4):
  a faixa "Chegada" (`visita.checkin_em`), que é o que a evolução lê. O campo
  "Horário" do DOC 2 (bloco 1) fica escondido e recebe a mesma hora quando a
  chegada é registrada, porque o banco o exige (`obrigatorio`); a abertura só
  fecha depois da chegada. Nenhum campo clínico foi removido do instrumento.
  Texto da tela de Evoluções corrigido (já não diz "botões Cheguei e Saí").
  Os botões "Cheguei" e "Saí da casa" da tela Hoje gravam o mesmo
  `checkin_em`/`checkout_em`, então não há dois valores.

Depende do Gabriel: colar `~/Downloads/migrations-hml/0061_evolucao_texto_medico.sql`
na homologação. Depende da Edilaine: confirmar o texto (status continua
rascunho) e se aceita o campo "Horário" escondido, preenchido pela chegada.

## O que falta, em ordem

1. Item 1c: atendido, sem mudança de código (ver "Item 1c" abaixo).
2. Limite de tentativas do link curto: a origem vem do primeiro item de
   `x-forwarded-for` (forjável) e, sem cabeçalho, todos caem no mesmo
   balde. É o mesmo padrão da pesquisa pública; o token tem 144 bits, então
   não abre brecha, mas o limite só vale de fato com o IP do proxy confiável.
   Decidir junto com a pesquisa, no deploy.
3. Conferir na tela em 390 px a saída no encerramento (os e2e passam em
   390, mas ninguém olhou a tela).
4. Contagem da visita em gêmeos: blocos comuns da aba Recém-nascido contam
   uma vez por bebê no anel de progresso (detalhe visual).
5. `src/lib/db/types.ts`: regenerar depois de aplicar a 0052.

## Depende do Gabriel ou da Kraamzorg

- Gabriel: revisar e aplicar a 0052 (agora com `privado.link_evolucao`); colar o texto validado de
  encaminhamento da ata de 15/10 nas duas `mensagem_modelo` (K-30). Não
  consegui ler o Drive.
- Edilaine: validar `docs/aceite/mapeamento-ficha-visita.md` (K-29),
  principalmente o item 4 (orientações de amamentação no Recém-nascido) e
  a falta de campo próprio de "próxima visita" no encerramento; validade
  do link.

## Para retomar

```bash
cd ~/kraamzorg/.claude/worktrees/local-ficha-visita-7c06a5
git log --oneline -4
npx vitest run --maxWorkers=1 src/lib/checklist src/modules/assistencial/evolucao/final.test.ts
# banco local sem Docker (porta e pasta próprias, LC_ALL obrigatório no Mac)
export LC_ALL=pt_BR.UTF-8 PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(whoami) PGDATA=/tmp/kz-pg-ficha PGPORT=54352
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
# o testar.sh chama /usr/bin/pg_prove; no Mac o pg_prove está no cpan:
P=~/.cpan/build/TAP-Parser-SourceHandler-pgTAP-3.37-0
perl -I $P/blib/lib $P/blib/script/pg_prove --host 127.0.0.1 --port 54352 --dbname kraamzorg --username postgres $(ls supabase/tests/*.sql | sort)
```
