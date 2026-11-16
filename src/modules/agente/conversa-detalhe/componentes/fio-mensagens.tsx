import { AtSign, Bot, Mic, UserCheck } from "lucide-react";
import type { Mensagem } from "@/lib/dados/tipos";
import type { ItemFio } from "../../tipos";
import { cn } from "@/lib/utils";
import { horaBrasilia } from "../../formatacao";
import { rotuloDoDia } from "../../conversas/lista";

/**
 * Mensagem sem texto (foto, áudio, vídeo, documento): a lista nunca mostra
 * prévia automática do arquivo, porque pode ser saúde (telas.md C2,
 * "mídia recebida": "Pode conter informação de saúde. Abra com cuidado.").
 */
const FRASE_MIDIA: Record<string, string> = {
  imagem: "Chegou uma foto pelo WhatsApp",
  audio: "Chegou um áudio pelo WhatsApp",
  documento: "Chegou um documento pelo WhatsApp",
  figurinha: "Chegou uma figurinha pelo WhatsApp",
  video: "Chegou um vídeo pelo WhatsApp",
};

function TextoMidia({ tipo }: { tipo: string }) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="font-semibold">
        {FRASE_MIDIA[tipo] ?? "Chegou um arquivo pelo WhatsApp"}
      </span>
      <span className="text-apoio">
        Pode conter informação de saúde. Abra com cuidado no WhatsApp.
      </span>
    </span>
  );
}

/**
 * Passagem da conversa entre colegas (PRD 6.4 [v4.8], D-29): no meio do
 * histórico, como os eventos do sistema. O recado é interno e nunca vai à
 * família; por isso vem com o aviso escrito.
 */
function LinhaMencao({ texto, nota }: { texto: string; nota: string | null }) {
  return (
    <div className="rounded-2 bg-marinho-08 text-mini text-texto my-1 flex max-w-[85%] flex-col gap-1 self-center px-3 py-1.5 text-center">
      <span className="inline-flex items-center justify-center gap-1.5 font-medium">
        <AtSign aria-hidden="true" className="size-4" strokeWidth={1.75} />
        {texto}
      </span>
      {nota ? (
        <span className="text-texto-2 whitespace-pre-wrap">
          <span className="font-semibold">
            Recado interno, a família não vê:{" "}
          </span>
          {nota}
        </span>
      ) : null}
    </div>
  );
}

function Bolha({
  mensagem,
  autorNome,
}: {
  mensagem: Mensagem;
  /** Quem da equipe escreveu, quando a resposta saiu pelo sistema. */
  autorNome?: string | null;
}) {
  // Evento do sistema no meio da linha ("Transferida ao comercial às
  // 14:02."), `mensagem.tipo = 'sistema'` (0003).
  if (mensagem.tipo === "sistema") {
    return (
      <p className="rounded-2 bg-marinho-08 text-mini text-texto my-1 max-w-[85%] self-center px-3 py-1.5 text-center">
        {mensagem.conteudo}
      </p>
    );
  }

  const daFamilia = mensagem.direcao === "entrada";
  const daIsadora = mensagem.enviadoPor === "ia";
  // Texto aprovado que sai pelo sistema (alerta de saúde, perda, não
  // lead): fica do lado da Kraamzorg, em areia, sem parecer da equipe.
  const daSistema = !daFamilia && mensagem.enviadoPor === "sistema";
  const daEquipe = !daFamilia && !daIsadora && !daSistema;
  // Áudio que a Isadora transcreveu: o texto vem com o aviso de que é a
  // transcrição, não o que a família digitou.
  const audioTranscrito = mensagem.tipo === "audio" && mensagem.conteudo;

  return (
    <div
      className={cn(
        "rounded-3 flex max-w-[85%] flex-col gap-1 px-4 pt-2.5 pb-2 lg:max-w-[72%]",
        daFamilia && "bg-superficie shadow-1 rounded-bl-1 self-start",
        (daIsadora || daSistema) && "bg-superficie-2 rounded-br-1 self-end",
        daEquipe && "bg-marinho text-texto-inverso rounded-br-1 self-end",
      )}
    >
      {daIsadora ? (
        <span className="text-mini text-texto-2 flex items-center gap-1.5 font-semibold">
          <Bot aria-hidden="true" className="size-4" strokeWidth={1.75} />
          Isadora (IA)
        </span>
      ) : daSistema ? (
        <span className="text-mini text-texto-2 font-semibold">
          Resposta automática, texto aprovado
        </span>
      ) : daEquipe ? (
        <span className="text-mini text-texto-inverso-2 flex items-center gap-1.5 font-semibold">
          <UserCheck aria-hidden="true" className="size-4" strokeWidth={1.75} />
          {/* Sem autor (digitada no aparelho sem casar com a intenção de envio): "Equipe". */}
          {autorNome ?? "Equipe"}
        </span>
      ) : null}
      {audioTranscrito ? (
        <span
          className={cn(
            "text-mini flex items-center gap-1.5",
            daEquipe ? "text-texto-inverso-2" : "text-texto-2",
          )}
        >
          <Mic aria-hidden="true" className="size-4" strokeWidth={1.75} />
          Áudio transcrito
        </span>
      ) : null}
      <p className="text-corpo whitespace-pre-wrap">
        {mensagem.conteudo ?? <TextoMidia tipo={mensagem.tipo} />}
      </p>
      <span
        className={cn(
          "text-mini self-end font-mono",
          daEquipe ? "text-texto-inverso-2" : "text-texto-2",
        )}
      >
        {horaBrasilia(mensagem.enviadaEm)}
      </span>
    </div>
  );
}

/**
 * Linha de mensagens, como no WhatsApp (P27 item 1; DESIGN.md, componente
 * "Conversa"): família à esquerda em branco; Isadora e resposta automática
 * à direita em areia, com o nome; pessoa da equipe à direita em marinho;
 * eventos do sistema no meio; um separador por dia ("Hoje", "Ontem" ou a
 * data). [v4.8, D-29] A resposta que saiu pelo sistema leva o nome de quem
 * escreveu (`mensagem.enviada_por_perfil_id`), ou a que voltou do aparelho
 * casada com a intenção de envio (0086); a digitada direto no celular chega
 * sem autor e continua "Equipe". As passagens entre colegas entram no meio,
 * na hora em que aconteceram. O nome aparece só aqui, para a equipe.
 */
export function FioMensagens({
  fio,
  agora = new Date(),
}: {
  fio: ItemFio[];
  agora?: Date;
}) {
  if (fio.length === 0) {
    return (
      <p className="rounded-3 bg-areia-clara text-apoio text-texto-2 self-center p-5 text-center">
        Ainda não há mensagens registradas nesta conversa.
      </p>
    );
  }

  const comDia = fio.reduce<
    { item: ItemFio; dia: string; mostrarDia: boolean }[]
  >((acumulado, item) => {
    const dia = rotuloDoDia(item.em, agora);
    const anterior = acumulado.at(-1)?.dia;
    acumulado.push({ item, dia, mostrarDia: dia !== anterior });
    return acumulado;
  }, []);

  return (
    <ol aria-label="Mensagens" className="flex flex-col gap-2">
      {comDia.map(({ item, dia, mostrarDia }) => (
        <li key={item.chave} className="flex flex-col gap-2">
          {mostrarDia ? (
            <span
              className={cn(
                "rounded-pilula bg-superficie shadow-1 text-mini text-texto my-2 self-center px-3 py-1 font-medium",
                /\d/.test(dia) && "font-mono",
              )}
            >
              {dia}
            </span>
          ) : null}
          {item.tipo === "mencao" ? (
            <LinhaMencao texto={item.texto} nota={item.nota} />
          ) : (
            <Bolha mensagem={item.mensagem} autorNome={item.autorNome} />
          )}
        </li>
      ))}
    </ol>
  );
}
