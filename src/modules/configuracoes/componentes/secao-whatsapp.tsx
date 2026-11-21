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
const VALIDADE_QR_MS = 120_000;

function textoDoErro(e: Extract<EstadoWhatsapp, { ok: false }>): string {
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

/**
 * Conexão do número da Isadora (PRD 11.15): estado, QR code para parear o
 * aparelho e o webhook que traz as mensagens para o motor nativo. Tudo passa
 * pelas ações do servidor; o token da UAZAPI nunca chega aqui.
 */
export function SecaoWhatsapp() {
  const [estado, setEstado] = useState<EstadoWhatsapp | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const [qrExpirou, setQrExpirou] = useState(false);
  // Cada pedido de QR recomeça a contagem da validade e a releitura.
  const [rodada, setRodada] = useState(0);
  const [pendente, iniciar] = useTransition();
  const qrDesde = useRef<number | null>(null);

  const executar = useCallback((acao: () => Promise<EstadoWhatsapp>, sucesso?: string) => {
    setAviso(null);
    setFalha(null);
    iniciar(async () => {
      const r = await acao();
      // Com a situação já na tela, a falha de um botão aparece embaixo dele e o
      // estado da conexão continua visível.
      setEstado((antes) => (!r.ok && antes?.ok ? antes : r));
      if (!r.ok) setFalha(textoDoErro(r));
      else if (sucesso) setAviso(sucesso);
    });
  }, []);

  // Server action dentro de transição: fora dela o Next pode abortar a chamada.
  useEffect(() => {
    iniciar(async () => setEstado(await situacaoWhatsappAction()));
  }, []);

  const conectando = estado?.ok === true && estado.estado === "conectando";

  // Enquanto o código está na tela, a situação é relida a cada 3 segundos: o QR
  // da UAZAPI muda sozinho e a tela vira "Conectado" assim que o celular lê.
  useEffect(() => {
    if (!conectando) {
      qrDesde.current = null;
      return;
    }
    qrDesde.current = Date.now();
    const id = setInterval(async () => {
      if (Date.now() - (qrDesde.current ?? 0) > VALIDADE_QR_MS) {
        clearInterval(id);
        setQrExpirou(true);
        return;
      }
      setEstado(await situacaoWhatsappAction());
    }, INTERVALO_MS);
    return () => clearInterval(id);
  }, [conectando, rodada]);

  if (!estado) {
    return <p className="text-apoio text-texto-2">Consultando a UAZAPI…</p>;
  }

  if (!estado.ok) {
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

  const rotulo = ROTULO[estado.estado] ?? ROTULO.desconhecido!;
  const webhook = estado.webhook;

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-titulo text-texto text-3">Número da Isadora</h2>
          <Selo variante={rotulo.variante}>{rotulo.texto}</Selo>
        </div>

        {estado.estado === "conectado" ? (
          <>
            <p className="text-texto">
              {estado.numero ? <span className="font-mono">{estado.numero}</span> : "Número conectado"}
              {estado.perfil ? ` · ${estado.perfil}` : null}
            </p>
            {confirmarSaida ? (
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
                ? "O código expirou antes da leitura. Gere outro quando estiver com o celular na mão."
                : "Gere o QR code e leia com o celular que tem o número da Isadora."}
            </p>
            <div>
              <Botao carregando={pendente} onClick={() => {
                  setQrExpirou(false);
                  setRodada((n) => n + 1);
                  executar(conectarWhatsappAction);
                }}>
                Gerar QR code
              </Botao>
            </div>
          </>
        )}
      </section>

      <section className="border-linha flex flex-col gap-3 border-t pt-4">
        <h2 className="font-titulo text-texto text-3">Mensagens para este sistema</h2>
        {webhook?.doApp && webhook.ativo ? (
          <>
            <p className="text-texto">As mensagens deste número chegam a este sistema.</p>
            {webhook.saude === "failing" || webhook.saude === "disabled" ? (
              <FaixaAlerta variante="erro" titulo="A UAZAPI não está conseguindo entregar">
                As últimas entregas falharam. Toque em ligar de novo; se continuar, avise a equipe técnica.
              </FaixaAlerta>
            ) : null}
          </>
        ) : (
          <p className="text-texto-2">
            As mensagens deste número ainda não chegam a este sistema.
            {webhook ? (
              <>
                {" "}Hoje elas vão para <span className="font-mono break-all">{webhook.url}</span>.
              </>
            ) : null}
          </p>
        )}
        <div>
          <Botao
            variante={webhook?.doApp && webhook.ativo ? "secundario" : "primario"}
            carregando={pendente}
            onClick={() => executar(ligarWebhookAction, "Pronto. As mensagens deste número passam a chegar a este sistema.")}
          >
            {webhook?.doApp && webhook.ativo ? "Ligar de novo" : "Receber as mensagens aqui"}
          </Botao>
        </div>
        <p className="text-apoio text-texto-2">
          A Isadora só responde as famílias depois que a equipe técnica ligar o motor dela neste sistema.
        </p>
      </section>

      {falha ? <FaixaAlerta variante="erro" titulo="Nada foi alterado">{falha}</FaixaAlerta> : null}
      {aviso ? (
        <FaixaAlerta variante="sucesso" titulo={aviso} />
      ) : null}
    </div>
  );
}
