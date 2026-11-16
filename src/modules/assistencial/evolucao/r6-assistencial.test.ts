// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "127.0.0.1:3000" }),
  cookies: async () => {
    throw new Error("cookies() não deveria ser chamado neste teste");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/sessao", () => {
  let atual: SessaoUsuario | null = null;
  return {
    obterSessao: async () => atual,
    exigirSessao: async () => {
      if (!atual) throw new Error("sem sessão no teste");
      return atual;
    },
    __definir: (s: SessaoUsuario | null) => {
      atual = s;
    },
  };
});

import type { SessaoUsuario } from "@/lib/auth/tipos";
import { reiniciarArmazenamentoMemoria } from "@/lib/armazenamento/memoria";
import { criarArmazenamentoAudio } from "@/lib/checklist/armazenamento-audio";
import { USUARIOS } from "@/lib/dados/demonstracao/fixtures";
import {
  criarAssistencialDemonstracao,
  obterLojaAssistencial,
  reiniciarLojaAssistencial,
} from "@/lib/dados/demonstracao/assistencial";
import { PROFISSIONAL_OUTRA } from "@/lib/dados/demonstracao/assistencial-fixtures";
import {
  obterLojaEvolucao,
  reiniciarLojaEvolucao,
} from "@/lib/dados/demonstracao/evolucao";
import { obterLoja } from "@/lib/dados/demonstracao/loja";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { obterAudiosDaFamiliaTela } from "@/modules/crm/ficha/dados";
import { audiosDoBanco, avisoDoBanco } from "@/lib/dados/supabase/evolucao";
import {
  contarEvolucoesProntasParaEnviar,
  fraseEvolucoesProntas,
  obterTelaDocumento,
} from "./dados";
import { estadoInicialEvolucao } from "./estado-acoes";
import {
  acaoAprovarEvolucaoFinal,
  acaoSalvarEvolucaoFinal,
  acaoTranscreverAudio,
} from "./final-acoes";
import { abrirPdfEvolucao } from "./pdf-rota";

/**
 * Revisão 2 da interface (10/11), frente assistencial, sobre o repositório de
 * demonstração (que repete a 0074): avisos da entrega e da aprovação (ação
 * 36), PDF só da versão aprovada (ação 37) e áudio do atendimento com a
 * transcrição desligada por parâmetro (ações 34 e 35). A prova do banco é o
 * supabase/tests/074_evolucao_avisos_audio.sql.
 */

const ORIGINAL = { ...process.env };
const AURORA = "00000000-0000-4000-8610-000000000001";
const TEXTO =
  "Puérpera evoluiu bem no período, com sinais vitais estáveis.\n\nAmamentação em livre demanda.";

async function entrar(nome: string) {
  const usuario = USUARIOS.find((u) => u.nome === nome)!;
  const modulo = (await import("@/lib/auth/sessao")) as unknown as {
    __definir: (s: SessaoUsuario | null) => void;
  };
  modulo.__definir({
    usuarioId: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    papeis: [...usuario.papeis],
    ativo: true,
    aal: "aal2",
    aalPossivel: "aal2",
  });
  return usuario;
}

function formulario(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [chave, valor] of Object.entries(campos)) f.set(chave, valor);
  return f;
}

async function puerperal() {
  const { evolucoes } = await obterRepositorios();
  const base = await evolucoes.base(AURORA);
  const r = base.relatorios.find((x) => x.tipo === "puerperal");
  return { base, detalhe: r ? await evolucoes.obter(r.id) : null };
}

/** A enfermeira salva (e entrega, se pedido) a evolução puerperal da Aurora. */
async function salvar(entregar: boolean) {
  const r = await acaoSalvarEvolucaoFinal(
    estadoInicialEvolucao,
    formulario({
      acompanhamentoId: AURORA,
      documento: "puerperal",
      texto: TEXTO,
      ...(entregar ? { entregar: "1" } : {}),
    }),
  );
  expect(r.erro).toBeUndefined();
  return (await puerperal()).detalhe!;
}

const buscar = vi.fn<typeof fetch>();

beforeEach(async () => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  delete process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_MODELO_TRANSCRICAO;
  reiniciarLojaEvolucao();
  reiniciarArmazenamentoMemoria();
  buscar.mockReset();
  vi.stubGlobal("fetch", buscar);
  await entrar("Perfil Teste Enfermeira");
});

afterEach(() => {
  process.env = { ...ORIGINAL };
  vi.unstubAllGlobals();
});

describe("ação 36: avisos da entrega e da aprovação", () => {
  it("a entrega avisa a coordenação no app, no aparelho e no WhatsApp interno, com o texto cadastrado e sem nome de paciente", async () => {
    await salvar(true);
    const loja = obterLojaEvolucao();
    const { base } = await puerperal();
    expect(loja.notificacoes).toHaveLength(1);
    const aviso = loja.notificacoes[0]!;
    expect(aviso.papel).toBe("coordenacao");
    expect(aviso.titulo).toBe(loja.textosAvisos.coordenacao_evolucao_entregue);
    expect(aviso.canais).toEqual(["app", "push", "whatsapp_interno"]);
    expect(aviso.link).toBe("/evolucoes");
    for (const nome of [base.familiaNome, base.paciente?.nome]) {
      if (nome) expect(aviso.titulo).not.toContain(nome);
    }
    expect(aviso.titulo).not.toMatch(/[–—]/);
  });

  it("a aprovação avisa a enfermeira do documento, no app e no aparelho, de que já pode enviar ao médico", async () => {
    const enfermeira = await entrar("Perfil Teste Enfermeira");
    expect(await contarEvolucoesProntasParaEnviar()).toBe(0);
    const doc = await salvar(true);
    await entrar("Perfil Teste Coordenacao");
    const r = await acaoAprovarEvolucaoFinal(doc.id, doc.versao);
    expect(r.erro).toBeUndefined();
    // Na demonstração nenhum canal de fora sai: a tela não diz que avisou.
    expect(r.sucesso).not.toMatch(/foi avisada/);
    expect(r.sucesso).toMatch(/aprovado na lista da enfermeira/);
    expect(r.sucesso).toMatch(/Se tiver pressa, avise a enfermeira/);

    // O alerta de retorno dentro do app: a tela inicial da enfermeira conta o
    // que foi aprovado e espera o envio, com ou sem aviso no aparelho.
    await entrar("Perfil Teste Enfermeira");
    expect(await contarEvolucoesProntasParaEnviar()).toBe(1);
    expect(fraseEvolucoesProntas(1)).toMatch(/aprovou 1 evolução/);
    expect(fraseEvolucoesProntas(0)).toBeNull();
    // Depois que ela compartilha, o documento vira enviado e o alerta some.
    await (
      await obterRepositorios()
    ).evolucoes.compartilhar(doc.id, `evolucoes/${doc.id}.pdf`);
    expect(await contarEvolucoesProntasParaEnviar()).toBe(0);

    const loja = obterLojaEvolucao();
    const aviso = loja.notificacoes.at(-1)!;
    expect(aviso.usuarioId).toBe(enfermeira.id);
    expect(aviso.papel).toBeNull();
    expect(aviso.titulo).toBe(loja.textosAvisos.enfermeira_evolucao_aprovada);
    expect(aviso.canais).toEqual(["app", "push"]);
    expect(aviso.link).toBe("/minhas-evolucoes");
    // Aviso interno nunca sai da demonstração para fora.
    expect(buscar).not.toHaveBeenCalled();
  });

  it("sem texto cadastrado, a entrega cai no aviso de sempre e a aprovação vale sem aviso", async () => {
    const loja = obterLojaEvolucao();
    loja.textosAvisos.coordenacao_evolucao_entregue = " ";
    loja.textosAvisos.enfermeira_evolucao_aprovada = "";
    const doc = await salvar(true);
    expect(loja.notificacoes).toHaveLength(1);
    expect(loja.notificacoes[0]!.canais).toBeUndefined();

    await entrar("Perfil Teste Coordenacao");
    expect(
      (await acaoAprovarEvolucaoFinal(doc.id, doc.versao)).erro,
    ).toBeUndefined();
    expect((await puerperal()).detalhe?.status).toBe("aprovado");
    expect(loja.notificacoes).toHaveLength(1);
  });

  it("o aviso que o banco devolve vira o pedido de despacho, e resposta sem aviso vira nulo", () => {
    expect(avisoDoBanco({ id: "x", status: "em_revisao" })).toBeNull();
    expect(
      avisoDoBanco({
        id: "x",
        status: "aprovado",
        aviso: {
          titulo: "A evolução foi aprovada.",
          link: "/minhas-evolucoes",
          canais: ["app", "push", "sinal_de_fumaca"],
          usuario_id: "00000000-0000-4000-8001-000000000006",
        },
      }),
    ).toEqual({
      titulo: "A evolução foi aprovada.",
      link: "/minhas-evolucoes",
      canais: ["app", "push"],
      usuarioId: "00000000-0000-4000-8001-000000000006",
    });
  });
});

describe("ação 37: PDF só da versão aprovada", () => {
  // O gerador de PDF carrega o próprio motor pelo fetch de verdade.
  beforeEach(() => vi.unstubAllGlobals());

  it("rascunho e documento em revisão não viram PDF, nem como prévia; aprovado, sim", async () => {
    let doc = await salvar(false);
    expect(doc.status).toBe("rascunho");
    for (const previa of [true, false]) {
      const r = await abrirPdfEvolucao(AURORA, "puerperal", previa);
      expect(r.status).toBe(409);
      expect(await r.text()).toMatch(/depois que a coordenação aprova/);
    }

    doc = await salvar(true);
    expect(doc.status).toBe("em_revisao");
    expect((await abrirPdfEvolucao(AURORA, "puerperal", true)).status).toBe(
      409,
    );
    expect((await abrirPdfEvolucao(AURORA, "puerperal", false)).status).toBe(
      409,
    );

    await entrar("Perfil Teste Coordenacao");
    await acaoAprovarEvolucaoFinal(doc.id, doc.versao);
    const pdf = await abrirPdfEvolucao(AURORA, "puerperal", false);
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("Content-Type")).toBe("application/pdf");
    expect(pdf.headers.get("Content-Disposition")).toContain(`${doc.id}.pdf`);
    expect(pdf.headers.get("Cache-Control")).toContain("no-store");
    const bytes = new Uint8Array(await pdf.arrayBuffer());
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe("%PDF-");
  }, 60_000);

  it("o caminho do PDF arquivado também é recusado antes da aprovação", async () => {
    const doc = await salvar(true);
    obterLojaEvolucao().relatorios.find((r) => r.id === doc.id)!.pdfPath =
      `evolucoes/${doc.id}.pdf`;
    const { evolucoes } = await obterRepositorios();
    await expect(evolucoes.caminhoPdf(doc.id)).rejects.toThrow(
      /evolucao:nao_aprovada/,
    );
  });
});

describe("ações 34 e 35: áudio do atendimento e transcrição desligada", () => {
  it("coordenação e diretoria veem os áudios das visitas pela evolução, por dia, e ouvem por URL curta", async () => {
    for (const perfil of [
      "Perfil Teste Coordenacao",
      "Perfil Teste Diretoria",
    ]) {
      await entrar(perfil);
      const tela = await obterTelaDocumento(AURORA, "puerperal");
      if (tela.situacao !== "ok") throw new Error(tela.situacao);
      expect(tela.audios?.transcricaoAtiva).toBe(false);
      // 1 e 2 da evolução; 3 é o áudio de exemplo do atendimento em curso
      // (AUDIOS_DEMO, loja da ficha da visita), casado pelo nome da família.
      expect(tela.audios?.audios.map((a) => a.diaNumero)).toEqual([1, 2, 3]);
      expect(tela.audios?.audios.every((a) => a.transcricao === null)).toBe(
        true,
      );

      const audio = tela.audios!.audios[0]!;
      const { assistencial } = await obterRepositorios();
      const { arquivoPath } = await assistencial.audioParaOuvir(audio.id);
      // O caminho leva só ids: é o que a rota de ouvir confere.
      expect(arquivoPath.startsWith(`visitas/${audio.visitaId}/`)).toBe(true);
      const url = await (
        await criarArmazenamentoAudio()
      ).urlAssinada(arquivoPath, 60);
      expect(url.startsWith("data:audio/wav;base64,")).toBe(true);
    }
  });

  it("o áudio que a enfermeira grava na ficha da visita aparece na evolução da mesma família", async () => {
    reiniciarLojaAssistencial();
    await entrar("Perfil Teste Enfermeira");
    // Visita de hoje da Família Teste Aurora na loja da ficha (dia 4 de 6).
    const visita = obterLojaAssistencial().visitas.find(
      (v) => v.diaNumero === 4 && v.estado === "iniciada",
    )!;
    const caminho = `visitas/${visita.id}/${crypto.randomUUID()}.webm`;
    const armazenamento = await criarArmazenamentoAudio();
    await armazenamento.guardar(caminho, new Uint8Array([9, 9]), "audio/webm");
    const { assistencial } = await obterRepositorios();
    const { id } = await assistencial.registrarAudio(visita.id, caminho, 30);

    await entrar("Perfil Teste Coordenacao");
    const { audios } = await (
      await obterRepositorios()
    ).evolucoes.audios(AURORA);
    expect(audios.map((a) => a.diaNumero)).toEqual([1, 2, 3, 4]);
    const gravado = audios.find((a) => a.id === id)!;
    expect(gravado.visitaId).toBe(visita.id);
    const ouvir = await (
      await obterRepositorios()
    ).assistencial.audioParaOuvir(id);
    expect(ouvir.arquivoPath).toBe(caminho);
    expect(await armazenamento.urlAssinada(caminho, 60)).toMatch(
      /^data:audio\/webm;base64,/,
    );
    // Outra família não recebe o áudio.
    const outra = obterLojaEvolucao().acompanhamentos.find(
      (a) => a.familiaNome !== "Família Teste Aurora",
    )!;
    const daOutra = await (
      await obterRepositorios()
    ).evolucoes.audios(outra.id);
    expect(daOutra.audios.some((a) => a.id === id)).toBe(false);
    reiniciarLojaAssistencial();
  });

  it("o áudio de exemplo segue o acesso à família: outra enfermeira não ouve", async () => {
    const exemplo = obterLojaEvolucao().audios[0]!;
    const outra = criarAssistencialDemonstracao({
      usuarioId: PROFISSIONAL_OUTRA.usuarioId,
      papeis: ["enfermeira"],
      aal: "aal2",
    });
    await expect(outra.audioParaOuvir(exemplo.id)).rejects.toThrow(
      /visita_de_outra_profissional/,
    );
  });

  it("recusa do banco na transcrição vira frase própria", async () => {
    obterLojaEvolucao().transcricaoAudioAtiva = true;
    process.env.OPENAI_API_KEY = "chave-de-teste";
    process.env.OPENAI_MODELO_TRANSCRICAO = "modelo-de-teste";
    const audio = obterLojaEvolucao().audios[0]!;
    audio.status = "transcrito";
    await entrar("Perfil Teste Coordenacao");
    expect((await acaoTranscreverAudio(audio.id)).erro).toMatch(
      /já foi transcrito/,
    );
    expect(buscar).not.toHaveBeenCalled();
  });

  it("R6b: a ficha do cliente lista os áudios da família, o concluído e o em curso", async () => {
    reiniciarLojaAssistencial();
    await entrar("Perfil Teste Enfermeira");
    const visita = obterLojaAssistencial().visitas.find(
      (v) => v.diaNumero === 4 && v.estado === "iniciada",
    )!;
    const caminho = `visitas/${visita.id}/${crypto.randomUUID()}.webm`;
    await (
      await criarArmazenamentoAudio()
    ).guardar(caminho, new Uint8Array([9, 9]), "audio/webm");
    const { assistencial } = await obterRepositorios();
    const { id } = await assistencial.registrarAudio(visita.id, caminho, 30);

    const aurora = obterLoja().familias.find(
      (f) => f.nome === "Família Teste Aurora",
    )!;
    const bruma = obterLoja().familias.find(
      (f) => f.nome === "Família Teste Bruma",
    )!;
    for (const perfil of [
      "Perfil Teste Coordenacao",
      "Perfil Teste Diretoria",
    ]) {
      await entrar(perfil);
      const { evolucoes } = await obterRepositorios();
      const lista = await evolucoes.audiosDaFamilia(aurora.id);
      expect(lista.transcricaoAtiva).toBe(false);
      expect(lista.audios.map((a) => a.diaNumero)).toEqual([1, 2, 3, 4]);
      expect(lista.audios.map((a) => a.emCurso)).toEqual([
        false,
        false,
        true,
        true,
      ]);
      expect(lista.audios.find((a) => a.id === id)?.visitaId).toBe(visita.id);
      expect(lista.audios.every((a) => a.transcricao === null)).toBe(true);
      // Sem áudio gravado: lista vazia, não erro.
      expect((await evolucoes.audiosDaFamilia(bruma.id)).audios).toEqual([]);
      await expect(
        evolucoes.audiosDaFamilia("00000000-0000-4000-8000-00000000dead"),
      ).rejects.toThrow(/audio:familia_inexistente/);
    }
    reiniciarLojaAssistencial();
  });

  it("R6b: só coordenação e diretoria listam os áudios pela ficha; a enfermeira segue pela evolução", async () => {
    const aurora = obterLoja().familias.find(
      (f) => f.nome === "Família Teste Aurora",
    )!;
    for (const perfil of [
      "Perfil Teste Enfermeira",
      "Perfil Teste Comercial",
      "Perfil Teste Financeiro",
    ]) {
      await entrar(perfil);
      const { evolucoes } = await obterRepositorios();
      await expect(evolucoes.audiosDaFamilia(aurora.id)).rejects.toThrow();
    }
  });

  it("R6b: a ficha só abre a leitura dos áudios na aba, e a tela diz quando a leitura falha", async () => {
    const aurora = obterLoja().familias.find(
      (f) => f.nome === "Família Teste Aurora",
    )!;
    await entrar("Perfil Teste Coordenacao");
    expect(
      (await obterAudiosDaFamiliaTela(aurora.id))?.audios.length,
    ).toBeGreaterThan(0);
    await entrar("Perfil Teste Comercial");
    expect(await obterAudiosDaFamiliaTela(aurora.id)).toBeNull();
  });

  it("quem não é da assistência não lista os áudios", async () => {
    await entrar("Perfil Teste Comercial");
    const { evolucoes } = await obterRepositorios();
    await expect(evolucoes.audios(AURORA)).rejects.toThrow();
  });

  it("com o parâmetro desligado nada sai para o provedor, mesmo com a chave configurada", async () => {
    process.env.OPENAI_API_KEY = "chave-de-teste";
    process.env.OPENAI_MODELO_TRANSCRICAO = "modelo-de-teste";
    await entrar("Perfil Teste Coordenacao");
    const audio = obterLojaEvolucao().audios[0]!;
    const r = await acaoTranscreverAudio(audio.id);
    expect(r.erro).toMatch(/transcrição está desligada/);
    expect(buscar).not.toHaveBeenCalled();
    expect(audio.status).toBe("pendente");
    expect(audio.transcricao).toBeNull();
  });

  it("sem a chave do provedor nada sai e o áudio nem é marcado", async () => {
    obterLojaEvolucao().transcricaoAudioAtiva = true;
    await entrar("Perfil Teste Coordenacao");
    const audio = obterLojaEvolucao().audios[0]!;
    const r = await acaoTranscreverAudio(audio.id);
    expect(r.erro).toMatch(/ainda não foi configurado/);
    expect(buscar).not.toHaveBeenCalled();
    expect(audio.status).toBe("pendente");
  });

  it("só a coordenação pede a transcrição", async () => {
    obterLojaEvolucao().transcricaoAudioAtiva = true;
    process.env.OPENAI_API_KEY = "chave-de-teste";
    process.env.OPENAI_MODELO_TRANSCRICAO = "modelo-de-teste";
    const audio = obterLojaEvolucao().audios[0]!;
    for (const perfil of [
      "Perfil Teste Enfermeira",
      "Perfil Teste Diretoria",
    ]) {
      await entrar(perfil);
      expect((await acaoTranscreverAudio(audio.id)).erro).toMatch(
        /Só a coordenação/,
      );
    }
    expect(buscar).not.toHaveBeenCalled();
  });

  it("ligado e configurado, transcreve, guarda o texto e mostra na lista; o provedor não recebe caminho nem nome", async () => {
    const loja = obterLojaEvolucao();
    loja.transcricaoAudioAtiva = true;
    process.env.OPENAI_API_KEY = "chave-de-teste";
    process.env.OPENAI_MODELO_TRANSCRICAO = "modelo-de-teste";
    const audio = loja.audios[0]!;
    await (
      await criarArmazenamentoAudio()
    ).guardar(audio.arquivoPath, new Uint8Array([1, 2, 3]), "audio/webm");
    buscar.mockResolvedValue(
      new Response(JSON.stringify({ text: " Dia tranquilo, família bem. " }), {
        status: 200,
      }),
    );

    await entrar("Perfil Teste Coordenacao");
    const r = await acaoTranscreverAudio(audio.id);
    expect(r.erro).toBeUndefined();
    expect(buscar).toHaveBeenCalledTimes(1);
    const [url, pedido] = buscar.mock.calls[0]!;
    expect(String(url)).toBe("https://api.openai.com/v1/audio/transcriptions");
    const corpo = pedido!.body as FormData;
    expect(corpo.get("model")).toBe("modelo-de-teste");
    expect((corpo.get("file") as File).name).toBe("audio");
    expect(JSON.stringify([...corpo.keys()])).not.toContain("visitas/");

    expect(audio.status).toBe("transcrito");
    const { evolucoes } = await obterRepositorios();
    const lista = await evolucoes.audios(AURORA);
    expect(lista.audios[0]!.transcricao).toBe("Dia tranquilo, família bem.");

    // Desligou de novo: o texto guardado deixa de aparecer.
    loja.transcricaoAudioAtiva = false;
    expect((await evolucoes.audios(AURORA)).audios[0]!.transcricao).toBeNull();
  });

  it("falha do provedor deixa o áudio em erro, para tentar de novo, e arquivo ausente não chama o provedor", async () => {
    const loja = obterLojaEvolucao();
    loja.transcricaoAudioAtiva = true;
    process.env.OPENAI_API_KEY = "chave-de-teste";
    process.env.OPENAI_MODELO_TRANSCRICAO = "modelo-de-teste";
    await entrar("Perfil Teste Coordenacao");

    const semArquivo = loja.audios[1]!;
    expect((await acaoTranscreverAudio(semArquivo.id)).erro).toMatch(
      /não foi encontrado/,
    );
    expect(buscar).not.toHaveBeenCalled();
    expect(semArquivo.status).toBe("erro");

    const audio = loja.audios[0]!;
    await (
      await criarArmazenamentoAudio()
    ).guardar(audio.arquivoPath, new Uint8Array([1]), "audio/webm");
    buscar.mockResolvedValue(new Response("falhou", { status: 500 }));
    expect((await acaoTranscreverAudio(audio.id)).erro).toMatch(
      /não saiu agora/,
    );
    expect(audio.status).toBe("erro");
    expect(audio.transcricao).toBeNull();
  });

  it("a lista do banco vira os áudios da tela", () => {
    expect(
      audiosDoBanco({
        transcricao_ativa: false,
        url_assinada_segundos: 60,
        audios: [
          {
            id: "a1",
            visita_id: "v1",
            dia_numero: 2,
            data: "2026-11-03",
            duracao_seg: 75,
            status: "pendente",
            criado_em: "2026-11-03T15:00:00Z",
            em_curso: true,
            transcricao: null,
          },
        ],
      }),
    ).toEqual({
      transcricaoAtiva: false,
      urlAssinadaSegundos: 60,
      audios: [
        {
          id: "a1",
          visitaId: "v1",
          diaNumero: 2,
          data: "2026-11-03",
          duracaoSeg: 75,
          status: "pendente",
          criadoEm: "2026-11-03T15:00:00Z",
          emCurso: true,
          transcricao: null,
        },
      ],
    });
  });
});
