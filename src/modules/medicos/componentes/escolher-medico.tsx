"use client";

import { Stethoscope } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { Card, CardBody, CardHead } from "@/components/mockup";
import { Botao } from "@/components/ui/botao";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import type {
  EspecialidadeMedico,
  MedicoBase,
  MedicoDaFamilia,
} from "@/lib/dados/tipos-relacao";
import { formatarTelefone } from "@/lib/formatacao";
import { CampoSelecao } from "@/modules/configuracoes/componentes/campo-selecao";
import {
  ROTULO_CLASSIFICACAO_MEDICO,
  ROTULO_ESPECIALIDADE,
} from "@/modules/relacao/rotulos";
import { acaoLigarMedicoFamilia } from "../acoes";
import { rotuloCrm } from "../conferencia";
import { BuscaMedicos } from "./busca-medicos";

/**
 * Botão "Escolher da base de médicos" e a busca que ele abre. Escolher liga
 * o médico à família (sem duplicar a base) e devolve o médico para quem
 * chamou preencher o que precisar (a entrevista pré-natal preenche nome e
 * telefone).
 */
export function EscolherMedicoDaBase({
  familiaId,
  especialidade,
  origem,
  aoLigar,
  idCampo,
}: {
  familiaId: string;
  especialidade: EspecialidadeMedico;
  origem: "prenatal" | "coordenacao";
  aoLigar: (m: MedicoBase) => void;
  idCampo: string;
}) {
  const [aberto, definirAberto] = React.useState(false);
  const [aviso, definirAviso] = React.useState<{
    erro?: string;
    sucesso?: string;
  }>({});
  const [ligando, iniciar] = React.useTransition();

  function escolher(m: MedicoBase) {
    iniciar(async () => {
      const r = await acaoLigarMedicoFamilia(
        familiaId,
        m.medicoId,
        especialidade,
        origem,
      );
      definirAviso(r);
      if (!r.erro) {
        definirAberto(false);
        aoLigar(m);
      }
    });
  }

  return (
    <div className="flex flex-col gap-3" data-escolher-medico={especialidade}>
      {aberto ? (
        <div className="rounded-3 bg-argila-clara flex flex-col gap-3 p-4">
          <BuscaMedicos
            idCampo={idCampo}
            rotuloAcao={ligando ? "Ligando" : "Escolher"}
            aoEscolher={escolher}
            aoNaoAchar={
              <p className="text-apoio text-texto-2">
                Digite o nome no campo. Quando o médico entrar na base com o
                mesmo nome, ele liga sozinho a esta família.{" "}
                <Link
                  href="/medicos"
                  className="text-texto underline underline-offset-4"
                >
                  Abrir a base de médicos
                </Link>
              </p>
            }
          />
          <Botao
            type="button"
            variante="fantasma"
            tamanho="compacto"
            className="self-start"
            onClick={() => definirAberto(false)}
          >
            Fechar a busca
          </Botao>
        </div>
      ) : (
        <Botao
          type="button"
          variante="secundario"
          tamanho="compacto"
          className="self-start"
          onClick={() => {
            definirAviso({});
            definirAberto(true);
          }}
        >
          <Stethoscope aria-hidden="true" className="size-4" />
          Escolher da base de médicos
        </Botao>
      )}
      {aviso.erro ? (
        <FaixaAlerta variante="erro" titulo="O médico não foi ligado">
          {aviso.erro}
        </FaixaAlerta>
      ) : null}
      {aviso.sucesso && !aberto ? (
        <p className="text-apoio text-sucesso-texto" role="status">
          {aviso.sucesso}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Médicos da família na ficha (Auditoria 2, item 45): os contatos que a
 * evolução e a aprovação usam, com o elo com a base, e a escolha na base.
 */
export function MedicosDaFamilia({
  familiaId,
  medicos,
}: {
  familiaId: string;
  medicos: MedicoDaFamilia[];
}) {
  const roteador = useRouter();
  const [especialidade, definirEspecialidade] =
    React.useState<EspecialidadeMedico>("obstetra");
  return (
    <Card>
      <CardHead titulo="Médicos da família" />
      <CardBody>
        <div className="flex flex-col gap-4">
          {medicos.length === 0 ? (
            <p className="text-apoio text-texto-2">
              Nenhum médico ligado ainda. Escolha o obstetra ou o pediatra na
              base.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {medicos.map((m) => (
                <li
                  key={m.id}
                  className="rounded-2 bg-creme-2 flex flex-col gap-1 px-3 py-2.5"
                  data-medico-familia={m.especialidade}
                >
                  <p className="text-mini text-texto-2 font-semibold">
                    {ROTULO_ESPECIALIDADE[m.especialidade]}
                  </p>
                  <p className="text-apoio text-texto font-semibold break-words">
                    {m.nome}
                  </p>
                  <p className="text-mini text-texto-2 flex flex-wrap gap-x-3">
                    {m.base ? (
                      <span className="font-mono">
                        {rotuloCrm(m.base.crm, m.base.crmUf) ??
                          "CRM não informado"}
                      </span>
                    ) : (
                      <span>Fora da base de médicos</span>
                    )}
                    {m.telefoneE164 ? (
                      <span className="font-mono">
                        {formatarTelefone(m.telefoneE164)}
                      </span>
                    ) : null}
                    {m.email ? <span>{m.email}</span> : null}
                  </p>
                  {m.base ? (
                    <Selo
                      className="self-start"
                      variante={
                        m.base.classificacao === "parceiro"
                          ? "destaque"
                          : "neutro"
                      }
                    >
                      {ROTULO_CLASSIFICACAO_MEDICO[m.base.classificacao]}
                    </Selo>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <CampoSelecao
            rotulo="Escolher como"
            name="especialidade-familia"
            value={especialidade}
            onChange={(e) =>
              definirEspecialidade(e.target.value as EspecialidadeMedico)
            }
            opcoes={Object.entries(ROTULO_ESPECIALIDADE).map(
              ([valor, rotulo]) => ({ valor, rotulo }),
            )}
          />
          <EscolherMedicoDaBase
            familiaId={familiaId}
            especialidade={especialidade}
            origem="coordenacao"
            idCampo="busca-medico-familia"
            aoLigar={() => roteador.refresh()}
          />
        </div>
      </CardBody>
    </Card>
  );
}
