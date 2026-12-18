// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { Papel } from "@/lib/auth/papeis";
import { ErroRepositorio } from "../erros";
import { criarRepositoriosDemonstracao } from "./index";
import { USUARIOS } from "./fixtures";
import {
  avisosDaOperacaoDemo,
  obterLojaOperacao,
  reiniciarLojaOperacao,
} from "./operacao";
import { PARAMETROS_OPERACAO, SUL_1, SUL_2, SUL_3 } from "./operacao-fixtures";
import { reiniciarLojaEquipe } from "./equipe";
import { ID_PROFISSIONAL_SUL_1 } from "./equipe-fixtures";

/**
 * Operação na demonstração (P35 e P36): as mesmas regras de
 * 0021_prenatal_nascimento.sql que o pgTAP prova no banco
 * (supabase/tests/021_prenatal_nascimento.sql), aqui na loja em memória que
 * as telas e o e2e usam.
 */

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

function repos(papel: Papel, aal: "aal1" | "aal2" = "aal2") {
  const u = USUARIOS.find((x) => x.papeis.includes(papel));
  if (!u) throw new Error(papel);
  return criarRepositoriosDemonstracao({
    usuarioId: u.id,
    papeis: [...u.papeis],
    aal,
  });
}

function diaBrasilia(somar = 0): string {
  const hoje = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  const base = new Date(`${hoje}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + somar);
  return base.toISOString().slice(0, 10);
}

async function idDaFamilia(nome: string): Promise<string> {
  const { operacao } = repos("coordenacao");
  const consultas = await operacao.listarConsultas();
  const achada = consultas.find((c) => c.nomeFamilia === `Família Teste ${nome}`);
  if (achada) return achada.familiaId;
  const radar = await operacao.radar(null);
  const noRadar =
    radar.familias.find((f) => f.nomeFamilia === `Família Teste ${nome}`) ??
    radar.nasceram.find((f) => f.nomeFamilia === `Família Teste ${nome}`);
  if (!noRadar) throw new Error(nome);
  return noRadar.familiaId;
}

async function recusaCom(promessa: Promise<unknown>, codigo: string) {
  const erro = await promessa.then(
    () => null,
    (e: unknown) => e,
  );
  expect(erro).toBeInstanceOf(ErroRepositorio);
  expect((erro as ErroRepositorio).message).toContain(`operacao:${codigo}`);
}

beforeEach(() => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLojaOperacao();
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

describe("consulta pré-natal e entrevista (P35)", () => {
  it("a entrevista nova nasce vazia e o repositório não tem como duplicar outra", async () => {
    const { operacao } = repos("coordenacao");
    expect(
      Object.keys(operacao).some((k) => /duplic|copiar|clonar/i.test(k)),
    ).toBe(false);

    const begonia = await operacao.abrirEntrevista(
      await idDaFamilia("Begônia"),
    );
    expect(begonia.respostas.blocos).toEqual({});
    expect(begonia.consulta.progresso).toBeNull();
    expect(begonia.definicao.blocos.length).toBeGreaterThan(0);

    // A Jasmim já tem respostas; as dela não vazam para a Begônia.
    const jasmim = await operacao.abrirEntrevista(await idDaFamilia("Jasmim"));
    expect(JSON.stringify(jasmim.respostas)).toContain("Helena Teste");
    expect(JSON.stringify(begonia.respostas)).not.toContain("Helena Teste");
  });

  it("guarda a etapa e o campo onde parou, e reabre no mesmo lugar", async () => {
    const { operacao } = repos("coordenacao");
    const familiaId = await idDaFamilia("Begônia");
    const aberta = await operacao.abrirEntrevista(familiaId);
    const r = await operacao.salvarCampo({
      consultaId: aberta.consulta.id,
      bloco: "D",
      campo: "intercorrencias_gestacao_atual",
      valor: "Nenhuma",
      versaoBase: aberta.consulta.versao,
      progresso: { etapa: 4, campo: "D.intercorrencias_gestacao_atual" },
    });
    expect(r).toMatchObject({ ok: true, conflito: false, repetido: false });

    const reaberta = await operacao.abrirEntrevista(familiaId);
    expect(reaberta.consulta.progresso).toMatchObject({
      etapa: 4,
      campo: "D.intercorrencias_gestacao_atual",
    });
    expect(reaberta.respostas.blocos.D).toEqual({
      intercorrencias_gestacao_atual: "Nenhuma",
    });
    const lista = await operacao.listarConsultas();
    expect(lista.find((c) => c.familiaId === familiaId)?.etapa).toBe(4);
  });

  it("conflito de versão devolve o valor que estava lá; o mesmo item enviado duas vezes não duplica", async () => {
    const { operacao } = repos("coordenacao");
    const aberta = await operacao.abrirEntrevista(await idDaFamilia("Begônia"));
    const base = aberta.consulta.versao;
    const primeiro = await operacao.salvarCampo({
      consultaId: aberta.consulta.id,
      bloco: "C",
      campo: "nome_da_gestante",
      valor: "Ana Teste",
      versaoBase: base,
      itemId: "item-1",
    });
    expect(primeiro.ok).toBe(true);

    // Reenvio do mesmo item da fila: repetido, sem mudar a versão.
    const repetido = await operacao.salvarCampo({
      consultaId: aberta.consulta.id,
      bloco: "C",
      campo: "nome_da_gestante",
      valor: "Ana Teste",
      versaoBase: base,
      itemId: "item-1",
    });
    expect(repetido).toMatchObject({ ok: true, repetido: true });
    expect(repetido.versao).toBe(primeiro.versao);

    // Outro aparelho, com a versão antiga, mexendo no mesmo campo.
    const conflito = await operacao.salvarCampo({
      consultaId: aberta.consulta.id,
      bloco: "C",
      campo: "nome_da_gestante",
      valor: "Outra Teste",
      versaoBase: base,
      itemId: "item-2",
    });
    expect(conflito.conflito).toBe(true);
    expect(conflito.ok).toBe(false);
    expect(conflito.original).toBe("Ana Teste");
  });

  it("campo automático e campo que não existe são recusados", async () => {
    const { operacao } = repos("coordenacao");
    const aberta = await operacao.abrirEntrevista(await idDaFamilia("Begônia"));
    const pedido = {
      consultaId: aberta.consulta.id,
      valor: "x",
      versaoBase: aberta.consulta.versao,
    };
    await recusaCom(
      operacao.salvarCampo({
        ...pedido,
        bloco: "B",
        campo: "idade_gestacional_atual",
      }),
      "campo_automatico",
    );
    await recusaCom(
      operacao.salvarCampo({
        ...pedido,
        bloco: "B",
        campo: "campo_que_nao_existe",
      }),
      "campo_inexistente",
    );
  });

  it("depois de concluída, resposta nova exige motivo", async () => {
    const { operacao } = repos("coordenacao");
    const familiaId = await idDaFamilia("Girassol"); // já realizada no seed
    const aberta = await operacao.abrirEntrevista(familiaId);
    await recusaCom(
      operacao.salvarCampo({
        consultaId: aberta.consulta.id,
        bloco: "C",
        campo: "nome_da_gestante",
        valor: "Bia Teste",
        versaoBase: aberta.consulta.versao,
      }),
      "motivo_obrigatorio",
    );
    await recusaCom(
      operacao.concluirEntrevista(aberta.consulta.id),
      "consulta_ja_realizada",
    );
  });

  it("[v4.8] concluir a entrevista sem titular leva o P2 a aguardando nascimento", async () => {
    const { operacao } = repos("coordenacao");
    const aberta = await operacao.abrirEntrevista(await idDaFamilia("Begônia"));
    const r = await operacao.concluirEntrevista(aberta.consulta.id);
    expect(r.estagioP2).toBe("aguardando_nascimento");
  });

  it("o aviso das 34 semanas é só da coordenação; o comercial vê apenas o estado", async () => {
    const coord = repos("coordenacao").operacao;
    const lista = await coord.listarConsultas();
    const antúrio = lista.find((c) => c.nomeFamilia === "Família Teste Antúrio");
    const begonia = lista.find((c) => c.nomeFamilia === "Família Teste Begônia");
    expect(antúrio?.chegouAlerta).toBe(true);
    expect(antúrio?.igSemanas).toBeGreaterThanOrEqual(
      PARAMETROS_OPERACAO.prenatal_semanas_alerta,
    );
    expect(begonia?.chegouAlerta).toBe(false);

    const comercial = repos("comercial", "aal1").operacao;
    await expect(comercial.listarConsultas()).rejects.toMatchObject({
      codigo: "sem_permissao",
    });
    await expect(
      comercial.abrirEntrevista(antúrio!.familiaId),
    ).rejects.toMatchObject({
      codigo: "sem_permissao",
    });
    const estado = await comercial.estadoPrenatal(antúrio!.familiaId);
    expect(estado).toMatchObject({
      existe: true,
      status: "pendente",
      emAndamento: false,
    });
    expect(Object.keys(estado)).not.toContain("respostas");
  });

  it("marcar a consulta leva o P2 adiante e conclui a tarefa de agendar", async () => {
    const { operacao } = repos("coordenacao");
    const familiaId = await idDaFamilia("Begônia");
    await recusaCom(
      operacao.agendarConsulta({
        familiaId,
        agendadaPara: new Date(Date.now() - 3_600_000).toISOString(),
      }),
      "data_no_passado",
    );
    await operacao.agendarConsulta({
      familiaId,
      agendadaPara: new Date(Date.now() + 86_400_000).toISOString(),
    });
    const loja = obterLojaOperacao();
    const f = loja.familias.find((x) => x.id === familiaId)!;
    expect(f.estagioP2).toBe("consulta_prenatal_agendada");
    expect(
      loja.tarefas.filter(
        (t) =>
          t.familiaId === familiaId &&
          t.tipo === "agendar_prenatal" &&
          t.status === "aberta",
      ),
    ).toHaveLength(0);
  });

  it("consulta que não aconteceu: recusa a futura; a passada vira não realizada e abre uma pendente", async () => {
    const { operacao } = repos("coordenacao");
    const familiaId = await idDaFamilia("Begônia");
    await operacao.agendarConsulta({
      familiaId,
      agendadaPara: new Date(Date.now() + 86_400_000).toISOString(),
    });
    const loja = obterLojaOperacao();
    const antiga = loja.consultas.find(
      (c) => c.familiaId === familiaId && c.status === "agendada",
    )!;
    await recusaCom(
      operacao.marcarConsultaNaoRealizada(antiga.id),
      "consulta_ainda_nao_passou",
    );
    antiga.agendadaPara = new Date(Date.now() - 3_600_000).toISOString();
    await operacao.marcarConsultaNaoRealizada(antiga.id);
    const doFamilia = loja.consultas.filter((c) => c.familiaId === familiaId);
    expect(antiga.status).toBe("nao_realizada");
    expect(doFamilia.filter((c) => c.status === "pendente")).toHaveLength(1);
  });
});

// [v4.8] D-25 e O-21: a oferta com aceite, o backup e a designação antes do
// parto ficaram guardados atrás de dois parâmetros (0073). Este bloco prova
// que o fluxo antigo continua inteiro quando eles são virados; a regra nova,
// com os padrões, está no bloco "designação depois do nascimento".
describe("designação (P36), fluxo antigo com os parâmetros de reversão", () => {
  beforeEach(() => {
    PARAMETROS_OPERACAO.designacao_oferta_app_ativa = true;
    PARAMETROS_OPERACAO.designacao_exige_nascimento = false;
  });
  afterEach(() => {
    PARAMETROS_OPERACAO.designacao_oferta_app_ativa = false;
    PARAMETROS_OPERACAO.designacao_exige_nascimento = true;
  });

  it("a recusa da titular aciona o backup e avisa a coordenação", async () => {
    const enfermeira = repos("enfermeira", "aal2").operacao;
    const ofertas = await enfermeira.minhasOfertas();
    const girassol = ofertas.find(
      (o) => o.familia === "Família Teste Girassol",
    );
    expect(girassol).toMatchObject({ papel: "titular" });

    await recusaCom(
      enfermeira.responder(girassol!.designacaoId, false, ""),
      "motivo_obrigatorio",
    );
    const r = await enfermeira.responder(
      girassol!.designacaoId,
      false,
      "Folga nessas datas",
    );
    expect(r).toMatchObject({
      ok: true,
      aceita: false,
      desfecho: "backup_assumiu",
    });

    const coord = repos("coordenacao").operacao;
    const aloc = await coord.alocacao(await idDaFamilia("Girassol"));
    const titular = aloc.designacoes.find(
      (d) => d.papel === "titular" && d.status === "aceita",
    );
    expect(titular?.profissionalId).toBe(SUL_3);
    expect(
      aloc.designacoes.find((d) => d.status === "recusada")?.motivoRecusa,
    ).toBe("Folga nessas datas");
    expect(aloc.tarefas.some((t) => t.tipo === "designar_profissional")).toBe(
      true,
    );
    expect(
      avisosDaOperacaoDemo().some(
        (a) =>
          a.papel === "coordenacao" &&
          a.titulo === "A titular recusou a oferta",
      ),
    ).toBe(true);
    // Uma oferta respondida não volta para a lista.
    expect(
      (await enfermeira.minhasOfertas()).some(
        (o) => o.familia === "Família Teste Girassol",
      ),
    ).toBe(false);
  });

  it("sem backup, a recusa devolve a família à coordenação com tarefa de prioridade alta", async () => {
    const coord = repos("coordenacao").operacao;
    const familiaId = await idDaFamilia("Camélia");
    await coord.oferecer({
      familiaId,
      profissionalId: SUL_2,
      papel: "titular",
    });
    const enfermeira = repos("enfermeira", "aal2").operacao;
    const oferta = (await enfermeira.minhasOfertas()).find(
      (o) => o.familia === "Família Teste Camélia",
    );
    expect(oferta?.prazoRespostaEm).not.toBeNull();
    const r = await enfermeira.responder(
      oferta!.designacaoId,
      false,
      "Fica longe de mim",
    );
    expect(r.desfecho).toBe("sem_backup");
    const tarefa = obterLojaOperacao().tarefas.find(
      (t) =>
        t.familiaId === familiaId &&
        t.tipo === "designar_profissional" &&
        t.status === "aberta",
    );
    expect(tarefa).toMatchObject({
      titulo: "Oferecer a outra enfermeira",
      prioridade: "alta",
    });
  });

  it("aceitar a oferta da titular (com backup aceito) leva o P2 a aguardando nascimento", async () => {
    const coord = repos("coordenacao").operacao;
    const familiaId = await idDaFamilia("Girassol");
    const enfermeira = repos("enfermeira", "aal2").operacao;
    const oferta = (await enfermeira.minhasOfertas()).find(
      (o) => o.familia === "Família Teste Girassol",
    );
    const r = await enfermeira.responder(oferta!.designacaoId, true, null);
    expect(r).toMatchObject({ ok: true, aceita: true });
    const aloc = await coord.alocacao(familiaId);
    expect(aloc.familia.estagioP2).toBe("aguardando_nascimento");
  });

  it("papel ocupado, mesma enfermeira nos dois papéis e atribuição direta com motivo", async () => {
    const coord = repos("coordenacao").operacao;
    const familiaId = await idDaFamilia("Lírio");
    await coord.oferecer({
      familiaId,
      profissionalId: SUL_1,
      papel: "titular",
    });
    await recusaCom(
      coord.oferecer({ familiaId, profissionalId: SUL_3, papel: "titular" }),
      "papel_ocupado",
    );
    await recusaCom(
      coord.oferecer({ familiaId, profissionalId: SUL_1, papel: "backup" }),
      "mesma_profissional",
    );
    // [v4.8] só a troca de fato pede motivo: a oferta que ficou pendente sai
    // sem motivo quando a coordenação registra a designação.
    await coord.atribuir({
      familiaId,
      profissionalId: SUL_1,
      papel: "titular",
      motivo: "  ",
    });
    expect(
      (await coord.alocacao(familiaId)).designacoes.find(
        (d) => d.papel === "titular" && d.status === "aceita",
      ),
    ).toMatchObject({ profissionalId: SUL_1, direta: true });
    await coord.atribuir({
      familiaId,
      profissionalId: SUL_3,
      papel: "backup",
      motivo: "Urgência da semana",
    });
    const aloc = await coord.alocacao(familiaId);
    const backup = aloc.designacoes.find(
      (d) => d.papel === "backup" && d.status === "aceita",
    );
    expect(backup).toMatchObject({ profissionalId: SUL_3, direta: true });
  });

  it("enfermeira só responde a própria oferta; coordenação não responde por ela", async () => {
    const coord = repos("coordenacao").operacao;
    const enfermeira = repos("enfermeira", "aal2").operacao;
    const oferta = (await enfermeira.minhasOfertas())[0]!;
    await expect(
      coord.responder(oferta.designacaoId, true, null),
    ).rejects.toMatchObject({
      codigo: "sem_permissao",
    });
    await expect(coord.minhasOfertas()).rejects.toMatchObject({
      codigo: "sem_permissao",
    });
    await expect(enfermeira.radar(null)).rejects.toMatchObject({
      codigo: "sem_permissao",
    });
  });
});

// PRD 6.5 [v4.8], D-25 (reunião de 10/11): designação só com o nascimento
// registrado, combinada fora do sistema, sem oferta pelo app; troca no meio
// do atendimento pela mesma função. As mesmas regras da 0073 no banco.
describe("designação depois do nascimento (D-25)", () => {
  it("antes do nascimento a designação é recusada, e a oferta pelo app está desligada", async () => {
    const coord = repos("coordenacao").operacao;
    const familiaId = await idDaFamilia("Lírio");
    await recusaCom(
      coord.atribuir({
        familiaId,
        profissionalId: SUL_1,
        papel: "titular",
        motivo: null,
      }),
      "sem_nascimento",
    );
    await recusaCom(
      coord.oferecer({ familiaId, profissionalId: SUL_1, papel: "titular" }),
      "oferta_desligada",
    );
    const aloc = await coord.alocacao(familiaId);
    expect(aloc.ofertaAppAtiva).toBe(false);
    expect(aloc.designacoes).toHaveLength(0);
  });

  it("a consulta pré-natal concluída não abre mais a tarefa de designar", async () => {
    const coord = repos("coordenacao").operacao;
    const familiaId = await idDaFamilia("Lírio");
    const aloc = await coord.alocacao(familiaId);
    expect(aloc.tarefas.map((t) => t.tipo)).not.toContain(
      "designar_profissional",
    );
  });

  it("com o bebê nascido, o registro entra sem motivo, nasce aceito e fecha a tarefa", async () => {
    const coord = repos("coordenacao").operacao;
    const familiaId = await idDaFamilia("Tulipa"); // nasceu hoje, sem titular
    const antes = await coord.alocacao(familiaId);
    expect(antes.tarefas).toContainEqual(
      expect.objectContaining({
        tipo: "designar_profissional",
        prioridade: "alta",
        titulo: "O bebê nasceu: registrar a enfermeira que vai atender",
      }),
    );
    await coord.atribuir({
      familiaId,
      profissionalId: SUL_2,
      papel: "titular",
      motivo: null,
    });
    const aloc = await coord.alocacao(familiaId);
    expect(aloc.designacoes).toEqual([
      expect.objectContaining({
        papel: "titular",
        status: "aceita",
        profissionalId: SUL_2,
      }),
    ]);
    expect(aloc.tarefas.map((t) => t.tipo)).not.toContain(
      "designar_profissional",
    );
    // a enfermeira de teste (Sul 2) é avisada, sem nome de família no título
    const avisos = avisosDaOperacaoDemo().filter(
      (a) =>
        a.titulo === "Você foi designada como titular de um acompanhamento",
    );
    expect(avisos).toHaveLength(1);
    expect(avisos[0]!.titulo).not.toContain("Tulipa");
  });

  it("nascimento registrado abre a tarefa de registrar a enfermeira em prioridade alta, não máxima", async () => {
    const coord = repos("coordenacao").operacao;
    const familiaId = await idDaFamilia("Lírio");
    await coord.registrarNascimento({
      familiaId,
      dataNascimento: diaBrasilia(),
      bebes: [{}],
    });
    const aloc = await coord.alocacao(familiaId);
    expect(aloc.tarefas).toContainEqual(
      expect.objectContaining({
        tipo: "designar_profissional",
        prioridade: "alta",
      }),
    );
    // e a designação passa a ser aceita
    await coord.atribuir({
      familiaId,
      profissionalId: SUL_1,
      papel: "titular",
      motivo: null,
    });
  });

  it("a troca pede motivo, recusa a mesma enfermeira e passa à nova as visitas de hoje em diante", async () => {
    const coord = repos("coordenacao").operacao;
    const familiaId = await idDaFamilia("Margarida"); // nasceu ontem, titular Sul 1
    await coord.registrarAlta({
      familiaId,
      dataAlta: diaBrasilia(),
      primeiraVisita: diaBrasilia(),
      periodo: "manha",
    });
    const loja = obterLojaOperacao();
    const visitas = () => loja.visitas.filter((v) => v.familiaId === familiaId);
    expect(visitas()).toHaveLength(6);
    expect(visitas().every((v) => v.profissionalId === SUL_1)).toBe(true);
    // uma visita que já passou fica com quem a fez
    visitas()[0]!.data = diaBrasilia(-1);

    // com visita de quem sai em andamento, a troca espera a ficha fechar
    visitas()[1]!.estado = "ficha_pendente";
    await recusaCom(
      coord.atribuir({
        familiaId,
        profissionalId: SUL_3,
        papel: "titular",
        motivo: "Troca com visita aberta",
      }),
      "visita_em_andamento",
    );
    delete visitas()[1]!.estado;

    await recusaCom(
      coord.atribuir({
        familiaId,
        profissionalId: SUL_3,
        papel: "titular",
        motivo: "  ",
      }),
      "motivo_obrigatorio",
    );
    await recusaCom(
      coord.atribuir({
        familiaId,
        profissionalId: SUL_1,
        papel: "titular",
        motivo: "Mesma pessoa",
      }),
      "mesma_profissional",
    );
    await coord.atribuir({
      familiaId,
      profissionalId: SUL_3,
      papel: "titular",
      motivo: "Afastamento combinado por telefone",
    });

    const aloc = await coord.alocacao(familiaId);
    expect(
      aloc.designacoes.map((d) => [d.profissionalId, d.status]).sort(),
    ).toEqual(
      [
        [SUL_1, "cancelada"],
        [SUL_3, "aceita"],
      ].sort(),
    );
    expect(visitas().map((v) => v.profissionalId)).toEqual([
      SUL_1,
      SUL_3,
      SUL_3,
      SUL_3,
      SUL_3,
      SUL_3,
    ]);
  });

  it("alta registrada antes da designação: a família continua no radar até ter enfermeira", async () => {
    const coord = repos("coordenacao").operacao;
    const familiaId = await idDaFamilia("Tulipa"); // nasceu, sem enfermeira
    await coord.registrarAlta({
      familiaId,
      dataAlta: diaBrasilia(),
      primeiraVisita: diaBrasilia(),
      periodo: "manha",
    });
    const naLista = async () =>
      (await coord.radar(null)).nasceram.find((n) => n.familiaId === familiaId);
    expect(await naLista()).toMatchObject({
      estagioP2: "atendimento_liberado",
      titular: null,
    });
    await coord.atribuir({
      familiaId,
      profissionalId: SUL_3,
      papel: "titular",
      motivo: null,
    });
    expect(await naLista()).toBeUndefined();
    expect(
      obterLojaOperacao().visitas.filter((v) => v.familiaId === familiaId)
        .length,
    ).toBeGreaterThan(0);
  });

  it("as candidatas trazem quantas famílias cada uma já acompanha", async () => {
    const coord = repos("coordenacao").operacao;
    const aloc = await coord.alocacao(await idDaFamilia("Tulipa"));
    const sul1 = aloc.candidatas.find((c) => c.profissionalId === SUL_1)!;
    expect(sul1.familiasEmCurso).toBeGreaterThan(0);
    expect(aloc.candidatas.every((c) => c.funcao !== "coordenacao")).toBe(true);
  });
});

describe("radar, nascimento e alta (P36)", () => {
  it("o radar traz janela, quem está sem contato, o check-in na data da DPP e a ocupação", async () => {
    const radar = await repos("coordenacao").operacao.radar(null);
    const por = (n: string) =>
      radar.familias.find((f) => f.nomeFamilia === `Família Teste ${n}`)!;
    // [v4.8] D-28: o check-in nasce na data da DPP. Hortênsia ainda tem 5
    // dias pela frente; Ipê já passou da data e segue com o check-in aberto.
    expect(por("Hortênsia")).toMatchObject({
      naJanela: true,
      checkinPendente: false,
    });
    // Ipê: a data provável passou há 12 dias (ainda dentro da janela), sem contato.
    expect(por("Ipê")).toMatchObject({
      naJanela: true,
      semContato: true,
      checkinPendente: true,
      dppSemConfirmacao: true,
      dppSemContato: true,
    });
    expect(por("Lírio").titular).toBeNull();
    // [v4.8] D-25: quem nasceu e está sem enfermeira aparece na lista dos nascidos.
    expect(
      radar.nasceram.find((n) => n.nomeFamilia === "Família Teste Tulipa"),
    ).toMatchObject({ titular: null });
    // Não entra no radar quem já nasceu; entra na lista dos que aguardam a alta.
    expect(
      radar.familias.some((f) => f.nomeFamilia === "Família Teste Margarida"),
    ).toBe(false);
    expect(radar.nasceram.map((n) => n.nomeFamilia)).toContain(
      "Família Teste Margarida",
    );
    expect(radar.ocupacao.length).toBeGreaterThan(0);
    expect(radar.limiteAlertaPct).toBe(
      PARAMETROS_OPERACAO.capacidade_alerta_pct,
    );
    // Filtro por praça
    const londrina =
      radar.ocupacao.find((o) => o.regiao === "Londrina")?.regiaoId ??
      "sem-praca";
    const filtrado = await repos("coordenacao").operacao.radar(londrina);
    expect(filtrado.familias).toHaveLength(0);
  });

  it("o nascimento registra o fato e leva o P2 a bebê nasceu, sem mexer na DPP", async () => {
    const { operacao } = repos("coordenacao");
    const familiaId = await idDaFamilia("Orquídea");
    const antes = await operacao.alocacao(familiaId);
    const r = await operacao.registrarNascimento({
      familiaId,
      dataNascimento: diaBrasilia(0),
      bebes: [
        { pesoNascimentoG: 3200, sexo: "feminino", tipoParto: "vaginal" },
      ],
    });
    expect(r.estagioP2).toBe("bebe_nasceu");
    const depois = await operacao.alocacao(familiaId);
    expect(depois.familia.dataNascimento).toBe(diaBrasilia(0));
    expect(depois.familia.dpp).toBe(antes.familia.dpp);
    expect(
      obterLojaOperacao().bebes.filter((b) => b.familiaId === familiaId),
    ).toHaveLength(1);
  });

  it("recusa nascimento no futuro, bebê inválido e alta antes do nascimento", async () => {
    const { operacao } = repos("coordenacao");
    const familiaId = await idDaFamilia("Orquídea");
    await recusaCom(
      operacao.registrarNascimento({
        familiaId,
        dataNascimento: diaBrasilia(2),
        bebes: [{}],
      }),
      "data_no_futuro",
    );
    await recusaCom(
      operacao.registrarNascimento({
        familiaId,
        dataNascimento: diaBrasilia(0),
        bebes: [],
      }),
      "bebes_invalidos",
    );
    await recusaCom(
      operacao.registrarAlta({ familiaId, dataAlta: diaBrasilia(0) }),
      "sem_nascimento",
    );
    await operacao.registrarNascimento({
      familiaId,
      dataNascimento: diaBrasilia(0),
      bebes: [{}],
    });
    await recusaCom(
      operacao.registrarAlta({ familiaId, dataAlta: diaBrasilia(-1) }),
      "alta_antes_do_nascimento",
    );
    await recusaCom(
      operacao.registrarAlta({
        familiaId,
        dataAlta: diaBrasilia(0),
        primeiraVisita: diaBrasilia(-1),
      }),
      "primeira_visita_antes_da_alta",
    );
  });

  it("pacote de 6 dias: a alta gera 6 visitas de D1 a D6 no mesmo período", async () => {
    const { operacao } = repos("coordenacao");
    const familiaId = await idDaFamilia("Orquídea");
    await operacao.registrarNascimento({
      familiaId,
      dataNascimento: diaBrasilia(0),
      bebes: [{}],
    });
    const r = await operacao.registrarAlta({
      familiaId,
      dataAlta: diaBrasilia(0),
    });
    expect(r).toMatchObject({
      visitas: 6,
      periodo: "manha",
      inicioEfetivo: diaBrasilia(1),
    });

    const aloc = await operacao.alocacao(familiaId);
    const lista = aloc.acompanhamento!.listaVisitas;
    expect(lista.map((v) => v.diaNumero)).toEqual([1, 2, 3, 4, 5, 6]);
    lista.forEach((v, i) => {
      expect(v.data).toBe(diaBrasilia(i + 1));
      expect(v.horaPrevista?.slice(0, 5)).toBe(
        PARAMETROS_OPERACAO.visita_hora_por_periodo.manha,
      );
      expect(v.profissionalId).toBe(SUL_2); // a titular da Orquídea
    });
    expect(aloc.familia.dataInicioEfetivo).toBe(diaBrasilia(1));
    // Ata 17/12 item 8: não existe guia de alta. A alta cria só o aviso da
    // primeira visita e o aviso à profissional.
    const daFamilia = obterLojaOperacao().tarefas.filter(
      (t) => t.familiaId === familiaId,
    );
    expect(
      daFamilia.some((t) => t.titulo === "Avisar a família da primeira visita"),
    ).toBe(true);
    expect(daFamilia.some((t) => /guia/i.test(t.titulo))).toBe(false);
    expect(avisosDaOperacaoDemo().some((a) => a.papel === "enfermeira")).toBe(
      true,
    );
    // Alta repetida com a mesma data não gera visitas de novo.
    await operacao.registrarAlta({ familiaId, dataAlta: diaBrasilia(0) });
    expect(
      (await operacao.alocacao(familiaId)).acompanhamento!.listaVisitas,
    ).toHaveLength(6);
  });

  it("pacote de 12 dias: 12 visitas à tarde, com o primeiro dia escolhido pela coordenação", async () => {
    const { operacao } = repos("coordenacao");
    const familiaId = await idDaFamilia("Violeta");
    await operacao.registrarNascimento({
      familiaId,
      dataNascimento: diaBrasilia(0),
      bebes: [{}, {}],
    });
    const r = await operacao.registrarAlta({
      familiaId,
      dataAlta: diaBrasilia(0),
      primeiraVisita: diaBrasilia(2),
    });
    expect(r).toMatchObject({
      visitas: 12,
      periodo: "tarde",
      inicioEfetivo: diaBrasilia(2),
    });
    const lista = (await operacao.alocacao(familiaId)).acompanhamento!
      .listaVisitas;
    expect(lista).toHaveLength(12);
    expect(lista[0]!.data).toBe(diaBrasilia(2));
    expect(lista[11]!.data).toBe(diaBrasilia(13));
    expect(new Set(lista.map((v) => v.horaPrevista?.slice(0, 5)))).toEqual(
      new Set([PARAMETROS_OPERACAO.visita_hora_por_periodo.tarde]),
    );
  });

  it("a alta pede o período quando a entrevista não indicou, e só aceita manhã ou tarde", async () => {
    const { operacao } = repos("coordenacao");
    const familiaId = await idDaFamilia("Margarida"); // já nasceu; preferência: manhã
    await recusaCom(
      operacao.registrarAlta({
        familiaId,
        dataAlta: diaBrasilia(0),
        periodo: "noite_avaliar",
      }),
      "periodo_invalido",
    );
    const r = await operacao.registrarAlta({
      familiaId,
      dataAlta: diaBrasilia(0),
      periodo: "tarde",
    });
    expect(r.periodo).toBe("tarde");
  });

  it("previsão de alta é estimativa: não gera visita e não pode ser antes do nascimento", async () => {
    const { operacao } = repos("coordenacao");
    const familiaId = await idDaFamilia("Margarida");
    await recusaCom(
      operacao.registrarPrevisaoAlta(familiaId, diaBrasilia(-30)),
      "previsao_antes_do_nascimento",
    );
    await operacao.registrarPrevisaoAlta(familiaId, diaBrasilia(2));
    const aloc = await operacao.alocacao(familiaId);
    expect(aloc.acompanhamento?.previsaoAlta).toBe(diaBrasilia(2));
    expect(aloc.acompanhamento?.listaVisitas ?? []).toHaveLength(0);
  });

  it("família em estado sensível não recebe designação nem marcação", async () => {
    const { operacao } = repos("coordenacao");
    const familiaId = await idDaFamilia("Lírio");
    const f = obterLojaOperacao().familias.find((x) => x.id === familiaId)!;
    f.estadoSensivel = "bloqueio_total";
    await recusaCom(
      operacao.atribuir({
        familiaId,
        profissionalId: SUL_1,
        papel: "titular",
        motivo: null,
      }),
      "familia_em_estado_sensivel",
    );
    await recusaCom(
      operacao.agendarConsulta({
        familiaId,
        agendadaPara: new Date(Date.now() + 86_400_000).toISOString(),
      }),
      "familia_em_estado_sensivel",
    );
  });
});

describe("card da enfermeira (0090, R6d)", () => {
  it("devolve a titular aceita com a foto autorizada e a apresentação do cadastro", async () => {
    const familiaId = await idDaFamilia("Margarida"); // nasceu ontem, titular Sul 1
    const { operacao } = repos("coordenacao");
    const titular = await operacao.titularDoCard(familiaId);
    expect(titular?.profissionalId).toBe(SUL_1);
    expect(titular?.fotoPath).toBe(
      `profissionais/${ID_PROFISSIONAL_SUL_1}/foto.png`,
    );
    expect(titular?.apresentacao).toMatch(/Enfermeira obstetra/);
  });

  it("sem titular aceita ou com o freio puxado, não há card", async () => {
    const { operacao } = repos("coordenacao");
    expect(await operacao.titularDoCard(await idDaFamilia("Jasmim"))).toBeNull();
    const familiaId = await idDaFamilia("Margarida");
    obterLojaOperacao().familias.find(
      (x) => x.id === familiaId,
    )!.estadoSensivel = "bloqueio_total";
    expect(await operacao.titularDoCard(familiaId)).toBeNull();
  });

  it("a foto enviada no cadastro da equipe vai para o card; removida, o card fica sem foto", async () => {
    reiniciarLojaEquipe();
    const familiaId = await idDaFamilia("Margarida");
    const { operacao, equipe } = repos("coordenacao");
    const nova = `profissionais/${ID_PROFISSIONAL_SUL_1}/foto-0b0e0000-0000-4000-8000-000000000001.jpg`;
    expect(await equipe.trocarFoto(ID_PROFISSIONAL_SUL_1, nova)).toEqual({
      caminhoAnterior: `profissionais/${ID_PROFISSIONAL_SUL_1}/foto.png`,
    });
    expect((await operacao.titularDoCard(familiaId))?.fotoPath).toBe(nova);
    await equipe.trocarFoto(ID_PROFISSIONAL_SUL_1, null);
    expect((await operacao.titularDoCard(familiaId))?.fotoPath).toBeNull();
    await expect(
      equipe.trocarFoto(
        ID_PROFISSIONAL_SUL_1,
        `profissionais/${ID_PROFISSIONAL_SUL_1}/maria.jpg`,
      ),
    ).rejects.toBeInstanceOf(ErroRepositorio);
    await expect(
      repos("coordenacao", "aal1").equipe.trocarFoto(ID_PROFISSIONAL_SUL_1, null),
    ).rejects.toBeInstanceOf(ErroRepositorio);
    await expect(
      repos("enfermeira").equipe.trocarFoto(ID_PROFISSIONAL_SUL_1, null),
    ).rejects.toBeInstanceOf(ErroRepositorio);
    reiniciarLojaEquipe();
  });

  it("o cadastro recebe o limite da apresentação do parâmetro", async () => {
    reiniciarLojaEquipe();
    const { equipe } = repos("coordenacao");
    const card = await equipe.apresentacao(ID_PROFISSIONAL_SUL_1);
    expect(card).toMatchObject({ apresentacaoMax: 500, autorizaFoto: true });
    await expect(
      equipe.salvarApresentacao(ID_PROFISSIONAL_SUL_1, "x".repeat(501)),
    ).rejects.toBeInstanceOf(ErroRepositorio);
    await equipe.salvarApresentacao(ID_PROFISSIONAL_SUL_1, "x".repeat(500));
    reiniciarLojaEquipe();
  });

  it("só coordenação e diretoria leem", async () => {
    const familiaId = await idDaFamilia("Margarida");
    await expect(
      repos("comercial").operacao.titularDoCard(familiaId),
    ).rejects.toBeInstanceOf(ErroRepositorio);
  });
});
