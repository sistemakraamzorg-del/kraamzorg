"use client";

/**
 * [R11, D-41] Grade pequena dos emojis mais usados no atendimento. No celular
 * o teclado do sistema já tem todos; aqui é o atalho do computador.
 * ponytail: lista fixa, sem busca nem categorias. Se a equipe pedir mais,
 * acrescente aqui; biblioteca de emoji só se a lista passar de uma tela.
 */
export const EMOJIS: readonly (readonly [string, string])[] = [
  ["😊", "sorriso"],
  ["😄", "sorriso aberto"],
  ["😂", "chorando de rir"],
  ["🥰", "carinho"],
  ["😍", "olhos de coração"],
  ["😘", "beijo"],
  ["😉", "piscadinha"],
  ["🙂", "sorriso leve"],
  ["🙏", "mãos juntas"],
  ["👍", "joinha"],
  ["👏", "palmas"],
  ["💪", "força"],
  ["🤝", "aperto de mãos"],
  ["👋", "aceno"],
  ["❤️", "coração vermelho"],
  ["💛", "coração amarelo"],
  ["💙", "coração azul"],
  ["✨", "brilhos"],
  ["🌙", "lua"],
  ["🌷", "flor"],
  ["🎉", "festa"],
  ["👶", "bebê"],
  ["🤱", "amamentação"],
  ["🤰", "gestante"],
  ["🍼", "mamadeira"],
  ["🏠", "casa"],
  ["📅", "calendário"],
  ["⏰", "relógio"],
  ["📍", "local"],
  ["📎", "clipe"],
  ["✅", "feito"],
  ["😢", "tristeza"],
];

export function SeletorEmoji({
  id,
  aoEscolher,
}: {
  id: string;
  aoEscolher: (emoji: string) => void;
}) {
  return (
    <div
      id={id}
      role="group"
      aria-label="Emojis"
      className="rounded-3 border-linha bg-superficie grid max-w-md grid-cols-8 border p-1"
    >
      {EMOJIS.map(([emoji, nome]) => (
        <button
          key={emoji}
          type="button"
          aria-label={nome}
          title={nome}
          onClick={() => aoEscolher(emoji)}
          className="rounded-2 hover:bg-marinho-08 min-h-toque flex items-center justify-center text-[22px] leading-none"
        >
          <span aria-hidden="true">{emoji}</span>
        </button>
      ))}
    </div>
  );
}
