# Equipe e candidatura com anexos (Auditoria 2, itens 33 e 34)

Sessão r4-equipe-anexos, de `revisao2-homologacao` @ 95b22cb. Migration **0063**, escrita e não aplicada.

## O que foi feito

**33. Documentos da equipe com arquivo**
- Cada documento da profissional aceita um arquivo (PDF, PNG ou JPG) no bucket privado `documentos`, em `profissionais/<id da profissional>/documentos/<id do documento>-<código>.<ext>`. Só ids no nome.
- Tela da Equipe (`/equipe/[id]`): o formulário de documento ganhou o campo de arquivo, e cada documento da lista tem "Abrir o arquivo" e "Anexar/Trocar o arquivo". O campo de login da profissional (0057) ficou como estava.
- Perfil da enfermeira: a lista "Seus documentos" mostra "Abrir o arquivo" nos dela.
- Tipos sugeridos (parâmetro `documento_profissional_tipos`): Carteira do COREN, Diploma de enfermagem, Pós-graduação, Currículo, CPF, Foto, Contrato de prestação de serviço, Comprovante de vacinação, MEI.
- Trocar o arquivo apaga o anterior do storage.

**34. Candidatura com anexos**
- Banco de talentos interno: a ficha da candidata tem o bloco "Currículo e diplomas" (lista, abrir, anexar). O formulário de nova candidata aceita currículo e diploma.
- Página pública `/candidatura`: formulário com campos de currículo e diploma. **Continua desligada** (`parametro.talentos_pagina_publica.ativa = false`); nada foi ligado.

## Segurança

- Arquivo nunca público: bucket privado, sem política de `storage.objects` para `authenticated` nem `anon` (o storage nega sem política). O navegador nunca fala com o storage. O servidor, depois de `api.*` conferir papel e AAL2, grava e abre com a chave de serviço; o link é uma URL assinada de 60 segundos (rotas `/api/documentos-equipe/<id>` e `/api/talentos-anexos/<id>`, sem cache, `nosniff`, nome do arquivo pelo id).
- Tipo pelo conteúdo, no servidor: `lerAnexoEnviado` olha os primeiros bytes (PDF, PNG, JPEG). Extensão e tipo do navegador não valem.
- Tamanho e quantidade em `parametro.anexos_pessoas` (nada no código): equipe e coordenação, 3 MB; página pública, 1,5 MB por arquivo e 2 por envio (a Vercel corta o corpo em 4,5 MB). O banco confere de novo o tamanho e a quantidade.
- Limite de envios por origem na página pública: o existente (`tentativas_max` e `janela_minutos`, HMAC da origem), que já conta cada envio. Turnstile antes de tudo.
- Anexo público só entra em candidata **nova**: `candidatura_enviar` devolve o id só ao servidor, e `candidatura_anexar` só aceita candidata de origem `pagina_publica` criada nos últimos 10 minutos. Quem reenvia com telefone ou e-mail de alguém que já está na base não consegue pendurar arquivo nela.
- Caminho conferido no banco (restrição em `documento_profissional.arquivo_path`, regex nas funções, restrição em `candidata_anexo`). Abrir arquivo grava no `log_auditoria` só ids.
- Quem vê e envia: coordenação e diretoria (AAL2). A enfermeira só lista e abre os documentos dela (`api.documento_profissional_caminho`, `api.documentos_profissional_arquivos`); não envia.

## Banco (0063)
- Bucket `documentos` se não existir (protegido por `to_regclass`, para o ambiente sem storage).
- `privado.candidata_anexo` (sem grant, RLS ligada, auditada).
- api: `documentos_profissional_arquivos`, `documento_profissional_caminho`, `anexar_documento_profissional`, `talento_anexos`, `talento_anexar`, `talento_anexo_caminho`. public (só `service_role`): `candidatura_limites`, `candidatura_anexar`; `candidatura_enviar` ganhou o `candidata_id` na resposta.
- Teste 007 e ADR 0002 atualizados; pgTAP novo `063_anexos_equipe_candidatura.sql`.

## Decisões
- O arquivo sobe depois de `api.salvar_documento_profissional` (a assinatura dela não mudou). O arquivo é conferido antes de salvar o documento, para não ficar documento sem arquivo por causa de arquivo recusado.
- Não há botão de remover anexo (nem de documento). Apagar a candidata apaga as linhas de anexo, mas os arquivos ficam no storage até alguém removê-los: pendência para a rotina de eliminação a pedido (LGPD).
- A coluna `arquivo_path` do documento ficou editável direto por coordenação e diretoria (grant da 0007), mas a restrição só aceita o caminho da própria profissional.

## Pendências
- Remoção de anexo e limpeza do storage na eliminação a pedido.
- Ligar a página pública é com o parâmetro, quando a Kraamzorg pedir.
- Lista final dos tipos de documento depende da Edilaine (`[confirmar]`).

## Como testar
```bash
supabase/sem-docker/scripts/resetar.sh && pg_prove ... supabase/tests/063_anexos_equipe_candidatura.sql
pnpm typecheck && pnpm lint && pnpm exec vitest run --maxWorkers=2
```
Demonstração: `/equipe/<id>` como coordenação, anexar um PDF a um documento e abrir. `/talentos/<id>`, bloco "Currículo e diplomas".
