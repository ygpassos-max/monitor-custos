"""CEAGESP: cotações do Entreposto Terminal de São Paulo.

POST https://ceagesp.gov.br/cotacoes/ com cot_grupo e cot_data (dd/mm/aaaa).
A resposta tem uma tabela com: Produto | Classificação | Uni/Peso | Menor | Comum | Maior | Quilo.
Usamos o preço "Comum" (o mais praticado). Para os itens vendidos por KG, já é R$/kg.
Boletins às segundas, quartas e sextas. Histórico disponível desde agosto de 2022.
"""
import io
import time
import unicodedata

import pandas as pd

from config import CEAGESP_URL

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                         "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"}


def _norm(t):
    t = unicodedata.normalize("NFKD", str(t)).encode("ascii", "ignore").decode()
    return " ".join(t.upper().split())


def _num(v):
    s = str(v).strip().replace(".", "").replace(",", ".") if "," in str(v) else str(v).strip()
    try:
        return float(s)
    except ValueError:
        return None


def consultar(sessao, grupo, dia):
    """Devolve a tabela do boletim (DataFrame) ou None se não houve boletim no dia."""
    r = sessao.post(CEAGESP_URL, data={"cot_grupo": grupo, "cot_data": dia.strftime("%d/%m/%Y")},
                    headers=HEADERS, timeout=40)
    r.raise_for_status()
    if "Uni/Peso" not in r.text:
        return None
    for t in pd.read_html(io.StringIO(r.text), thousands=None, decimal=","):
        flat = " ".join(map(str, t.astype(str).values.ravel()[:40]))
        if "Uni/Peso" in flat or any("Uni/Peso" in str(c) for c in t.columns):
            # a primeira linha da tabela é "Categoria: X Data: Y"; o cabeçalho real vem depois
            cab = next(i for i in range(min(5, len(t))) if "Uni/Peso" in " ".join(map(str, t.iloc[i])))
            t2 = t.iloc[cab + 1:].copy()
            t2.columns = ["produto", "classif", "unidade", "menor", "comum", "maior", "quilo"][: t2.shape[1]]
            return t2
    return None


def coletar(series, dias, pausa=1.0, limite_lento=25):
    """series: lista de (chave, config); dias: datas a consultar.
    Retorna ({chave: DataFrame(data, valor)}, log, dias_sem_boletim).
    O servidor do CEAGESP fica lento com muitas consultas seguidas: há pausa entre elas e,
    se as respostas passarem de `limite_lento` segundos, a coleta para e continua na próxima execução."""
    import requests

    alvos = {}
    for k, s in series:
        alvos.setdefault(s["grupo"], []).append((k, _norm(s["produto"]), _norm(s["classif"])))
    pontos = {k: [] for k, _ in series}
    log, erros, boletins, vazios = [], 0, 0, []
    sessao = requests.Session()
    for dia in dias:
        if dia.weekday() >= 5:
            continue
        primeiro = True
        for grupo, lista in alvos.items():
            t0 = time.time()
            try:
                tab = consultar(sessao, grupo, dia)
            except Exception as e:
                erros += 1
                if erros <= 5:
                    log.append(f"ceagesp: {grupo} {dia}: {type(e).__name__}: {str(e)[:120]}")
                tab = None
                if erros >= 8:
                    log.append("ceagesp: muitas falhas seguidas, coleta interrompida (continua na próxima execução)")
                    break
            lento = time.time() - t0 > limite_lento
            time.sleep(pausa)
            if tab is None:
                if primeiro and erros == 0:
                    vazios.append(dia)  # sem boletim neste dia
                if primeiro:
                    break
                continue
            erros = 0
            if primeiro:
                boletins += 1
            primeiro = False
            tab["p"] = tab["produto"].map(_norm)
            tab["c"] = tab["classif"].map(_norm)
            for k, prod, cls in lista:
                hit = tab[(tab["p"] == prod) & (tab["c"] == cls)]
                if not hit.empty:
                    v = _num(hit.iloc[0]["comum"])
                    if v:
                        pontos[k].append((pd.Timestamp(dia), v))
            if lento:
                break
        if erros >= 8 or lento:
            if lento:
                log.append(f"ceagesp: servidor lento (>{limite_lento}s por consulta), coleta pausada em {dia}")
            break

    resultado = {k: pd.DataFrame(lst, columns=["data", "valor"]) for k, lst in pontos.items() if lst}
    log.append(f"ceagesp: {boletins} boletins lidos, {len(vazios)} dias sem boletim")
    return resultado, log, vazios
