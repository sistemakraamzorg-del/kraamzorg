import type { Metadata } from "next";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { Oferta } from "@/lib/dados/tipos-operacao";
import { ListaOfertas } from "@/modules/operacao/designacao/componentes/lista-ofertas";

export const metadata: Metadata = { title: "Ofertas · Kraamzorg OS" };

/**
 * Ofertas de família para a enfermeira (P36 item 1, fluxo D). [v4.8] D-25:
 * a oferta pelo app está desligada (`parametro.designacao_oferta_app_ativa`,
 * O-21) e a lista vem vazia; a designação é combinada fora do sistema e
 * registrada no Radar. A tela fica para a reversão não pedir código.
 */
export default async function PaginaOfertas() {
  await exigirSessao("/ofertas");

  let ofertas: Oferta[] | null = null;
  try {
    const { operacao } = await obterRepositorios();
    ofertas = await operacao.minhasOfertas();
  } catch {
    ofertas = null;
  }

  if (!ofertas) {
    return (
      <>
        <CabecalhoTela titulo="Ofertas" />
        <div className="pt-6">
          <FaixaAlerta variante="erro" titulo="As ofertas não abriram agora">
            Confira a conexão e recarregue a página.
          </FaixaAlerta>
        </div>
      </>
    );
  }

  return (
    <>
      <CabecalhoTela
        titulo="Ofertas"
        subtitulo="A coordenação convidou você para acompanhar estas famílias. Responda até o prazo de cada uma; se não puder, conte o motivo."
      />
      <div className="flex flex-col gap-4 pt-6">
        <ListaOfertas ofertas={ofertas} />
      </div>
    </>
  );
}
