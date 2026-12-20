import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { Card, CardBody, CardHead } from "@/components/mockup";
import { Botao } from "@/components/ui/botao";
import type { Papel } from "@/lib/auth/papeis";
import { exigirSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { ErroRepositorio } from "@/lib/dados/erros";
import { modoDados } from "@/lib/dados/modo";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import type { MedicoDaFamilia } from "@/lib/dados/tipos-relacao";
import {
  AbasFicha,
  type AbaFicha,
} from "@/modules/crm/ficha/componentes/abas-ficha";
import {
  listarAnexosFamilia,
  type AnexosFamiliaTela,
} from "@/modules/crm/ficha/anexos";
import { AnexosFamilia } from "@/modules/crm/ficha/componentes/anexos-familia";
import { CabecalhoFicha } from "@/modules/crm/ficha/componentes/cabecalho-ficha";
import { LinhaDoTempo } from "@/modules/crm/ficha/componentes/linha-do-tempo";
import {
  MetaFicha,
  subtituloFicha,
} from "@/modules/crm/ficha/componentes/meta-ficha";
import { PainelDatas } from "@/modules/crm/ficha/componentes/painel-datas";
import { PainelEquipe } from "@/modules/crm/ficha/componentes/painel-equipe";
import { PainelEstadoSensivel } from "@/modules/crm/ficha/componentes/painel-estado-sensivel";
import { PainelComercial } from "@/modules/crm/ficha/componentes/painel-comercial";
import { PainelConversas } from "@/modules/crm/ficha/componentes/painel-conversas";
import { PainelPessoas } from "@/modules/crm/ficha/componentes/painel-pessoas";
import {
  obterAudiosDaFamiliaTela,
  obterConversaDaFamilia,
  obterDadosContratoTela,
  obterFichaTela,
  obterFreioDesfazerSegundos,
  listarLinhaDoTempoTela,
  temJustificativaPendente,
} from "@/modules/crm/ficha/dados";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import { BotaoArteBoasVindas } from "@/modules/crm/arte-boas-vindas/botao-arte";
import { obterTextosArte } from "@/modules/crm/arte-boas-vindas/dados";
import { BotaoCardEnfermeira } from "@/modules/crm/card-enfermeira/botao-card";
import { obterCardEnfermeira } from "@/modules/crm/card-enfermeira/dados";
import {
  ESTADOS_FICHA,
  podeGerarCard,
} from "@/modules/crm/card-enfermeira/regras";
import { MedicosDaFamilia } from "@/modules/medicos/componentes/escolher-medico";
import { AudiosDoAtendimento } from "@/modules/assistencial/evolucao/componentes/audios-do-atendimento";

// Título sem nome de família (DESIGN.md, microcopy 11).
export const metadata: Metadata = { title: "Ficha da família · Kraamzorg OS" };

type Pesquisa = Record<string, string | string[] | undefined>;

/**
 * Ficha 360 (P16, PROMPTS.md): resumo com as quatro datas, linha do tempo,
 * pessoas, comercial, conversas em leitura e o botão de freio em um toque
 * no cabeçalho. Rota registrada em `src/lib/navegacao` pela casca (P10);
 * esta página só troca o conteúdo, dentro de `src/app/(app)/familias`.
 */
export default async function PaginaFicha({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Pesquisa>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const sessao = await exigirSessao("/familias");
  const pesquisa = await searchParams;
  const abaPedida = Array.isArray(pesquisa.aba)
    ? pesquisa.aba[0]
    : pesquisa.aba;

  const ficha = await obterFichaTela(id);
  if (!ficha) notFound();

  const tem = (...papeis: Papel[]) =>
    papeis.some((papel) => sessao.papeis.includes(papel));
  // PRD 13: ficha comercial total para comercial e diretoria, leitura para
  // coordenação e financeiro; dados de contrato para comercial, financeiro
  // e diretoria (a coordenação não tem acesso); conversas para comercial,
  // coordenação e diretoria. O banco barra de verdade; aqui só não oferece
  // o que o papel não pode ver.
  const vePainelComercial = tem(
    "comercial",
    "coordenacao",
    "financeiro",
    "diretoria",
  );
  const veDadosContrato = tem("comercial", "financeiro", "diretoria");
  const veConversas = tem("comercial", "coordenacao", "diretoria");
  // PRD 6.5: o áudio de fechamento fica no prontuário e a coordenação e a
  // diretoria escutam pela ficha do cliente. A função do banco pede AAL2.
  const veAudios = tem("coordenacao", "diretoria") && sessao.aal === "aal2";
  const podeEditarComercial = tem("comercial", "diretoria");
  const podeReverterFreio = tem("coordenacao", "diretoria");
  const contato =
    ficha.pessoas.find((p) => p.contatoPrincipal) ?? ficha.pessoas[0];

  const [eventos, conversa, freioDesfazerSegundos, contrato, justificativa] =
    await Promise.all([
      listarLinhaDoTempoTela(id),
      veConversas
        ? obterConversaDaFamilia(id).catch(() => null)
        : Promise.resolve(null),
      obterFreioDesfazerSegundos(),
      veDadosContrato && contato
        ? obterDadosContratoTela(contato.id, false).then(
            (dados) => ({ dados, indisponivel: false }),
            () => ({ dados: null, indisponivel: true }),
          )
        : Promise.resolve({ dados: null, indisponivel: false }),
      ficha.estadoSensivel !== "normal"
        ? temJustificativaPendente(id)
        : Promise.resolve({ pendente: false, venceEm: null }),
    ]);

  // Arte de boas-vindas só depois do nascimento registrado e nunca com o
  // freio puxado (perda ou intercorrência).
  const textosArte =
    ficha.datas[1]?.valor &&
    (ficha.estadoSensivel === "normal" || ficha.estadoSensivel === "atencao")
      ? await obterTextosArte()
      : null;
  // Card da enfermeira (R6d): só com a titular aceita; quem não lê a equipe
  // (comercial, financeiro) não vê o botão.
  const cardEnfermeira = podeGerarCard({
    papeis: sessao.papeis,
    aal: sessao.aal,
    estadoSensivel: ficha.estadoSensivel,
    estadosPermitidos: ESTADOS_FICHA,
  })
    ? await obterCardEnfermeira(id)
    : null;
  const mae = ficha.pessoas.find((p) => p.papel === "mae");
  // Auditoria 2, item 45: médicos da família escolhidos da base única. A
  // função do banco pede AAL2; sem o código, o cartão só não aparece.
  const medicos: MedicoDaFamilia[] | null =
    tem("comercial", "coordenacao", "diretoria") && sessao.aal === "aal2"
      ? await obterRepositorios()
          .then((r) => r.relacao.medicos.daFamilia(id))
          .catch(() => null)
      : null;

  // Lote C (0171): PDFs anexados à família, só diretoria; sem AAL2 o
  // cartão pede o código. Na demonstração não há storage, o cartão some.
  const anexos: AnexosFamiliaTela | null =
    !tem("diretoria") || modoDados() === "demonstracao"
      ? null
      : sessao.aal !== "aal2"
        ? { situacao: "sem_permissao" }
        : await criarClienteServidor()
            .then((cliente) => listarAnexosFamilia(cliente, id))
            .then(
              (itens): AnexosFamiliaTela => ({ situacao: "ok", itens }),
              (erro): AnexosFamiliaTela =>
                erro instanceof ErroRepositorio &&
                erro.codigo === "sem_permissao"
                  ? { situacao: "sem_permissao" }
                  : { situacao: "erro" },
            );

  const abas: AbaFicha[] = [{ chave: "tempo", rotulo: "Linha do tempo" }];
  if (vePainelComercial) abas.push({ chave: "comercial", rotulo: "Comercial" });
  if (veConversas) abas.push({ chave: "conversas", rotulo: "Conversas" });
  if (veAudios) abas.push({ chave: "audios", rotulo: "Áudios do atendimento" });
  const aba = abas.some((a) => a.chave === abaPedida) ? abaPedida! : "tempo";
  // A leitura dos áudios é auditada: só roda com a aba aberta.
  const audios =
    veAudios && aba === "audios" ? await obterAudiosDaFamiliaTela(id) : null;
  // Freio puxado (qualquer estado sensível): a tela da família perde os
  // tons de apoio e as ilustrações (PRD 20.2 [v4.4], regra 3).
  const semTom = ficha.estadoSensivel !== "normal";

  // Sem título genérico "Ficha da família": o nome já é o h1 do cabeçalho
  // da família logo abaixo, e um segundo h1 confunde o leitor de tela
  // (crítica do CRM, P1 item 12). No lugar, o link de volta, como no
  // protótipo.
  const voltarParaPipeline = tem("comercial", "diretoria");
  const backHref = voltarParaPipeline ? "/pipeline" : "/familias";
  const backRotulo = voltarParaPipeline ? "Vendas" : "Clientes";

  return (
    <>
      <Link
        href={backHref}
        className="text-apoio text-texto-2 hover:text-texto min-h-toque -ml-1 inline-flex items-center gap-1.5 pt-2 font-medium no-underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.75} />
        {backRotulo}
      </Link>

      <div className="flex flex-col gap-[14px] pt-2">
        <CabecalhoFicha
          familiaId={ficha.familiaId}
          nome={ficha.nome}
          meta={<MetaFicha ficha={ficha} />}
          subtitulo={subtituloFicha(ficha)}
          abas={
            <AbasFicha familiaId={ficha.familiaId} abas={abas} ativa={aba} />
          }
          estadoSensivelInicial={ficha.estadoSensivel}
          estadoSensivelEmInicial={ficha.estadoSensivelEm}
          podeReverter={podeReverterFreio}
          freioDesfazerSegundos={freioDesfazerSegundos}
          justificativaPendente={justificativa.pendente}
          justificativaVenceEm={justificativa.venceEm}
        />

        <div className="grid grid-cols-1 items-start gap-[14px] lg:grid-cols-[minmax(0,1fr)_330px]">
          <div className="min-w-0">
            <div>
              {aba === "tempo" ? (
                <LinhaDoTempo
                  eventos={eventos}
                  emLuto={
                    ficha.estadoSensivel === "bloqueio_total" ||
                    ficha.estadoSensivel === "encerrado_sensivel"
                  }
                  semTom={semTom}
                />
              ) : null}
              {aba === "comercial" && vePainelComercial ? (
                <Card>
                  <CardHead titulo="Comercial" />
                  <CardBody>
                    <PainelComercial
                      familiaId={ficha.familiaId}
                      oportunidade={ficha.oportunidade}
                      pessoas={ficha.pessoas}
                      dadosContrato={contrato.dados}
                      dadosContratoIndisponiveis={contrato.indisponivel}
                      veDadosContrato={veDadosContrato}
                      naoContatar={ficha.naoContatar}
                      dataNascimento={ficha.datas[1]?.valor ?? null}
                      dataAlta={ficha.datas[2]?.valor ?? null}
                      podeEditar={podeEditarComercial}
                      hoje={hojeBrasilia()}
                      semTom={semTom}
                      acoesVenda={
                        podeEditarComercial &&
                        (ficha.estadoSensivel === "normal" ||
                          ficha.estadoSensivel === "atencao") ? (
                          <>
                            {ficha.oportunidade?.pipeline === 1 &&
                            [
                              "em_conversa_ia",
                              "qualificado",
                              "nutricao",
                            ].includes(ficha.oportunidade.estagioP1 ?? "") &&
                            !ficha.naoContatar ? (
                              <Botao
                                asChild
                                variante="secundario"
                                tamanho="compacto"
                              >
                                <Link
                                  href={`/sessoes-venda/nova?familia=${ficha.familiaId}`}
                                >
                                  Marcar conversa de orientação
                                </Link>
                              </Botao>
                            ) : null}
                            <Botao
                              asChild
                              variante="secundario"
                              tamanho="compacto"
                            >
                              <Link
                                href={`/familias/${ficha.familiaId}/proposta`}
                              >
                                Abrir a proposta
                              </Link>
                            </Botao>
                            <Botao
                              asChild
                              variante="secundario"
                              tamanho="compacto"
                            >
                              <Link
                                href={`/familias/${ficha.familiaId}/pedido`}
                              >
                                Abrir o pedido de venda
                              </Link>
                            </Botao>
                            {ficha.oportunidade?.estagioP2 &&
                            !["proposta_enviada", "em_negociacao"].includes(
                              ficha.oportunidade.estagioP2,
                            ) ? (
                              <Botao
                                asChild
                                variante="secundario"
                                tamanho="compacto"
                              >
                                <Link
                                  href={`/familias/${ficha.familiaId}/contrato`}
                                >
                                  Abrir o contrato
                                </Link>
                              </Botao>
                            ) : null}
                          </>
                        ) : null
                      }
                    />
                  </CardBody>
                </Card>
              ) : null}
              {aba === "audios" && veAudios ? (
                <Card>
                  <CardHead titulo="Áudios do atendimento" />
                  <CardBody>
                    {audios ? (
                      <AudiosDoAtendimento
                        embutido
                        dados={audios}
                        podeTranscrever={
                          tem("coordenacao") && audios.transcricaoAtiva
                        }
                      />
                    ) : (
                      <p className="text-corpo text-texto-2">
                        Não foi possível abrir os áudios agora. Tente de novo em
                        instantes.
                      </p>
                    )}
                  </CardBody>
                </Card>
              ) : null}
              {aba === "conversas" && veConversas ? (
                <Card>
                  <CardHead titulo="Conversas" />
                  <CardBody>
                    <PainelConversas conversa={conversa} semTom={semTom} />
                  </CardBody>
                </Card>
              ) : null}
            </div>
          </div>

          <aside
            className="flex flex-col gap-[14px]"
            aria-label="Datas, pessoas e estado sensível"
          >
            <PainelDatas ficha={ficha} />
            {textosArte ? (
              <BotaoArteBoasVindas
                familiaId={id}
                nomeMae={mae?.nome ?? ""}
                gemeos={ficha.gemelar}
                textos={textosArte}
              />
            ) : null}
            {cardEnfermeira ? (
              <BotaoCardEnfermeira
                key={cardEnfermeira.profissionalId}
                card={cardEnfermeira}
              />
            ) : null}
            <PainelEquipe />
            <PainelPessoas pessoas={ficha.pessoas} semTom={semTom} />
            {medicos ? (
              <MedicosDaFamilia familiaId={ficha.familiaId} medicos={medicos} />
            ) : null}
            {anexos ? (
              <AnexosFamilia familiaId={ficha.familiaId} anexos={anexos} />
            ) : null}
            <PainelEstadoSensivel estado={ficha.estadoSensivel} />
          </aside>
        </div>
      </div>
    </>
  );
}
