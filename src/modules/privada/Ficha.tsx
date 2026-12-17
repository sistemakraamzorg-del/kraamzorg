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
} from "./contratos";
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
export function cpfValido(s: string) {
  if (!/^\d{11}$/.test(s) || /^(\d)\1+$/.test(s)) return false;
  return [9, 10].every(
    (n) =>
      (([...s.slice(0, n)].reduce((v, c, i) => v + Number(c) * (n + 1 - i), 0) *
        10) %
        11) %
        10 ===
      Number(s[n]),
  );
}
export const exportacaoComum = ({
  id,
  funcao,
}: Pick<FichaProps, "id" | "funcao">) => ({ id, funcao });
export function FichaPrivada(p: FichaProps) {
  if (
    !p.diretoria ||
    !p.id.trim() ||
    !["enfermeira_obstetrica", "enfermeira_neonatal"].includes(p.funcao)
  )
    return <p>Acesso negado.</p>;
  if (!p.mfa) return <p>Confirme o segundo fator da sessão.</p>;
  return <Privada key={JSON.stringify([p.id, p.funcao])} {...p} />;
}
function Privada({ id, ler, salvar, exportarPrivada }: FichaProps) {
  const [n, N] = useState(0),
    [f, F] = useState<Ficha>(),
    [erro, E] = useState(false),
    [edit, D] = useState(false),
    [msg, M] = useState(""),
    a = useAcao();
  const leitura = useRef(ler);
  leitura.current = ler;
  useEffect(() => {
    let ok = true;
    Promise.resolve()
      .then(() => (ok ? leitura.current(id) : null))
      .then((x) => {
        if (!ok) return;
        if (
          x !== null &&
          (![x.cpf, x.endereco, x.pix].every((v) => typeof v === "string") ||
            !Number.isInteger(x.versao) ||
            x.versao < 1)
        )
          throw Error();
        F(x === null ? { cpf: "", pix: "", endereco: "", versao: 0 } : x);
      })
      .catch(() => {
        if (ok) E(true);
      });
    return () => {
      ok = false;
    };
  }, [id, n]);
  function reload() {
    D(false);
    F(undefined);
    E(false);
    N(n + 1);
  }
  if (!f)
    return (
      <Bloco titulo="Ficha privada">
        {erro ? (
          <>
            <p role="alert">Erro ao consultar a ficha.</p>
            <button onClick={reload}>Tentar novamente</button>
          </>
        ) : (
          <p>Carregando ficha…</p>
        )}
      </Bloco>
    );
  const dados = {
    cpf: f.cpf.replace(/[.\s-]/g, ""),
    pix: f.pix.trim(),
    endereco: f.endereco.trim(),
    versao: f.versao,
  };
  const erros = {
    cpf: !cpfValido(dados.cpf)
      ? "Confira os 11 dígitos e os verificadores."
      : "",
    endereco:
      !dados.endereco || [...dados.endereco].length > 500
        ? "Informe de 1 a 500 caracteres."
        : "",
    pix:
      !dados.pix || [...dados.pix].length > 128
        ? "Informe de 1 a 128 caracteres."
        : "",
  };
  return (
    <Bloco titulo="Ficha privada">
      <code>
        {id} · v{f.versao}
      </code>
      {!f.versao && <p>Cadastro ausente</p>}
      <div className="dupla">
        <article>
          {(["cpf", "endereco", "pix"] as const).map((k) => (
            <label key={k}>
              {{ cpf: "CPF", endereco: "Endereço", pix: "Chave PIX" }[k]}
              {edit ? (
                <>
                  <input
                    disabled={a.busy}
                    autoComplete="off"
                    spellCheck={false}
                    value={f[k]}
                    onChange={(e) => F({ ...f, [k]: e.target.value })}
                  />
                  <span>{erros[k]}</span>
                </>
              ) : (
                <div>{f.versao ? "••••••" : "Sem cadastro"}</div>
              )}
            </label>
          ))}
        </article>
        <aside>
          <h3>Diretoria</h3>
          {edit ? (
            <>
              <button
                disabled={a.busy || Object.values(erros).some(Boolean)}
                onClick={() =>
                  a.executar(
                    () => salvar(id, dados),
                    () => {
                      M("✓ Ficha salva.");
                      reload();
                    },
                  )
                }
              >
                Salvar ficha
              </button>
              {a.r === "conflito" ? (
                <button
                  onClick={() => {
                    a.reset();
                    reload();
                  }}
                >
                  Recarregue a ficha
                </button>
              ) : (
                <button disabled={a.busy} onClick={reload}>
                  Cancelar
                </button>
              )}
            </>
          ) : (
            <button
              onClick={(evento) => {
                if (evento.detail > 1) return;
                M("");
                D(true);
              }}
            >
              {f.versao ? "Editar" : "Criar ficha"}
            </button>
          )}
          {a.aviso}
          <div role="status">{msg}</div>
          <p>Exportação comum sem campos privados.</p>
          <p className="alerta">
            ⚠ Exportação privada{" "}
            {exportarPrivada === true
              ? "bloqueada"
              : "bloqueada"}
            .
          </p>
        </aside>
      </div>
    </Bloco>
  );
}
