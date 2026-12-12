# Kraamzorg OS: o que falta para usar no atendimento desta semana

Atualizado em 12/12/2026. Cada item diz de quem depende.

## 1. Respostas aos pontos da Camila

### 1.1 A Isadora mover os leads no funil lendo a conversa

Parte disso já acontece. A Isadora move sozinha as etapas do começo do funil: em conversa, qualificado, reunião agendada, nutrição e sem interesse. Ela faz isso pelo que entende da conversa e pela agenda da Edilaine.

Da reunião em diante, quem conduz é o Leonardo, e isso foi decidido de propósito: depois da reunião a Isadora não fala mais com a família. As etapas seguintes mudam sozinhas com fatos do sistema, não com leitura de conversa: proposta enviada, contrato gerado, assinado no Autentique e pagamento confirmado na InfinitePay. Por isso, os leads em negociação que foram atendidos fora do sistema, direto no WhatsApp, ficaram parados.

Proposta: a Isadora passa a sugerir a etapa nas conversas que estão com o Leonardo, e ele confirma com um toque. Mover sozinha depois da reunião muda uma regra travada do projeto e precisa do OK do Leonardo.

### 1.2 Rodar uma leitura nos leads que já entraram

Dá para fazer. É uma rodada única: a Isadora lê o histórico de cada conversa e propõe a etapa, a origem e se é lead, cliente, candidata ou fornecedor. Ninguém recebe mensagem. A equipe revisa a lista e aprova em lote.

Antes de rodar, preciso de duas coisas:
- o OK do Leonardo para a regra acima;
- o OK do custo, porque cada conversa lida é uma chamada à IA. Passo a estimativa com o número de conversas.

### 1.3 Origem do lead: Meta Ads aparece como site

O sistema já tem a origem "Meta Ads", e já tem um jeito de marcar a origem de cada campanha. Hoje ele não está sendo usado, e por isso tudo cai em "site" ou fica sem origem.

Como funciona: cada campanha ganha um link próprio do sistema, no formato `kraamzorg-five.vercel.app/c/CODIGO`. O anúncio aponta para esse link, que abre o WhatsApp com uma mensagem pronta e um código. Quando a família manda essa primeira mensagem, o sistema grava a origem e os UTM da campanha.

O que falta:
- **Agência:** usar esses links nos anúncios de clique para o WhatsApp, um por campanha, com os UTM.
- **Agência:** no formulário do site, mandar junto o `utm_source`, o `utm_medium` e o `utm_campaign` da visita. Hoje o formulário não manda, e por isso todo lead dele vira "site".
- **Leonardo:** aprovar os textos da página do link, que estão em rascunho.
- **Nós:** cadastrar os canais (Meta Ads, Instagram, Google) e mandar os links prontos para a agência. Também vamos ler o UTM do formulário quando ele chegar.

Anúncio que abre o WhatsApp direto, sem passar pelo link, não traz o código. Para esses, o WhatsApp manda um aviso de anúncio na mensagem. Ler esse aviso é trabalho nosso e depende de uma conversa real vinda de anúncio para testar.

### 1.4 Coluna EQUIPE

O sistema já separa quem não é lead: candidata, médico parceiro, fornecedor, consultório e outro. Hoje esses contatos saem do funil e ficam numa lista à parte. O que falta é mostrar essa lista como uma coluna "Equipe e parceiros" ao lado da entrada de leads. É trabalho nosso e não muda nenhuma regra.

### 1.5 Chat da Isadora igual ao WhatsApp

Hoje a caixa de resposta da equipe no sistema manda só texto.

- **Emoji:** o texto já aceita emoji pelo teclado do celular e pelo atalho do computador. Falta um botão de emoji na caixa.
- **Foto e arquivo:** o envio de arquivo já existe por trás, porque a Isadora manda o PDF da apresentação. Falta o botão na tela e guardar o arquivo com segurança. Foto da família é dado de saúde, então o arquivo fica privado e com acesso registrado.
- **Gravar áudio:** falta tudo, da gravação no navegador ao envio.

Os três são trabalho nosso. Sugiro esta ordem: emoji e foto/arquivo nesta semana, áudio na seguinte.

## 2. O que já está no ar

- As correções da trava da Isadora: a segunda chance antes de ela silenciar e o botão "Devolver à Isadora" fechando a transferência de "IA fora do ar".
- O refresh: ao devolver a conversa, a Isadora responde na hora a última mensagem da família, sem cumprimentar de novo.

## 3. O que falta, por quem

### Kraamzorg (Leonardo e Edilaine)

1. Subir o PDF novo da apresentação no Storage e rodar a atualização do banco da v5. Sem isso, a v5 da Isadora não vai ao ar: Curitiba, 20 semanas, "plano", 4x, os novos textos de objeção e de alerta. As instruções já estão com o Gabriel.
2. Aprovar os textos em rascunho em Configurações. Mensagens: parabéns pelo nascimento, régua das 28 a 34 semanas, retorno das 20 semanas e as duas de pagamento confirmado. Base de conhecimento: como funciona a reserva, atendem a minha região, quem atende e amamentação. Enquanto os parabéns estiverem em rascunho, eles não saem sozinhos.
3. Conferir três itens da base que entraram aprovados com instruções nossas junto do texto do documento: candidatas, vagas limitadas e laserterapia.
4. Edilaine: ligar os alertas de estado sensível e de sofrimento emocional, cujos textos já estão aprovados.
5. Edilaine: confirmar se a perda contada como história de outra pessoa deixa de gerar alerta, como pede a regra 7.2. Hoje está assim, com alerta na dúvida.
6. Curitiba: cadastrar as enfermeiras da região, confirmar o limite de 3 famílias por semana e dizer se Curitiba é sede ou só área atendida.
7. Marcar os selos dos planos em Configurações: "Mais escolhido" no Continuado e "Recomendado" no Gemelar Continuado, como no PDF.
8. Leonardo: decidir a sugestão de etapa (1.1) e a leitura dos leads antigos (1.2).
9. Jurídico: ler exames, ultrassom e cartão do pré-natal por foto (item 1.1 da v5) fica fora até o OK do jurídico.

### Agência

1. Usar os links de campanha do sistema nos anúncios de WhatsApp.
2. Mandar os UTM no formulário do site.
3. Mandar o print ou o texto de uma conversa vinda de anúncio, para testarmos a leitura do aviso de anúncio.

### Nós (Gabriel e desenvolvimento)

1. Publicar a v5 assim que o PDF e o banco estiverem prontos, e conferir que o link do PDF abre.
2. Terminar a escolha da forma de pagamento antes do contrato e os parabéns com o card da enfermeira saindo sozinhos. O trabalho está quase pronto e falta testar.
3. Reconhecer a resposta automática do WhatsApp Business, que pausou a Isadora nas conversas de 06/12 e 07/12. Depende do resultado de uma consulta que o Gabriel roda no banco.
4. Rodar os testes de conversa T1 a T13 da v5, que usam a IA de verdade, depois do OK do custo.
5. Cadastrar os canais de campanha e mandar os links para a agência.
6. Ler o UTM do formulário do site e o aviso de anúncio do WhatsApp.
7. Coluna "Equipe e parceiros" no funil.
8. Caixa do chat: emoji e foto/arquivo nesta semana, áudio na seguinte.
9. Sugestão de etapa e leitura dos leads antigos, depois do OK do Leonardo.
