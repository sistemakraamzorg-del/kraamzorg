# R12 · Cadências B, G e H em agente.followups_devidos

Pedido: escolher, em `agente.followups_devidos`, os textos das cadências B (decisão do casal), G (reserva antecipada e retorno às 20 semanas) e H (presente, abertura), seguindo o critério do PRD. Onde o PRD não define o critério, a cadência fica fora e vira pendência.

## Resultado

Nenhuma migration nova. `agente.followups_devidos` (corpo da 0094) não muda, e nenhuma das três cadências entra nele. O PRD não traz o critério de nenhuma delas, e para B e H o banco também não tem o dado que o texto precisa. Escolher por palpite mandaria mensagem a família real com regra inventada.

## Por que cada uma ficou fora

**B, decisão do casal** (`cadencia_b_na_hora`, `_d1`, `_d3`, `_d7`)
- O PRD só trata "vou falar com meu marido" no prompt (tabela de casos de teste, "Vou falar com meu marido"; `n8n/prompts/isadora-system.md`, objeções): a Isadora responde na hora, na conversa. Não há regra de quando o D+1, D+3 e D+7 de B entram nem como se relacionam com a cadência A (D-34: no máximo quatro toques e nunca dois no mesmo dia).
- Não existe marco `decisao_casal`: `agente.atualizar_ficha` aceita só `parceiro_participa` (sobre a reunião) e `registrar_marco` não tem esse marco. Sem dado, o banco não sabe que a família está nessa situação.
- `cadencia_b_d1` usa `{parceiro}`, e nenhuma coluna guarda o nome do parceiro. `privado.aplicar_texto` troca variável sem valor por vazio, e a mensagem sairia com buraco.
- `cadencia_b_na_hora` usa `{opcao_1}` e `{opcao_2}`, que só existem depois de consultar a agenda (fluxo 4); é resposta de conversa, não retorno.

**G, reserva antecipada** (`cadencia_g_toque_1`, `cadencia_g_26_semanas`)
- A regra de quem quer reservar antes de 28 semanas é `[confirmar]` no PRD (3.6, C-06). "DPP distante" não tem número em lugar nenhum.
- O retorno às 20 semanas já é a tarefa `retorno_combinado`, humana (régua de nutrição humana; 0105, item 5.4). Disparar o texto pela DPP seria automação pela DPP, que o CLAUDE.md proíbe. `cadencia_g_26_semanas` também usa `{opcao_1}`, que exige consulta à agenda na hora.
- O texto novo da 0105 ainda está em rascunho e a chave se chama `_26_semanas` com texto de 20.

**H, presente** (`cadencia_h_abertura`, `cadencia_h_followup`)
- O dado de "é presente" existe (`oportunidade.para_quem = 'presente'`, gravado pela Isadora com `atualizar_ficha`), mas o PRD não diz quando o follow-up de H sai nem como convive com a cadência A.
- Os dois textos usam `{gestante}`, e nenhuma coluna guarda o nome da gestante quando quem escreve é outra pessoa (o prompt manda gravar o nome da gestante só se ela for a cliente). Sem o nome o texto sairia "Conseguiu ver a data da ?".
- `cadencia_h_abertura` é resposta na conversa (prompt), não retorno.

## O que decidir para destravar

1. Leonardo e Edilaine: o gatilho e a ordem de B, G e H em relação ao A (mesmo silêncio da família? quantos toques? qual substitui qual?), e o limite de semanas de "reserva antecipada" (C-06).
2. Banco: onde guardar o nome da gestante no presente (`{gestante}`) e o nome do parceiro (`{parceiro}`), e se `decisao_casal` vira marco de `registrar_marco`. Ficha clínica não é: é dado comercial da oportunidade (`qualificacao`).
3. Depois disso: uma migration que estende a escolha de texto em `agente.followups_devidos` (a escolha por `v_etapa` e `v_o`, antes do `v_unica`/`v_etapa = 1`), com pgTAP, e a aprovação dos textos `cadencia_b_*`, `cadencia_g_*` e `cadencia_h_abertura` (hoje rascunho; só `cadencia_h_followup` está aprovado).

Nenhum texto foi criado, alterado ou aprovado nesta sessão.
