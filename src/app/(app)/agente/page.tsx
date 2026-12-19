import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { AbasPilula } from "@/components/ui/abas-pilula";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import { listarConversasTela } from "@/modules/agente/conversas/dados";
import { obterConversaTela } from "@/modules/agente/conversa-detalhe/dados";
import type { ConversaDetalheTela } from "@/modules/agente/conversa-detalhe/dados";
import { listarFilaTela } from "@/modules/agente/transferencias/dados";
import type {
  ConversaComPausa,
  TransferenciaTela,
} from "@/modules/agente/tipos";
import { obterBaseConhecimentoTela } from "@/modules/agente/base-conhecimento/dados";
import { PainelBaseConhecimento } from "@/modules/agente/base-conhecimento/componentes/painel-base-conhecimento";
import {
  obterLimiarAmostra,
  obterMetricasTela,
} from "@/modules/agente/metricas/dados";
import { BarraPeriodo } from "@/components/blocos/barra-periodo";
import { buscaDoPeriodo, resolverPeriodo } from "@/lib/periodo";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import { ultimaMensagemEm } from "@/lib/dados/tipos";
import { obterRegraRetomadaTela } from "@/modules/agente/regras-retomada/dados";
import { PainelRegraRetomada } from "@/modules/agente/regras-retomada/componentes/painel-regra-retomada";
import { Cartao } from "@/components/ui/cartao";
import { SecaoWhatsapp } from "@/modules/configuracoes/componentes/secao-whatsapp";
import {
  AbaConversas,
  AbaHandoffs,
  AbaLimites,
  AbaMetricas,
  AbaSolicitacoes,
} from "@/modules/agente/abas/abas-isadora";

export const metadata: Metadata = { title: "Isadora · Kraamzorg OS" };

const ABAS = [
  "conversas",
  "handoffs",
  "solicitacoes",
  "metricas",
  "limites",
] as const;
type Aba = (typeof ABAS)[number];

const sucesso = <T,>(v: T) => ({ ok: true as const, v });
const falha = () => ({ ok: false as const, v: null });

/**
 * Tela da Isadora (P27; PRD 11) nas abas do HTML da cliente: Conversas,
 * Handoffs, Solicitações, Métricas, Limites e FAQs. A aba mora na URL
 * (`?aba=`). [v4.5] O modo, a lista de teste, as pausas e a janela de
 * retomada são parâmetros do agente, mantidos pela equipe de implantação.
 * A pausa e o "devolver à Isadora" ficam na conversa, e a fila completa em
 * `/conversas?filtro=esperando`. Dono: P27.
 */
export default async function PaginaAgente({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sessao = await exigirSessao("/agente");
  const ehDiretoria = sessao.papeis.includes("diretoria");
  const pesquisa = await searchParams;
  const bruto = Array.isArray(pesquisa.aba) ? pesquisa.aba[0] : pesquisa.aba;
  const aba: Aba = ABAS.find((a) => a === bruto) ?? "conversas";
  const pedida = Array.isArray(pesquisa.c) ? pesquisa.c[0] : pesquisa.c;
  // Só a aba Números tem métrica com data; as abas levam o período nos links.
  const periodo = resolverPeriodo(pesquisa, "30d");
  const comPeriodo = buscaDoPeriodo(periodo);

  // [v4.8, ação 52] Nada aqui espera o que não precisa: a conversa pedida
  // pela URL e os dados da aba saem junto com as duas listas, em vez de em
  // fila depois delas. Cada consulta continua falhando sozinha.
  const pedidaValida =
    aba === "conversas" && pedida && z.uuid().safeParse(pedida).success
      ? pedida
      : null;
  const detalhePedidoP = pedidaValida
    ? obterConversaTela(pedidaValida).catch(() => null)
    : null;
  const metricasP =
    aba === "metricas"
      ? Promise.all([
          obterMetricasTela(periodo.desde, periodo.ate).then(sucesso, falha),
          // A comparação é um extra: se falhar, a tela segue sem ela.
          obterMetricasTela(periodo.anterior.desde, periodo.anterior.ate).catch(
            () => null,
          ),
          obterLimiarAmostra().catch(() => null),
        ])
      : null;
  const limitesP =
    aba === "limites"
      ? Promise.all([
          obterRegraRetomadaTela().then(sucesso, falha),
          obterBaseConhecimentoTela().then(sucesso, falha),
        ])
      : null;

  const [conversasR, filaR] = await Promise.all([
    listarConversasTela().then(
      (v) => sucesso<ConversaComPausa[]>(v),
      () => ({ ok: false as const, v: null as ConversaComPausa[] | null }),
    ),
    listarFilaTela().then(
      (v) => sucesso<TransferenciaTela[]>(v),
      () => ({ ok: false as const, v: null as TransferenciaTela[] | null }),
    ),
  ]);
  const conversas = conversasR.v;
  const fila = filaR.v;
  const contar = (s: ConversaComPausa["situacao"]) =>
    conversas ? conversas.filter((c) => c.situacao === s).length : null;
  const recentes = (conversas ?? [])
    .filter((c) => c.situacao !== "nao_lead")
    .sort((a, b) =>
      (ultimaMensagemEm(b) ?? "").localeCompare(ultimaMensagemEm(a) ?? ""),
    )
    .slice(0, 12);

  let selecionadaId: string | null = null;
  let detalhe: ConversaDetalheTela | null = null;
  if (aba === "conversas" && recentes.length > 0) {
    const valida = pedidaValida
      ? recentes.find((c) => c.id === pedidaValida)
      : undefined;
    selecionadaId = (valida ?? recentes[0])?.id ?? null;
    // A conversa pedida já foi buscada junto com as listas; só a primeira da
    // lista (sem pedido na URL, ou pedido fora das recentes) busca agora.
    if (selecionadaId)
      detalhe =
        valida && detalhePedidoP
          ? await detalhePedidoP
          : await obterConversaTela(selecionadaId).catch(() => null);
  }

  let painel: React.ReactNode = null;
  let faltouAlgo = !conversasR.ok || !filaR.ok;

  if (metricasP) {
    const [metricasR, anterior, limiar] = await metricasP;
    painel = (
      <AbaMetricas
        contadores={{
          esperando: fila ? fila.length : null,
          isadora: contar("isadora"),
          equipe: contar("equipe"),
          pausada: contar("pausada"),
        }}
        metricas={metricasR.v}
        anterior={anterior}
        limiarAmostra={limiar}
      />
    );
  } else if (limitesP) {
    const [regraR, baseR] = await limitesP;
    const vazio = (t: string) => (
      <p className="text-tinta-50 text-[12.5px]">{t}</p>
    );
    painel = (
      <AbaLimites
        ajustes={
          <p className="text-tinta-70 text-[12.5px] leading-[1.6]">
            Os horários em que ela responde, os números de teste, as pausas, a
            retomada e a agenda são ajustados pela equipe técnica, fora do
            sistema, para a Isadora nunca falar com uma família por um número
            trocado sem querer. Para pedir uma mudança, fale com a equipe
            técnica.
          </p>
        }
        retomada={
          <div className="flex flex-col gap-3">
            <p className="text-tinta-50 text-[11.5px]">
              A Isadora manda uma única mensagem para retomar a conversa. As
              retomadas de 3 e de 14 dias depois viram tarefa para a equipe.
            </p>
            {regraR.v ? (
              <PainelRegraRetomada regra={regraR.v} />
            ) : (
              vazio("Não foi possível carregar esta regra agora.")
            )}
          </div>
        }
        base={
          baseR.v ? (
            <PainelBaseConhecimento base={baseR.v} podeAprovar={ehDiretoria} />
          ) : (
            vazio("Não foi possível carregar a base agora.")
          )
        }
      />
    );
  } else if (aba === "handoffs") {
    painel = <AbaHandoffs fila={fila} />;
  } else if (aba === "solicitacoes") {
    painel = <AbaSolicitacoes />;
    faltouAlgo = false;
  } else {
    painel = (
      <AbaConversas
        conversas={recentes.length > 0 ? recentes : conversas}
        selecionadaId={selecionadaId}
        detalhe={detalhe}
      />
    );
  }

  return (
    <>
      <CabecalhoTela
        sobretitulo="Atendimento"
        titulo="Isadora"
        subtitulo="Quem espera uma resposta da equipe e como estão as conversas."
        lateral={
          <>
            {aba === "metricas" ? (
              <BarraPeriodo
                caminho="/agente"
                periodo={periodo}
                busca={pesquisa}
                hoje={hojeBrasilia()}
              />
            ) : null}
            <Botao asChild tamanho="compacto">
              <Link href="/conversas?filtro=esperando">Ver quem espera</Link>
            </Botao>
          </>
        }
      />
      <div className="flex flex-col gap-3.5 pt-5">
        {/* Número desconectado aparece aqui para a diretoria, já com o QR code;
            conectado e em dia, o cartão some. */}
        {ehDiretoria ? <CartaoConexao /> : null}
        {faltouAlgo ? (
          <FaixaAlerta variante="erro" titulo="Alguma parte não carregou agora">
            Confira a conexão e recarregue a página. Se continuar, avise a
            equipe técnica.
          </FaixaAlerta>
        ) : null}
        <AbasPilula
          rotulo="Seções da Isadora"
          ativa={aba}
          larga="celular"
          abas={[
            {
              valor: "conversas",
              rotulo: "Conversas",
              href: `/agente?aba=conversas&${comPeriodo}`,
            },
            {
              valor: "handoffs",
              rotulo: "Transferências",
              href: `/agente?aba=handoffs&${comPeriodo}`,
              contador: fila ? fila.length : undefined,
            },
            {
              valor: "solicitacoes",
              rotulo: "Solicitações",
              href: `/agente?aba=solicitacoes&${comPeriodo}`,
            },
            {
              valor: "metricas",
              rotulo: "Números",
              href: `/agente?aba=metricas&${comPeriodo}`,
            },
            {
              valor: "limites",
              rotulo: "O que ela responde",
              href: `/agente?aba=limites&${comPeriodo}`,
            },
          ]}
        />
        {painel}
      </div>
    </>
  );
}

function CartaoConexao() {
  return (
    <Cartao variante="plano" className="empty:hidden">
      <SecaoWhatsapp compacta />
    </Cartao>
  );
}
