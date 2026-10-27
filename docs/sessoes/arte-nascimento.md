# Arte de boas-vindas do nascimento

Pedido do Leonardo depois da reunião de 15/10: quando o bebê nasce, a equipe monta no Canva um post com o nome da mãe e manda no WhatsApp. Agora o sistema faz isso.

## O que foi feito

- Botão **Gerar arte de boas-vindas** em dois lugares:
  - ficha da família (`/familias/[id]`), na coluna lateral, abaixo das datas;
  - alocação do radar (`/radar/[familiaId]`), seção "Arte de boas-vindas", que aparece assim que o nascimento é registrado.
- O botão só aparece com o nascimento registrado e sem freio: na ficha, estado `normal` ou `atencao`; na alocação, só `normal`, como os outros registros de lá. Em perda ou intercorrência ele não existe.
- Diálogo: modelo **Bebê único** ou **Gêmeos** (começa pelo que o cadastro diz), nome da mãe já preenchido e editável, foto opcional do próprio aparelho, prévia, **Compartilhar** (Web Share com arquivo, abre o WhatsApp no celular) e **Baixar**. Sem suporte a compartilhar arquivo, o botão baixa.
- A imagem é um PNG de 1080 x 1080 (post do Instagram, como o modelo), montado no navegador com canvas (`src/modules/crm/arte-boas-vindas/desenho.ts`). Nada sobe para o servidor nem para o storage: nem a foto, nem a arte.
- Nome do arquivo sempre `boas-vindas-kraamzorg.png`. O nome da mãe não vai para nome de arquivo, URL nem query string.
- Textos em `mensagem_modelo` (migration `0054_arte_boas_vindas.sql`, também nas fixtures da demonstração):

| Chave | Texto | Status |
| :-- | :-- | :-- |
| `arte_boas_vindas_nome` | `{nome},` | aprovado |
| `arte_boas_vindas_titulo` | Uma nova história / acaba de nascer. | aprovado |
| `arte_boas_vindas_texto` | Que a chegada do seu bebê traga... | aprovado |
| `arte_boas_vindas_texto_gemeos` | Que a chegada dos seus bebês traga... | **rascunho** |
| `arte_boas_vindas_destaque` | Sejam bem-vindos / a esse novo começo! | aprovado |
| `arte_boas_vindas_marca` | Kraamzorg Brasil | aprovado |
| `arte_boas_vindas_slogan` | Ao seu lado no pós-parto. | aprovado |

Os textos do bebê único são os do modelo que a equipe já usa, por isso entram aprovados. O original tem "à esse novo começo"; aqui está "a esse", sem crase. O de gêmeos é novo: fica em rascunho e o diálogo avisa "O texto de gêmeos ainda está em revisão" até a Camila validar. Faltando qualquer chave, o botão não aparece (arte pela metade não sai).

## Decisões

- **Navegador, não servidor.** Gerar com canvas no aparelho mantém a foto do bebê fora do servidor, não precisa de rota nova nem de autorização extra, e usa as fontes que a página já carregou. O `next/og` (Satori) não lê WOFF2, então pediria baixar TTF de todas as fontes.
- **Foto.** O modelo do Canva tem 14 páginas, uma por cliente, todas no mesmo layout (só o nome muda; a página 14 é um estudo de outro layout). Não existe versão de gêmeos. A foto do polaroide é elemento pago do Canva: fora dele vem com marca d'água e a licença não cobre uso no sistema. Por isso a equipe escolhe a foto no celular; sem foto, o polaroide leva o logo dourado (`/brand/logo-vertical-dourado.png`).
- **Fontes.** Título em Jost 300, texto em Inter, como o resto do sistema. A letra cursiva do Canva (assinatura) virou **Allison** (Google Fonts, SIL OFL 1.1), arquivo `src/app/fonts/allison-latin-400-normal.woff2`, carregado só por esta tela (`preload: false`).
- **Cores.** As do modelo puxadas para a paleta: dourado `#B89757`, marinho `#0F1F34`, fundo areia claro. A arte é imagem para a família, não tela do sistema, então o desenho tem as próprias cores no arquivo de desenho.
- Os nomes reais das clientes que aparecem nas páginas do Canva não entraram no repositório. Exemplos e testes usam "Helena" e as famílias "Teste".

## O que ficou de fora

- Foto padrão da marca para o polaroide (falta uma foto própria da Kraamzorg com licença de uso).
- Guardar histórico de artes geradas (não pedido; nada é gravado).
- Teste de ponta a ponta no Playwright: a geração foi conferida por script local (abaixo), não entrou na suíte e2e.

## Pendências novas

- PRD 22.2, **C-37**: Camila valida o texto de gêmeos e diz se quer uma foto padrão no lugar do logo.
- Migration `0054` escrita e **não aplicada**. Aplicar só depois da revisão.

## Como testar

```bash
pnpm vitest run src/modules/crm/arte-boas-vindas
KZ_DADOS=demonstracao NEXT_PUBLIC_APP_ENV=desenvolvimento pnpm dev
```

1. Entre como Diretoria (código 123456).
2. Famílias, "Família Teste Jade" (já nasceu). Na coluna lateral, "Gerar arte de boas-vindas". O nome vem "Camila Teste Jade"; troque por um primeiro nome.
3. Alterne Bebê único e Gêmeos e veja o aviso de rascunho no de gêmeos.
4. "Escolher a foto", depois "Baixar": o arquivo chega como `boas-vindas-kraamzorg.png`. No celular, "Compartilhar" abre a folha de compartilhamento.
5. Radar, "Família Teste Margarida": a seção aparece depois do nascimento. Na demonstração o nome vem vazio, porque as famílias do radar não têm ficha nas fixtures; no Supabase vem da pessoa com papel `mae`.
6. Família com freio puxado: o botão não aparece.

## Estado no encerramento (27/10)

Pronto: botão e diálogo na ficha e na alocação, desenho dos dois modelos, textos na migration 0054 e nas fixtures, teste das funções puras (verde), typecheck verde. PNGs de exemplo conferidos na tela (nome fictício "Helena"), fora do repositório.

Falta, em ordem:

1. `pnpm lint` do repo inteiro (interrompido no encerramento por falta de CPU; o typecheck passou).
2. Invariantes do fim de sessão: `pnpm test`, `supabase test db` (ou `supabase/sem-docker/scripts/testar.sh`), `pnpm e2e:offline`, `gitleaks detect --no-banner`.
3. Revisão humana da migration `0054_arte_boas_vindas.sql` (escrita, não aplicada) e depois `supabase db push` em homologação.
4. Abrir o PR para `drop/redesenho-camila-v2` só com o OK do Gabriel.

Depende da Kraamzorg: Camila valida o texto de gêmeos e diz se quer uma foto padrão (C-37).

Para retomar:

```bash
cd ~/Desktop/kraamzorg/.claude/worktrees/local-arte-nascimento-94f613
git switch arte-nascimento-boas-vindas
pnpm lint && pnpm test && gitleaks detect --no-banner
```
