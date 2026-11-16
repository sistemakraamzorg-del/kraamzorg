# src/modules/mensageria/notificacoes

Central interna (PRD 6.7 e 23.3, item 3 do P18): "app" é a própria tabela `notificacao`
(RLS já pronta desde `0007_permissoes.sql`, lida e marcada como lida direto por
`central.ts`, sem RPC). "push", "whatsapp_interno" e "email" são despachados por
`despachar.ts`, chamado pela rota `src/app/api/interno/notificar`, quem decide gravar a
notificação e quem avisar é o sistema (a própria migration diz isso), nunca a tela.

`push` ainda não tem para onde mandar (inscrição do navegador é do P11): fica documentado
como pendente em `despachar.ts`, sem crash. `email` usa o Resend por HTTP direto (sem SDK
nova); falta `RESEND_FROM_EMAIL` em `.env.example` (raiz, fora deste módulo).

`preferencias.ts`: por pessoa, três interruptores (push, WhatsApp interno, e-mail; "app"
não desliga). O banco não tem onde guardar isso ainda, funciona de verdade em
demonstração; em Supabase lê sempre o padrão (tudo ligado) e recusa gravar até existir
coluna ou tabela.

**[v4.8] Áreas (PRD 6.7, migration 0078).** Além dos canais, cada pessoa liga e desliga as
áreas de notificação que acompanha (`listarAreasNotificacao`, `definirAreaNotificacao`, tela
`/mais/notificacoes`). A lista vem de `parametro.notificacao_areas`; a preferência mora em
`notificacao_preferencia` (demonstração: em memória). `central.ts` lê `notificacao` direto
(RLS da 0007) e tira, no próprio filtro, os avisos das áreas desligadas; quem mostra é a
lista "Avisos recentes" de `/mais/notificacoes`. A rota `/api/interno/notificar` aceita
`area` e pergunta ao banco se ela está ligada (`areaLigadaPara`), mas nenhum fluxo a chama
ainda: push, WhatsApp interno e e-mail por pessoa continuam sem origem. Alerta clínico, de
saúde e de freio, aviso de prioridade máxima e aviso sem área nunca se desligam: o banco
recusa, a tela não mostra o botão e o piso clínico é fixo em `privado.notificacao_regras`.

Sem sino na casca ainda: o sino da central mora no cabeçalho da casca
(`src/components/shell`, P10, fora das pastas deste módulo). Por enquanto a lista fica só
em `/mais/notificacoes`.
