"use client";

import { useActionState, useId } from "react";
import { Botao } from "@/components/ui/botao";
import { CampoArquivo } from "@/components/ui/campo-arquivo";
import { CampoTexto } from "@/components/ui/campo-texto";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import type { DocumentoProfissional } from "@/lib/dados/tipos-equipe";
import { formatarData } from "@/lib/formatacao";
import { acaoAnexarDocumento, acaoSalvarDocumento } from "../acoes";
import { estadoInicialEquipe } from "../estado-acoes";
import { ROTULO_SITUACAO_DOCUMENTO } from "../textos";

const VARIANTE_SITUACAO = {
  vencido: "alerta",
  vencendo: "aviso",
  em_dia: "sucesso",
  sem_validade: "neutro",
} as const;

/**
 * Documentos com validade da profissional (P37 item 1, PRD 6.5 O-02): a
 * lista com a situação de cada um (vencido, vence em breve, em dia) e o
 * formulário para cadastrar ou renovar. O tipo aceita sugestões do
 * parâmetro, mas a coordenação pode escrever outro. O aviso antes do
 * vencimento chega à coordenação pela automação documento_vencendo.
 */
export function SecaoDocumentos({
  profissionalId,
  documentos,
  tiposSugeridos,
  comArquivo,
  maxBytes,
}: {
  profissionalId: string;
  documentos: DocumentoProfissional[];
  tiposSugeridos: string[];
  /** Ids dos documentos que já têm arquivo anexado. */
  comArquivo: string[];
  maxBytes: number | null;
}) {
  const [estado, acao, enviando] = useActionState(
    acaoSalvarDocumento,
    estadoInicialEquipe,
  );
  const campos = estado.campos ?? {};
  const listaId = useId();

  return (
    <div className="flex flex-col gap-5">
      {documentos.length === 0 ? (
        <p className="text-corpo text-texto-2">
          Nenhum documento cadastrado ainda. Cadastre a carteira do conselho e o
          que mais tiver validade.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {documentos.map((d) => (
            <li
              key={d.id}
              className="rounded-2 bg-areia-clara flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-corpo text-texto font-medium">{d.tipo}</p>
                <p className="text-apoio text-texto-2 font-mono">
                  {d.numero ? `${d.numero} · ` : ""}
                  {d.validade
                    ? `validade ${formatarData(d.validade)}`
                    : "sem validade"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Selo variante={VARIANTE_SITUACAO[d.situacao]}>
                  {ROTULO_SITUACAO_DOCUMENTO[d.situacao]}
                </Selo>
                {comArquivo.includes(d.id) ? (
                  <a
                    href={`/api/documentos-equipe/${d.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-apoio text-texto min-h-toque inline-flex items-center font-semibold underline underline-offset-4"
                  >
                    Abrir o arquivo
                  </a>
                ) : (
                  <span className="text-apoio text-texto-2">Sem arquivo</span>
                )}
              </div>
              <AnexarArquivo
                profissionalId={profissionalId}
                documentoId={d.id}
                maxBytes={maxBytes}
                troca={comArquivo.includes(d.id)}
              />
            </li>
          ))}
        </ul>
      )}

      <form
        action={acao}
        noValidate
        className="flex flex-col gap-4"
        aria-label="Cadastrar documento"
      >
        <input type="hidden" name="profissionalId" value={profissionalId} />
        <datalist id={listaId}>
          {tiposSugeridos.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <div className="tablet:grid-cols-3 grid grid-cols-1 gap-4">
          <CampoTexto
            rotulo="Tipo"
            name="tipo"
            list={listaId}
            defaultValue={estado.valores?.tipo}
            autoComplete="off"
            required
            erro={campos.tipo}
          />
          <CampoTexto
            rotulo="Número"
            name="numero"
            defaultValue={estado.valores?.numero}
            autoComplete="off"
            opcional
          />
          <CampoTexto
            rotulo="Validade"
            name="validade"
            type="date"
            defaultValue={estado.valores?.validade}
            opcional
            erro={campos.validade}
          />
        </div>
        <CampoArquivo
          rotulo="Arquivo do documento"
          name="arquivo"
          maxBytes={maxBytes}
          erro={campos.arquivo}
          opcional
        />
        {estado.erro ? (
          <FaixaAlerta variante="erro" titulo={estado.erro} />
        ) : null}
        {estado.sucesso ? (
          <FaixaAlerta variante="sucesso" titulo={estado.sucesso} />
        ) : null}
        <Botao
          type="submit"
          variante="secundario"
          tamanho="compacto"
          carregando={enviando}
          rotuloCarregando="Salvando"
          className="self-start"
        >
          Salvar o documento
        </Botao>
      </form>
    </div>
  );
}

/** Anexa ou troca o arquivo de um documento que já está na lista (0063). */
function AnexarArquivo({
  profissionalId,
  documentoId,
  maxBytes,
  troca,
}: {
  profissionalId: string;
  documentoId: string;
  maxBytes: number | null;
  troca: boolean;
}) {
  const [estado, acao, enviando] = useActionState(
    acaoAnexarDocumento,
    estadoInicialEquipe,
  );
  return (
    <form action={acao} className="flex w-full flex-col gap-2">
      <input type="hidden" name="profissionalId" value={profissionalId} />
      <input type="hidden" name="documentoId" value={documentoId} />
      <CampoArquivo
        rotulo={troca ? "Trocar o arquivo" : "Anexar o arquivo"}
        name="arquivo"
        maxBytes={maxBytes}
        erro={estado.campos?.arquivo}
      />
      {estado.sucesso ? (
        <p role="status" className="text-apoio text-sucesso font-medium">
          {estado.sucesso}
        </p>
      ) : null}
      <Botao
        type="submit"
        variante="secundario"
        tamanho="compacto"
        carregando={enviando}
        rotuloCarregando="Enviando"
        className="self-start"
      >
        {troca ? "Trocar" : "Enviar"}
      </Botao>
    </form>
  );
}
