"""CEPEA/ESALQ: baixa a série histórica completa de cada indicador em Excel.

Endereço: https://www.cepea.org.br/br/indicador/series/<pagina>.aspx?id=<id>
O arquivo traz algumas linhas de título, depois um cabeçalho que começa com "Data".
Ovos têm uma coluna "Região"; filtramos pela região configurada.

Licença: dados CEPEA são CC BY-NC 4.0. Uso comercial requer autorização do CEPEA.
"""
import io
import os

import pandas as pd

from config import CEPEA_URL

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/131.0 Safari/537.36",
    "Accept": "application/vnd.ms-excel,*/*",
    "Referer": "https://www.cepea.org.br/br/indicadores.aspx",
}


def ler_planilha(conteudo, coluna, regiao=None):
    if conteudo.startswith(b"\xd0\xcf\x11\xe0"):
        # .xls antigo: as planilhas do CEPEA vêm com um defeito na estrutura interna que o
        # leitor padrão recusa ("Workbook corruption"); o modo tolerante lê normalmente.
        import xlrd
        livro = xlrd.open_workbook(file_contents=conteudo, ignore_workbook_corruption=True,
                                   logfile=open(os.devnull, "w"))
        bruto = pd.read_excel(livro, header=None, dtype=str, engine="xlrd")
    else:
        bruto = pd.read_excel(io.BytesIO(conteudo), header=None, dtype=str)
    linha_cab = next(i for i, v in enumerate(bruto[0].tolist()) if str(v).strip().lower() == "data")
    df = bruto.iloc[linha_cab + 1:].copy()
    df.columns = [str(c).strip() for c in bruto.iloc[linha_cab]]
    if regiao and "Região" in df.columns:
        df = df[df["Região"].map(str).str.contains(regiao, case=False, na=False)]
    txt = df["Data"].map(lambda v: "" if pd.isna(v) else str(v).strip())
    # a data pode vir como texto "dd/mm/aaaa" ou como célula de data do Excel
    data = pd.to_datetime(txt, format="%d/%m/%Y", errors="coerce").fillna(
        pd.to_datetime(txt.where(~txt.str.contains("/")), errors="coerce"))
    valor = pd.to_numeric(df[coluna].map(lambda v: str(v).replace(",", ".")), errors="coerce")
    out = pd.DataFrame({"data": data, "valor": valor}).dropna()
    return out[out["valor"] > 0]


def coletar(series):
    """series: lista de (chave, config). Retorna {chave: DataFrame}, log."""
    import requests

    sessao = requests.Session()
    cache, resultado, log = {}, {}, []
    for k, s in series:
        url = CEPEA_URL.format(pagina=s["pagina"], id=s["id"])
        try:
            if url not in cache:
                r = sessao.get(url, headers=HEADERS, timeout=60)
                r.raise_for_status()
                if not r.content.startswith(b"\xd0\xcf\x11\xe0") and not r.content.startswith(b"PK"):
                    raise RuntimeError(f"resposta não é Excel (HTTP {r.status_code}, {len(r.content)} bytes) "
                                       "- o site pode ter bloqueado o robô")
                cache[url] = r.content
            df = ler_planilha(cache[url], s["coluna"], s.get("regiao"))
            resultado[k] = df
            log.append(f"cepea: {k}: {len(df)} pontos até {df['data'].max().date()}")
        except Exception as e:
            log.append(f"cepea: ERRO {k}: {type(e).__name__}: {str(e)[:200]}")
    return resultado, log
