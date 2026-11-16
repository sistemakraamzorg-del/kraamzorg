import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { Card, CardBody, CardHead, Nota } from "@/components/mockup";
import { exigirSessao } from "@/lib/auth/sessao";

export const metadata: Metadata = {
  title: "Guia de emissão de notas · Kraamzorg OS",
};

/**
 * Guia de emissão de notas (Auditoria 2, item 51): página fixa, sem dado de
 * família, para a contadora e o financeiro. Os passos seguem os botões da
 * tela da nota (painel-nota.tsx). [confirmar: contadora] o texto inteiro e
 * a lista "Combinar com a contadora" antes do aceite.
 */
const PASSOS: readonly { titulo: string; texto: string }[] = [
  {
    titulo: "Comece pelas notas com erro",
    texto:
      "Em Notas fiscais, toque no filtro Com erro. Cada nota traz o motivo que o provedor devolveu. Depois siga para as notas A emitir.",
  },
  {
    titulo: "Abra a nota e confira",
    texto:
      "Confira o valor, a parcela e a data do pagamento. Quem paga é o tomador da nota, e pode não ser a mãe.",
  },
  {
    titulo: "Emita pelo provedor, quando estiver ligado",
    texto:
      "Toque em Emitir a nota pelo provedor. Se a nota ficar Em processamento, volte em alguns minutos e toque em Consultar no provedor.",
  },
  {
    titulo: "Ou emita à mão, no portal da nota fiscal",
    texto:
      "Toque em Ver os dados para emitir. Aparecem o CPF, o e-mail e o endereço de quem paga, o código e a descrição do serviço. Cada abertura desses dados fica registrada.",
  },
  {
    titulo: "Registre a nota emitida",
    texto:
      "De volta à nota, preencha o número, a data de emissão e o portal usado, anexe o PDF e o XML e toque em Registrar a nota emitida.",
  },
  {
    titulo: "Faltou algum dado? Avise o financeiro",
    texto:
      "Se faltar o CPF ou o endereço de quem paga, a nota não sai. O financeiro corrige o cadastro e a nota volta para A emitir.",
  },
];

const COMBINAR: readonly string[] = [
  "O código e a descrição do serviço usados na nota.",
  "O regime de tributação e a alíquota do ISS.",
  "Em quantos dias depois do pagamento a nota deve sair.",
  "O portal em que a nota é emitida e quem guarda o certificado.",
];

export default async function PaginaGuiaNotas() {
  await exigirSessao("/notas/guia");
  return (
    <>
      <Link
        href="/notas"
        className="text-apoio text-texto-2 hover:text-texto min-h-toque -ml-1 inline-flex items-center gap-1.5 pt-2 font-medium no-underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.75} />
        Notas
      </Link>
      <CabecalhoTela
        titulo="Guia de emissão de notas"
        subtitulo="O passo a passo para emitir a nota de cada pagamento confirmado."
      />
      <div className="flex max-w-[720px] flex-col gap-3.5 pt-3.5">
        <Card>
          <CardHead titulo="Passo a passo" />
          <CardBody>
            <ol className="flex flex-col gap-4">
              {PASSOS.map((passo, i) => (
                <li key={passo.titulo} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="bg-dourado-medio text-marinho flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-[13px]"
                  >
                    {i + 1}
                  </span>
                  <div className="flex flex-col gap-1">
                    <p className="text-corpo text-texto font-semibold">
                      {passo.titulo}
                    </p>
                    <p className="text-apoio text-texto-2">{passo.texto}</p>
                  </div>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
        <Card>
          <CardHead titulo="Combinar com a contadora" />
          <CardBody>
            <ul className="text-apoio text-texto-2 flex list-disc flex-col gap-1.5 pl-5">
              {COMBINAR.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </CardBody>
        </Card>
        <Nota>
          Guia em revisão [confirmar: contadora]. Os nomes dos botões são os da
          tela da nota; o que depende da contadora fica na lista acima.
        </Nota>
      </div>
    </>
  );
}
