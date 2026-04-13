import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/db";

// ─── Raw row interfaces for $queryRawUnsafe ─────────────────────────

interface RawTesis {
  id: string;
  registro_digital: string;
  tipo: string;
  epoca: string | null;
  instancia: string | null;
  materia: string[];
  tesis_num: string | null;
  rubro: string;
  source_url: string | null;
  scraped_at: Date;
}

interface RawCidh {
  id: string;
  case_name: string;
  case_number: string | null;
  country: string | null;
  decision_date: Date | null;
  case_type: string | null;
  summary: string | null;
  source_url: string | null;
  scraped_at: Date;
}

interface RawDistinct {
  value: string;
}

// ─── Filter options fetcher ─────────────────────────────────────────

async function fetchFilters() {
  const [tipos, epocas, instancias, materias, countries, caseTypes] =
    await Promise.all([
      prisma.$queryRawUnsafe<RawDistinct[]>(
        `SELECT DISTINCT tipo AS value FROM jurisprudence ORDER BY tipo`
      ),
      prisma.$queryRawUnsafe<RawDistinct[]>(
        `SELECT DISTINCT epoca AS value FROM jurisprudence WHERE epoca IS NOT NULL ORDER BY epoca`
      ),
      prisma.$queryRawUnsafe<RawDistinct[]>(
        `SELECT DISTINCT instancia AS value FROM jurisprudence WHERE instancia IS NOT NULL ORDER BY instancia`
      ),
      prisma.$queryRawUnsafe<RawDistinct[]>(
        `SELECT DISTINCT unnest(materia) AS value FROM jurisprudence ORDER BY value`
      ),
      prisma.$queryRawUnsafe<RawDistinct[]>(
        `SELECT DISTINCT country AS value FROM cidh_cases WHERE country IS NOT NULL ORDER BY country`
      ),
      prisma.$queryRawUnsafe<RawDistinct[]>(
        `SELECT DISTINCT case_type AS value FROM cidh_cases WHERE case_type IS NOT NULL ORDER BY case_type`
      ),
    ]);

  return {
    tesis: {
      tipo: tipos.map((r) => r.value),
      epoca: epocas.map((r) => r.value),
      instancia: instancias.map((r) => r.value),
      materia: materias.map((r) => r.value),
    },
    cidh: {
      country: countries.map((r) => r.value),
      caseType: caseTypes.map((r) => r.value),
    },
  };
}

// ─── Tesis list query ───────────────────────────────────────────────

async function fetchTesis(searchParams: URLSearchParams) {
  const q = searchParams.get("q") || "";
  const tipo = searchParams.get("tipo") || "";
  const materia = searchParams.get("materia") || "";
  const epoca = searchParams.get("epoca") || "";
  const instancia = searchParams.get("instancia") || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(
    50,
    Math.max(1, parseInt(searchParams.get("limit") || "20", 10))
  );
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const values: unknown[] = [];
  let paramIdx = 1;

  if (q.trim()) {
    conditions.push(
      `j.search_vector @@ websearch_to_tsquery('spanish', $${paramIdx})`
    );
    values.push(q.trim());
    paramIdx++;
  }

  if (tipo) {
    conditions.push(`j.tipo = $${paramIdx}`);
    values.push(tipo);
    paramIdx++;
  }

  if (materia) {
    conditions.push(`$${paramIdx} = ANY(j.materia)`);
    values.push(materia);
    paramIdx++;
  }

  if (epoca) {
    conditions.push(`j.epoca = $${paramIdx}`);
    values.push(epoca);
    paramIdx++;
  }

  if (instancia) {
    conditions.push(`j.instancia = $${paramIdx}`);
    values.push(instancia);
    paramIdx++;
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const orderClause = q.trim()
    ? `ORDER BY ts_rank_cd(j.search_vector, websearch_to_tsquery('spanish', $1)) DESC`
    : `ORDER BY CASE WHEN j.tipo = 'Jurisprudencia' THEN 0 ELSE 1 END, j.scraped_at DESC`;

  // Count
  const countSql = `SELECT count(*)::int AS total FROM jurisprudence j ${whereClause}`;
  const [{ total }] = await prisma.$queryRawUnsafe<[{ total: number }]>(
    countSql,
    ...values
  );

  // Data
  const dataSql = `
    SELECT j.id, j.registro_digital, j.tipo, j.epoca, j.instancia,
           j.materia, j.tesis_num, j.rubro, j.source_url, j.scraped_at
    FROM jurisprudence j
    ${whereClause}
    ${orderClause}
    LIMIT $${paramIdx} OFFSET $${paramIdx + 1}
  `;

  const rows = await prisma.$queryRawUnsafe<RawTesis[]>(
    dataSql,
    ...values,
    limit,
    offset
  );

  const tesis = rows.map((r) => ({
    id: r.id,
    registroDigital: r.registro_digital,
    tipo: r.tipo,
    epoca: r.epoca,
    instancia: r.instancia,
    materia: r.materia,
    tesisNum: r.tesis_num,
    rubro: r.rubro,
    sourceUrl: r.source_url,
    scrapedAt: r.scraped_at.toISOString(),
  }));

  return {
    tesis,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
}

// ─── CIDH list query ────────────────────────────────────────────────

async function fetchCidh(searchParams: URLSearchParams) {
  const q = searchParams.get("q") || "";
  const country = searchParams.get("country") || "";
  const caseType = searchParams.get("caseType") || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(
    50,
    Math.max(1, parseInt(searchParams.get("limit") || "20", 10))
  );
  const offset = (page - 1) * limit;

  const conditions: string[] = [];
  const values: unknown[] = [];
  let paramIdx = 1;

  if (q.trim()) {
    conditions.push(
      `c.search_vector @@ websearch_to_tsquery('spanish', $${paramIdx})`
    );
    values.push(q.trim());
    paramIdx++;
  }

  if (country) {
    conditions.push(`c.country = $${paramIdx}`);
    values.push(country);
    paramIdx++;
  }

  if (caseType) {
    conditions.push(`c.case_type = $${paramIdx}`);
    values.push(caseType);
    paramIdx++;
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const orderClause = q.trim()
    ? `ORDER BY ts_rank_cd(c.search_vector, websearch_to_tsquery('spanish', $1)) DESC`
    : `ORDER BY c.decision_date DESC NULLS LAST`;

  // Count
  const countSql = `SELECT count(*)::int AS total FROM cidh_cases c ${whereClause}`;
  const [{ total }] = await prisma.$queryRawUnsafe<[{ total: number }]>(
    countSql,
    ...values
  );

  // Data
  const dataSql = `
    SELECT c.id, c.case_name, c.case_number, c.country,
           c.decision_date, c.case_type, c.summary, c.source_url, c.scraped_at
    FROM cidh_cases c
    ${whereClause}
    ${orderClause}
    LIMIT $${paramIdx} OFFSET $${paramIdx + 1}
  `;

  const rows = await prisma.$queryRawUnsafe<RawCidh[]>(
    dataSql,
    ...values,
    limit,
    offset
  );

  const cases = rows.map((r) => ({
    id: r.id,
    caseName: r.case_name,
    caseNumber: r.case_number,
    country: r.country,
    decisionDate: r.decision_date?.toISOString() || null,
    caseType: r.case_type,
    summary: r.summary,
    sourceUrl: r.source_url,
    scrapedAt: r.scraped_at.toISOString(),
  }));

  return {
    cases,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
}

// ─── GET handler ────────────────────────────────────────────────────

/**
 * GET /api/jurisprudencia — Unified jurisprudence endpoint.
 *
 * Query params:
 *   action=filters  → return distinct filter option values
 *   tab=tesis|cidh  → list tesis or CIDH cases (default: tesis)
 *   q, tipo, materia, epoca, instancia (tesis filters)
 *   q, country, caseType (CIDH filters)
 *   page (default 1), limit (default 20, max 50)
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth({
    rateLimitKey: "jurisprudencia",
    maxRequests: 60,
    requireSubscription: false,
  });
  if (auth.response) return auth.response;

  const searchParams = request.nextUrl.searchParams;

  try {
    // ── Filter options mode ───────────────────────────────────────
    if (searchParams.get("action") === "filters") {
      const filters = await fetchFilters();

      return NextResponse.json(filters, {
        headers: {
          "Cache-Control":
            "private, s-maxage=120, stale-while-revalidate=600",
        },
      });
    }

    // ── List mode ─────────────────────────────────────────────────
    const tab = searchParams.get("tab") || "tesis";

    if (tab !== "tesis" && tab !== "cidh") {
      return NextResponse.json(
        { error: "Valor de 'tab' no valido. Usa 'tesis' o 'cidh'." },
        { status: 400 }
      );
    }

    const data =
      tab === "cidh"
        ? await fetchCidh(searchParams)
        : await fetchTesis(searchParams);

    return NextResponse.json(data, {
      headers: {
        "Cache-Control":
          "private, s-maxage=120, stale-while-revalidate=600",
      },
    });
  } catch (error) {
    console.error("[api/jurisprudencia]", error);
    return NextResponse.json(
      { error: "Error al buscar jurisprudencia" },
      { status: 500 }
    );
  }
}
