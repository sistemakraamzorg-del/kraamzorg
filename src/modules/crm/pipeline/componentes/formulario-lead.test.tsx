// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => {
    throw new Error(
      "cookies() não deveria ser chamado neste teste (modo demonstração)",
    );
  },
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SessaoUsuario } from "@/lib/auth/tipos";
import { USUARIOS } from "@/lib/dados/demonstracao/fixtures";
import { obterLoja, reiniciarLoja } from "@/lib/dados/demonstracao/loja";
import { FormularioLead } from "./formulario-lead";

vi.mock("@/lib/auth/sessao", () => {
  let sessaoAtual: SessaoUsuario | null = null;
  return {
    obterSessao: async () => sessaoAtual,
    exigirSessao: async () => {
      if (!sessaoAtual) throw new Error("sem sessão no teste");
      return sessaoAtual;
    },
    __definirSessao: (s: SessaoUsuario | null) => {
      sessaoAtual = s;
    },
  };
});

function sessaoDe(nome: string): SessaoUsuario {
  const usuario = USUARIOS.find((u) => u.nome === nome);
  if (!usuario) throw new Error(nome);
  return {
    usuarioId: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    papeis: [...usuario.papeis],
    ativo: true,
    aal: "aal1",
    aalPossivel: "aal2",
  };
}

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

beforeEach(async () => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
  const modulo = (await import("@/lib/auth/sessao")) as unknown as {
    __definirSessao: (s: SessaoUsuario | null) => void;
  };
  modulo.__definirSessao(sessaoDe("Perfil Teste Comercial"));
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

describe("FormularioLead: cadastro manual de lead (P15 item 4)", () => {
  it("abre pelo botão, preenche e cadastra a família em Novo", async () => {
    const usuario = userEvent.setup();
    render(<FormularioLead />);

    await usuario.click(
      screen.getByRole("button", { name: "Cadastrar família" }),
    );
    await usuario.type(
      screen.getByLabelText("Nome da família"),
      "Família Teste Dialogo",
    );
    await usuario.type(screen.getByLabelText("Nome do contato"), "Renata");
    await usuario.type(
      screen.getByLabelText("Telefone do contato"),
      "11966665555",
    );

    await usuario.click(screen.getByRole("button", { name: "Cadastrar" }));

    await waitFor(() => {
      expect(
        screen.queryByRole("heading", { name: "Cadastrar família" }),
      ).not.toBeInTheDocument();
    });

    const l = obterLoja();
    const familia = l.familias.find((f) => f.nome === "Família Teste Dialogo");
    expect(familia).toBeTruthy();
    const oportunidade = l.oportunidades.find(
      (o) => o.familiaId === familia!.id,
    );
    expect(oportunidade?.estagioP1).toBe("novo");
    expect(oportunidade?.pipeline).toBe(1);
    const pessoa = l.pessoas.find((p) => p.familiaId === familia!.id);
    expect(pessoa?.telefoneE164).toBe("+5511966665555");
  });

  it("sem telefone, o navegador barra o envio (campo obrigatório) e nada é cadastrado", async () => {
    const usuario = userEvent.setup();
    render(<FormularioLead />);

    await usuario.click(
      screen.getByRole("button", { name: "Cadastrar família" }),
    );
    await usuario.type(
      screen.getByLabelText("Nome da família"),
      "Família Teste Sem Telefone",
    );
    await usuario.type(screen.getByLabelText("Nome do contato"), "Renata");
    await usuario.click(screen.getByRole("button", { name: "Cadastrar" }));

    expect(screen.getByLabelText("Telefone do contato")).toBeInvalid();
    const l = obterLoja();
    expect(
      l.familias.some((f) => f.nome === "Família Teste Sem Telefone"),
    ).toBe(false);
  });

  it("com telefone que o servidor recusa (fora do formato), mostra o erro", async () => {
    const usuario = userEvent.setup();
    render(<FormularioLead />);

    await usuario.click(
      screen.getByRole("button", { name: "Cadastrar família" }),
    );
    await usuario.type(
      screen.getByLabelText("Nome da família"),
      "Família Teste Telefone Curto",
    );
    await usuario.type(screen.getByLabelText("Nome do contato"), "Renata");
    await usuario.type(
      screen.getByLabelText("Telefone do contato"),
      "123456789",
    );
    await usuario.click(screen.getByRole("button", { name: "Cadastrar" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
    const l = obterLoja();
    expect(
      l.familias.some((f) => f.nome === "Família Teste Telefone Curto"),
    ).toBe(false);
  });

  // [v4.8] D-26 (ações 41 e 42 da Revisão 2)
  it("oferece obstetra e pediatra, sem indicação médica, e Outro abre o texto livre", async () => {
    const usuario = userEvent.setup();
    render(<FormularioLead />);
    await usuario.click(
      screen.getByRole("button", { name: "Cadastrar família" }),
    );

    const origem = screen.getByLabelText("Origem") as HTMLSelectElement;
    const rotulos = [...origem.options].map((o) => o.text);
    expect(rotulos).toContain("Indicação do obstetra");
    expect(rotulos).toContain("Indicação do pediatra");
    expect(rotulos).not.toContain("Indicação médica");
    expect(screen.queryByLabelText(/Qual foi a origem/)).toBeNull();

    await usuario.selectOptions(origem, "outro");
    await usuario.type(
      screen.getByLabelText(/Qual foi a origem/),
      "Grupo de gestantes do bairro",
    );
    await usuario.type(
      screen.getByLabelText("Nome da família"),
      "Família Teste Origem Livre",
    );
    await usuario.type(
      screen.getByLabelText("Nome do contato"),
      "Renata Teste Origem Livre",
    );
    await usuario.type(
      screen.getByLabelText("Telefone do contato"),
      "11966664444",
    );
    await usuario.click(screen.getByRole("button", { name: "Cadastrar" }));
    await waitFor(() => {
      expect(
        screen.queryByRole("heading", { name: "Cadastrar família" }),
      ).not.toBeInTheDocument();
    });

    const { obterLojaRelacao } =
      await import("@/lib/dados/demonstracao/relacao-loja");
    const familia = obterLoja().familias.find(
      (f) => f.nome === "Família Teste Origem Livre",
    );
    const lead = obterLojaRelacao().leads.find((x) => x.id === familia?.id);
    expect(lead?.origem).toBe("outro");
    expect(lead?.origemOutro).toBe("Grupo de gestantes do bairro");
  });

  it("trocar de Outro para outra origem some com a caixa de texto", async () => {
    const usuario = userEvent.setup();
    render(<FormularioLead />);
    await usuario.click(
      screen.getByRole("button", { name: "Cadastrar família" }),
    );
    const origem = screen.getByLabelText("Origem");
    await usuario.selectOptions(origem, "outro");
    expect(screen.getByLabelText(/Qual foi a origem/)).toBeInTheDocument();
    await usuario.selectOptions(origem, "indicacao_obstetra");
    expect(screen.queryByLabelText(/Qual foi a origem/)).toBeNull();
  });

  it("na conversa sem família (respostas Camila 18/12): 'Criar lead' já vem com o telefone e liga a conversa", async () => {
    const usuario = userEvent.setup();
    const l = obterLoja();
    l.conversas.push({
      id: "c1812-sem-familia",
      familiaId: null,
      nomeContato: "Contato Teste Leo",
      telefoneE164: "+5511900001601",
      classificacao: "nao_classificado",
      agentePausadoAte: null,
      agenteEncerradoEm: null,
      agenteEncerradoMotivo: null,
      ultimaEntradaEm: null,
      ultimaSaidaEm: new Date().toISOString(),
    });
    render(
      <FormularioLead
        conversaId="c1812-sem-familia"
        telefoneInicial="+5511900001601"
        nomeContatoInicial="Contato Teste Leo"
      />,
    );

    await usuario.click(screen.getByRole("button", { name: "Criar lead" }));
    expect(screen.getByLabelText("Telefone do contato")).toHaveValue(
      "+5511900001601",
    );
    await usuario.type(
      screen.getByLabelText("Nome da família"),
      "Família Teste Conversa",
    );
    await usuario.click(screen.getByRole("button", { name: "Cadastrar" }));

    await waitFor(() => {
      const familia = obterLoja().familias.find(
        (f) => f.nome === "Família Teste Conversa",
      );
      expect(familia).toBeTruthy();
      expect(
        obterLoja().conversas.find((c) => c.id === "c1812-sem-familia")
          ?.familiaId,
      ).toBe(familia!.id);
    });
  });
});
