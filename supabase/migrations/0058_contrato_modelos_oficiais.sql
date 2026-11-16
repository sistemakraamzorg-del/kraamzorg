-- =============================================================================
-- 0058_contrato_modelos_oficiais.sql
-- Contratos iguais aos três modelos da Kraamzorg (pasta Contratos do Drive,
-- atualizada pela Camila em 27/10/2026: CONTRATO - 1 BEBÊ, CONTRATO GEMELAR e
-- CONTRATO EXTENSÃO) e dados reais da empresa.
--
--   1. parametro.contrato_modelo: valor e dias passam a sair também por
--      extenso, como nos modelos ("R$ 8.100,00 (oito mil e cem reais)",
--      "12 (doze) dias"), a carga diária como "03h00min" e "+ 1 teleconsulta";
--      preâmbulo com a redação do Drive. Mesmo formato da 0051, mesmas
--      cláusulas. aprovado continua false até a Kraamzorg ler um PDF gerado.
--   2. parametro.contrato_kraamzorg: razão social, CNPJ e endereço da
--      contratada. Mescla (||): preserva signatario_*, representante_* e o que
--      mais já estiver preenchido à mão no banco. CPF e RG do representante
--      NÃO entram aqui (dado pessoal, só no cofre e no banco).
--
-- Dado de cliente: nenhum. Nome, CPF e endereço da contratante, valores e
-- datas continuam vindo do contrato. Só escrita; aplicar depois da revisão.
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('contrato_modelo', $modelo${
  "versao": "Kraamzorg 2026-10-27",
  "aprovado": false,
  "titulo": "Contrato de prestação de serviços de assistência domiciliar pós-natal",
  "aviso_rascunho": "Modelo adaptado dos contratos da Kraamzorg, ainda sem a leitura final da diretoria.",
  "profissional": "enfermeira neonatal ou obstétrica",
  "partes": {
    "contratada": "CONTRATADA",
    "contratante": "CONTRATANTE",
    "pagador": "PAGADOR(A)",
    "testemunha": "TESTEMUNHA"
  },
  "preambulo": "As partes resolvem celebrar o presente Contrato de Prestação de Serviços de Assistência Domiciliar Pós-Natal, que se regerá pelas cláusulas e condições a seguir.",
  "frentes": [],
  "valores": {
    "pacote": "Valor do pacote",
    "desconto": "Desconto",
    "taxa": "Taxa de deslocamento",
    "total": "Total",
    "forma": "Forma de pagamento",
    "forma_uma_vez": "À vista, pelo link de pagamento, na data da assinatura.",
    "forma_parcelada": "Em até {parcelas} vezes sem juros, pelo link de pagamento, na data da assinatura.",
    "forma_pix": "Pix à vista, pelo link de pagamento, na data da assinatura.",
    "forma_cartao": "Cartão de crédito em até {parcelas} vezes sem juros, pelo link de pagamento, na data da assinatura."
  },
  "clausulas": [
    {
      "titulo": "Cláusula primeira. Objeto",
      "texto": "O presente contrato tem por objeto a prestação de serviços de assistência domiciliar pós-natal, a serem realizados pela CONTRATADA por meio de {profissional} devidamente capacitada, por ela indicada, no domicílio da CONTRATANTE, nos primeiros dias subsequentes ao parto, conforme protocolo previamente contratado (vide Anexo I).",
      "paragrafos": [
        {
          "texto": "Parágrafo primeiro. Os serviços compreendem, de forma não exaustiva, a realização de cuidados assistenciais à CONTRATANTE e ao recém-nascido, incluindo o monitoramento de sinais vitais básicos, apoio e orientação à amamentação e alimentação do bebê, instruções quanto aos cuidados gerais com o recém-nascido, auxílio na adaptação da rotina familiar ao período pós-parto e laserterapia na puérpera.",
          "modelos": [
            "padrao",
            "extensao"
          ]
        },
        {
          "texto": "Parágrafo primeiro. Os serviços compreendem, de forma não exaustiva, a realização de cuidados assistenciais à CONTRATANTE e aos recém-nascidos, incluindo o monitoramento de sinais vitais básicos, apoio e orientação à amamentação e alimentação dos bebês, instruções quanto aos cuidados gerais com os recém-nascidos, auxílio na adaptação da rotina familiar ao período pós-parto e laserterapia na puérpera.",
          "modelos": [
            "gemelar"
          ]
        },
        "Parágrafo segundo. Os serviços prestados não possuem natureza médica, não substituem a atuação de médicos, obstetras ou pediatras, e não incluem diagnósticos, prescrição de medicamentos ou procedimentos clínicos invasivos.",
        "Parágrafo terceiro. A atuação da CONTRATADA limita-se ao escopo assistencial e educativo, devendo a CONTRATANTE manter acompanhamento médico regular sempre que necessário, e sempre seguir as recomendações dos profissionais médicos que acompanham o seu desenvolvimento e gestação."
      ]
    },
    {
      "titulo": "Cláusula segunda. Execução dos serviços",
      "texto": "",
      "paragrafos": [
        {
          "texto": "Os serviços serão prestados por profissionais indicados pela CONTRATADA, devidamente capacitados, observando-se os protocolos assistenciais institucionais da Kraamzorg Brasil e protocolos internacionais de cuidados, padrões técnicos e boas práticas aplicáveis à assistência domiciliar pós-natal. A atuação das enfermeiras acontece de maneira integrada e complementar aos profissionais médicos que acompanham a mãe e o bebê, sem substituí-los.",
          "modelos": [
            "padrao",
            "extensao"
          ]
        },
        {
          "texto": "Os serviços serão prestados por profissionais indicados pela CONTRATADA, devidamente capacitados, observando-se os protocolos assistenciais institucionais da Kraamzorg Brasil e protocolos internacionais de cuidados, padrões técnicos e boas práticas aplicáveis à assistência domiciliar pós-natal. A atuação das enfermeiras acontece de maneira integrada e complementar aos profissionais médicos que acompanham a mãe e os bebês, sem substituí-los.",
          "modelos": [
            "gemelar"
          ]
        },
        "Parágrafo primeiro. A prestação dos serviços ocorrerá exclusivamente no domicílio da CONTRATANTE, pelo período previamente contratado, conforme cronograma e carga horária definidos no ato da contratação.",
        "Parágrafo segundo. A CONTRATADA poderá, em circunstâncias excepcionais, e mediante justificativa e aviso prévio, substituir o profissional designado, garantindo a continuidade e a qualidade do atendimento, sem prejuízo à CONTRATANTE, sendo que prioritariamente, os atendimentos serão realizados durante todo o período do contrato pela mesma profissional."
      ]
    },
    {
      "titulo": "Cláusula terceira. Obrigações da CONTRATADA, prestadora de serviços",
      "texto": "Constituem obrigações da CONTRATADA:",
      "itens": [
        "Prestar os serviços com zelo, ética, diligência e observância às boas práticas assistenciais;",
        "Disponibilizar profissionais capacitados e orientados quanto aos protocolos de atendimento;",
        "Zelar pela postura profissional, respeito, discrição e conduta adequada no ambiente domiciliar;",
        "Prestar esclarecimentos à CONTRATANTE sobre os serviços realizados, sempre que solicitado;",
        "Manter sigilo absoluto sobre todas as informações pessoais, familiares e de saúde da CONTRATANTE;",
        "Cumprir integralmente a legislação aplicável, inclusive o Código de Defesa do Consumidor e a LGPD."
      ]
    },
    {
      "titulo": "Cláusula quarta. Obrigações da CONTRATANTE",
      "texto": "Constituem obrigações da CONTRATANTE, no âmbito do presente contrato:",
      "itens": [
        {
          "texto": "Fornecer informações verdadeiras e relevantes sobre sua condição de saúde e do recém-nascido, devendo notificar à empresa CONTRATADA no dia do nascimento do bebê, inclusive com a provável data de alta, para que o início da prestação de serviços ocorra no dia subsequente ao da alta hospitalar;",
          "modelos": [
            "padrao",
            "extensao"
          ]
        },
        {
          "texto": "Fornecer informações verdadeiras e relevantes sobre sua condição de saúde e dos recém-nascidos, devendo notificar à empresa CONTRATADA no dia do nascimento dos bebês, inclusive com a provável data de alta, para que o início da prestação de serviços ocorra no dia subsequente ao da alta hospitalar;",
          "modelos": [
            "gemelar"
          ]
        },
        "Permitir o acesso do profissional ao domicílio nos horários previamente acordados, conforme o protocolo do Anexo I;",
        "Respeitar as orientações assistenciais fornecidas pela CONTRATADA;",
        "Comunicar previamente qualquer intercorrência que possa impactar a execução dos serviços;",
        "Efetuar o pagamento do valor contratado, na forma e prazo ajustados."
      ],
      "paragrafos_finais": [
        "Parágrafo primeiro. A informação do nascimento por parte da CONTRATANTE no exato dia do nascimento é o ato que garante o início da prestação de serviços no primeiro dia subsequente ao da alta hospitalar, caso essa informação não seja enviada à CONTRATADA, esta não está obrigada e não será penalizada, caso não seja possível iniciar os serviços na data acordada."
      ]
    },
    {
      "titulo": "Cláusula quinta. Do valor e da forma de pagamento",
      "valores": true,
      "texto": "",
      "paragrafos": [
        {
          "texto": "Pelos serviços objeto deste contrato, a CONTRATANTE pagará à CONTRATADA o valor total de {total_extenso}, correspondente ao protocolo de {dias_extenso} dias consecutivos de atendimento, com atendimento diário de {horas_por_visita_hm} + 1 teleconsulta de pré-natal, onde será realizado alinhamento de expectativas e elaboração de um plano de cuidados pós-parto para a família.",
          "modelos": [
            "padrao",
            "gemelar"
          ]
        },
        {
          "texto": "Pelos serviços objeto deste contrato, a CONTRATANTE pagará à CONTRATADA o valor total de {total_extenso}, correspondente à extensão de mais {dias_extenso} dias consecutivos de atendimento, com atendimento diário de {horas_por_visita_hm}.",
          "modelos": [
            "extensao"
          ]
        },
        "Parágrafo primeiro. O pagamento será efetuado pela CONTRATANTE na data de assinatura do presente contrato, através de link de pagamento, valendo o recibo de pagamento como comprovante.",
        "Parágrafo segundo. Em caso de desistência por parte da CONTRATANTE após o início dos serviços, não haverá devolução dos valores já pagos, vez que a agenda das profissionais é reservada com antecedência, já em caso de desistência antes do início da prestação de serviços, serão restituídos à CONTRATANTE 50% do valor efetivamente pago.",
        {
          "texto": "Parágrafo terceiro. Condições especiais desta contratação: {condicoes_especiais}",
          "condicoes_especiais": true
        }
      ]
    },
    {
      "titulo": "Cláusula quinta. Do pagamento",
      "somente_presente": true,
      "texto": "O pagamento deste contrato é feito por {pagador}, que presenteia a CONTRATANTE. Os valores são tratados entre a CONTRATADA e quem paga e não constam neste documento.",
      "paragrafos": [
        "Parágrafo único. Em caso de desistência após o início dos serviços, não haverá devolução dos valores já pagos, vez que a agenda das profissionais é reservada com antecedência, já em caso de desistência antes do início da prestação de serviços, serão restituídos a quem pagou 50% do valor efetivamente pago."
      ]
    },
    {
      "titulo": "Cláusula sexta. Confidencialidade e proteção das informações",
      "texto": "As partes comprometem-se a respeitar integralmente a confidencialidade das informações trocadas, especialmente dados pessoais e dados sensíveis, nos termos da Lei nº 13.709/2018 (LGPD).",
      "paragrafos": [
        "Parágrafo primeiro. A CONTRATADA utilizará os dados da CONTRATANTE exclusivamente para a execução dos serviços contratados.",
        "Parágrafo segundo. É vedada qualquer divulgação de informações ou imagens da CONTRATANTE sem autorização expressa e específica."
      ]
    },
    {
      "titulo": "Cláusula sétima. Da responsabilidade",
      "texto": "A CONTRATADA responde pela adequada prestação dos serviços nos limites do objeto contratual, não se responsabilizando por:",
      "itens": [
        "intercorrências decorrentes de omissão de informações relevantes pela CONTRATANTE;",
        "descumprimento de orientações assistenciais;",
        "eventos decorrentes de condições clínicas que demandem intervenção médica especializada."
      ],
      "paragrafos_finais": [
        "Fica eleito o Foro da Comarca de São Paulo/SP, com renúncia expressa a qualquer outro, por mais privilegiado que seja, para dirimir quaisquer dúvidas, controvérsias ou litígios oriundos deste contrato, inclusive aqueles decorrentes de sua interpretação, execução, inadimplemento, rescisão ou validade."
      ]
    },
    {
      "titulo": "Anexo I. Protocolo de serviços",
      "texto": "",
      "grupos": [
        {
          "titulo": "Para a mãe",
          "itens": [
            "exame das mamas e consultoria de amamentação;",
            "recuperação física e cuidados pós-parto;",
            "acompanhamento da involução uterina;",
            "avaliação da cicatrização e dos sangramentos;",
            "bem-estar emocional e escuta;",
            "apoio para redução de inseguranças e sobrecarga;",
            "esclarecimento das dúvidas do dia a dia."
          ]
        },
        {
          "titulo": "Para o bebê",
          "itens": [
            "acompanhamento do peso, sinais vitais e curva de adaptação;",
            "observação de icterícia, hidratação e eliminações;",
            "higiene e curativo do umbigo;",
            "apoio no banho diário;",
            "identificação precoce de sinais de alerta;",
            "orientação sobre o choro e as necessidades do bebê;",
            "orientação sobre rotina de sono e alimentação."
          ]
        },
        {
          "titulo": "Para a amamentação",
          "itens": [
            "laserterapia mamilar, se houver indicação;",
            "acompanhamento da pega e da posição;",
            "ajustes práticos para o conforto da mãe e do bebê;",
            "apoio respeitoso e estímulo à continuidade do aleitamento."
          ]
        },
        {
          "titulo": "Para a família",
          "itens": [
            "orientação ao pai e à rede de apoio;",
            "alinhamento de expectativas, papéis e funções;",
            "inclusão do acompanhante nos cuidados;",
            "redução de informações conflitantes;",
            "organização da rotina doméstica;",
            "educação prática baseada em evidências."
          ]
        }
      ]
    }
  ],
  "assinaturas": "Por estarem justas e acordadas, as partes assinam este instrumento por meio da plataforma de assinatura eletrônica Autentique, com a testemunha indicada pela CONTRATANTE, quando houver."
}$modelo$::jsonb,
   'Modelo do contrato (P31; ficha de pedido 0051; modelos oficiais 0058): bebê único, gemelar e extensão da Kraamzorg. Variáveis: {total}, {total_extenso}, {dias}, {dias_extenso}, {horas_por_visita}, {horas_por_visita_hm}. aprovado = false até a leitura da Kraamzorg [confirmar: Leonardo e Camila].')
on conflict (chave) do update set valor = excluded.valor, descricao = excluded.descricao;

insert into public.parametro (chave, valor, descricao) values
  ('contrato_kraamzorg', $kz${"razao_social":"KRAAMZORG BRASIL LTDA","documento":"CNPJ 65.294.246/0001-69","endereco":"Rua Doutor Fadlo Haidar, 75, Sala 66, Vila Olímpia, São Paulo/SP, CEP 04545-050"}$kz$::jsonb,
   'Contratada no contrato: razão social, CNPJ e endereço (0058). signatario_nome e signatario_email (quem assina na Autentique) e representante_nome e representante_documento (CPF e RG) são preenchidos à mão no banco, fora do repositório.')
on conflict (chave) do update
  set valor = public.parametro.valor || excluded.valor,
      descricao = excluded.descricao;
