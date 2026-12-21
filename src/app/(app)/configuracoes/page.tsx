import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardBody, Eyebrow, Nota } from "@/components/mockup";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { ChaveDeCasa } from "@/components/ilustracoes";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { exigirSessao } from "@/lib/auth/sessao";
import {
  AbasConfiguracoes,
  type AbaConfiguracoes,
} from "@/modules/configuracoes/componentes/abas";
import { SecaoCanais } from "@/modules/configuracoes/componentes/secao-canais";
import { SecaoCondicoes } from "@/modules/configuracoes/componentes/secao-condicoes";
import { SecaoMensagens } from "@/modules/configuracoes/componentes/secao-mensagens";
import { SecaoPacotes } from "@/modules/configuracoes/componentes/secao-pacotes";
import { SecaoParametros } from "@/modules/configuracoes/componentes/secao-parametros";
import { SecaoRegioes } from "@/modules/configuracoes/componentes/secao-regioes";
import { SecaoRegua } from "@/modules/configuracoes/componentes/secao-regua";
import { SecaoTermosAlerta } from "@/modules/configuracoes/componentes/secao-termos-alerta";
import { SecaoWhatsapp } from "@/modules/configuracoes/componentes/secao-whatsapp";
import { podeVerTudo } from "@/modules/configuracoes/dados/tipos";
import { diasDosPacotes } from "@/modules/configuracoes/importar-clientes/csv";
import { SecaoImportarClientes } from "@/modules/configuracoes/importar-clientes/secao-importar-clientes";
import { obterRepositorioModulo } from "@/modules/configuracoes/dados";
import { SecaoColunasPipeline } from "@/modules/crm/pipeline/componentes/secao-colunas-pipeline";
import { SecaoPdfsAutentique } from "@/modules/crm/contrato/componentes/secao-pdfs-autentique";
import { buscaLigada } from "@/modules/crm/contrato/busca-autentique";

export const metadata: Metadata = { title: "Configurações · Kraamzorg OS" };
// A importação de clientes (ação desta página) faz uma chamada por linha.
export const maxDuration = 300;

const ABAS_DIRETORIA: AbaConfiguracoes[] = [
  { chave: "parametros", rotulo: "Parâmetros" },
  { chave: "pacotes", rotulo: "Pacotes e preços" },
  { chave: "regioes", rotulo: "Regiões e localidades" },
  { chave: "condicoes", rotulo: "Condições comerciais" },
  { chave: "mensagens", rotulo: "Mensagens" },
  { chave: "termos-alerta", rotulo: "Termos de alerta" },
  { chave: "regua", rotulo: "Régua" },
  // [v4.8] R6, ação 10: ordem das colunas do quadro de vendas (PRD 7.2)
  { chave: "colunas-vendas", rotulo: "Colunas de vendas" },
  // [v4.9] R7: conexão do número da Isadora com a UAZAPI (QR code e webhook)
  { chave: "whatsapp", rotulo: "WhatsApp da Isadora" },
  // [D-39, item 5] links por canal (bio, anúncios) com código de origem e UTM
  { chave: "canais", rotulo: "Canais de captação" },
  // [0161] clientes que já assinaram fora do sistema
  { chave: "importar-clientes", rotulo: "Importar clientes" },
];

const ABAS_COORDENACAO: AbaConfiguracoes[] = [
  { chave: "termos-alerta", rotulo: "Termos de alerta" },
];

/** Os três blocos de atalho do mockup, apontando para as abas que já existem. */
const ATALHOS: { titulo: string; texto: string; abas: string[] }[] = [
  {
    titulo: "Catálogo",
    texto: "Pacotes e versões de preço, condições de pagamento.",
    abas: ["pacotes", "condicoes"],
  },
  {
    titulo: "Operação",
    texto: "Cidades e regiões atendidas e a régua de contato.",
    abas: ["regioes", "regua"],
  },
  {
    titulo: "Agente e segurança",
    texto: "Mensagens da família e termos que disparam alerta.",
    abas: ["mensagens", "termos-alerta"],
  },
];

const BLOCO_TABELA =
  "min-[720px]:rounded-3 min-[720px]:bg-superficie min-[720px]:shadow-1 min-[720px]:p-4 lg:p-5";

/**
 * Configurações (P13): parâmetros com validação por tipo e histórico,
 * pacotes e versões com vigência, regiões e localidades, condições
 * comerciais, mensagens com prévia e fluxo de rascunho para aprovado,
 * termos de alerta para a coordenação e faixas da régua.
 *
 * Diretoria vê tudo; coordenação vê só termos de alerta (PRD 13, "Parâmetros
 * e configurações"). O proxy e `exigirSessao` já garantem que só esses dois
 * papéis chegam nesta rota (`src/lib/navegacao/index.ts`); aqui a tela
 * ainda decide o que cada um vê dentro dela, porque a matriz do PRD 13 é
 * mais estreita que "ter acesso à rota".
 */
export default async function PaginaConfiguracoes({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sessao = await exigirSessao("/configuracoes");
  const vePreco = podeVerTudo(sessao.papeis);
  // [0174] aba temporária: só com a busca na Autentique ligada
  const abas = vePreco
    ? buscaLigada()
      ? [...ABAS_DIRETORIA, { chave: "pdfs-autentique", rotulo: "PDFs na Autentique" }]
      : ABAS_DIRETORIA
    : ABAS_COORDENACAO;

  const pedida = (await searchParams).aba;
  const abaPedida = Array.isArray(pedida) ? pedida[0] : pedida;
  const aba = abas.some((a) => a.chave === abaPedida)
    ? abaPedida!
    : abas[0]!.chave;
  // [v4.8] A pessoa pediu uma seção que a função dela não edita: a tela diz
  // isso em vez de só cair em outra aba.
  const secaoDeOutraFuncao =
    !vePreco &&
    !!abaPedida &&
    abaPedida !== aba &&
    ABAS_DIRETORIA.find((a) => a.chave === abaPedida);

  // Item 7: a proposta manda para cá e o link leva de volta. Só caminho interno de proposta.
  const voltarPedido = (await searchParams).voltar;
  const voltarPara = Array.isArray(voltarPedido)
    ? voltarPedido[0]
    : voltarPedido;
  const voltarProposta =
    voltarPara && /^\/familias\/[0-9a-f-]{36}\/proposta$/.test(voltarPara)
      ? voltarPara
      : null;

  return (
    <>
      {voltarProposta && vePreco ? (
        <Link
          href={voltarProposta}
          className="text-apoio text-texto-2 hover:text-texto min-h-toque -ml-1 inline-flex items-center gap-1.5 pt-2 font-medium no-underline"
        >
          Voltar para a proposta
        </Link>
      ) : null}
      <CabecalhoTela
        titulo="Configurações"
        subtitulo={
          vePreco
            ? "Parâmetros, preços, regiões, condições comerciais, mensagens, termos de alerta, a régua de contato, as colunas dos quadros de vendas e os canais de captação."
            : "Os termos que disparam alerta ou bloqueio para a equipe de saúde."
        }
      />
      <Nota className="mt-3.5">
        <b>Tudo nesta tela a própria Kraamzorg pode mudar,</b> sem pedir nada à
        equipe técnica.
      </Nota>
      {/* [v4.8] Item que não edita diz por quê (PRD 20, item 8). */}
      {vePreco ? (
        <p className="text-apoio text-texto-2 mt-2">
          Se um item não abrir para edição, o motivo aparece junto dele: ajuste
          que fica com a equipe técnica ou texto que está em uso e volta para
          rascunho ao mudar.
        </p>
      ) : (
        <Nota className="mt-2">
          <b>A sua função edita os termos de alerta.</b> Parâmetros, pacotes e
          preços, regiões, condições comerciais, mensagens e régua são editados
          só pela diretoria. Se precisar mudar algum deles, fale com a
          diretoria.
        </Nota>
      )}
      {secaoDeOutraFuncao ? (
        <FaixaAlerta
          variante="info"
          titulo={`A seção ${secaoDeOutraFuncao.rotulo} é editada só pela diretoria`}
          className="mt-3.5"
        >
          A sua função não tem permissão para ela. Você continua nos termos de
          alerta.
        </FaixaAlerta>
      ) : null}
      <div className="mt-3.5">
        <AbasConfiguracoes abas={abas} ativa={aba} />
      </div>
      {/* Tela densa (DESIGN.md, 2: Restrained): as tabelas moram num bloco
          branco no computador; no celular cada linha já vira um cartão. */}
      <div className="pt-3.5">
        {aba === "parametros" && vePreco ? (
          <div className={BLOCO_TABELA}>
            <SecaoParametros />
          </div>
        ) : aba === "pacotes" && vePreco ? (
          <SecaoPacotes />
        ) : aba === "regioes" && vePreco ? (
          <SecaoRegioes />
        ) : aba === "condicoes" && vePreco ? (
          <div className={BLOCO_TABELA}>
            <SecaoCondicoes />
          </div>
        ) : aba === "mensagens" && vePreco ? (
          <SecaoMensagens />
        ) : aba === "termos-alerta" ? (
          <div className={BLOCO_TABELA}>
            <SecaoTermosAlerta />
          </div>
        ) : aba === "regua" && vePreco ? (
          <SecaoRegua />
        ) : aba === "colunas-vendas" && vePreco ? (
          <div className={BLOCO_TABELA}>
            <SecaoColunasPipeline />
          </div>
        ) : aba === "canais" && vePreco ? (
          <div className="rounded-3 bg-superficie shadow-1 p-4 lg:p-5">
            <SecaoCanais />
          </div>
        ) : aba === "importar-clientes" && vePreco ? (
          <div className="rounded-3 bg-superficie shadow-1 p-4 lg:p-5">
            <SecaoImportarClientes
              diasPacotes={diasDosPacotes(
                await (
                  await obterRepositorioModulo()
                ).listarPacotesComVersoes(),
              )}
            />
          </div>
        ) : aba === "pdfs-autentique" && vePreco && buscaLigada() ? (
          <div className="rounded-3 bg-superficie shadow-1 p-4 lg:p-5">
            <SecaoPdfsAutentique />
          </div>
        ) : aba === "whatsapp" && vePreco ? (
          <div className="rounded-3 bg-superficie shadow-1 p-4 lg:p-5">
            <SecaoWhatsapp />
          </div>
        ) : (
          <EstadoVazio
            ilustracao={<ChaveDeCasa tamanho={104} />}
            titulo="Esta seção não faz parte da sua função"
            texto="Volte para os termos de alerta ou fale com a diretoria se precisar de mais acesso."
          />
        )}
      </div>
      {vePreco ? (
        <div className="mt-3.5 grid grid-cols-1 gap-3.5 lg:grid-cols-3">
          {ATALHOS.map((a) => (
            <Card key={a.titulo}>
              <CardBody>
                <Eyebrow>{a.titulo}</Eyebrow>
                <p className="mt-[7px] text-[11.5px] leading-[1.7]">
                  {a.texto}
                </p>
                <div className="mt-2 flex flex-wrap gap-x-3">
                  {a.abas.map((chave) => (
                    <Link
                      key={chave}
                      href={`/configuracoes?aba=${chave}`}
                      className="text-dourado-texto inline-flex min-h-11 items-center text-[12.5px] font-medium underline underline-offset-2 lg:min-h-8"
                    >
                      {ABAS_DIRETORIA.find((x) => x.chave === chave)?.rotulo}
                    </Link>
                  ))}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      ) : null}
    </>
  );
}
