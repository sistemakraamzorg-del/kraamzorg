import type { Metadata } from "next";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { BarraPeriodo } from "@/components/blocos/barra-periodo";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import { resolverPeriodo, type BuscaPeriodo } from "@/lib/periodo";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import {
  LIMITE_COBRANCAS,
  obterTelaListaCobrancas,
  situacaoDaBusca,
  type TelaListaCobrancas,
} from "@/modules/financeiro/cobrancas/dados";
import { ListaCobrancasTela } from "@/modules/financeiro/cobrancas/componentes/lista-cobrancas";

export const metadata: Metadata = { title: "Cobranças · Kraamzorg OS" };

/**
 * Cobranças pela InfinitePay (P32): o que espera pagamento, o que venceu e
 * o que já foi pago, com o link de cada uma. Financeiro e diretoria, em
 * AAL2 (PRD 13). Período padrão "Este mês" (fechamento mensal); a situação
 * escolhida segue junto nos links da barra.
 */
export default async function PaginaCobrancas({
  searchParams,
}: {
  searchParams: Promise<BuscaPeriodo & { situacao?: string }>;
}) {
  const busca = await searchParams;
  const situacao = situacaoDaBusca(busca.situacao);
  const hoje = hojeBrasilia();
  const periodo = resolverPeriodo(busca, "mes", hoje);
  const usuario = await exigirSessao("/cobrancas");

  let tela: TelaListaCobrancas | null = null;
  try {
    tela = await obterTelaListaCobrancas(usuario, situacao, periodo);
  } catch (erro) {
    console.error(
      "[tela-erro] /cobrancas",
      erro instanceof Error ? erro.message : erro,
    );
    tela = null;
  }

  return (
    <>
      <CabecalhoTela
        titulo="Cobranças"
        lateral={
          <BarraPeriodo
            caminho="/cobrancas"
            periodo={periodo}
            busca={situacao ? { situacao } : {}}
            hoje={hoje}
          />
        }
      />
      <div className="flex flex-col gap-3.5 pt-6">
        {!tela ? (
          <FaixaAlerta variante="erro" titulo="As cobranças não abriram agora">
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
              As cobranças mostram valores e pagamentos, por isso pedem o código
              do aplicativo de verificação antes de abrir.
            </p>
            <Botao
              asChild
              variante="secundario"
              tamanho="compacto"
              className="self-start"
            >
              <Link
                href={`${usuario.aalPossivel === "aal2" ? "/mfa/desafio" : "/mfa/cadastro"}?proximo=${encodeURIComponent("/cobrancas")}`}
              >
                Confirmar com o código
              </Link>
            </Botao>
          </div>
        ) : tela.situacao === "sem_permissao" ? (
          <FaixaAlerta
            variante="info"
            titulo="As cobranças não fazem parte da sua função"
          >
            As cobranças são do financeiro e da diretoria. O comercial vê a
            situação de cada uma no contrato da família.
          </FaixaAlerta>
        ) : (
          <>
            {tela.truncada ? (
              <FaixaAlerta
                variante="info"
                titulo={`Mostrando as ${LIMITE_COBRANCAS} cobranças mais recentes`}
              >
                As pagas mais antigas ficaram de fora, então o resumo e a
                comparação com o período anterior podem estar incompletos.
              </FaixaAlerta>
            ) : null}
            <ListaCobrancasTela
              lista={tela.lista}
              todas={tela.todas}
              anterior={tela.anterior}
              situacao={situacao}
              periodo={periodo}
            />
          </>
        )}
      </div>
    </>
  );
}
