# Isadora no n8n de homologação com o WhatsApp de teste

Sessão de 30/10/2026. Branch `r3-isadora-n8n`, cortado de `revisao2-homologacao` (a4093c5, o que está em kraamzorg-five.vercel.app). Pedido do Gabriel: ligar a Isadora no n8n com o WhatsApp para atender quem chegar, e montar o teste e o treino do atendimento para Leonardo e Edilaine avaliarem.

## Resumo

O código está pronto: os quatro fluxos geram, os 699 testes do n8n passam e o roteiro automático do P28 já existe. **O que falta é só ambiente e credencial**, todos do lado do Gabriel e da Kraamzorg (lista abaixo). Nenhuma migration nova: as funções e o papel do agente já vêm das migrations 0013, 0014, 0016 e 0028.

## O que foi feito

1. **Diagnóstico do banco** (`docs/homologacao/isadora/diagnostico-hml.sql`). Uma consulta só de leitura para colar no SQL Editor do projeto de homologação. Devolve 23 linhas: schemas `agente` e `agente_n8n`, pgvector, papel `n8n_agente` (login, sem bypassrls, search_path e timeouts), as 40 funções `agente.*` que o n8n chama e se o papel tem `execute` em cada uma, as duas tabelas do LangChain, os parâmetros do agente, `agente_modo`, quantos números há na whitelist (só a contagem), faixa da agenda, URL da apresentação, textos do sistema aprovados, termos de alerta, base de conhecimento por status e municípios do IBGE. Não devolve telefone, texto nem dado de família. Validada no banco local recriado do zero (todas as linhas saem; papel e 40 de 40 funções com grant).
2. **Roteiro de treino** (`docs/homologacao/isadora/treino-atendimento.md`). 25 cenários sintéticos em cinco blocos (qualificação e apresentação, objeções, agenda, situações especiais, e os que mudam o estado da conversa), cada um com o que a família manda, o que a Isadora deve fazer e o que reprova. Cada cenário aponta o caso equivalente do roteiro automático (C01 a C28, V23, V25, V28). Explica os dois jeitos de rodar (ao vivo no celular ou automático) e a armadilha de uma conversa por número.
3. **Planilha de avaliação** (`docs/homologacao/isadora/avaliacao-treino.csv`). Uma linha por cenário, com regra bloqueante, nota de conteúdo, nota de tom, trecho, ajuste sugerido e quem aprova. Importa direto no Google Planilhas.
4. **Script dos cenários contra o webhook**: não foi escrito outro. O P28 já tem `pnpm e2e:homologacao` (`tests/agente/roteiro.spec.ts`), que manda payloads iguais aos da UAZAPI ao webhook do fluxo 3, uma conversa nova por caso, e grava o relatório com as transcrições em `test-results/homologacao/isadora-AAAA-MM-DD.md`. Um cenário só: `pnpm e2e:homologacao --grep "C14 ·"`. Variáveis em `docs/homologacao/isadora-MODELO.md`.
5. **`n8n/IMPORTAR.md`**: a seção 0 e a 9 diziam que as migrations ainda não criavam funções nem papel. Corrigido para apontar a consulta de diagnóstico.

## Verificado

```sh
node --test --test-concurrency=2 n8n/*.test.mjs
# 699 testes, 698 passam, 1 pulado, 0 falhas

node n8n/build.mjs --env hml --config <config fora do repo> --saida <pasta temporária>
# 4 JSON gerados, com o config de exemplo copiado para fora do repositório.
# Com envioSimulado, transcricaoSimulada e agendaSimulada desligados, o fluxo 3 aponta
# para a UAZAPI (send/text, send/media, message/download) e nenhuma vez para /api/teste/uazapi.

psql ... -f docs/homologacao/isadora/diagnostico-hml.sql   # banco local sem Docker, 23 linhas
curl -X POST https://kraamzorg-five.vercel.app/api/teste/uazapi/send/text   # 403
```

## Achado que muda o plano

A rota de captura `/api/teste/uazapi` responde **403** em kraamzorg-five.vercel.app. Ela só abre com `NEXT_PUBLIC_APP_ENV=homologacao` **e** fora de `VERCEL_ENV=production`, e o domínio `.vercel.app` principal de um projeto é o deploy de produção da Vercel. Consequências:

- **Treino ao vivo** (o que o Gabriel pediu): build com `envioSimulado`, `transcricaoSimulada` e `agendaSimulada` em `false`, a instância de teste da UAZAPI de verdade e um calendário de teste do Google. Não depende da rota de captura.
- **Roteiro automático** (`pnpm e2e:homologacao`): precisa de um deploy de Preview na Vercel com `NEXT_PUBLIC_APP_ENV=homologacao` e `INTERNAL_ROUTES_SECRET`, e o config com os três simulados ligados apontando `homologacao.urlCaptura` para esse Preview. São dois builds diferentes; trocar de um para o outro é rebuild e reimportação dos fluxos 2, 3 e 4.

## O que o Gabriel precisa providenciar

Nenhum segredo no chat nem no repositório. Cada item diz onde entra.

| # | O quê | Onde entra |
| :-: | :-- | :-- |
| 1 | **n8n de homologação no ar**, versão 2.40.6, Node.js 24, com HTTPS público (a UAZAPI chama o webhook). Dizer se já existe, onde roda e a versão | `n8n.versao` no config |
| 2 | **Redis** acessível pelo n8n | Credencial `Redis Drop` no n8n |
| 3 | **Chave da OpenAI da Kraamzorg**, com `gpt-5.1`, `gpt-4.1-mini` e `text-embedding-3-small` liberados | Credencial `OpenAI Kraamzorg` no n8n |
| 4 | **Instância de teste da UAZAPI** (nunca o número real): URL base, nome da instância e token. Conferir no painel da UAZAPI se a transcrição de áudio está ligada (a chave da OpenAI vai na instância); sem ela, áudio cai em `audio_nao_transcrito` | URL e nome em `uazapi.urlBase` e `uazapi.instancia`; token na credencial `UAZAPI Kraamzorg` (Header Auth, cabeçalho `token`) |
| 5 | **Senha do papel `n8n_agente`**, gerada no cofre. Ele mesmo roda `alter role n8n_agente password '...'` no SQL Editor (é a única escrita deste roteiro, e é à mão) | Credencial `Postgres Kraamzorg Agente`: pooler do Supabase em modo sessão (porta 5432), usuário `n8n_agente.frzbyffoiadixfxkeroa`, banco `postgres`, SSL ligado |
| 6 | **Credencial do Google** pelo tutorial `docs/sessoes/agenda-google.md`, passos 1 a 4. Para o treino, criar um **calendário de teste** na mesma conta e usar o id dele, não a agenda principal da Edilaine | Credencial `Google Calendar Kraamzorg` no n8n; id do calendário em `agenda.calendarId` |
| 7 | **Grupo de WhatsApp de teste da equipe** (para os avisos de transferência e saúde) e o telefone do plantão de teste | jid em `grupoFallbackJid`; jid e telefones no banco (`grupo_whatsapp_por_destino`, `plantao_telefones`) |
| 8 | **Dois segredos de webhook**: `openssl rand -hex 24`, duas vezes | `webhooks.fluxo3Entrada` e `webhooks.fluxo1Reindexar` |
| 9 | **O config**: copiar `n8n/config.example.json` para fora do repositório (por exemplo `~/kraamzorg-cofre/config.hml.json`) e trocar todo `EXEMPLO`, com os ids das credenciais | `--config` do build |
| 10 | **Resultado da consulta de diagnóstico**, colado de volta | Para fechar o que falta no banco |

## Ordem para ligar

1. Gabriel roda o diagnóstico e manda o resultado.
2. Credenciais 2 a 6 no n8n (IMPORTAR.md seção 1), config (seção 2).
3. `node n8n/build.mjs --env hml --config ~/kraamzorg-cofre/config.hml.json --saida /tmp/n8n-hml`.
4. Importar fluxo 2 e fluxo 4, conferir os ids, rebuild se mudaram, importar fluxo 3 e fluxo 1 (seções 4 a 6). Apagar os JSON gerados.
5. No banco, à mão e depois de olhar: `agente_modo = teste` e os celulares de Leonardo, Edilaine e Gabriel na `agente_whitelist` (seção 7).
6. Ativar fluxo 3 e fluxo 4; webhook da instância de teste apontando para `https://<n8n>/webhook/<fluxo3Entrada>`, com mensagens enviadas pelo próprio número.
7. Teste de fumaça: "Oi" de um celular da lista. Depois, o roteiro de treino.

## Pendências que o diagnóstico vai confirmar

No banco local (seed), o diagnóstico mostra o que provavelmente também falta em homologação:

- **Textos do sistema em rascunho** (12 de 13): `audio_nao_transcrito`, `midia_recebida`, `lembrete_sessao`, `opcoes_vencidas`, `horario_liberado`, follow-ups e outros. Sem aprovação do Leonardo (e da Edilaine no clínico), a família fica sem resposta nesses caminhos. A aprovação é pela tela do CRM.
- **Base de conhecimento toda em rascunho** (43 itens). Sem itens aprovados, o fluxo 1 não indexa nada e a ferramenta `base_conhecimento` volta vazia. Leonardo e Edilaine aprovam no CRM; depois roda o fluxo 1 uma vez.
- **Apresentação sem URL completa**: `pdf_apresentacao` só tem `path`. Ou o banco ganha a `url` pública do PDF, ou o config ganha `storage.urlPublicaMarketing`. Sem nenhum dos dois, a Isadora não manda o PDF e, por regra, também não fala valor (abre transferência).
- **Municípios**: o seed tem 30. Sem a lista do IBGE, cidade fora da amostra volta "desconhecida" e vira consulta à equipe.
- **`agenda_faixas`**: a 0049 grava a faixa base; o diagnóstico confirma se ela está lá.

## Decisões

- **Sem script novo de cenários.** O roteiro do P28 já faz isso com conversa nova por caso, regras do PRD e relatório com transcrição. O treino ao vivo é no próprio WhatsApp, e a planilha registra a avaliação humana.
- **Sem mudança no prompt da Isadora.** Conteúdo e tom são do Leonardo; os ajustes saem da planilha depois do treino.
- **Calendário de teste no treino**, para criar, mover e apagar eventos sem tocar na agenda real da Edilaine. Troca para a agenda principal no dia de abrir para famílias.
- **Nenhuma migration** (o número 0059 ficou livre).

## Fora do escopo, para depois

- `docs/sessoes/agenda-google.md` (passo 6.1) ainda manda aplicar a 0049 com `supabase db push` contra homologação. Homologação não tem histórico de migrations e nunca recebe `db push`; a 0049 já foi aplicada à mão em 30/10.
- Abrir para famílias reais (`agente_modo = producao`) só depois do aceite de 28 de 28 e da troca para o número real, que depende da conta da UAZAPI ou da Cloud API (T-01).

## Comandos para testar

```sh
node --test --test-concurrency=2 n8n/*.test.mjs
node n8n/build.mjs --env hml --config /fora/do/repo/config.hml.json --saida /tmp/n8n-hml
pnpm e2e:homologacao --grep "C01 ·"     # exige as variáveis KZ_HML_* e o Preview com a rota de captura
```
