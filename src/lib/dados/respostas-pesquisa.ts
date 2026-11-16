import type {
  PerguntaPesquisa,
  RespostaDaPesquisa,
  RespostasPesquisa,
} from "./tipos-ocorrencia";

/**
 * [v4.8] Monta o cartão "todas as respostas" do pós-venda (PRD 6.6): cada
 * pergunta vigente que a família respondeu, na ordem do formulário, e depois
 * o que ela respondeu a perguntas que já saíram do formulário (a lista de
 * `parametro.pesquisa_perguntas` muda com o tempo, e a resposta antiga não
 * pode sumir da tela por isso).
 */

/** Chaves de `pos_venda.respostas` que não são resposta a uma pergunta. */
const CHAVES_INTERNAS = new Set(["enfermeiras"]);

function valorLegivel(
  valor: unknown,
  pergunta: PerguntaPesquisa | undefined,
): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "boolean") return valor ? "Sim" : "Não";
  if (typeof valor === "number") {
    return pergunta?.tipo === "escala_0_10" ? `${valor} de 10` : String(valor);
  }
  if (typeof valor !== "string") return null;
  const texto = valor.trim();
  if (texto === "") return null;
  if (pergunta?.tipo === "sim_nao") {
    if (texto === "sim" || texto === "true") return "Sim";
    if (texto === "nao" || texto === "false") return "Não";
  }
  // Opção: o rótulo que a família viu, nunca o valor interno.
  const opcao = pergunta?.opcoes?.find((o) => o.valor === texto);
  return opcao ? opcao.rotulo : texto;
}

export function montarRespostasDaPesquisa(
  respostas: RespostasPesquisa | Record<string, unknown> | null,
  perguntas: PerguntaPesquisa[],
): RespostaDaPesquisa[] {
  if (!respostas) return [];
  const itens: RespostaDaPesquisa[] = [];
  const vistas = new Set<string>();
  for (const pergunta of perguntas) {
    vistas.add(pergunta.id);
    const resposta = valorLegivel(respostas[pergunta.id], pergunta);
    if (resposta !== null) {
      itens.push({ id: pergunta.id, pergunta: pergunta.texto, resposta });
    }
  }
  for (const [chave, valor] of Object.entries(respostas)) {
    if (vistas.has(chave) || CHAVES_INTERNAS.has(chave)) continue;
    const resposta = valorLegivel(valor, undefined);
    if (resposta !== null) {
      itens.push({ id: chave, pergunta: null, resposta });
    }
  }
  return itens;
}

/** Perguntas como o banco guarda (`rotulo_min`, `rotulo_max`), lidas com cuidado. */
export function perguntasDoBanco(valor: unknown): PerguntaPesquisa[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const r = item as Record<string, unknown>;
    if (typeof r.id !== "string" || typeof r.texto !== "string") return [];
    const opcoes = Array.isArray(r.opcoes)
      ? r.opcoes.flatMap((o) => {
          const x = (o ?? {}) as Record<string, unknown>;
          return typeof x.valor === "string" && typeof x.rotulo === "string"
            ? [{ valor: x.valor, rotulo: x.rotulo }]
            : [];
        })
      : undefined;
    return [
      {
        id: r.id,
        tipo: (typeof r.tipo === "string"
          ? r.tipo
          : "texto") as PerguntaPesquisa["tipo"],
        obrigatoria: r.obrigatoria === true,
        texto: r.texto,
        opcoes,
      },
    ];
  });
}
