import type { Metadata } from "next";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { ResultadoBuscaMedicos } from "@/lib/dados/tipos-relacao";
import { PainelBaseMedicos } from "@/modules/medicos/componentes/painel-base-medicos";

export const metadata: Metadata = { title: "Médicos · Kraamzorg OS" };

/**
 * Base única de médicos da Kraamzorg (Auditoria 2, itens 45 a 47): busca
 * por nome e sobrenome ou CRM, cadastro com CRM opcional e UF, link para a
 * equipe conferir no Guia Médico do CREMESP. [v4.8] D-26: sem classificação
 * parceiro x assistente na tela. A ficha da família e a entrevista
 * pré-natal escolhem daqui.
 */
export default async function PaginaMedicos() {
  const usuario = await exigirSessao("/medicos");
  const semMfa = usuario.aal !== "aal2";

  let inicial: ResultadoBuscaMedicos | null = null;
  let falhou = false;
  if (!semMfa) {
    try {
      const { relacao } = await obterRepositorios();
      inicial = await relacao.medicos.buscar("");
    } catch (erro) {
      falhou = !(
        erro instanceof ErroRepositorio && erro.codigo === "sem_permissao"
      );
    }
  }

  return (
    <>
      <CabecalhoTela
        titulo="Médicos"
        subtitulo="A base única da Kraamzorg: procure pelo nome ou pelo CRM antes de cadastrar, para o mesmo médico não entrar duas vezes."
      />
      <div className="flex max-w-[860px] flex-col gap-8 pt-6">
        {semMfa ? (
          <div className="rounded-3 bg-superficie shadow-1 flex max-w-[560px] flex-col gap-3 p-5">
            <p className="text-corpo text-texto flex items-start gap-3">
              <LockKeyhole
                className="text-texto-2 mt-1 size-4 shrink-0"
                aria-hidden="true"
                strokeWidth={1.75}
              />
              A base de médicos se liga às famílias, por isso pede o código do
              aplicativo de verificação antes de abrir.
            </p>
            <Botao
              asChild
              variante="secundario"
              tamanho="compacto"
              className="self-start"
            >
              <Link
                href={`${usuario.aalPossivel === "aal2" ? "/mfa/desafio" : "/mfa/cadastro"}?proximo=${encodeURIComponent("/medicos")}`}
              >
                Confirmar com o código
              </Link>
            </Botao>
          </div>
        ) : falhou || !inicial ? (
          <FaixaAlerta
            variante={falhou ? "erro" : "info"}
            titulo={
              falhou
                ? "A base de médicos não abriu agora"
                : "A base de médicos não faz parte da sua função"
            }
          >
            {falhou
              ? "Confira a conexão e recarregue a página. Nada foi alterado."
              : "A base de médicos é do comercial, da coordenação e da diretoria."}
          </FaixaAlerta>
        ) : (
          <PainelBaseMedicos inicial={inicial} />
        )}
      </div>
    </>
  );
}
