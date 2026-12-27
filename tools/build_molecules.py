"""Builds data/molecules.js: real 2D molecule geometry, computed by RDKit.

Run:  pip install rdkit && python tools/build_molecules.py
Add a molecule by adding a "Name|SMILES|kind" line below, with "|other names" at the end if people search for them.
Each molecule yields a skeleton (heavy atoms) and, when it stays uncrowded, an all-atom version.
"""
import json, math, pathlib
from rdkit import Chem, RDLogger
from rdkit.Chem import rdDepictor
from rdkit.Chem.rdMolDescriptors import CalcMolFormula
RDLogger.DisableLog("rdApp.*")

SRC = """
Hydrogen|[H][H]|simple
Oxygen|O=O|simple
Nitrogen|N#N|simple
Hydrogen chloride|Cl[H]|simple
Water|O|simple
Carbon dioxide|O=C=O|simple
Ozone|[O-][O+]=O|simple
Hydrogen cyanide|C#N|simple
Sulfur dioxide|O=S=O|simple
Hydrogen peroxide|OO|simple
Ammonia|N|simple
Boron trifluoride|FB(F)F|simple
Formaldehyde|C=O|simple
Sulfur trioxide|O=S(=O)=O|simple
Methane|C|simple
Carbon tetrachloride|ClC(Cl)(Cl)Cl|simple
Phosphorus pentachloride|ClP(Cl)(Cl)(Cl)Cl|simple
Sulfur hexafluoride|FS(F)(F)(F)(F)F|simple
Sulfuric acid|OS(=O)(=O)O|simple
Phosphoric acid|OP(=O)(O)O|simple
Nitric acid|O[N+](=O)[O-]|simple
Hydrazine|NN|simple
Acetylene|C#C|chain
Ethylene|C=C|chain
Ethane|CC|chain
Methanol|CO|chain
Propane|CCC|chain
Allene|C=C=C|chain
Butane|CCCC|chain
Pentane|CCCCC|chain
Hexane|CCCCCC|chain
Heptane|CCCCCCC|chain
Octane|CCCCCCCC|chain
Nonane|CCCCCCCCC|chain
Decane|CCCCCCCCCC|chain
Dodecane|CCCCCCCCCCCC|chain
Isobutane|CC(C)C|branched
Isopentane|CCC(C)C|branched
Neopentane|CC(C)(C)C|branched
Isohexane|CCCC(C)C|branched
3-Methylpentane|CCC(C)CC|branched
2,3-Dimethylbutane|CC(C)C(C)C|branched
Neohexane|CCC(C)(C)C|branched
2,4-Dimethylpentane|CC(C)CC(C)C|branched
3-Ethylpentane|CCC(CC)CC|branched
Triptane|CC(C)C(C)(C)C|branched
3,3-Dimethylpentane|CCC(C)(C)CC|branched
Isooctane|CC(C)CC(C)(C)C|branched
Hexamethylethane|CC(C)(C)C(C)(C)C|branched
2,5-Dimethylhexane|CC(C)CCC(C)C|branched
3,3-Diethylpentane|CCC(CC)(CC)CC|branched
Triisopropylmethane|CC(C)C(C(C)C)C(C)C|branched
Tetrapropylmethane|CCCC(CCC)(CCC)CCC|branched
Ethanol|CCO|functional
Dimethyl ether|COC|functional
Acetone|CC(C)=O|functional
Acetic acid|CC(=O)O|functional
Urea|NC(N)=O|functional
Glycine|NCC(=O)O|functional
Alanine|CC(N)C(=O)O|functional
Oxalic acid|OC(=O)C(=O)O|functional
Ethylene glycol|OCCO|functional
Glycerol|OCC(O)CO|functional
Lactic acid|CC(O)C(=O)O|functional
Malonic acid|OC(=O)CC(=O)O|functional
Nitromethane|C[N+](=O)[O-]|functional
Isoprene|CC(=C)C=C|functional
Butadiene|C=CC=C|functional
Diethyl ether|CCOCC|functional
Triethylamine|CCN(CC)CC|functional
Putrescine|NCCCCN|functional
Tartaric acid|OC(=O)C(O)C(O)C(=O)O|functional
Citric acid|OC(=O)CC(O)(CC(=O)O)C(=O)O|functional
Pentaerythritol|OCC(CO)(CO)CO|functional
Cyclopropane|C1CC1|ring
Cyclobutane|C1CCC1|ring
Cyclopentane|C1CCCC1|ring
Cyclohexane|C1CCCCC1|ring
Cycloheptane|C1CCCCCC1|ring
Cyclooctane|C1CCCCCCC1|ring
Cyclodecane|C1CCCCCCCCC1|ring
Cyclododecane|C1CCCCCCCCCCC1|ring
Methylcyclopropane|CC1CC1|ring
Methylcyclobutane|CC1CCC1|ring
Methylcyclopentane|CC1CCCC1|ring
Bicyclobutane|C1C2CC12|ring
Spiropentane|C1CC12CC2|ring
Spiroheptane|C1CC2(C1)CCC2|ring
Spirononane|C1CCC2(C1)CCCC2|ring
Radialene|C=C1C(=C)C1=C|ring
Tetramethylcyclobutane|CC1C(C)C(C)C1C|ring
Furan|c1ccoc1|ring
Oxirane|C1CO1|ring
Trioxane|C1OCOCO1|ring
Benzene|c1ccccc1|aromatic
Pyridine|c1ccncc1|aromatic
Toluene|Cc1ccccc1|aromatic
Phenol|Oc1ccccc1|aromatic
Styrene|C=Cc1ccccc1|aromatic
Para-xylene|Cc1ccc(C)cc1|aromatic
Ortho-xylene|Cc1ccccc1C|aromatic
Hydroquinone|Oc1ccc(O)cc1|aromatic
Benzoquinone|O=C1C=CC(=O)C=C1|aromatic
Mesitylene|Cc1cc(C)cc(C)c1|aromatic
Melamine|Nc1nc(N)nc(N)n1|aromatic
Phloroglucinol|Oc1cc(O)cc(O)c1|aromatic
Durene|Cc1cc(C)c(C)cc1C|aromatic
Hexamethylbenzene|Cc1c(C)c(C)c(C)c(C)c1C|aromatic
Benzoic acid|OC(=O)c1ccccc1|aromatic
Pentalene|C1=CC2=CC=CC2=C1|aromatic
Indole|c1ccc2[nH]ccc2c1|aromatic
Purine|c1ncc2[nH]cnc2n1|aromatic
Naphthalene|c1ccc2ccccc2c1|aromatic
Azulene|c1ccc2cccc2cc1|aromatic
Biphenyl|c1ccc(cc1)c1ccccc1|aromatic
Biphenylene|c1ccc2c(c1)c1ccccc12|aromatic
Fluorene|c1ccc2c(c1)Cc1ccccc12|aromatic
Anthracene|c1ccc2cc3ccccc3cc2c1|aromatic
Phenanthrene|c1ccc2c(c1)ccc1ccccc12|aromatic
Pyrene|c1cc2ccc3cccc4ccc(c1)c2c34|aromatic
Tetracene|c1ccc2cc3cc4ccccc4cc3cc2c1|aromatic
Triphenylene|c1ccc2c(c1)c1ccccc1c1ccccc21|aromatic
Terphenyl|c1ccc(cc1)c1ccc(cc1)c1ccccc1|aromatic
Perylene|c1cc2cccc3c4cccc5cccc(c(c1)c23)c45|aromatic
Coronene|c1cc2ccc3ccc4ccc5ccc6ccc1c1c2c3c4c5c61|aromatic
Triphenylmethane|c1ccc(cc1)C(c1ccccc1)c1ccccc1|aromatic
Stilbene|C(=Cc1ccccc1)c1ccccc1|aromatic
Decalin|C1CCC2CCCCC2C1|ring
Aspirin|CC(=O)Oc1ccccc1C(=O)O|famous
Paracetamol|CC(=O)Nc1ccc(O)cc1|famous
Ibuprofen|CC(C)Cc1ccc(cc1)C(C)C(=O)O|famous
Caffeine|Cn1cnc2c1c(=O)n(C)c(=O)n2C|famous
Theobromine|Cn1cnc2c1c(=O)[nH]c(=O)n2C|famous
Dopamine|NCCc1ccc(O)c(O)c1|famous
Dimethyltryptamine|CN(C)CCc1c[nH]c2ccccc12|famous|DMT
Serotonin|NCCc1c[nH]c2ccc(O)cc12|famous
Adrenaline|CNCC(O)c1ccc(O)c(O)c1|famous
Melatonin|COc1ccc2[nH]cc(CCNC(C)=O)c2c1|famous
Nicotine|CN1CCCC1c1cccnc1|famous
Vanillin|COc1cc(C=O)ccc1O|famous
Glucose|OCC1OC(O)C(O)C(O)C1O|famous
Vitamin C|OCC(O)C1OC(=O)C(O)=C1O|famous
Adenine|Nc1ncnc2[nH]cnc12|famous
Guanine|Nc1nc2[nH]cnc2c(=O)[nH]1|famous
Thymine|Cc1c[nH]c(=O)[nH]c1=O|famous
Cytosine|Nc1cc[nH]c(=O)n1|famous
Uracil|O=c1cc[nH]c(=O)[nH]1|famous
TNT|Cc1c(cc(cc1[N+](=O)[O-])[N+](=O)[O-])[N+](=O)[O-]|famous
Menthol|CC(C)C1CCC(C)CC1O|famous
Limonene|CC(=C)C1CCC(C)=CC1|famous
THC|CCCCCc1cc(O)c2C3C=C(C)CCC3C(C)(C)Oc2c1|famous
Capsaicin|COc1cc(CNC(=O)CCCCC=CC(C)C)ccc1O|famous
Resveratrol|Oc1ccc(C=Cc2cc(O)cc(O)c2)cc1|famous
Phenylalanine|NC(Cc1ccccc1)C(=O)O|famous
Taurine|NCCS(=O)(=O)O|famous
Testosterone|CC12CCC3C(CCC4=CC(=O)CCC34C)C1CCC2O|famous
Morphine|CN1CCC23C4C1CC5=C2C(=C(C=C5)O)OC3C(C=C4)O|famous
"""
MAXN = 24

def entry(name, mol, kind, full, formula):
    Chem.Kekulize(mol, clearAromaticFlags=True)
    rdDepictor.SetPreferCoordGen(False)
    rdDepictor.Compute2DCoords(mol, canonOrient=True)
    n = mol.GetNumAtoms()
    if not 2 <= n <= MAXN: return None
    pos = [mol.GetConformer().GetAtomPosition(i) for i in range(n)]
    P = [(p.x, p.y) for p in pos]
    bonds = [(b.GetBeginAtomIdx(), b.GetEndAtomIdx(), int(b.GetBondTypeAsDouble())) for b in mol.GetBonds()]
    L = sum(math.dist(P[a], P[b]) for a, b, _ in bonds) / len(bonds)
    cx, cy = sum(p[0] for p in P)/n, sum(p[1] for p in P)/n
    P = [((x-cx)/L, (y-cy)/L) for x, y in P]
    bs = {frozenset(b[:2]) for b in bonds}
    gap = min([math.dist(P[i], P[j]) for i in range(n) for j in range(i) if frozenset((i, j)) not in bs] or [9])
    lens = [math.dist(P[a], P[b]) for a, b, _ in bonds]
    if gap < .74 or min(lens) < .7 or max(lens) > 1.5: return None
    if max(a.GetDegree() for a in mol.GetAtoms()) > 6: return None
    slug = name.lower().replace(" ", "-").replace(",", "-") + ("-h" if full else "")
    return dict(id=slug, name=name, formula=formula, kind=kind, full=full, n=n,
        el=[a.GetSymbol() for a in mol.GetAtoms()],
        xy=[[round(x, 3), round(y, 3)] for x, y in P], bonds=[list(b) for b in bonds])

out, skipped = [], []
for line in SRC.strip().splitlines():
    name, smi, kind, aka = (line.split("|") + [""])[:4]
    m = Chem.MolFromSmiles(smi)
    formula = CalcMolFormula(m).split("+")[0].split("-")[0]
    h = Chem.AddHs(m)
    got = False
    variants = [(m, False)] + ([(h, True)] if h.GetNumAtoms() != m.GetNumAtoms() else [])
    if m.GetNumAtoms() == 1 or any(a.GetSymbol() == "H" for a in h.GetAtoms()) and h.GetNumAtoms() == 2: variants = [(h, True)]
    for mol, full in variants:
        e = entry(name, Chem.Mol(mol), kind, full, formula)
        if e:
            if aka: e["aka"] = aka
            out.append(e); got = True
    if not got: skipped.append(name)
# Two identical rings, one above the other, turned half a step so each flyer reaches a foot below.
# These only work head-up or head-down. tier: 0 = lower ring, 1 = upper ring.
for name, k in [("Prismane", 3), ("Cubane", 4), ("Pentaprismane", 5), ("Hexaprismane", 6), ("Heptaprismane", 7), ("Octaprismane", 8)]:
    r = .5 / math.sin(math.pi / k)
    xy = [[round(r * math.cos(2 * math.pi * (i + t / 2) / k), 3), round(r * math.sin(2 * math.pi * (i + t / 2) / k), 3)] for t in (0, 1) for i in range(k)]
    bonds = [[t * k + i, t * k + (i + 1) % k, 1] for t in (0, 1) for i in range(k)] + [[i, k + i, 1] for i in range(k)]
    out.append(dict(id=name.lower(), name=name, formula=f"C{2*k}H{2*k}", kind="cage", full=False, n=2 * k, el=["C"] * (2 * k), xy=xy, bonds=bonds, tier=[0] * k + [1] * k))
out.sort(key=lambda e: (e["n"], e["full"], e["name"]))
root = pathlib.Path(__file__).resolve().parent.parent
(root/"data/molecules.js").write_text("// Generated by tools/build_molecules.py. Bond length = 1.\nexport const MOLECULES = [\n" +
    ",\n".join(json.dumps(e, separators=(",", ":")) for e in out) + "\n];\n")
from collections import Counter
print(len(out), sorted(Counter(e["n"] for e in out).items())); print("skipped", skipped)
