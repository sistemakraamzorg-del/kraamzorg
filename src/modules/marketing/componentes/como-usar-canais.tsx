import { codigoDeOrigem, PARAMETROS_UTM_META } from "../links";

/**
 * [D-39, item 5] "Como usar" dos canais de captação, para a equipe e a
 * agência. Texto de ajuda da equipe, como os da conexão do WhatsApp
 * (secao-whatsapp.tsx); a versão longa mora em
 * docs/homologacao/tutorial-campanhas.md.
 */
export function ComoUsarCanais({ prefixo }: { prefixo: string | null }) {
  const exemplo = codigoDeOrigem(prefixo, "META");
  return (
    <details className="rounded-3 border-linha bg-superficie border">
      <summary className="min-h-toque text-corpo text-texto flex cursor-pointer items-center px-4 py-2 font-semibold">
        Como usar
      </summary>
      <div className="text-apoio text-texto max-w-leitura flex flex-col gap-4 px-4 pt-1 pb-5">
        <section className="flex flex-col gap-1">
          <h3 className="text-texto font-semibold">1. Crie um canal</h3>
          <p>
            Um canal para cada lugar onde o link aparece: a bio do Instagram,
            uma campanha da Meta, o Google. Dê um código curto (de 3 a 12
            letras ou números), um nome que a equipe reconheça e a origem que
            ele grava no lead.
          </p>
        </section>
        <section className="flex flex-col gap-1">
          <h3 className="text-texto font-semibold">
            2. Anúncio da Meta que abre o WhatsApp
          </h3>
          <p>
            No anúncio, no campo da mensagem pré-preenchida, cole o texto
            pronto do canal. Ele termina com o código, como{" "}
            <code className="font-mono">{exemplo}</code>. Quando a família
            manda a mensagem, o sistema lê o código e grava a origem no lead.
          </p>
        </section>
        <section className="flex flex-col gap-1">
          <h3 className="text-texto font-semibold">
            3. Bio do Instagram e anúncio que leva a um link
          </h3>
          <p>
            Use o endereço da página do canal. A página abre o WhatsApp com o
            código e guarda as etiquetas de campanha do link.
          </p>
        </section>
        <section className="flex flex-col gap-1">
          <h3 className="text-texto font-semibold">4. Etiquetas UTM</h3>
          <p>
            UTM são etiquetas no fim do link que dizem de onde a pessoa veio:
            a fonte (utm_source), o meio (utm_medium) e a campanha
            (utm_campaign). No Gerenciador de Anúncios da Meta, no campo
            Parâmetros de URL, cole:
          </p>
          <code className="rounded-2 bg-areia-clara block p-2 font-mono break-all">
            {PARAMETROS_UTM_META}
          </code>
          <p>
            Nomes de campanha e de anúncio só com letras sem acento, números,
            espaço, traço baixo (_) e hífen. Com outros caracteres, a etiqueta
            é descartada e só a origem do canal fica.
          </p>
        </section>
        <section className="flex flex-col gap-1">
          <h3 className="text-texto font-semibold">5. Onde ver no CRM</h3>
          <p>
            A origem aparece no cartão do lead em Vendas. Na ficha da família,
            na linha do tempo, o evento &quot;Origem registrada&quot; mostra o
            canal e as etiquetas da campanha.
          </p>
        </section>
        <section className="flex flex-col gap-1">
          <h3 className="text-texto font-semibold">
            6. Se a família apagar o código
          </h3>
          <p>
            Se a família mudar o texto e o código sair, o sistema não sabe de
            onde ela veio e a origem fica desconhecida. A equipe pode perguntar
            na conversa como ela conheceu a Kraamzorg.
          </p>
        </section>
      </div>
    </details>
  );
}
