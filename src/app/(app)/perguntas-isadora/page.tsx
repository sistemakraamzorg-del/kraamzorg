import type { Metadata } from "next";
import { SinoCalmo } from "@/components/ilustracoes";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import { CartaoPergunta } from "@/modules/agente/perguntas/componentes/cartao-pergunta";
import { listarPerguntasAbertas } from "@/modules/agente/perguntas/dados";

export const metadata: Metadata = {
  title: "Perguntas da Isadora · Kraamzorg OS",
};

/**
 * Perguntas da Isadora (PRD 11.14): as consultas que ela abriu à equipe sem
 * transferir a conversa e que ainda esperam resposta. Responder aqui conclui
 * a tarefa "Responder à Isadora" e ela devolve a resposta à família.
 */
export default async function PaginaPerguntasIsadora({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigirSessao("/perguntas-isadora");
  const respondida = (await searchParams).respondida === "1";
  const perguntas = await listarPerguntasAbertas().catch(() => null);

  return (
    <>
      <CabecalhoTela
        sobretitulo="Atendimento"
        titulo="Perguntas da Isadora"
        subtitulo="O que a Isadora perguntou à equipe e ainda espera resposta. A conversa continua com ela."
      />
      <div className="flex flex-col gap-3 pt-5">
        {respondida ? (
          <FaixaAlerta variante="sucesso" titulo="Resposta enviada">
            A Isadora leva a resposta à família na próxima mensagem dela.
          </FaixaAlerta>
        ) : null}
        {perguntas === null ? (
          <FaixaAlerta
            variante="erro"
            titulo="As perguntas não carregaram agora"
          >
            Confira a conexão e recarregue a página. Se continuar, avise a
            equipe técnica.
          </FaixaAlerta>
        ) : perguntas.length === 0 ? (
          <EstadoVazio
            nivelTitulo="h2"
            ilustracao={<SinoCalmo tamanho={104} />}
            titulo="Nenhuma pergunta esperando resposta"
            texto="Quando a Isadora precisar confirmar algo com a equipe, a pergunta aparece aqui."
          />
        ) : (
          <>
            <h2 className="sr-only">Perguntas abertas</h2>
            {perguntas.map((p) => (
              <CartaoPergunta key={p.id} pergunta={p} />
            ))}
          </>
        )}
      </div>
    </>
  );
}
