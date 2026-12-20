#!/usr/bin/env python3
"""Teste sintético (dados inventados) de scripts/gerar-importacao-legados.py.

  python3 -I scripts/test_gerar_importacao_legados.py
"""

import csv
import importlib.util
import os
import tempfile
import zipfile
from datetime import date
from xml.sax.saxutils import escape

AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("gerador", os.path.join(AQUI, "gerar-importacao-legados.py"))
gerador = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gerador)


def aba(linhas):
    rows = []
    for i, cel in enumerate(linhas, 1):
        cs = "".join(
            f'<c r="{chr(65 + j)}{i}" t="inlineStr"><is><t>{escape(v)}</t></is></c>' if not isinstance(v, int)
            else f'<c r="{chr(65 + j)}{i}"><v>{v}</v></c>'
            for j, v in enumerate(cel) if v != ""
        )
        rows.append(f'<row r="{i}">{cs}</row>')
    return ('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
            + "".join(rows) + "</sheetData></worksheet>")


def xlsx(caminho, aba1, aba2):
    with zipfile.ZipFile(caminho, "w") as z:
        z.writestr("xl/workbook.xml",
                   '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                   'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
                   '<sheet name="1" sheetId="1" r:id="rId1"/><sheet name="2" sheetId="2" r:id="rId2"/></sheets></workbook>')
        z.writestr("xl/_rels/workbook.xml.rels",
                   '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId2" Target="worksheets/sheet2.xml"/>'
                   '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
        z.writestr("xl/worksheets/sheet1.xml", aba(aba1))
        z.writestr("xl/worksheets/sheet2.xml", aba(aba2))


CAB2 = ["id_venda", "cor", "nome", "telefone", "dpp", "etapa", "enf", "data_venda", "valor", "plano", "sugestao",
        "forma", "parcelas", "cidade", "ficha", "entrevista", "mat", "parto", "dpp_ficha", "falta"]
V = [  # id, cor, nome, tel, dpp, etapa, enf, venda, valor, plano, K, L, M, N, O, P, Q, R, S
    ["1", "vermelho", "Mae Inventada Um", "(11) 90000-1001", "10/01/2027", "Aguardando consulta pré-natal", "", "01/09/2026", 3990, "acomp. Diário", "x", "pix", ""],
    ["2", "amarelo", "Mae Inventada Dois", "(11) 90000-1002", "10/12/2026", "Enfermeira designada", "fulana", "01/10/2026", "4200", "acomp. Diário", "x", "cartao", "3", "SP", "sim", "", "", "", "31/12/26"],
    ["3", "vermelho", "Mae Inventada Tres", "(11) 9000-1003", "10/02/2027", "Aguardando consulta pré-natal", "", "02/10/2026", 2394, "acomp. Diário", "x", "pix", ""],
    ["4", "vermelho", "Mae Inventada Quatro", "(11) 90000-1004", "20/01/2027", "Aguardando consulta pré-natal", "", "03/10/2026", 8100, "cuidado prol.", "x", "cartao", "6"],
    ["5", "vermelho", "Mae Inventada Cinco", "(11) 90000-1005", "05/03/2027", "Aguardando consulta pré-natal", "", "04/10/2026", "5130", "gemelar 6d", "x", "pix", ""],
    ["6", "vermelho", "Mae Inventada Seis", "(11) 90000-1006", "15/01/2027", "Aguardando consulta pré-natal", "", "05/10/2026", 3990, "acomp. Diário", "x", "pix", ""],
    ["7", "vermelho", "Mae Inventada Sete", "(11) 90000-1007", "16/01/2027", "Aguardando nascimento", "", "06/10/2026", 3990, "acomp. Diário", "x", "pix", "", "SP", "sim", "01/11/2026", "Maternidade Inventada", "Vaginal", "16/01/27"],
    ["8", "vermelho", "Mae Inventada Oito", "(11) 90000-1008", "17/01/2027", "Aguardando nascimento", "", "07/10/2026", 4200, "acomp. Diário", "x", "cartao", "3", "SP", "sim", "sem data na ficha", "Maternidade Inventada", "Vaginal", "17/01/27"],
    ["9", "vermelho", "Mae Inventada Nove", "(11) 90000-1009", "29/01/2027", "Aguardando nascimento", "", "08/10/2026", 4200, "acomp. Diário", "x", "cartao", "3", "SP", "sim", "16/12/2026", "Maternidade Inventada", "Cesárea, entre 8 e 18/01/2027", "29/01/27"],
]


def rodar(tmp, nao_importar="6", enf="id_venda,email\n2,fulana@exemplo.invalid\n", decisoes=None):
    caminho = os.path.join(tmp, "p.xlsx")
    aba1 = [["nome", "telefone"]] + [[v[2], v[3]] for v in reversed(V)]  # ordem diferente da aba 2
    xlsx(caminho, aba1, [CAB2] + V)
    with open(os.path.join(tmp, "enf.csv"), "w") as f:
        f.write(enf)
    out, ctl, lib = (os.path.join(tmp, n) for n in ("o.csv", "c.csv", "l.csv"))
    extra = []
    if decisoes is not None:
        with open(os.path.join(tmp, "d.csv"), "w") as f:
            f.write("id_venda,decisao,origem,pacote,valor\n" + decisoes)
        extra = ["--decisoes", os.path.join(tmp, "d.csv"), "--saida-liberado", lib]
    t = gerador.main(["--xlsx", caminho, "--enfermeiras", os.path.join(tmp, "enf.csv"), "--nao-importar", nao_importar,
                      "--saida-csv", out, "--saida-controle", ctl, "--hoje", "2026-12-20", *extra])
    return t, list(csv.reader(open(out, encoding="utf-8"))), list(csv.DictReader(open(ctl, encoding="utf-8")))


DEC = "".join(f"{i},liberado,plano inventado,{p},{v}\n" for i, p, v in (
    ("1", "Essencial", ""), ("2", "Essencial", ""), ("4", "Continuado", "8100"), ("5", "Gemelar Essencial", ""),
    ("7", "Essencial", ""), ("8", "Essencial", ""), ("9", "Essencial", ""))) + "3,pendente,valor atípico sem regra,,\n"


def recusa(tmp, decisoes, trecho):
    try:
        rodar(tmp, decisoes=decisoes)
    except SystemExit as e:
        assert trecho in str(e), e
        return
    raise AssertionError(f"devia recusar: {trecho}")


def test():
    assert gerador.ler_valor("3990") == 399000 and gerador.ler_valor("4.370,50") == 437050 and gerador.ler_valor("0.29") == 29
    for ruim in ("0", "-1", "1,234", "abc"):
        try:
            gerador.ler_valor(ruim)
            raise AssertionError(ruim)
        except ValueError:
            pass
    assert gerador.ler_data("31/12/26") == date(2026, 12, 31) and gerador.ler_data("46022") == date(2025, 12, 31)

    with tempfile.TemporaryDirectory() as tmp:
        t, linhas, ctl = rodar(tmp)
        assert linhas[0] == gerador.CABECALHO, linhas[0]
        por_nome = {l[0]: l for l in linhas[1:]}
        assert len(linhas) == 9 and "Mae Inventada Seis" not in por_nome, "id 6 (colisão) fica fora do CSV"
        assert t == {**t, "ids": 8, "pix": 4, "cartoes": 4, "soma_centavos": 399000 + 420000 + 239400 + 810000 + 513000 + 399000 + 420000 + 420000,
                     "designacoes": 1, "visitas_previstas": 0, "consultas": 2, "fora": 1}, t
        um, dois, tres, quatro, cinco = (por_nome[f"Mae Inventada {n}"] for n in ("Um", "Dois", "Tres", "Quatro", "Cinco"))
        assert um[3] == "Consulta realizada" and um[10:14] == ["3990,00", "01/09/2026", "Essencial", "pix"], um
        assert tres[3] == "Aguardando consulta pré-natal", "DPP em fev/27 fica"
        assert tres[1] == "(11) 9000-1003", "telefone de 8 dígitos sem acrescentar o 9"
        assert dois[6] == "fulana@exemplo.invalid" and dois[2] == "10/12/2026" and dois[13] == "3x"
        assert quatro[12:14] == ["Continuado", "6x"] and quatro[3] == "Consulta realizada"
        assert cinco[12] == "Gemelar Essencial"
        assert all(l[4:6] == ["", ""] and l[7:10] == ["", "", ""] for l in linhas[1:]), "sem nascimento, alta ou visita inferidos"
        # lote B: entrevista só com ficha completa e DPP igual
        sete, oito, nove = (por_nome[f"Mae Inventada {n}"] for n in ("Sete", "Oito", "Nove"))
        assert sete[14:] == ["01/11/2026", "16/01/2027", "Maternidade Inventada", "vaginal"], sete
        assert nove[14:] == ["16/12/2026", "29/01/2027", "Maternidade Inventada", "cesarea"], "só a opção, sem data do texto"
        assert oito[14:] == ["", "", "", ""], "sem data: sem consulta, nada inventado"
        assert dois[14:] == ["", "", "", ""], "DPP conflitante: sem consulta"
        assert all(l[14:] == ["", "", "", ""] for l in (um, tres, quatro, cinco)), "sem ficha, sem consulta"

        def pend(i):
            return [(c["pendencia"], c["decisao"]) for c in ctl if c["id_venda"] == i]
        assert len({c["sha256_rascunho"] for c in ctl}) == 1
        import hashlib
        assert ctl[0]["sha256_rascunho"] == hashlib.sha256(open(os.path.join(tmp, "o.csv"), "rb").read()).hexdigest()
        assert (gerador.PENDENCIA_COLISAO, gerador.DECISAO_COLISAO) in pend("6")
        assert all(c["linha_rascunho"] == "" for c in ctl if c["id_venda"] == "6")
        assert any(d == gerador.NOTA_REGRA_DPP for _, d in pend("1"))
        assert not any(d == gerador.NOTA_REGRA_DPP for _, d in pend("7")), "com ficha, a etapa não muda"
        assert any("8 dígitos" in p for p, _ in pend("3")) and any("valor atípico" in p for p, _ in pend("3"))
        assert any("já atingida" in p for p, _ in pend("2"))
        assert any("DPP conflitante" in p and gerador.SEM_CONSULTA in d for p, d in pend("2"))
        assert any("Cesárea, entre 8 e 18/01/2027" in p and "cesarea" in d for p, d in pend("9")), "texto original no controle"
        assert not any("tipo de parto" in p for p, _ in pend("7"))
        assert any("sem data de entrevista" in p for p, _ in pend("2"))
        assert any("sem data de entrevista" in p for p, _ in pend("8")), "texto no lugar da data também"
        assert not any("sem data de entrevista" in p for p, _ in pend("7"))
        assert any("acima de 4" in p for p, _ in pend("4"))
        assert all(any(d == gerador.CONFERIR for _, d in pend(str(i))) for i in range(1, 9)), "pacote sempre para conferência"
        assert not any("valor atípico" in p for i in ("1", "6", "7") for p, _ in pend(i))
        assert {c["linha_rascunho"] for c in ctl if c["id_venda"] == "7"} == {"7"}

        # decisões: liberado só com decisão e pacote/valor conferidos; rascunho continua com todas
        assert all(c["decisao_venda"] == "sem decisão" for c in ctl if c["id_venda"] != "6")
        t, linhas, ctl = rodar(tmp, decisoes=DEC)
        lib = list(csv.reader(open(os.path.join(tmp, "l.csv"), encoding="utf-8")))
        assert lib[0] == gerador.CABECALHO and len(linhas) == 9 and len(lib) == 8, (len(linhas), len(lib))
        assert "Mae Inventada Tres" not in {l[0] for l in lib}, "pendente fica fora do liberado"
        assert t["liberado_ids"] == 7 and t["ids"] == 8 and t["sha256_liberado"] == ctl[0]["sha256_liberado"]
        import hashlib as h
        assert ctl[0]["sha256_liberado"] == h.sha256(open(os.path.join(tmp, "l.csv"), "rb").read()).hexdigest()
        porid = {c["id_venda"]: c for c in ctl}
        assert porid["3"]["decisao_venda"] == "pendente" and porid["3"]["linha_liberado"] == ""
        assert porid["4"]["decisao_venda"] == "liberado" and porid["4"]["origem_decisao"] == "plano inventado"
        assert porid["4"]["conferencia_pacote"] == "Continuado conferido pela decisão, R$ 8100,00"
        assert porid["6"]["decisao_venda"] == gerador.DECISAO_COLISAO
        recusa(tmp, DEC.replace("8,liberado,plano inventado,Essencial,\n", ""), "sem decisão: 8")
        recusa(tmp, DEC.replace("5,liberado,plano inventado,Gemelar Essencial", "5,liberado,plano inventado,Essencial"),
               "divergem: 5")
        recusa(tmp, DEC.replace("8100", "4200"), "divergem: 4")
        recusa(tmp, DEC.replace("1,liberado,plano inventado,Essencial", "1,liberado,plano inventado,"), "liberado sem o pacote")
        recusa(tmp, DEC + "1,pendente,de novo,,\n", "decisão repetida")

        # sem e-mail confirmado: enfermeira vazia e pendência
        t, linhas, ctl = rodar(tmp, "", "id_venda,email\n")
        assert t["designacoes"] == 0 and t["ids"] == 9
        assert any(c["pendencia"] == "enfermeira sem e-mail confirmado" for c in ctl if c["id_venda"] == "2")
    print("ok: gerador de importação (dados sintéticos)")


if __name__ == "__main__":
    test()
