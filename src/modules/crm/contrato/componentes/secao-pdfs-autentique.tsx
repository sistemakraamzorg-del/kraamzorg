"use client";

import { useState } from "react";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";

const ROTULOS_DIAGNOSTICO: Record<string, string> = {
  documentos: "Documentos na conta",
  documentosSemAssinatura: "Documentos sem assinaturas",
  assinaturasSign: "Assinaturas como parte (SIGN)",
  signComNome: "…com nome na assinatura",
  signSoNomeUsuario: "…só com nome no usuário",
  signSemNome: "…sem nenhum nome",
  signComEmail: "…com e-mail",
  coincidemNome: "Iguais a uma mãe do lote pelo nome da assinatura",
  coincidemNomeUsuario: "Iguais a uma mãe do lote pelo nome do usuário",
  coincidemEmail: "Iguais a uma mãe do lote pelo e-mail",
  vendasPorNome: "Vendas achadas pelo nome da assinatura",
  vendasPorNomeUsuario: "Vendas achadas pelo nome do usuário",
  vendasPorEmail: "Vendas achadas pelo e-mail",
};

interface Pendencias {
  documentosConcluidos: number;
  contaConectadaConhecida: number;
  vendas: Array<Record<string, number | null>>;
}

interface Linha {
  venda: number;
  familiaId: string;
  estado: string;
  motivo: string;
  documento: string | null;
}

interface Revisao {
  venda: number;
  documento: string;
  reservaId: string;
  sha256: string;
  expiraEm: string;
  url: string;
}

const BASE = "/api/contratos/legados/autentique";
const CONFERENCIAS = [
  { chave: "titular", texto: "A titular que assina o PDF é a mãe desta venda (confira na ficha)." },
  { chave: "contrato", texto: "É o contrato de serviço desta venda, não distrato, proposta ou outro serviço." },
  { chave: "representante", texto: "O representante da Kraamzorg assinou como parte." },
] as const;
type Chave = (typeof CONFERENCIAS)[number]["chave"];

async function erroDe(r: Response): Promise<string> {
  const corpo = (await r.json().catch(() => null)) as { erro?: string } | null;
  return corpo?.erro ?? `Não deu certo (HTTP ${r.status}). Nada foi gravado.`;
}

/**
 * Busca dos PDFs assinados das vendas antigas na Autentique (0174). Só a
 * diretoria, com a busca ligada. A tela só mostra candidatos: quem confere
 * abre o PDF em outra aba (blob do próprio navegador; a política da tela só
 * aceita quadros da Cloudflare, então nada de iframe), e as três conferências
 * só destravam depois de abrir. Um par por vez; a reserva vale 15 minutos
 * nesta sessão.
 */
export function SecaoPdfsAutentique() {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [diagnostico, setDiagnostico] = useState<Record<string, number> | null>(null);
  const [pendencias, setPendencias] = useState<Pendencias | null>(null);
  const [revisao, setRevisao] = useState<Revisao | null>(null);
  const [marcadas, setMarcadas] = useState<Record<Chave, boolean>>({ titular: false, contrato: false, representante: false });
  const [aviso, setAviso] = useState<{ tipo: "erro" | "sucesso"; texto: string } | null>(null);
  const [avisoLista, setAvisoLista] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const post = (rota: string, corpo?: unknown) =>
    fetch(`${BASE}/${rota}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });

  function fecharRevisao() {
    if (revisao) URL.revokeObjectURL(revisao.url);
    setRevisao(null);
    setAberto(false);
    setMarcadas({ titular: false, contrato: false, representante: false });
  }

  /** Lê a prévia. Devolve a mensagem de erro, sem mexer no aviso da gravação. */
  async function lerPrevia(): Promise<string | null> {
    try {
      const r = await post("previa");
      if (!r.ok) return await erroDe(r);
      const corpo = (await r.json()) as { resultados: Linha[]; diagnostico?: Record<string, number>; pendencias?: Pendencias };
      setLinhas(corpo.resultados);
      setDiagnostico(corpo.diagnostico ?? null);
      setPendencias(corpo.pendencias ?? null);
      return null;
    } catch {
      return "A Autentique ou o app não responderam.";
    }
  }

  async function buscar() {
    setOcupado(true);
    setAviso(null);
    setAvisoLista(null);
    fecharRevisao();
    try {
      const erro = await lerPrevia();
      if (erro) setAviso({ tipo: "erro", texto: erro });
    } finally {
      setOcupado(false);
    }
  }

  async function revisar(l: Linha) {
    setOcupado(true);
    setAviso(null);
    fecharRevisao();
    try {
      const r = await post("revisar", { venda: l.venda, documentoId: l.documento });
      if (!r.ok) return setAviso({ tipo: "erro", texto: await erroDe(r) });
      setRevisao({
        venda: l.venda,
        documento: l.documento!,
        reservaId: r.headers.get("x-reserva-id")!,
        sha256: r.headers.get("x-pdf-sha256")!,
        expiraEm: r.headers.get("x-reserva-expira")!,
        url: URL.createObjectURL(await r.blob()),
      });
    } finally {
      setOcupado(false);
    }
  }

  async function ligar() {
    if (!revisao) return;
    setOcupado(true);
    setAviso(null);
    try {
      const r = await post("aplicar", {
        venda: revisao.venda,
        documentoId: revisao.documento,
        reservaId: revisao.reservaId,
        sha256: revisao.sha256,
        conferencia: { titular: "sim", contrato: "sim", representante: "sim" },
      });
      if (!r.ok) return setAviso({ tipo: "erro", texto: await erroDe(r) });
      // gravou: o sucesso fica; falha ao atualizar a lista é outro aviso
      setAviso({ tipo: "sucesso", texto: `PDF ligado ao contrato da venda ${revisao.venda}.` });
      fecharRevisao();
      // texto fixo: a mensagem de erro da prévia diz "Nada foi gravado", o que
      // contradiria o vínculo que acabou de ser feito
      const erroLista = await lerPrevia();
      setAvisoLista(erroLista ? "A lista não atualizou. Toque em Buscar candidatos de novo." : null);
    } finally {
      setOcupado(false);
    }
  }

  const tudoConferido = CONFERENCIAS.every((c) => marcadas[c.chave]);

  return (
    <div className="flex flex-col gap-3.5">
      <p className="text-apoio text-texto-2">
        Procura na Autentique o PDF assinado das vendas antigas. Nada é ligado sem a sua conferência, e nada é
        enviado, reenviado ou cancelado na Autentique.
      </p>
      <div>
        <Botao type="button" onClick={buscar} disabled={ocupado}>
          Buscar candidatos
        </Botao>
      </div>
      {aviso ? (
        <FaixaAlerta variante={aviso.tipo} titulo={aviso.tipo === "erro" ? "Nada foi gravado" : "Feito"}>
          {aviso.texto}
        </FaixaAlerta>
      ) : null}
      {avisoLista ? (
        <FaixaAlerta variante="info" titulo="Lista desatualizada">
          {avisoLista}
        </FaixaAlerta>
      ) : null}
      {linhas ? (
        <table className="text-apoio w-full border-collapse">
          <thead>
            <tr>
              <th className="border-borda border-b px-2 py-1.5 text-left">Venda</th>
              <th className="border-borda border-b px-2 py-1.5 text-left">Situação</th>
              <th className="border-borda border-b px-2 py-1.5 text-left">Motivo</th>
              <th className="border-borda border-b px-2 py-1.5 text-left" />
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.venda}>
                <td className="border-borda border-b px-2 py-1.5">
                  <a href={`/familias/${l.familiaId}/contrato`} target="_blank" rel="noreferrer" className="underline">
                    {l.venda}
                  </a>
                </td>
                <td className="border-borda border-b px-2 py-1.5">{l.estado}</td>
                <td className="border-borda border-b px-2 py-1.5">{l.motivo}</td>
                <td className="border-borda border-b px-2 py-1.5">
                  {l.estado === "candidato" && l.documento ? (
                    <Botao type="button" variante="secundario" tamanho="compacto" disabled={ocupado} onClick={() => revisar(l)}>
                      Revisar PDF
                    </Botao>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {diagnostico ? (
        <details className="text-apoio">
          <summary>Diagnóstico da lista da Autentique (só números)</summary>
          <dl className="mt-1.5 grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5">
            {Object.entries(ROTULOS_DIAGNOSTICO).map(([chave, rotulo]) => (
              <div key={chave} className="contents">
                <dt>{rotulo}</dt>
                <dd className="text-right tabular-nums">{diagnostico[chave] ?? "sem dado"}</dd>
              </div>
            ))}
          </dl>
          {pendencias ? (
            <div className="mt-2.5">
              <p>
                Documentos concluídos na conta: {pendencias.documentosConcluidos}. E-mail da conta conectada:{" "}
                {pendencias.contaConectadaConhecida ? "identificado" : "indeterminado"}.
              </p>
              <ul className="mt-1">
                {pendencias.vendas.map((v) => (
                  <li key={v.venda}>
                    Venda {v.venda}: {v.assinadas} de {v.assinaturas} assinadas; faltam {v.pendentesParte} parte(s),{" "}
                    {v.pendentesTestemunha} testemunha(s), {v.pendentesAcaoIndefinida} com ação indefinida; da conta
                    conectada: {v.pendentesContaConectada ?? "indeterminado"}; {v.pendentesSemNome} sem nome;{" "}
                    {v.recusadas} recusa(s).
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </details>
      ) : null}
      {revisao ? (
        <section aria-label={`Conferência da venda ${revisao.venda}`} className="flex flex-col gap-2.5">
          <h3 className="font-medium">Venda {revisao.venda}: confira o PDF</h3>
          <p className="text-apoio text-texto-2">
            Reservado para você até {new Date(revisao.expiraEm).toLocaleTimeString("pt-BR")}.
          </p>
          <p>
            <a
              href={revisao.url}
              target="_blank"
              rel="noopener"
              onClick={() => setAberto(true)}
              className="text-dourado-texto font-medium underline underline-offset-2"
            >
              Abrir o PDF da venda {revisao.venda} em outra aba
            </a>
          </p>
          {!aberto ? <p className="text-apoio text-texto-2">Abra o PDF para liberar a conferência.</p> : null}
          {CONFERENCIAS.map((c) => (
            <label key={c.chave} className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={marcadas[c.chave]}
                disabled={!aberto}
                onChange={(e) => setMarcadas((m) => ({ ...m, [c.chave]: e.target.checked }))}
              />
              <span>{c.texto}</span>
            </label>
          ))}
          <div className="flex gap-2">
            <Botao type="button" onClick={ligar} disabled={ocupado || !tudoConferido}>
              Ligar este PDF ao contrato
            </Botao>
            <Botao type="button" variante="fantasma" onClick={fecharRevisao} disabled={ocupado}>
              Não ligar
            </Botao>
          </div>
        </section>
      ) : null}
    </div>
  );
}
