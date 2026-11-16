"use client";

import Link from "next/link";
import { useActionState } from "react";
import { UserRound } from "lucide-react";
import { Botao } from "@/components/ui/botao";
import { CampoArquivo } from "@/components/ui/campo-arquivo";
import { CampoTexto } from "@/components/ui/campo-texto";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import type { CardDaProfissional } from "@/lib/dados/tipos-equipe";
import {
  acaoEnviarFotoProfissional,
  acaoRemoverFotoProfissional,
  acaoSalvarApresentacao,
} from "../acoes";
import { estadoInicialEquipe } from "../estado-acoes";

/**
 * Apresentação da enfermeira (0090, R6d): a foto e o texto curto que vão no
 * card enviado à família quando ela é designada. O texto é opcional; em
 * branco, o card usa o texto padrão da Kraamzorg. A foto só aparece no card
 * com a autorização da enfermeira, que muda no Portal da família.
 */
export function SecaoApresentacao({
  profissionalId,
  card,
}: {
  profissionalId: string;
  card: CardDaProfissional;
}) {
  return (
    <div className="flex flex-col gap-5">
      <FotoProfissional profissionalId={profissionalId} card={card} />
      <TextoApresentacao profissionalId={profissionalId} card={card} />
    </div>
  );
}

function FotoProfissional({
  profissionalId,
  card,
}: {
  profissionalId: string;
  card: CardDaProfissional;
}) {
  const [envio, enviar, enviando] = useActionState(
    acaoEnviarFotoProfissional,
    estadoInicialEquipe,
  );
  const [remocao, remover, removendo] = useActionState(
    acaoRemoverFotoProfissional,
    estadoInicialEquipe,
  );
  // O nome do arquivo (foto-<uuid>) muda a cada envio: a prévia nunca mostra
  // a foto anterior. Só ids, nunca nome de pessoa.
  const versao = card.fotoPath?.slice(card.fotoPath.lastIndexOf("/") + 1);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="bg-areia-clara flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-full">
          {versao ? (
            // eslint-disable-next-line @next/next/no-img-element -- arquivo privado pela rota autenticada, sem otimização
            <img
              src={`/equipe/${profissionalId}/foto?v=${encodeURIComponent(versao)}`}
              alt="Foto da profissional"
              className="size-full object-cover"
            />
          ) : (
            <UserRound
              aria-hidden="true"
              className="text-tinta-50 size-10"
              strokeWidth={1.5}
            />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Selo variante={card.autorizaFoto ? "sucesso" : "aviso"}>
              {card.autorizaFoto
                ? "Foto autorizada pela enfermeira"
                : "Foto ainda não autorizada"}
            </Selo>
          </div>
          <p className="text-apoio text-texto-2">
            {card.autorizaFoto
              ? "Com a autorização dela, a foto vai no card e no portal."
              : "Sem a autorização dela, o card sai com o logo da Kraamzorg."}{" "}
            A autorização muda em{" "}
            <Link
              href="/portal-familia"
              className="text-texto font-semibold underline underline-offset-4"
            >
              Portal da família
            </Link>
            .
          </p>
        </div>
      </div>

      <form action={enviar} className="flex flex-col gap-2">
        <input type="hidden" name="profissionalId" value={profissionalId} />
        <CampoArquivo
          rotulo="Foto da profissional"
          name="arquivo"
          maxBytes={card.fotoMaxBytes}
          formatos="JPG ou PNG"
          accept="image/jpeg,image/png"
          erro={envio.campos?.foto}
        />
        {envio.erro && !envio.campos?.foto ? (
          <FaixaAlerta variante="erro" titulo={envio.erro} />
        ) : null}
        {envio.sucesso ? (
          <FaixaAlerta variante="sucesso" titulo={envio.sucesso} />
        ) : null}
        <Botao
          type="submit"
          variante="secundario"
          tamanho="compacto"
          className="self-start"
          carregando={enviando}
          rotuloCarregando="Enviando"
        >
          {card.fotoPath ? "Trocar a foto" : "Enviar a foto"}
        </Botao>
      </form>
      {card.fotoPath || remocao.sucesso || remocao.erro ? (
        <form action={remover} className="flex flex-col gap-2">
          <input type="hidden" name="profissionalId" value={profissionalId} />
          {remocao.erro ? (
            <FaixaAlerta variante="erro" titulo={remocao.erro} />
          ) : null}
          {remocao.sucesso ? (
            <FaixaAlerta variante="sucesso" titulo={remocao.sucesso} />
          ) : null}
          {card.fotoPath ? (
            <Botao
              type="submit"
              variante="fantasma"
              tamanho="compacto"
              className="self-start"
              carregando={removendo}
              rotuloCarregando="Removendo"
            >
              Remover a foto
            </Botao>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}

function TextoApresentacao({
  profissionalId,
  card,
}: {
  profissionalId: string;
  card: CardDaProfissional;
}) {
  const [estado, acao, salvando] = useActionState(
    acaoSalvarApresentacao,
    estadoInicialEquipe,
  );
  return (
    <form action={acao} className="flex flex-col gap-3">
      <input type="hidden" name="profissionalId" value={profissionalId} />
      <CampoTexto
        rotulo="Apresentação no card da enfermeira"
        name="apresentacao"
        multilinha
        linhas={4}
        maxLength={card.apresentacaoMax}
        opcional
        defaultValue={estado.valores?.apresentacao ?? card.apresentacao ?? ""}
        descricao={`Duas ou três frases sobre ela, para a família, em até ${card.apresentacaoMax} caracteres. Em branco, o card usa o texto padrão da Kraamzorg.`}
      />
      {estado.erro ? (
        <FaixaAlerta variante="erro" titulo={estado.erro} />
      ) : null}
      {estado.sucesso ? (
        <FaixaAlerta variante="sucesso" titulo={estado.sucesso} />
      ) : null}
      <Botao
        type="submit"
        variante="secundario"
        tamanho="compacto"
        className="self-start"
        carregando={salvando}
        rotuloCarregando="Salvando"
      >
        Salvar a apresentação
      </Botao>
    </form>
  );
}
