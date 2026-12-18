// @vitest-environment node
// [0141] acaoLiberarChegada: validação da justificativa, frase amigável em
// qualquer falha (modo demonstração sem Supabase não pode virar 500) e
// tradução das recusas do banco.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const rpc = vi.hoisted(() => vi.fn());
const criarCliente = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/sessao", () => ({
  exigirSessao: async () => ({ papeis: ["coordenacao"], aal: "aal2" }),
}));
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: criarCliente,
}));
vi.mock("@/lib/dados/fabrica", () => ({ obterRepositorios: vi.fn() }));

import { acaoLiberarChegada } from "./acoes";

const familiaId = "11111111-1111-4111-8111-111111111111";
const acompanhamentoId = "22222222-2222-4222-8222-222222222222";

function formulario(justificativa: string): FormData {
  const f = new FormData();
  f.set("familiaId", familiaId);
  f.set("acompanhamentoId", acompanhamentoId);
  f.set("justificativa", justificativa);
  return f;
}

function clienteComRpc() {
  criarCliente.mockResolvedValue({ schema: () => ({ rpc }) });
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("acaoLiberarChegada", () => {
  it("recusa justificativa curta e longa sem chamar o banco", async () => {
    clienteComRpc();
    const curta = await acaoLiberarChegada({}, formulario("   curta   "));
    expect(curta.campos?.justificativa).toBeTruthy();
    const longa = await acaoLiberarChegada({}, formulario("a".repeat(501)));
    expect(longa.campos?.justificativa).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("manda a justificativa sem espaços nas pontas", async () => {
    clienteComRpc();
    rpc.mockResolvedValueOnce({
      data: { ok: true, ja_liberada: false },
      error: null,
    });
    const r = await acaoLiberarChegada(
      {},
      formulario("  Pagamento conferido no banco  "),
    );
    expect(r.sucesso).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith("liberar_chegada", {
      acompanhamento_id: acompanhamentoId,
      justificativa: "Pagamento conferido no banco",
    });
  });

  it("sem Supabase (modo demonstração) devolve frase, não lança", async () => {
    criarCliente.mockRejectedValueOnce(
      new Error("NEXT_PUBLIC_SUPABASE_URL ausente"),
    );
    const r = await acaoLiberarChegada(
      {},
      formulario("Pagamento conferido no banco"),
    );
    expect(r.erro).toMatch(/Não foi possível liberar a chegada/);
  });

  it("rpc que lança também vira frase", async () => {
    clienteComRpc();
    rpc.mockRejectedValueOnce(new Error("fetch failed"));
    const r = await acaoLiberarChegada(
      {},
      formulario("Pagamento conferido no banco"),
    );
    expect(r.erro).toMatch(/Não foi possível liberar a chegada/);
  });

  it("42501 pede o segundo fator", async () => {
    clienteComRpc();
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "privado.autorizar: sem papel", code: "42501" },
    });
    const r = await acaoLiberarChegada(
      {},
      formulario("Pagamento conferido no banco"),
    );
    expect(r.erro).toBe("Você não tem permissão. Confirme o segundo fator.");
  });

  it("acompanhamento_inexistente usa a frase de FRASES_RECUSA", async () => {
    clienteComRpc();
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "equipe:acompanhamento_inexistente ", code: "P0001" },
    });
    const r = await acaoLiberarChegada(
      {},
      formulario("Pagamento conferido no banco"),
    );
    expect(r.erro).toBe("Não achamos este acompanhamento.");
  });
});
