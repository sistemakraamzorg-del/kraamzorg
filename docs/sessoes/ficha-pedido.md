# Ficha de pedido de venda (reunião de 15/10)

Data: 27/10/2026
Branch: `ficha-pedido-venda` (a partir de `drop/redesenho-camila-v2`, 2c509f9). Sem push, sem deploy.
Estado: **WIP, nenhuma linha de código escrita.** A sessão foi encerrada a pedido do Gabriel logo depois da leitura e do desenho. Este documento guarda o desenho para a próxima sessão começar direto pela migration.

## O que ficou pronto

1. Leitura: CLAUDE.md, PRD 6.0 a 6.3, 14, 16; PROMPTS P29 a P32; `docs/sessoes/P29-P30.md`, `P31-P32.md`, `P31-P32-P43-integracoes.md`; migrations 0006, 0018, 0019, 0021 (gatilho `ao_pagar_cobranca`), 0024 (`api.notas_fiscais`).
2. Modelos de contrato lidos no Drive (pasta "Contratos", três `.docx`, não são Google Docs: o `/export?format=txt` não serve; o texto saiu pelo visualizador do Drive, endpoint `/viewer/presspage`). Nada do conteúdo real foi gravado no repositório (os três trazem nome, CPF e endereço de uma cliente real na qualificação e o CPF e o RG do Leonardo).
3. Ambiente de teste do banco nesta máquina (macOS) funcionando, ver "Como retomar".
4. Linha de base do banco: 4815 asserções ok; 7 falhas pré-existentes, todas em `016_seguranca.sql` (tempo de mascaramento acima de 2 s nesta máquina, nada de regra).

## O que já existe e será reaproveitado (não duplicar)

- Formulário seguro `/formulario/[token]` (P30): token de 32 bytes, só o sha256 em `contrato.formulario_token_hash`, validade em `parametro.formulario_contrato`, Turnstile, limite por origem (HMAC do IP) e por contrato, grava `pessoa_dados_contrato`. Funções `public.formulario_contrato_abrir` e `public.formulario_contrato_enviar` (só `service_role`).
- Proposta com pagador separado da gestante (`para_quem = presente`, pessoa `presenteador`), `api.gerar_link_formulario_contrato`.
- Contrato em PDF a partir de `parametro.contrato_modelo` (`src/lib/pdf/contrato-conteudo.ts`), envio à Autentique em três passos (`src/modules/crm/contrato/servico.ts`), webhook com reconsulta.
- Cobrança, link da InfinitePay (`src/lib/integracoes/links-pagamento.ts`), webhook com `payment_check`, baixa única em `privado.cobranca_confirmar`, nota fiscal pendente (fila de `api.notas_fiscais`).

## Desenho decidido (a implementar, nesta ordem)

### 1. Migration `supabase/migrations/0051_ficha_pedido_venda.sql` (escrever, mostrar, não aplicar)

- **Status do pipeline sem enum novo.** `estagio_p2 = ganho` passa a se chamar "Pedido de venda" e `pagamento_confirmado` passa a "Venda realizada" (só rótulo, em `src/modules/crm/pipeline/estagios.ts`). Motivo: `pagamento_confirmado` está em 0013, 0021 (três funções) e 0024; um valor novo de enum exigiria reescrever todas. No fluxo novo `pagamento_confirmado` só é alcançado com contrato assinado e pago (abaixo), então o nome é verdadeiro.
- **Avanço manual:** linhas novas em `privado.transicao_permitida` (comercial, não automáticas): `novo`, `em_conversa_ia`, `qualificado`, `sessao_venda_agendada`, `sessao_venda_realizada`, `nutricao` e `proposta_enviada` para `ganho` (cartão-presente pula qualificação e sessão). Espelhar em `src/lib/dados/demonstracao/transicoes.json` e `estagios.ts`.
- **Colunas:** `contrato.modelo` (`padrao|gemelar|extensao`, padrão pelo `pacote.gemelar`), `contrato.forma_pagamento` (`pix|cartao`), `contrato.condicoes_especiais` (texto até 2000, edição caso a caso), `contrato.ficha` (boolean: a ficha escolhe pacote e forma), `contrato.aprovado_em`, `contrato.aprovado_por`; `pessoa_dados_contrato.estado_civil` e `.profissao`, as duas em `privado.auditoria_coluna_sensivel` (fonte existente, ver check de 0021).
- **Parâmetro novo** `ficha_pedido` = `{"pix_desconto_pct": 5}`; cartão em até `pacote_versao.parcelas_max_sem_juros` (o kz-ajustes muda para 4). Taxa: a da cidade da família (o kz-ajustes faz a proporcional; o Leonardo pode editar na revisão).
- **`api.gerar_link_ficha_pedido(oportunidade_id, para_quem, pagador_pessoa_id, pagador_nome, gestante_nome)`:** aceita P1 aberto ou P2 `proposta_enviada|em_negociacao|ganho`; leva a `ganho`; cria o contrato (pacote provisório: o de interesse ou o primeiro ativo com o mesmo `gemelar`), `ficha = true`; cria a gestante se não houver (`gestante_nome`) e o presenteador; termina chamando `api.gerar_link_formulario_contrato` (token, tarefa, texto `formulario_contrato`).
- **Formulário:** mover `public.formulario_contrato_abrir` e `_enviar` para `privado` com `alter function ... set schema privado` (não renomear: o plpgsql usa o nome da função para qualificar parâmetros) e criar wrappers `public.*` com a mesma assinatura. Com `contrato.ficha`, o abrir devolve pacotes vigentes, `pix_desconto_pct`, taxa e DPP atual; o enviar valida antes `ficha.estado_civil`, `ficha.profissao`, `ficha.dpp` (hoje menos 60 dias a hoje mais 300), `ficha.pacote_versao_id` (vigente) e `ficha.forma_pagamento`, chama a base e, recebido, grava estado civil e profissão, `familia.dpp`, e recalcula pacote, valor, desconto Pix, parcelas, modelo e forma no contrato (e `oportunidade.plano_interesse_pacote_id`, `pagamento_preferido`). Sem `ficha`, comportamento atual intacto (testes 018 seguem valendo).
- **`api.pedido_venda(familia_id)`** (leitura da tela, volatile, `registrar_leitura` de `pessoa_dados_contrato`, CPF mascarado), **`api.revisar_pedido_venda(...)`** (pacote, forma, modelo, taxa, desconto, condições especiais, motivo; antes do envio; apaga a aprovação), **`api.aprovar_pedido_venda(contrato_id)`**, **`api.pedido_cobranca(contrato_id)`** e **`api.pedido_registrar_link(cobranca_id, url, slug)`** (comercial e diretoria, AAL2).
- **Cobrança antes da assinatura:** `create or replace privado.cobranca_gerar` aceita contrato aprovado em `gerado|enviado`; com cobrança já existente, ainda anda o P2 `assinado -> cobranca_gerada` e, se já paga, chama o novo `privado.venda_realizada`.
- **Venda realizada só com os dois fatos:** `create or replace privado.cobranca_confirmar` com o rabo (nota fiscal pendente, P2 até `pagamento_confirmado`, tarefa `pagamento_confirmado`/`_34s`) extraído para `privado.venda_realizada(cobranca_id, via, primeira)`, chamado só com contrato assinado. Pago antes de assinar: a baixa grava, a nota não entra na fila; ao assinar, `cobranca_gerar` completa. Atenção: o gatilho `ao_pagar_cobranca` (0021) abre acompanhamento e pré-natal já no pagamento, mesmo sem assinatura [confirmar: Leonardo, se aceita].
- **`create or replace api.dados_para_contrato`** devolvendo estado civil, profissão, modelo, forma e condições especiais.
- Grants, revokes e a trava de `api` (security definer, search_path vazio, só authenticated). pgTAP novo `supabase/tests/051_ficha_pedido_venda.sql`.

### 2. Modelo de contrato (parâmetro `contrato_modelo`, upsert na 0051, tirar do seed e da demonstração)

Os três `.docx` são o mesmo contrato com duas diferenças: o **gemelar** fala em "recém-nascidos" e "bebês" no parágrafo primeiro da cláusula primeira; a **extensão** troca a cláusula quinta por "extensão de mais N dias consecutivos, atendimento diário de 3h", sem teleconsulta. Estrutura: qualificação das partes (contratante com nacionalidade, estado civil, profissão, CPF, endereço; contratada Kraamzorg Brasil Ltda com CNPJ, endereço e representante), cláusulas primeira a sétima (objeto com três parágrafos; execução; obrigações da contratada I a VI; obrigações da contratante I a V e parágrafo; valor e pagamento com pagamento na assinatura por link e devolução de 50% antes do início; confidencialidade LGPD; responsabilidade, foro de São Paulo/SP) e o Anexo I com as quatro listas (mãe, bebê, amamentação, família).

Formato a estender em `src/lib/pdf/contrato-conteudo.ts` e `mapeamento-contrato.ts`, compatível com o atual: cláusula com `paragrafos[]`, `itens[]`, `modelos[]` (filtro por modelo) e `condicoes_especiais: true`; valores com `forma_pix` e `forma_cartao`; linhas de estado civil e profissão na parte contratante. Títulos sem travessão ("Cláusula primeira. Objeto"). `aprovado: false` até o Leonardo ler um PDF gerado. CPF e RG do representante ficam fora do repositório: a diretoria preenche em `parametro.contrato_kraamzorg` na homologação.

### 3. App

1. Rótulos e transições do pipeline (acima).
2. Formulário (`src/modules/crm/formulario`): etapa "Pacote e pagamento" com seleção (cartões dos pacotes, Pix com 5% ou cartão em até Nx sem juros), estado civil (seleção), profissão e DPP em "Sobre você"; validação espelhada em `validacao.ts`; textos novos de ajuda em `mensagem_modelo` (`formulario_ajuda_pacote`, `formulario_ajuda_pagamento`, `formulario_ajuda_dpp`, rascunho) com paridade no `venda-fixtures.ts`.
3. Tela `/familias/[id]/pedido` (comercial): gerar o link da ficha (própria ou presente com o nome de quem presenteia), texto do WhatsApp pelo adaptador de mensageria; ficha recebida para revisão; edição das condições; "Aprovar e enviar", que encadeia `gerarContrato`, `enviarContratoParaAssinatura`, `api.pedido_cobranca`, InfinitePay e `api.pedido_registrar_link`, cada passo idempotente para repetir depois de uma falha; depois, situação de assinatura e pagamento.
4. Repositórios Supabase e demonstração com os métodos novos.
5. Vitest dos cálculos, validação, conteúdo do contrato (modelos padrão, gemelar, extensão, presente) e das ações; fetch interceptado, nada contra API real.

## Decisões tomadas

- Reaproveitar formulário seguro, contrato, Autentique e cobrança em vez de uma tela nova paralela.
- Status como rótulo de estágios existentes (motivo acima).
- Estado civil, profissão, DPP, pacote e forma só são pedidos quando o contrato nasceu da ficha (`contrato.ficha`); o caminho da proposta antiga segue igual.
- Link de pagamento com o valor da forma escolhida (Pix já com 5%; cartão sem desconto) [confirmar: Leonardo, a InfinitePay deixa pagar com cartão um link de Pix].

## Pendências que dependem do Gabriel ou da Kraamzorg

- Revisar e aplicar a 0051 (quando existir).
- [confirmar: Leonardo] modelo adaptado (`aprovado`), pagamento antes da assinatura abrir o pré-natal, link único por forma.
- Representante legal (CPF e RG) e dados da empresa em `parametro.contrato_kraamzorg` na homologação.
- Combinar com o kz-ajustes: 4x (`parcelas_max_sem_juros`), Pix 5% (hoje duplicado entre `condicao_comercial` "Pix à vista" e o novo `ficha_pedido`) e a taxa proporcional.

## Como retomar

Postgres local (macOS, sem Docker): o Postgres 16 do Homebrew não tem pgvector, use o 17; não há `pg_prove`, então os testes rodam por psql.

```bash
export LC_ALL=en_US.UTF-8 LANG=en_US.UTF-8 PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(id -un) PGDATA=/tmp/kz-pg17-ficha PGPORT=54451
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
```

Para os testes pgTAP sem `pg_prove`, rodar cada `supabase/tests/*.sql` com `$PG_BIN/psql -X -h 127.0.0.1 -p $PGPORT -U postgres -d kraamzorg -At -f <arquivo>` e contar as linhas `not ok`.

Primeiro passo ao voltar: escrever a `0051_ficha_pedido_venda.sql` conforme a seção 1.
