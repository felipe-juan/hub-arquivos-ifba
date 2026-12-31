#!/usr/bin/env python3
"""Worker <-> Offline Assistant parity guardrail.

Compares hub-arquivos-ifba (apps/assistente/) against the sibling Cloudflare
Worker repository (../hub-assistente-ifba/) when present locally. Gracefully
skips in single-repo CI environments where ../hub-assistente-ifba is absent.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKER_ROOT = ROOT.parent / "hub-assistente-ifba"

TEST_VECTORS = [
    "tranacamento de diciplina",
    "matricual 2027.1",
    "cauculo com crecencio",
    "caledario 2027",
    "fluxogama bsi",
    "estajio 60%",
    "atestdo 2ª chamada",
    "protcolo auxilo",
    "bandejao refeitorio",
    "busu ifba",
    "wi-fi eduroam",
    "q aulas hj e amnha sab?",
    "qnt falta pra [assar?",
    "prereq de redes ii",
    "profa de banco de dados",
    "zap do capne",
    "okay",
]


def main() -> int:
    if not (WORKER_ROOT / "src" / "index.js").is_file():
        print("Paridade Worker ↔ Offline: ignorada (repositório irmão ../hub-assistente-ifba ausente neste ambiente).")
        return 0

    errors: list[str] = []

    # 1. Exact data file parity
    data_pairs = [
        ("apps/assistente/offline-data.json", "src/data/offline-data.json"),
        ("apps/assistente/offline-academic.json", "src/data/offline-academic.json"),
        ("documents/manifest-summary.json", "src/data/manifest-summary.json"),
    ]
    for front_rel, worker_rel in data_pairs:
        f_path = ROOT / front_rel
        w_path = WORKER_ROOT / worker_rel
        if not f_path.is_file() or not w_path.is_file():
            errors.append(f"Arquivo ausente na paridade: {front_rel} vs {worker_rel}")
            continue
        if f_path.read_text(encoding="utf-8") != w_path.read_text(encoding="utf-8"):
            errors.append(f"Divergência de dados entre {front_rel} e ../hub-assistente-ifba/{worker_rel}")

    # 2. Functional parity of normalizeQuery + greeting handling via Node
    node_script = r"""
const fs = require('node:fs');
const vm = require('node:vm');
const core = require(process.argv[1]);
const workerSrc = fs.readFileSync(process.argv[2], 'utf8');
const normMatch = workerSrc.match(/const norm = \(s = ''\) =>[\s\S]*?\.trim\(\);/);
const greetMatch = workerSrc.match(/function isGreetingQuery\(qNorm\) \{[\s\S]*?\}/);
if (!normMatch || !greetMatch) {
  console.error('Could not extract norm() or isGreetingQuery() from Worker src/index.js');
  process.exit(2);
}
const ctx = {};
vm.runInNewContext(normMatch[0] + '\n' + greetMatch[0] + '\nthis.norm = norm; this.isGreetingQuery = isGreetingQuery;', ctx);
const vectors = JSON.parse(process.argv[3]);
const diffs = [];
for (const v of vectors) {
  const a = core.normalizeQuery(v);
  const b = ctx.norm(v);
  if (a !== b) diffs.push({ v, offline: a, worker: b });
}
const appSrc = fs.readFileSync(process.argv[4], 'utf8');
const localGreetMatch = appSrc.match(/function isLocalGreetingQuery\(query = ''\) \{[\s\S]*?\}/);
if (!localGreetMatch) {
  console.error('Could not extract isLocalGreetingQuery() from apps/assistente/app.js');
  process.exit(2);
}
const ctx2 = {};
vm.runInNewContext(localGreetMatch[0] + '\nthis.isLocalGreetingQuery = isLocalGreetingQuery;', ctx2);
for (const g of ['oi', 'ola', 'ok', 'okay', 'obrigado', 'valeu', 'calendario']) {
  const a = ctx2.isLocalGreetingQuery(g);
  const b = ctx.isGreetingQuery(g);
  if (a !== b) diffs.push({ greeting: g, offline: a, worker: b });
}
console.log(JSON.stringify(diffs));
"""
    proc = subprocess.run(
        [
            "node",
            "-e",
            node_script,
            str(ROOT / "apps/assistente/assistant-core.js"),
            str(WORKER_ROOT / "src/index.js"),
            json.dumps(TEST_VECTORS),
            str(ROOT / "apps/assistente/app.js"),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        errors.append(f"Falha ao executar checagem de paridade Node: {proc.stderr.strip()}")
    else:
        diffs = json.loads(proc.stdout.strip() or "[]")
        for d in diffs:
            errors.append(f"Divergência Worker ↔ Offline: {d}")

    if errors:
        print(f"Paridade Worker ↔ Offline falhou com {len(errors)} divergência(s):", file=sys.stderr)
        for err in errors:
            print(f"- {err}", file=sys.stderr)
        return 1

    print(f"Paridade Worker ↔ Offline: OK ({len(data_pairs)} bases JSON + {len(TEST_VECTORS)} vetores de normalização + saudações idênticos).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
