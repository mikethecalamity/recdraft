import { ImageResponse } from "next/og";

export const alt = "RecDraft: Live draft boards for rec leagues";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The link preview for RecDraft's own pages (league and season pages use their logo instead) */
export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "80px",
        background: "#0a0a0a",
        color: "#ffffff",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", fontSize: 120, fontWeight: 800, letterSpacing: -4 }}>
        Rec<span style={{ color: "#34d399" }}>Draft</span>
      </div>
      <div style={{ fontSize: 48, color: "#d4d4d4", marginTop: 24 }}>Live draft boards for rec leagues</div>
      <div style={{ display: "flex", gap: 16, marginTop: 56 }}>
        {["Snake drafts", "Captain links", "Package deals", "Mock drafts"].map((t) => (
          <div key={t} style={{ fontSize: 30, padding: "10px 24px", borderRadius: 999, border: "2px solid #059669", color: "#6ee7b7" }}>
            {t}
          </div>
        ))}
      </div>
    </div>,
    size,
  );
}
