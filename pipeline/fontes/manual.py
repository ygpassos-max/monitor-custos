"""Fonte manual: planilhas baixadas do site do CEPEA / HF Brasil.

Serve para a carga inicial do histórico e como plano B quando a coleta
automática falhar. Basta colocar o arquivo .xls/.xlsx na pasta
`entrada_manual/` e o robô lê na próxima execução.

Formatos aceitos (os mesmos do arquivo historico_real.xls):
  1. CEPEA indicador: linha 1 = título, linha 2 = cabeçalho "Data | valor"
  2. HF Brasil: colunas Dia, Mês, Ano e "Preço Kg"
"""
from pathlib import Path

import pandas as pd


def _ler_aba(xls, aba, coluna):
    topo = pd.read_excel(xls, sheet_name=aba, header=None, nrows=3)
    primeira = [str(c).strip() for c in topo.iloc[0].tolist()]
    if "Dia" in primeira and "Ano" in primeira:  # formato HF Brasil
        df = pd.read_excel(xls, sheet_name=aba)
        df.columns = [str(c).strip() for c in df.columns]
        col = next((c for c in ["Preço Kg", "Preco Kg", "Preço k", "Preco k"] if c in df.columns), None)
        if col is None:
            return None
        data = pd.to_datetime(
            dict(year=df["Ano"], month=df["Mês"], day=df["Dia"]), errors="coerce"
        )
        valor = pd.to_numeric(df[col], errors="coerce")
    else:  # formato indicador CEPEA
        df = pd.read_excel(xls, sheet_name=aba, skiprows=1)
        df.columns = [str(c).strip() for c in df.columns]
        col_data = next((c for c in df.columns if "data" in c.lower()), df.columns[0])
        col = coluna if coluna in df.columns else df.columns[-1]
        data = pd.to_datetime(df[col_data].astype(str), format="%d/%m/%Y", errors="coerce")
        valor = df[col]
        if valor.dtype == object:
            valor = pd.to_numeric(valor.astype(str).str.replace(",", "."), errors="coerce")
    out = pd.DataFrame({"data": data, "valor": valor}).dropna()
    out = out[out["valor"] > 0]
    return out


def coletar(series, pasta):
    """series: lista de (chave, config com 'abas'). Lê todas as planilhas da pasta."""
    resultado, log = {}, []
    arquivos = sorted(p for p in Path(pasta).glob("*") if p.suffix.lower() in (".xls", ".xlsx"))
    for arq in arquivos:
        try:
            xls = pd.ExcelFile(arq)
        except Exception as e:  # arquivo corrompido não pode parar o robô
            log.append(f"manual: não consegui abrir {arq.name}: {e}")
            continue
        abas = {a.strip().lower(): a for a in xls.sheet_names}
        for k, s in series:
            for nome in s["abas"]:
                aba = abas.get(nome.strip().lower())
                if aba is None:
                    continue
                df = _ler_aba(xls, aba, s.get("coluna"))
                if df is not None and not df.empty:
                    resultado[k] = pd.concat([resultado.get(k, pd.DataFrame()), df])
                    log.append(f"manual: {arq.name} / {aba} -> {k}: {len(df)} pontos")
                break
    return resultado, log
