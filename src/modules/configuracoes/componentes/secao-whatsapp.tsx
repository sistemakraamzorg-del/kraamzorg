"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import {
  conectarWhatsappAction,
  desconectarWhatsappAction,
  ligarWebhookAction,
  situacaoWhatsappAction,
  type EstadoWhatsapp,
} from "../acoes/whatsapp";

const INTERVALO_MS = 3_000;
// A tela gera o código sozinha e troca por outro quando ele vence. Depois de
// tantas rodadas sem leitura (uns 10 minutos), para e espera um toque.
const RODADAS_AUTOMATICAS = 5;
const VALIDADE_QR_MS = 120_000;

type Falha = Extract<EstadoWhatsapp, { ok: false }>;
type Situacao = Extract<EstadoWhatsapp, { ok: true }>;

function textoDoErro(e: Falha): string {
  switch (e.erro) {
    case "sem_permissao":
      return "Só a diretoria, com a verificação em duas etapas ativa, conecta o WhatsApp da Isadora.";
    case "nao_configurada":
      return "A UAZAPI ainda não está configurada neste ambiente. Peça à equipe técnica para preencher o endereço e o token da instância no servidor.";
    case "endereco_local":
      return "Este endereço só existe no seu computador, e a UAZAPI não consegue chegar nele. Faça este passo pela homologação ou pela produção.";
    case "motor_desligado":
      return "O motor da Isadora ainda não está ligado neste sistema. Se as mensagens viessem para cá agora, ninguém responderia as famílias. Peça à equipe técnica para ligar o motor e toque de novo.";
    case "recusada":
      return `A UAZAPI recusou o pedido${"http" in e && e.http ? ` (código ${e.http})` : ""}. Confira se o token da instância está certo e tente de novo.`;
    default:
      return "A UAZAPI não respondeu agora. Tente de novo em instantes.";
  }
}

const ROTULO: Record<string, { texto: string; variante: "sucesso" | "aviso" | "neutro" }> = {
  conectado: { texto: "Conectado", variante: "sucesso" },
  conectando: { texto: "Aguardando a leitura do código", variante: "aviso" },
  desconectado: { texto: "Desconectado", variante: "neutro" },
  hibernado: { texto: "Em pausa na UAZAPI", variante: "neutro" },
  desconhecido: { texto: "Situação desconhecida", variante: "neutro" },
};

const parado = (s: Situacao) => s.estado === "desconectado" || s.estado === "hibernado";
const webhookNoApp = (s: Situacao) => !!s.webhook?.doApp && s.webhook.ativo;
const webhookFalhando = (s: Situacao) => s.webhook?.saude === "failing" || s.webhook?.saude === "disabled";

/**
 * Conexão do número da Isadora (PRD 11.15). Quem abre só precisa ler o QR code:
 * a tela gera o código sozinha, troca por outro quando ele vence e, com o motor
 * nativo ligado, aponta o webhook para este sistema assim que o número conecta.
 * Tudo passa pelas ações do servidor; o token da UAZAPI nunca chega aqui.
 *
 * `compacta`: o cartão do topo da tela da Isadora. Só aparece quando há algo a
 * fazer (número desconectado ou entregas falhando) e some em silêncio quando a
 * UAZAPI não está configurada ou quem vê não é da diretoria.
 */
export function SecaoWhatsapp({ compacta = false }: { compacta?: boolean }) {
  const [estado, setEstado] = useState<EstadoWhatsapp | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const [qrExpirou, setQrExpirou] = useState(false);
  // Cada pedido de QR recomeça a contagem da validade e a releitura.
  const [rodada, setRodada] = useState(0);
  const [pendente, iniciar] = useTransition();
  const qrDesde = useRef<number | null>(null);
  const rodadas = useRef(0);
  // Depois de desconectar de propósito, a tela não gera outro código sozinha.
  const automatico = useRef(true);
  const webhookTentado = useRef(false);

  /** Passos automáticos depois de cada leitura: QR quando parado, webhook quando conectado. */
  const seguir = useCallback(async (r: EstadoWhatsapp): Promise<EstadoWhatsapp> => {
    let atual = r;
    if (atual.ok && parado(atual) && automatico.current) {
      if (rodadas.current < RODADAS_AUTOMATICAS) {
        rodadas.current += 1;
        setQrExpirou(false);
        setRodada((n) => n + 1);
        atual = await conectarWhatsappAction();
      } else {
        setQrExpirou(true);
      }
    }
    if (atual.ok && atual.estado === "conectado") {
      rodadas.current = 0;
      if (atual.motorNativo && !webhookNoApp(atual) && !webhookTentado.current) {
        webhookTentado.current = true;
        const w = await ligarWebhookAction();
        if (w.ok) {
          atual = w;
          setAviso("Pronto. As mensagens deste número passam a chegar a este sistema.");
        } else {
          setFalha(textoDoErro(w));
        }
      }
    }
    return atual;
  }, []);

  const executar = useCallback(
    (acao: () => Promise<EstadoWhatsapp>, sucesso?: string) => {
      setAviso(null);
      setFalha(null);
      iniciar(async () => {
        const r = await seguir(await acao());
        // Com a situação já na tela, a falha de um botão aparece embaixo dele e o
        // estado da conexão continua visível.
        setEstado((antes) => (!r.ok && antes?.ok ? antes : r));
        if (!r.ok) setFalha(textoDoErro(r));
        else if (sucesso) setAviso(sucesso);
      });
    },
    [seguir],
  );

  // Server action dentro de transição: fora dela o Next pode abortar a chamada.
  useEffect(() => {
    iniciar(async () => setEstado(await seguir(await situacaoWhatsappAction())));
  }, [seguir]);

  const conectando = estado?.ok === true && estado.estado === "conectando";

  // Enquanto o código está na tela, a situação é relida a cada 3 segundos: o QR
  // da UAZAPI muda sozinho e a tela vira "Conectado" assim que o celular lê.
  // Código vencido volta como "desconectado" e `seguir` pede outro.
  useEffect(() => {
    if (!conectando) {
      qrDesde.current = null;
      return;
    }
    qrDesde.current = Date.now();
    const id = setInterval(() => {
      // Trava de segurança: a UAZAPI renova o código sozinha, mas a releitura
      // não fica rodando para sempre numa aba esquecida.
      if (Date.now() - (qrDesde.current ?? 0) > VALIDADE_QR_MS) {
        rodadas.current += 1;
        qrDesde.current = Date.now();
        if (rodadas.current > RODADAS_AUTOMATICAS) {
          clearInterval(id);
          setQrExpirou(true);
          return;
        }
      }
      iniciar(async () => setEstado(await seguir(await situacaoWhatsappAction())));
    }, INTERVALO_MS);
    return () => clearInterval(id);
  }, [conectando, rodada, seguir]);

  const gerarQr = () => {
    automatico.current = true;
    rodadas.current = 0;
    setQrExpirou(false);
    setRodada((n) => n + 1);
    executar(conectarWhatsappAction);
  };

  if (!estado) {
    return compacta ? null : <p className="text-apoio text-texto-2">Consultando a UAZAPI…</p>;
  }

  if (!estado.ok) {
    if (compacta && (estado.erro === "sem_permissao" || estado.erro === "nao_configurada")) return null;
    return (
      <div className="flex flex-col gap-3">
        <FaixaAlerta variante="erro" titulo="Não deu para falar com a UAZAPI">
          {textoDoErro(estado)}
        </FaixaAlerta>
        {estado.erro !== "sem_permissao" && estado.erro !== "nao_configurada" ? (
          <div>
            <Botao variante="secundario" carregando={pendente} onClick={() => executar(situacaoWhatsappAction)}>
              Tentar de novo
            </Botao>
          </div>
        ) : null}
      </div>
    );
  }

  // No topo da Isadora, número conectado e entregas em dia não pedem nada.
  if (compacta && estado.estado === "conectado" && !webhookFalhando(estado) && !falha && !aviso) return null;

  const rotulo = ROTULO[estado.estado] ?? ROTULO.desconhecido!;
  const webhook = estado.webhook;
  const noApp = webhookNoApp(estado);

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-titulo text-texto text-3">
            {compacta && estado.estado !== "conectado" ? "Conecte o WhatsApp da Isadora" : "Número da Isadora"}
          </h2>
          <Selo variante={rotulo.variante}>{rotulo.texto}</Selo>
        </div>

        {estado.estado === "conectado" ? (
          <>
            <p className="text-texto">
              {estado.numero ? <span className="font-mono">{estado.numero}</span> : "Número conectado"}
              {estado.perfil ? ` · ${estado.perfil}` : null}
            </p>
            {compacta ? null : confirmarSaida ? (
              <div className="flex flex-col gap-2">
                <p className="text-apoio text-texto-2">
                  Ao desconectar, a Isadora para de receber e de enviar mensagens por este número até alguém ler um novo QR code.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Botao
                    variante="perigo"
                    carregando={pendente}
                    onClick={() => {
                      setConfirmarSaida(false);
                      automatico.current = false;
                      executar(desconectarWhatsappAction, "Número desconectado.");
                    }}
                  >
                    Desconectar agora
                  </Botao>
                  <Botao variante="secundario" onClick={() => setConfirmarSaida(false)}>
                    Manter conectado
                  </Botao>
                </div>
              </div>
            ) : (
              <div>
                <Botao variante="secundario" onClick={() => setConfirmarSaida(true)}>
                  Desconectar
                </Botao>
              </div>
            )}
          </>
        ) : conectando && !qrExpirou ? (
          <div className="flex flex-col gap-3 min-[720px]:flex-row min-[720px]:items-start">
            {estado.qrcode ? (
              // eslint-disable-next-line @next/next/no-img-element -- data URL gerada pela UAZAPI
              <img
                src={estado.qrcode}
                alt="QR code para conectar o WhatsApp da Isadora"
                width={240}
                height={240}
                className="rounded-2 bg-branco size-60 p-2"
              />
            ) : (
              <p className="text-apoio text-texto-2">Gerando o código…</p>
            )}
            <ol className="text-texto flex list-decimal flex-col gap-1.5 pl-5">
              <li>Pegue o celular que tem o número da Isadora.</li>
              <li>No WhatsApp, toque em Aparelhos conectados e depois em Conectar um aparelho.</li>
              <li>Aponte a câmera para o código. Esta tela muda sozinha quando a conexão terminar.</li>
            </ol>
          </div>
        ) : (
          <>
            <p className="text-texto-2">
              {qrExpirou
                ? "O código venceu algumas vezes sem leitura. Gere outro quando estiver com o celular na mão."
                : pendente
                  ? "Gerando o código…"
                  : "Gere o QR code e leia com o celular que tem o número da Isadora."}
            </p>
            <div>
              <Botao carregando={pendente} onClick={gerarQr}>
                Gerar QR code
              </Botao>
            </div>
          </>
        )}
      </section>

      {compacta && !webhookFalhando(estado) ? null : (
        <section className="border-linha flex flex-col gap-3 border-t pt-4">
          <h2 className="font-titulo text-texto text-3">Mensagens para este sistema</h2>
          {noApp ? (
            <>
              <p className="text-texto">As mensagens deste número chegam a este sistema.</p>
              {webhookFalhando(estado) ? (
                <FaixaAlerta variante="erro" titulo="A UAZAPI não está conseguindo entregar">
                  As últimas entregas falharam. Toque em ligar de novo; se continuar, avise a equipe técnica.
                </FaixaAlerta>
              ) : null}
            </>
          ) : estado.motorNativo ? (
            <p className="text-texto-2">
              As mensagens deste número ainda não chegam a este sistema.
              {webhook ? (
                <>
                  {" "}Hoje elas vão para <span className="font-mono break-all">{webhook.url}</span>.
                </>
              ) : null}
            </p>
          ) : (
            <p className="text-texto-2">
              As mensagens continuam indo para o atendimento atual. Elas passam a chegar aqui sozinhas quando a equipe técnica ligar o motor da Isadora neste sistema.
            </p>
          )}
          {estado.motorNativo && (!noApp || webhookFalhando(estado)) ? (
            <div>
              <Botao
                variante={noApp ? "secundario" : "primario"}
                carregando={pendente}
                onClick={() => executar(ligarWebhookAction, "Pronto. As mensagens deste número passam a chegar a este sistema.")}
              >
                {noApp ? "Ligar de novo" : "Receber as mensagens aqui"}
              </Botao>
            </div>
          ) : null}
        </section>
      )}

      {falha ? <FaixaAlerta variante="erro" titulo="Nada foi alterado">{falha}</FaixaAlerta> : null}
      {aviso ? <FaixaAlerta variante="sucesso" titulo={aviso} /> : null}
    </div>
  );
}
