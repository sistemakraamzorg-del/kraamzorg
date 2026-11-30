# Manual · Diretoria

Para quem responde pela empresa. Você enxerga todas as áreas, convida pessoas, encerra sessões e é quem muda o estado dos pedidos de suporte. Entre sempre com o código do autenticador.

## Resultados: as cinco perguntas

Abra Resultados, no grupo Gestão do menu. Sem pedir relatório a ninguém, a tela responde:

1. **Comercial.** Quantos leads, sessões realizadas e contratos assinados, e a conversão de lead em contrato.
2. **Marketing.** Custo de marketing do mês por canal e custo por cliente.
3. **Operação.** Famílias em acompanhamento, visitas, capacidade das próximas semanas e ocorrências.
4. **Experiência.** Satisfação das famílias, com promotores e detratores.
5. **Financeiro.** Faturamento, recebido, a receber, vencido em aberto e custos.

Escolha o período e desça pelas áreas. Cada número leva à tela que o explica.

## O que só a diretoria faz

| Ação                                   | Onde                                  | Observação                                                                                  |
| :------------------------------------- | :------------------------------------ | :------------------------------------------------------------------------------------------ |
| Convidar uma pessoa nova               | Acessos ao sistema, "Convidar pessoa" | Escolha o papel com o menor acesso que resolve.                                             |
| Encerrar sessões                       | Acessos ao sistema                    | Use ao perder um celular ou ao desligar alguém.                                             |
| Ver o registro de auditoria            | Registro de auditoria, no grupo Sistema | Cada leitura do registro também fica registrada.                                          |
| Aprovar desconto e exceção             | Ficha do pedido                       | A aprovação fica registrada com nome e hora.                                                |
| Reverter o freio                       | Ficha da família, selo "Freio ativo"  | Com justificativa, como a coordenação.                                                      |
| Mudar o estado de um pedido de suporte | Solicitações                          | Quem abriu o pedido comenta e reabre. Só a diretoria muda o estado.                         |
| Mudar preço, pacote e prazo            | Configurações                         | Vale a partir da data de vigência. Contratos antigos mantêm a versão em que foram assinados. |

## A Isadora

O modo da Isadora é ajustado junto com a equipe de implantação e o Leonardo, e não pelo menu. São três modos:

- **Desligado.** Ela não responde a ninguém.
- **Teste.** Ela responde só aos números da lista de teste. O filtro de saúde continua valendo.
- **Ativo.** Ela responde às famílias.

Em produção, a Isadora só volta depois da migração para a API oficial do WhatsApp, testada e aprovada por escrito pelo Leonardo. O agente só sobe o freio. Quem baixa é sempre uma pessoa.

Quando ela para de responder numa conversa, o grupo comercial recebe um aviso com o motivo.

Texto novo da Isadora ou dos classificadores passa pela aprovação do Leonardo, e pela da Edilaine no que for clínico.

## Freio e privacidade

- Você reverte qualquer freio, com justificativa.
- A auditoria grava o que mudou sem copiar o prontuário. Dado pessoal aparece como "[oculto]".
- Dado real fica só em produção. Homologação e desenvolvimento usam dados fictícios.

## Rotina sugerida

| Quando        | O que olhar                                                                                           |
| :------------ | :---------------------------------------------------------------------------------------------------- |
| Todo dia      | Início, conversas esperando alguém, alertas clínicos abertos, freios sem justificativa, pedidos de suporte abertos. |
| Toda semana   | Resultados, capacidade das próximas semanas, ocorrências, cobranças em atraso.                        |
| Todo mês      | Teste de restauração de backup, fechamento financeiro, revisão de acessos ativos.                     |
| A cada versão | Roteiro de aceite em `docs/aceite/checklist-fases.md`.                                                |

## Incidente

Se houver suspeita de exposição de dado ou de credencial, siga `docs/runbooks/incidente.md`. A Kraamzorg é comunicada em até 24 horas. A decisão de avisar titulares e a autoridade é da Kraamzorg, como controladora.
