import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { prisma } from "@/lib/db";

/**
 * GET /api/cidh — List CIDH cases (paginated, filterable).
 * Supports: ?q=, ?country=, ?caseType=, ?page=, ?limit=
 */
export async function GET(request: NextRequest) {
  const auth = await requireAuth({
    rateLimitKey: "cidh",
    maxRequests: 30,
  });
  if (auth.response) return auth.response;

  const params = request.nextUrl.searchParams;
  const q = params.get("q") || "";
  const country = params.get("country") || "";
  const caseType = params.get("caseType") || "";
  const page = Math.max(1, parseInt(params.get("page") || "1", 10));
  const limit = Math.min(50, Math.max(1, parseInt(params.get("limit") || "20", 10)));
  const offset = (page - 1) * limit;

  try {
    const conditions: string[] = [];
    const values: unknown[] = [];
    let paramIdx = 1;

    if (q.trim()) {
      conditions.push(`c.search_vector @@ websearch_to_tsquery('spanish', $${paramIdx})`);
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

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const orderClause = q.trim()
      ? `ORDER BY ts_rank_cd(c.search_vector, websearch_to_tsquery('spanish', $1)) DESC`
      : `ORDER BY c.decision_date DESC NULLS LAST`;

    // Count
    const countSql = `SELECT count(*)::int AS total FROM cidh_cases c ${whereClause}`;
    const [{ total }] = await prisma.$queryRawUnsafe<[{ total: number }]>(countSql, ...values);

    // Data
    const dataSql = `
      SELECT c.id, c.case_name, c.case_number, c.country,
             c.decision_date, c.case_type, c.summary, c.source_url, c.scraped_at
      FROM cidh_cases c
      ${whereClause}
      ${orderClause}
      LIMIT $${paramIdx} OFFSET $${paramIdx + 1}
    `;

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

    const rows = await prisma.$queryRawUnsafe<RawCidh[]>(dataSql, ...values, limit, offset);

    const items = rows.map((r) => ({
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

    return NextResponse.json({
      items,
      total,
      page,
      pageCount: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("[api/cidh]", error);
    return NextResponse.json({ error: "Error al buscar casos CIDH" }, { status: 500 });
  }
}
