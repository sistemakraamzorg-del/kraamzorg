# Avaliação por enfermeira e pipeline em Lista e Tabela (R5)

Itens 41, 42, 43 e 49 da Auditoria 2 (Camila, 02/11). Migration **0067** (só escrita, não aplicada).

## O que foi feito

**42 · Enfermeira na pesquisa.** A pesquisa pública pergunta "Quem cuidou de vocês?" com as enfermeiras das designações aceitas da família (titular e backup, só id, nome e papel). Com uma enfermeira só, ela já vem marcada. A pergunta é opcional, para não perder a nota de quem não lembra o nome. O banco confere cada escolhida contra as designações da própria família e grava em `privado.pos_venda_enfermeira`. Nada da família vai para a URL.

**43 · A enfermeira vê as próprias avaliações.** Rota `/minhas-avaliacoes` no portal da enfermeira (link no Perfil): média, quantas respostas, notas 9 ou 10, notas até 6 e os comentários ("destaque" e "sugestão"), só com o mês. Coordenação e diretoria veem na tela Pós-venda, bloco "Avaliações por enfermeira": resumo de todas e, ao tocar no nome, os comentários dela. Função `api.avaliacoes_enfermeira(profissional_id)`: papel e AAL2, enfermeira só a própria, leitura no log (só ids).

**41 (código).** A tela já lê todas as perguntas de `parametro.pesquisa_perguntas` e desenha os quatro tipos (`escala_0_10`, `sim_nao`, `opcao`, `texto`); não precisou de conserto. Falta só o conteúdo (abaixo).

**49 · Vendas em Kanban, Lista e Tabela.** Abas "Kanban | Lista | Tabela" nas etapas 1 e 2, escolha em `?visao=lista|tabela`. Os filtros (busca, região, classificação, semanas, só as minhas, situação da sessão) valem nas três e a coluna virtual "Sessão não realizada" aparece na Lista e na Tabela (etapa e selo com a situação). Lista: agrupada por etapa, cartões de 44 px, boa em 390 px. Tabela: família, etapa, etiqueta, responsável, última interação e próxima ação; cada cabeçalho ordena (`?ordem=...&dir=asc|desc`) e a tabela rola de lado no celular. Mover de etapa continua no Kanban e na ficha; cada linha abre a ficha da família.

## O que ficou de fora

- Transcrição das perguntas do Google Forms (depende da Edilaine).
- Trocar a escolha da enfermeira depois de enviada (o link vale uma vez).
- Mostrar a avaliação na ficha da profissional (Equipe). Dá para ligar depois com a mesma função.

## Decisões

- Escolha da enfermeira **opcional**. Se a Edilaine preferir obrigatória, é uma linha em `pesquisa_enviar`.
- Média = média do NPS (0 a 10) das respostas em que a enfermeira foi marcada; backup conta igual à titular, com selo "Cobertura" no comentário.
- Sem mínimo de respostas: a enfermeira sabe quais famílias atendeu, então o mês já pode identificar. O corte (ex. mostrar comentário só com 3 respostas) fica para a Edilaine decidir.
- Responsável na Lista e na Tabela: nome vem de `usuarios.listarUsuarios()`; quem não pode listar vê a coluna em branco (comercial vê "Você" nas próprias).
- "Etiqueta" = classificação (quente, morno, frio) no pipeline 1; no pipeline 2, a etiqueta de motivo (aguardando resposta, contrato, pagamento). Família em freio não leva etiqueta de venda.
- Última interação = última atualização da oportunidade (`atualizadoEm`).

## Exemplo de estrutura para as perguntas do Google Forms

`parametro.pesquisa_perguntas` é uma lista JSON. A `nps` e as duas autorizações precisam existir (a função recusa sem elas). Exemplo para acrescentar uma pergunta de cada tipo (texto fictício, a Edilaine troca pelo enunciado do formulário):

```json
[
  {"id":"nps","tipo":"escala_0_10","obrigatoria":true,"texto":"De 0 a 10, o quanto você recomendaria a Kraamzorg a uma pessoa querida?","rotulo_min":"Nada provável","rotulo_max":"Muito provável"},
  {"id":"orientacao","tipo":"escala_0_10","obrigatoria":false,"texto":"De 0 a 10, o quanto as orientações ajudaram?","rotulo_min":"Ajudaram pouco","rotulo_max":"Ajudaram muito"},
  {"id":"pontualidade","tipo":"opcao","obrigatoria":false,"texto":"As visitas aconteceram no horário combinado?","opcoes":[{"valor":"sempre","rotulo":"Sempre"},{"valor":"quase_sempre","rotulo":"Quase sempre"},{"valor":"as_vezes","rotulo":"Às vezes"}]},
  {"id":"destaque","tipo":"texto","obrigatoria":false,"texto":"O que mais fez diferença para vocês nesses dias?"},
  {"id":"sugestao","tipo":"texto","obrigatoria":false,"texto":"Tem algo que a gente poderia fazer melhor?"},
  {"id":"depoimento_autorizado","tipo":"sim_nao","obrigatoria":true,"texto":"Podemos usar o seu depoimento, com o seu primeiro nome, para contar a outras famílias como foi?"},
  {"id":"autorizacao_imagem","tipo":"sim_nao","obrigatoria":true,"texto":"Podemos usar imagens do acompanhamento que vocês compartilharam em nossos materiais?"}
]
```

Regras: `id` em minúsculas com `_`; `destaque` e `sugestao` são os dois campos que aparecem para a enfermeira, então mantenha esses ids; os `valor` de `opcao` são o que fica gravado. Atualizar é um `update` em `public.parametro` (migration nova, não editar a 0024). Cada resposta fica em `pos_venda.respostas`.

## Para testar

```bash
pnpm vitest run --maxWorkers=1 src/modules/crm/pipeline/visoes.test.ts src/lib/dados/demonstracao/avaliacao-enfermeira.test.ts src/modules/operacao/avaliacoes
# pgTAP: supabase/tests/067_avaliacao_enfermeira.sql (19 testes) e o 007 (lista de execute + matriz)
# e2e (não rodados nesta sessão): tests/e2e/p15-p17-pipeline/pipeline-visoes.spec.ts e tests/e2e-evolucao-ocorrencia-nf/avaliacao-enfermeira.spec.ts
```

Manual: `/pipeline?pipeline=1&visao=tabela`; entrar como Enfermeira e abrir `/minhas-avaliacoes`; como Coordenação, `/pos-venda`; família: `/pesquisa/demo-pesquisa-dalia-token-0001` (demonstração).

## Pendências novas

- Edilaine: enunciado e escala das perguntas do formulário atual; se a escolha da enfermeira deve ser obrigatória; se há mínimo de respostas para mostrar comentário.
- Gabriel: colar `~/Downloads/migrations-hml/0067_avaliacao_enfermeira.sql` na homologação (já vem com `begin;` e `commit;`).
