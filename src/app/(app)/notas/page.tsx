import type { Metadata } from "next";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import { ListaNotasTela } from "@/modules/financeiro/notas/componentes/lista-notas";
import {
  obterTelaListaNotas,
  type TelaListaNotas,
} from "@/modules/financeiro/notas/dados";
import { estadoDaBusca } from "@/modules/financeiro/notas/rotulos";

export const metadata: Metadata = { title: "Notas fiscais · Kraamzorg OS" };

/**
 * Notas fiscais de serviço (P43, PRD 14): as que esperam emissão, as que
 * voltaram com erro (com o motivo), as em processamento e as emitidas, com o
 * número e os arquivos. Financeiro, contadora e diretoria, em AAL2 (PRD 13).
 */
export default async function PaginaNotas({
  searchParams,
}: {
  searchParams: Promise<{ situacao?: string }>;
}) {
  const { situacao: busca } = await searchParams;
  const estado = estadoDaBusca(busca);
  const usuario = await exigirSessao("/notas");

  let tela: TelaListaNotas | null = null;
  try {
    tela = await obterTelaListaNotas(usuario, estado);
  } catch (erro) {
    console.error(
      "[tela-erro] /notas",
      erro instanceof Error ? erro.message : erro,
    );
    tela = null;
  }

  return (
    <>
      <CabecalhoTela
        titulo="Notas fiscais"
        subtitulo="Uma nota para cada pagamento confirmado. Comece pelas que voltaram com erro."
        lateral={
          <Botao asChild variante="secundario" tamanho="compacto">
            <Link href="/notas/guia">Guia de emissão</Link>
          </Botao>
        }
      />
      <div className="flex flex-col gap-3.5 pt-3.5">
        {!tela ? (
          <FaixaAlerta variante="erro" titulo="As notas não abriram agora">
            Confira a conexão e recarregue a página. Nada foi alterado.
          </FaixaAlerta>
        ) : tela.situacao === "mfa" ? (
          <div className="rounded-3 bg-superficie shadow-1 flex max-w-[560px] flex-col gap-3 p-5">
            <p className="text-corpo text-texto flex items-start gap-3">
              <LockKeyhole
                className="text-texto-2 mt-1 size-4 shrink-0"
                aria-hidden="true"
                strokeWidth={1.75}
              />
              As notas mostram valores, pagadores e documentos fiscais, por isso
              pedem o código do aplicativo de verificação antes de abrir.
            </p>
            <Botao
              asChild
              variante="secundario"
              tamanho="compacto"
              className="self-start"
            >
              <Link
                href={`${usuario.aalPossivel === "aal2" ? "/mfa/desafio" : "/mfa/cadastro"}?proximo=${encodeURIComponent("/notas")}`}
              >
                Confirmar com o código
              </Link>
            </Botao>
          </div>
        ) : tela.situacao === "sem_permissao" ? (
          <FaixaAlerta
            variante="info"
            titulo="As notas não fazem parte da sua função"
          >
            As notas fiscais são do financeiro, da contadora e da diretoria. O
            comercial vê a situação da nota no contrato da família.
          </FaixaAlerta>
        ) : (
          <ListaNotasTela lista={tela.lista} estado={estado} />
        )}
      </div>
    </>
  );
}
