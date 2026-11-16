import type { Papel } from "@/lib/auth/papeis";
import { diferencaEmDias } from "@/lib/agenda/datas";
import type { NivelAutenticacao } from "@/lib/auth/tipos";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import {
  lerDefinicao,
  type DefinicaoInstrumento,
} from "@/lib/instrumentos/schema";
import doc1 from "../../../../supabase/dados/instrumentos/doc1.json";
import { ErroRepositorio } from "../erros";
import { garantirDemonstracaoPermitida } from "../modo";
import type {
  CampoExtracao,
  DecisaoSugestao,
  OrigemExtracao,
  QuadroExtracao,
  StatusSugestao,
  SugestaoExtracao,
  TranscricaoPrenatal,
  TranscricaoRepositorio,
} from "../tipos-transcricao";
import { obterLoja } from "./loja";
import { obterLojaOperacao } from "./operacao";
import {
  numeroParametro,
  obterLojaVenda,
  recusar,
  semPermissao,
} from "./venda";

/**
 * Transcrição das reuniões e sugestões da extração no modo demonstração:
 * as mesmas regras de 0077_transcricao_extracao.sql sobre uma loja em
 * memória (sem mesclagem de famílias, que a demonstração não tem). Nenhum
 * método escreve na ficha da entrevista. A prova de
 * permissão continua sendo o pgTAP (077_transcricao_extracao.sql).
 */

const DEFINICAO_DOC1 = lerDefinicao(doc1);
const TIPOS = ["texto", "texto_longo", "data", "opcao_unica"] as const;

interface SugestaoDemo extends SugestaoExtracao {
  familiaId: string;
  sessaoVendaId: string | null;
  consultaPrenatalId: string | null;
  aplicadaEm: string | null;
  familiaAtualizadaEm: string | null;
}

export interface LojaTranscricao {
  prenatal: Record<string, TranscricaoPrenatal>;
  sugestoes: SugestaoDemo[];
}

const CHAVE_GLOBAL = "__kraamzorgLojaTranscricao";

const somarDiasIso = (data: string, dias: number): string =>
  new Date(Date.parse(`${data}T00:00:00Z`) + dias * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** Texto fictício, como o Gemini entrega: uma fala por linha. */
export const TRANSCRICAO_PRENATAL_DEMO = [
  "Coordenação: Helena, vocês já sabem o sexo do bebê?",
  "Helena: Sabemos, é uma menina. O nome vai ser Lia.",
  "Coordenação: E a data provável do parto, o obstetra confirmou?",
  "Helena: Confirmou na última consulta, mas eu prefiro te passar pelo cartão do pré-natal.",
  "Rui: O atendimento vai ser na nossa casa, na Alameda Fictícia, 100, em Alphaville.",
].join("\n");

function criarLojaTranscricao(): LojaTranscricao {
  const loja: LojaTranscricao = { prenatal: {}, sugestoes: [] };
  const agora = new Date().toISOString();
  const nova = (
    origem: Pick<
      SugestaoDemo,
      "familiaId" | "sessaoVendaId" | "consultaPrenatalId"
    >,
    campo: string,
    valor: string,
    trecho: string,
    status: StatusSugestao = "pendente",
  ): SugestaoDemo => ({
    id: crypto.randomUUID(),
    campo,
    valor,
    trecho,
    status,
    origem: origem.sessaoVendaId ? "sessao" : "prenatal",
    criadoEm: agora,
    decididoEm: status === "pendente" ? null : agora,
    aplicadaEm: null,
    familiaAtualizadaEm: null,
    ...origem,
  });

  // Uma consulta marcada ganha transcrição e sugestões pendentes, para a
  // entrevista mostrar o destaque quando a extração estiver ligada.
  const consulta = obterLojaOperacao().consultas.find(
    (c) => c.status === "agendada",
  );
  if (consulta) {
    loja.prenatal[consulta.id] = {
      transcricao: TRANSCRICAO_PRENATAL_DEMO,
      origem: "colada",
      atualizadoEm: agora,
    };
    const daConsulta = {
      familiaId: consulta.familiaId,
      sessaoVendaId: null,
      consultaPrenatalId: consulta.id,
    };
    const dpp = obterLojaOperacao().familias.find(
      (f) => f.id === consulta.familiaId,
    )?.dpp;
    loja.sugestoes.push(
      nova(daConsulta, "C.sexo_do_bebe", "Menina", "Sabemos, é uma menina."),
      nova(daConsulta, "C.nome_do_bebe", "Lia", "O nome vai ser Lia."),
      nova(
        daConsulta,
        "C.endereco_completo",
        "Alameda Fictícia, 100, Alphaville",
        "O atendimento vai ser na nossa casa, na Alameda Fictícia, 100, em Alphaville.",
      ),
    );
    if (dpp) {
      // outra data da DPP da família: a entrevista mostra a atual e a nova
      loja.sugestoes.push(
        nova(
          daConsulta,
          "B.data_provavel_do_parto",
          somarDiasIso(dpp, 7),
          "Confirmou na última consulta, mas eu prefiro te passar pelo cartão do pré-natal.",
        ),
      );
    }
    // já confirmada na conversa de orientação, esperando para preencher o DOC 1
    loja.sugestoes.push(
      nova(
        daConsulta,
        "A.como_chegou",
        "instagram",
        "Vi vocês no Instagram.",
        "confirmada",
      ),
    );
  }

  // A conversa de orientação da Família Teste Gruta (transcrição em venda-
  // fixtures) também deixa sugestões pendentes: a tela da conversa mostra a
  // confirmação com a DPP atual e a nova.
  const gruta = obterLoja().familias.find((f) => f.nome.includes("Gruta"));
  const sessaoGruta = obterLojaVenda().sessoes.find(
    (x) => x.familiaId === gruta?.id,
  );
  if (gruta?.dpp && sessaoGruta) {
    const daSessao = {
      familiaId: gruta.id,
      sessaoVendaId: sessaoGruta.id,
      consultaPrenatalId: null,
    };
    loja.sugestoes.push(
      nova(
        daSessao,
        "B.data_provavel_do_parto",
        somarDiasIso(gruta.dpp, 14),
        "O médico passou a data provável do parto para daqui a umas semanas, mais perto do fim do ano.",
      ),
      nova(
        daSessao,
        "C.sexo_do_bebe",
        "Menina",
        "E já sabemos que é uma menina.",
      ),
      nova(daSessao, "C.nome_do_bebe", "Alice", "O nome vai ser Alice."),
      nova(
        daSessao,
        "C.endereco_completo",
        "Rua Fictícia das Flores, 200, Granja Viana",
        "O atendimento seria em casa, na Rua Fictícia das Flores, 200, na Granja Viana.",
      ),
      nova(
        daSessao,
        "A.como_chegou",
        "indicacao_de_amigo",
        "Chegamos até vocês por indicação de uma amiga que teve bebê no ano passado.",
      ),
    );
  }
  return loja;
}

export function obterLojaTranscricao(): LojaTranscricao {
  garantirDemonstracaoPermitida();
  const global = globalThis as unknown as Record<
    string,
    LojaTranscricao | undefined
  >;
  global[CHAVE_GLOBAL] ??= criarLojaTranscricao();
  return global[CHAVE_GLOBAL];
}

/** Só para testes: volta ao estado inicial. */
export function reiniciarLojaTranscricao(): LojaTranscricao {
  const global = globalThis as unknown as Record<
    string,
    LojaTranscricao | undefined
  >;
  global[CHAVE_GLOBAL] = criarLojaTranscricao();
  return global[CHAVE_GLOBAL];
}

/**
 * Espelho de privado.extracao_campos (0077): a lista do parâmetro cruzada com
 * o DOC 1. Só texto, texto longo, data e opção única: campo automático (a
 * idade gestacional) nunca entra, mesmo que esteja na lista.
 */
export function camposDaExtracao(
  lista: unknown,
  definicao: DefinicaoInstrumento = DEFINICAO_DOC1,
  destinos: unknown = null,
): CampoExtracao[] {
  if (!Array.isArray(lista)) return [];
  const destinoDe = (endereco: string): string | null => {
    if (!destinos || typeof destinos !== "object" || Array.isArray(destinos)) {
      return null;
    }
    const d = (destinos as Record<string, unknown>)[endereco];
    return typeof d === "string" ? d : null;
  };
  const campos: CampoExtracao[] = [];
  for (const endereco of lista) {
    if (typeof endereco !== "string") continue;
    for (const bloco of definicao.blocos) {
      if (bloco.repete_por_bebe) continue;
      for (const campo of bloco.campos) {
        const tipo = TIPOS.find((t) => t === campo.tipo);
        if (!tipo || `${bloco.id}.${campo.id}` !== endereco) continue;
        campos.push({
          campo: endereco,
          bloco: bloco.id,
          id: campo.id,
          rotulo: campo.rotulo,
          tipo,
          destino: destinoDe(endereco),
          opcoes:
            "opcoes" in campo
              ? campo.opcoes.map((o) => ({ valor: o.valor, rotulo: o.rotulo }))
              : [],
        });
      }
    }
  }
  return campos;
}

export interface ContextoTranscricaoDemonstracao {
  usuarioId: string | null;
  papeis: Papel[];
  aal: NivelAutenticacao;
}

export function criarTranscricaoDemonstracao(
  contexto: ContextoTranscricaoDemonstracao,
): TranscricaoRepositorio {
  garantirDemonstracaoPermitida();
  const tem = (...papeis: Papel[]) =>
    papeis.some((p) => contexto.papeis.includes(p));

  function autorizar(...papeis: Papel[]) {
    if (!contexto.usuarioId) semPermissao("sem sessão");
    if (!tem(...papeis)) semPermissao("papel sem permissão (PRD 13)");
    if (contexto.aal !== "aal2") semPermissao("esta operação exige MFA (AAL2)");
  }

  const parametro = (chave: string) =>
    obterLoja().parametros.find((p) => p.chave === chave)?.valor;
  const ativa = () => parametro("transcricao_extracao_ativa") === true;
  const campos = () =>
    camposDaExtracao(
      parametro("transcricao_extracao_campos"),
      DEFINICAO_DOC1,
      parametro("transcricao_extracao_destinos"),
    );
  const destinoDoCampo = (campo: string) =>
    campos().find((c) => c.campo === campo)?.destino ?? null;

  function consulta(consultaId: string) {
    const c = obterLojaOperacao().consultas.find((x) => x.id === consultaId);
    if (!c) {
      throw new ErroRepositorio(
        "recusado",
        "demonstração: operacao:sem_consulta",
      );
    }
    return c;
  }

  /** privado.extracao_pode: a permissão da transcrição de origem; devolve a família. */
  function pode(origem: OrigemExtracao): string {
    if ("sessaoVendaId" in origem) {
      autorizar("comercial", "coordenacao", "diretoria");
      const sessao = obterLojaVenda().sessoes.find(
        (s) => s.id === origem.sessaoVendaId,
      );
      if (!sessao) recusar("sessao_inexistente");
      if (!tem("diretoria") && sessao.conduzidaPor !== contexto.usuarioId) {
        semPermissao(
          "venda:so_quem_conduziu só quem conduziu e a diretoria (PRD 13)",
        );
      }
      return sessao.familiaId;
    }
    autorizar("coordenacao", "diretoria");
    return consulta(origem.consultaPrenatalId).familiaId;
  }

  /**
   * Espelho do gatilho privado.extracao_limpar para a sessão de orientação:
   * consentimento retirado apaga a transcrição e, com ela, as sugestões.
   * ponytail: a troca do texto da sessão não apaga as pendentes aqui (no
   * banco apaga); a demonstração só cobre o caso que protege a família.
   */
  function loja(): LojaTranscricao {
    const lt = obterLojaTranscricao();
    const gravacoes = obterLojaVenda().gravacoes;
    lt.sugestoes = lt.sugestoes.filter(
      (s) =>
        !s.sessaoVendaId || Boolean(gravacoes[s.sessaoVendaId]?.transcricao),
    );
    return lt;
  }

  const daOrigem = (s: SugestaoDemo, origem: OrigemExtracao) =>
    "sessaoVendaId" in origem
      ? s.sessaoVendaId === origem.sessaoVendaId
      : s.consultaPrenatalId === origem.consultaPrenatalId;

  const sessaoDe = (s: SugestaoDemo) =>
    obterLojaVenda().sessoes.find((x) => x.id === s.sessaoVendaId);

  /** A família da reunião de origem, não a cópia guardada na busca. */
  const familiaDe = (s: SugestaoDemo) =>
    s.sessaoVendaId
      ? sessaoDe(s)?.familiaId
      : obterLojaOperacao().consultas.find((c) => c.id === s.consultaPrenatalId)
          ?.familiaId;

  /** O trecho da sessão é texto da transcrição: só quem conduziu e a diretoria. */
  const podeLerTrecho = (s: SugestaoDemo) =>
    !s.sessaoVendaId ||
    tem("diretoria") ||
    sessaoDe(s)?.conduzidaPor === contexto.usuarioId;

  const paraFora = (s: SugestaoDemo, comTrecho = true): SugestaoExtracao => ({
    id: s.id,
    campo: s.campo,
    valor: s.valor,
    trecho: comTrecho ? s.trecho : null,
    status: s.status,
    origem: s.origem,
    criadoEm: s.criadoEm,
    decididoEm: s.decididoEm,
    sessaoVendaId: s.sessaoVendaId,
    aplicadaEm: s.aplicadaEm,
    familiaAtualizadaEm: s.familiaAtualizadaEm,
  });

  /** Quem decide (PRD 6.3): coordenação, diretoria e quem conduziu a sessão de origem. */
  function verificarDecisao(
    s: SugestaoDemo | undefined,
    decisao: StatusSugestao,
  ): asserts s is SugestaoDemo {
    if (!s) {
      autorizar("comercial", "coordenacao", "diretoria");
      recusar("sugestao_inexistente");
    }
    if (s.sessaoVendaId) {
      autorizar("comercial", "coordenacao", "diretoria");
      if (!tem("coordenacao", "diretoria")) {
        pode({ sessaoVendaId: s.sessaoVendaId });
      }
    } else pode({ consultaPrenatalId: s.consultaPrenatalId ?? "" });
    const validas: StatusSugestao[] = ["confirmada", "corrigida", "descartada"];
    if (!validas.includes(decisao)) recusar("decisao_invalida");
    if (s.status !== "pendente") recusar("sugestao_decidida");
  }

  /** Muda o status e, se confirmou ou corrigiu, descarta as outras pendentes do campo. */
  function decidirConferida(s: SugestaoDemo, decisao: StatusSugestao) {
    const equipe = !s.sessaoVendaId || tem("coordenacao", "diretoria");
    s.status = decisao;
    s.decididoEm = new Date().toISOString();
    if (decisao === "descartada") return;
    // campo decidido: as outras pendentes dele, na mesma família, saem
    const familiaId = familiaDe(s);
    for (const outra of loja().sugestoes) {
      if (
        outra.id !== s.id &&
        outra.campo === s.campo &&
        outra.status === "pendente" &&
        familiaDe(outra) === familiaId &&
        (equipe || sessaoDe(outra)?.conduzidaPor === contexto.usuarioId)
      ) {
        outra.status = "descartada";
        outra.decididoEm = s.decididoEm;
      }
    }
  }

  async function decidir(sugestaoId: string, decisao: DecisaoSugestao) {
    const s = loja().sugestoes.find((x) => x.id === sugestaoId);
    verificarDecisao(s, decisao);
    decidirConferida(s, decisao);
  }

  /** privado.extracao_aplicar_dpp, parte que confere: devolve a DPP a gravar. */
  function conferirDpp(s: SugestaoDemo): string {
    const familiaId = familiaDe(s);
    const principal = obterLoja().familias.find((f) => f.id === familiaId);
    const operacao = obterLojaOperacao().familias.find(
      (f) => f.id === familiaId,
    );
    if (!principal && !operacao) recusar("familia_inexistente");
    if (principal?.dataNascimento ?? operacao?.dataNascimento) {
      recusar("nascimento_registrado");
    }
    const faixa = parametro("dpp_confirmada_faixa_dias");
    const limites =
      faixa && typeof faixa === "object" && !Array.isArray(faixa)
        ? (faixa as Record<string, unknown>)
        : {};
    const antes = typeof limites.antes === "number" ? limites.antes : null;
    const depois = typeof limites.depois === "number" ? limites.depois : null;
    if (antes === null || depois === null) {
      recusar("parametro_ausente", "dpp_confirmada_faixa_dias");
    }
    const existe =
      /^\d{4}-\d{2}-\d{2}$/.test(s.valor) &&
      !Number.isNaN(Date.parse(`${s.valor}T00:00:00Z`)) &&
      somarDiasIso(s.valor, 0) === s.valor;
    if (!existe) recusar("dpp_invalida");
    const dias = diferencaEmDias(hojeBrasilia(), s.valor);
    if (dias < -antes || dias > depois) recusar("dpp_fora_da_faixa");
    return s.valor;
  }

  /** privado.extracao_aplicar_dpp, parte que grava: devolve se a DPP mudou. */
  function gravarDpp(s: SugestaoDemo, dpp: string): boolean {
    const familiaId = familiaDe(s);
    const principal = obterLoja().familias.find((f) => f.id === familiaId);
    const operacao = obterLojaOperacao().familias.find(
      (f) => f.id === familiaId,
    );
    const mudou = (principal?.dpp ?? operacao?.dpp) !== dpp;
    if (mudou) {
      if (principal) principal.dpp = dpp;
      if (operacao) operacao.dpp = dpp;
      const eventos = obterLoja().eventos;
      eventos.push({
        id: eventos.reduce((m, e) => Math.max(m, e.id), 0) + 1,
        familiaId: familiaId ?? "",
        tipo: "dpp_atualizada",
        titulo: "Data provável do parto atualizada",
        restrito: false,
        criadoEm: new Date().toISOString(),
        dados: { origem: "transcricao" },
      });
    }
    s.familiaAtualizadaEm ??= new Date().toISOString();
    return mudou;
  }

  return {
    async obterTranscricaoPrenatal(consultaId) {
      autorizar("coordenacao", "diretoria");
      consulta(consultaId);
      return obterLojaTranscricao().prenatal[consultaId] ?? null;
    },

    async registrarTranscricaoPrenatal(consultaId, transcricao, origem) {
      autorizar("coordenacao", "diretoria");
      const c = consulta(consultaId);
      if (!["pendente", "agendada", "realizada"].includes(c.status)) {
        throw new ErroRepositorio(
          "recusado",
          "demonstração: operacao:consulta_encerrada",
        );
      }
      const texto = transcricao?.trim() || null;
      const maximo = numeroParametro(
        "sessao_gravacao",
        "transcricao_max_caracteres",
      );
      if (texto && maximo !== null && texto.length > maximo) {
        recusar("transcricao_longa");
      }
      const lt = obterLojaTranscricao();
      const anterior = lt.prenatal[consultaId]?.transcricao ?? null;
      // sem o texto somem todas as sugestões dele; com texto novo, as pendentes
      if (texto !== anterior) {
        lt.sugestoes = lt.sugestoes.filter(
          (s) =>
            s.consultaPrenatalId !== consultaId ||
            (texto !== null && s.status !== "pendente"),
        );
      }
      if (texto === null) delete lt.prenatal[consultaId];
      else {
        lt.prenatal[consultaId] = {
          transcricao: texto,
          origem: origem === "arquivo" ? "arquivo" : "colada",
          atualizadoEm: new Date().toISOString(),
        };
      }
    },

    async sugestoes(alvo): Promise<QuadroExtracao> {
      const lt = loja();
      let lista: SugestaoDemo[];
      if ("familiaId" in alvo) {
        // na entrevista a coordenação vê as pendentes da consulta e da sessão
        autorizar("coordenacao", "diretoria");
        lista = lt.sugestoes.filter(
          (s) => familiaDe(s) === alvo.familiaId && s.status === "pendente",
        );
        if (!ativa()) return { ativa: false, campos: [], sugestoes: [] };
        return {
          ativa: true,
          campos: campos(),
          sugestoes: lista.map((s) => paraFora(s, podeLerTrecho(s))),
        };
      } else {
        pode(alvo);
        lista = lt.sugestoes.filter((s) => daOrigem(s, alvo));
      }
      if (!ativa()) return { ativa: false, campos: [], sugestoes: [] };
      return {
        ativa: true,
        campos: campos(),
        sugestoes: lista.map((s) => paraFora(s)),
      };
    },

    async registrarSugestoes(origem, sugestoes) {
      const familiaId = pode(origem);
      if (!ativa()) recusar("extracao_desligada");
      const lt = loja();
      const temTexto =
        "sessaoVendaId" in origem
          ? Boolean(
              obterLojaVenda().gravacoes[origem.sessaoVendaId]?.consentimento &&
              obterLojaVenda().gravacoes[origem.sessaoVendaId]?.transcricao,
            )
          : Boolean(lt.prenatal[origem.consultaPrenatalId]?.transcricao);
      if (!temTexto) recusar("sem_transcricao");

      lt.sugestoes = lt.sugestoes.filter(
        (s) => !(daOrigem(s, origem) && s.status === "pendente"),
      );
      const permitidos = campos();
      const vistos = new Set<string>();
      const agora = new Date().toISOString();
      for (const nova of sugestoes) {
        const campo = permitidos.find((c) => c.campo === nova.campo);
        const valor = nova.valor?.trim();
        if (!campo || !valor || vistos.has(campo.campo)) continue;
        if (campo.tipo === "data" && !/^\d{4}-\d{2}-\d{2}$/.test(valor))
          continue;
        if (
          campo.tipo === "opcao_unica" &&
          !campo.opcoes.some((o) => o.valor === valor)
        ) {
          continue;
        }
        vistos.add(campo.campo);
        lt.sugestoes.push({
          id: crypto.randomUUID(),
          campo: campo.campo,
          valor: valor.slice(0, 500),
          trecho: nova.trecho?.trim().slice(0, 500) || null,
          status: "pendente",
          origem: "sessaoVendaId" in origem ? "sessao" : "prenatal",
          criadoEm: agora,
          decididoEm: null,
          aplicadaEm: null,
          familiaAtualizadaEm: null,
          familiaId,
          sessaoVendaId:
            "sessaoVendaId" in origem ? origem.sessaoVendaId : null,
          consultaPrenatalId:
            "consultaPrenatalId" in origem ? origem.consultaPrenatalId : null,
        });
      }
      return vistos.size;
    },

    decidirSugestao: decidir,

    async confirmarNaSessao(sugestaoId, atualizarDpp) {
      const s = loja().sugestoes.find((x) => x.id === sugestaoId);
      // quem pode e o estado, antes de qualquer mudança (no banco, a função
      // inteira desfaz se uma conferência falha)
      verificarDecisao(s, "confirmada");
      if (!s.sessaoVendaId) recusar("sugestao_da_consulta");
      let dpp: string | null = null;
      if (atualizarDpp) {
        if (destinoDoCampo(s.campo) !== "familia_dpp") {
          recusar("sugestao_sem_destino");
        }
        dpp = conferirDpp(s);
      }
      decidirConferida(s, "confirmada");
      return { mudou: dpp ? gravarDpp(s, dpp) : false };
    },

    async atualizarDppDaFamilia(sugestaoId) {
      autorizar("coordenacao", "diretoria");
      const s = loja().sugestoes.find((x) => x.id === sugestaoId);
      if (!s) recusar("sugestao_inexistente");
      if (destinoDoCampo(s.campo) !== "familia_dpp") {
        recusar("sugestao_sem_destino");
      }
      if (s.status !== "confirmada") recusar("sugestao_nao_confirmada");
      const mudou = gravarDpp(s, conferirDpp(s));
      // o campo da entrevista já foi preenchido por quem confirmou
      s.aplicadaEm ??= new Date().toISOString();
      return { mudou };
    },

    async confirmadasParaFicha(familiaId) {
      autorizar("coordenacao", "diretoria");
      if (!ativa()) return [];
      return loja()
        .sugestoes.filter(
          (s) =>
            s.status === "confirmada" &&
            !s.aplicadaEm &&
            familiaDe(s) === familiaId,
        )
        .map((s) => ({ id: s.id, campo: s.campo, valor: s.valor }));
    },

    async marcarAplicadas(familiaId, sugestaoIds) {
      autorizar("coordenacao", "diretoria");
      for (const s of loja().sugestoes) {
        if (
          sugestaoIds.includes(s.id) &&
          s.status === "confirmada" &&
          !s.aplicadaEm &&
          familiaDe(s) === familiaId
        ) {
          s.aplicadaEm = new Date().toISOString();
        }
      }
    },
  };
}
