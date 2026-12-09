"""Converte as planilhas oficiais do IBGE (Tabelas de Composição Nutricional dos Alimentos
Consumidos no Brasil, POF 2008-2009, 2011) em data/ibge-foods.json.
Uso: python3 scripts/ibge-para-json.py <pasta com tab01.xlsx tab02.xlsx tab03.xls tab04.xls>
Células "-" = valor ausente/não disponível (vira null)."""
import json, sys, os
import openpyxl, xlrd

pasta = sys.argv[1]
COLS = {
    "tab01": ["energy_kcal", "protein_g", "lipids_g", "carbohydrate_g", "dietary_fiber_g"],
    "tab02": ["cholesterol_mg", "saturated_g", "monounsaturated_g", "polyunsaturated_g", None, None, "trans_g", "sugars_g", "added_sugars_g"],
    "tab03": ["calcium_mg", "magnesium_mg", "manganese_mg", "phosphorus_mg", "iron_mg", "sodium_mg", None, "potassium_mg", "copper_mg", "zinc_mg", "selenium_mcg"],
    "tab04": ["retinol_mcg", "vitamin_a_mcg", "thiamine_mg", "riboflavin_mg", "niacin_mg", None, "pyridoxine_mg", "cobalamin_mcg", "folate_mcg", "vitamin_d_mcg", "vitamin_e_mg", "vitamin_c_mg"],
}

def rows(nome):
    p = os.path.join(pasta, nome + (".xlsx" if os.path.exists(os.path.join(pasta, nome + ".xlsx")) else ".xls"))
    if p.endswith(".xlsx"):
        ws = openpyxl.load_workbook(p, read_only=True).worksheets[0]
        for r in ws.iter_rows(values_only=True): yield list(r)
    else:
        sh = xlrd.open_workbook(p).sheets()[0]
        for i in range(sh.nrows): yield sh.row_values(i)

def num(v):
    if v is None or v == "" or (isinstance(v, str) and v.strip() in ("-", "")): return None
    if isinstance(v, str): v = float(v.replace(",", "."))
    return round(float(v), 4)

foods = {}
for tab, keys in COLS.items():
    grupo = None
    for r in rows(tab):
        c0 = r[0] if r else None
        if isinstance(c0, (int, float)) and len(r) > 4:
            ref = f"{int(c0)}-{int(r[2])}"
            f = foods.setdefault(ref, {"id": ref, "name": str(r[1]).strip(), "preparation": None if str(r[3]).strip() == "Não se aplica" else str(r[3]).strip(), "group": grupo, "nutrients": {}})
            for k, v in zip(keys, r[4:4 + len(keys)]):
                if k: f["nutrients"][k] = num(v)
        elif isinstance(c0, str) and c0.strip() and not any(x not in (None, "") for x in r[1:]) and len(c0.strip()) < 60 and not c0.strip().startswith(("Tabela", "Fonte", "Nota", "1.", "2.", "3.")):
            grupo = c0.strip()
out = {"source": "IBGE. Pesquisa de Orçamentos Familiares 2008-2009: Tabelas de Composição Nutricional dos Alimentos Consumidos no Brasil. Rio de Janeiro: IBGE, 2011.", "url": "https://biblioteca.ibge.gov.br/visualizacao/livros/liv50002.pdf", "note": "Valores por 100 g de parte comestível. null = valor ausente ou não disponível (\"-\" na publicação).", "foods": list(foods.values())}
json.dump(out, open(os.path.join(os.path.dirname(__file__), "..", "data", "ibge-foods.json"), "w"), ensure_ascii=False, separators=(",", ":"))
print(len(foods), "alimentos;", len({f["group"] for f in foods.values()}), "grupos")
