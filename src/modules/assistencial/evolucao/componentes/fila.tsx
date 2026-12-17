"use client";
import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  type ReactNode,
} from "react";
import type {
  Ficha,
  FichaProps,
  FilaProps,
  RelatorioProps,
  Tentativa,
  Resultado,
  Documento,
} from "@/modules/privada/contratos";
function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="kzp">
      
      <h2>{titulo}</h2>
      {children}
    </section>
  );
}
function useAcao() {
  const lock = useRef(false),
    vivo = useRef(true);
  useLayoutEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  const [r, set] = useState<Resultado | "aguarde" | "">("");
  async function executar(fn: () => Promise<Resultado>, ok: () => void) {
    if (lock.current || !vivo.current) return;
    lock.current = true;
    set("aguarde");
    let res: Resultado;
    try {
      res = await fn();
    } catch {
      res = "erro";
    }
    if (!vivo.current) return;
    set(res);
    if (res === "ok") ok();
    if (res !== "conflito") lock.current = false;
  }
  return {
    executar,
    reset: () => {
      lock.current = false;
      set("");
    },
    r,
    busy: r === "aguarde" || r === "conflito",
    aviso: (
      <p role="status">
        {r === "aguarde"
          ? "Aguarde…"
          : r === "erro"
            ? "Não foi possível registrar. Tente novamente."
            : r === "conflito"
              ? "Conflito de versão. Recarregue os dados."
              : ""}
      </p>
    ),
  };
}
const chave = (t: Tentativa) =>
  JSON.stringify([t.id, t.documento, t.versao, t.contato, t.estado]);
export function Fila({ itens, status, resolver }: FilaProps) {
  const [sel, S] = useState<Tentativa | null>(null),
    [msg, M] = useState(""),
    [fim, F] = useState<Record<string, string>>({});
  const [pendente, P] = useState(false);
  const lista = itens.filter(
    (t) =>
      t.estado === "Interrompida" && t.id.trim() && !Object.hasOwn(fim, t.id),
  );
  const ativa =
    status === "pronto" &&
    sel &&
    lista.filter((t) => t.id === sel.id).length === 1 &&
    lista.find((t) => chave(t) === chave(sel));
  useLayoutEffect(() => {
    if (sel && !ativa) {
      S(null);
      M("A tentativa mudou. Selecione novamente.");
    }
  }, [ativa, sel]);
  return (
    <Bloco titulo="Tentativas interrompidas">
      <p className="alerta">
        ⚠ Confira a evidência antes de registrar a decisão. Nenhuma mensagem
        será enviada.
      </p>
      <div role="status">{msg}</div>
      {status !== "pronto" ? (
        <p>
          {status === "erro" ? "Erro ao consultar a fila." : "Carregando fila…"}
        </p>
      ) : (
        <>
          {!lista.length && <p>Nenhuma tentativa interrompida</p>}
          {lista.map((t) => (
            <div className="dupla" key={chave(t)}>
              <article>
                <dl>
                  {Object.entries({
                    "ID da tentativa": t.id,
                    Documento: t.documento,
                    Versão: t.versao,
                    Contato: t.contato,
                    Estado: t.estado,
                  }).map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>
                        <code>{v}</code>
                      </dd>
                    </div>
                  ))}
                </dl>
                {ativa !== t && (
                  <button
                    disabled={pendente}
                    onClick={() => {
                      S({ ...t });
                      M("");
                    }}
                  >
                    Conferir
                  </button>
                )}
              </article>
              {ativa === t && (
                <Decidir
                  t={t}
                  resolver={async (...args) => {
                    P(true);
                    try {
                      return await resolver(...args);
                    } finally {
                      P(false);
                    }
                  }}
                  sair={(texto) => {
                    S(null);
                    if (texto) F((f) => ({ ...f, [t.id]: texto }));
                    M(
                      texto
                        ? t.id + " · " + texto + ". Nenhuma mensagem enviada."
                        : "",
                    );
                  }}
                />
              )}
            </div>
          ))}
        </>
      )}
    </Bloco>
  );
}
function Decidir({
  t,
  resolver,
  sair,
}: {
  t: Tentativa;
  resolver: FilaProps["resolver"];
  sair: (s: string) => void;
}) {
  const [d, D] = useState<"aceite" | "encerrar">(),
    [e, E] = useState(""),
    a = useAcao();
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <aside>
      <h3 ref={ref} tabIndex={-1}>
        Conferir <code>{t.id}</code>
      </h3>
      <fieldset disabled={a.busy}>
        <legend>Resolução</legend>
        <label>
          <input type="radio" name={"r" + t.id} onChange={() => D("aceite")} />
          aceite confirmado
        </label>
        <label>
          <input
            type="radio"
            name={"r" + t.id}
            onChange={() => D("encerrar")}
          />
          encerrar sem reenviar
        </label>
        <label>
          Referência de evidência (obrigatória)
          <input
            autoComplete="off"
            
            value={e}
            onChange={(x) => E(x.target.value)}
            required
          />
          {!e.trim() && (
            <span>Informe uma referência sem deixá-la em branco.</span>
          )}
        </label>
        <button
          disabled={!d || !e.trim()}
          onClick={() =>
            d &&
            e.trim() &&
            a.executar(
              () => resolver(t.id, d, e.trim(), { ...t }),
              () =>
                sair(
                  d === "aceite"
                    ? "Aceite confirmado"
                    : "Encerrada sem reenvio",
                ),
            )
          }
        >
          Registrar decisão
        </button>
      </fieldset>
      {a.aviso}
      <button disabled={a.r === "aguarde"} onClick={() => sair("")}>
        Cancelar
      </button>
    </aside>
  );
}
