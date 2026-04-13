"""
Batch script: generate summaries and knowledge paths for articles using GPT-4o-mini.

Usage (on server with scraper-env):
  source /tmp/scraper-env/bin/activate
  DATABASE_URL="postgresql://..." OPENAI_API_KEY="sk-..." \
    python3 generate-summaries.py [--limit 500] [--dry-run]

Dependencies: psycopg (already in scraper-env), httpx or urllib (stdlib fallback).
"""

import argparse
import json
import os
import sys
import time
import urllib.request

DATABASE_URL = os.environ.get("DATABASE_URL")
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY")

if not DATABASE_URL:
    print("Missing DATABASE_URL", file=sys.stderr)
    sys.exit(1)
if not OPENAI_API_KEY:
    print("Missing OPENAI_API_KEY", file=sys.stderr)
    sys.exit(1)

SYSTEM_PROMPT = """Eres un experto en derecho mexicano. Tu tarea es analizar articulos de ley y generar contenido educativo para abogados y no-abogados.

Responde SIEMPRE en JSON valido con esta estructura exacta:
{
  "summary": "Explicacion en lenguaje simple (3-4 oraciones). No parafrasees, explica PARA QUE sirve el articulo.",
  "coreConcept": "Concepto legal central que regula el articulo (1-2 parrafos educativos).",
  "legalRequirements": [
    { "element": "Nombre del requisito", "explanation": "Explicacion breve" }
  ]
}

Reglas:
- El summary debe ser comprensible por alguien sin formacion legal
- El coreConcept es educativo, no tecnico
- Los legalRequirements son los elementos que deben existir para que la regla aplique
- Si el articulo no establece requisitos concretos (ej. es un articulo transitorio), devuelve legalRequirements como array vacio
- Todo en espanol"""

DELAY_MS = 500


def call_openai(content: str) -> dict:
    """Call OpenAI API using stdlib urllib (no extra deps needed)."""
    body = json.dumps({
        "model": "gpt-4o-mini",
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": f"Analiza el siguiente articulo de ley mexicana:\n\n{content[:4000]}"},
        ],
        "temperature": 0.3,
        "response_format": {"type": "json_object"},
    }).encode()

    req = urllib.request.Request(
        "https://api.openai.com/v1/chat/completions",
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {OPENAI_API_KEY}",
        },
    )

    with urllib.request.urlopen(req, timeout=60) as resp:
        data = json.loads(resp.read())

    raw = data["choices"][0]["message"]["content"]
    return json.loads(raw)


def main():
    parser = argparse.ArgumentParser(description="Generate article summaries via GPT-4o-mini")
    parser.add_argument("--limit", type=int, default=50, help="Max articles to process (default 50)")
    parser.add_argument("--dry-run", action="store_true", help="Show what would be processed without calling API")
    args = parser.parse_args()

    import psycopg
    from psycopg.rows import dict_row

    conn = psycopg.connect(DATABASE_URL, row_factory=dict_row)

    print(f"Fetching up to {args.limit} articles without summary...")

    with conn.cursor() as cur:
        cur.execute(
            "SELECT id, article_num, code_id, content FROM articles "
            "WHERE summary IS NULL ORDER BY code_id ASC LIMIT %s",
            (args.limit,),
        )
        articles = cur.fetchall()

    print(f"Found {len(articles)} articles to process.")
    if not articles:
        print("Nothing to do.")
        return

    # Count total remaining
    with conn.cursor() as cur:
        cur.execute("SELECT COUNT(*) AS c FROM articles WHERE summary IS NULL")
        total_null = cur.fetchone()["c"]
    print(f"Total articles with NULL summary: {total_null}")

    success = 0
    errors = 0

    for i, art in enumerate(articles):
        label = f"Art. {art['article_num']} ({art['code_id']})"
        try:
            if args.dry_run:
                print(f"[DRY RUN] Would process: {label}")
                continue

            generated = call_openai(art["content"])

            knowledge_path = json.dumps({
                "coreConcept": generated.get("coreConcept", ""),
                "legalRequirements": generated.get("legalRequirements", []),
                "caseInterpretations": [],
                "jurisprudentialMeaning": None,
            })

            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE articles SET summary = %s, knowledge_path = %s::jsonb WHERE id = %s",
                    (generated["summary"], knowledge_path, art["id"]),
                )
            conn.commit()

            success += 1
            print(f"[{i+1}/{len(articles)}] [OK] {label}")

            time.sleep(DELAY_MS / 1000)

        except Exception as e:
            errors += 1
            print(f"[{i+1}/{len(articles)}] [ERR] {label}: {e}", file=sys.stderr)
            conn.rollback()

    print(f"\nDone. Success: {success}, Errors: {errors}, Remaining: {total_null - success}")
    conn.close()


if __name__ == "__main__":
    main()
