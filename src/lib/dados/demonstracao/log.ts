import type { FiltroLog, LinhaLog, PaginaLog } from "../tipos";
import type { LojaDemonstracao } from "./loja";

/**
 * Log de auditoria da demonstração: o que api.log_auditoria_consulta (0066)
 * devolve, com registros sintéticos. Mesmas regras: período obrigatório,
 * filtros exatos, 50 por página, só o nome dos campos e a própria consulta
 * vira um registro "leitura".
 */
const POR_PAGINA = 50;
const CHAVE = "__kraamzorgLogDemonstracao";

type Bruto = Omit<LinhaLog, "quem">;

function registros(loja: LojaDemonstracao): Bruto[] {
  const g = globalThis as unknown as Record<string, Bruto[] | undefined>;
  if (!g[CHAVE]) {
    const agora = Date.now();
    const id = (email: string) =>
      loja.usuarios.find((u) => u.email.startsWith(email))?.id ?? null;
    const horasAtras = (h: number) =>
      new Date(agora - h * 3_600_000).toISOString();
    g[CHAVE] = [
      {
        id: 1,
        quando: horasAtras(30),
        usuarioId: id("comercial."),
        acao: "update",
        entidade: "familia",
        entidadeId: "00000000-0000-4000-8000-000000000001",
        origem: "app",
        campos: ["cpf", "estado_sensivel"],
      },
      {
        id: 2,
        quando: horasAtras(20),
        usuarioId: id("financeiro."),
        acao: "leitura",
        entidade: "pessoa_dados_contrato",
        entidadeId: "00000000-0000-4000-8000-000000000002",
        origem: "app",
        campos: ["completo", "funcao"],
      },
      {
        id: 3,
        quando: horasAtras(4),
        usuarioId: null,
        acao: "insert",
        entidade: "nota_fiscal",
        entidadeId: "00000000-0000-4000-8000-000000000003",
        origem: "webhook",
        campos: ["cobranca_id", "status"],
      },
    ];
  }
  return g[CHAVE]!;
}

export function consultarLogDemonstracao(
  loja: LojaDemonstracao,
  usuarioId: string | null,
  filtro: FiltroLog,
): PaginaLog {
  const todos = registros(loja);
  todos.push({
    id: todos.length + 1,
    quando: new Date().toISOString(),
    usuarioId,
    acao: "leitura",
    entidade: "log_auditoria",
    entidadeId: null,
    origem: "app",
    campos: [
      "acao",
      "ate",
      "desde",
      "entidade",
      "funcao",
      "pagina",
      "usuario_id",
    ],
  });

  const nome = (id: string | null) =>
    loja.usuarios.find((u) => u.id === id)?.nome ?? null;
  const desde = Date.parse(filtro.desde);
  const ate = Date.parse(filtro.ate);
  const base = todos.filter((l) => {
    const t = Date.parse(l.quando);
    return t >= desde && t < ate;
  });
  const filtrado = base
    .filter(
      (l) =>
        (!filtro.usuarioId || l.usuarioId === filtro.usuarioId) &&
        (!filtro.acao || l.acao === filtro.acao) &&
        (!filtro.entidade || l.entidade === filtro.entidade),
    )
    .sort((a, b) => b.id - a.id);
  const pagina = Math.max(1, filtro.pagina);
  const distintos = (v: string[]) => [...new Set(v)].sort();
  const pessoas = distintos(
    base.map((l) => l.usuarioId).filter((v): v is string => v !== null),
  );

  return {
    itens: filtrado
      .slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)
      .map((l) => ({ ...l, quem: nome(l.usuarioId) })),
    total: filtrado.length,
    pagina,
    porPagina: POR_PAGINA,
    opcoes: {
      pessoas: pessoas
        .map((id) => ({ id, nome: nome(id) ?? "" }))
        .sort((a, b) => a.nome.localeCompare(b.nome)),
      acoes: distintos(base.map((l) => l.acao)),
      entidades: distintos(base.map((l) => l.entidade)),
    },
  };
}
