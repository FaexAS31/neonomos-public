import { ImageResponse } from "next/og";

export const runtime = "edge";

export const alt = "Neonomos — Navegación Normativa Versionada";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OGImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)",
          color: "white",
          fontFamily: "Inter, system-ui, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
            marginBottom: "24px",
          }}
        >
          <svg
            width="48"
            height="48"
            viewBox="0 0 24 24"
            fill="none"
            stroke="white"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m8 3 4 8 5-5 5 15H2L8 3z" />
          </svg>
          <span style={{ fontSize: 48, fontWeight: 700 }}>Neonomos</span>
        </div>
        <p
          style={{
            fontSize: 28,
            fontWeight: 400,
            opacity: 0.85,
            maxWidth: 700,
            textAlign: "center",
            lineHeight: 1.4,
          }}
        >
          Navegación Normativa Versionada para Baja California
        </p>
        <div
          style={{
            display: "flex",
            gap: "24px",
            marginTop: "32px",
            fontSize: 18,
            opacity: 0.7,
          }}
        >
          <span>481 Leyes</span>
          <span>|</span>
          <span>Búsqueda Semántica</span>
          <span>|</span>
          <span>Grafo Normativo</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
