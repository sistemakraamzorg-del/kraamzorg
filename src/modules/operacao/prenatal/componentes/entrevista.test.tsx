// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

const salvarSemMarca = vi.fn();
const marcarAplicadas = vi.fn();

vi.mock("@/lib/sync/db", () => ({ bancoOffline: () => ({}) }));
vi.mock("@/lib/sync/enviar-app", () => ({ enviarLoteDoApp: async () => {} }));
vi.mock("@/lib/sync/motor", () => ({
  iniciarMotorSincronizacao: () => () => {},
}));
vi.mock("@/lib/sync/persistencia-prenatal", async (original) => ({
  ...(await original<typeof import("@/lib/sync/persistencia-prenatal")>()),
  criarPersistenciaPrenatal: () => ({ salvarSemMarca }),
  lerRascunhosPrenatal: async () => ({ respostas: [], progresso: null }),
}));
vi.mock("@/modules/crm/sessao-venda/acoes-extracao", () => ({
  acaoMarcarSugestoesAplicadas: (p: unknown) => marcarAplicadas(p),
  acaoDecidirSugestao: async () => ({ ok: true }),
  acaoAtualizarDppDaFamilia: async () => ({ ok: true }),
}));
vi.mock("../acoes", () => ({ acaoConcluirEntrevista: async () => ({}) }));
// o formulário não é o assunto aqui: mostra só o que a entrevista lhe entregou
vi.mock("@/components/instrumentos", async () => ({
  FormularioInstrumento: (p: { respostasIniciais: unknown }) => (
    <pre data-testid="respostas">{JSON.stringify(p.respostasIniciais)}</pre>
  ),
}));

import { render, screen, waitFor } from "@testing-library/react";
import { lerDefinicao } from "@/lib/instrumentos/schema";
import doc1 from "../../../../../supabase/dados/instrumentos/doc1.json";
import { Entrevista } from "./entrevista";

/**
 * R6c: ao abrir, o que foi confirmado na conversa entra só em campo vazio, pela
 * fila do aparelho, e só o que foi gravado sai da lista de confirmadas.
 */

const DEFINICAO = lerDefinicao(doc1);
const VAZIAS = { blocos: {}, por_bebe: {} };
const FAMILIA = "22222222-2222-4222-8222-222222222222";
const A = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  campo: "C.sexo_do_bebe",
  valor: "Menina",
};
const B = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  campo: "C.nome_do_bebe",
  valor: "Lia",
};

function montar(respostasServidor: unknown, confirmadas = [A, B]) {
  return render(
    <Entrevista
      usuarioId="u1"
      familiaId={FAMILIA}
      consultaId="c1"
      versao={1}
      definicao={DEFINICAO}
      respostasServidor={respostasServidor as typeof VAZIAS}
      progresso={null}
      sugestoes={{}}
      sugestoesConfirmadas={confirmadas}
      coletador={null}
      idadeGestacional={null}
      lateral={null}
    />,
  );
}

describe("Entrevista: confirmadas na conversa", () => {
  beforeEach(() => {
    salvarSemMarca.mockReset().mockResolvedValue(undefined);
    marcarAplicadas.mockReset().mockResolvedValue({ ok: true });
  });

  it("campo vazio é gravado sem marca e a sugestão é marcada como aplicada", async () => {
    montar(VAZIAS);
    await waitFor(() => expect(marcarAplicadas).toHaveBeenCalled());
    expect(salvarSemMarca).toHaveBeenCalledTimes(2);
    expect(marcarAplicadas).toHaveBeenCalledWith({
      familiaId: FAMILIA,
      sugestaoIds: [A.id, B.id],
    });
    expect(screen.getByTestId("respostas").textContent).toContain("Menina");
  });

  it("se a fila do aparelho rejeita, a sugestão não é marcada nem aparece preenchida", async () => {
    salvarSemMarca.mockImplementation(async (e: { campo: string }) => {
      if (e.campo === "sexo_do_bebe") throw new Error("sem espaço");
    });
    montar(VAZIAS);
    await waitFor(() => expect(marcarAplicadas).toHaveBeenCalled());
    expect(marcarAplicadas).toHaveBeenCalledWith({
      familiaId: FAMILIA,
      sugestaoIds: [B.id],
    });
    const texto = screen.getByTestId("respostas").textContent ?? "";
    expect(texto).not.toContain("Menina");
    expect(texto).toContain("Lia");
  });

  it("campo já respondido não é sobrescrito e a sugestão sai da lista", async () => {
    montar({ blocos: { C: { sexo_do_bebe: "Menino" } }, por_bebe: {} }, [A]);
    await waitFor(() => expect(marcarAplicadas).toHaveBeenCalled());
    expect(salvarSemMarca).not.toHaveBeenCalled();
    expect(marcarAplicadas).toHaveBeenCalledWith({
      familiaId: FAMILIA,
      sugestaoIds: [A.id],
    });
    expect(screen.getByTestId("respostas").textContent).toContain("Menino");
  });
});
