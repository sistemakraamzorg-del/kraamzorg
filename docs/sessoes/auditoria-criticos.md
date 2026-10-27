# Sessão: auditoria de 14/10, Críticos e Altos

Branch `auditoria-criticos`, a partir de `drop/redesenho-camila-v2` (2c509f9). Resultado achado por achado em `docs/aceite/auditoria-revalidada.md`.

## O que foi feito

- **Isadora (A-01, A-04)**: a pausa não vence enquanto a transferência estiver aberta ou assumida. Banco (`privado.agente_estado_conversa`, `privado.retomar_agente`) e app (`situacaoDaConversa`, filtros de `listarConversas` no Supabase e na demonstração). Saiu a faixa vermelha "a pausa venceu" (função `pausaVenceuComTransferenciaAberta` e o campo `pausaVenceu`). PRD 11.7 atualizado.
- **Isadora (A-02, A-05)**: textos de exemplo em que a IA respondia horário de visita agora encaminham à equipe; no painel, conversa de cliente diz que a Isadora só acolhe e passa para a equipe.
- **Capacidade (O-01)**: ocupação = famílias da semana ÷ limite, em `privado.capacidade_semanal`; o Radar passou a ler dela. PRD 10.2 atualizado.
- **Jobs (S-09, O-02, O-08, 34 semanas)**: `privado.escalonar_pendencias()` de hora em hora e `privado.resumo_coordenacao()` às 7h15, ambos por `pg_cron`. Parâmetro `alerta_clinico_escalonar_minutos` (30).
- **Transições (O-05, K-01)**: `privado.gerar_visitas` ativa o acompanhamento que ficou em "aguardando" com visitas já marcadas.
- **Ligar para a coordenação clínica** no alerta: parâmetro `coordenacao_clinica_telefone`, `api.coordenacao_clinica_telefone()`, `telefoneCoordenacao()` nos repositórios, botão na lista de alertas.
- Migration `supabase/migrations/0053_auditoria_criticos.sql` (escrita, **não aplicada**) e teste `supabase/tests/053_auditoria_criticos.sql`.

## O que ficou de fora

- **Termos de alerta (A-03, A-06)**: mudança pronta, fora do commit, esperando o OK do Gabriel (regra clínica). Liga os nove termos e cadastra variações desligadas para a Edilaine.
- Conferir `pg_cron` em homologação e recarregar o seed: sem acesso ao projeto daqui; consulta no documento de aceite.
- WhatsApp interno e push do resumo e do escalonamento: nenhum gatilho chama `/api/interno/notificar` ainda.
- Etapa `ficha_pendente` do recálculo (vazia), K-02, O-03, O-04, F-01, S-06, fonte única de estado entre P2, P3 e Radar.

## Decisões

- A view `ocupacao_projetada` fica como está (conta em dias) para a disponibilidade do agente e o copiloto; as três telas usam `capacidade_semanal`.
- "Devolver à Isadora" segue sendo a saída manual: limpa a pausa mesmo com a transferência aberta.
- O botão de ligar diz "coordenação clínica", não o nome da pessoa: o número vem do parâmetro.
- Os avisos novos levam só contagens, nunca nome de família, e nunca vão à família.

## Pendências novas

- `[confirmar: Edilaine]` prazo de 30 minutos do escalonamento; telefone da coordenação clínica.
- Ligar o `supabase test db` no CI (hoje é placeholder).

## Como testar

```bash
supabase db reset && supabase test db          # com Docker; inclui 053_auditoria_criticos.sql e 026_gestao.sql
pnpm vitest run src/modules/agente src/modules/assistencial/alertas
pnpm typecheck && pnpm lint
```

No app: abrir uma conversa com transferência aberta e pausa vencida: aparece como pausada, sem faixa vermelha; "Devolver à Isadora" funciona. Capacidade, Radar e Início mostram o mesmo percentual para a mesma praça e semana.

## Invariantes nesta máquina

Sem Docker, `pg_prove`, `pgtap` ou `pg_cron`: os invariantes 1, 2 e 3 (pgTAP) não rodaram. Resultado de Vitest, typecheck e lint no relatório final da sessão.
