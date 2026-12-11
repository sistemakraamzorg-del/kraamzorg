import type { Json } from "@/lib/db/types";
import { familiaPorNome, PACOTES, PESSOAS, VERSOES_PACOTE } from "./fixtures";
import type { CobrancaDemo, ContratoDemo } from "./venda";

/**
 * Dados fictícios do contrato e da cobrança no modo demonstração (P31 e
 * P32), copiados de supabase/seed.sql (contrato_kraamzorg e cobranca) e da
 * migration 0051 (contrato_modelo), e os textos link_pagamento e
 * pagamento_confirmado(_34s). O teste contrato.test.ts confere que
 * continuam iguais ao seed. Nenhum nome, CPF ou telefone real.
 */

export const PARAMETROS_CONTRATO: Record<string, Json> = {
  // cópias da migration 0051 (o teste confere)
  ficha_pedido: { pix_desconto_pct: 5 },
  // cópia da migration 0065 (o teste confere)
  contrato_clausulas: { max_caracteres: 6000 },
  contrato_modelo: {
    versao: "Kraamzorg 2026-10-27",
    aprovado: false,
    titulo:
      "Contrato de prestação de serviços de assistência domiciliar pós-natal",
    aviso_rascunho:
      "Modelo adaptado dos contratos da Kraamzorg, ainda sem a leitura final da diretoria.",
    profissional: "enfermeira neonatal ou obstétrica",
    partes: {
      contratada: "CONTRATADA",
      contratante: "CONTRATANTE",
      pagador: "PAGADOR(A)",
      testemunha: "TESTEMUNHA",
    },
    preambulo:
      "As partes resolvem celebrar o presente Contrato de Prestação de Serviços de Assistência Domiciliar Pós-Natal, que se regerá pelas cláusulas e condições a seguir.",
    frentes: [],
    valores: {
      pacote: "Valor do pacote",
      desconto: "Desconto",
      taxa: "Taxa de deslocamento",
      total: "Total",
      forma: "Forma de pagamento",
      forma_uma_vez: "À vista, pelo link de pagamento, na data da assinatura.",
      forma_parcelada:
        "Em até {parcelas} vezes sem juros, pelo link de pagamento, na data da assinatura.",
      forma_pix: "Pix à vista, pelo link de pagamento, na data da assinatura.",
      forma_cartao:
        "Cartão de crédito em até {parcelas} vezes sem juros, pelo link de pagamento, na data da assinatura.",
    },
    clausulas: [
      {
        titulo: "Cláusula primeira. Objeto",
        texto:
          "O presente contrato tem por objeto a prestação de serviços de assistência domiciliar pós-natal, a serem realizados pela CONTRATADA por meio de {profissional} devidamente capacitada, por ela indicada, no domicílio da CONTRATANTE, nos primeiros dias subsequentes ao parto, conforme protocolo previamente contratado (vide Anexo I).",
        paragrafos: [
          {
            texto:
              "Parágrafo primeiro. Os serviços compreendem, de forma não exaustiva, a realização de cuidados assistenciais à CONTRATANTE e ao recém-nascido, incluindo o monitoramento de sinais vitais básicos, apoio e orientação à amamentação e alimentação do bebê, instruções quanto aos cuidados gerais com o recém-nascido, auxílio na adaptação da rotina familiar ao período pós-parto e laserterapia na puérpera.",
            modelos: ["padrao", "extensao"],
          },
          {
            texto:
              "Parágrafo primeiro. Os serviços compreendem, de forma não exaustiva, a realização de cuidados assistenciais à CONTRATANTE e aos recém-nascidos, incluindo o monitoramento de sinais vitais básicos, apoio e orientação à amamentação e alimentação dos bebês, instruções quanto aos cuidados gerais com os recém-nascidos, auxílio na adaptação da rotina familiar ao período pós-parto e laserterapia na puérpera.",
            modelos: ["gemelar"],
          },
          "Parágrafo segundo. Os serviços prestados não possuem natureza médica, não substituem a atuação de médicos, obstetras ou pediatras, e não incluem diagnósticos, prescrição de medicamentos ou procedimentos clínicos invasivos.",
          "Parágrafo terceiro. A atuação da CONTRATADA limita-se ao escopo assistencial e educativo, devendo a CONTRATANTE manter acompanhamento médico regular sempre que necessário, e sempre seguir as recomendações dos profissionais médicos que acompanham o seu desenvolvimento e gestação.",
        ],
      },
      {
        titulo: "Cláusula segunda. Execução dos serviços",
        texto: "",
        paragrafos: [
          {
            texto:
              "Os serviços serão prestados por profissionais indicados pela CONTRATADA, devidamente capacitados, observando-se os protocolos assistenciais institucionais da Kraamzorg Brasil e protocolos internacionais de cuidados, padrões técnicos e boas práticas aplicáveis à assistência domiciliar pós-natal. A atuação das enfermeiras acontece de maneira integrada e complementar aos profissionais médicos que acompanham a mãe e o bebê, sem substituí-los.",
            modelos: ["padrao", "extensao"],
          },
          {
            texto:
              "Os serviços serão prestados por profissionais indicados pela CONTRATADA, devidamente capacitados, observando-se os protocolos assistenciais institucionais da Kraamzorg Brasil e protocolos internacionais de cuidados, padrões técnicos e boas práticas aplicáveis à assistência domiciliar pós-natal. A atuação das enfermeiras acontece de maneira integrada e complementar aos profissionais médicos que acompanham a mãe e os bebês, sem substituí-los.",
            modelos: ["gemelar"],
          },
          "Parágrafo primeiro. A prestação dos serviços ocorrerá exclusivamente no domicílio da CONTRATANTE, pelo período previamente contratado, conforme cronograma e carga horária definidos no ato da contratação.",
          "Parágrafo segundo. A CONTRATADA poderá, em circunstâncias excepcionais, e mediante justificativa e aviso prévio, substituir o profissional designado, garantindo a continuidade e a qualidade do atendimento, sem prejuízo à CONTRATANTE, sendo que prioritariamente, os atendimentos serão realizados durante todo o período do contrato pela mesma profissional.",
        ],
      },
      {
        titulo:
          "Cláusula terceira. Obrigações da CONTRATADA, prestadora de serviços",
        texto: "Constituem obrigações da CONTRATADA:",
        itens: [
          "Prestar os serviços com zelo, ética, diligência e observância às boas práticas assistenciais;",
          "Disponibilizar profissionais capacitados e orientados quanto aos protocolos de atendimento;",
          "Zelar pela postura profissional, respeito, discrição e conduta adequada no ambiente domiciliar;",
          "Prestar esclarecimentos à CONTRATANTE sobre os serviços realizados, sempre que solicitado;",
          "Manter sigilo absoluto sobre todas as informações pessoais, familiares e de saúde da CONTRATANTE;",
          "Cumprir integralmente a legislação aplicável, inclusive o Código de Defesa do Consumidor e a LGPD.",
        ],
      },
      {
        titulo: "Cláusula quarta. Obrigações da CONTRATANTE",
        texto:
          "Constituem obrigações da CONTRATANTE, no âmbito do presente contrato:",
        itens: [
          {
            texto:
              "Fornecer informações verdadeiras e relevantes sobre sua condição de saúde e do recém-nascido, devendo notificar à empresa CONTRATADA no dia do nascimento do bebê, inclusive com a provável data de alta, para que o início da prestação de serviços ocorra no dia subsequente ao da alta hospitalar;",
            modelos: ["padrao", "extensao"],
          },
          {
            texto:
              "Fornecer informações verdadeiras e relevantes sobre sua condição de saúde e dos recém-nascidos, devendo notificar à empresa CONTRATADA no dia do nascimento dos bebês, inclusive com a provável data de alta, para que o início da prestação de serviços ocorra no dia subsequente ao da alta hospitalar;",
            modelos: ["gemelar"],
          },
          "Permitir o acesso do profissional ao domicílio nos horários previamente acordados, conforme o protocolo do Anexo I;",
          "Respeitar as orientações assistenciais fornecidas pela CONTRATADA;",
          "Comunicar previamente qualquer intercorrência que possa impactar a execução dos serviços;",
          "Efetuar o pagamento do valor contratado, na forma e prazo ajustados.",
        ],
        paragrafos_finais: [
          "Parágrafo primeiro. A informação do nascimento por parte da CONTRATANTE no exato dia do nascimento é o ato que garante o início da prestação de serviços no primeiro dia subsequente ao da alta hospitalar, caso essa informação não seja enviada à CONTRATADA, esta não está obrigada e não será penalizada, caso não seja possível iniciar os serviços na data acordada.",
        ],
      },
      {
        titulo: "Cláusula quinta. Do valor e da forma de pagamento",
        valores: true,
        texto: "",
        paragrafos: [
          {
            texto:
              "Pelos serviços objeto deste contrato, a CONTRATANTE pagará à CONTRATADA o valor total de {total_extenso}, correspondente ao protocolo de {dias_extenso} dias consecutivos de atendimento, com atendimento diário de {horas_por_visita_hm} + 1 teleconsulta de pré-natal, onde será realizado alinhamento de expectativas e elaboração de um plano de cuidados pós-parto para a família.",
            modelos: ["padrao", "gemelar"],
          },
          {
            texto:
              "Pelos serviços objeto deste contrato, a CONTRATANTE pagará à CONTRATADA o valor total de {total_extenso}, correspondente à extensão de mais {dias_extenso} dias consecutivos de atendimento, com atendimento diário de {horas_por_visita_hm}.",
            modelos: ["extensao"],
          },
          "Parágrafo primeiro. O pagamento será efetuado pela CONTRATANTE na data de assinatura do presente contrato, através de link de pagamento, valendo o recibo de pagamento como comprovante.",
          "Parágrafo segundo. Em caso de desistência por parte da CONTRATANTE após o início dos serviços, não haverá devolução dos valores já pagos, vez que a agenda das profissionais é reservada com antecedência, já em caso de desistência antes do início da prestação de serviços, serão restituídos à CONTRATANTE 50% do valor efetivamente pago.",
          {
            texto:
              "Parágrafo terceiro. Condições especiais desta contratação: {condicoes_especiais}",
            condicoes_especiais: true,
          },
        ],
      },
      {
        titulo: "Cláusula quinta. Do pagamento",
        somente_presente: true,
        texto:
          "O pagamento deste contrato é feito por {pagador}, que presenteia a CONTRATANTE. Os valores são tratados entre a CONTRATADA e quem paga e não constam neste documento.",
        paragrafos: [
          "Parágrafo único. Em caso de desistência após o início dos serviços, não haverá devolução dos valores já pagos, vez que a agenda das profissionais é reservada com antecedência, já em caso de desistência antes do início da prestação de serviços, serão restituídos a quem pagou 50% do valor efetivamente pago.",
        ],
      },
      {
        titulo: "Cláusula sexta. Confidencialidade e proteção das informações",
        texto:
          "As partes comprometem-se a respeitar integralmente a confidencialidade das informações trocadas, especialmente dados pessoais e dados sensíveis, nos termos da Lei nº 13.709/2018 (LGPD).",
        paragrafos: [
          "Parágrafo primeiro. A CONTRATADA utilizará os dados da CONTRATANTE exclusivamente para a execução dos serviços contratados.",
          "Parágrafo segundo. É vedada qualquer divulgação de informações ou imagens da CONTRATANTE sem autorização expressa e específica.",
        ],
      },
      {
        titulo: "Cláusula sétima. Da responsabilidade",
        texto:
          "A CONTRATADA responde pela adequada prestação dos serviços nos limites do objeto contratual, não se responsabilizando por:",
        itens: [
          "intercorrências decorrentes de omissão de informações relevantes pela CONTRATANTE;",
          "descumprimento de orientações assistenciais;",
          "eventos decorrentes de condições clínicas que demandem intervenção médica especializada.",
        ],
        paragrafos_finais: [
          "Fica eleito o Foro da Comarca de São Paulo/SP, com renúncia expressa a qualquer outro, por mais privilegiado que seja, para dirimir quaisquer dúvidas, controvérsias ou litígios oriundos deste contrato, inclusive aqueles decorrentes de sua interpretação, execução, inadimplemento, rescisão ou validade.",
        ],
      },
      {
        titulo: "Anexo I. Protocolo de serviços",
        texto: "",
        grupos: [
          {
            titulo: "Para a mãe",
            itens: [
              "exame das mamas e consultoria de amamentação;",
              "recuperação física e cuidados pós-parto;",
              "acompanhamento da involução uterina;",
              "avaliação da cicatrização e dos sangramentos;",
              "bem-estar emocional e escuta;",
              "apoio para redução de inseguranças e sobrecarga;",
              "esclarecimento das dúvidas do dia a dia.",
            ],
          },
          {
            titulo: "Para o bebê",
            itens: [
              "acompanhamento do peso, sinais vitais e curva de adaptação;",
              "observação de icterícia, hidratação e eliminações;",
              "higiene e curativo do umbigo;",
              "apoio no banho diário;",
              "identificação precoce de sinais de alerta;",
              "orientação sobre o choro e as necessidades do bebê;",
              "orientação sobre rotina de sono e alimentação.",
            ],
          },
          {
            titulo: "Para a amamentação",
            itens: [
              "laserterapia mamilar, se houver indicação;",
              "acompanhamento da pega e da posição;",
              "ajustes práticos para o conforto da mãe e do bebê;",
              "apoio respeitoso e estímulo à continuidade do aleitamento.",
            ],
          },
          {
            titulo: "Para a família",
            itens: [
              "orientação ao pai e à rede de apoio;",
              "alinhamento de expectativas, papéis e funções;",
              "inclusão do acompanhante nos cuidados;",
              "redução de informações conflitantes;",
              "organização da rotina doméstica;",
              "educação prática baseada em evidências.",
            ],
          },
        ],
      },
    ],
    assinaturas:
      "Por estarem justas e acordadas, as partes assinam este instrumento por meio da plataforma de assinatura eletrônica Autentique, com a testemunha indicada pela CONTRATANTE, quando houver.",
  },
  contrato_kraamzorg: {
    signatario_nome: "Representante Kraamzorg de Teste",
    signatario_email: "assinatura.kraamzorg@exemplo.invalid",
    razao_social: "KRAAMZORG BRASIL LTDA",
    documento: "CNPJ 65.294.246/0001-69",
    endereco:
      "Rua Doutor Fadlo Haidar, 75, Sala 66, Vila Olímpia, São Paulo/SP, CEP 04545-050",
  },
  cobranca: {
    vencimento_dias: 3,
    descricao_item: "Cuidado domiciliar pós-parto",
    prenatal_urgente_semanas: 34,
    comprovante_max_bytes: 3145728,
  },
};

/** Textos de mensagem_modelo (whatsapp, familia, rascunho) que a cobrança usa. */
export const MENSAGENS_COBRANCA: { chave: string; texto: string }[] = [
  {
    chave: "link_pagamento",
    texto:
      "Contrato assinado, obrigado! Aqui está o link de pagamento: {link}. Dá para pagar no cartão em até 4x sem juros ou no Pix.",
  },
  {
    chave: "pagamento_confirmado",
    texto:
      "Pagamento confirmado, {nome}. Obrigado pela confiança. Por volta das 34 semanas a enfermeira vai te chamar para o pré-natal online, e é nesse encontro que vocês montam juntos o plano de cuidado.",
  },
  {
    chave: "pagamento_confirmado_34s",
    texto:
      "Pagamento confirmado, {nome}. Obrigado pela confiança. Como você já está com {semanas} semanas, a enfermeira vai te chamar nos próximos dias para marcar o pré-natal online.",
  },
];

// --- Contratos e cobranças iniciais (espelham as quatro famílias do seed) ------------

const dia = 24 * 60 * 60 * 1000;

function idContrato(n: number): string {
  return `00000000-0000-4000-8019-${n.toString().padStart(12, "0")}`;
}

function idCobranca(n: number): string {
  return `00000000-0000-4000-8020-${n.toString().padStart(12, "0")}`;
}

function diaIso(agora: number, dias: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date(agora + dias * dia));
}

interface LinhaInicial {
  n: number;
  nomeFamilia: string;
  pacote: string;
  valor: number;
  desconto: number;
  parcelas: number;
  status: "aberta" | "paga";
  metodo: string | null;
  parcelasCartao: number | null;
  pagoHaDias: number | null;
  nota: "emitida" | null;
  /** Padrão "assinado". "enviado": a família pagou antes de assinar (0051). */
  contrato?: "enviado";
}

const LINHAS_INICIAIS: LinhaInicial[] = [
  {
    n: 1,
    nomeFamilia: "Horizonte",
    pacote: "Imersão",
    valor: 780000,
    desconto: 39000,
    parcelas: 1,
    status: "aberta",
    metodo: null,
    parcelasCartao: null,
    pagoHaDias: null,
    nota: null,
  },
  {
    n: 2,
    nomeFamilia: "Íris",
    pacote: "Essencial",
    valor: 420000,
    desconto: 0,
    parcelas: 3,
    status: "paga",
    metodo: "credit_card",
    parcelasCartao: 3,
    pagoHaDias: 8,
    nota: "emitida",
  },
  {
    n: 3,
    nomeFamilia: "Jade",
    pacote: "Essencial",
    valor: 420000,
    desconto: 0,
    parcelas: 3,
    status: "paga",
    metodo: "credit_card",
    parcelasCartao: 3,
    pagoHaDias: 56,
    nota: "emitida",
  },
  {
    n: 4,
    nomeFamilia: "Lua",
    pacote: "Gemelar Essencial",
    valor: 540000,
    desconto: 0,
    parcelas: 1,
    status: "paga",
    metodo: "pix",
    parcelasCartao: 1,
    pagoHaDias: 21,
    nota: "emitida",
  },
  // [v4.8] R6: só na demonstração, para o quadro 2 (fixtures.ts).
  {
    n: 5,
    nomeFamilia: "Garoa",
    pacote: "Essencial",
    valor: 420000,
    desconto: 0,
    parcelas: 1,
    status: "paga",
    metodo: "pix",
    parcelasCartao: 1,
    pagoHaDias: 1,
    nota: null,
    contrato: "enviado",
  },
  {
    n: 6,
    nomeFamilia: "Ônix",
    pacote: "Essencial",
    valor: 420000,
    desconto: 0,
    parcelas: 2,
    status: "paga",
    metodo: "credit_card",
    parcelasCartao: 2,
    pagoHaDias: 6,
    nota: "emitida",
  },
];

function versaoVigente(nomePacote: string) {
  const pacote = PACOTES.find((p) => p.nome === nomePacote);
  const versao = VERSOES_PACOTE.find(
    (v) => v.pacoteId === pacote?.pacoteId && v.vigenciaFim === null,
  );
  if (!versao) {
    throw new Error(`fixture: pacote sem versão vigente: ${nomePacote}`);
  }
  return versao;
}

export function contratosIniciais(agora: number): ContratoDemo[] {
  return LINHAS_INICIAIS.map((l) => {
    const familia = familiaPorNome(l.nomeFamilia);
    const mae = PESSOAS.find(
      (p) => p.familiaId === familia.id && p.papel === "mae",
    );
    return {
      id: idContrato(l.n),
      familiaId: familia.id,
      pacoteVersaoId: versaoVigente(l.pacote).versaoId,
      contratantePessoaId: mae?.id ?? null,
      pagadorPessoaId: null,
      testemunhaPessoaId: null,
      valorCentavos: l.valor,
      taxaCentavos: 0,
      descontoCentavos: l.desconto,
      parcelas: l.parcelas,
      templateVersao: "padrao-provisorio-v1",
      tokenHash: null,
      expiraEm: new Date(agora - 12 * dia).toISOString(),
      status: l.contrato ?? ("assinado" as const),
      criadoEm: new Date(agora - 12 * dia).toISOString(),
      pdfPath: l.contrato
        ? `contratos/${idContrato(l.n)}.pdf`
        : `contratos/${idContrato(l.n)}-assinado.pdf`,
      autentiqueDocId: `teste-autentique-${l.n}`,
      enviadoEm: new Date(agora - 10 * dia).toISOString(),
      assinadoEm: l.contrato ? null : new Date(agora - 9 * dia).toISOString(),
    };
  });
}

export function cobrancasIniciais(agora: number): CobrancaDemo[] {
  return LINHAS_INICIAIS.map((l) => {
    const familia = familiaPorNome(l.nomeFamilia);
    const paga = l.status === "paga";
    const total = l.valor - l.desconto;
    return {
      id: idCobranca(l.n),
      contratoId: idContrato(l.n),
      familiaId: familia.id,
      parcela: 1,
      valorCentavos: total,
      vencimento: diaIso(agora, paga ? -(l.pagoHaDias ?? 0) : 5),
      status: l.status,
      linkPagamento: `https://pay.exemplo.invalid/teste-${l.n}`,
      invoiceSlug: null,
      metodo: l.metodo,
      parcelasCartao: l.parcelasCartao,
      valorPagoCentavos: paga ? total : null,
      comprovante: null,
      pagoEm: paga
        ? new Date(agora - (l.pagoHaDias ?? 0) * dia).toISOString()
        : null,
      notaStatus: l.nota,
      notaNumero: l.nota ? `00${l.n}` : null,
      criadoEm: new Date(agora - 10 * dia).toISOString(),
    };
  });
}
