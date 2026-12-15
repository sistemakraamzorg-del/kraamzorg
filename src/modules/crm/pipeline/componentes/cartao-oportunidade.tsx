import type { Papel } from "@/lib/auth/papeis";
import { Selo } from "@/components/ui/selo";
import { formatarData, localidade } from "@/lib/formatacao";
import type { EstadoSensivel, NumeroPipeline } from "@/lib/dados/tipos";
import {
  depoisDoFechamento,
  etiquetasDePendencia,
  temPendenciaDeVenda,
} from "../colunas";
import { ROTULO_SITUACAO_SESSAO } from "../sessao-nao-realizada";
import type { CartaoPipelineTela } from "../tipos";
import { ROTULO_ORIGEM_LEAD } from "../estagios";
import {
  ROTULO_ETIQUETA,
  etiquetaDoEstagio,
} from "../../ficha/lista-familias";
import { EXPLICA_CLASSIFICACAO } from "./detalhe-oportunidade";
import { MenuMover } from "./menu-mover";
import {
  CLASSE_CARTAO,
  CLASSE_RODAPE,
  ETIQUETA_MIUDA,
  IdadeGestacionalCartao,
  PontuacaoCartao,
} from "./visual-quadro";

// Selo discreto: o freio não é etiqueta comercial (auditoria 2, item 16).
const ROTULO_FREIO: Record<Exclude<EstadoSensivel, "normal">, string> = {
  atencao: "Em atenção",
  bloqueio_total: "Em atenção",
  encerrado_sensivel: "Encerrado",
};

/** "Apresentação enviada" só vale enquanto a família ainda está na entrada. */
const ESTAGIOS_ENTRADA = ["novo", "em_conversa_ia", "qualificado"];

/** "Neste estágio desde hoje" / "Neste estágio há 3 dias" (voz.md, seção 5). */
function fraseNoEstagio(tempo: string): string {
  return tempo === "Hoje"
    ? "Neste estágio desde hoje"
    : `Neste estágio ${tempo.charAt(0).toLowerCase()}${tempo.slice(1)}`;
}

/**
 * Cartão compacto da oportunidade (mockup `v-crm`): linha 1 nome e
 * pontuação, linha 2 semanas e bairro, linha 3 selos (classificação,
 * origem e uma só pendência). Tempo no estágio, próximo contato, DPP e as
 * demais pendências ficam na dica de hover e no painel de detalhes.
 *
 * [v4.8] Do fechamento em diante (PRD 7.2) a pontuação sai e a idade
 * gestacional vai para o lugar dela, uma vez só no cartão, até o nascimento
 * ser registrado. Entre o contrato gerado e a venda realizada o cartão leva
 * as duas etiquetas de assinatura e pagamento, lidas dos fatos.
 */
export function CartaoOportunidadePipeline({
  cartao,
  pipeline,
  papeis,
  etapaNaColuna = null,
  aoAbrir,
}: {
  cartao: CartaoPipelineTela;
  pipeline: NumeroPipeline;
  papeis: readonly Papel[];
  /**
   * Nome do estágio do cartão quando a coluna junta vários e ele não é o que
   * dá nome a ela (`etapaDentroDaColuna`). Aparece quando o cartão não tem as
   * etiquetas dos fatos (papel sem o estado, ou sem MFA): vê em que etapa a
   * família está, sem abrir os detalhes.
   */
  etapaNaColuna?: string | null;
  /** Abre o painel de detalhes (clique no cartão ou Enter no nome). */
  aoAbrir?: () => void;
}) {
  const emFreio = cartao.estadoSensivel !== "normal";
  // Perda ou intercorrência (bloqueio total, encerrado sensível): sai a
  // semana da gestação e a palavra de venda (quente, morno, frio) do
  // cartão (DESIGN.md, 11.8 e 11.9).
  const sensivel =
    cartao.estadoSensivel === "bloqueio_total" ||
    cartao.estadoSensivel === "encerrado_sensivel";
  const lugar = localidade(cartao.bairro, cartao.cidade);
  const fechado = pipeline === 2 && depoisDoFechamento(cartao.estagioP2);
  // Depois do nascimento registrado a idade gestacional sai; a linha 2
  // continua dizendo "Nasceu em 16/08".
  // Só o texto em semanas vai para o selo de idade gestacional: depois de 42
  // semanas sem nascimento o texto vira "DPP passou há N dias", que não é
  // idade gestacional e continua na linha 2.
  const igDestaque =
    fechado &&
    !sensivel &&
    !cartao.dataNascimento &&
    /^\d+s/.test(cartao.idadeGestacional ?? "")
      ? cartao.idadeGestacional
      : null;
  const semanas = !sensivel && !igDestaque ? cartao.idadeGestacional : null;
  const mostraNota = !sensivel && !fechado && cartao.score !== null;
  const comPendenciaDeVenda =
    pipeline === 2 && temPendenciaDeVenda(cartao.estagioP2);
  // Família em freio não leva pendência comercial (DESIGN.md, 11.8).
  const etiquetas =
    comPendenciaDeVenda && cartao.pendencias && !emFreio
      ? etiquetasDePendencia(cartao.pendencias)
      : [];

  // Uma só pendência no cartão; o resto vai na dica e nos detalhes.
  const pendencia =
    cartao.estadoSensivel !== "normal"
      ? ({
          texto: ROTULO_FREIO[cartao.estadoSensivel],
          variante: "sensivel",
        } as const)
      : cartao.transferenciaAberta
        ? ({ texto: "Transferência aberta", variante: "aviso" } as const)
        : pipeline === 2 &&
            // nesses estágios quem fala são as etiquetas dos fatos, nunca o estágio
            !comPendenciaDeVenda &&
            etiquetaDoEstagio(cartao.estagioP2, "atendimento")
          ? ({
              texto:
                ROTULO_ETIQUETA[
                  etiquetaDoEstagio(cartao.estagioP2, "atendimento")!
                ],
              variante: "neutro",
            } as const)
          : etapaNaColuna && etiquetas.length === 0
            ? ({ texto: etapaNaColuna, variante: "neutro" } as const)
            : pipeline === 1 &&
              cartao.pdfEnviadoEm &&
              ESTAGIOS_ENTRADA.includes(cartao.estagioP1 ?? "")
            ? ({ texto: "Apresentação enviada", variante: "neutro" } as const)
            : null;

  // Em perda ou intercorrência a origem sai, como na ficha (DESIGN.md, 11.8).
  const origemTexto =
    !sensivel && cartao.origem && cartao.origem !== "desconhecida"
      ? ROTULO_ORIGEM_LEAD[cartao.origem]
      : null;

  const dica = [
    fraseNoEstagio(cartao.tempoNoEstagio),
    cartao.dpp && !sensivel
      ? `DPP ${formatarData(cartao.dpp)} (estimativa)`
      : null,
    cartao.pdfEnviadoEm
      ? `Apresentação enviada em ${formatarData(cartao.pdfEnviadoEm)}`
      : null,
    cartao.transferenciaAberta ? "Transferência aberta" : null,
    emFreio
      ? sensivel
        ? "Nenhuma mensagem automática sai para esta família"
        : "Conteúdo e marketing pausados; os avisos da operação continuam"
      : cartao.proximoContatoEm
        ? `Próximo contato em ${formatarData(cartao.proximoContatoEm)}`
        : null,
  ]
    .filter(Boolean)
    .join(". ");

  return (
    <div
      title={dica}
      // Clique em área livre do cartão abre os detalhes; botões e menus
      // dentro dele seguem com a própria ação. Teclado: botão do nome.
      onClick={(e) => {
        if (!(e.target as HTMLElement).closest("button, a, [role=menuitem]"))
          aoAbrir?.();
      }}
      // O cartão com freio usa o ameixa lavado, nunca areia (areia é da
      // família e da Isadora).
      className={`${CLASSE_CARTAO} ${aoAbrir ? "cursor-pointer" : ""} ${
        emFreio ? "bg-sensivel-lavado border-sensivel-borda" : ""
      }`}
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={aoAbrir}
          aria-label={`Ver detalhes de ${cartao.nomeFamilia}`}
          className="min-h-toque min-w-0 flex-1 truncate text-left text-[12.5px] font-semibold underline-offset-4 hover:underline lg:min-h-6"
        >
          {cartao.nomeFamilia}
        </button>
        <div className="relative flex-none">
          <MenuMover
            cartao={cartao}
            pipeline={pipeline}
            papeis={papeis}
            compacto
          />
        </div>
      </div>
      {semanas || lugar ? (
        <p className="text-tinta-50 mt-[3px] flex flex-wrap gap-1.5 text-[11px]">
          {semanas ? <span className="font-mono">{semanas}</span> : null}
          {semanas && lugar ? <span aria-hidden="true">·</span> : null}
          {lugar ? <span>{lugar}</span> : null}
        </p>
      ) : null}
      {mostraNota ||
      igDestaque ||
      cartao.situacaoSessao ||
      origemTexto ||
      etiquetas.length > 0 ||
      pendencia ? (
        <div className={CLASSE_RODAPE}>
          {igDestaque ? <IdadeGestacionalCartao texto={igDestaque} /> : null}
          {mostraNota && cartao.score !== null ? (
            <PontuacaoCartao
              valor={cartao.score}
              classificacao={cartao.classificacao}
              title={
                cartao.classificacao
                  ? `Pontuação ${cartao.score}. ${EXPLICA_CLASSIFICACAO[cartao.classificacao]}`
                  : "Pontuação do lead"
              }
            />
          ) : null}
          {cartao.situacaoSessao ? (
            <Selo variante="aviso" className={ETIQUETA_MIUDA}>
              {ROTULO_SITUACAO_SESSAO[cartao.situacaoSessao]}
            </Selo>
          ) : null}
          {origemTexto ? (
            <Selo
              title={
                cartao.origemCampanha
                  ? `De onde veio esta família. Campanha: ${cartao.origemCampanha}`
                  : "De onde veio esta família"
              }
              className={ETIQUETA_MIUDA}
            >
              {origemTexto}
            </Selo>
          ) : null}
          {etiquetas.map((e) => (
            <Selo
              key={e.texto}
              variante={e.variante}
              className={ETIQUETA_MIUDA}
            >
              {e.texto}
            </Selo>
          ))}
          {pendencia ? (
            <Selo variante={pendencia.variante} className={ETIQUETA_MIUDA}>
              {pendencia.texto}
            </Selo>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
