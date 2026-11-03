"use client";

import { ExternalLink, Search } from "lucide-react";
import * as React from "react";
import { Botao } from "@/components/ui/botao";
import { CampoTexto } from "@/components/ui/campo-texto";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import type {
  ClassificacaoMedico,
  MedicoBase,
  ResultadoBuscaMedicos,
} from "@/lib/dados/tipos-relacao";
import { formatarTelefone } from "@/lib/formatacao";
import {
  ROTULO_CLASSIFICACAO_MEDICO,
  ROTULO_ESPECIALIDADE,
} from "@/modules/relacao/rotulos";
import { acaoBuscarMedicos } from "../acoes";
import { linkConferencia, rotuloCrm } from "../conferencia";

export interface BuscaMedicosProps {
  /** Resultado já carregado pelo servidor (a base inteira, até 30). */
  inicial?: ResultadoBuscaMedicos | null;
  /** Mostra o filtro parceiro x assistente. */
  comFiltro?: boolean;
  /** Botão de cada médico: escolher (família, pré-natal) ou editar (base). */
  rotuloAcao: string;
  aoEscolher: (m: MedicoBase) => void;
  /** Texto do botão de cadastrar quando a busca não acha ninguém. */
  aoNaoAchar?: React.ReactNode;
  idCampo: string;
}

/**
 * Busca na base única de médicos (Auditoria 2, item 45): cada palavra do
 * nome, em qualquer ordem e sem acento, ou o número do CRM. Mostra a
 * classificação, o CRM e o link para a equipe conferir no Guia Médico do
 * CREMESP (ou do CFM fora de SP), que abre numa aba nova.
 */
export function BuscaMedicos({
  inicial,
  comFiltro = false,
  rotuloAcao,
  aoEscolher,
  aoNaoAchar,
  idCampo,
}: BuscaMedicosProps) {
  const [termo, definirTermo] = React.useState("");
  const [filtro, definirFiltro] = React.useState<ClassificacaoMedico | "">("");
  const [resultado, definirResultado] = React.useState(inicial ?? null);
  const [erro, definirErro] = React.useState<string | null>(null);
  const [buscando, iniciar] = React.useTransition();
  const primeira = React.useRef(Boolean(inicial));

  React.useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    const espera = setTimeout(() => {
      iniciar(async () => {
        const r = await acaoBuscarMedicos(termo, filtro || null);
        definirErro(r.erro ?? null);
        if (r.resultado) definirResultado(r.resultado);
      });
    }, 300);
    return () => clearTimeout(espera);
  }, [termo, filtro]);

  const itens = resultado?.itens ?? [];
  return (
    <div className="flex flex-col gap-3" data-busca-medicos>
      <CampoTexto
        id={idCampo}
        rotulo="Procurar médico"
        type="search"
        value={termo}
        onChange={(e) => definirTermo(e.target.value)}
        autoComplete="off"
        maxLength={120}
        descricao="Nome e sobrenome, em qualquer ordem, ou o número do CRM."
        acessorio={
          <Search aria-hidden="true" className="text-texto-2 size-4" />
        }
      />
      {comFiltro ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Mostrar">
          {(
            [
              ["", "Todos"],
              ["parceiro", ROTULO_CLASSIFICACAO_MEDICO.parceiro],
              ["assistente", ROTULO_CLASSIFICACAO_MEDICO.assistente],
            ] as const
          ).map(([valor, rotulo]) => (
            <Botao
              key={valor || "todos"}
              type="button"
              tamanho="compacto"
              variante={filtro === valor ? "primario" : "secundario"}
              aria-pressed={filtro === valor}
              onClick={() => definirFiltro(valor)}
            >
              {rotulo}
            </Botao>
          ))}
        </div>
      ) : null}
      {erro ? (
        <FaixaAlerta variante="erro" titulo="A busca não respondeu">
          {erro}
        </FaixaAlerta>
      ) : null}
      <p className="text-apoio text-texto-2" role="status" aria-live="polite">
        {buscando
          ? "Procurando."
          : resultado
            ? itens.length === 0
              ? "Nenhum médico com esse nome ou CRM na base."
              : `${itens.length} ${itens.length === 1 ? "médico" : "médicos"} na lista.`
            : ""}
      </p>
      {itens.length === 0 && resultado && !buscando ? aoNaoAchar : null}
      {itens.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {itens.map((m) => {
            const crm = rotuloCrm(m.crm, m.crmUf);
            const link = resultado
              ? linkConferencia(resultado.conferencia, m.crmUf)
              : null;
            return (
              <li
                key={m.medicoId}
                data-medico={m.nome}
                className="rounded-2 bg-areia-clara flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="text-corpo text-texto font-semibold break-words">
                    {m.nome}
                  </p>
                  <p className="text-apoio text-texto-2 flex flex-wrap gap-x-3">
                    <span>{ROTULO_ESPECIALIDADE[m.especialidade]}</span>
                    <span className="font-mono">
                      {crm ?? "CRM não informado"}
                    </span>
                    {m.hospital ? <span>{m.hospital}</span> : null}
                    {m.telefoneE164 ? (
                      <span className="font-mono">
                        {formatarTelefone(m.telefoneE164)}
                      </span>
                    ) : null}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Selo
                      variante={
                        m.classificacao === "parceiro" ? "destaque" : "neutro"
                      }
                    >
                      {ROTULO_CLASSIFICACAO_MEDICO[m.classificacao]}
                    </Selo>
                    {crm && link ? (
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-apoio text-texto inline-flex min-h-11 items-center gap-1 underline underline-offset-4"
                      >
                        {link.rotulo}
                        <ExternalLink aria-hidden="true" className="size-3.5" />
                        <span className="sr-only">(abre em outra aba)</span>
                      </a>
                    ) : null}
                  </div>
                </div>
                <Botao
                  type="button"
                  variante="secundario"
                  tamanho="compacto"
                  aria-label={`${rotuloAcao}: ${m.nome}`}
                  onClick={() => aoEscolher(m)}
                >
                  {rotuloAcao}
                </Botao>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
