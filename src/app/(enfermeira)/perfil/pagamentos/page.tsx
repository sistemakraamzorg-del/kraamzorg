import type { Metadata } from "next";
import { CabecalhoTela } from "@/components/shell/cabecalho-tela";
import { exigirSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { PagamentoEquipe } from "@/lib/dados/tipos-gestao";
import { MeusPagamentos } from "@/modules/operacao/pagamentos/meus-pagamentos";
import { TEXTOS_PAGAMENTOS } from "@/modules/operacao/pagamentos/textos";

export const metadata: Metadata = { title: "Meus pagamentos · Kraamzorg OS" };

/**
 * Pagamentos da enfermeira que logou (P46, `api.meus_pagamentos`): só os
 * dela, sem o nome da família. Mora sob `/perfil` porque a navegação do papel
 * já abre esse caminho e o service worker já leva `/perfil/*` sem sinal para
 * `/portal-offline`. Leitura que falha vira frase na tela, nunca erro solto.
 */
export default async function PaginaMeusPagamentos() {
  await exigirSessao("/perfil/pagamentos");
  let pagamentos: PagamentoEquipe[] | null = null;
  try {
    const { gestao } = await obterRepositorios();
    pagamentos = await gestao.meusPagamentos();
  } catch {
    pagamentos = null;
  }
  return (
    <>
      <CabecalhoTela
        titulo="Meus pagamentos"
        subtitulo={TEXTOS_PAGAMENTOS.subtitulo}
      />
      <div className="pt-6">
        <MeusPagamentos pagamentos={pagamentos} />
      </div>
    </>
  );
}
