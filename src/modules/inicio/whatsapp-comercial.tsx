import { UserPlus } from "lucide-react";
import { Kpi, Nota } from "@/components/mockup";
import type { WhatsappComercial } from "@/lib/dados/tipos";
import { dataCurta } from "@/lib/gestao/formato";
import { dataBr, type Periodo } from "@/lib/periodo";
import { calcularVariacao } from "@/lib/periodo/variacao";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import { CartaoLista, LinhaLista } from "./painel-gestao";

/**
 * Bloco "WhatsApp do comercial" do Início (Camila 19/12): o que chegou no
 * WhatsApp, lido de conversa e mensagem mesmo com a Isadora desligada. Só
 * contagens; do contato sem lead, primeiro nome e final do telefone (LGPD).
 * O lead nunca nasce sozinho: "Criar lead" leva à conversa, onde o
 * comercial confere e cadastra.
 */
export function BlocoWhatsappComercial({
  dados,
  periodo,
}: {
  dados: WhatsappComercial | null;
  periodo: Periodo;
}) {
  const faixa = `${dataBr(periodo.desde)} a ${dataBr(periodo.ate)}`;
  return (
    <section
      aria-labelledby="inicio-whatsapp"
      className="mb-[14px] scroll-mt-4"
      data-tour="/inicio:whatsapp"
    >
      <h2 id="inicio-whatsapp" className="font-titulo text-2 text-texto mb-1">
        WhatsApp do comercial
      </h2>
      <p className="text-tinta-50 mb-3 text-[12px]">{faixa}</p>
      {dados ? (
        <>
          <div className="mb-[14px] grid grid-cols-2 gap-[14px] lg:grid-cols-4">
            <Kpi
              rotulo="Mensagens recebidas"
              valor={dados.recebidas}
              variacao={calcularVariacao(
                dados.recebidas,
                dados.recebidasAnterior,
                { sentido: "neutro" },
              )}
            />
            <Kpi
              rotulo="Aguardando a equipe"
              valor={dados.aguardando}
              delta="a última mensagem é da família"
            />
            <Kpi
              rotulo="Contatos sem lead"
              valor={dados.semLead}
              delta="começaram a conversa no período"
            />
            <Kpi
              rotulo="Em cadência agora"
              valor={dados.emCadencia}
              delta="com retorno agendado ou enviado"
            />
          </div>
          {dados.semLeadLista.length > 0 ? (
            <CartaoLista titulo="Contatos novos sem lead">
              <ul>
                {dados.semLeadLista.map((c) => (
                  <LinhaLista
                    key={c.conversaId}
                    href={`/conversas/${c.conversaId}`}
                    tom="dourado"
                    icone={<UserPlus />}
                    titulo={
                      <b>
                        {c.primeiroNome ?? "Contato"}, final {c.finalTelefone}
                      </b>
                    }
                    apoio="Criar lead: abra a conversa, confira e cadastre."
                    tempo={dataCurta(hojeBrasilia(new Date(c.ultimaEntradaEm)))}
                  />
                ))}
              </ul>
            </CartaoLista>
          ) : null}
        </>
      ) : (
        <Nota tom="alerta">
          <b>O WhatsApp do comercial não carregou.</b> Nada se perdeu: as
          mensagens continuam gravadas. Confira a conexão e recarregue a página.
        </Nota>
      )}
    </section>
  );
}
