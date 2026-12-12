# Textos para o Leonardo aprovar (12/12/2026)

Estes textos foram escritos pela equipe de desenvolvimento a partir do treinamento v5. Não estão palavra por palavra no documento, então entraram em rascunho e não vão à família até a aprovação. Os textos que estavam literais no documento já entraram aprovados.

Como aprovar: Configurações, aba de mensagens (as mensagens) ou base de conhecimento (os itens da base). Se quiser mudar uma palavra, mude na própria tela antes de aprovar.

## Mensagens para a família

### Parabéns pelo nascimento (sai sozinho com o card da enfermeira assim que for aprovado)

> Que alegria, parabéns pela chegada de {bebe}! 🤍 A {enfermeira} vai entrar em contato com vocês para combinar o início do atendimento.

### Pagamento confirmado

> Pagamento confirmado, {nome}. Obrigado pela confiança. Por volta das 34 semanas a enfermeira vai te chamar para o pré-natal online, e é nesse encontro que vocês montam juntos o plano de cuidado.

### Pagamento confirmado, com 34 semanas ou mais

> Pagamento confirmado, {nome}. Obrigado pela confiança. Como você já está com {semanas} semanas, a enfermeira vai te chamar nos próximos dias para marcar o pré-natal online.

### Retorno entre 28 e 34 semanas

> Oi, {nome}! A agenda para contratação já está aberta, e nós trabalhamos com vagas limitadas. Se fizer sentido, a Edilaine conversa com vocês em torno de 20 minutos, sem compromisso, e quem for estar com você nesses dias pode participar também. Me passa dois dias e horários que ficam bons para vocês?

### Retorno quando chega às 20 semanas

> {nome}, você está chegando às 20 semanas, quando a agenda para contratação abre. Nós trabalhamos com vagas limitadas. A Edilaine tem {opcao_1} para uma conversa com vocês. Fica bom?

## Itens da base de conhecimento da Isadora

A Isadora usa estes textos como informação, não os copia inteiros para a família.

### Amamentação: como a Kraamzorg apoia

> O apoio à amamentação acontece em todas as visitas, com acompanhamento diário da pega e da posição, ajustes práticos de conforto para a mãe e o bebê, e laserterapia, inclusa nos atendimentos quando indicada, para dor e cicatrização do mamilo. O acompanhamento é respeitoso e sem imposição: cada amamentação tem sua história, e o papel da equipe é amparar essa história, não corrigi-la de cima para baixo. Uma revisão sistemática publicada pela BVSalud documenta aumento de 12% para 67% no aleitamento materno exclusivo quando a família recebe visitas domiciliares de suporte qualificado nos primeiros dias. É um dado sobre o que a presença estruturada costuma favorecer, não uma promessa de resultado individual: cada mãe e cada bebê seguem seu próprio ritmo.

### Atendem a minha região?

> A Kraamzorg atende famílias em São Paulo, Londrina e Curitiba (PR). Em São Paulo, a capital e região, incluindo Alphaville. Em Londrina, a cidade e região, incluindo Apucarana e Arapongas. Em Curitiba, a capital, sem taxa de deslocamento, e a região metropolitana: São José dos Pinhais, Colombo, Pinhais, Araucária e Campo Largo, com taxa de deslocamento. Algumas cidades fora de São Paulo capital, Londrina e Curitiba têm taxa de deslocamento. O valor da tabela cobre cada bloco de 6 dias, e num plano de 12 dias ela conta duas vezes. Quando a família perguntar ou quando confirmar o atendimento, o valor da cidade dela vem da consulta de cobertura. Outras cidades em volta de Curitiba, a equipe confirma antes, sem transferir a conversa. Fora dessas praças, ainda não há atendimento, embora a Kraamzorg esteja de olho em outras regiões para o futuro. A confirmação da cobertura para o endereço exato da família sempre passa pela equipe, nunca pelo DDD do telefone.

### Como funciona a reserva

> A reserva é feita antes do parto, pela data provável do parto, a DPP. A agenda para contratação abre a partir de 20 semanas e depois fica sujeita à disponibilidade de vagas. Nós trabalhamos com vagas limitadas. Se o bebê chegar antes ou depois da DPP, a equipe organiza a agenda a partir da reserva já feita e acompanha a família nesse ajuste. A Kraamzorg atende um número limitado de famílias por semana em cada região, para manter presença total e o mesmo padrão técnico em cada visita. Depois da reserva confirmada, a equipe agenda o pré-natal online, e a enfermeira que fará o atendimento só é designada quando a mãe interna para ganhar o bebê.

### Quem atende: fundadores e equipe técnica

> A Kraamzorg Brasil foi fundada por Leonardo Giovanini Rossetto, médico ginecologista e obstetra com pós-graduação em Medicina Fetal, que viu na prática clínica a falta de cuidado entre o hospital e a casa da paciente, e por Edilaine Giovanini Rossetto, enfermeira, mestre e doutora em Enfermagem em Saúde Pública pela USP, com mais de 20 anos em saúde materno-infantil e coordenadora de um projeto multicêntrico financiado pela Fundação Bill & Melinda Gates. Os dois são mãe e filho, com formações que se completam. Os atendimentos domiciliares são feitos por enfermeiras obstétricas ou neonatais especializadas, alinhadas a protocolo internacional e integradas ao cuidado médico da família. A equipe atua em São Paulo, Londrina e Curitiba, sob coordenação de enfermagem da Edilaine. A Kraamzorg não substitui o médico da família: complementa, como a ponte entre o hospital e a vida real em casa.

## Três itens que entraram aprovados, mas vale conferir

Candidatas que querem trabalhar na Kraamzorg, Quando reservar e vagas limitadas, e Laserterapia. O texto é o do documento, com uma instrução nossa para a Isadora ao lado (por exemplo, nunca inventar número de vagas). Estão na base de conhecimento.

## Textos novos de foto e de leitura de etapa (Leonardo, e Edilaine no que é clínico)

- Linhas que a Isadora recebe junto com a foto: "[a família enviou {midia} com a legenda: {legenda}. A imagem segue junto, só como contexto]" e "[a família enviou {midia}, sem legenda. A imagem segue junto, só como contexto]". A família não vê estas linhas.
- Regras de foto no prompt da Isadora: seção "Foto e áudio" de n8n/prompts/isadora-system.md. Resumo: a foto é só contexto; ela nunca avalia exame, laudo, ultrassom ou sinal de saúde; conteúdo clínico vai à equipe; da imagem só aproveita semanas e data prevista do parto.
- Prompt da leitura de etapa: n8n/prompts/classificar-etapa.md. A leitura entra desligada e só liga depois deste OK.

## Jeito de conversar da Isadora (prompt 5.1, teste de 12/12)

No teste pelo WhatsApp com uma família fictícia, a conversa saiu robotizada: blocos grandes de texto, convite para a reunião em quase toda resposta e frases repetidas. A versão 5.1 do prompt (n8n/prompts/isadora-system.md) muda isto e, até o seu OK, roda só com o número de teste:

- Até seis mensagens curtas por resposta, cada uma com uma ideia, de cerca de 160 letras. Lista longa, como os planos ou o que a enfermeira faz, chega dividida em mensagens.
- O convite para a reunião com a Edilaine é feito uma vez. Ele volta quando a família traz um motivo novo, como decidir junto com o parceiro.
- Nenhuma frase se repete na conversa. As frases do desconto e da sede deixam de ser texto pronto: a Isadora passa o mesmo conteúdo com as palavras dela.
- O nome da pessoa aparece no máximo uma vez por resposta.
- A apresentação em PDF sai uma vez por dia. Se a família pergunta valor de novo no mesmo dia, a Isadora cita a apresentação que já enviou.
- A Isadora só diz que vai conferir e responder depois quando passou a pergunta para a equipe de fato.
- Saem as frases de molde ("é natural ter muitas perguntas", "é um investimento importante") e a pressa ("sem deixar muito tempo passar").

Como aprovar: responda ao Gabriel com OK ou com o que quer mudar. O detalhe de cada regra está na seção "O que mudou da 5.0 para a 5.1" do prompt.
