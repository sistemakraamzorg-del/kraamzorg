# Base única de médicos, CRM e CREMESP (Auditoria 2, itens 45, 46 e 47; N-08)

Branch `r5-medicos`, cortado de `r4-junto` (d3d3e22). Migration `0064_base_medicos.sql`, só escrita, nunca aplicada.

## O que foi feito

- **Base única (item 45).** `public.medico` já tinha os dois usos (PRD 6.2): sem família é a base (até aqui só os parceiros do P50), com família é o contato do médico naquela família, que a evolução, o checklist do último dia e a aprovação usam. Não há tabela nova. A base passa a ter também os médicos assistentes, e o contato da família ganha `base_id`, o elo com a base. Escolher na família liga sem copiar nem duplicar a base.
- **Busca por nome e sobrenome.** Cada palavra do termo no nome, em qualquer ordem, sem acento e sem "Dr." ou "Dra." na frente; termo só com números procura o CRM.
- **CRM e CREMESP (item 46).** CRM opcional, só números, com UF obrigatória quando há CRM, único por UF na base. O tipo `classificacao_medico` fica em `privado`, como `estado_parceiro` (o teste de estrutura conta os enums de `public`). O link de conferência mora em `parametro.medicos_conferencia`: SP abre o Guia Médico do CREMESP, as outras UFs a busca de médicos do CFM, sempre numa aba nova. O sistema não consulta nem raspa o site. Os dois endereços responderam 200 em 03/11.
- **Parceiro x assistente (item 47).** `classificacao` (`parceiro` ou `assistente`) na base. Classificar como parceiro cria a linha de relacionamento do P50 (aparece em Parceiros médicos); passar a assistente encerra o relacionamento sem apagar o histórico. O cadastro antigo de parceiros continua igual e entra na base como parceiro.
- **Elo automático.** Nome digitado (entrevista offline, último dia) igual ao de um único médico da base liga sozinho; homônimos desempatam pela especialidade e, na dúvida, ficam sem elo. Trocar o nome do contato para outro médico desfaz o elo. Corrigir o nome na base corrige os contatos ligados.
- **Funções** (`api`, papel e AAL2, ADR 0002 atualizado): `medicos_buscar`, `medico_salvar`, `medico_ligar_familia`, `familia_medicos`. Comercial, coordenação e diretoria. As colunas novas ficam fora do `grant` de escrita direta. Log só com ids e a classificação; `medico.crm` entra na lista de colunas ocultas do log.
- **Telas.**
  - `/medicos` (Médicos, no menu do comercial e da diretoria ao lado de Parceiros médicos, e da coordenação ao lado de Pré-natal): busca, filtro parceiro ou assistente, Editar, cadastro com CRM, UF e o link do Guia Médico.
  - Ficha da família: cartão "Médicos da família" na coluna da direita, com o elo, o CRM e a classificação, mais "Escolher da base de médicos" como obstetra, pediatra ou outro.
  - Entrevista pré-natal: "Escolher da base de médicos" logo acima do nome do obstetra e do nome do pediatra. Escolher liga o médico e preenche o nome (e o telefone da base, só se o campo estiver vazio) pelo motor offline, como se fosse digitado. Os campos saem da definição aprovada (destino `medico.*`), sem id escrito no código; nenhum campo clínico mudou.
- **N-08.** O aviso da tela de parceiros (`parceiros_aviso_vedacao`) não cita mais "brinde" nem "desconto": "A Kraamzorg não paga comissão nem qualquer contrapartida financeira por indicação de paciente...". Atualizado na migration (homologação) e no seed. **Texto a validar com o Leonardo e o jurídico** (PRD 22, O-14).
- **Modo demonstração** espelha as mesmas regras (dois assistentes fictícios, com CRM de zeros à frente, que não existe).

## O que ficou de fora

- Na demonstração, o cartão da família mostra só os médicos ligados por esta tela; os contatos do checklist e da evolução moram em outras lojas da demonstração. No banco real o cartão mostra todos.
- Desligar um médico da família pela tela (sem pedido; o contato muda trocando a escolha).
- Índice de texto para a busca: a base tem dezenas de médicos. Com milhares, `gin_trgm` em `privado.medico_nome_chave(nome)`.
- `src/lib/db/types.ts` não foi regerado (as funções `api` são chamadas por `rpcPendente`).
- Playwright não foi rodado nesta sessão (pedido da sessão principal); o spec está escrito.

## Decisões

- Sem tabela nova: a base é o próprio `medico` sem família, que os relatórios e a aprovação já leem pelo contato da família. Nada que já funcionava mudou de lugar.
- Ligar a um contato que já existe mantém o telefone e o e-mail dados pela família; a base só completa o que falta.
- Recusa de duplicado: o mesmo nome (comparado sem acento e sem "Dr.") na mesma especialidade, ou o mesmo CRM na mesma UF.

## Pendências novas

- [confirmar: Leonardo e jurídico] texto neutro do aviso de parceiros e que tipo de agradecimento ou brinde é aceito (PRD 22, O-14).

## Verificado nesta sessão

- pgTAP inteiro no banco sem Docker, depois de `resetar.sh`: 51 arquivos, 5166 testes, todos passando (064 novo; 007 e 027 atualizados para a 0064).
- `tsc --noEmit`, ESLint dos arquivos mexidos e Vitest dos módulos mexidos (navegação, demonstração, mapeamento Supabase, médicos, pré-natal, formulário de instrumentos, ficha, casca, tour), com `--maxWorkers=1`.

## Como testar

```bash
supabase/sem-docker/scripts/resetar.sh
perl .../pg_prove --host 127.0.0.1 --port 54521 --dbname kraamzorg --username postgres supabase/tests/*.sql
npx vitest run src/lib/dados/demonstracao/medicos.test.ts src/lib/dados/supabase/relacao.test.ts src/modules/medicos src/modules/operacao/prenatal src/lib/navegacao
npx playwright test -c playwright.relacao.config.ts tests/e2e-relacao/medicos.spec.ts
```

Roteiro manual (demonstração, celular 390 px e computador):

1. Entre como Comercial, abra Médicos e procure "obstetra assistente": aparece a médica com "CRM 0000123/SP" e o link "Conferir no Guia Médico do CREMESP", que abre outra aba.
2. Cadastre um médico com CRM e UF; cadastre de novo com o mesmo nome sem acento: a tela recusa e pede para usar o que existe.
3. Entre como Coordenação, abra uma família, "Médicos da família", escolha como obstetra e procure o médico: ele aparece com o CRM.
4. Na entrevista pré-natal, etapa de médicos, toque em "Escolher da base de médicos" acima do nome do obstetra: o nome preenche sozinho e sobe como os outros campos.

## Homologação

`~/Downloads/migrations-hml/0064_base_medicos.sql`, com `begin; ... commit;`. Não depende das 0060, 0061 e 0063 (só de 0001, 0013 e 0027, que já estão no ar).
