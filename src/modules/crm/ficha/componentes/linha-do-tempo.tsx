import { Lock } from "lucide-react";
import { MantaDobrada } from "@/components/ilustracoes";
import { Card, CardBody, CardHead } from "@/components/mockup";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { formatarDataHora } from "@/lib/formatacao";
import { cn } from "@/lib/utils";
import type { EventoTela } from "../tipos";
import { rotuloTipoEvento } from "../rotulos";

/**
 * Linha do tempo da ficha (P16 item 1; DESIGN.md seção 6, protótipo
 * `comercial-ficha.html`, classe `c4-linha`): a régua como espinha, marcos
 * na vertical. Os eventos restritos já chegam filtrados por quem pode ver
 * (o repositório da fundação decide); este componente só desenha o que
 * recebeu, com o título já em frase (`tituloEvento`, em `dados.ts`).
 */
export function LinhaDoTempo({
  eventos,
  emLuto = false,
  semTom = emLuto,
}: {
  eventos: EventoTela[];
  /**
   * Família em bloqueio total ou encerrada em estado sensível: o vazio sai
   * sem contorno tracejado e sem "ainda" (DESIGN.md 11.5 e 11.8: tracejado
   * quer dizer "ainda não" e nunca aparece em luto, onde nada está
   * pendente).
   */
  emLuto?: boolean;
  /** Freio puxado em qualquer estado: blocos sem tom de apoio. */
  semTom?: boolean;
}) {
  if (eventos.length === 0 && emLuto) {
    return (
      <p className="text-corpo text-texto-2">
        Nenhum marco registrado para esta família.
      </p>
    );
  }
  if (eventos.length === 0) {
    return (
      <EstadoVazio
        semTom={semTom}
        ilustracao={semTom ? undefined : <MantaDobrada tamanho={104} />}
        titulo="Nenhum marco registrado ainda"
        texto="O que acontece com esta família entra aqui, do mais recente para o mais antigo."
      />
    );
  }

  // Linha do tempo do mockup (`.tl`): espinha fina, um ponto por marco,
  // data em mono, título em 12,5 px. O mais recente é o "agora" (ponto de
  // sucesso com anel); os outros, o que já aconteceu (dourado). Em luto,
  // nada de tom: pontos em ameixa (DESIGN.md, 11.8).
  return (
    <Card>
      <CardHead
        titulo="Jornada completa"
        direita={`${eventos.length} ${eventos.length === 1 ? "evento" : "eventos"}`}
      />
      <CardBody>
        <ol
          className="before:bg-fio-2 relative pl-[22px] before:absolute before:top-[5px] before:bottom-[5px] before:left-[5px] before:w-px before:content-['']"
          aria-label="Marcos da família"
        >
          {eventos.map((evento, i) => (
            <li
              key={evento.id}
              className={cn(
                "relative pb-[15px] last:pb-0",
                "before:absolute before:top-1 before:-left-[21px] before:size-[9px] before:rounded-full before:border-[1.5px] before:content-['']",
                semTom
                  ? "before:border-sensivel before:bg-sensivel"
                  : i === 0
                    ? "before:border-sucesso before:bg-sucesso before:shadow-[0_0_0_3px_var(--sucesso-lavado)]"
                    : "before:border-dourado before:bg-dourado",
              )}
            >
              <div className="text-tinta-50 font-mono text-[10.5px] tabular-nums">
                {formatarDataHora(evento.criadoEm) ?? evento.criadoEm}
              </div>
              <div className="mt-px flex items-center gap-1.5 text-[12.5px]">
                {evento.restrito ? (
                  <Lock
                    aria-hidden="true"
                    className="text-tinta-50 size-3.5 shrink-0"
                  />
                ) : null}
                {evento.titulo || rotuloTipoEvento(evento.tipo)}
              </div>
              <RespostasFormulario evento={evento} />
              <OrigemCampanha evento={evento} />
              {evento.restrito ? (
                <div className="text-tinta-50 text-[11px]">
                  Evento restrito, visível só para a coordenação e a diretoria.
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      </CardBody>
    </Card>
  );
}

/**
 * [0102, D-37] Respostas do formulário do site, campo a campo, como chegaram.
 * Texto do formulário é dado de quem preencheu: só texto, nunca HTML.
 */
function RespostasFormulario({ evento }: { evento: EventoTela }) {
  if (evento.tipo !== "formulario_site") return null;
  const dados = (evento.dados ?? null) as { formulario?: unknown; respostas?: unknown } | null;
  const respostas =
    dados?.respostas && typeof dados.respostas === "object" && !Array.isArray(dados.respostas)
      ? Object.entries(dados.respostas as Record<string, unknown>).filter(([, v]) => typeof v === "string")
      : [];
  if (respostas.length === 0) return null;
  return (
    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11.5px]">
      {typeof dados?.formulario === "string" ? (
        <>
          <dt className="text-tinta-50">Formulário</dt>
          <dd className="text-texto break-words">{dados.formulario}</dd>
        </>
      ) : null}
      {respostas.map(([campo, valor]) => (
        <div key={campo} className="contents">
          <dt className="text-tinta-50">{campo}</dt>
          <dd className="text-texto break-words">{valor as string}</dd>
        </div>
      ))}
    </dl>
  );
}

const ROTULO_UTM: [chave: string, rotulo: string][] = [
  ["utm_source", "Fonte"],
  ["utm_medium", "Meio"],
  ["utm_campaign", "Campanha"],
  ["utm_content", "Anúncio"],
  ["utm_term", "Termo"],
  // [0116, D-42] anúncio de clique para o WhatsApp
  ["anuncio_titulo", "Título do anúncio"],
  ["anuncio_id", "Código do anúncio"],
  ["anuncio_url", "Link do anúncio"],
];

// [0116, D-42] Identificador de clique: mostra de quem é, nunca o código em si.
const ROTULO_CLIQUE: [chave: string, rotulo: string][] = [
  ["fbclid", "Meta (fbclid)"],
  ["gclid", "Google (gclid)"],
  ["gbraid", "Google (gbraid)"],
  ["wbraid", "Google (wbraid)"],
  ["ctwa_clid", "Anúncio que abre o WhatsApp"],
];

/**
 * [0109, D-39] Canal e UTM do evento de origem: de que link e de que campanha
 * a família chegou. Só texto, nunca HTML.
 */
function OrigemCampanha({ evento }: { evento: EventoTela }) {
  if (evento.tipo !== "origem") return null;
  const dados = (evento.dados ?? null) as { canal?: unknown; utm?: unknown } | null;
  const utm =
    dados?.utm && typeof dados.utm === "object" && !Array.isArray(dados.utm)
      ? (dados.utm as Record<string, unknown>)
      : {};
  const linhas = ROTULO_UTM.filter(([chave]) => typeof utm[chave] === "string");
  const cliques = ROTULO_CLIQUE.filter(([chave]) => typeof utm[chave] === "string").map(([, rotulo]) => rotulo);
  if (typeof dados?.canal !== "string" && linhas.length === 0 && cliques.length === 0) return null;
  return (
    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11.5px]">
      {typeof dados?.canal === "string" ? (
        <>
          <dt className="text-tinta-50">Canal</dt>
          <dd className="text-texto font-mono break-words">{dados.canal}</dd>
        </>
      ) : null}
      {linhas.map(([chave, rotulo]) => (
        <div key={chave} className="contents">
          <dt className="text-tinta-50">{rotulo}</dt>
          <dd className="text-texto break-words">{utm[chave] as string}</dd>
        </div>
      ))}
      {cliques.length > 0 ? (
        <>
          <dt className="text-tinta-50">Clique</dt>
          <dd className="text-texto break-words">{cliques.join(", ")}</dd>
        </>
      ) : null}
    </dl>
  );
}
