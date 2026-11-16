import { describe, expect, it } from "vitest";
import { buscaDaPagina, filtroLogDaBusca, legivel } from "./filtro";

describe("filtro da tela do log de auditoria (S-06)", () => {
  it("sem nada na busca: os últimos 7 dias, até o fim de hoje em Brasília", () => {
    const t = filtroLogDaBusca({}, "2026-11-03");
    expect(t.de).toBe("2026-10-28");
    expect(t.ate).toBe("2026-11-03");
    expect(t.filtro).toEqual({
      desde: "2026-10-28T00:00:00-03:00",
      ate: "2026-11-04T00:00:00-03:00",
      usuarioId: null,
      acao: null,
      entidade: null,
      pagina: 1,
    });
  });

  it("inverte período ao contrário e ignora valores estranhos", () => {
    const t = filtroLogDaBusca(
      {
        de: "2026-11-02",
        ate: "2026-10-01",
        pessoa: "não-é-uuid",
        acao: "update'; drop",
        entidade: "pessoa_dados_contrato",
        pagina: "-3",
      },
      "2026-11-03",
    );
    expect(t.de).toBe("2026-10-01");
    expect(t.ate).toBe("2026-11-02");
    expect(t.filtro.usuarioId).toBeNull();
    expect(t.filtro.acao).toBeNull();
    expect(t.filtro.entidade).toBe("pessoa_dados_contrato");
    expect(t.filtro.pagina).toBe(1);
  });

  it("a página seguinte leva os mesmos filtros", () => {
    const t = filtroLogDaBusca(
      {
        de: "2026-11-01",
        ate: "2026-11-03",
        pessoa: "a7000000-0000-4000-8000-000000000006",
        acao: "leitura",
      },
      "2026-11-03",
    );
    expect(buscaDaPagina(t, 2)).toBe(
      "?de=2026-11-01&ate=2026-11-03&pessoa=a7000000-0000-4000-8000-000000000006&acao=leitura&pagina=2",
    );
  });
});

describe("legivel", () => {
  it("troca nome de tabela e de campo por texto de gente, sem sublinhado", () => {
    expect(legivel("nota_fiscal")).toBe("Nota fiscal");
    expect(legivel("cpf")).toBe("CPF");
    expect(legivel("valor_parcela")).toBe("Valor parcela");
    expect(legivel("visita_id")).toBe("Visita");
  });
});
