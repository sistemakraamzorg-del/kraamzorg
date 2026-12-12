"use client";

import * as React from "react";
import Link from "next/link";
import { Copy, MessageCircle } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { CampoSelecao } from "@/components/ui/campo-selecao";
import { CampoTexto } from "@/components/ui/campo-texto";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import type {
  ClausulasDoPedido,
  PedidoVenda,
} from "@/lib/dados/tipos-contrato";
import { ROTULO_ESTADO_CIVIL } from "@/lib/dados/tipos-contrato";
import { formatarDataHora, formatarMoeda } from "@/lib/formatacao";
import { centavosParaCampo } from "@/modules/financeiro/cobrancas/valor";
import { acaoRegistrarEnvioFormulario } from "@/modules/crm/proposta/acoes";
import { contaDaProposta } from "@/modules/crm/proposta/calculo";
import {
  acaoAprovarEEnviar,
  acaoGerarLinkFicha,
  acaoRevisarPedido,
} from "../acoes";
import { condicaoDaForma } from "../calculo";
import type { EstadoAcaoPedido, ResultadoLinkFicha } from "../estado-acoes";
import { centavosDoCampo } from "../valor";
import { BlocoClausulas } from "./clausulas-contrato";

/**
 * Pedido de venda (ficha, 0051), do lado do comercial: o link da ficha (a
 * família preenche no formulário seguro), a ficha recebida para revisão, a
 * aprovação que solta contrato e link de pagamento juntos, e depois a
 * situação de assinatura e pagamento. Toda conta mostrada é espelho do
 * banco (pedido/calculo.ts); o que vale é o que o banco grava.
 */

const MODELOS = [
  { valor: "padrao", rotulo: "Bebê único" },
  { valor: "gemelar", rotulo: "Gemelar" },
  { valor: "extensao", rotulo: "Extensão" },
] as const;

const FORMAS = [
  { valor: "pix", rotulo: "Pix à vista" },
  { valor: "cartao", rotulo: "Cartão de crédito" },
] as const;

const SITUACAO_FICHA: Record<string, string> = {
  nao_enviado: "O link da ficha ainda não foi gerado.",
  aguardando: "O link da ficha está com a família.",
  vencido: "O link da ficha venceu sem resposta. Gere outro.",
};

export function PainelPedido({
  pedido,
  clausulas = null,
}: {
  pedido: PedidoVenda;
  clausulas?: ClausulasDoPedido | null;
}) {
  const k = pedido.contrato;
  // [v5 6.1] Todo contrato passa pela revisão (forma de pagamento) antes de
  // sair, o da ficha e o da proposta.
  const fichaRecebida = Boolean(pedido.ficha);
  const emRevisao =
    fichaRecebida &&
    (k?.etapa === "aguardando_aprovacao" || k?.etapa === "pronto_para_gerar");
  const enviado =
    k !== null &&
    [
      "gerado",
      "envio_em_andamento",
      "aguardando_assinatura",
      "assinado",
    ].includes(k.etapa);

  return (
    <div className="flex flex-col gap-6">
      {pedido.sensivel ? (
        <FaixaAlerta
          variante="sensivel"
          titulo="Esta família está com o freio acionado ou pediu para não ser contatada"
        >
          Nada do pedido sai enquanto isso valer. O contato é da coordenação,
          pelo nome.
        </FaixaAlerta>
      ) : null}

      {!fichaRecebida && !enviado && pedido.oportunidade ? (
        <BlocoLink pedido={pedido} />
      ) : null}

      {emRevisao && k ? (
        <BlocoRevisao
          key={[
            k.pacoteVersaoId,
            k.formaPagamento,
            k.modelo,
            k.condicoesEspeciais,
            k.conta.totalCentavos,
            k.conta.descontoCentavos,
          ].join("|")}
          pedido={pedido}
        />
      ) : null}

      {emRevisao && clausulas ? (
        <BlocoClausulas familiaId={pedido.familia.id} clausulas={clausulas} />
      ) : null}

      {enviado && k ? <BlocoAndamento pedido={pedido} /> : null}
    </div>
  );
}

function BlocoLink({ pedido }: { pedido: PedidoVenda }) {
  const [paraQuem, definirParaQuem] = React.useState<"propria" | "presente">(
    pedido.oportunidade?.paraQuem === "presente" ? "presente" : "propria",
  );
  const [gerado, definirGerado] = React.useState<Extract<
    ResultadoLinkFicha,
    { ok: true }
  > | null>(null);
  const [erro, definirErro] = React.useState<string | null>(null);
  const [aviso, definirAviso] = React.useState<string | null>(null);
  const [gerando, iniciarGeracao] = React.useTransition();
  const [registrando, iniciarRegistro] = React.useTransition();
  const temGestante = pedido.pessoas.some((p) => p.papel === "mae");
  const situacao = pedido.contrato?.formulario.situacao ?? "nao_enviado";

  function gerar(formulario: FormData) {
    definirErro(null);
    definirAviso(null);
    iniciarGeracao(async () => {
      const r = await acaoGerarLinkFicha(formulario);
      if (r.ok) definirGerado(r);
      else definirErro(r.erro);
    });
  }

  function registrarEnvio() {
    if (!gerado?.tarefaId) return;
    iniciarRegistro(async () => {
      const r = await acaoRegistrarEnvioFormulario(
        gerado.tarefaId!,
        pedido.familia.id,
      );
      if (r.erro) definirErro(r.erro);
      else {
        definirAviso(r.sucesso ?? null);
        definirGerado(null);
      }
    });
  }

  return (
    <section className="rounded-3 bg-superficie shadow-1 flex flex-col gap-4 p-5 lg:p-6">
      <h2 className="text-3 text-texto font-semibold">Ficha de pedido</h2>
      <p className="text-corpo text-texto-2">
        {SITUACAO_FICHA[situacao] ?? SITUACAO_FICHA.nao_enviado}{" "}
        {pedido.contrato?.formulario.expiraEm
          ? `Vale até ${formatarDataHora(pedido.contrato.formulario.expiraEm)}.`
          : null}
      </p>

      {erro ? (
        <FaixaAlerta variante="erro" titulo="O link não saiu">
          {erro}
        </FaixaAlerta>
      ) : null}
      {aviso ? (
        <FaixaAlerta variante="sucesso" titulo="Tudo certo">
          {aviso}
        </FaixaAlerta>
      ) : null}

      {gerado ? (
        <div className="rounded-3 bg-areia-clara flex flex-col gap-3 p-4">
          {gerado.enviadoAutomatico ? (
            <p className="text-corpo text-texto">
              Enviado à família pelo WhatsApp da Kraamzorg.
            </p>
          ) : null}
          <p className="text-corpo text-texto whitespace-pre-line">
            {gerado.texto}
          </p>
          {gerado.motivoSemWhatsapp ? (
            <p className="text-apoio text-texto-2">
              {gerado.motivoSemWhatsapp}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {gerado.whatsapp ? (
              <Botao asChild tamanho="compacto">
                <a href={gerado.whatsapp} target="_blank" rel="noreferrer">
                  <MessageCircle className="size-4" aria-hidden="true" />
                  Abrir no WhatsApp
                </a>
              </Botao>
            ) : null}
            <Botao
              variante="secundario"
              tamanho="compacto"
              onClick={() => void navigator.clipboard?.writeText(gerado.texto)}
            >
              <Copy className="size-4" aria-hidden="true" />
              Copiar o texto
            </Botao>
            {gerado.tarefaId ? (
              <Botao
                variante="secundario"
                tamanho="compacto"
                carregando={registrando}
                onClick={registrarEnvio}
              >
                Enviei
              </Botao>
            ) : null}
          </div>
        </div>
      ) : (
        <form action={gerar} className="flex flex-col gap-4">
          <input type="hidden" name="familiaId" value={pedido.familia.id} />
          <input
            type="hidden"
            name="oportunidadeId"
            value={pedido.oportunidade?.id ?? ""}
          />
          <CampoSelecao
            rotulo="Para quem é o acompanhamento"
            name="paraQuem"
            value={paraQuem}
            onChange={(e) =>
              definirParaQuem(
                e.target.value === "presente" ? "presente" : "propria",
              )
            }
            opcoes={[
              { valor: "propria", rotulo: "Para a própria família" },
              { valor: "presente", rotulo: "Presente de outra pessoa" },
            ]}
          />
          {paraQuem === "presente" ? (
            <CampoTexto
              rotulo="Nome de quem presenteia"
              name="pagadorNome"
              maxLength={160}
              autoComplete="off"
            />
          ) : null}
          {!temGestante ? (
            <CampoTexto
              rotulo="Nome da gestante"
              name="gestanteNome"
              maxLength={160}
              autoComplete="off"
            />
          ) : null}
          <Botao type="submit" className="self-start" carregando={gerando}>
            {situacao === "nao_enviado"
              ? "Gerar o link da ficha"
              : "Gerar um novo link"}
          </Botao>
        </form>
      )}
    </section>
  );
}

function BlocoRevisao({ pedido }: { pedido: PedidoVenda }) {
  const k = pedido.contrato!;
  const ficha = pedido.ficha!;
  const [estado, revisar, salvando] = React.useActionState<
    EstadoAcaoPedido,
    FormData
  >(acaoRevisarPedido, {});
  const [envio, definirEnvio] = React.useState<EstadoAcaoPedido>({});
  const [enviando, iniciarEnvio] = React.useTransition();
  const [pacoteId, definirPacoteId] = React.useState(k.pacoteVersaoId);
  const [forma, definirForma] = React.useState(k.formaPagamento ?? "pix");
  const [taxa, definirTaxa] = React.useState(
    centavosParaCampo(k.conta.taxaCentavos),
  );
  // Desconto manual salvo antes aparece no campo; vazio é o da regra.
  const [desconto, definirDesconto] = React.useState(() => {
    const salvo = pedido.pacotes.find(
      (p) => p.pacoteVersaoId === k.pacoteVersaoId,
    );
    const regra = salvo
      ? condicaoDaForma(
          salvo.valorCentavos,
          k.formaPagamento ?? "pix",
          pedido.pixDescontoPct,
          salvo.parcelasMaxSemJuros,
        ).descontoCentavos
      : null;
    return regra !== null && regra !== k.conta.descontoCentavos
      ? centavosParaCampo(k.conta.descontoCentavos)
      : "";
  });
  // Revisão com mudança não salva: aprovar valeria o que está gravado.
  const [editado, definirEditado] = React.useState(false);

  const pacote = pedido.pacotes.find((p) => p.pacoteVersaoId === pacoteId);
  const taxaCentavos = centavosDoCampo(taxa);
  const descontoCentavos = centavosDoCampo(desconto);
  const previa =
    pacote && taxaCentavos !== "invalido" && descontoCentavos !== "invalido"
      ? (() => {
          const c = condicaoDaForma(
            pacote.valorCentavos,
            forma,
            pedido.pixDescontoPct,
            pacote.parcelasMaxSemJuros,
          );
          return contaDaProposta(
            pacote.valorCentavos,
            taxaCentavos ?? 0,
            descontoCentavos ?? c.descontoCentavos,
            c.parcelas,
          );
        })()
      : null;
  const conta = k.conta;

  function aprovarEEnviar() {
    definirEnvio({});
    iniciarEnvio(async () => {
      definirEnvio(await acaoAprovarEEnviar(pedido.familia.id, k.id));
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="rounded-3 bg-superficie shadow-1 flex flex-col gap-5 p-5 lg:p-6">
        <h2 className="text-3 text-texto font-semibold">
          A ficha chegou: confira antes de aprovar
        </h2>
        <dl className="text-corpo grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
          <dt className="text-texto-2">Contratante</dt>
          <dd className="text-texto">{ficha.contratante.nome}</dd>
          <dt className="text-texto-2">CPF</dt>
          <dd className="text-texto">
            {ficha.contratante.cpf ?? "Não informado"}
          </dd>
          <dt className="text-texto-2">Estado civil</dt>
          <dd className="text-texto">
            {ficha.contratante.estadoCivil
              ? ROTULO_ESTADO_CIVIL[ficha.contratante.estadoCivil]
              : "Não informado"}
          </dd>
          <dt className="text-texto-2">Profissão</dt>
          <dd className="text-texto">
            {ficha.contratante.profissao ?? "Não informada"}
          </dd>
          <dt className="text-texto-2">Cidade</dt>
          <dd className="text-texto">
            {[ficha.contratante.cidade, ficha.contratante.uf]
              .filter(Boolean)
              .join("/") || "Não informada"}
          </dd>
          {ficha.pagador ? (
            <>
              <dt className="text-texto-2">Quem paga</dt>
              <dd className="text-texto">{ficha.pagador.nome}</dd>
            </>
          ) : null}
        </dl>

        <form
          action={revisar}
          onChange={() => definirEditado(true)}
          className="flex flex-col gap-4"
        >
          <input type="hidden" name="familiaId" value={pedido.familia.id} />
          <input type="hidden" name="contratoId" value={k.id} />
          <CampoSelecao
            rotulo="Pacote"
            name="pacoteVersaoId"
            value={pacoteId}
            onChange={(e) => definirPacoteId(e.target.value)}
            opcoes={pedido.pacotes.map((p) => ({
              valor: p.pacoteVersaoId,
              rotulo: `${p.nome}, ${p.dias} dias, ${formatarMoeda(p.valorCentavos)}`,
            }))}
          />
          <CampoSelecao
            rotulo="Forma de pagamento"
            name="formaPagamento"
            value={forma}
            onChange={(e) =>
              definirForma(e.target.value === "cartao" ? "cartao" : "pix")
            }
            opcoes={FORMAS}
          />
          <CampoSelecao
            rotulo="Modelo do contrato"
            name="modelo"
            defaultValue={k.modelo ?? "padrao"}
            opcoes={MODELOS}
          />
          <div className="tablet:grid-cols-2 grid gap-4">
            <CampoTexto
              rotulo="Taxa de deslocamento (R$)"
              name="taxa"
              inputMode="decimal"
              value={taxa}
              onChange={(e) => definirTaxa(e.target.value)}
              erro={
                taxaCentavos === "invalido"
                  ? "Use reais, como 350,00."
                  : undefined
              }
            />
            <CampoTexto
              rotulo="Desconto (R$)"
              name="desconto"
              inputMode="decimal"
              opcional
              descricao="Em branco: o desconto da forma (Pix)."
              value={desconto}
              onChange={(e) => definirDesconto(e.target.value)}
              erro={
                descontoCentavos === "invalido"
                  ? "Use reais, como 200,00."
                  : undefined
              }
            />
          </div>
          <CampoTexto
            rotulo="Condições especiais"
            name="condicoesEspeciais"
            multilinha
            linhas={3}
            maxLength={2000}
            opcional
            defaultValue={k.condicoesEspeciais ?? ""}
            descricao="Vai impressa no contrato, na cláusula do pagamento."
          />
          <CampoTexto
            rotulo="Motivo da revisão"
            name="motivo"
            maxLength={200}
            descricao="Fica registrado no histórico, sem aparecer para a família."
          />
          {estado.erro ? (
            <FaixaAlerta variante="erro" titulo="A revisão não foi salva">
              {estado.erro}
            </FaixaAlerta>
          ) : null}
          {estado.sucesso ? (
            <FaixaAlerta variante="sucesso" titulo="Revisão salva">
              {estado.sucesso}
            </FaixaAlerta>
          ) : null}
          <Botao
            type="submit"
            variante="secundario"
            className="self-start"
            carregando={salvando}
          >
            Salvar a revisão
          </Botao>
        </form>
      </section>

      <aside className="rounded-3 bg-areia-clara flex flex-col gap-4 p-5">
        <h2 className="text-3 text-texto font-semibold">Resumo do pedido</h2>
        <ResumoConta
          valor={conta.valorCentavos}
          desconto={conta.descontoCentavos}
          taxa={conta.taxaCentavos}
          total={conta.totalCentavos}
          parcelas={conta.parcelas}
        />
        {previa && previa.totalCentavos !== conta.totalCentavos ? (
          <p className="text-apoio text-texto-2">
            Com a revisão em edição, o total passa a{" "}
            {formatarMoeda(previa.totalCentavos)}. Salve para valer.
          </p>
        ) : null}
        {k.aprovadoEm ? (
          <p className="text-apoio text-texto-2">
            Aprovado por {k.aprovadoPorNome ?? "alguém da equipe"} em{" "}
            {formatarDataHora(k.aprovadoEm)}.
          </p>
        ) : null}
        {envio.erro ? (
          <FaixaAlerta variante="erro" titulo="Parou no meio">
            {envio.erro} O que já saiu fica; tocar de novo continua de onde
            parou.
          </FaixaAlerta>
        ) : null}
        {envio.sucesso ? (
          <FaixaAlerta variante="sucesso" titulo="Pedido aprovado">
            {envio.sucesso}
          </FaixaAlerta>
        ) : null}
        <Botao
          largaTotal
          carregando={enviando}
          rotuloCarregando="Enviando"
          disabled={pedido.sensivel || editado || !k.formaPagamento}
          onClick={aprovarEEnviar}
        >
          Aprovar e enviar
        </Botao>
        {!k.formaPagamento ? (
          <p className="text-apoio text-texto-2">
            Escolha a forma de pagamento e salve a revisão: ela define o valor
            que vai escrito no contrato e o link de pagamento.
          </p>
        ) : null}
        {editado ? (
          <p className="text-apoio text-texto-2">
            Salve a revisão antes de aprovar: a aprovação vale o que está
            gravado.
          </p>
        ) : null}
      </aside>
    </div>
  );
}

function BlocoAndamento({ pedido }: { pedido: PedidoVenda }) {
  const k = pedido.contrato!;
  const c = pedido.cobranca;
  const [envio, definirEnvio] = React.useState<EstadoAcaoPedido>({});
  const [enviando, iniciarEnvio] = React.useTransition();
  const assinado = k.etapa === "assinado";
  const pago = c?.status === "paga";
  const pendente = k.aprovadoEm && (k.etapa === "gerado" || !c || !c.temLink);

  return (
    <section className="rounded-3 bg-superficie shadow-1 flex flex-col gap-4 p-5 lg:p-6">
      <h2 className="text-3 text-texto font-semibold">
        {assinado && pago
          ? "Venda realizada"
          : "A venda se realiza com o contrato assinado e o pagamento confirmado"}
      </h2>
      <ul className="text-corpo text-texto flex flex-col gap-2">
        <li>
          Contrato:{" "}
          {assinado
            ? `assinado em ${formatarDataHora(k.assinadoEm ?? "")}`
            : k.etapa === "gerado"
              ? "gerado, ainda não enviado"
              : "enviado, aguardando as assinaturas"}
        </li>
        <li>
          Pagamento:{" "}
          {pago
            ? `confirmado em ${formatarDataHora(c?.pagoEm ?? "")}`
            : c?.temLink
              ? "link enviado, aguardando o pagamento"
              : "link ainda não gerado"}
        </li>
      </ul>
      <ResumoConta
        valor={k.conta.valorCentavos}
        desconto={k.conta.descontoCentavos}
        taxa={k.conta.taxaCentavos}
        total={k.conta.totalCentavos}
        parcelas={k.conta.parcelas}
      />
      {envio.erro ? (
        <FaixaAlerta variante="erro" titulo="Parou no meio">
          {envio.erro}
        </FaixaAlerta>
      ) : null}
      {envio.sucesso ? (
        <FaixaAlerta variante="sucesso" titulo="Tudo certo">
          {envio.sucesso}
        </FaixaAlerta>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {pendente ? (
          <Botao
            carregando={enviando}
            onClick={() =>
              iniciarEnvio(async () =>
                definirEnvio(await acaoAprovarEEnviar(pedido.familia.id, k.id)),
              )
            }
          >
            Continuar o envio
          </Botao>
        ) : null}
        <Botao asChild variante="secundario">
          <Link href={`/familias/${pedido.familia.id}/contrato`}>
            Ver o contrato
          </Link>
        </Botao>
      </div>
    </section>
  );
}

function ResumoConta({
  valor,
  desconto,
  taxa,
  total,
  parcelas,
}: {
  valor: number;
  desconto: number;
  taxa: number;
  total: number;
  parcelas: number;
}) {
  return (
    <dl className="text-corpo grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1">
      <dt className="text-texto-2">Pacote</dt>
      <dd className="text-texto text-right">{formatarMoeda(valor)}</dd>
      {desconto > 0 ? (
        <>
          <dt className="text-texto-2">Desconto</dt>
          <dd className="text-texto text-right">{formatarMoeda(-desconto)}</dd>
        </>
      ) : null}
      {taxa > 0 ? (
        <>
          <dt className="text-texto-2">Taxa de deslocamento</dt>
          <dd className="text-texto text-right">{formatarMoeda(taxa)}</dd>
        </>
      ) : null}
      <dt className="text-texto font-semibold">Total</dt>
      <dd className="text-texto text-right font-semibold">
        {formatarMoeda(total)}
      </dd>
      <dt className="text-texto-2">Forma</dt>
      <dd className="text-texto text-right">
        {parcelas > 1 ? `até ${parcelas}x sem juros` : "à vista"}
      </dd>
    </dl>
  );
}
