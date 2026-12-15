# R11 · Pedidos da Kraamzorg de 15/12 (junção)

Branch `r11-pedidos-camila`, a partir de `r9-webhook-site` (6ac7211). Junta três frentes, cada uma com seu doc:

- `r11-coluna-equipe`: coluna "Equipe e parceiros" no quadro 1 (D-40). Ver `r11-coluna-equipe.md`.
- `r11-chat-midia`: chat da equipe com emoji, foto, documento e nota de voz (D-41). Ver `r11-chat-midia.md`.
- `r11-origem-meta`: origem Meta Ads e Google pela evidência do anúncio (D-42). Ver `r11-origem-meta.md`.

## Decisões da junção

- Duas frentes usaram a 0115. A do chat ficou 0115. A da equipe no marketing virou **0117** (arquivo e teste renomeados).
- Três frentes criaram o C-58 no capítulo 22. Ficou C-58 para a equipe, C-59 para a abertura de mídia e C-60 para a origem pelo anúncio.
- As funções `api.registrar_midia_conversa` e `api.conversa_midia_limites` entraram na lista do teste 007 e no ADR 0002, seção 6. A frente do chat tinha esquecido as duas.
- `.claude/launch.json` (configuração local de prévia) saiu do repositório.

## Ordem para aplicar na homologação (nenhuma aplicada)

1. `0113_equipe_parceiros_enum.sql`, sozinha, porque cria valor de enum.
2. `0114_equipe_parceiros.sql`, `0115_chat_midia.sql`, `0116_origem_anuncio.sql` e `0117_equipe_fora_do_marketing.sql`.
3. `supabase gen types typescript` para regenerar `src/lib/db/types.ts`, que foi editado à mão.

## Testes

- `pnpm typecheck`: sem erro. `pnpm lint`: 0 erros, 4 avisos que já existiam.
- Vitest inteiro: 345 arquivos e 4.891 testes passaram, 120 pulados.
- pgTAP inteiro (Postgres 17 local, sem Docker): 90 arquivos e 7.097 testes passaram.
- `pnpm e2e:offline` com o Chromium já instalado (`PW_CHROMIUM_EXECUTABLE`): 4 passaram e 1 falhou. A falha já existia antes: `portal-enfermeira.spec.ts:97` espera "Família Teste Maré", mas desde o R6 (16/11) o cartão mostra o nome do contato. A chegada sem rede fica "Salvo no aparelho", como deve. O branch não mexe em fixture, teste ou portal.

## Ficou de fora

- Prova real contra a UAZAPI do envio de mídia (T-23) e de um anúncio real com CTWA (C-60).
- Nenhuma tela foi vista no navegador nesta junção, nem a 390 px.
- O texto velho do teste offline acima.

## Revisão de segurança separada (depois da junção)

Corrigido:
- Abrir mídia pede `return_link: false` à UAZAPI, como a transcrição já fazia, e assim não gera link público de 2 dias. Falta confirmar o efeito na prova real.
- Arquivo maior que o teto recebe 413 antes de ser decodificado.

Pendente, para decidir:
- Não há limite de taxa nas duas rotas de mídia, nem na de texto. Uma sessão comercial roubada baixa toda a mídia em laço. Proposta: `privado.relacao_limite` por `auth.uid()`, com teto em `parametro.conversa_midia`. Isso pede migration nova.
- A abertura de mídia não vai ao `log_auditoria` (C-59, decisão da Kraamzorg).
- O papel comercial não exige MFA e agora abre foto e exame da família. Avaliar MFA para quem abre mídia.
- O título e o link do anúncio vêm da própria mensagem e podem ser forjados por quem envia. Só afetam relatório e rótulo (o React escapa o texto) e não há XSS.
