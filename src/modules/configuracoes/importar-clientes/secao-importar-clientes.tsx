"use client";

import { useActionState, useState } from "react";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { ROTULO_ESTAGIO_P2 } from "@/modules/crm/pipeline/estagios";
import { acaoImportarClientes, type EstadoImportacao } from "./acoes";
import { lerCsvClientes, type LeituraCsv } from "./csv";

const CELULA = "border-borda border-b px-2 py-1.5 text-left";
const dataBr = (iso: string | null) =>
  iso ? iso.split("-").reverse().join("/") : "Sem data";

/**
 * Importar clientes que já assinaram fora do sistema (0161, 0164, 0168):
 * escolhe a planilha, vê a prévia linha a linha (com os avisos das visitas),
 * confirma e vê o resultado de cada linha. Nenhuma mensagem sai para essas
 * famílias. `diasPacotes`: dias dos pacotes ativos, para a prévia conferir.
 */
export function SecaoImportarClientes({
  diasPacotes = [],
}: {
  diasPacotes?: readonly number[];
}) {
  const [texto, setTexto] = useState("");
  const [previa, setPrevia] = useState<LeituraCsv | null>(null);
  // A planilha já importada não mostra o botão de novo; outra planilha mostra.
  const [importado, setImportado] = useState<string | null>(null);
  const [estado, enviar, pendente] = useActionState<EstadoImportacao, FormData>(
    acaoImportarClientes,
    { situacao: "inicial" },
  );

  async function escolher(arquivo: File | undefined) {
    if (!arquivo) return;
    const t = await arquivo.text();
    setTexto(t);
    setPrevia(lerCsvClientes(t, new Date(), diasPacotes));
  }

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
        ou tarde), as três juntas, marcam as visitas da enfermeira.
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
            {previa.linhas.length} linha(s) prontas para importar
            {previa.erros.length ? `, ${previa.erros.length} com problema` : ""}
            .
          </p>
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
                </tr>
              </thead>
              <tbody>
                {previa.linhas.map((l) => (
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
                  </tr>
                ))}
                {previa.erros.map((e) => (
                  <tr key={`erro-${e.linha}`} className="text-alerta">
                    <td className={CELULA}>{e.linha}</td>
                    <td className={CELULA} colSpan={8}>
                      Não entra: {e.motivo}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {previa.linhas.length &&
          !(estado.situacao === "feito" && importado === texto) ? (
            <form action={enviar} onSubmit={() => setImportado(texto)}>
              <input type="hidden" name="csv" value={texto} />
              <Botao
                type="submit"
                carregando={pendente}
                rotuloCarregando="Importando"
              >
                Confirmar e importar {previa.linhas.length} cliente(s)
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
