# Kraamzorg OS · Dossiê de status · 16/12/2026

Lista única do que foi pedido, do que está pronto e do que falta. Fonte: a conversa inteira do grupo (23/09 a 16/12, com os áudios de dezembro transcritos), o código que está publicado e os documentos de cada rodada. Cada linha foi conferida no código, não de memória.

**Como ler cada linha**

- **FEITO**: o código existe e está na versão publicada em kraamzorg-five.vercel.app (publicação de 15/12). Não quer dizer que foi testado com caso real nesta rodada.
- **FEITO, FALTA PROVAR**: está publicado, mas ninguém testou no ar com caso real, ou depende de um comando no banco cujo resultado ainda não foi conferido.
- **PARCIAL**: uma parte está pronta e outra não. A linha diz qual.
- **FALTA**: não existe.
- **KRAAMZORG**: depende de decisão, dado, texto ou conta do Leonardo, da Edilaine ou da Camila.
- **DROP**: depende de configuração do Gabriel.

**Limite desta revisão.** Nenhuma tela foi aberta com login nesta rodada e o banco não foi consultado direto. Tudo que depende do estado do banco fica como "falta provar" até o Gabriel rodar a consulta `11-conferencia-geral.sql` (só leitura, só contagens).

---

## 1. Resumo

1. Os 11 pontos de 12/12 e 15/12 estão construídos e publicados. Três ainda não se fecham sozinhos: mover os leads antigos no funil (falta um comando), a Isadora responder todo mundo (decisão do Leonardo) e o subdomínio (falta o DNS).
2. A construção do sistema está praticamente toda feita. Pela conferência no código, dos 57 blocos do plano original, 40 estão completos, 13 têm um pedaço de fora e 4 dependem de aceite formal ou de contas da Kraamzorg.
3. O que realmente falta em código é pouco e está na seção 7.
4. O maior volume de pendência é decisão e dado da Kraamzorg (seção 8) e configuração (seção 9).
5. Para a visita de quinta, as telas da enfermeira estão prontas. O risco está na preparação: a enfermeira com acesso e verificação em duas etapas, a família com contrato e alocada, e o checklist ligado no banco publicado, que ainda não foi conferido. O passo a passo está na seção 2.
6. Segurança: senhas, uma chave de API e um CPF foram postados no grupo do WhatsApp ao longo do projeto. Recomendo trocar essas senhas e a chave (seção 9).

---

## 2. Visita real de quinta, 17/12

O portal da enfermeira está pronto: lista do dia, botões "Cheguei" e "Saí da casa", checklist diário completo, registro que funciona sem sinal e sobe sozinho depois. O que precisa acontecer antes, nesta ordem:

| # | Passo | Quem | Situação |
| :-- | :-- | :-- | :-- |
| 0 | A família da visita precisa estar no sistema com contrato. Sem contrato o sistema recusa o registro do nascimento (regra da função de registrar nascimento) | Comercial ou diretoria | A conferir. Se a família foi fechada por fora, avisar o Gabriel hoje. |
| 1 | Convidar a enfermeira: menu Sessões e acessos, Convidar pessoa, com nome, e-mail e papel Enfermeira | Diretoria (Leonardo ou Edilaine) | A fazer. Só a diretoria consegue. |
| 2 | A enfermeira abre o e-mail, cria a senha e cadastra o código do aplicativo autenticador | Enfermeira | A fazer. Em 05/11 os convites por e-mail não chegaram. Se não chegar em 5 minutos, avisar o Gabriel. |
| 3 | Em Equipe, abrir o cadastro dela e escolher o login no campo "Login da profissional" | Coordenação ou diretoria | A fazer. Sem isso ela não vê nenhuma família. |
| 4 | Na família, no Radar: registrar o nascimento, designar a enfermeira titular e registrar a alta, com a data da primeira visita e o período (manhã ou tarde) | Coordenação ou diretoria, com a verificação em duas etapas ativa | A fazer. As visitas D1 a D6 ou D12 só nascem depois desses três registros, nessa ordem. |
| 5 | Instalar o app no celular dela (seção 10) | Enfermeira | A fazer. |
| 6 | Rodar hoje a consulta 11 e olhar as linhas 40 a 45: checklist ligado, termos de alerta, regras de alerta, telefone da coordenação e enfermeiras com acesso completo | Gabriel | A conferir. O banco publicado não recebe os dados de teste, então essas listas podem estar vazias. Se a linha 40 vier vazia, o checklist aparece em branco: há um comando de reserva (`13-reserva-ligar-checklist.sql`), que só roda com o OK da Edilaine. |

Fora isso, o Leonardo consegue acompanhar pelo computador: Radar, Agenda, Evoluções e a ficha da família.

---

## 3. Os 7 pontos de 15/12

| # | Pedido | Situação | Detalhe |
| :-- | :-- | :-- | :-- |
| 1 | Planilha das enfermeiras no sistema | FEITO, FALTA PROVAR | As 8 entraram em 15/12, segundo o Gabriel (linha 44 da consulta 11 confirma). A planilha de hoje trouxe COREN, telefone e região que faltavam: o complemento está pronto no arquivo `10-enfermeiras-complemento.sql` para o Gabriel rodar. Fica de fora o COREN de uma delas (a planilha traz a UF como "a confirmar"). A Edilaine já estava na equipe. |
| 1b | CPF, RG, endereço, e-mail e PIX das enfermeiras | KRAAMZORG | O cadastro da profissional não tem esses campos. Se a Kraamzorg quiser o PIX no sistema (para o pagamento da equipe), é campo novo: avisar. |
| 2 | Falta passar algum dado? | KRAAMZORG | Lista completa na seção 8. |
| 3 | Isadora ligada a todas as etapas | PARCIAL | Tabela na seção 5. Resumo: o que é comercial e financeiro sai sozinho; o que é clínico, luto ou depois da reunião continua com pessoa, por regra do projeto. Três cadências não existem (B, G e H) e dependem de decisão. |
| 4 | Ficou algo pendente do lado de vocês? | KRAAMZORG | Seção 8. |
| 5 | App funcionando no celular | FEITO para a enfermeira, PARCIAL para o escritório | O portal da enfermeira foi feito para instalar no Android e no iPhone e funcionar sem sinal, com teste automático do modo sem sinal. Falta conferir em um aparelho de cada tipo antes de quinta. Para a equipe do escritório, o atalho e a instalação pelo painel foram feitos hoje (seção 11) e ainda não estão publicados. A notificação no celular nunca foi testada em aparelho real. |
| 6 | Passar o link da Vercel para o subdomínio | KRAAMZORG e DROP | Nada a mudar em código. Passo a passo na seção 9. Começa por vocês criarem um registro de DNS. |
| 7 | Chat igual ao WhatsApp: áudio, emoji, arquivo e foto | FEITO, FALTA PROVAR | Publicado em 15/12: gravar e enviar áudio, anexar foto e arquivo (PDF, Word, Excel), emojis, e abrir foto, áudio e documento que a família mandou. Falta um teste real de cada um. Limites: 4 MB por arquivo, não envia vídeo nem figurinha, e abrir mídia da família pede a verificação em duas etapas. |

## 4. Os 4 pontos de 12/12

| # | Pedido | Situação | Detalhe |
| :-- | :-- | :-- | :-- |
| 8 | A Isadora mover o lead no funil lendo a conversa | FEITO, FALTA PROVAR | O Gabriel informou ter ligado em 15/12; a consulta 11 confirma (linhas 10, 11 e 15). Ela lê as conversas das últimas 48 horas a cada 3 minutos e move o cartão, só para frente e só quando tem certeza. Cada movimento fica na linha do tempo com o motivo. |
| 8b | Rodar a leitura nos leads que já estavam lá | PARCIAL | A função existe e só dispara à mão. Só a prévia foi preparada. O comando que aplica está em `12-aplicar-leitura-leads-antigos.sql`, para o Gabriel rodar em lotes de 50. |
| 9 | Origem do lead mostrar Meta Ads | PARCIAL | O cartão e a ficha mostram "Meta Ads" quando o lead chega por anúncio que abre o WhatsApp, ou pelo site com a marca do anúncio no link. Três avisos: nunca foi testado com um anúncio real; quem já entrou marcado como "site" não muda sozinho; não usa a API de conversões da Meta. Para o site, a agência precisa pôr UTM nos anúncios e o formulário precisa repassar. |
| 10 | Coluna Equipe no funil | FEITO, FALTA PROVAR | Chama "Equipe e parceiros" e fica ao lado da entrada: enfermeiras, prestadores e fornecedores. Enfermeira cadastrada é reconhecida pelo telefone e vai para lá sozinha. Quem está nessa coluna sai das ações de marketing. Ressalvas: aparece só na visão em quadro, e quem volta da coluna não tem os retornos antigos religados. |
| 11 | Chat da agente espelhar o WhatsApp | FEITO, FALTA PROVAR | É o ponto 7 acima. |

### Ajustes da Isadora pedidos em 12/12

| Pedido | Situação | Detalhe |
| :-- | :-- | :-- |
| Respostas em tópicos, uma linha por item | PARCIAL | Sai em tópicos com bolinha ("•"), não com traço, e só quando a linha tem o formato "Com a mãe: ...". Hoje o texto da Isadora proíbe o traço e o sistema o retira. Trocar exige mudar essa regra, com aprovação do Leonardo. |
| Dizer quantos dias cada plano atende | FEITO | Cada plano em linha própria, com os dias. |
| Convite da reunião separado dos preços | FEITO | Em resposta muito longa pode voltar a colar. |
| Emoji que não faz sentido (a folha) | PARCIAL | Existe a regra de uso, mas não uma lista fechada de emojis permitidos. Se a Kraamzorg mandar a lista, o sistema passa a cortar o que estiver fora. |
| Semana da gestação | KRAAMZORG | Hoje a Isadora diz que a agenda abre na 20ª semana e, antes disso, combina de voltar. Isso veio do treinamento v5. A mensagem de 12/12 diz outra coisa: pode contratar em qualquer semana e a 20ª é o momento ideal. As duas regras se contradizem. Preciso que o Leonardo diga qual vale. |
| Parar de repetir bom dia e boa tarde | FEITO | |
| Aparecer "digitando" | PARCIAL | O código tenta, mas no teste de 12/12 não apareceu no celular. Falta um teste com outro número. |
| Ler áudio | FEITO | Se não conseguir ouvir, ela pede para escrever e avisa a equipe. |
| Ler foto e print para entender o contexto | PARCIAL | Foto e print ela lê, só para entender e encaminhar, sem interpretar exame. PDF, vídeo e foto muito pesada não são lidos: vão para a equipe e a conversa pausa. |
| Pergunta hipotética travar a conversa | KRAAMZORG | Pergunta hipotética que cita sangramento continua travando, porque a palavra está na lista de termos de alerta e o filtro de saúde roda antes de tudo. Tirar ou afrouxar é decisão clínica da Edilaine. Perguntas sobre o bebê nascer antes da data ou sobre laserterapia não têm termo de alerta e seguem como dúvida comum. |
| Perguntar o nome em vez de usar o do perfil | PARCIAL | Ela pergunta. Ainda pode trocar o nome se a pessoa disser outro na mesma conversa. |
| Destravar a Isadora pela tela | FEITO | Botão "Devolver à Isadora" na conversa. No que está publicado, o motivo da pausa feita pelo sistema ainda aparece como código de sistema, não como frase. A correção para frase foi feita hoje e não está publicada (seção 11). |
| Erro ao tocar em "Marcar como resolvida" | FEITO | Corrigido: transferência que não é comercial resolve com "Atendida pela equipe". |
| Isadora ficar muda sem motivo | FEITO, FALTA PROVAR | A causa eram textos ainda sem aprovação. O comando de aprovação foi rodado em 15/12, segundo o Gabriel. A linha 31 da consulta 11 mostra se sobrou algum em rascunho. |
| Avisos no grupo com o motivo da pausa | FEITO, FALTA PROVAR | Só sai se o grupo real estiver configurado no banco (linha 17 da consulta 11). |

---

## 5. Isadora e as automações, etapa por etapa

"Sozinha" quer dizer que o sistema foi feito para enviar sem ninguém tocar em nada. Para sair de fato, cada envio precisa do texto aprovado e da chave correspondente ligada no banco. Os comandos de 15/12 fizeram isso, mas o resultado ainda não foi conferido: a consulta 11 (linhas 10 a 35) mostra o que está realmente ligado.

| Etapa | O que acontece | Como sai |
| :-- | :-- | :-- |
| Lead novo no WhatsApp | Isadora responde, qualifica e apresenta | Sozinha. Hoje só para os números de teste, até o Leonardo liberar para todos |
| Lead do formulário do site | Isadora manda a primeira mensagem | Sozinha, com o texto aprovado. Sem isso vira tarefa para o comercial |
| Família parou de responder | Retornos nos dias 1, 3, 7 e 14, no máximo quatro | Sozinha, hoje só para os números de teste. O dia 7 só roda se os dois textos dele estiverem aprovados (linha 14 da consulta 11) |
| Valores | Envia o PDF de apresentação | Sozinha, se o PDF estiver no sistema (linha 19 da consulta 11). Sem o PDF ela não passa valores e chama a equipe |
| Reunião com a Edilaine | Consulta a agenda, oferece dois horários, cria o evento com Meet, lembra na véspera e remarca se faltou | Sozinha. Depende da agenda do Google conectada, das faixas de horário da Edilaine e do texto do lembrete aprovado |
| Depois da reunião realizada | Isadora sai da conversa; o Leonardo assume | Pessoa, por regra |
| Funil | Move o cartão lendo a conversa | Sozinha, a conferir (ponto 8 da seção 4) |
| Formulário do contrato | Um clique em "Gerar o link" e o envio vai sozinho | Um clique |
| Link de pagamento | Sai quando a família assina o contrato | Sozinha, com o texto aprovado. Observação: no caminho da ficha do pedido o link já nasce no "Aprovar e enviar", antes da assinatura. Se a regra for só depois de assinar, avisar |
| Pagamento confirmado | Aviso à família (com a variante de 34 semanas) | Sozinha, se os dois textos estiverem aprovados (comando de 15/12, a conferir) |
| Cobrança atrasada | Aviso ao financeiro e tarefa | Só interno. Não há texto para a família. |
| Régua de nutrição | Tarefa com texto sugerido | Pessoa, por regra |
| Perto da data do parto | Tarefa "conferir se o bebê nasceu" | Pessoa, por regra: nada dispara pela data prevista |
| Nascimento | Parabéns com o cartão da enfermeira | Sai quando a coordenação designa a enfermeira e abre a tela da família, com os textos aprovados |
| Arte de boas-vindas | Botão "Enviar pelo WhatsApp" | Um clique, de propósito: alguém confere nome e situação |
| Alta | Boas-vindas com enfermeira, dia e hora | Pessoa. O envio sozinho não está ligado e o guia de alta ainda não existe como arquivo |
| Lembrete de visita para a família | | Não existe e nunca foi pedido |
| Fim do atendimento | Pesquisa de satisfação | Hoje vira tarefa para a coordenação. Dispara no registro da última visita contratada, não em um botão de finalizar. Para sair sozinha faltam o texto aprovado e duas configurações (seção 9) |
| Depoimento e indicação | Tarefa com texto sugerido | Pessoa |
| Evolução para o médico | Enfermeira copia o texto com o link e envia | Pessoa. O envio por e-mail existe no código mas não está na tela, e falta a conta de e-mail |
| Alerta de saúde e avisos à equipe | Grupo, sino e notificação | Sozinha, sem pausa nem horário. Os alertas clínicos do checklist com corte ainda não aprovado pela Edilaine ficam desligados |
| Cadência B (decisão do casal) | | FALTA. Não há regra de quando sai |
| Cadência G (reserva antecipada) | | FALTA. Não pode sair pela data prevista do parto |
| Cadência H (presente) | | FALTA. Não há regra de quando sai |

**Isadora respondendo todo mundo.** Pelo último estado informado, ela está em modo teste e só responde a lista de números autorizados (linha 11 da consulta 11). Trocar para todos é um comando no banco. Não fiz porque é decisão do Leonardo, e porque a regra escrita do projeto diz que produção só roda com a API oficial da Meta, e hoje o número está na UAZAPI. O Leonardo precisa aceitar isso por escrito ou pedir a migração.

---

## 6. Pedidos anteriores da conversa (setembro a dezembro)

| Quando | Pedido | Situação |
| :-- | :-- | :-- |
| 02/10 | Logo conforme o guia, sem cortar | FEITO |
| 02/10 | Visual próximo do HTML da Camila, telas mais compactas, mais gráficos | FEITO |
| 02/10 e 05/10 | Checklist diário completo como a planilha, com data, chegada e saída | FEITO |
| 07/10 | Tour guiado | FEITO |
| 19/10 | Arte de boas-vindas do nascimento, bebê único e gêmeos | FEITO. O texto de gêmeos e a legenda do envio aguardam o OK da Camila |
| 21/10 | InfinitePay, agenda com Meet e contrato de extensão | FEITO, FALTA PROVAR com as contas reais, do começo ao fim |
| 30/10 | Taxa de deslocamento proporcional, 4x no cartão, Pix com 5% | FEITO. A taxa de cada cidade e a condição "Pix à vista" precisam estar cadastradas em Configurações (linha 63 da consulta 11) |
| 30/10 | Pacote sob medida | PARCIAL: cria em Configurações, com atalho a partir da proposta. Não cria dentro da própria proposta, e só a diretoria cria |
| 30/10 | Etiquetas "Aguardando resposta, contrato e pagamento" | FEITO |
| 30/10 | Coluna "Sessão não realizada" e filtro | FEITO |
| 30/10 | Tarefas em lista e filtro por pessoa | FEITO |
| 30/10 | Portal da família fechado até a Kraamzorg abrir | FEITO. Abre em Configurações quando o Leonardo decidir |
| 30/10 | Ficha do pedido, revisão e "Aprovar e enviar" | FEITO, FALTA PROVAR com uma família de teste assinando e pagando |
| 30/10 | Contrato em PDF: bebê único, gêmeos e extensão | PARCIAL: os três existem, mas todo PDF sai com o aviso de que a diretoria ainda não leu o modelo final |
| 30/10 | Vários papéis por pessoa | FEITO |
| 30/10 | Os 9 termos de alerta e o botão de ligar para a coordenação | PARCIAL: o botão só vira ligação quando o telefone da coordenação clínica for informado |
| 03/11 | Esconder "Liberar o portal" com o portal fechado | FEITO |
| 04/11 | Consulta ao CFM | KRAAMZORG: hoje é um link para conferir à mão. A consulta automática exige contrato da Kraamzorg com o CFM |
| 04/11 | Candidatura de enfermeiras pelo site | PARCIAL: pronta e desligada. Falta a chave de proteção contra robôs |
| 04/11 | E-mail da evolução para o médico | PARCIAL: falta a conta de e-mail e ligar o botão na tela |
| 04/11 | Copiloto | FEITO, FALTA PROVAR no ar. Usa a mesma chave de IA da Isadora, que está configurada |
| 05/11 | Login individual para Leonardo, Edilaine e Camila | FEITO, FALTA PROVAR (linha 51 da consulta 11) |
| 09/11 | Trauma mamilar com mama direita e esquerda | FEITO, FALTA PROVAR: aparece se o checklist estiver ligado no banco (linha 40 da consulta 11). O alerta automático do escore 4 ou mais aguarda a Edilaine |
| 09/11 | Pós-venda sair sozinho ao finalizar | PARCIAL: ver "Fim do atendimento" na seção 5 |
| 22/11 | Isadora só nos números de teste | FEITO |
| 24/11 | Formulário do contrato, link de pagamento e cartão pelo WhatsApp | FEITO, FALTA PROVAR. A assinatura eletrônica nunca rodou com a conta real |
| 24/11 | Ata automática das reuniões (Gemini) | PARCIAL: pronto e desligado. Falta o Gemini ligado na conta da Edilaine e a autorização escrita da Kraamzorg para a IA ler a transcrição |
| 25/11 | Grupo de avisos e PDF de apresentação | FEITO, FALTA PROVAR (linhas 17 e 19 da consulta 11) |
| 01/12 | Webhook do site novo | FEITO. O endereço muda quando o subdomínio entrar |
| 09/12 | Limpar os leads de teste | FEITO, segundo a contagem da limpeza de 09/12 (linha 60 da consulta 11 confirma o total) |
| 14/10, 25/11 e 30/11 | Atualizar a planilha de cronograma | Não foi feito na planilha. Este documento ocupa esse lugar |

---

## 7. O que falta em código

Nenhum item desta lista é necessário para a visita de quinta. O que pode travar a visita está na seção 2.

1. Aplicar a leitura de etapa nos leads antigos (comando pronto, falta rodar).
2. Cadências B, G e H. Só depois de a Kraamzorg dizer quando cada uma sai.
3. Alta: o envio sozinho das boas-vindas e o guia de alta como arquivo.
4. Evolução por e-mail para o médico: ligar o botão na tela.
5. Pacote sob medida criado dentro da própria proposta.
6. Lista fechada de emojis da Isadora e a opção de tópico com traço.
7. PDF que a família manda ser lido pela Isadora como contexto.
8. No chat: vídeo, figurinha, localização e reações.
9. Tela para a diretoria ligar e desligar automações (hoje é no banco).
10. Tela de pagamentos para a enfermeira ver o que tem a receber.
11. Limite de envios por minuto também para texto no chat.
12. Dois itens de segurança deixados para rodada própria: lista de destinos aceitos para notificação e termo de busca fora do endereço da página.
13. Texto para cobrança atrasada e lembrete de visita, se a Kraamzorg quiser (nunca foram pedidos).
14. Tela para a equipe responder as perguntas que a Isadora faz antes de responder a família (as funções existem, a tela não foi encontrada).
15. Aviso claro para a equipe quando a Isadora fica em silêncio por falta de texto aprovado.
16. Nota fiscal: a emissão depende do provedor e do certificado da contadora.
17. Testes automáticos de ponta a ponta e conferência visual no celular das entregas de dezembro: não rodaram.

---

## 8. Depende da Kraamzorg

**Para a semana**

1. Fazer os passos 1 a 5 da seção 2 para a enfermeira de quinta.
2. Leonardo: Isadora responde todo mundo, sim ou não, sabendo que o número está na UAZAPI.
3. Leonardo: qual regra vale para a 20ª semana.
4. Edilaine: "sangramento" continua travando pergunta hipotética?
5. Criar o registro de DNS do subdomínio (seção 9).
6. Testar de verdade: mandar e abrir foto, áudio e documento no chat; um contrato assinado e pago do começo ao fim.

**Dados e textos**

7. UF do COREN de uma enfermeira.
8. Telefone da coordenação clínica, para o botão de ligar.
9. Quando sai cada uma das cadências B, G e H.
10. Guia de alta (o arquivo).
11. OK da Camila no texto da arte de gêmeos e na legenda do envio.
12. Leitura final do modelo de contrato pela diretoria, para tirar o aviso do PDF.
13. Lista de emojis permitidos, se quiserem.
14. Quer o PIX da enfermeira no sistema?
15. UTM nos anúncios e no formulário do site, para a origem Meta Ads pegar pelo site.
16. Frase do portal da família e quando abrir.

**Contas que só a Kraamzorg cria**

17. Conta de e-mail transacional, para o e-mail ao médico.
18. Chave de proteção contra robôs, para a candidatura de enfermeiras.
19. Contrato com o CFM, se quiserem a consulta automática.
20. Autorização escrita para a IA ler a transcrição das reuniões.

**Aceite**

21. Treinamentos com diretoria, coordenação e enfermeiras.
22. Termo de aceite assinado, para montar o ambiente definitivo.

**Decisões antigas ainda abertas no projeto.** São 25 grupos de itens marcados "a confirmar", a maioria clínica (cortes de alerta, campos da ficha, protocolo de perda) e comercial (taxas por cidade, regras de reserva, parcelas). Nenhum impede o uso. Posso listar um por um quando quiserem.

---

## 9. Depende da Drop (Gabriel)

1. Rodar `10-enfermeiras-complemento.sql` e apagar o arquivo depois (tem dado real).
2. Rodar hoje `11-conferencia-geral.sql` e colar o resultado. É ele que transforma os "falta provar" em "feito". Se o checklist vier desligado, o `13-reserva-ligar-checklist.sql` liga, com o OK da Edilaine.
3. Rodar `12-aplicar-leitura-leads-antigos.sql` depois de conferir a prévia.
4. Publicar os dois ajustes de hoje (seção 11), se aprovar.
5. Pesquisa de satisfação sair sozinha: pôr o token interno na Vercel e apontar a rota interna para o endereço publicado.
6. Conferir que a conta de administrador tem a verificação em duas etapas.
7. Trocar as senhas e a chave de API que foram postadas no grupo do WhatsApp e passar a guardar só no guia de senhas.
8. Monitoramento de erros: não há conta configurada.
9. Um número real de telefone está em dois registros antigos do histórico do código. Nada foi enviado ao GitHub. Antes de enviar, o histórico precisa ser limpo.

**Subdomínio, passo a passo**

1. Kraamzorg: no painel do domínio, criar um registro CNAME (por exemplo `app`) apontando para `cname.vercel-dns.com`. A Vercel confirma o valor exato quando o domínio é adicionado.
2. Gabriel: adicionar o subdomínio na Vercel (o nome `app` é sugestão; a Kraamzorg escolhe).
3. Gabriel: trocar o endereço base do app e o endereço público usado pela Isadora nas variáveis da Vercel.
4. Gabriel: trocar no banco os endereços que o agendador chama (retornos e varredura da Isadora, rota interna da pesquisa). Com o endereço velho, esses envios param.
5. Gabriel: trocar no Supabase o endereço do site e a lista de retornos do login (convite e redefinição de senha).
6. Gabriel: trocar o endereço dos webhooks na UAZAPI e na Autentique, e avisar o webdesigner do endereço novo do webhook do site.
7. Manter o endereço da Vercel funcionando por um tempo: links já enviados (formulário do contrato, pesquisa, pagamento) continuam apontando para ele.
8. Quem já instalou o app no celular precisa instalar de novo pelo endereço novo.

Por causa do passo 8, o melhor é fazer a troca depois da visita de quinta, ou antes de a enfermeira instalar.

---

## 10. Como instalar o app no celular

Há uma tela com este passo a passo em `kraamzorg-five.vercel.app/instalar`.

**Android (Chrome)**

1. Abrir o endereço no Chrome e entrar.
2. Tocar nos três pontinhos no alto.
3. Tocar em "Instalar app" ou "Adicionar à tela inicial".
4. Confirmar. O ícone da Kraamzorg aparece na tela do celular.

**iPhone (Safari)**

1. Abrir o endereço no Safari (precisa ser o Safari).
2. Tocar no ícone de compartilhar.
3. Tocar em "Adicionar à Tela de Início".
4. Confirmar.

---

## 11. Feito nesta rodada (16/12)

1. Conversa do grupo lida inteira, com os 15 áudios de dezembro transcritos, e cruzada com o código.
2. Código conferido item por item: 194 verificações.
3. Variáveis de produção conferidas por nome: faltam a conta de e-mail, a chave contra robôs, o token interno da pesquisa e o monitoramento.
4. Planilha de enfermeiras de hoje comparada com o que subiu em 15/12; complemento escrito.
5. Consulta de conferência do banco escrita e testada em banco local.
6. Comando que aplica a leitura nos leads antigos escrito.
7. Ajuste: o motivo da pausa da Isadora aparece em frase, não em código, nos dois lugares da conversa em que ele é mostrado. A tradução tem teste; as duas telas não.
8. Ajuste: atalho "Instalar no celular" no menu da equipe (computador e aba Mais do celular) e o app instalável também no painel. O atalho do computador tem teste; o do celular não.

Os ajustes 7 e 8 passaram por uma revisão separada, que pediu correções; as correções foram feitas e passam em tipos, lint e testes. Estão só no computador do Gabriel, no ramo `r14-dossie-ajustes`, sem commit. Não foram publicados nem abertos no navegador.

---

## 12. O que esta revisão não cobriu

- Os documentos do Drive (atas, auditorias, treinamento v3 a v5 e a devolutiva de 10/12) não foram relidos linha por linha. A conferência partiu da conversa e do que cada rodada registrou sobre eles.
- Nenhuma tela foi aberta no celular nem no computador nesta rodada.
- O estado real do banco (o que está ligado, quantos textos aprovados, quem tem acesso) só fecha com a consulta 11.
