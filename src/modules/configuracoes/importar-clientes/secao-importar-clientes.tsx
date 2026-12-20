"use client";

import { useActionState, useState, useTransition } from "react";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { formatarMoeda } from "@/lib/formatacao/moeda";
import { ROTULO_ESTAGIO_P2 } from "@/modules/crm/pipeline/estagios";
import {
  acaoImportarClientes,
  acaoPreverPacotes,
  type EstadoImportacao,
  type PreviaPacote,
} from "./acoes";
import {
  alertasVenda,
  lerCsvClientes,
  OPCOES_PARTO,
  type LeituraCsv,
} from "./csv";

const CELULA = "border-borda border-b px-2 py-1.5 text-left";
const dataBr = (iso: string | null) =>
  iso ? iso.split("-").reverse().join("/") : "Sem data";
const pagamentoBr = (forma: "pix" | "cartao" | null, parcelas: number) =>
  forma === "pix"
    ? "Pix, à vista"
    : forma === "cartao"
      ? `Cartão em ${parcelas}x`
      : "Não informado";

/**
 * Importar clientes que já assinaram fora do sistema (0161, 0164, 0168):
 * escolhe a planilha, vê a prévia linha a linha (com os avisos das visitas),
 * confirma e vê o resultado de cada linha. Nenhuma mensagem sai para essas
 * famílias. 0169: a prévia pergunta ao banco o pacote de cada linha (nome,
 * dias, vigência, preço de tabela) e a confirmação manda a versão vista. `diasPacotes`: dias dos pacotes ativos, para a prévia conferir.
 */
export function SecaoImportarClientes({
  diasPacotes = [],
}: {
  diasPacotes?: readonly number[];
}) {
  const [texto, setTexto] = useState("");
  const [previa, setPrevia] = useState<LeituraCsv | null>(null);
  const [pacotes, setPacotes] = useState<
    Record<number, PreviaPacote> | { erro: string } | null
  >(null);
  const [conferindo, iniciar] = useTransition();
  // A planilha já importada não mostra o botão de novo; outra planilha mostra.
  const [importado, setImportado] = useState<string | null>(null);
  const [estado, enviar, pendente] = useActionState<EstadoImportacao, FormData>(
    acaoImportarClientes,
    { situacao: "inicial" },
  );

  async function escolher(arquivo: File | undefined) {
    if (!arquivo) return;
    const t = await arquivo.text();
    const leitura = lerCsvClientes(t, new Date(), diasPacotes);
    setTexto(t);
    setPrevia(leitura);
    setPacotes(null);
    iniciar(async () => setPacotes(await acaoPreverPacotes(leitura.linhas)));
  }

  const porLinha = pacotes && !("erro" in pacotes) ? pacotes : null;
  const prontas = previa?.linhas.filter((l) => porLinha?.[l.linha]?.ok) ?? [];
  const versoes = JSON.stringify(
    Object.fromEntries(
      prontas.map((l) => {
        const p = porLinha![l.linha]!;
        return [l.linha, p.ok ? p.pacote.pacote_versao_id : ""];
      }),
    ),
  );

  return (
    <div className="flex max-w-[860px] flex-col gap-4">
      <p className="text-apoio text-texto-2 max-w-[62ch]">
        Para clientes que já assinaram contrato antes do sistema. Elas entram
        direto na etapa certa, com o contrato marcado como assinado fora do
        sistema. Nenhuma mensagem, tarefa ou cobrança é criada, e os lembretes
        pela data prevista do parto ficam desligados para elas. A chegada da
        enfermeira fica liberada sem clique. Modelo da planilha: colunas nome,
        telefone, dpp, etapa e, se precisar, data_nascimento, data_alta e
        enfermeira (nome ou e-mail, como está no cadastro da equipe). Para quem
        já teve alta, primeira_visita, dias_atendimento e periodo_visitas (manhã
        ou tarde), as três juntas, marcam as visitas da enfermeira. Da venda:
        valor (em reais), data_venda, pacote (nome como em Pacotes e preços) e
        forma_pagamento (pix ou parcelas do cartão, como 3x). Nenhuma cobrança é
        criada. Para quem já fez a entrevista pré-natal: data_entrevista,
        dpp_ficha, maternidade e tipo_de_parto (Vaginal ou Cesárea), as quatro
        juntas, registram a consulta como realizada.
      </p>
      <label
        htmlFor="importar-clientes-arquivo"
        className="text-apoio text-texto font-semibold"
      >
        Planilha (CSV)
      </label>
      <input
        id="importar-clientes-arquivo"
        type="file"
        accept=".csv,text/csv"
        onChange={(e) => void escolher(e.target.files?.[0])}
        className="text-corpo text-texto rounded-2 border-borda-campo bg-superficie min-h-toque-campo w-full border-[1.5px]"
      />

      {previa ? (
        <>
          <p role="status" className="text-apoio text-texto">
            {conferindo || !pacotes
              ? "Conferindo os pacotes no sistema..."
              : `${prontas.length} linha(s) prontas para importar${
                  previa.erros.length + previa.linhas.length - prontas.length
                    ? `, ${previa.erros.length + previa.linhas.length - prontas.length} com problema`
                    : ""
                }.`}
          </p>
          {pacotes && "erro" in pacotes ? (
            <FaixaAlerta variante="erro" titulo={pacotes.erro} />
          ) : null}
          <div className="overflow-x-auto">
            <table className="text-apoio w-full">
              <thead>
                <tr>
                  <th className={CELULA}>Linha</th>
                  <th className={CELULA}>Nome</th>
                  <th className={CELULA}>Telefone</th>
                  <th className={CELULA}>DPP</th>
                  <th className={CELULA}>Etapa</th>
                  <th className={CELULA}>Nascimento</th>
                  <th className={CELULA}>Alta</th>
                  <th className={CELULA}>Enfermeira</th>
                  <th className={CELULA}>Visitas</th>
                  <th className={CELULA}>Pacote</th>
                  <th className={CELULA}>Tabela</th>
                  <th className={CELULA}>Venda</th>
                  <th className={CELULA}>Data da venda</th>
                  <th className={CELULA}>Pagamento</th>
                  <th className={CELULA}>Consulta pré-natal</th>
                  <th className={CELULA}>Alertas</th>
                </tr>
              </thead>
              <tbody>
                {previa.linhas.map((l) => {
                  const p = porLinha?.[l.linha];
                  const alertas = p?.ok ? alertasVenda(l, p.pacote) : [];
                  return (
                    <tr key={l.linha}>
                      <td className={CELULA}>{l.linha}</td>
                      <td className={CELULA}>{l.nome}</td>
                      <td className={CELULA}>{l.telefoneE164}</td>
                      <td className={CELULA}>{dataBr(l.dpp)}</td>
                      <td className={CELULA}>{ROTULO_ESTAGIO_P2[l.etapa]}</td>
                      <td className={CELULA}>{dataBr(l.dataNascimento)}</td>
                      <td className={CELULA}>{dataBr(l.dataAlta)}</td>
                      <td className={CELULA}>
                        {l.enfermeira ?? "Não informada"}
                      </td>
                      <td className={CELULA}>
                        {l.primeiraVisita
                          ? `${l.diasAtendimento} dias de ${dataBr(l.primeiraVisita)}, ${l.periodoVisitas === "manha" ? "manhã" : "tarde"}`
                          : "Sem visitas"}
                        {l.aviso ? (
                          <span className="text-alerta block">
                            Atenção: {l.aviso}
                          </span>
                        ) : null}
                      </td>
                      <td className={CELULA}>
                        {!p
                          ? "Conferindo..."
                          : p.ok
                            ? `${p.pacote.nome}, ${p.pacote.dias} dias (preço de ${dataBr(p.pacote.vigencia_inicio)} a ${p.pacote.vigencia_fim ? dataBr(p.pacote.vigencia_fim) : "hoje"})`
                            : null}
                        {p && !p.ok ? (
                          <span className="text-alerta block">
                            Não entra: {p.motivo}
                          </span>
                        ) : null}
                      </td>
                      <td className={CELULA}>
                        {p?.ok ? formatarMoeda(p.pacote.valor_centavos) : "-"}
                      </td>
                      <td className={CELULA}>
                        {l.valorCentavos === null
                          ? "Sem valor"
                          : formatarMoeda(l.valorCentavos)}
                      </td>
                      <td className={CELULA}>{dataBr(l.dataVenda)}</td>
                      <td className={CELULA}>
                        {pagamentoBr(l.formaPagamento, l.parcelas)}
                      </td>
                      <td className={CELULA}>
                        {l.dataEntrevista
                          ? `Realizada em ${dataBr(l.dataEntrevista)}, DPP ${dataBr(l.dppFicha)}, ${l.maternidade}, ${OPCOES_PARTO.find((o) => o.valor === l.tipoDeParto)?.rotulo ?? l.tipoDeParto}`
                          : "Sem consulta"}
                      </td>
                      <td className={CELULA}>
                        {alertas.length
                          ? alertas.map((a) => (
                              <span key={a} className="text-alerta block">
                                {a}
                              </span>
                            ))
                          : "-"}
                      </td>
                    </tr>
                  );
                })}
                {previa.erros.map((e) => (
                  <tr key={`erro-${e.linha}`} className="text-alerta">
                    <td className={CELULA}>{e.linha}</td>
                    <td className={CELULA} colSpan={15}>
                      Não entra: {e.motivo}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {prontas.length &&
          !conferindo &&
          !(estado.situacao === "feito" && importado === texto) ? (
            <form action={enviar} onSubmit={() => setImportado(texto)}>
              <input type="hidden" name="csv" value={texto} />
              <input type="hidden" name="versoes" value={versoes} />
              <Botao
                type="submit"
                carregando={pendente}
                rotuloCarregando="Importando"
              >
                Confirmar e importar {prontas.length} cliente(s)
              </Botao>
            </form>
          ) : null}
        </>
      ) : null}

      {estado.situacao === "erro" ? (
        <FaixaAlerta variante="erro" titulo={estado.erro} />
      ) : null}
      {estado.situacao === "feito" ? (
        <div role="status" className="flex flex-col gap-1">
          <p className="text-apoio text-texto font-semibold">
            Resultado: {estado.resultados.filter((r) => r.ok).length}{" "}
            importada(s), {estado.resultados.filter((r) => !r.ok).length} não
            importada(s).
          </p>
          <ul className="text-apoio">
            {estado.resultados.map((r) => (
              <li
                key={r.linha}
                className={r.ok ? "text-sucesso" : "text-alerta"}
              >
                Linha {r.linha}
                {r.nome ? ` (${r.nome})` : ""}: {r.motivo}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
