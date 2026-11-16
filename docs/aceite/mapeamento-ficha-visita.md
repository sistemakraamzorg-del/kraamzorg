# Mapeamento da ficha de visita (para a Edilaine validar)

Reunião de 15/10/2026. A ficha de visita (`/visita/[id]`) passa a ter
**abertura** no alto, **três blocos** de navegação livre (Puérpera,
Recém-nascido, Amamentação; um aberto por vez, a enfermeira entra e sai de
qualquer um sem perder o que preencheu) e **encerramento** embaixo.

O rascunho abaixo foi marcado na reunião e **ainda não foi validado**:

- Abertura: item 1.
- Puérpera: até o item 2.5 (mamas).
- Amamentação: itens 2.6 a 2.13.
- Recém-nascido: até "sono e rotina" (itens 3 a 5).
- Encerramento: itens finais (6 a 9, último dia, resumo e assinatura).

Nenhum campo foi criado, removido ou renomeado: só a seção de cada bloco
mudou. A distribuição mora na definição do instrumento
(`supabase/dados/instrumentos/doc2-secoes.json`, carregada pela migration
0052), não no código: mudar um bloco de seção é editar esse arquivo.

## Como validar

Marque **OK** ou escreva a seção certa na última coluna. A troca é feita
por bloco (o número da primeira coluna). Se algum campo sozinho precisar
mudar de seção, diga qual: isso pede separar o bloco numa versão nova do
instrumento.

Pontos que pedem atenção:

1. **Item 4 (Orientações adicionais)** caiu no Recém-nascido pelo rascunho
   ("até sono e rotina"), mas três campos dele são de amamentação
   (massagem e extração de leite, correção de pega e posição, livre demanda).
   Fica no Recém-nascido ou vai para a Amamentação?
2. **Item 2.5 (Mamas)** ficou na Puérpera, como no rascunho. Confirmar.
3. **Item 6 (Educação da família)** ficou no Encerramento. Confirmar.
4. **Encerramento**: a reunião citou orientações, pendências, próxima visita
   e horário de saída. Pendências é a lista automática do que falta para
   assinar; próxima visita corresponde a "alinhamento para o dia seguinte"
   (item 8); horário de saída é o check-out do portal (outra frente). Não
   existe campo próprio de "próxima visita" nem de "orientações" no
   encerramento: se precisar, é campo novo do instrumento, decisão sua.
5. **Abertura**: inclui "relato desde a última visita" (item 1), que a
   reunião não citou. Fica na abertura?

| Item | Bloco | Campo | Seção (rascunho) | Onde aparece | Validação |
| :-- | :-- | :-- | :-- | :-- | :-- |
| 1 | Chegada e preparo | Data | Abertura | acima dos blocos | |
| 1 | Chegada e preparo | Horário | Abertura | acima dos blocos | |
| 1 | Chegada e preparo | Acompanhante presente? | Abertura | acima dos blocos | |
| 1 | Chegada e preparo | Pontualidade confirmada | Abertura | acima dos blocos | |
| 1 | Chegada e preparo | Higienização das mãos | Abertura | acima dos blocos | |
| 1 | Chegada e preparo | Apresentação e acolhimento da família | Abertura | acima dos blocos | |
| 1 | Chegada e preparo | Relato desde a última visita coletado | Abertura | acima dos blocos | |
| 2 | Puérpera, estado geral | Bem-estar geral preservado | Puérpera | aba | |
| 2 | Puérpera, estado geral | Queixa de dor? | Puérpera | aba | |
| 2 | Puérpera, estado geral | Dor, intensidade | Puérpera | aba | |
| 2 | Puérpera, estado geral | Sangramento (lóquios) esperado | Puérpera | aba | |
| 2.1 | Sinais vitais | Pressão arterial | Puérpera | aba | |
| 2.1 | Sinais vitais | Temperatura | Puérpera | aba | |
| 2.1 | Sinais vitais | Frequência cardíaca | Puérpera | aba | |
| 2.2 | Ferida operatória | Cesárea sem sinais de infecção | Puérpera | aba | |
| 2.2 | Ferida operatória | Episiotomia ou laceração sem alterações | Puérpera | aba | |
| 2.2 | Ferida operatória | Orientações de cuidado reforçadas | Puérpera | aba | |
| 2.3 | Medicações | Medicações em uso | Puérpera | aba | |
| 2.4 | Autocuidado | Higiene íntima orientada | Puérpera | aba | |
| 2.4 | Autocuidado | Sono e repouso adequados | Puérpera | aba | |
| 2.4 | Autocuidado | Alimentação e hidratação adequadas | Puérpera | aba | |
| 2.4 | Autocuidado | Eliminações e evacuação presentes | Puérpera | aba | |
| 2.5 | Mamas | Túrgidas ou secretantes | Puérpera | aba | |
| 2.5 | Mamas | Flácidas | Puérpera | aba | |
| 2.5 | Mamas | Ingurgitadas | Puérpera | aba | |
| 2.6 | Amamentação e dor | Dor nos mamilos para amamentar | Amamentação | aba | |
| 2.6 | Amamentação e dor | EVN | Amamentação | aba | |
| 2.6 | Amamentação e dor | Intervenções realizadas para dor | Amamentação | aba | |
| 2.7 | Lesão mamilar | Apresenta lesão mamilar? | Amamentação | aba | |
| 2.7 | Lesão mamilar | Escore de trauma mamilar (NTS) | Amamentação | aba | |
| 2.7 | Lesão mamilar | Interrupção adequada da sucção | Amamentação | aba | |
| 2.8 | Técnica | LATCH | Amamentação | aba | |
| 2.8 | Técnica | Teste da linguinha | Amamentação | aba | |
| 2.9 | Laserterapia | FBM aplicada | Amamentação | aba | |
| 2.10 | Hábitos | Uso de bicos artificiais | Amamentação | aba | |
| 2.10 | Hábitos | Uso de forros e conchas | Amamentação | aba | |
| 2.10 | Hábitos | Uso de bomba de extração | Amamentação | aba | |
| 2.11 | Frequência | Sucções por dia | Amamentação | aba | |
| 2.12 | Produção | Produção de leite | Amamentação | aba | |
| 2.13 | Apoio | Sente-se apoiada ao amamentar | Amamentação | aba | |
| 2.13 | Apoio | Quem mais apoia | Amamentação | aba | |
| 3 | RN, avaliação | Cor da pele ictérica | Recém-nascido | aba | |
| 3 | RN, avaliação | Respiração sem sinais de esforço | Recém-nascido | aba | |
| 3 | RN, avaliação | Choro habitual | Recém-nascido | aba | |
| 3 | RN, avaliação | Atividade e responsividade preservadas | Recém-nascido | aba | |
| 3.1 | Sinais vitais do RN | Temperatura | Recém-nascido | aba | |
| 3.1 | Sinais vitais do RN | Frequência cardíaca | Recém-nascido | aba | |
| 3.1 | Sinais vitais do RN | Frequência respiratória | Recém-nascido | aba | |
| 3.1 | Sinais vitais do RN | Peso | Recém-nascido | aba | |
| 3.2 | Cuidados com o RN | Troca de fraldas e avaliação de diurese | Recém-nascido | aba | |
| 3.2 | Cuidados com o RN | Banho orientado ou realizado | Recém-nascido | aba | |
| 3.2 | Cuidados com o RN | Coto umbilical avaliado e cuidado | Recém-nascido | aba | |
| 3.2 | Cuidados com o RN | Vestimenta adequada ao clima | Recém-nascido | aba | |
| 4 | Orientações adicionais | Massagem e extração de leite | Recém-nascido | aba | |
| 4 | Orientações adicionais | Correção de pega e posição | Recém-nascido | aba | |
| 4 | Orientações adicionais | Livre demanda reforçada | Recém-nascido | aba | |
| 4 | Orientações adicionais | Cólica e disquesia | Recém-nascido | aba | |
| 4 | Orientações adicionais | Posturas de conforto | Recém-nascido | aba | |
| 4 | Orientações adicionais | Sinais de fome | Recém-nascido | aba | |
| 4 | Orientações adicionais | Manobra de desengasgo | Recém-nascido | aba | |
| 5 | Sono e rotina | Sono seguro orientado | Recém-nascido | aba | |
| 5 | Sono e rotina | Sinais e janelas de sono explicados | Recém-nascido | aba | |
| 5 | Sono e rotina | Organização em acordo com a rotina familiar | Recém-nascido | aba | |
| 6 | Educação da família | Orientações ao parceiro | Encerramento | abaixo dos blocos | |
| 6 | Educação da família | Dúvidas esclarecidas | Encerramento | abaixo dos blocos | |
| 7 | Apoio emocional | Escuta ativa e emoções validadas | Encerramento | abaixo dos blocos | |
| 7 | Apoio emocional | Sinais de sofrimento emocional | Encerramento | abaixo dos blocos | |
| 8 | Encerramento | Ambiente organizado | Encerramento | abaixo dos blocos | |
| 8 | Encerramento | Alinhamento para o dia seguinte | Encerramento | abaixo dos blocos | |
| 9 | Comunicação | Contato com médico necessário | Encerramento | abaixo dos blocos | |
| 9 | Comunicação | Motivo do contato realizado | Encerramento | abaixo dos blocos | |
| ultimo_dia | Último dia | Contato do obstetra | Encerramento | abaixo dos blocos | |
| ultimo_dia | Último dia | Contato do pediatra | Encerramento | abaixo dos blocos | |
| ultimo_dia | Último dia | Resumo de encerramento | Encerramento | abaixo dos blocos | |
| assinatura | Assinatura | Enfermeira e hora | Encerramento | abaixo dos blocos | |
| resumo | Resumo | Resumo descritivo do dia | Encerramento | abaixo dos blocos | |
