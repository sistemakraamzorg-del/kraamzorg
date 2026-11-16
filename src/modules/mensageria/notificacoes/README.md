# src/modules/mensageria/notificacoes

Central interna (PRD 6.7 e 23.3, item 3 do P18): "app" é a própria tabela `notificacao`,
lida por pessoa pelo banco (`lerCentral` chama `api.minhas_notificacoes`; `marcarNotificacoesLidas`
chama `api.marcar_notificacoes_lidas`, migration 0081; o lido mora em `notificacao.lido_por`,
nunca em `lida_em`, que é da linha). "push", "whatsapp_interno" e "email" são despachados por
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
`notificacao_preferencia` (demonstração: em memória). o sino das cascas da equipe e da enfermeira
(`componentes/`) e a lista "Avisos recentes" de `/mais/notificacoes` (e `/perfil/notificacoes`)
leem por `lerCentral`, que já vem sem os avisos das áreas desligadas. O despacho
(`despacharNotificacao`) pergunta a `avisoLigadoPara(usuarioId, { area, link, prioridade })`
se a pessoa deixou a área ligada: a área vem pronta ou sai do `link`, no banco
(`public.notificacao_ligada_por_link`); se desligou, nenhum canal sai. A rota
`/api/interno/notificar` aceita `area`, `link` e `prioridade`; `avisos.ts` (evolução) manda o
link. Alerta clínico, de
saúde e de freio, aviso de prioridade máxima e aviso sem área nunca se desligam: o banco
recusa, a tela não mostra o botão e o piso clínico é fixo em `privado.notificacao_regras`.
