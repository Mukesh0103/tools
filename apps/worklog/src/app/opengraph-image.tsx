import { ImageResponse } from "next/og";

export const alt =
  "Worklog — Standup, sorted. Log one line per task, or let GitHub and Jira do it.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Dark Glacier tokens from globals.css. Satori has no backdrop blur, so panels are a shade more opaque.
const c = {
  background: "#070b14",
  surface: "rgba(255,255,255,0.06)",
  foreground: "#eaf2ff",
  muted: "#8395b1",
  subtle: "#a9b8d0",
  border: "rgba(255,255,255,0.11)",
  primary: "#7dd3fc",
  blocker: "#f49aae",
  blockerSoft: "rgba(244,154,174,0.14)",
  blockerBorder: "rgba(244,154,174,0.38)",
  prMerged: "#c4b5fd",
  logoBg: "#7dd3fc",
  logoLine: "#04121f",
  glowA: "rgba(56,189,248,0.30)",
  glowB: "rgba(99,102,241,0.26)",
  glowC: "rgba(34,211,238,0.16)",
};

// The same copy and sample day as the login page.
// Two words with a gap: Satori trims the trailing space of a text node beside a styled span.
const HEADLINE = ["Standup,", "sorted."] as const;
const SUBLINE = "Log one line per task, or let GitHub and Jira do it.";
const LOG: { time: string; text: string; status?: string; blocker?: boolean }[] = [
  { time: "10:20", text: "Sprint planning" },
  { time: "13:05", status: "Merged", text: "- PAYM-7 - Add Okta SSO #128" },
  { time: "14:40", text: "Moved PAYM-9 to Done: Retry payouts" },
  { time: "15:32", text: "Waiting on DB creds", blocker: true },
];
const STANDUP = [
  {
    heading: "Today",
    items: [
      "Sprint planning",
      "Merged - PAYM-7 - Add Okta SSO #128",
      "Moved PAYM-9 to Done: Retry payouts",
    ],
  },
  { heading: "Blockers", items: ["Waiting on DB creds"] },
];

// Satori needs TTF/OTF, so fetch a subset from Google Fonts. On failure the image falls back
// to next/og's bundled font instead of failing the build.
async function loadFont(family: string, weight: 400 | 600 | 700, text: string) {
  try {
    const params = new URLSearchParams({ family: `${family}:wght@${weight}`, text });
    const css = await (await fetch(`https://fonts.googleapis.com/css2?${params}`)).text();
    const src = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    if (!src) return null;
    const res = await fetch(src);
    if (!res.ok) return null;
    return { name: family, data: await res.arrayBuffer(), weight, style: "normal" as const };
  } catch {
    return null;
  }
}

function LogoMark({ size }: { size: number }) {
  const line = { height: 3, borderRadius: 1.5 };
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 5,
        width: size,
        height: size,
        padding: `0 ${size / 4}px`,
        borderRadius: size / 4,
        background: c.logoBg,
        boxShadow: `0 0 0 1px rgba(125,211,252,0.4), 0 10px 30px -6px rgba(56,189,248,0.6)`,
      }}
    >
      <div style={{ ...line, background: c.logoLine }} />
      <div style={{ ...line, width: size / 3, background: c.logoLine, opacity: 0.55 }} />
      <div style={{ ...line, width: (size * 5) / 12, background: c.logoLine }} />
    </div>
  );
}

const card = {
  display: "flex",
  flexDirection: "column" as const,
  flex: 1,
  gap: 6,
  padding: "22px 26px",
  borderRadius: 18,
  border: `1px solid ${c.border}`,
  background: c.surface,
  fontSize: 21,
  lineHeight: 1.45,
};

export default async function OpengraphImage() {
  const displayText = ["Worklog", ...HEADLINE].join(" ");
  const sansText = [SUBLINE, ...STANDUP.flatMap((s) => [s.heading, ...s.items]), " –→"].join("");
  const monoText = [...LOG.flatMap((l) => [l.time, l.status ?? "", l.text]), " !blocker"].join("");
  const fonts = (
    await Promise.all([
      loadFont("Space Grotesk", 700, displayText),
      loadFont("Inter", 400, sansText),
      loadFont("Inter", 600, sansText),
      loadFont("JetBrains Mono", 400, monoText),
    ])
  ).filter((font) => font !== null);

  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        width: "100%",
        height: "100%",
        padding: "60px 72px 64px",
        backgroundColor: c.background,
        backgroundImage: [
          `radial-gradient(circle at 8% -10%, ${c.glowA}, transparent 45%)`,
          `radial-gradient(circle at 95% 5%, ${c.glowB}, transparent 40%)`,
          `radial-gradient(circle at 55% 115%, ${c.glowC}, transparent 45%)`,
        ].join(", "),
        color: c.foreground,
        fontFamily: "Inter",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <LogoMark size={40} />
        <span
          style={{
            fontFamily: "Space Grotesk",
            fontSize: 28,
            fontWeight: 700,
            letterSpacing: -0.6,
          }}
        >
          Worklog
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <span
          style={{
            display: "flex",
            gap: 22,
            fontFamily: "Space Grotesk",
            fontSize: 80,
            fontWeight: 700,
            lineHeight: 1.05,
            letterSpacing: -3,
          }}
        >
          {HEADLINE[0]}
          <span style={{ color: c.primary }}>{HEADLINE[1]}</span>
        </span>
        <span style={{ fontSize: 30, lineHeight: 1.3, color: c.subtle }}>{SUBLINE}</span>
      </div>

      <div style={{ display: "flex", alignItems: "stretch", gap: 24 }}>
        <div
          style={{
            ...card,
            flex: 1.2,
            justifyContent: "center",
            fontFamily: "JetBrains Mono",
            fontSize: 18,
            whiteSpace: "nowrap",
            color: c.subtle,
          }}
        >
          {LOG.map((entry) => (
            <div key={entry.time} style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <span style={{ color: c.muted }}>{entry.time}</span>
              <span style={{ display: "flex", gap: 10 }}>
                {entry.status ? <span style={{ color: c.prMerged }}>{entry.status}</span> : null}
                <span>{entry.text}</span>
              </span>
              {entry.blocker ? (
                <span
                  style={{
                    padding: "0 8px",
                    borderRadius: 999,
                    border: `1px solid ${c.blockerBorder}`,
                    background: c.blockerSoft,
                    color: c.blocker,
                  }}
                >
                  !blocker
                </span>
              ) : null}
            </div>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", fontSize: 34, color: c.primary }}>
          →
        </div>

        <div style={{ ...card, gap: 2, fontSize: 18, color: c.subtle }}>
          {STANDUP.map((section) => (
            <div key={section.heading} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontWeight: 600, color: c.foreground }}>{section.heading}</span>
              {section.items.map((item) => (
                <span key={item}>– {item}</span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>,
    { ...size, fonts: fonts.length ? fonts : undefined },
  );
}
