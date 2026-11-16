import type { EstagioP1, EstagioP2, NumeroPipeline } from "@/lib/dados/tipos";
import {
  ORDEM_P1,
  ORDEM_P2,
  ROTULO_ESTAGIO_P1,
  ROTULO_ESTAGIO_P2,
} from "./estagios";

/**
 * Colunas de exibição do quadro "Venda e pré-atendimento" (Revisão 2 da
 * interface, PRD 7.2 [v4.8], D-24). A tela agrupa estágios em colunas; o
 * enum, a máquina de estado e `privado.transicionar` não mudam por causa
 * disso. A ordem, o rótulo e o que aparece vêm de `parametro.pipeline_colunas`
 * (0071b), que a diretoria ajusta em Configurações. [v4.8, R6c] O quadro de
 * entrada (pipeline 1) tem o seu em `parametro.pipeline_colunas_p1`, e a
 * diretoria também cria, renomeia, junta, separa e remove colunas (0085):
 * toda coluna é de exibição e todo estágio fica em exatamente uma.
 *
 * Sem `server-only`: o quadro, o cartão e o editor usam no navegador.
 */

/** Estágio de qualquer um dos dois quadros de vendas. */
export type EstagioColuna = EstagioP1 | EstagioP2;

/** Uma coluna como está gravada no parâmetro. O primeiro estágio a identifica. */
export interface ColunaConfig {
  estagios: EstagioColuna[];
  /** Sem rótulo, vale o nome do primeiro estágio. */
  rotulo?: string;
  visivel: boolean;
}

/** Chave do parâmetro (PRD 6.8). */
export const CHAVE_PIPELINE_COLUNAS = "pipeline_colunas";
/** [v4.8, R6c] Colunas do quadro de entrada (pipeline 1). */
export const CHAVE_PIPELINE_COLUNAS_P1 = "pipeline_colunas_p1";
/** [v4.8, R6c] Tamanho máximo do nome de uma coluna (nada de limite no código). */
export const CHAVE_PIPELINE_COLUNAS_ROTULO_MAX = "pipeline_colunas_rotulo_max";

/**
 * Padrão do PRD 7.2, usado quando o parâmetro não existe e no botão "Voltar
 * ao padrão". É o mesmo valor que a 0071b grava (o teste confere os dois).
 * Achatado, dá exatamente `ORDEM_P2`.
 */
export const COLUNAS_P2_PADRAO: readonly ColunaConfig[] = [
  { estagios: ["proposta_enviada"], rotulo: "Proposta enviada", visivel: true },
  { estagios: ["em_negociacao"], rotulo: "Negociação", visivel: true },
  { estagios: ["ganho"], rotulo: "Pedido de venda", visivel: true },
  {
    estagios: [
      "contrato_gerado",
      "aguardando_assinatura",
      "assinado",
      "cobranca_gerada",
    ],
    rotulo: "Aguardando assinatura e pagamento",
    visivel: true,
  },
  {
    estagios: ["pagamento_confirmado"],
    rotulo: "Venda realizada",
    visivel: true,
  },
  {
    estagios: ["nota_fiscal_emitida"],
    rotulo: "Nota fiscal emitida",
    visivel: true,
  },
  {
    estagios: ["aguardando_consulta_prenatal"],
    rotulo: "Aguardando consulta pré-natal",
    visivel: true,
  },
  {
    estagios: ["consulta_prenatal_agendada"],
    rotulo: "Consulta pré-natal agendada",
    visivel: true,
  },
  {
    estagios: ["consulta_realizada", "aguardando_nascimento"],
    rotulo: "Consulta realizada",
    visivel: true,
  },
  { estagios: ["bebe_nasceu"], rotulo: "Bebê nasceu", visivel: true },
  {
    estagios: ["enfermeira_designada", "aguardando_alta"],
    rotulo: "Enfermeira designada",
    visivel: true,
  },
  {
    estagios: ["atendimento_liberado"],
    rotulo: "Atendimento liberado",
    visivel: true,
  },
  { estagios: ["intercorrencia"], rotulo: "Intercorrência", visivel: true },
  // sem rótulo: o nome desse estágio ainda espera confirmação (rotulos-a-confirmar)
  { estagios: ["perdido"], visivel: true },
  { estagios: ["cancelado"], rotulo: "Cancelado", visivel: true },
  { estagios: ["distrato"], rotulo: "Distrato", visivel: true },
];

/** Padrão do quadro de entrada (pipeline 1): um estágio por coluna, como era antes do editor. */
export const COLUNAS_P1_PADRAO: readonly ColunaConfig[] = ORDEM_P1.map((e) => ({
  estagios: [e],
  visivel: true,
}));

/**
 * O que muda de um quadro para o outro: a chave do parâmetro, a ordem dos
 * estágios do enum e o padrão. Tudo o mais (normalizar, validar, criar,
 * juntar, separar, remover) é a mesma regra para os dois quadros.
 */
export interface UniversoColunas {
  pipeline: NumeroPipeline;
  chave: string;
  ordem: readonly EstagioColuna[];
  padrao: readonly ColunaConfig[];
}

export const UNIVERSO_P1: UniversoColunas = {
  pipeline: 1,
  chave: CHAVE_PIPELINE_COLUNAS_P1,
  ordem: ORDEM_P1,
  padrao: COLUNAS_P1_PADRAO,
};

export const UNIVERSO_P2: UniversoColunas = {
  pipeline: 2,
  chave: CHAVE_PIPELINE_COLUNAS,
  ordem: ORDEM_P2,
  padrao: COLUNAS_P2_PADRAO,
};

export function universoDoPipeline(pipeline: NumeroPipeline): UniversoColunas {
  return pipeline === 1 ? UNIVERSO_P1 : UNIVERSO_P2;
}

function copiar(colunas: readonly ColunaConfig[]): ColunaConfig[] {
  return colunas.map((c) => ({ ...c, estagios: [...c.estagios] }));
}

/**
 * Nome do estágio em qualquer um dos quadros. Os dois enums só dividem
 * `perdido`, e ele tem o mesmo nome nos dois.
 */
export function rotuloDoEstagio(estagio: EstagioColuna): string {
  return estagio in ROTULO_ESTAGIO_P1
    ? ROTULO_ESTAGIO_P1[estagio as EstagioP1]
    : ROTULO_ESTAGIO_P2[estagio as EstagioP2];
}

export function rotuloColuna(coluna: ColunaConfig): string {
  return coluna.rotulo || rotuloDoEstagio(coluna.estagios[0]!);
}

/** Estágios na ordem do funil: o primeiro de uma coluna é quem a identifica. */
function naOrdem(
  estagios: readonly EstagioColuna[],
  universo: UniversoColunas,
): EstagioColuna[] {
  return [...estagios].sort(
    (a, b) => universo.ordem.indexOf(a) - universo.ordem.indexOf(b),
  );
}

/**
 * Coluna de um estágio só, como ela nasce quando o estágio volta a aparecer
 * sozinho: leva o nome do padrão se o estágio é o primeiro de uma coluna do
 * padrão, senão fica sem nome (vale o nome do estágio). Com `soSePropria`
 * (separar e remover), só leva o nome do padrão se aquela coluna do padrão era
 * dele sozinho: o nome de um grupo não vai para uma etapa só.
 */
function colunaSolta(
  universo: UniversoColunas,
  estagio: EstagioColuna,
  soSePropria = false,
): ColunaConfig {
  const padrao = universo.padrao.find((c) => c.estagios.includes(estagio));
  const leva =
    padrao?.rotulo &&
    padrao.estagios[0] === estagio &&
    (!soSePropria || padrao.estagios.length === 1);
  return {
    estagios: [estagio],
    ...(leva ? { rotulo: padrao.rotulo } : {}),
    visivel: true,
  };
}

/**
 * Campos na ordem de sempre (estagios, rotulo, visivel, o resto): a tela
 * compara o que vai salvar com o que veio do banco por texto.
 */
function emOrdem(c: Record<string, unknown>): Record<string, unknown> {
  const { estagios, rotulo, visivel, ...resto } = c;
  return {
    ...(estagios !== undefined ? { estagios } : {}),
    ...(rotulo !== undefined ? { rotulo } : {}),
    ...(visivel !== undefined ? { visivel } : {}),
    ...resto,
  };
}

/**
 * Conserta o valor do parâmetro antes de qualquer uso, na leitura e na
 * gravação (PRD 6.8 e 7.2: a tela nunca cria estágio e nunca deixa estágio
 * sem coluna). Estágio desconhecido sai; repetido fica na primeira coluna em
 * que apareceu; coluna que ficou vazia some; estágio que faltou volta para
 * junto dos vizinhos do padrão ou, sem vizinho, para depois do estágio
 * anterior. Dentro da coluna os estágios seguem a ordem do funil. Valor que
 * não é lista devolve o padrão.
 */
export function normalizarColunas(
  valor: unknown,
  universo: UniversoColunas,
): ColunaConfig[] {
  if (!Array.isArray(valor)) return copiar(universo.padrao);

  const validos: ReadonlySet<string> = new Set(universo.ordem);
  const vistos = new Set<string>();
  const colunas: ColunaConfig[] = [];
  for (const item of valor) {
    if (typeof item !== "object" || item === null) continue;
    const bruto = item as Record<string, unknown>;
    if (!Array.isArray(bruto.estagios)) continue;
    const estagios: EstagioColuna[] = [];
    for (const e of bruto.estagios) {
      if (typeof e !== "string" || !validos.has(e) || vistos.has(e)) continue;
      vistos.add(e);
      estagios.push(e as EstagioColuna);
    }
    if (estagios.length === 0) continue;
    const rotulo =
      typeof bruto.rotulo === "string" && bruto.rotulo.trim()
        ? bruto.rotulo.trim()
        : undefined;
    colunas.push({
      estagios: naOrdem(estagios, universo),
      ...(rotulo ? { rotulo } : {}),
      visivel: bruto.visivel !== false,
    });
  }

  for (const faltou of universo.ordem) {
    if (vistos.has(faltou)) continue;
    vistos.add(faltou);
    const padrao = universo.padrao.find((c) => c.estagios.includes(faltou))!;
    const vizinha = colunas.find((c) =>
      c.estagios.some((e) => padrao.estagios.includes(e)),
    );
    if (vizinha) {
      vizinha.estagios = naOrdem([...vizinha.estagios, faltou], universo);
      continue;
    }
    // depois da coluna do estágio que vem antes na ordem do funil
    let posicao = 0;
    for (let i = universo.ordem.indexOf(faltou) - 1; i >= 0; i--) {
      const anterior = colunas.findIndex((c) =>
        c.estagios.includes(universo.ordem[i]!),
      );
      if (anterior >= 0) {
        posicao = anterior + 1;
        break;
      }
    }
    colunas.splice(posicao, 0, colunaSolta(universo, faltou));
  }
  return colunas;
}

export function normalizarColunasP2(valor: unknown): ColunaConfig[] {
  return normalizarColunas(valor, UNIVERSO_P2);
}

/** Letras do nome da coluna que a interface não aceita (PRD 20.3: sem travessão nem meia-risca). */
export const TRAVESSOES = new RegExp(String.raw`[–—]`);

/** O nome que a diretoria digitou serve? Nulo se sim. */
export function validarNomeColuna(
  nome: string,
  rotuloMax: number | null,
): string | null {
  if (TRAVESSOES.test(nome))
    return "O nome da coluna não leva travessão nem meia-risca.";
  if (rotuloMax !== null && nome.trim().length > rotuloMax)
    return `O nome da coluna cabe em até ${rotuloMax} caracteres.`;
  return null;
}

/**
 * Tira os espaços das pontas dos nomes e deixa sem nome a coluna em branco
 * (vale o nome da primeira etapa dela). Roda antes de validar e de gravar.
 */
export function aparaNomes<C>(colunas: readonly C[]): C[] {
  return colunas.map((c) => {
    if (typeof c !== "object" || c === null) return c;
    const copia = { ...(c as Record<string, unknown>) };
    if (typeof copia.rotulo === "string") {
      const nome = copia.rotulo.trim();
      if (nome) copia.rotulo = nome;
      else delete copia.rotulo;
    }
    return emOrdem(copia) as C;
  });
}

/**
 * Confere o valor que a diretoria quer gravar, sem consertar nada: devolve o
 * primeiro problema em português, ou nulo se está certo. É a mesma regra de
 * `privado.validar_pipeline_colunas` (0085), que o banco aplica de novo. O
 * valor certo é uma partição do enum: cada estágio em exatamente uma coluna.
 */
export function validarColunas(
  valor: unknown,
  universo: UniversoColunas,
  rotuloMax: number | null,
): string | null {
  if (!Array.isArray(valor) || valor.length === 0)
    return "A lista de colunas está vazia ou estragada.";
  const validos: ReadonlySet<string> = new Set(universo.ordem);
  const vistos = new Set<string>();
  for (const item of valor) {
    if (typeof item !== "object" || item === null || Array.isArray(item))
      return "Uma das colunas está estragada.";
    const coluna = item as Record<string, unknown>;
    if (
      Object.keys(coluna).some(
        (k) => !["estagios", "rotulo", "visivel"].includes(k),
      )
    )
      return "Uma das colunas tem um campo que o quadro não conhece.";
    if (!Array.isArray(coluna.estagios) || coluna.estagios.length === 0)
      return "Toda coluna precisa de pelo menos uma etapa.";
    for (const e of coluna.estagios) {
      if (typeof e !== "string" || !validos.has(e))
        return "Uma das colunas junta uma etapa que não existe neste quadro.";
      if (vistos.has(e))
        return "Uma etapa não pode ficar em duas colunas ao mesmo tempo.";
      vistos.add(e);
    }
    if (typeof coluna.visivel !== "boolean")
      return "Uma das colunas não diz se aparece.";
    if (coluna.rotulo !== undefined) {
      if (typeof coluna.rotulo !== "string" || !coluna.rotulo.trim())
        return "O nome de uma das colunas está em branco.";
      const nome = validarNomeColuna(coluna.rotulo, rotuloMax);
      if (nome) return nome;
    }
  }
  if (universo.ordem.some((e) => !vistos.has(e)))
    return "Toda etapa precisa estar em alguma coluna: nenhuma família pode sumir do quadro.";
  return null;
}

/** Coluna nova com as etapas escolhidas (tiradas das colunas onde estavam). */
export function criarColuna(
  colunas: readonly ColunaConfig[],
  universo: UniversoColunas,
  rotulo: string,
  escolhidas: readonly EstagioColuna[],
): ColunaConfig[] {
  const lista = copiar(colunas);
  const quais = new Set(escolhidas.filter((e) => universo.ordem.includes(e)));
  if (quais.size === 0) return lista;
  // a coluna nova ocupa o lugar da primeira coluna de onde saiu uma etapa
  const posicao = lista.findIndex((c) => c.estagios.some((e) => quais.has(e)));
  for (const c of lista) c.estagios = c.estagios.filter((e) => !quais.has(e));
  const nome = rotulo.trim();
  lista.splice(posicao, 0, {
    estagios: naOrdem([...quais], universo),
    ...(nome ? { rotulo: nome } : {}),
    visivel: true,
  });
  return lista.filter((c) => c.estagios.length > 0);
}

/**
 * Passa uma etapa para outra coluna (juntar). A coluna que ficar sem etapa
 * some. `destino` é a posição da coluna na lista de entrada.
 */
export function moverEstagio(
  colunas: readonly ColunaConfig[],
  universo: UniversoColunas,
  estagio: EstagioColuna,
  destino: number,
): ColunaConfig[] {
  const lista = copiar(colunas);
  const origem = lista.findIndex((c) => c.estagios.includes(estagio));
  if (
    origem < 0 ||
    destino < 0 ||
    destino >= lista.length ||
    origem === destino
  )
    return lista;
  lista[origem]!.estagios = lista[origem]!.estagios.filter(
    (e) => e !== estagio,
  );
  lista[destino]!.estagios = naOrdem(
    [...lista[destino]!.estagios, estagio],
    universo,
  );
  return lista.filter((c) => c.estagios.length > 0);
}

/** Tira a etapa da coluna que junta várias e a põe numa coluna só dela, logo depois. */
export function separarEstagio(
  colunas: readonly ColunaConfig[],
  universo: UniversoColunas,
  estagio: EstagioColuna,
): ColunaConfig[] {
  const lista = copiar(colunas);
  const origem = lista.findIndex((c) => c.estagios.includes(estagio));
  if (origem < 0 || lista[origem]!.estagios.length < 2) return lista;
  lista[origem]!.estagios = lista[origem]!.estagios.filter(
    (e) => e !== estagio,
  );
  lista.splice(origem + 1, 0, colunaSolta(universo, estagio, true));
  return lista;
}

/**
 * Remove a coluna: cada etapa dela volta a aparecer sozinha, numa coluna
 * própria no mesmo lugar. Nunca some etapa, então nunca some cartão.
 */
export function removerColuna(
  colunas: readonly ColunaConfig[],
  universo: UniversoColunas,
  indice: number,
): ColunaConfig[] {
  const lista = copiar(colunas);
  if (indice < 0 || indice >= lista.length) return lista;
  lista.splice(
    indice,
    1,
    ...lista[indice]!.estagios.map((e) => colunaSolta(universo, e, true)),
  );
  return lista;
}

/**
 * Nome novo da coluna, como a pessoa digita (espaço no meio e no fim ficam
 * até `aparaNomes`); vazio, vale o nome da primeira etapa dela.
 */
export function renomearColuna(
  colunas: readonly ColunaConfig[],
  indice: number,
  rotulo: string,
): ColunaConfig[] {
  return copiar(colunas).map((c, i) => {
    if (i !== indice) return c;
    const { rotulo: _antes, ...resto } = c;
    return emOrdem(
      rotulo ? { ...resto, rotulo } : resto,
    ) as unknown as ColunaConfig;
  });
}

/**
 * Nome do próprio estágio, para o cartão que está numa coluna que junta
 * vários e cujo estágio não é o que dá nome à coluna ("Aguardando alta"
 * dentro de "Enfermeira designada"). É o estágio como ele é, que quem vê o
 * quadro já lê; nunca um fato deduzido dele. Coluna de um estágio só: nulo.
 */
export function etapaDentroDaColuna(
  estagio: EstagioColuna | null,
  estagiosDaColuna: readonly EstagioColuna[],
  rotuloDaColuna: string,
): string | null {
  if (!estagio || estagiosDaColuna.length < 2) return null;
  const rotulo = rotuloDoEstagio(estagio);
  return rotulo === rotuloDaColuna ? null : rotulo;
}

/** Posição da coluna do estágio (para ordenar Lista e Tabela como o Kanban). */
export function indiceDaColuna(
  colunas: readonly ColunaConfig[],
  estagio: EstagioColuna | null,
): number {
  return estagio ? colunas.findIndex((c) => c.estagios.includes(estagio)) : -1;
}

/** Troca a coluna de lugar com a vizinha; fora da borda, devolve igual. */
export function moverColuna(
  colunas: readonly ColunaConfig[],
  indice: number,
  direcao: -1 | 1,
): ColunaConfig[] {
  const destino = indice + direcao;
  const lista = copiar(colunas);
  if (indice < 0 || indice >= lista.length) return lista;
  if (destino < 0 || destino >= lista.length) return lista;
  [lista[indice], lista[destino]] = [lista[destino]!, lista[indice]!];
  return lista;
}

/**
 * Do fechamento em diante (PRD 7.2 [v4.8]): o cartão não mostra a nota do
 * lead e mostra a idade gestacional em destaque. Os desvios ficam como estão.
 */
const DEPOIS_DO_FECHAMENTO: ReadonlySet<string> = new Set<EstagioP2>([
  "pagamento_confirmado",
  "nota_fiscal_emitida",
  "aguardando_consulta_prenatal",
  "consulta_prenatal_agendada",
  "consulta_realizada",
  "aguardando_nascimento",
  "bebe_nasceu",
  "enfermeira_designada",
  "aguardando_alta",
  "atendimento_liberado",
]);

export function depoisDoFechamento(estagio: EstagioP2 | null): boolean {
  return estagio !== null && DEPOIS_DO_FECHAMENTO.has(estagio);
}

/**
 * Estágios em que o contrato e o pagamento ainda podem estar pendentes: o
 * cartão leva as etiquetas. Vale pelo estágio do cartão, não pela coluna, para
 * continuar certo se a diretoria reagrupar as colunas.
 */
const COM_PENDENCIA_DE_VENDA: ReadonlySet<string> = new Set<EstagioP2>([
  "contrato_gerado",
  "aguardando_assinatura",
  "assinado",
  "cobranca_gerada",
]);

export function temPendenciaDeVenda(estagio: EstagioP2 | null): boolean {
  return estagio !== null && COM_PENDENCIA_DE_VENDA.has(estagio);
}

/** Os dois fatos, lidos de `contrato.status` e `cobranca.status` (nunca do estágio). */
export interface PendenciasVenda {
  contratoAssinado: boolean;
  pagamentoConfirmado: boolean;
}

export interface EtiquetaPendencia {
  texto: string;
  variante: "sucesso" | "aviso";
}

/** As duas etiquetas do cartão: uma da assinatura, outra do pagamento. */
export function etiquetasDePendencia(
  pendencias: PendenciasVenda,
): EtiquetaPendencia[] {
  return [
    pendencias.contratoAssinado
      ? { texto: "Contrato assinado", variante: "sucesso" }
      : { texto: "Assinatura pendente", variante: "aviso" },
    pendencias.pagamentoConfirmado
      ? { texto: "Pagamento confirmado", variante: "sucesso" }
      : { texto: "Pagamento pendente", variante: "aviso" },
  ];
}
