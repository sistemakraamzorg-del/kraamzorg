"use client";

import { Paperclip } from "lucide-react";
import { Card, CardBody, CardHead } from "@/components/mockup";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { formatarData } from "@/lib/formatacao";
import type { AnexosFamiliaTela } from "../anexos";
import { EnvioPdf } from "./envio-pdf";

const ROTULO_CATEGORIA = { ficha_entrevista: "Ficha da entrevista" } as const;

function tamanho(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * PDFs anexados à família (0171): lista, abrir pelo servidor e anexar. Mesma
 * lista e formulário dos anexos da candidata (0063). Só a diretoria, em AAL2.
 */
export function AnexosFamilia({
  familiaId,
  anexos,
}: {
  familiaId: string;
  anexos: AnexosFamiliaTela;
}) {
  return (
    <Card>
      <CardHead titulo="Documentos" />
      <CardBody>
        {anexos.situacao === "sem_permissao" ? (
          <p className="text-corpo text-texto-2">
            Os documentos da família pedem o código do aplicativo de
            verificação. Confirme o código para ver e anexar.
          </p>
        ) : anexos.situacao === "erro" ? (
          <FaixaAlerta variante="erro" titulo="Os documentos não abriram agora">
            Recarregue a página. Nada foi alterado.
          </FaixaAlerta>
        ) : (
          <div className="flex flex-col gap-4">
            {anexos.itens.length === 0 ? (
              <p className="text-corpo text-texto-2">
                Nenhum PDF anexado ainda.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {anexos.itens.map((a) => (
                  <li
                    key={a.id}
                    className="rounded-2 bg-areia-clara flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                  >
                    <span className="flex flex-col">
                      <span className="text-corpo text-texto font-medium">
                        {ROTULO_CATEGORIA[a.categoria]}
                      </span>
                      <span className="text-apoio text-texto-2 font-mono">
                        {tamanho(a.bytes)}, {formatarData(a.criadoEm)}
                      </span>
                    </span>
                    <a
                      href={`/api/familias/${familiaId}/anexos/${a.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-apoio text-texto min-h-toque inline-flex items-center gap-1.5 font-semibold underline underline-offset-4"
                    >
                      <Paperclip className="size-4" aria-hidden="true" />
                      Abrir o arquivo
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <EnvioPdf
              url={`/api/familias/${familiaId}/anexos`}
              rotuloBotao="Anexar"
            />
          </div>
        )}
      </CardBody>
    </Card>
  );
}
