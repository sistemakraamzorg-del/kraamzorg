import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { GeradorLinks } from "@/modules/marketing/componentes/gerador-links";
import { enderecoDoApp } from "@/modules/marketing/dados";

/**
 * [D-39, item 5] Canais de captação nas Configurações: a mesma lista, os
 * mesmos links e o mesmo "Como usar" da aba de canais do marketing, com as
 * funções de sempre (api.marketing_canais e api.marketing_canal_salvar).
 */
export async function SecaoCanais() {
  const dados = await obterRepositorios()
    .then(({ relacao }) =>
      Promise.all([relacao.marketing.canais(), enderecoDoApp()]),
    )
    .catch((erro: unknown) => {
      console.error(
        "[tela-erro] /configuracoes canais",
        erro instanceof Error ? erro.message : erro,
      );
      return null;
    });
  if (!dados) {
    return (
      <FaixaAlerta variante="erro" titulo="Os canais não abriram agora">
        Confira a conexão e recarregue a página. Nada foi alterado.
      </FaixaAlerta>
    );
  }
  return <GeradorLinks canais={dados[0]} enderecoBase={dados[1]} />;
}
