"use client";

import * as React from "react";
import { Botao } from "@/components/ui/botao";
import { horaEmBrasilia } from "@/lib/agenda/datas";
import type { BancoOffline } from "@/lib/sync";
import { lerDiaDoAparelho } from "@/modules/operacao/portal/cache-portal";
import {
  lerMarcasLocais,
  registrarChegadaNoAparelho,
  registrarSaidaNoAparelho,
} from "@/modules/operacao/portal/registro-local";
import type { VisitaChecklist } from "@/lib/dados/tipos-assistencial";
import {
  instanteEmBrasilia,
  minutosFeitos,
  resumoDoIntervalo,
} from "./horario-visita";

/**
 * Chegada e saída no cabeçalho do checklist. Não é campo clínico: é o
 * registro da visita (visita.checkin_em e checkout_em). Grava pelo mesmo
 * caminho offline da tela Hoje (fila do aparelho, sobe sozinho); a hora
 * vem preenchida com agora, em Brasília, e pode ser ajustada antes de
 * registrar. A duração prevista vem da visita guardada no aparelho.
 * Com `parte`, mostra só uma ponta: a chegada no alto e a saída no
 * encerramento. Sem `parte` (leitura), mostra as duas.
 */
export function FaixaHorario({
  visita,
  banco,
  usuarioId,
  somenteLeitura = false,
  parte,
  aoSaberChegada,
}: {
  visita: VisitaChecklist;
  banco: BancoOffline | null;
  usuarioId: string;
  somenteLeitura?: boolean;
  parte?: "chegada" | "saida";
  /** Avisa a hora da chegada (HH:MM, Brasília) assim que ela existe. */
  aoSaberChegada?: (hora: string) => void;
}) {
  const [marcas, definirMarcas] = React.useState<{
    chegada: string | null;
    saida: string | null;
  }>({ chegada: null, saida: null });
  const [horasPrevistas, definirHoras] = React.useState<number | null>(null);
  const [ocupado, definirOcupado] = React.useState(false);
  const [hora, definirHora] = React.useState("");
  const [erro, definirErro] = React.useState<string | null>(null);

  const ler = React.useCallback(async () => {
    if (!banco) return;
    const m = await lerMarcasLocais(banco, visita.id).catch(() => null);
    if (m) {
      definirMarcas({
        chegada: m.chegada?.valor ?? null,
        saida: m.saida?.valor ?? null,
      });
    }
  }, [banco, visita.id]);

  React.useEffect(() => {
    const espera = window.setTimeout(() => void ler(), 0);
    return () => window.clearTimeout(espera);
  }, [ler]);

  React.useEffect(() => {
    if (!banco) return;
    let ativo = true;
    void lerDiaDoAparelho(banco)
      .then((dia) => {
        const v = dia?.visitas.find((x) => x.visitaId === visita.id);
        if (ativo && v?.horasPorVisita) definirHoras(v.horasPorVisita);
      })
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, [banco, visita.id]);

  const chegada = visita.checkinEm ?? marcas.chegada;
  const saida = visita.checkoutEm ?? marcas.saida;
  const passo = !chegada ? "chegada" : !saida ? "saida" : null;
  const feitos = minutosFeitos(chegada, saida);
  const resumo =
    parte === "chegada" ? null : resumoDoIntervalo(horasPrevistas, feitos);
  const mostraChegada = parte !== "saida";
  const mostraSaida = parte !== "chegada";
  const podeRegistrar = !somenteLeitura && passo && (!parte || parte === passo);
  const mostrar = (i: string | null) => (i ? horaEmBrasilia(i) : null);

  // A chegada registrada aqui é o único horário de chegada da visita: a ficha
  // copia esta hora para o campo "Horário" do checklist (que fica escondido).
  const horaChegada = mostrar(chegada);
  React.useEffect(() => {
    if (horaChegada) aoSaberChegada?.(horaChegada);
  }, [horaChegada, aoSaberChegada]);

  async function registrar() {
    if (!banco || !passo) return;
    const ajustada = hora ? instanteEmBrasilia(visita.data, hora) : null;
    const quando = ajustada ?? new Date();
    if (passo === "saida" && chegada && quando <= new Date(chegada)) {
      definirErro(
        "A saída ficou antes da chegada. Confira a hora e registre de novo.",
      );
      return;
    }
    definirErro(null);
    definirOcupado(true);
    try {
      if (passo === "chegada") {
        await registrarChegadaNoAparelho(
          banco,
          usuarioId,
          {
            visitaId: visita.id,
            versao: visita.versao,
          },
          quando,
        );
      } else {
        await registrarSaidaNoAparelho(
          banco,
          usuarioId,
          {
            visitaId: visita.id,
            versao: visita.versao,
          },
          quando,
        );
      }
      definirHora("");
      await ler();
    } finally {
      definirOcupado(false);
    }
  }

  return (
    <section
      aria-label={
        parte === "chegada"
          ? "Chegada"
          : parte === "saida"
            ? "Saída"
            : "Chegada e saída"
      }
      className="rounded-2 bg-superficie border-linha mt-3 flex flex-col gap-2 border p-3"
    >
      <dl className={parte ? "grid gap-2" : "grid grid-cols-2 gap-2"}>
        {mostraChegada ? (
          <div>
            <dt className="text-apoio text-texto-2">Chegada</dt>
            <dd className="text-corpo text-texto font-mono font-semibold">
              {mostrar(chegada) ?? "Ainda não registrada"}
            </dd>
          </div>
        ) : null}
        {mostraSaida ? (
          <div>
            <dt className="text-apoio text-texto-2">Saída</dt>
            <dd className="text-corpo text-texto font-mono font-semibold">
              {mostrar(saida) ?? "Ainda não registrada"}
            </dd>
          </div>
        ) : null}
      </dl>
      {resumo ? (
        <p className="text-apoio text-texto-2" role="status">
          {resumo}
        </p>
      ) : null}
      {parte === "saida" && !chegada && !somenteLeitura ? (
        <p className="text-apoio text-texto-2">
          A saída fica disponível depois de registrar a chegada, no alto da
          ficha.
        </p>
      ) : null}
      {erro ? (
        <p role="alert" className="text-apoio text-alerta font-semibold">
          {erro}
        </p>
      ) : null}
      {podeRegistrar ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-apoio text-texto-2 flex flex-col gap-1">
            Hora (Brasília), se precisar ajustar
            <input
              type="time"
              value={hora}
              onChange={(e) => definirHora(e.target.value)}
              placeholder={horaEmBrasilia(new Date()) ?? ""}
              className="rounded-2 border-linha min-h-toque text-corpo border px-3 font-mono"
            />
          </label>
          <Botao
            carregando={ocupado}
            rotuloCarregando="Gravando"
            onClick={() => void registrar()}
            disabled={!banco}
          >
            {passo === "chegada" ? "Registrei a chegada" : "Registrei a saída"}
          </Botao>
        </div>
      ) : null}
    </section>
  );
}
