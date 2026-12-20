#!/usr/bin/env python3
"""
Gera o CSV de importação das vendas antigas (lotes A e B, migrations 0169 e
0170) a partir
da planilha macro da Camila, e um controle separado com as pendências.

Uso (arquivos reais só na pasta restrita do lote, nunca no git):

  python3 -I scripts/gerar-importacao-legados.py \\
      --xlsx <planilha-macro.xlsx> \\
      --enfermeiras <id_venda,email.csv> \\
      --nao-importar 36,53 \\
      --decisoes <id_venda,decisao,origem,pacote,valor.csv> \\
      --saida-csv <rascunho.csv> \\
      --saida-liberado <liberado.csv> \\
      --saida-controle <controle.csv>

Rascunho (--saida-csv): todas as vendas fora do --nao-importar, para conferir.
Liberado (--saida-liberado): só as vendas com decisão "liberado" no arquivo
de decisões, com o pacote (e o valor, se vier) igual ao da linha. Venda sem
decisão, ou com pacote/valor diferente: o gerador recusa gerar o liberado.

Regras (plano de 20/12, seção A, e ajustes da coordenação):
- Aba 2 ("Conferência completa"), uma venda por id_venda (coluna A, único).
  C/D/E/F = nome/telefone/dpp/etapa, H/I = data_venda/valor, J = plano (mapa
  abaixo), L/M = pix ou cartão e parcelas. K é só sugestão, não é lida.
  Cruza com a aba 1 por telefone normalizado e nome, sem depender da posição.
- Pacote pelo mapa PACOTES (nome exato do cadastro). Tudo vai marcado para a
  conferência da Camila; valor fora do comum do mesmo pacote e forma é
  destacado. Plano sem mapa deixa o pacote vazio (a importação recusa: nunca
  cai no mais barato).
- Enfermeira só pelo e-mail de login confirmado pela equipe (--enfermeiras).
- Etapa: "Aguardando consulta pré-natal" sem ficha e com DPP até 31/01/2027
  vai para "Consulta realizada" (regra da Camila de 19/12: quem tem
  DPP até jan/27 já fez a consulta). DPP de fev/27 em diante fica.
- Entrevista pré-natal (lote B, 0170), só com ficha (O = sim): P/S/Q/R =
  data_entrevista/dpp_ficha/maternidade/tipo_de_parto. Tipo vira a opção do
  DOC 1 (vaginal ou cesarea) pelo começo do texto; texto além da opção (ex.:
  intervalo de datas) fica só no controle, sem data artificial. Sem data da
  entrevista, DPP da ficha diferente da venda (a importação recusa
  dpp_conflitante), sem maternidade ou tipo ilegível: as quatro vazias (linha
  sem consulta) e pendência no controle.
- Nada é inventado: telefone com 8 dígitos fica como está (sem acrescentar o
  9), DPP já atingida não vira nascimento, cor da linha não vira alta, visita
  nem data. Isso vira pendência no controle.
- --nao-importar: IDs com família existente; ficam fora do CSV e no controle.
"""

import argparse
import csv
import hashlib
import io
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
PR = "{http://schemas.openxmlformats.org/package/2006/relationships}"

CABECALHO = [
    "nome", "telefone", "dpp", "etapa", "data_nascimento", "data_alta",
    "enfermeira", "primeira_visita", "dias_atendimento", "periodo_visitas",
    "valor", "data_venda", "pacote", "forma_pagamento",
    "data_entrevista", "dpp_ficha", "maternidade", "tipo_de_parto",
]

# plano_na_planilha (J, simplificado) -> (pacote.nome exato, nota para a conferência)
PACOTES = {
    "acomp. diario": ("Essencial", "acomp. Diário -> Essencial (6 dias, linha Acompanhamento diário): proposta para conferência em bloco da Camila"),
    "cuidado prol.": ("Continuado", "cuidado prol. -> Continuado (12 dias, R$ 8.100): conferir"),
    "gemelar 6d": ("Gemelar Essencial", "gemelar 6d -> Gemelar Essencial (6 dias): conferir o valor vendido"),
}
# ponytail: parcelas sem juros da tabela vigente (pacote_versao.parcelas_max_sem_juros); só alerta, não grava
PARCELAS_SEM_JUROS = 4
REGRA_DPP_ATE = date(2027, 1, 31)
ETAPA_ESPERA = "aguardando consulta pre-natal"
ETAPA_SEGUINTE = "Consulta realizada"  # decisão da coordenação 20/12: quem tem DPP até jan/27 já fez a consulta
NOTA_REGRA_DPP = "etapa ajustada pela regra DPP≤jan/27 (Camila): Consulta realizada (decisão 20/12)"
SEM_CONSULTA = "pendente: linha sem consulta pré-natal até a Camila decidir"
PENDENCIA_COLISAO = "colisão: não importar sem decisão (telefone já em pessoa de família existente)"
DECISAO_COLISAO = "não importar: família existente, conferência humana"
CONFERIR = "pendente: conferência da Camila"


def simples(t):
    t = unicodedata.normalize("NFD", t or "")
    return re.sub(r"\s+", " ", "".join(c for c in t if unicodedata.category(c) != "Mn")).strip().lower()


def digitos(t):
    return re.sub(r"\D", "", t or "")


# --- xlsx pela stdlib (zipfile + xml) ----------------------------------------
def ler_abas(caminho):
    """Devolve a lista de abas, na ordem do livro, como listas de (nº da linha, {coluna: texto})."""
    z = zipfile.ZipFile(caminho)
    compartilhadas = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).iter(M + "si"):
            compartilhadas.append("".join(t.text or "" for t in si.iter(M + "t")))
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels")).iter(PR + "Relationship")}
    abas = []
    for s in ET.fromstring(z.read("xl/workbook.xml")).iter(M + "sheet"):
        alvo = rels[s.get(R + "id")].lstrip("/")
        alvo = alvo if alvo.startswith("xl/") else "xl/" + alvo
        linhas = []
        for row in ET.fromstring(z.read(alvo)).iter(M + "row"):
            d = {}
            for c in row.findall(M + "c"):
                col = re.match(r"[A-Z]+", c.get("r")).group()
                tipo = c.get("t")
                v = c.find(M + "v")
                if tipo == "inlineStr":
                    d[col] = "".join(t.text or "" for t in c.iter(M + "t"))
                elif tipo == "s":
                    d[col] = compartilhadas[int(v.text)]
                else:
                    d[col] = v.text if v is not None and v.text else ""
            linhas.append((int(row.get("r")), d))
        abas.append(linhas)
    return abas


# --- campos ------------------------------------------------------------------
def ler_data(t):
    """dd/mm/aaaa, dd/mm/aa (ano curto = 20aa) ou número de série do Excel."""
    t = (t or "").strip()
    if not t:
        return None
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{2}|\d{4})", t)
    if m:
        a = int(m.group(3))
        return date(a + 2000 if a < 100 else a, int(m.group(2)), int(m.group(1)))
    if re.fullmatch(r"\d+(\.0+)?", t):
        return date(1899, 12, 30) + timedelta(days=int(float(t)))
    raise ValueError(f"data ilegível: {t!r}")


def data_ou_nada(t):
    try:
        return ler_data(t)
    except ValueError:  # ex.: "sem data na ficha"
        return None


def br(d):
    return d.strftime("%d/%m/%Y") if d else ""


def ler_valor(t):
    """Reais (número da planilha ou texto brasileiro) -> centavos, por Decimal (sem float)."""
    t = (t or "").strip().replace("R$", "").strip()
    if "," in t:
        t = t.replace(".", "").replace(",", ".")
    try:
        v = Decimal(t)
    except InvalidOperation:
        raise ValueError(f"valor ilegível: {t!r}")
    centavos = v * 100
    if v <= 0 or centavos != centavos.to_integral_value() or centavos > 2_147_483_647:
        raise ValueError(f"valor fora do formato: {t!r}")
    return int(centavos)


def reais(centavos):
    return f"{centavos // 100},{centavos % 100:02d}"


def hoje_sp():
    return datetime.now(ZoneInfo("America/Sao_Paulo")).date()


# --- geração -----------------------------------------------------------------
def gerar(xlsx, enfermeiras, nao_importar, hoje):
    abas = ler_abas(xlsx)
    if len(abas) < 2:
        raise SystemExit("a planilha precisa das abas 1 e 2")
    aba1 = [d for n, d in abas[0][1:] if any(d.values())]
    aba2 = [(n, d) for n, d in abas[1][1:] if (d.get("A") or "").strip()]
    ids = [d["A"].strip() for _, d in aba2]
    repetidos = sorted(i for i, k in Counter(ids).items() if k > 1)
    if repetidos:
        raise SystemExit(f"id_venda repetido na aba 2: {', '.join(repetidos)}")
    sobra = (set(enfermeiras) | set(nao_importar)) - set(ids)
    if sobra:
        raise SystemExit(f"IDs dos argumentos que não estão na aba 2: {', '.join(sorted(sobra))}")
    par_aba1 = {(digitos(d.get("B")), simples(d.get("A"))): d for d in aba1}

    vendas = []
    for n, d in aba2:
        idv = d["A"].strip()
        pend = []  # (pendência, decisão)
        dpp = ler_data(d.get("E"))
        etapa = (d.get("F") or "").strip()
        valor = ler_valor(d.get("I"))
        venda = ler_data(d.get("H"))
        ficha = simples(d.get("O")) == "sim"
        tel = (d.get("D") or "").strip()
        a1 = par_aba1.get((digitos(tel), simples(d.get("C"))))
        if a1 is None:
            pend.append(("sem par na aba 1 por telefone e nome", "pendente: conferir"))
        elif (a1.get("G") or "").strip():
            pend.append(("aba 1 traz enfermeira na coluna G", "pendente: conferir"))

        plano = simples(d.get("J"))
        pacote, nota = PACOTES.get(plano, ("", f"plano {d.get('J')!r} sem mapa: pacote vazio, a importação recusa"))
        pend.append((nota, CONFERIR))

        forma = simples(d.get("L"))
        parcelas = digitos(d.get("M"))
        if forma == "pix":
            fp = "pix"
        elif forma in ("cartao", "cartão") and parcelas and int(parcelas) >= 1:
            fp = f"{int(parcelas)}x"
            if int(parcelas) > PARCELAS_SEM_JUROS:
                pend.append((f"{int(parcelas)}x no cartão, acima de {PARCELAS_SEM_JUROS} sem juros", "pendente: preservar parcelas históricas após conferência, sem juros"))
        else:
            fp = ""
            pend.append((f"forma de pagamento ilegível ({d.get('L')!r}/{d.get('M')!r})", "pendente: conferir"))

        if len(digitos(tel)) == 10:
            pend.append(("telefone com 8 dígitos", "pendente: conferir DDD e número com a família, sem acrescentar o 9"))
        if dpp and dpp <= hoje:
            pend.append((f"DPP {br(dpp)} já atingida: bebê pode ter nascido", "pendente: rever nascimento antes de importar (não inferido)"))
        dpp_ficha = data_ou_nada(d.get("S"))
        if dpp_ficha and dpp and dpp_ficha != dpp:
            pend.append((f"DPP da ficha {br(dpp_ficha)} diverge da venda {br(dpp)}: DPP conflitante",
                         "usada a DPP da venda; " + SEM_CONSULTA if ficha else "usada a DPP da venda"))
        prenatal = ["", "", "", ""]
        if ficha:
            entrevista = data_ou_nada(d.get("P"))
            mat = (d.get("Q") or "").strip()
            bruto_tipo = (d.get("R") or "").strip()
            tipo = next((o for o in ("cesarea", "vaginal") if simples(bruto_tipo).startswith(o)), "")
            if tipo and simples(bruto_tipo) != tipo:
                pend.append((f"tipo de parto original: {bruto_tipo!r}", f"observação: tipo lido como {tipo!r} (só a opção do DOC 1), sem data artificial"))
            if not entrevista:
                pend.append(("ficha pré-natal sem data de entrevista", "pendente: linha sem consulta, data não inventada"))
            elif not mat:
                pend.append(("ficha pré-natal sem maternidade", SEM_CONSULTA))
            elif not tipo:
                pend.append((f"tipo de parto ilegível ({bruto_tipo!r})", SEM_CONSULTA))
            elif dpp_ficha and dpp and dpp_ficha == dpp:
                prenatal = [br(entrevista), br(dpp_ficha), mat, tipo]
            elif not dpp_ficha:
                pend.append(("ficha pré-natal sem DPP", SEM_CONSULTA))

        if simples(etapa) == ETAPA_ESPERA and not ficha and dpp and dpp <= REGRA_DPP_ATE:
            pend.append((f"{etapa} -> {ETAPA_SEGUINTE}", NOTA_REGRA_DPP))
            etapa = ETAPA_SEGUINTE

        enf = ""
        if (d.get("G") or "").strip():
            enf = enfermeiras.get(idv, "")
            pend.append(("enfermeira pelo e-mail de login confirmado pela equipe", "e-mail completo") if enf
                        else ("enfermeira sem e-mail confirmado", "pendente: confirmar o e-mail com a equipe"))
        elif idv in enfermeiras:
            raise SystemExit(f"id {idv}: e-mail de enfermeira para venda sem enfermeira na planilha")

        vendas.append(dict(id=idv, linha_aba2=n, pend=pend, pacote=pacote, fp=fp, valor=valor,
                           fora=idv in nao_importar,
                           csv=[(d.get("C") or "").strip(), tel, br(dpp), etapa, "", "", enf, "", "", "",
                                reais(valor), br(venda), pacote, fp, *prenatal]))

    # valor fora do comum do mesmo pacote e forma (grupos de 3 ou mais vendas)
    grupos = {}
    for v in vendas:
        grupos.setdefault((v["pacote"], v["fp"] == "pix"), []).append(v["valor"])
    for v in vendas:
        g = grupos[(v["pacote"], v["fp"] == "pix")]
        comum, vezes = Counter(g).most_common(1)[0]
        if len(g) >= 3 and vezes > 1 and v["valor"] != comum:
            v["pend"].append((f"valor atípico R$ {reais(v['valor'])} (comum R$ {reais(comum)} no {v['pacote']} {'pix' if v['fp'] == 'pix' else 'cartão'})", CONFERIR))

    for v in vendas:
        if v["fora"]:
            v["pend"].insert(0, (PENDENCIA_COLISAO, DECISAO_COLISAO))
    return vendas


def ler_decisoes(caminho):
    """CSV id_venda,decisao,origem,pacote,valor: decisao liberado ou pendente; valor (reais) opcional."""
    dec = {}
    with open(caminho, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            idv = (r.get("id_venda") or "").strip()
            d = simples(r.get("decisao"))
            if not idv:
                continue
            if d not in ("liberado", "pendente") or not (r.get("origem") or "").strip():
                raise SystemExit(f"id {idv}: decisão precisa ser liberado ou pendente, com origem")
            if idv in dec:
                raise SystemExit(f"id {idv}: decisão repetida")
            dec[idv] = dict(decisao=d, origem=r["origem"].strip(), pacote=(r.get("pacote") or "").strip(),
                            valor=ler_valor(r["valor"]) if (r.get("valor") or "").strip() else None)
    return dec


def decidir(vendas, decisoes, exigir):
    """Marca cada venda com a decisão e a conferência do pacote; com exigir, recusa o que faltar."""
    faltam, divergem = [], []
    for v in vendas:
        if v["fora"]:
            v.update(decisao=DECISAO_COLISAO, origem="--nao-importar", conferencia="")
            continue
        d = (decisoes or {}).get(v["id"])
        if d is None:
            faltam.append(v["id"])
            v.update(decisao="sem decisão", origem="", conferencia="sem conferência")
            continue
        erros = []
        if d["pacote"] and d["pacote"] != v["pacote"]:
            erros.append(f"pacote da decisão {d['pacote']!r} diferente da linha {v['pacote']!r}")
        if d["valor"] is not None and d["valor"] != v["valor"]:
            erros.append(f"valor da decisão R$ {reais(d['valor'])} diferente da linha R$ {reais(v['valor'])}")
        if d["decisao"] == "liberado" and not d["pacote"]:
            erros.append("liberado sem o pacote conferido")
        if erros:
            divergem.append(f"{v['id']} ({'; '.join(erros)})")
        v.update(decisao=d["decisao"], origem=d["origem"],
                 conferencia="; ".join(erros) or (f"{v['pacote']} conferido pela decisão"
                                                   + (f", R$ {reais(v['valor'])}" if d["valor"] is not None else "")
                                                   if d["pacote"] else "sem pacote na decisão"))
    if exigir and (faltam or divergem):
        raise SystemExit("liberado recusado: " + "; ".join(
            ([f"sem decisão: {', '.join(faltam)}"] if faltam else []) + ([f"divergem: {', '.join(divergem)}"] if divergem else [])))


def escrever_csv(caminho, linhas, chave):
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(CABECALHO)
    n = 1
    for v in linhas:
        n += 1
        v[chave] = n
        w.writerow(v["csv"])
    dados = buf.getvalue().encode("utf-8")
    with open(caminho, "wb") as f:
        f.write(dados)
    return hashlib.sha256(dados).hexdigest()


def resumo(linhas):
    return dict(
        ids=len(linhas),
        pix=sum(v["fp"] == "pix" for v in linhas),
        cartoes=sum(v["fp"] not in ("", "pix") for v in linhas),
        soma_centavos=sum(v["valor"] for v in linhas),
        designacoes=sum(bool(v["csv"][6]) for v in linhas),
        visitas_previstas=sum(bool(v["csv"][7]) for v in linhas),
        consultas=sum(bool(v["csv"][14]) for v in linhas),
    )


def escrever(vendas, saida_csv, saida_controle, saida_liberado=None, decisoes=None):
    decidir(vendas, decisoes, exigir=saida_liberado is not None)
    dentro = [v for v in vendas if not v["fora"]]
    sha = escrever_csv(saida_csv, dentro, "linha_csv")
    liberadas = [v for v in dentro if v["decisao"] == "liberado"]
    sha_lib = escrever_csv(saida_liberado, liberadas, "linha_liberado") if saida_liberado else ""
    with open(saida_controle, "w", encoding="utf-8", newline="") as f:
        c = csv.writer(f, lineterminator="\n")
        c.writerow(["id_venda", "linha_aba2", "linha_rascunho", "linha_liberado", "decisao_venda", "origem_decisao",
                    "conferencia_pacote", "pendencia", "decisao", "sha256_rascunho", "sha256_liberado"])
        for v in vendas:
            for p, dec in v["pend"] or [("sem pendência", "importar")]:
                c.writerow([v["id"], v["linha_aba2"], v.get("linha_csv", ""), v.get("linha_liberado", ""),
                            v["decisao"], v["origem"], v["conferencia"], p, dec, sha, sha_lib])
    t = dict(resumo(dentro), fora=len(vendas) - len(dentro), sha256=sha)
    if saida_liberado:
        t.update({f"liberado_{k}": x for k, x in resumo(liberadas).items()}, sha256_liberado=sha_lib)
    return t


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--xlsx", required=True)
    ap.add_argument("--saida-csv", required=True, help="rascunho: todas as vendas fora do --nao-importar")
    ap.add_argument("--saida-liberado", help="só as vendas liberadas (exige --decisoes completo)")
    ap.add_argument("--decisoes", help="CSV id_venda,decisao,origem,pacote,valor")
    ap.add_argument("--saida-controle", required=True)
    ap.add_argument("--enfermeiras", help="CSV id_venda,email (e-mail de login confirmado pela equipe)")
    ap.add_argument("--nao-importar", default="", help="IDs com família existente, separados por vírgula")
    ap.add_argument("--hoje", help="AAAA-MM-DD (padrão: hoje em São Paulo)")
    a = ap.parse_args(argv)
    enf = {}
    if a.enfermeiras:
        with open(a.enfermeiras, encoding="utf-8") as f:
            for r in csv.reader(f):
                if r and r[0].strip() and r[0].strip() != "id_venda":
                    enf[r[0].strip()] = r[1].strip()
    fora = {i.strip() for i in a.nao_importar.split(",") if i.strip()}
    hoje = date.fromisoformat(a.hoje) if a.hoje else hoje_sp()
    if a.saida_liberado and not a.decisoes:
        raise SystemExit("--saida-liberado exige --decisoes")
    decisoes = ler_decisoes(a.decisoes) if a.decisoes else None
    totais = escrever(gerar(a.xlsx, enf, fora, hoje), a.saida_csv, a.saida_controle, a.saida_liberado, decisoes)
    # só contagens: nenhum dado pessoal na saída
    print(" ".join(f"{k}={v}" for k, v in totais.items()))
    return totais


if __name__ == "__main__":
    main(sys.argv[1:])
