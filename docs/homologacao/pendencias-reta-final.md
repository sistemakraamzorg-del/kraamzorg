# Kraamzorg OS: o que falta para usar no atendimento desta semana

Atualizado em 12/12/2026, à tarde. Cada item diz de quem depende.

## 1. O que foi feito hoje (pronto, ainda não publicado)

Tudo abaixo está programado e testado. Vai ao ar junto, depois que as atualizações do banco (0106 a 0110) rodarem na homologação.

- **Isadora move o lead no funil lendo a conversa.** Ela lê toda conversa, inclusive as que a equipe atende, e move a etapa pelo ponto em que a conversa está. Ler não é responder: quando a conversa está com a equipe, ela continua calada. Move só etapas que não dependem de fato no sistema: em conversa, qualificado, reunião agendada, reunião realizada, nutrição, não qualificado, perdido e em negociação. Contrato, assinatura e pagamento continuam mudando pelos fatos (Autentique e InfinitePay). Nunca volta uma etapa que a equipe moveu. Cada movimento aparece na linha do tempo da família, com o motivo.
- **Leitura dos leads que já entraram.** A mesma leitura roda uma vez nos leads antigos. Primeiro sai uma lista de prévia, sem mover nada, para a equipe conferir. Depois aplica.
- **Canais de campanha.** Nova aba "Canais de captação" em Configurações, com os links prontos para copiar (página do canal, modelo de UTM, mensagem pronta e link do WhatsApp) e o tutorial "Como usar". Versão longa do tutorial: `docs/homologacao/tutorial-campanhas.md`.
- **UTM no formulário do site.** O formulário passa a aceitar UTM. Meta, Facebook ou Instagram pagos viram "Meta Ads"; Google vira "Google". A ficha do lead mostra canal, campanha e anúncio.
- **Foto como contexto.** A Isadora vê a foto só para entender a conversa. Nunca avalia exame, laudo, ultrassom ou sinal de saúde; conteúdo clínico vai à equipe. Da imagem só aproveita semanas e data prevista do parto.
- **Alertas da Edilaine ligados.** Sofrimento emocional recebe o texto 7.5, com o CVV 188. Família em estado sensível recebe o texto 7.4. Perda contada como história de outra pessoa não gera alerta (regra 7.2).
- **Forma de pagamento antes do contrato.** O contrato só é gerado depois de escolher a forma, porque ela muda o valor. O link de pagamento sai na mesma forma.
- **Parabéns pelo nascimento com o card da enfermeira** saindo sozinhos, sempre barrados por freio, estado sensível e "não contatar".

Já estavam no ar desde 11/12: as correções da trava da Isadora e o refresh ao devolver a conversa.

## 2. O que falta, por quem

### Kraamzorg (Leonardo e Edilaine)

1. Aprovar os textos da lista `docs/aprovacao/textos-para-aprovar-12-12.md`. Enquanto o parabéns pelo nascimento estiver em rascunho, ele fica com a coordenação e não sai sozinho. A leitura de etapa entra desligada e liga depois do OK no prompt dela.
2. Curitiba: cadastrar as enfermeiras da região, confirmar o limite de 3 famílias por semana e dizer se Curitiba é sede ou só área atendida.
3. Marcar os selos dos planos em Configurações: "Mais escolhido" no Continuado e "Recomendado" no Gemelar Continuado.
4. Decidir se o comercial também mexe nos canais de campanha. Hoje é só a diretoria e o marketing.

### Agência

1. Usar a mensagem pronta com o código (ou o link do canal) nos anúncios de clique para o WhatsApp, e os UTM no campo "Parâmetros de URL" do Meta Ads, como no tutorial.
2. Mandar os UTM junto no formulário do site.
3. Mandar uma conversa real vinda de anúncio que abre o WhatsApp direto. Com ela, o sistema passa a marcar "Meta Ads" também quando a família apaga o código.
4. Nomear campanhas e anúncios sem acento nem símbolo. Com acento, o UTM é descartado.

### Nós (Gabriel e desenvolvimento)

1. Subir o PDF novo da apresentação no Storage e rodar as atualizações do banco 0105 a 0110 na homologação.
2. Publicar e conferir no ar: link do PDF, aba de canais, formulário do site com UTM.
3. Rodar a lista de prévia da leitura dos leads antigos e mandar à equipe.
4. Reconhecer a resposta automática do WhatsApp Business, que pausou a Isadora em 06/12 e 07/12. Depende de uma consulta no banco.
5. Rodar os testes de conversa T1 a T13 da v5 com a IA de verdade, depois do OK do custo.
6. Coluna "Equipe e parceiros" no funil: feita no branch `r11-coluna-equipe` (D-40). Falta revisar e aplicar as migrations 0113, 0114 e 0115 na homologação.
7. Caixa do chat da equipe: emoji e foto/arquivo, depois gravar áudio.

## 3. Pontos para saber

- A foto comum da família (barriga, quarto do bebê) deixa de avisar a equipe. Só chega à equipe quando a Isadora encaminha.
- Conversas que a equipe atende desde o início e que ainda não viraram família no CRM não são lidas pela leitura de etapa. Criar a família sozinha arriscaria transformar fornecedor ou candidata em lead.
- Algumas etapas não têm volta direta no funil (qualificado, reunião realizada, em negociação). Se a Isadora errar, a equipe corrige movendo para a frente ou pede ajuste.
- Ler exames por foto para avaliar continua fora: a Isadora só usa a foto como contexto.
