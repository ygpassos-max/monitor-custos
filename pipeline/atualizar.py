"""Atualiza data/mercado.json com CEPEA, CEAGESP e planilhas manuais.

Uso:
  python pipeline/atualizar.py                     # incremental (o robô diário)
  python pipeline/atualizar.py --desde 2022-08-01  # recarrega o histórico do CEAGESP
  python pipeline/atualizar.py --fontes manual     # só as planilhas de entrada_manual/
  python pipeline/atualizar.py --importar arq.csv  # junta um CSV data,chave,valor ao histórico

CEPEA sempre baixa a série completa (um arquivo por indicador). O CEAGESP é consultado dia a
dia, então o modo incremental só busca os últimos dias. Cada fonte roda isolada: se uma falhar,
as outras atualizam e o erro vai para o log (aba Ajustes do app).
"""
import argparse
import datetime as dt
import json
import sys
from pathlib import Path

import pandas as pd

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))

from config import FONTES, LIMITE_SALTO, REFERENCIAS, chave, rotulo  # noqa: E402
from fontes import ceagesp, cepea, manual  # noqa: E402

ARQ = RAIZ / "data" / "mercado.json"


def carregar_existente():
    if ARQ.exists():
        return json.loads(ARQ.read_text(encoding="utf-8"))
    return {"referencias": {}}


def serie_existente(base, ref_id, k):
    pts = base.get("referencias", {}).get(ref_id, {}).get("series", {}).get(k, {}).get("pontos", [])
    return pd.DataFrame({"data": pd.to_datetime([p[0] for p in pts]), "valor": [p[1] for p in pts]})


def remover_picos(df):
    """Descarta pontos isolados muito fora dos vizinhos (erro de digitação/coleta)."""
    if len(df) < 7:
        return df, 0
    v = df["valor"].reset_index(drop=True)
    antes = v.shift(1).rolling(3, min_periods=2).median()
    depois = v[::-1].shift(1).rolling(3, min_periods=2).median()[::-1]

    def fora(ref):
        r = v / ref
        return (r > LIMITE_SALTO) | (r < 1 / LIMITE_SALTO)

    pico = fora(antes) & (fora(depois) | depois.isna()) & antes.notna()
    return df[~pico.values], int(pico.sum())


def series_da_fonte(fonte):
    return [(chave(s), s) for ref in REFERENCIAS.values() for s in ref["series"] if s["fonte"] == fonte]


def ultima_ceagesp(base):
    datas = [dt.date.fromisoformat(s["ultima"]) for r in base.get("referencias", {}).values()
             for k, s in r.get("series", {}).items() if k.startswith("ceagesp:") and s.get("ultima")]
    return max(datas) if datas else None


INICIO_CEAGESP = dt.date(2022, 8, 1)


def dias_ceagesp(base, args):
    """Últimos 10 dias (atualização) + até N dias antigos que faltam no histórico (lacunas),
    começando pelos mais recentes. Dias já verificados sem boletim não são repetidos."""
    hoje = dt.date.today()
    if args.desde:
        ini = dt.date.fromisoformat(args.desde)
        return [ini + dt.timedelta(days=i) for i in range((hoje - ini).days + 1)]
    recentes = [hoje - dt.timedelta(days=i) for i in range(10, -1, -1)]
    tem = {p[0] for r in base.get("referencias", {}).values() for k, s in r.get("series", {}).items()
           if k.startswith("ceagesp:") for p in s.get("pontos", [])}
    vistos = tem | set(base.get("ceagesp_sem_boletim", []))
    faltam, d = [], hoje - dt.timedelta(days=11)
    while d >= INICIO_CEAGESP and len(faltam) < args.lacunas:
        if d.weekday() in (0, 2, 4) and d.isoformat() not in vistos:
            faltam.append(d)
        d -= dt.timedelta(days=1)
    return recentes + faltam


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fontes", default="manual,cepea,ceagesp")
    ap.add_argument("--desde", help="AAAA-MM-DD: recarregar o CEAGESP a partir desta data")
    ap.add_argument("--importar", help="CSV com colunas data,chave,valor para juntar ao histórico")
    ap.add_argument("--sem-boletim", help="JSON com datas já verificadas sem boletim do CEAGESP")
    ap.add_argument("--lacunas", type=int, default=40,
                    help="quantos dias de boletim faltantes do CEAGESP preencher por execução (padrão 40)")
    args = ap.parse_args()
    fontes = [f.strip() for f in args.fontes.split(",") if f.strip()]

    base = carregar_existente()
    log, status, novos = [], {}, {}
    sem_boletim = set(base.get("ceagesp_sem_boletim", []))
    if args.sem_boletim:
        sem_boletim |= set(json.loads(Path(args.sem_boletim).read_text()))

    for fonte in fontes:
        try:
            if fonte == "manual":
                res, lg = manual.coletar(series_da_fonte("manual"), RAIZ / "entrada_manual")
            elif fonte == "cepea":
                res, lg = cepea.coletar(series_da_fonte("cepea"))
            elif fonte == "ceagesp":
                res, lg, vazios = ceagesp.coletar(series_da_fonte("ceagesp"), dias_ceagesp(base, args))
                sem_boletim |= {d.isoformat() for d in vazios}
            else:
                continue
            erro = any("ERRO" in x for x in lg)
            status[fonte] = "erro" if erro and not res else ("parcial" if erro else "ok")
        except Exception as e:  # nenhuma fonte pode derrubar as outras
            res, lg = {}, [f"{fonte}: ERRO inesperado: {type(e).__name__}: {e}"]
            status[fonte] = "erro"
        log += lg
        novos.update(res)

    if args.importar:
        imp = pd.read_csv(args.importar, parse_dates=["data"])
        for k, g in imp.groupby("chave"):
            novos[k] = pd.concat([novos.get(k, pd.DataFrame(columns=["data", "valor"])), g[["data", "valor"]]])
        log.append(f"importar: {len(imp)} pontos de {args.importar}")

    saida = {
        "gerado_em": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "fontes": FONTES,
        "status": {**base.get("status", {}), **status},
        "referencias": {},
    }
    for ref_id, ref in REFERENCIAS.items():
        series = {}
        for s in ref["series"]:
            k = chave(s)
            df = serie_existente(base, ref_id, k)
            if k in novos:
                df = pd.concat([df, novos[k]]) if not df.empty else novos[k]
            if df.empty:
                continue
            df = df.copy()
            df["data"] = pd.to_datetime(df["data"]).dt.normalize()
            df = df.dropna().drop_duplicates("data", keep="last").sort_values("data")
            df, n = remover_picos(df)
            if n:
                log.append(f"validação: {k}: {n} ponto(s) fora da curva descartado(s)")
            series[k] = {
                "fonte": s["fonte"],
                "rotulo": rotulo(s),
                "unidade": s.get("unidade", "R$/kg"),
                "ultima": df["data"].iloc[-1].date().isoformat(),
                "pontos": [[d.date().isoformat(), round(float(v), 4)] for d, v in zip(df["data"], df["valor"])],
            }
        padrao = next((chave(s) for s in ref["series"] if chave(s) in series), None)
        saida["referencias"][ref_id] = {
            k: ref[k] for k in ("nome", "categoria", "descricao", "defasagem_dias")
        } | {"padrao": padrao, "series": series}
    saida["ceagesp_sem_boletim"] = sorted(sem_boletim)
    saida["log"] = log[-200:]

    ARQ.parent.mkdir(exist_ok=True)
    ARQ.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("\n".join(log))
    print(f"OK: {ARQ} ({ARQ.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
