/**
 * Seed script: populate legal_topics with curated taxonomy of Mexican law.
 *
 * Usage:
 *   npx tsx scripts/seed-topics.ts
 *
 * Idempotent: uses ON CONFLICT (slug) DO UPDATE.
 * No external API keys required.
 */

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("Missing DATABASE_URL");
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  ssl: DATABASE_URL.includes("sslmode=require")
    ? { rejectUnauthorized: false }
    : undefined,
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

interface TopicSeed {
  name: string;
  slug: string;
  description: string;
  practiceArea: string;
  children: { name: string; slug: string; description: string }[];
}

const TAXONOMY: TopicSeed[] = [
  {
    name: "Derecho Penal",
    slug: "derecho-penal",
    description: "Marco normativo que define delitos, penas y procedimientos de justicia penal en Mexico.",
    practiceArea: "penal",
    children: [
      { name: "Tipos Penales", slug: "tipos-penales", description: "Clasificacion y elementos de los delitos tipificados en la legislacion penal." },
      { name: "Penas y Medidas de Seguridad", slug: "penas-medidas", description: "Sanciones penales, alternativas a la prision y medidas de seguridad." },
      { name: "Procedimiento Penal", slug: "procedimiento-penal", description: "Etapas del proceso penal acusatorio: investigacion, intermedia, juicio oral." },
      { name: "Ejecucion de Sentencias", slug: "ejecucion-sentencias", description: "Cumplimiento de penas, beneficios preliberacionales y reinsercion social." },
      { name: "Derechos de la Victima", slug: "derechos-victima", description: "Proteccion, asesoria juridica, reparacion del dano y medidas cautelares para victimas." },
    ],
  },
  {
    name: "Derecho Civil",
    slug: "derecho-civil",
    description: "Regulacion de relaciones entre particulares: personas, bienes, obligaciones y sucesiones.",
    practiceArea: "civil",
    children: [
      { name: "Personas y Familia", slug: "personas-familia", description: "Personalidad juridica, estado civil, capacidad, nombre, domicilio y relaciones familiares." },
      { name: "Bienes y Derechos Reales", slug: "bienes-derechos-reales", description: "Propiedad, posesion, usufructo, servidumbres y derechos reales sobre inmuebles." },
      { name: "Obligaciones y Contratos", slug: "obligaciones-contratos", description: "Fuentes de las obligaciones, tipos de contratos, cumplimiento e incumplimiento." },
      { name: "Sucesiones", slug: "sucesiones", description: "Herencia testamentaria e intestada, legados, albaceas y particion de bienes." },
      { name: "Procedimiento Civil", slug: "procedimiento-civil", description: "Juicios ordinarios, especiales, ejecutivos y recursos en materia civil." },
    ],
  },
  {
    name: "Derecho Constitucional",
    slug: "derecho-constitucional",
    description: "Principios fundamentales del Estado mexicano, derechos humanos y organizacion del poder publico.",
    practiceArea: "constitucional",
    children: [
      { name: "Garantias Individuales", slug: "garantias-individuales", description: "Derechos fundamentales consagrados en la Constitucion: libertad, igualdad, seguridad juridica." },
      { name: "Derechos Humanos", slug: "derechos-humanos", description: "Bloque de constitucionalidad, tratados internacionales y principio pro persona." },
      { name: "Amparo", slug: "amparo", description: "Juicio de amparo directo e indirecto: procedencia, suspension, sentencias." },
      { name: "Division de Poderes", slug: "division-poderes", description: "Estructura y facultades de los poderes Ejecutivo, Legislativo y Judicial." },
      { name: "Federalismo", slug: "federalismo", description: "Distribucion de competencias entre federacion, estados y municipios." },
    ],
  },
  {
    name: "Derecho Laboral",
    slug: "derecho-laboral",
    description: "Regulacion de relaciones obrero-patronales, condiciones de trabajo y justicia laboral.",
    practiceArea: "laboral",
    children: [
      { name: "Relaciones Individuales", slug: "relaciones-individuales", description: "Contrato de trabajo, condiciones laborales, salario, jornada y despido." },
      { name: "Relaciones Colectivas", slug: "relaciones-colectivas", description: "Sindicatos, contrato colectivo, huelga y negociacion colectiva." },
      { name: "Seguridad Social", slug: "seguridad-social", description: "IMSS, ISSSTE, pensiones, incapacidades y prestaciones sociales." },
      { name: "Procedimiento Laboral", slug: "procedimiento-laboral", description: "Proceso ante tribunales laborales: demanda, conciliacion, juicio y ejecucion." },
    ],
  },
  {
    name: "Derecho Fiscal",
    slug: "derecho-fiscal",
    description: "Sistema tributario mexicano: impuestos, obligaciones fiscales y medios de defensa.",
    practiceArea: "fiscal",
    children: [
      { name: "Impuestos Federales", slug: "impuestos-federales", description: "ISR, IVA, IEPS, derechos y aprovechamientos federales." },
      { name: "Impuestos Estatales", slug: "impuestos-estatales", description: "Contribuciones estatales y municipales de Baja California." },
      { name: "Procedimiento Fiscal", slug: "procedimiento-fiscal", description: "Facultades de comprobacion, visitas domiciliarias, determinacion de creditos fiscales." },
      { name: "Defensa Fiscal", slug: "defensa-fiscal", description: "Recursos administrativos, juicio contencioso y amparo en materia fiscal." },
    ],
  },
  {
    name: "Derecho Mercantil",
    slug: "derecho-mercantil",
    description: "Regulacion de actos de comercio, sociedades mercantiles y operaciones comerciales.",
    practiceArea: "mercantil",
    children: [
      { name: "Sociedades Mercantiles", slug: "sociedades-mercantiles", description: "Constitucion, operacion y disolucion de SA, SAPI, SRL y otras formas societarias." },
      { name: "Titulos y Operaciones de Credito", slug: "titulos-credito", description: "Pagares, letras de cambio, cheques y operaciones bancarias." },
      { name: "Procedimiento Mercantil", slug: "procedimiento-mercantil", description: "Juicios ejecutivos mercantiles, ordinarios y especiales de comercio." },
    ],
  },
  {
    name: "Derecho Administrativo",
    slug: "derecho-administrativo",
    description: "Relacion entre la administracion publica y los particulares, regulacion del servicio publico.",
    practiceArea: "administrativo",
    children: [
      { name: "Acto Administrativo", slug: "acto-administrativo", description: "Elementos, validez, nulidad y revocacion de actos de autoridad administrativa." },
      { name: "Responsabilidad Patrimonial", slug: "responsabilidad-patrimonial", description: "Responsabilidad del Estado por actividad irregular y dano a particulares." },
      { name: "Procedimiento Administrativo", slug: "procedimiento-administrativo", description: "Tramites, plazos, notificaciones y recursos ante autoridades administrativas." },
      { name: "Contencioso Administrativo", slug: "contencioso-administrativo", description: "Juicio ante tribunales de justicia administrativa y fiscal." },
    ],
  },
  {
    name: "Derecho Familiar",
    slug: "derecho-familiar",
    description: "Regulacion de las relaciones de familia: matrimonio, filiacion, alimentos y custodia.",
    practiceArea: "familiar",
    children: [
      { name: "Matrimonio y Divorcio", slug: "matrimonio-divorcio", description: "Requisitos, regimenes patrimoniales, causales de divorcio y efectos." },
      { name: "Patria Potestad y Custodia", slug: "patria-potestad", description: "Ejercicio de la patria potestad, guarda y custodia, regimen de visitas." },
      { name: "Alimentos", slug: "alimentos", description: "Obligacion alimentaria, pension alimenticia, procedimiento y aseguramiento." },
      { name: "Adopcion", slug: "adopcion", description: "Requisitos, procedimiento y efectos juridicos de la adopcion." },
    ],
  },
  {
    name: "Derecho Ambiental",
    slug: "derecho-ambiental",
    description: "Proteccion del medio ambiente, recursos naturales y equilibrio ecologico.",
    practiceArea: "ambiental",
    children: [
      { name: "Evaluacion de Impacto Ambiental", slug: "impacto-ambiental", description: "Procedimiento de evaluacion de impacto ambiental para obras y actividades." },
      { name: "Recursos Naturales", slug: "recursos-naturales", description: "Regulacion de aguas, bosques, suelos y biodiversidad." },
      { name: "Responsabilidad Ambiental", slug: "responsabilidad-ambiental", description: "Reparacion de danos ambientales, infracciones y sanciones." },
    ],
  },
  {
    name: "Derecho Electoral",
    slug: "derecho-electoral",
    description: "Organizacion de elecciones, partidos politicos y medios de impugnacion electoral.",
    practiceArea: "electoral",
    children: [
      { name: "Procesos Electorales", slug: "procesos-electorales", description: "Etapas del proceso electoral: preparacion, jornada, resultados y calificacion." },
      { name: "Partidos Politicos", slug: "partidos-politicos", description: "Registro, financiamiento, coaliciones y obligaciones de partidos politicos." },
      { name: "Medios de Impugnacion", slug: "medios-impugnacion", description: "Recursos de revision, apelacion y juicio de inconformidad electoral." },
    ],
  },
  {
    name: "Derecho Agrario",
    slug: "derecho-agrario",
    description: "Regulacion de la propiedad rural, ejidos, comunidades y justicia agraria.",
    practiceArea: "agrario",
    children: [
      { name: "Propiedad Ejidal", slug: "propiedad-ejidal", description: "Regimen juridico del ejido, parcelas, tierras de uso comun y dominio pleno." },
      { name: "Procedimiento Agrario", slug: "procedimiento-agrario", description: "Juicios ante tribunales agrarios, conflictos de limites y sucesion de derechos." },
    ],
  },
];

async function seedTopics() {
  console.log("Seeding legal topics taxonomy...\n");

  let rootCount = 0;
  let childCount = 0;
  let sortOrder = 0;

  for (const area of TAXONOMY) {
    sortOrder++;

    // Upsert root topic (depth=0)
    await prisma.$queryRawUnsafe(
      `INSERT INTO legal_topics (id, name, slug, description, parent_id, practice_area, depth, sort_order, created_at)
       VALUES (gen_random_uuid(), $1, $2, $3, NULL, $4, 0, $5, now())
       ON CONFLICT (slug) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         practice_area = EXCLUDED.practice_area,
         sort_order = EXCLUDED.sort_order`,
      area.name,
      area.slug,
      area.description,
      area.practiceArea,
      sortOrder
    );
    rootCount++;

    // Get the parent ID
    const parentRows = await prisma.$queryRawUnsafe<{ id: string }[]>(
      `SELECT id FROM legal_topics WHERE slug = $1`,
      area.slug
    );
    const parentId = parentRows[0]?.id;
    if (!parentId) {
      console.error(`  Failed to get parent ID for ${area.slug}`);
      continue;
    }

    // Upsert children (depth=1)
    let childSort = 0;
    for (const child of area.children) {
      childSort++;

      await prisma.$queryRawUnsafe(
        `INSERT INTO legal_topics (id, name, slug, description, parent_id, practice_area, depth, sort_order, created_at)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, 1, $6, now())
         ON CONFLICT (slug) DO UPDATE SET
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           parent_id = EXCLUDED.parent_id,
           practice_area = EXCLUDED.practice_area,
           sort_order = EXCLUDED.sort_order`,
        child.name,
        child.slug,
        child.description,
        parentId,
        area.practiceArea,
        childSort
      );
      childCount++;
    }

    console.log(`  ${area.name}: ${area.children.length} subtemas`);
  }

  console.log(`\nDone: ${rootCount} areas + ${childCount} subtemas = ${rootCount + childCount} topics`);

  // Verify
  const count = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
    `SELECT COUNT(*) as count FROM legal_topics`
  );
  console.log(`Verified: ${count[0]?.count} rows in legal_topics`);
}

seedTopics()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
