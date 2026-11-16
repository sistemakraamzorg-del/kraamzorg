# Auditoria 2 (Camila, 02/11): ajustes de tela

Branch `r4-telas-ajustes`, de `revisao2-homologacao` (95b22cb). Sem migration, sem SQL aplicado.

## O que foi feito (um commit por item)

| Item | Mudança | Arquivo |
| :-- | :-- | :-- |
| 16 | O cartão do P2 mostra a etiqueta da etapa (`etiquetaDoEstagio`: Aguardando resposta, contrato ou pagamento). "Apresentação enviada" só no P1 em Novo, Em conversa ou Qualificado. O freio vira o selo discreto "Em atenção" (ou "Encerrado"). | `crm/pipeline/componentes/cartao-oportunidade.tsx` |
| 39 | Com `portal_familia.externo_ativo` falso, ausente ou ilegível, some "Liberar o portal" e entra "O portal está fechado para as famílias. Só a equipe vê esta tela." "Suspender" continua. | `app/(app)/portal-familia/page.tsx`, `acesso-familia/componentes/lista-acessos.tsx` |
| O-04 | A grade da agenda mostra sempre os 7 dias (já rolava para os lados no celular). | `operacao/equipe/componentes/lista-agenda.tsx` |
| K-01 | "Atendimento liberado" fica recolhida: contagem, "Ver no Atendimento" (/familias) e "Mostrar os cartões aqui". A coluna continua aceitando soltar cartão. | `crm/pipeline/componentes/quadro-pipeline.tsx` |
| K-08 | Perda gestacional sai do gráfico de motivos e da coluna Perdido (a família segue na ficha e na lista). | `graficos-pipeline.tsx`, `quadro-pipeline.tsx` |
| G-02 | `textoLimpoDeCodigos` tira "PRD x.y", "C-04", "P36", "[confirmar ...]", "[v4.2]", "migration 0010" e "decisão do Gabriel em dd/mm" na exibição. O banco fica como está. | `lib/formatacao/texto-interno.ts` (+ teste), `secao-parametros`, `secao-condicoes`, `formulario-parametro` |
| O-14 | O Radar tinha n semanas e n+1 datas. Agora uma data por semana, posicionada no início dela. | `operacao/radar/componentes/cronograma.tsx` |
| O-08 | O Início da coordenação ganha uma faixa quando há evolução em `erro_envio`, com link para /evolucoes. | `app/(app)/inicio/inicio-gestao.tsx` |
| O-07 | Consulta pré-natal "agendada" com data vencida ganha o selo "A data passou: confirme com a família". | `operacao/prenatal/componentes/cartao-consulta.tsx` |
| 7 | Na proposta aberta, a diretoria vê "Criar pacote sob medida". Abre Configurações, aba Pacotes, com "Voltar para a proposta" (só aceita caminho `/familias/<uuid>/proposta`). | `familias/[id]/proposta/page.tsx`, `configuracoes/page.tsx` |

## Fechado em 04/11 (migration 0069)

- **O-07 completo:** botão "A consulta não aconteceu" no cartão com data vencida (`api.prenatal_marcar_nao_realizada`, coordenação e diretoria, AAL2, log só com ids). A antiga vira `nao_realizada`, nasce uma pendente com as respostas e a tarefa de remarcar.
- **K-01:** "Ver no Atendimento" abre `/familias?fase=atendimento`, já filtrado.
- **41/43:** perguntas do Forms transcritas (docs/referencia-pesquisa.md); média da enfermeira pela `nota_enfermeira`; avaliações na ficha da profissional (Equipe).
- **N-08:** aviso dos parceiros aprovado, sem a nota "a validar".

## O que ficou de fora

- **K-11 a K-13.** A auditoria só traz o título ("etiqueta genérica", filtro "Futuro", bairro como cidade) e o exemplo "Camila Teste 14.10 / Pinheiros", que é dado de teste. "Futuro" é a região de Campinas e Sorocaba em Regiões; esconder ou renomear é decisão de produto. Preciso da Camila dizendo onde viu cada um.
- **O-07 completo.** O enum `status_consulta` já tem `nao_realizada`, mas não existe função `api` que grave essa mudança. Para marcar a falta de verdade é preciso migration (RPC `api.prenatal_marcar_nao_realizada`, papel coordenação, AAL2, log) e botão. Hoje só há o aviso na tela.
- **Portal (39), leitura do parâmetro.** A RLS de `parametro` só deixa a diretoria ler. Para os demais papéis a leitura vem vazia e a tela trata como fechado, que é o estado real hoje. Quando o portal abrir, comercial e coordenação só verão o botão se uma função `api` expuser o interruptor. Pendência junto com a abertura.
- **K-01.** O link "Ver no Atendimento" leva a /familias (não há filtro por URL para "Em atendimento").

## Testes

- Vitest novo: `texto-interno.test.ts`, `cartao-oportunidade.test.tsx`.
- Comandos: `pnpm typecheck`, `pnpm lint`, `pnpm vitest run --maxWorkers=2`.
