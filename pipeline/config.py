"""Referências de mercado e de onde vem cada série.

Endereços testados em 02/12/2026 a partir de um navegador comum:
- CEPEA: https://www.cepea.org.br/br/indicador/series/<pagina>.aspx?id=<id> devolve a série
  histórica completa em Excel (.xls), com cabeçalho na linha que começa com "Data".
- CEAGESP: POST https://ceagesp.gov.br/cotacoes/ com cot_grupo (LEGUMES, FRUTAS, DIVERSOS...)
  e cot_data (dd/mm/aaaa). Boletins às segundas, quartas e sextas; histórico desde 08/2022.
  Colunas: Produto | Classificação | Uni/Peso | Menor | Comum | Maior | Quilo.

Cada referência pode ter várias séries (variedade/classe). A primeira é a padrão; as outras
ficam disponíveis para escolha no app. Séries de fontes diferentes nunca são misturadas.
"""

CEPEA_URL = "https://www.cepea.org.br/br/indicador/series/{pagina}?id={id}"
CEAGESP_URL = "https://ceagesp.gov.br/cotacoes/"

REFERENCIAS = {
    # ---------------- proteínas (CEPEA) ----------------
    "boi": {
        "nome": "Boi Gordo", "categoria": "Bovino", "defasagem_dias": 14,
        "descricao": "Indicador do Boi Gordo CEPEA/ESALQ, São Paulo, à vista",
        "series": [
            {"fonte": "cepea", "rotulo": "Indicador CEPEA/ESALQ SP", "unidade": "R$/@",
             "pagina": "boi-gordo.aspx", "id": 2, "coluna": "À vista R$"},
        ],
    },
    "frango": {
        "nome": "Frango", "categoria": "Aves", "defasagem_dias": 7,
        "descricao": "Frango inteiro no atacado, Estado de SP (CEPEA/ESALQ)",
        "series": [
            {"fonte": "cepea", "rotulo": "Congelado SP", "unidade": "R$/kg",
             "pagina": "frango.aspx", "id": 181, "coluna": "À vista R$"},
            {"fonte": "cepea", "rotulo": "Resfriado SP", "unidade": "R$/kg",
             "pagina": "frango.aspx", "id": 130, "coluna": "À vista R$"},
        ],
    },
    "suino": {
        "nome": "Suíno", "categoria": "Suíno", "defasagem_dias": 7,
        "descricao": "Suíno CEPEA/ESALQ",
        "series": [
            {"fonte": "cepea", "rotulo": "Vivo SP", "unidade": "R$/kg vivo",
             "pagina": "suino.aspx", "id": 129, "coluna": "SP"},
            {"fonte": "cepea", "rotulo": "Carcaça especial", "unidade": "R$/kg",
             "pagina": "suino.aspx", "id": 124, "coluna": "Média"},
        ],
    },
    "ovo": {
        "nome": "Ovos", "categoria": "FLV", "defasagem_dias": 7,
        "descricao": "Ovos brancos",
        "series": [
            {"fonte": "cepea", "rotulo": "CEPEA Grande SP (CIF)", "unidade": "R$/cx 30 dz",
             "pagina": "ovos.aspx", "id": 159, "coluna": "Branco", "regiao": "Grande SP"},
            {"fonte": "ceagesp", "rotulo": "CEAGESP Brancos Extra", "unidade": "R$/cx",
             "grupo": "DIVERSOS", "produto": "OVOS BRANCOS", "classif": "EXTRA"},
        ],
    },
    # ---------------- hortifruti (CEAGESP, R$/kg) ----------------
    "tomate": {
        "nome": "Tomate", "categoria": "FLV", "defasagem_dias": 7,
        "descricao": "Tomate no atacado, Entreposto CEAGESP São Paulo",
        "series": [
            {"fonte": "ceagesp", "grupo": "LEGUMES", "produto": "TOMATE CARMEM", "classif": "3A"},
            {"fonte": "ceagesp", "grupo": "LEGUMES", "produto": "TOMATE CARMEM", "classif": "2A"},
            {"fonte": "ceagesp", "grupo": "LEGUMES", "produto": "TOMATE CARMEM", "classif": "1A"},
            {"fonte": "ceagesp", "grupo": "LEGUMES", "produto": "TOMATE PIZZADORO", "classif": "3A"},
            {"fonte": "ceagesp", "grupo": "LEGUMES", "produto": "TOMATE PIZZADORO", "classif": "2A"},
            {"fonte": "manual", "rotulo": "HF Brasil Longa vida AA (até 08/2026)", "abas": ["Tomate"]},
        ],
    },
    "batata": {
        "nome": "Batata", "categoria": "FLV", "defasagem_dias": 7,
        "descricao": "Batata no atacado, Entreposto CEAGESP São Paulo",
        "series": [
            {"fonte": "ceagesp", "grupo": "DIVERSOS", "produto": "BATATA LAVADA", "classif": "ESPECIAL"},
            {"fonte": "ceagesp", "grupo": "DIVERSOS", "produto": "BATATA ESCOVADA", "classif": "ESPECIAL"},
            {"fonte": "ceagesp", "grupo": "DIVERSOS", "produto": "BATATA ASTERIX", "classif": "-"},
            {"fonte": "manual", "rotulo": "HF Brasil Ágata especial (até 08/2026)", "abas": ["Batata"]},
        ],
    },
    "cebola": {
        "nome": "Cebola", "categoria": "FLV", "defasagem_dias": 7,
        "descricao": "Cebola no atacado, Entreposto CEAGESP São Paulo",
        "series": [
            {"fonte": "ceagesp", "grupo": "DIVERSOS", "produto": "CEBOLA NACIONAL", "classif": "CAIXA 3"},
            {"fonte": "ceagesp", "grupo": "DIVERSOS", "produto": "CEBOLA NACIONAL", "classif": "CAIXA 2"},
        ],
    },
    "banana": {
        "nome": "Banana Prata", "categoria": "FLV", "defasagem_dias": 7,
        "descricao": "Banana no atacado, Entreposto CEAGESP São Paulo",
        "series": [
            {"fonte": "ceagesp", "grupo": "FRUTAS", "produto": "BANANA PRATA SP", "classif": "PRIMEIRA"},
            {"fonte": "ceagesp", "grupo": "FRUTAS", "produto": "BANANA PRATA MG", "classif": "PRIMEIRA"},
            {"fonte": "ceagesp", "grupo": "FRUTAS", "produto": "BANANA NANICA", "classif": "PRIMEIRA"},
            {"fonte": "manual", "rotulo": "HF Brasil Prata litoral (até 08/2026)", "abas": ["Banana"]},
        ],
    },
    "maca": {
        "nome": "Maçã Gala", "categoria": "FLV", "defasagem_dias": 7,
        "descricao": "Maçã no atacado, Entreposto CEAGESP São Paulo",
        "series": [
            {"fonte": "ceagesp", "grupo": "FRUTAS", "produto": "MAÇÃ GALA", "classif": "110 A 135 FRUTOS"},
            {"fonte": "ceagesp", "grupo": "FRUTAS", "produto": "MAÇÃ GALA", "classif": "80 A 100 FRUTOS"},
            {"fonte": "ceagesp", "grupo": "FRUTAS", "produto": "MAÇÃ GALA", "classif": "150 A 180 FRUTOS"},
            {"fonte": "manual", "rotulo": "HF Brasil Gala graúda (até 08/2026)", "abas": ["Maça", "Maca", "Maçã"]},
        ],
    },
}

FONTES = {
    "cepea": "CEPEA/ESALQ",
    "ceagesp": "CEAGESP Entreposto SP",
    "manual": "Planilha manual (HF Brasil)",
}

# Um ponto isolado mais de 2,5x acima (ou abaixo) dos vizinhos é tratado como erro de
# digitação/coleta e descartado. Picos reais de hortifruti são mantidos.
LIMITE_SALTO = 2.5


def chave(s):
    """Identificador estável de uma série."""
    if s["fonte"] == "ceagesp":
        return f"ceagesp:{s['produto']}|{s['classif']}"
    if s["fonte"] == "cepea":
        return f"cepea:{s['id']}:{s['coluna']}"
    return f"manual:{s['abas'][0]}"


def rotulo(s):
    if s.get("rotulo"):
        return s["rotulo"]
    if s["fonte"] == "ceagesp":
        c = "" if s["classif"] in ("-", "") else f" · {s['classif']}"
        return f"CEAGESP {s['produto'].title()}{c}"
    return chave(s)
