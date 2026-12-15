import "server-only";
import type { FamiliasRepositorio } from "../repositorios";
import type {
  CartaoAcompanhamento,
  CartaoOportunidade,
  EstagioP1,
  EstagioP2,
  FiltroFamilias,
  FiltroPipeline,
  NumeroPipeline,
  PedidoTransicao,
  ResumoFamilia,
} from "../tipos";
import { campanhaDaOrigem } from "../campanha";
import { exigir, limparBusca, type ContextoSupabase } from "./comum";
import { familiasPeloNomeDaPaciente } from "./nomes-de-clientes";

/**
 * Colunas de `familia` que todo papel com leitura recebe. Nunca `select *`:
 * origem, UTM, indicação e histórico sensível estão fora do grant de
 * leitura (ADR 0002) e um `*` faria o PostgREST recusar a consulta inteira.
 */
export const COLUNAS_FAMILIA =
  "id, nome_exibicao, bairro, dpp, data_nascimento, data_alta, data_inicio_efetivo, gemelar, primeira_gestacao, estado_sensivel, estado_sensivel_em, nao_contatar, regiao_id, cidade:cidade_id ( nome, uf )" as const;

const SELECT_CARTAO = `
  id, familia_id, pipeline, estagio_p1, estagio_p2, classificacao, score,
  responsavel_id, proximo_contato_em, pdf_enviado_em, motivo_perda, atualizado_em,
  familia:familia_id!inner ( ${COLUNAS_FAMILIA}, mesclada_em_id )
` as const;

type LinhaCartao = {
  id: string;
  familia_id: string;
  pipeline: number;
  estagio_p1: EstagioP1 | null;
  estagio_p2: EstagioP2 | null;
  classificacao: CartaoOportunidade["classificacao"];
  score: number | null;
  responsavel_id: string | null;
  proximo_contato_em: string | null;
  pdf_enviado_em: string | null;
  motivo_perda: CartaoOportunidade["motivoPerda"];
  atualizado_em: string;
  familia: LinhaFamilia;
};

export type LinhaFamilia = {
  id: string;
  nome_exibicao: string;
  bairro: string | null;
  dpp: string | null;
  data_nascimento: string | null;
  data_alta: string | null;
  data_inicio_efetivo: string | null;
  gemelar: boolean;
  primeira_gestacao: boolean | null;
  estado_sensivel: ResumoFamilia["estadoSensivel"];
  estado_sensivel_em: string | null;
  nao_contatar: boolean;
  regiao_id: string | null;
  cidade: { nome: string; uf: string } | null;
};

/**
 * [v4.8] D-27: filtro de busca pelo nome que a tela mostra. Casa o nome de
 * cadastro da família ou o nome da paciente (pessoa com papel `mae`). O
 * texto já passou por `limparBusca`; as aspas saem para não fechar o valor
 * no filtro `or` do PostgREST.
 */
async function filtroDeNome(
  cliente: ContextoSupabase["cliente"],
  termo: string,
): Promise<string> {
  const valor = termo.replace(/"/g, " ");
  // ponytail: 100 ids no filtro, para a URL do PostgREST não estourar
  const ids = (await familiasPeloNomeDaPaciente(cliente, valor)).slice(0, 100);
  const porCadastro = `nome_exibicao.ilike."%${valor}%"`;
  return ids.length > 0
    ? `${porCadastro},id.in.(${ids.join(",")})`
    : porCadastro;
}

export function resumoDaLinha(linha: LinhaFamilia): ResumoFamilia {
  return {
    id: linha.id,
    nome: linha.nome_exibicao,
    bairro: linha.bairro,
    cidade: linha.cidade?.nome ?? null,
    uf: linha.cidade?.uf ?? null,
    dpp: linha.dpp,
    dataNascimento: linha.data_nascimento,
    dataAlta: linha.data_alta,
    dataInicioEfetivo: linha.data_inicio_efetivo,
    estadoSensivel: linha.estado_sensivel,
    naoContatar: linha.nao_contatar,
    gemelar: linha.gemelar,
  };
}

export function cartaoDaLinha(
  linha: LinhaCartao,
  comTransferencia: Set<string>,
): CartaoOportunidade {
  return {
    oportunidadeId: linha.id,
    familiaId: linha.familia_id,
    nomeFamilia: linha.familia.nome_exibicao,
    pipeline: linha.pipeline === 2 ? 2 : 1,
    estagioP1: linha.estagio_p1,
    estagioP2: linha.estagio_p2,
    classificacao: linha.classificacao,
    score: linha.score,
    responsavelId: linha.responsavel_id,
    dpp: linha.familia.dpp,
    dataNascimento: linha.familia.data_nascimento,
    cidade: linha.familia.cidade?.nome ?? null,
    uf: linha.familia.cidade?.uf ?? null,
    bairro: linha.familia.bairro,
    estadoSensivel: linha.familia.estado_sensivel,
    proximoContatoEm: linha.proximo_contato_em,
    pdfEnviadoEm: linha.pdf_enviado_em,
    motivoPerda: linha.motivo_perda,
    atualizadoEm: linha.atualizado_em,
    transferenciaAberta: comTransferencia.has(linha.familia_id),
  };
}

export async function familiasComTransferenciaAberta(
  { cliente }: ContextoSupabase,
  familiaIds: string[],
): Promise<Set<string>> {
  if (familiaIds.length === 0) return new Set();
  const linhas = exigir(
    await cliente
      .from("handoff")
      .select("familia_id")
      .in("familia_id", familiaIds)
      .in("status", ["aberto", "assumido"]),
    "handoff abertos",
  );
  return new Set(
    linhas.map((l) => l.familia_id).filter((id): id is string => Boolean(id)),
  );
}

/**
 * Origem do lead por `api.lead_origem` (comercial e diretoria; as colunas
 * saíram do grant de `familia`, ADR 0002). Qualquer falha (papel sem acesso,
 * função fora do ar) devolve mapa vazio: o cartão só fica sem o selo.
 */
type OrigemDoCartao = Pick<
  CartaoOportunidade,
  "origem" | "origemOutro" | "origemCampanha"
>;

export async function origensDasFamilias(
  cliente: ContextoSupabase["cliente"],
  familiaIds: string[],
): Promise<Map<string, OrigemDoCartao>> {
  const mapa = new Map<string, OrigemDoCartao>();
  if (familiaIds.length === 0) return mapa;
  try {
    const { data, error } = await cliente
      .schema("api")
      .rpc("lead_origem", { familias: familiaIds });
    if (error || !data) return mapa;
    // origem_outro só existe depois da 0072b; antes dela fica sem o texto
    for (const l of data)
      mapa.set(l.familia_id, {
        origem: l.origem,
        origemOutro: l.origem_outro ?? null,
        origemCampanha: campanhaDaOrigem(l.utm),
      });
  } catch {
    // sem origem: cartão sem selo
  }
  return mapa;
}

export function criarFamiliasSupabase(
  contexto: ContextoSupabase,
): FamiliasRepositorio {
  const { cliente } = contexto;

  return {
    async listarPipeline(filtro: FiltroPipeline) {
      let consulta = cliente
        .from("oportunidade")
        .select(SELECT_CARTAO)
        .eq("pipeline", filtro.pipeline)
        .is("familia.mesclada_em_id", null)
        .order("atualizado_em", { ascending: false });

      if (filtro.estagio) {
        consulta =
          filtro.pipeline === 1
            ? consulta.eq("estagio_p1", filtro.estagio as EstagioP1)
            : consulta.eq("estagio_p2", filtro.estagio as EstagioP2);
      }
      if (filtro.regiaoId)
        consulta = consulta.eq("familia.regiao_id", filtro.regiaoId);
      if (filtro.responsavelId)
        consulta = consulta.eq("responsavel_id", filtro.responsavelId);
      if (filtro.classificacao)
        consulta = consulta.eq("classificacao", filtro.classificacao);
      if (filtro.busca && limparBusca(filtro.busca)) {
        consulta = consulta.or(
          await filtroDeNome(cliente, limparBusca(filtro.busca)),
          { referencedTable: "familia" },
        );
      }

      const linhas = exigir(
        await consulta,
        "pipeline",
      ) as unknown as LinhaCartao[];
      // [v4.8, R6c] As duas leituras só dependem dos ids das linhas: saem
      // juntas, uma ida ao banco a menos por carga do quadro.
      const idsDasFamilias = linhas.map((l) => l.familia_id);
      const [abertas, origens] = await Promise.all([
        familiasComTransferenciaAberta(contexto, idsDasFamilias),
        origensDasFamilias(cliente, idsDasFamilias),
      ]);
      return linhas.map((linha) => ({
        ...cartaoDaLinha(linha, abertas),
        ...origens.get(linha.familia_id),
      }));
    },

    async listarAcompanhamentos(filtro = {}) {
      let consulta = cliente
        .from("acompanhamento")
        .select(
          `id, familia_id, estado, inicio_efetivo, previsao_alta, atualizado_em,
           familia:familia_id!inner ( ${COLUNAS_FAMILIA}, mesclada_em_id )`,
        )
        .is("familia.mesclada_em_id", null)
        .order("atualizado_em", { ascending: false });
      if (filtro.regiaoId)
        consulta = consulta.eq("familia.regiao_id", filtro.regiaoId);
      if (filtro.busca && limparBusca(filtro.busca)) {
        consulta = consulta.or(
          await filtroDeNome(cliente, limparBusca(filtro.busca)),
          { referencedTable: "familia" },
        );
      }
      const linhas = exigir(
        await consulta,
        "acompanhamentos",
      ) as unknown as {
        id: string;
        familia_id: string;
        estado: CartaoAcompanhamento["estado"];
        inicio_efetivo: string | null;
        previsao_alta: string | null;
        atualizado_em: string;
        familia: LinhaFamilia;
      }[];
      return linhas.map((l) => ({
        acompanhamentoId: l.id,
        familiaId: l.familia_id,
        nomeFamilia: l.familia.nome_exibicao,
        estado: l.estado,
        dpp: l.familia.dpp,
        dataNascimento: l.familia.data_nascimento,
        bairro: l.familia.bairro,
        cidade: l.familia.cidade?.nome ?? null,
        uf: l.familia.cidade?.uf ?? null,
        regiaoId: l.familia.regiao_id,
        estadoSensivel: l.familia.estado_sensivel,
        inicioEfetivo: l.inicio_efetivo,
        previsaoAlta: l.previsao_alta,
        atualizadoEm: l.atualizado_em,
      }));
    },

    async contarPorEstagio(pipeline: NumeroPipeline) {
      const linhas = exigir(
        await cliente
          .from("oportunidade")
          .select("estagio_p1, estagio_p2")
          .eq("pipeline", pipeline),
        "contagem por estágio",
      );
      const contagem: Partial<Record<EstagioP1 | EstagioP2, number>> = {};
      for (const linha of linhas) {
        const estagio = pipeline === 1 ? linha.estagio_p1 : linha.estagio_p2;
        if (estagio) contagem[estagio] = (contagem[estagio] ?? 0) + 1;
      }
      return contagem;
    },

    async listarFamilias(filtro: FiltroFamilias = {}) {
      let consulta = cliente
        .from("familia")
        .select(COLUNAS_FAMILIA)
        .is("mesclada_em_id", null)
        .order("nome_exibicao")
        .limit(filtro.limite ?? 200);
      if (filtro.ids) {
        if (filtro.ids.length === 0) return [];
        consulta = consulta.in("id", filtro.ids);
      }
      const digitos = filtro.busca?.replace(/\D/g, "") ?? "";
      const soTelefone =
        digitos.length >= 4 && !/\p{L}/u.test(filtro.busca ?? "");
      if (soTelefone) {
        // Busca por telefone (qualquer formato, a partir de 4 dígitos):
        // acha as pessoas pelo E.164 e lista as famílias delas. A RLS de
        // `pessoa` é a mesma de `familia`, então ninguém acha por aqui uma
        // família que não poderia ver.
        const pessoas = exigir(
          await cliente
            .from("pessoa")
            .select("familia_id")
            .ilike("telefone_e164", `%${digitos}%`)
            .limit(200),
          "busca por telefone",
        );
        const ids = [...new Set(pessoas.map((p) => p.familia_id))];
        if (ids.length === 0) return [];
        consulta = consulta.in("id", ids);
      } else if (filtro.busca && limparBusca(filtro.busca)) {
        consulta = consulta.or(
          await filtroDeNome(cliente, limparBusca(filtro.busca)),
        );
      }
      const linhas = exigir(
        await consulta,
        "famílias",
      ) as unknown as LinhaFamilia[];
      return linhas.map(resumoDaLinha);
    },

    async transicionar(pedido: PedidoTransicao) {
      return exigir(
        await cliente.schema("api").rpc("transicionar", {
          maquina: pedido.maquina,
          entidade_id: pedido.entidadeId,
          para: pedido.para,
          motivo: pedido.motivo,
        }),
        "api.transicionar",
      );
    },
  };
}
