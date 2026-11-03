# Ficha de pedido de venda (reunião de 15/10)

Data: 27/10/2026
Branch: `ficha-pedido-venda` (a partir de `drop/redesenho-camila-v2`, 2c509f9). Sem push, sem PR, sem deploy.
Estado: **implementado, migration escrita e não aplicada em banco remoto.** Commits WIP por parte, de `b0ec025` em diante.

## O que foi feito

### 1. Banco: `supabase/migrations/0051_ficha_pedido_venda.sql` (escrita, testada no Postgres local, não aplicada em remoto)

- **Colunas:** `contrato.modelo` (`padrao|gemelar|extensao`), `contrato.forma_pagamento` (`pix|cartao`), `contrato.condicoes_especiais` (até 2000), `contrato.ficha`, `contrato.aprovado_em`, `contrato.aprovado_por`; `pessoa_dados_contrato.estado_civil` e `.profissao`. Texto com check, não enum: são atributos, não estados de máquina, e o teste 004 trava os enums de `public` em 52. Estado civil, profissão e condições especiais entram em `privado.auditoria_coluna_sensivel` (fonte `prd_13`): o log guarda "[oculto]" e HMAC.
- **Transições manuais (comercial):** `novo`, `em_conversa_ia`, `qualificado`, `sessao_venda_agendada`, `sessao_venda_realizada` e `nutricao` direto para o P2 `ganho`. Espelhadas em `transicoes.json` e `estagios.ts`.
- **Rótulos (só tela, sem enum novo):** `ganho` = "Pedido de venda"; `pagamento_confirmado` = "Venda realizada".
- **Parâmetros:** `ficha_pedido = {"pix_desconto_pct": 5}`; `contrato_modelo` com o modelo adaptado (upsert na migration; saiu do seed). Parcelas do cartão sempre de `pacote_versao.parcelas_max_sem_juros` (a 0050 do kz-ajustes muda para 4); nenhum número fixo no código.
- **Taxa:** `privado.ficha_taxa(cidade, dias)` usa `privado.taxa_deslocamento` (proporcional, 0050) quando ela existe; sem ela, a taxa cheia da cidade. Não depende da ordem de merge.
- **Formulário seguro:** `public.formulario_contrato_abrir` e `_enviar` foram para `privado` (`alter function ... set schema`, mesmo nome) e ganharam invólucros em `public` com a mesma assinatura. Com `contrato.ficha`: o abrir devolve `ficha` (pacotes vigentes com a taxa por pacote, desconto do Pix, escolha atual, DPP); o enviar valida antes `ficha.estado_civil`, `ficha.profissao`, `ficha.dpp` (hoje menos 60 a hoje mais 300), `ficha.pacote_versao_id` (vigente) e `ficha.forma_pagamento` sem consumir o token, chama a base e grava estado civil, profissão, `familia.dpp` e recalcula o contrato (`privado.ficha_aplicar`). Sem ficha, comportamento antigo (018 segue verde).
- **api:** `gerar_link_ficha_pedido`, `pedido_venda` (CPF e e-mail mascarados, grava a leitura), `revisar_pedido_venda` (motivo obrigatório, sem travessão nas condições, só antes de gerar o contrato e a cobrança, apaga a aprovação), `aprovar_pedido_venda`, `pedido_cobranca`, `pedido_registrar_link`. Comercial e diretoria, AAL2, trava da `api` no fim da migration.
- **Cobrança e venda:** `privado.cobranca_gerar` aceita pedido aprovado em `gerado|enviado`; `privado.cobranca_confirmar` grava a baixa e só realiza a venda (`privado.venda_realizada`: nota pendente, P2 `pagamento_confirmado`, tarefa à família) com o contrato assinado; pago antes de assinar, a venda se realiza quando a assinatura chega (`cobranca_gerar` chamado pela automação `pos_assinatura`).
- **Contrato:** `contrato_etapa` ganhou `aguardando_aprovacao`; `api.dados_para_contrato` recusa `pedido_sem_aprovacao` e devolve modelo, forma, condições, estado civil e profissão.
- **pgTAP:** `supabase/tests/051_ficha_pedido_venda.sql` (70 asserções); 006 e 007 atualizados (contagem de transições e lista de execute). ADR 0002 atualizado.

### 2. Modelo de contrato

Os três modelos da pasta "Contratos" do Drive (`1cKcSme85_8S4EFc0sujLGkAjO7Zq2txk`): **CONTRATO - 1 BEBÊ.docx** (padrão), **CONTRATO GEMELAR.docx** e **CONTRATO EXTENSÃO.docx**. O de bebê único **existe** na pasta (data 21/10); entrou como `padrao`, sem cláusula inventada. O gemelar só muda para o plural ("recém-nascidos", "bebês"), a extensão troca o objeto da cláusula quinta e não tem teleconsulta. Nada de nome, CPF, RG ou endereço real entrou no repositório.

Formato (compatível com o antigo): cláusula com `paragrafos[]`, `itens[]`, `paragrafos_finais[]` e `grupos[]` (Anexo I); trecho com `modelos` e `condicoes_especiais`; valores com `forma_pix` e `forma_cartao`; `preambulo`. `src/lib/pdf/contrato-conteudo.ts`, `contrato-documento.tsx` e `src/lib/dados/mapeamento-contrato.ts` estendidos; parte contratante com estado civil e profissão; contratada com representante só quando `contrato_kraamzorg.representante_nome`/`representante_documento` estão cadastrados. `aprovado: false`. A fixture da demonstração é conferida contra a migration.

### 3. App

- Formulário (`src/modules/crm/formulario`): etapa "Pacote e pagamento" (pacotes, Pix com o desconto e cartão em até N vezes, com o total de cada um), estado civil, profissão e DPP em "Sobre você"; validação espelhada; textos novos em rascunho no seed (`formulario_ajuda_pacote`, `_pagamento`, `_dpp`, `_profissao`) com paridade na demonstração.
- Tela `/familias/[id]/pedido` (`src/modules/crm/pedido`): link da ficha (própria ou presente, nome da gestante quando falta), texto do WhatsApp pelo adaptador de mensageria e "Enviei"; ficha recebida para revisão (pacote, forma, modelo, taxa, desconto, condições, motivo) com resumo; "Aprovar e enviar" encadeia aprovar, gerar, enviar à Autentique, cobrança e link da InfinitePay, cada passo idempotente (tocar de novo continua de onde parou); depois, a situação de assinatura e pagamento. Atalho na ficha da família; aviso no painel do contrato quando a ficha espera aprovação.
- Repositórios: `src/lib/dados/supabase/pedido.ts` e `src/lib/dados/demonstracao/pedido.ts` (demonstração com cobrança antes da assinatura e venda só com os dois fatos). `src/lib/db/types.ts` ganhou as seis funções à mão (regerar quando houver Docker).
- Vitest: cálculo do pedido, validação da ficha, conteúdo do contrato (padrão, gemelar, extensão, Pix, cartão, condições, presente, representante), mapeamento, demonstração de ponta a ponta e as ações com Autentique e InfinitePay de mentira.

### 2b. Modelos oficiais e dados da empresa (30/10, migration 0058, escrita e não aplicada)

Os três docx da pasta Contratos (atualizada em 27/10: bebê único, gemelar, extensão) foram lidos linha a linha contra `parametro.contrato_modelo`. O texto das cláusulas, o Anexo I, o foro e as partes já batiam com o Drive; as cláusulas não foram reescritas. O que mudou (`supabase/migrations/0058_contrato_modelos_oficiais.sql`, `$modelo$` conferido pelo teste `contrato.test.ts`):

- Valor e dias por extenso, como nos modelos: "R$ 8.100,00 (oito mil e cem reais)", "12 (doze) dias" (`src/lib/pdf/extenso.ts`; variáveis `{total_extenso}`, `{dias_extenso}`).
- Carga diária "03h00min" (`{horas_por_visita_hm}`) e "+ 1 teleconsulta de pré-natal" (antes "3 horas, mais 1").
- Preâmbulo na redação do Drive ("As partes resolvem celebrar...").
- Versão do modelo "Kraamzorg 2026-10-27"; `aprovado` segue `false`.
- `parametro.contrato_kraamzorg`: razão social KRAAMZORG BRASIL LTDA, CNPJ 65.294.246/0001-69 e endereço (Rua Doutor Fadlo Haidar, 75, Sala 66, Vila Olímpia, São Paulo/SP, CEP 04545-050), por mescla (`||`): `signatario_*` e `representante_*` preenchidos à mão no banco ficam. Seed e fixture da demonstração atualizados (o seed ganhou `on conflict` nessa linha).

Diferenças que ficam de propósito (decisão da Kraamzorg pendente):
- Travessão trocado: "CLÁUSULA PRIMEIRA – OBJETO" virou "Cláusula primeira. Objeto"; "CLÁUSULA TERCEIRA – OBRIGAÇÕES DA CONTRATADA – PRESTADORA" virou "..., prestadora de serviços"; "PROTOCOLO – ANEXO I" virou "protocolo do Anexo I"; "ANEXO I – PROTOCOLO" virou "Anexo I. Protocolo".
- Erros do docx corrigidos: "novencetos", "R$6.700,00 reais", "a contratada o valor de" (gemelar), "correspondente a extensão" (extensão), "6(seis)", vírgula depois de "CONTRATANTE" no parágrafo segundo da cláusula quinta (padrão).
- Qualificação das partes: o docx escreve em prosa ("brasileira e inscrita no CPF/MF..."); o sistema imprime blocos Nome, CPF, Endereço, com estado civil e profissão. Nacionalidade não é gravada, então não sai.
- Representante da contratada (nome, RG, CPF): o docx traz; o sistema só imprime se `representante_nome` e `representante_documento` forem cadastrados no banco (dado pessoal, fora do repositório).
- Assinatura: o docx diz "02 vias" (e "duas testemunhas" no gemelar); o sistema assina pela Autentique, com a testemunha só quando a contratante indicar.
- Data "São Paulo, DD de MÊS de AAAA" do docx: o PDF traz a data de emissão no rodapé.
- Valor extenso e prosa saem do modelo; valores da tabela (pacote, desconto, taxa, total, forma) continuam como bloco sob a cláusula quinta.

PDFs de exemplo com dados fictícios (um por modelo): `~/Downloads/contratos-exemplo/`. SQL para o SQL Editor da homologação: `~/Downloads/migrations-hml/0058_contrato_modelos_oficiais.sql`.

### 2c. Cláusula trocada caso a caso (03/11, Auditoria 2 item 9, migration 0065, escrita e não aplicada)

Branch `r5-contrato-caso` (de `r4-junto` em d3d3e22). O que a reunião de 15/10 pediu: na ata, 5.2, o Leonardo "precisa de liberdade para montar um contrato manual quando necessário, sem que o sistema o impeça" (no mesmo trecho, o pacote de 8 dias vendido na semana); ação 9, "permitir edição customizada das condições no contrato padrão, caso a caso"; nas anotações da Camila, "possibilidade de editar condições no contrato de forma customizada". Não pede um editor de modelo nem cláusula nova: pede ajustar o texto de um contrato só. O desenho segue isso.

- **Banco** (`supabase/migrations/0065_contrato_clausulas_caso_a_caso.sql`): `contrato.clausulas_alteradas` (jsonb `{título da cláusula: texto}`), auditada como sensível ("[oculto]" e HMAC no log). `parametro.contrato_clausulas = {"max_caracteres": 6000}`. `api.clausulas_do_pedido` (comercial e diretoria, AAL2) devolve as cláusulas do modelo, as trocadas, se a janela está aberta e se quem lê pode trocar. `api.alterar_clausula_pedido(contrato_id, clausula, texto, motivo)`: só a diretoria, AAL2; cláusula pelo título do modelo vigente; sem travessão; até o limite; motivo obrigatório; só com a ficha recebida e antes de gerar o contrato e a cobrança, em família sem freio; texto vazio volta ao modelo; apaga a aprovação; evento (com o motivo) e log com a cláusula e "alterada" sim ou não, nunca o texto. `api.aprovar_pedido_venda`: cláusula trocada também pede a diretoria (mesma trava da 0056, `venda:pedido_precisa_diretoria`). `api.dados_para_contrato` devolve `clausulas_alteradas`. Mesmas assinaturas e grants nas redefinidas; teste 007 e ADR 0002 atualizados; pgTAP novo `supabase/tests/065_contrato_clausulas_caso_a_caso.sql` (29 asserções).
- **PDF** (`src/lib/pdf/contrato-conteudo.ts`): o texto trocado substitui o corpo da cláusula (parágrafos, itens e grupos), em parágrafos separados por linha em branco, com as variáveis do modelo valendo (`{total_extenso}`, `{dias_extenso}`, `{pacote}`...). O quadro de valores da cláusula quinta continua calculado do pedido. Recusa travessão e cláusula trocada que não existe mais no modelo (troca de versão). O modelo em `parametro.contrato_modelo` não muda.
- **Tela** (`/familias/[id]/pedido`, `src/modules/crm/pedido/componentes/clausulas-contrato.tsx`): na revisão, abaixo da ficha, "Cláusulas deste contrato", uma por linha (abre ao tocar). A diretoria vê o texto do modelo (ou o trocado) num campo, escreve o motivo e salva "só neste contrato", ou "Voltar ao texto do modelo". O comercial vê o texto que vai sair e o aviso de que só a diretoria troca. Selo "Trocada neste contrato". Depois de gerado o contrato, o bloco some.
- **Demonstração** espelhando (`src/lib/dados/demonstracao/pedido.ts`, mesmo mapeamento do banco); parâmetro com paridade conferida contra a 0065.
- **Testes**: Vitest em `src/lib/pdf/contrato.test.ts` (troca com variáveis, Anexo I, recusas, texto da tela, PDF) e `src/lib/dados/demonstracao/pedido.test.ts` (só a diretoria, recusas, aprovação, volta ao modelo); e2e escrito e não rodado: `tests/e2e/p29-p30-venda/clausulas-contrato.spec.ts` (Família Teste Estrela).
- **Exemplo**: `~/Downloads/contratos-exemplo/contrato-exemplo-clausula-trocada.pdf` (dados fictícios, pacote de 8 dias, horário das visitas na cláusula segunda e pagamento em duas parcelas na cláusula quinta). SQL da homologação: `~/Downloads/migrations-hml/0065_contrato_clausulas_caso_a_caso.sql`.

Decisões: a chave é o título da cláusula (o modelo não tem id e os títulos são únicos); a troca é da cláusula inteira, não de um item, porque o campo já vem com o texto do modelo e editar uma linha dentro dele é o mesmo gesto; uma cláusula trocada sai só com parágrafos (lista e grupos do Anexo I viram parágrafos); a cláusula nova (inexistente no modelo) fica de fora: para isso servem as condições especiais e, se virar regra, um modelo novo.

## Decisões tomadas

- Reaproveitar formulário seguro, contrato, Autentique e cobrança; o pedido é uma tela nova por cima deles.
- A ficha substitui a condição da proposta: ao gerar o link, a oportunidade perde condição e desconto, que passam a morar no contrato e são conferidos na revisão.
- Taxa e desconto editáveis na revisão; desconto em branco = o do Pix pela regra.
- A revisão só vale antes de gerar o contrato; depois, mudança passa pelo financeiro.
- Mover o cartão para "Pedido de venda" pelo menu do pipeline continua possível (transição manual), mas não gera a ficha: a tela do pedido aceita P2 `ganho` para gerar o link.

## Pendências

Do Gabriel:
- Revisar o SQL da 0051 e aplicar (`supabase db push`) só depois da revisão. Ela não redefine `api.proposta` nem `api.salvar_proposta` (as da 0050 continuam valendo).
- Regerar `src/lib/db/types.ts` com `supabase gen types` (as seis funções novas foram escritas à mão).
- Rodar `pnpm e2e:offline` e um roteiro manual no celular (não rodei e2e, por causa da carga na máquina).

[confirmar: Leonardo]:
- Aprovação do modelo adaptado (`contrato_modelo.aprovado`) depois de ler um PDF gerado.
- Valor por extenso: os modelos trazem "R$ 8.100,00 (oito mil e cem reais)"; o sistema imprime só o valor ("R$ 8.100").
- "Assinam em 02 vias" foi trocado por assinatura eletrônica na Autentique; o gemelar fala em duas testemunhas, os outros não.
- Qualificação: os modelos atuais trazem nacionalidade ("brasileira") e não trazem estado civil nem profissão; o sistema pede estado civil e profissão (desenho) e não imprime nacionalidade.
- Parágrafo terceiro da cláusula quinta para as condições especiais ("Condições especiais desta contratação: ...").
- Variante de presente: a cláusula de pagamento usa o texto do modelo provisório e a devolução de 50% a quem pagou.
- Extensão: qual pacote representa a extensão (o modelo usa os dias do pacote escolhido).
- Pagamento antes da assinatura: o gatilho `ao_pagar_cobranca` (0021) já abre acompanhamento e consulta pré-natal no pagamento, mesmo sem assinatura.
- Link único por forma: o link sai com o valor da forma escolhida (Pix com desconto, cartão sem); confirmar se a InfinitePay deixa pagar com cartão um link de Pix.

- Foro: os três modelos elegem a Comarca de São Paulo/SP com renúncia expressa; o revisor apontou risco de abusividade em contrato de consumo (CDC arts. 51 e 101). Texto mantido como está no Drive.
- Desconto manual na revisão: resolvido pela 0056 (30/10, pela regra da Revisão 1, PRD C-04 e 11.12). Desconto acima do da forma ou taxa abaixo da tabela: só a diretoria aprova (`venda:pedido_precisa_diretoria`). Dentro da regra, o comercial aprova sozinho.

Riscos que ficaram (revisão do fim da sessão):
- Link da InfinitePay sem reserva no banco: dois cliques simultâneos, ou uma falha entre criar o link e registrar, podem deixar dois links vivos (o mesmo vale hoje na tela da cobrança do financeiro). Correção futura: reserva como a da Autentique.
- Aprovação sem conferir versão: se outra pessoa revisar entre a leitura da tela e o "Aprovar e enviar", vale o que estiver gravado. A tela já trava o botão com a revisão local não salva.

Corrigido depois da revisão: freio no invólucro do formulário (link de família em bloqueio responde inválido antes de validar a ficha), lock do contrato na baixa (assinatura e pagamento simultâneos), freio em `api.pedido_cobranca`, motivo da revisão fora do log (vai no evento), desconto manual pré-preenchido na revisão.

Da 0065 (cláusula caso a caso):
- Gabriel: revisar e aplicar a 0065 (SQL em `~/Downloads/migrations-hml/`); regerar `src/lib/db/types.ts` (as duas funções novas foram escritas à mão); rodar o e2e `clausulas-contrato.spec.ts` com os outros da venda.
- [confirmar: Leonardo] quem troca cláusula: hoje só a diretoria (o comercial vê e não aprova sozinho). Se o Leonardo entra como comercial, ele precisa do papel diretoria também.
- [confirmar: Leonardo] limite de 6.000 caracteres por cláusula e cláusula trocada saindo só em parágrafos.

Da Kraamzorg (homologação, fora do repositório):
- `parametro.contrato_kraamzorg`: razão social, CNPJ, endereço, `representante_nome` e `representante_documento` (CPF e RG do representante só no cofre e no banco).

Com o kz-ajustes (`claude/local-ajustes-revisao1-0420c4`):
- 4x em `pacote_versao` (0050); aqui nada fixa o número.
- Pix 5% duplicado entre `condicao_comercial` "Pix à vista" e `parametro.ficha_pedido`: escolher uma fonte.
- Taxa proporcional: `privado.ficha_taxa` usa `privado.taxa_deslocamento` assim que a 0050 estiver no banco.

## Como testar

Postgres local (macOS, sem Docker, Postgres 17 do Homebrew; sem `pg_prove`, os testes rodam por psql):

```bash
export LC_ALL=en_US.UTF-8 LANG=en_US.UTF-8 PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(id -un) PGDATA=/tmp/kz-pg17-ficha PGPORT=54451
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
for f in supabase/tests/*.sql; do $PG_BIN/psql -X -h 127.0.0.1 -p $PGPORT -U postgres -d kraamzorg -At -f $f | grep -c '^not ok'; done
nice pnpm vitest run --maxWorkers=2 src/modules/crm/pedido src/lib/dados/demonstracao/pedido.test.ts src/lib/pdf/contrato.test.ts src/modules/crm/formulario
```

Roteiro manual (demonstração): família em P1, `/familias/<id>/pedido`, gerar o link, abrir `/formulario/<token>`, preencher com escolha de pacote e Pix, voltar ao pedido, revisar, "Aprovar e enviar", simular pagamento e assinatura no contrato e ver "Venda realizada".
