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

## O que falta, em ordem

1. Itens que vieram da kz-ajustes para esta sessão (ainda NÃO feitos):
   a. horário de chegada manual: o campo `1.horario` não pode vir
      preenchido ao abrir a tela (procurar onde `use-checklist.ts` ou a
      `FaixaHorario` preenchem a hora sozinhos);
   b. horário de saída (check-out) dentro do encerramento (hoje fica na
      `FaixaHorario`, no alto);
   c. sinais vitais e peso com um valor só por visita.
2. Rodar os invariantes e o resto: `supabase test db` (pgTAP da 0052 ainda
   não escrito: grants, token, validade, aprovação com telefone), `pnpm
   test` inteiro, `pnpm e2e:offline`, `pnpm e2e` do checklist e da
   evolução (os specs do checklist foram ajustados, não rodados),
   `pnpm lint`, `gitleaks detect`.
3. Conferir na tela em 390 px: abas cabendo, abertura travada, painel da
   evolução embaixo do texto no celular.
4. Contagem da visita em gêmeos: blocos comuns da aba Recém-nascido contam
   uma vez por bebê no anel de progresso (detalhe visual).
5. `src/lib/db/types.ts`: regenerar depois de aplicar a 0052.

Verificado nesta sessão: os testes das áreas mexidas passaram (etapas,
seções, instrumentos, acesso, cliente de serviço, PDF, evolução incluindo
`final.test.ts` com o link abrindo o PDF sem sessão). `tsc --noEmit` limpo.

## Depende do Gabriel ou da Kraamzorg

- Gabriel: revisar e aplicar a 0052; colar o texto validado de
  encaminhamento da ata de 15/10 nas duas `mensagem_modelo` (K-30). Não
  consegui ler o Drive.
- Edilaine: validar `docs/aceite/mapeamento-ficha-visita.md` (K-29),
  principalmente o item 4 (orientações de amamentação no Recém-nascido) e
  a falta de campo próprio de "próxima visita" no encerramento; validade
  do link.

## Para retomar

```bash
cd ~/Desktop/kraamzorg/.claude/worktrees/local-ficha-visita-7c06a5
git log --oneline -4
npx vitest run --maxWorkers=1 src/lib/checklist src/modules/assistencial/evolucao/final.test.ts
# primeiro item: horário de chegada manual (item 1a acima)
grep -rn "horario\|ao_abrir" src/modules/assistencial/checklist src/lib/checklist
```
