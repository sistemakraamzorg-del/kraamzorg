# R11: chat da equipe com emoji, anexo, nota de voz e mídia por toque (D-41)

Branch `r11-chat-midia`, a partir de `r9-webhook-site` (6ac7211). Pedido da Kraamzorg em 14/12, repetido duas vezes: espelhar no chat da agente o que o WhatsApp faz (áudio, emoji, arquivos e fotos).

## O que foi feito

- **PRD** (commit separado): D-41 no capítulo 4, T-23 e C-58 no capítulo 22.
- **Emoji.** Nada no caminho da equipe tirava ou quebrava emoji. Provado com uma sequência com ZWJ, tom de pele, tecla e bandeira, de ponta a ponta: máscara de CPF e cartão no app (`mascararDocumentos`), link do WhatsApp, corpo enviado à UAZAPI, `privado.mascarar_documentos` e `api.registrar_resposta_conversa` no Postgres (byte a byte). O que faltava era o atalho: o compositor ganhou uma grade de 32 emojis (`seletor-emoji.tsx`), que escreve onde o cursor está e vale também para o botão "Abrir no WhatsApp". O corte de emoji de `n8n/src/code/validar-resposta.js` é regra aprovada das respostas da Isadora e não foi tocado.
- **Foto e arquivo.** Botão de anexar (JPG, PNG, WebP, PDF, Word, Excel, texto), com o texto do campo como legenda. Sai por `POST /api/conversas/[id]/midia` (rota, porque Server Action tem limite de 1 MB), que chama o adaptador de mensageria (`pedido.midia`, `/send/media` da UAZAPI em base64) com o freio conferido como no texto. Foto acima do limite é reduzida no aparelho (lado maior 1600 px, JPEG), o que também tira os metadados.
- **Nota de voz.** Botão de microfone: tocar para gravar, tempo na tela, "Cancelar" e "Parar"; depois dá para ouvir antes de enviar. Sai como `ptt`. A documentação da UAZAPI (`docs.uazapi.com`, `/send/media`) diz que `ptt`, `myaudio` e `audio` são convertidos para OGG/Opus a partir de MP3, WAV, M4A, WebM e OGG; por isso o `audio/webm` do Chrome e o `audio/mp4` do Safari do iPhone vão direto, sem ffmpeg no servidor. A gravação é a 32 kbps e para sozinha antes do limite de tamanho.
- **Ver mídia.** Mensagem com foto, áudio, vídeo ou documento ganhou o botão "Ver foto", "Ouvir áudio" ou "Abrir documento". `GET /api/conversas/mensagens/[id]/midia` baixa da UAZAPI na hora (`/message/download`, reaproveitando `baixarMidia` do R9; áudio em MP3 para tocar no iPhone) e devolve com `Cache-Control: no-store`. Nada é gravado, não há prévia automática e o aviso "Pode conter informação de saúde" continua. A transcrição do áudio (`mensagem.transcricao`) aparece junto. O que a equipe enviou diz "Foto enviada", e não mais "Chegou uma foto".
- **Registro.** Migration `0115_chat_midia.sql` (**escrita, não aplicada**): `api.registrar_midia_conversa` (tipo `imagem`, `audio` ou `documento`, legenda mascarada, autor, `midia_path` nulo), `api.conversa_midia_limites` e `parametro.conversa_midia` (`max_bytes` 4000000).
- **Conferências compartilhadas.** As checagens de antes do envio saíram de `acoes.ts` para `porta-envio.ts` e valem iguais para texto e mídia: conversa, telefone, família, resposta pelo sistema ligada, conversa assumida.
- Depois de enviar pelo sistema o campo esvazia, como no WhatsApp (antes o texto enviado ficava no campo).

## Decisões

- **Sem a 0115 o envio funciona.** O limite vira o teto técnico e o registro cai em `api.registrar_resposta_conversa` com a frase "Foto enviada pelo sistema: legenda" (tipo texto, com o autor). Com a 0115 o tipo fica certo.
- **Limite de 4 MB** é teto técnico (corpo de requisição da Vercel, cerca de 4,5 MB; o arquivo sobe em binário), em `midia.ts`. O parâmetro só reduz. Resposta da rota de ver mídia: teto de 4,3 MB pelo mesmo motivo; arquivo maior mostra "Abra no WhatsApp".
- **Nome de arquivo.** O nome original nunca é lido, mostrado ou enviado. O documento chega à família como `kraamzorg-AAAAMMDD-HHMM.ext`.
- **Só a UAZAPI leva mídia.** `manual` e `cloud_api` recusam com `midia_nao_suportada`; os botões só aparecem quando o canal é `uazapi`.
- **Tipos fechados.** Envio: lista em `midia.ts` (HTML, SVG, zip, executável e vídeo ficam de fora). Visualização: só imagem, áudio, vídeo MP4 e PDF saem `inline`; o resto sai como arquivo genérico para baixar, porque HTML ou SVG mandado pela família no nosso domínio seria execução de script.
- **Quem abre mídia** é quem já lê a conversa: a rota lê `mensagem` com o cliente da sessão (RLS de comercial, coordenação e diretoria), nunca `service_role`. A URL leva o id da mensagem, sem nome.
- **Documento aberto** vira link de salvar, e não aba nova: a CSP (`object-src 'none'`) pode barrar o leitor de PDF em blob.
- **Id da mensagem enviada:** o adaptador passou a guardar `messageid` antes de `id`, o mesmo que o webhook grava e que o `/message/download` recebe.
- **Conflito com o C2 de `telas.md`** ("Abra com cuidado no WhatsApp"): implementado como pedido (abre por toque, sem persistir) e registrado no D-41 e no C-58. O `telas.md` não foi editado.
- A linha de autoria dos commits seguiu a configuração da sessão, e não a do texto da tarefa.

## O que ficou de fora

- Enviar vídeo, figurinha, localização e contato; responder citando mensagem; reações.
- Gravar segurando o botão (ficou tocar para começar e tocar para parar).
- Mídia pela Cloud API.
- Log de auditoria da abertura de mídia (C-58).
- Prévia de mídia na lista de conversas e na aba da Isadora (continuam como estavam).

## Pendências

1. **Gabriel, antes do teste da cliente:** conferir em homologação `comercial_resposta_no_app = true` e `conversa_resposta_canal = "uazapi"`. Com o canal em `manual` (o padrão), anexar e gravar não aparecem e ela vai ver só o emoji. E a conversa precisa estar assumida.
2. **Gabriel:** revisar e aplicar a `0115`.
3. **Prova real (T-23), ainda não feita:** `file` em base64 puro no `/send/media` (pendência do R8; se recusar, trocar em `corpoDaMidia`, `src/lib/messaging/uazapi.ts`); nota de voz gravada no iPhone e no Chrome chegando como nota de voz; reabrir pelo sistema uma mídia enviada pelo sistema.
4. Com `UAZAPI_TRANSCRICAO_SIMULADA` ligado em homologação, "Ver foto" responde "O WhatsApp não devolveu o arquivo" (a captura não devolve arquivo).
5. **Kraamzorg (C-58):** aceitar que a UAZAPI mantém o arquivo num link público dela por 2 dias a cada abertura (o sistema nunca mostra nem guarda o link) e dizer se a abertura deve ir para o log.
6. Captura de tela em 390 px não foi feita (o app não foi aberto nesta sessão); a linha de ferramentas tem três botões de 44 px e a barra de gravação quebra linha.
7. Revisão separada não rodou (sessão de subagente). Conferidor de peça não se aplica.

## Segurança (colinha de 19 itens)

| Item | Situação |
| :-- | :-- |
| Controle de acesso | Coberto: sessão, regra de `/conversas` (papel e AAL), RLS de `mensagem`, `privado.autorizar` nas duas funções. Testado (401, 403, 404). |
| SQL injection | Coberto: só RPC e query builder com parâmetros; ids validados como uuid. |
| Validação de inputs | Coberto: tipo e tamanho no aparelho e no servidor, tipo de mídia em lista fechada no banco. |
| Sanitização | Coberto: legenda mascarada (CPF, cartão); tipos `inline` em lista fechada; `nosniff` já era global. |
| HTTPS, CORS | Sem mudança. A rota de envio recusa `Origin` de outro host. |
| Rate limit | Não há nas rotas novas (como no envio de texto). Depende do Gabriel decidir. |
| Expiração de sessão, MFA, senhas | Sem mudança; as rotas usam a sessão e o AAL existentes. |
| Dependências | Nenhuma nova. |
| Migrations, rollback | 0115 escrita, não aplicada, idempotente (rodada duas vezes no Postgres local). Desfazer: `drop function` das duas e apagar o parâmetro; o app volta ao caminho de texto sozinho. |
| Logs | Nenhum log novo; arquivo, nome e legenda não vão a log. A abertura de mídia não é auditada (C-58). |
| Criptografia, backups, monitoramento, plano de recuperação | Sem mudança; nenhum arquivo novo é guardado. |
| Privilégio mínimo | `execute` só para `authenticated`; sem `service_role`. |
| /security-review | Não rodado nesta sessão. Depende do Gabriel. |

## Como testar

```bash
pnpm vitest run src/lib/messaging src/modules/agente src/app/api/conversas --maxWorkers=2
pnpm typecheck && pnpm lint
# pgTAP local (Postgres 17, sem Docker), depois de iniciar.sh e resetar.sh:
pg_prove ... supabase/tests/000_harness.sql supabase/tests/115_chat_midia.sql supabase/tests/076_whatsapp_atendentes.sql
```

Roteiro manual em homologação (com a pendência 1 resolvida), no computador e no celular a 390 px:

1. Abrir uma conversa de número de teste e tocar em "Assumir conversa".
2. Emoji: abrir a grade, escolher dois, enviar. Conferir no WhatsApp e na conversa.
3. Anexar uma foto do celular (acima de 4 MB) com legenda com emoji. Chega como foto com legenda; na conversa aparece "Foto enviada" com o nome de quem enviou.
4. Anexar um PDF. Chega com o nome `kraamzorg-data-hora.pdf`.
5. Gravar um áudio de 10 segundos, ouvir, enviar. Chega como nota de voz. Repetir no iPhone.
6. Do número de teste, mandar foto, áudio e PDF. Na conversa: "Ver foto", "Ouvir áudio" (com a transcrição) e "Abrir documento".
7. Ligar o freio da família e tentar anexar: a tela mostra o motivo e nada sai.
