"use client";

import * as React from "react";

/**
 * Interação comum dos gráficos (ficha de métricas de 19/12, seção 3):
 * - mouse: a dica aparece no hover;
 * - toque: tocar abre a dica, tocar em outro item troca, tocar fora fecha
 *   (ela não some sozinha);
 * - teclado: o gráfico é uma parada de Tab só; ← e → andam, Home e End vão às
 *   pontas, Esc fecha. O foco pelo teclado já mostra a dica do primeiro item.
 * O item ativo fica com a cor cheia e os outros caem para .4 (`opacidade`).
 */
export function useInteracaoGrafico(total: number) {
  const [ativo, setAtivo] = React.useState<number | null>(null);
  const raizRef = React.useRef<Element | null>(null);

  React.useEffect(() => {
    if (ativo === null) return;
    const fora = (e: PointerEvent) => {
      if (!raizRef.current?.contains(e.target as Node)) setAtivo(null);
    };
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  }, [ativo]);

  // Série escondida ou período trocado: o índice pode sobrar.
  const ativoValido = ativo !== null && ativo < total ? ativo : null;

  const raiz = {
    ref: (el: Element | null) => {
      raizRef.current = el;
    },
    tabIndex: 0,
    onKeyDown(e: React.KeyboardEvent) {
      if (total === 0) return;
      const ultimo = total - 1;
      const mapa: Record<string, (a: number | null) => number | null> = {
        ArrowRight: (a) => (a === null ? 0 : Math.min(a + 1, ultimo)),
        ArrowDown: (a) => (a === null ? 0 : Math.min(a + 1, ultimo)),
        ArrowLeft: (a) => (a === null ? ultimo : Math.max(a - 1, 0)),
        ArrowUp: (a) => (a === null ? ultimo : Math.max(a - 1, 0)),
        Home: () => 0,
        End: () => ultimo,
        Escape: () => null,
      };
      const passo = mapa[e.key];
      if (!passo) return;
      e.preventDefault();
      setAtivo((a) => passo(a !== null && a < total ? a : null));
    },
    onFocus(e: React.FocusEvent) {
      if (
        e.target === e.currentTarget &&
        (e.currentTarget as Element).matches(":focus-visible")
      )
        setAtivo((a) => a ?? 0);
    },
    onBlur(e: React.FocusEvent) {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null))
        setAtivo(null);
    },
  };

  const item = (i: number) => ({
    onPointerEnter(e: React.PointerEvent) {
      if (e.pointerType === "mouse") setAtivo(i);
    },
    onPointerLeave(e: React.PointerEvent) {
      if (e.pointerType === "mouse") setAtivo((a) => (a === i ? null : a));
    },
    onClick(e: React.MouseEvent) {
      const tipo = (e.nativeEvent as PointerEvent).pointerType;
      setAtivo((a) => (a === i && tipo !== "mouse" ? null : i));
    },
  });

  /** Opacidade do item: cheio quando ativo ou quando nada está ativo. */
  const opacidade = (i: number) =>
    ativoValido === null || ativoValido === i ? 1 : 0.4;

  return { ativo: ativoValido, setAtivo, raiz, item, opacidade };
}

/**
 * Séries que a legenda escondeu. A última visível não se esconde (o botão
 * fica `aria-disabled`).
 */
export function useSeriesOcultas(total: number) {
  const [ocultas, setOcultas] = React.useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const visiveis = total - [...ocultas].filter((i) => i < total).length;
  const alternar = (i: number) =>
    setOcultas((s) => {
      const n = new Set(s);
      if (n.has(i)) n.delete(i);
      else if (visiveis > 1) n.add(i);
      return n;
    });
  const travada = (i: number) => !ocultas.has(i) && visiveis <= 1;
  return { ocultas, alternar, travada };
}

/** Classe da transição do destaque: 140 ms com a curva de estado. */
export const TRANSICAO_DESTAQUE = "transition-opacity duration-140 ease-estado";
