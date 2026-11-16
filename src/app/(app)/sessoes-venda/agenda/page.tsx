import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeft,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { z } from "zod";
import { SecaoBloco } from "@/components/blocos/secao-bloco";
import { JanelaManha } from "@/components/ilustracoes";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { Botao } from "@/components/ui/botao";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { TileIcone } from "@/components/ui/tile-icone";
import { exigirSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { cn } from "@/lib/utils";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import {
  separarAgenda,
  type GrupoDia,
} from "@/modules/crm/sessao-venda/agenda";
import {
  agendaConectada,
  horariosLivres,
  type RespostaHorarios,
} from "@/modules/crm/sessao-venda/agenda-edilaine";
import {
  agruparPorDia,
  dataValida,
  gruposDaSemana,
  segundaDaSemana,
  somarDias,
} from "@/modules/crm/sessao-venda/agenda-semana";
import { FormularioAgendaEdilaine } from "@/modules/crm/sessao-venda/componentes/formulario-agenda-edilaine";
import { ProximasReunioes } from "@/modules/crm/sessao-venda/componentes/proximas-reunioes";
import {
  listarSessoesTela,
  podeConduzirAgenda,
} from "@/modules/crm/sessao-venda/dados";

export const metadata: Metadata = {
  title: "Agenda da Edilaine · Kraamzorg OS",
};

type Pesquisa = Record<string, string | string[] | undefined>;

function um(valor: string | string[] | undefined): string | null {
  const texto = Array.isArray(valor) ? valor[0] : valor;
  return texto ?? null;
}

function uuid(valor: string | string[] | undefined): string | null {
  const texto = um(valor);
  return texto && z.uuid().safeParse(texto).success ? texto : null;
}

const FRASE_ERRO: Record<string, string> = {
  agenda_nao_configurada:
    "A faixa de horários da Edilaine ainda não foi cadastrada. Enquanto isso, marque pela tela Nova sessão.",
};

/**
 * R6b (ação 4 da Revisão 2): as reuniões já marcadas ao lado dos horários
 * livres, cada uma com o Reagendar, que abre a conversa com a família.
 * `grupos` nulo quer dizer que a leitura das reuniões falhou.
 */
function ReunioesMarcadas({
  grupos,
  hoje,
  nota,
}: {
  grupos: GrupoDia[] | null;
  hoje: string;
  nota: string;
}) {
  return (
    <SecaoBloco
      idTitulo="marcadas"
      titulo="Reuniões já marcadas"
      icone={<CalendarCheck />}
      tom="areia"
      apoio="Para combinar outro horário, toque em Reagendar: abre a conversa com a família."
    >
      {grupos === null ? (
        <FaixaAlerta variante="info" titulo="As reuniões marcadas não abriram">
          Recarregue a página em instantes. A lista completa continua em
          Reuniões.
        </FaixaAlerta>
      ) : grupos.length === 0 ? (
        <p className="text-corpo text-texto-2">{nota}</p>
      ) : (
        <ProximasReunioes grupos={grupos} hoje={hoje} />
      )}
    </SecaoBloco>
  );
}

/**
 * Agenda da Edilaine (docs/sessoes/agenda-edilaine.md): os horários livres
 * da reunião inicial, semana a semana, com as faixas e o que está ocupado no
 * Google Agenda dela. [v4.8, D-22] A Isadora só oferece a partir do dia
 * seguinte; aqui a equipe vê também os horários de hoje que ainda não
 * passaram, porque marcar para o mesmo dia é exceção feita à mão. O
 * comercial e a diretoria tocam num horário, escolhem a família e o e-mail do
 * convite e marcam com Google Meet. Lista por dia com botões grandes (celular
 * primeiro). A URL leva só datas e ids, nunca nome de família.
 */
export default async function PaginaAgendaEdilaine({
  searchParams,
}: {
  searchParams: Promise<Pesquisa>;
}) {
  const sessao = await exigirSessao("/sessoes-venda/agenda");
  if (!podeConduzirAgenda(sessao)) redirect("/sessoes-venda");
  const pesquisa = await searchParams;
  const familiaId = uuid(pesquisa.familia);
  const transferenciaId = uuid(pesquisa.transferencia);

  const hoje = hojeBrasilia();
  const estaSemana = segundaDaSemana(hoje);
  const pedida = um(pesquisa.semana);
  const semana =
    dataValida(pedida) && segundaDaSemana(pedida) > estaSemana
      ? segundaDaSemana(pedida)
      : estaSemana;
  const domingo = somarDias(semana, 6);
  // As reuniões marcadas vêm do mesmo lugar da tela Reuniões (papel e AAL
  // conferidos no banco); falha de leitura não derruba a agenda.
  const agora = new Date();
  const proximasP = listarSessoesTela()
    .then((sessoes) => separarAgenda(sessoes, agora).proximas)
    .catch(() => null);

  const parametros = (extra: Record<string, string | null>) => {
    const p = new URLSearchParams();
    for (const [chave, valor] of Object.entries({
      semana,
      familia: familiaId,
      transferencia: transferenciaId,
      ...extra,
    })) {
      if (valor) p.set(chave, valor);
    }
    return `/sessoes-venda/agenda?${p.toString()}`;
  };
  const manual = `/sessoes-venda/nova${
    familiaId || transferenciaId
      ? `?${new URLSearchParams({
          ...(familiaId ? { familia: familiaId } : {}),
          ...(transferenciaId ? { transferencia: transferenciaId } : {}),
        }).toString()}`
      : ""
  }`;

  const voltar = (
    <Link
      href="/sessoes-venda"
      className="text-apoio text-texto-2 hover:text-texto min-h-toque -ml-1 inline-flex items-center gap-1.5 pt-2 font-medium no-underline"
    >
      <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.75} />
      Reuniões
    </Link>
  );

  if (!agendaConectada()) {
    const proximas = await proximasP;
    return (
      <>
        {voltar}
        <CabecalhoTela titulo="Agenda da Edilaine" />
        <div className="flex max-w-[680px] flex-col gap-4 pt-4">
          <FaixaAlerta
            variante="info"
            titulo="A agenda da Edilaine ainda não está conectada"
            acoes={
              <Botao asChild variante="secundario" tamanho="compacto">
                <Link href={manual}>Marcar com o link colado</Link>
              </Botao>
            }
          >
            Quando a conexão com o Google Agenda for ligada, os horários livres
            aparecem aqui. Por enquanto, confira a agenda com a Edilaine, crie a
            reunião no Google Meet e marque pela tela Nova sessão, colando o
            link.
          </FaixaAlerta>
          <ReunioesMarcadas
            grupos={proximas}
            hoje={hoje}
            nota="Nenhuma reunião marcada pela frente."
          />
        </div>
      </>
    );
  }

  const [resposta, familias, condutores, proximas] = await Promise.all([
    horariosLivres(semana, domingo).catch((): RespostaHorarios => ({
      ok: false,
      erro: "agenda_indisponivel",
    })),
    obterRepositorios()
      .then(({ familias }) => familias.listarFamilias({ limite: 300 }))
      .catch(() => []),
    obterRepositorios()
      .then(({ venda }) => venda.listarCondutores())
      .catch(() => []),
    proximasP,
  ]);

  const horarioPedido = um(pesquisa.horario);
  const escolhido = resposta.ok
    ? (resposta.horarios.find((h) => h.inicio === horarioPedido) ?? null)
    : null;
  const dias = resposta.ok ? agruparPorDia(resposta.horarios) : [];
  const elegiveis = familias
    .filter(
      (f) =>
        !f.naoContatar &&
        f.estadoSensivel !== "bloqueio_total" &&
        f.estadoSensivel !== "encerrado_sensivel",
    )
    .map((f) => ({ id: f.id, nome: f.nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  const [d1, m1] = [semana.slice(8, 10), semana.slice(5, 7)];
  const [d2, m2] = [domingo.slice(8, 10), domingo.slice(5, 7)];

  return (
    <>
      {voltar}
      <CabecalhoTela
        titulo="Agenda da Edilaine"
        subtitulo="Horários livres e reuniões já marcadas. A Isadora só oferece a partir do dia seguinte; aqui a equipe também marca para hoje."
      />

      {escolhido ? (
        <section
          aria-labelledby="marcar"
          className="rounded-3 bg-superficie shadow-1 mt-4 flex max-w-[680px] flex-col gap-4 p-5 lg:p-6"
        >
          <h2
            id="marcar"
            className="font-titulo text-2 text-texto flex items-center gap-3 font-medium"
          >
            <TileIcone tom="lavanda" forma="quadrado">
              <CalendarClock />
            </TileIcone>
            Marcar a reunião
          </h2>
          <p className="rounded-2 bg-dourado-claro text-3 text-texto p-3">
            {escolhido.texto.charAt(0).toUpperCase() + escolhido.texto.slice(1)}
            , horário de Brasília
          </p>
          <FormularioAgendaEdilaine
            inicio={escolhido.inicio}
            familias={elegiveis}
            familiaId={familiaId}
            transferenciaId={transferenciaId}
            condutores={condutores}
          />
          <Link
            href={parametros({ horario: null })}
            className="text-apoio text-texto-2 hover:text-texto min-h-toque inline-flex items-center font-medium"
          >
            Escolher outro horário
          </Link>
        </section>
      ) : null}

      <div className="flex items-center justify-between gap-3 pt-6">
        {semana > estaSemana ? (
          <Botao asChild variante="secundario" tamanho="compacto">
            <Link
              href={parametros({
                semana: somarDias(semana, -7),
                horario: null,
              })}
              aria-label="Semana anterior"
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
              Anterior
            </Link>
          </Botao>
        ) : (
          <span />
        )}
        <p className="text-3 text-texto font-semibold" aria-live="polite">
          {d1}/{m1} a {d2}/{m2}
        </p>
        <Botao asChild variante="secundario" tamanho="compacto">
          <Link
            href={parametros({ semana: somarDias(semana, 7), horario: null })}
            aria-label="Próxima semana"
          >
            Próxima
            <ChevronRight aria-hidden="true" className="size-4" />
          </Link>
        </Botao>
      </div>

      <div className="grid grid-cols-1 gap-8 pt-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10">
        <div className="flex min-w-0 flex-col gap-6">
          {!resposta.ok ? (
            <FaixaAlerta
              variante="erro"
              titulo="A agenda da Edilaine não respondeu agora"
              acoes={
                <Botao asChild variante="secundario" tamanho="compacto">
                  <Link href={manual}>Marcar com o link colado</Link>
                </Botao>
              }
            >
              {FRASE_ERRO[resposta.erro] ??
                "Recarregue a página em instantes. Se continuar, confira a agenda com a Edilaine e marque pela tela Nova sessão."}
            </FaixaAlerta>
          ) : dias.length === 0 ? (
            <EstadoVazio
              nivelTitulo="h2"
              ilustracao={<JanelaManha tamanho={104} />}
              titulo="Nenhum horário livre nesta semana"
              texto="A agenda da Edilaine está cheia ou bloqueada nestes dias. Veja a próxima semana."
            />
          ) : (
            <SecaoBloco
              idTitulo="horarios"
              titulo="Horários livres"
              icone={<CalendarDays />}
              tom="lavanda"
            >
              <div className="flex flex-col gap-6">
                {dias.map((dia) => (
                  <div key={dia.chave} className="flex flex-col gap-2">
                    <h3 className="text-3 text-texto font-semibold">
                      {dia.titulo}
                    </h3>
                    <ul className="tablet:grid-cols-4 grid grid-cols-3 gap-2 lg:grid-cols-6">
                      {dia.horarios.map((h) => (
                        <li key={h.inicio}>
                          <Link
                            href={parametros({ horario: h.inicio })}
                            aria-label={`Marcar ${h.texto}`}
                            aria-current={
                              escolhido?.inicio === h.inicio
                                ? "true"
                                : undefined
                            }
                            className={cn(
                              "rounded-2 min-h-toque text-corpo flex items-center justify-center font-mono font-medium no-underline",
                              escolhido?.inicio === h.inicio
                                ? "bg-marinho text-branco"
                                : "bg-lavanda-clara text-texto hover:bg-lavanda-media",
                            )}
                          >
                            {h.hora}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </SecaoBloco>
          )}
          <p className="text-apoio text-texto-2 max-w-leitura">
            A Edilaine controla a semana direto no Google Agenda dela: o que ela
            bloquear lá some daqui. Prefere marcar à mão?{" "}
            <Link href={manual} className="text-texto font-medium">
              Abrir Nova sessão
            </Link>
            .
          </p>
        </div>
        <aside>
          <ReunioesMarcadas
            grupos={proximas && gruposDaSemana(proximas, semana)}
            hoje={hoje}
            nota="Nenhuma reunião marcada nesta semana."
          />
        </aside>
      </div>
    </>
  );
}
