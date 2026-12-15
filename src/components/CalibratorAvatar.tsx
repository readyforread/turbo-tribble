import type {} from "react";

/** Deterministic procedural avatars per calibrator: unique hue, motif and letters. */
const HUES = [
  { hue: 215, name: "blue" },
  { hue: 262, name: "violet" },
  { hue: 175, name: "teal" },
  { hue: 151, name: "green" },
  { hue: 38, name: "amber" },
  { hue: 348, name: "rose" },
  { hue: 192, name: "cyan" },
  { hue: 22, name: "orange" },
] as const;

const MOTIFS = ["circuit", "hex", "pixels", "diag", "arc", "dots", "radial", "waves", "cross", "zigzag"] as const;

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function lettersFor(handle: string): string {
  const alphanum = handle.replace(/[^A-Za-z0-9]/g, "");
  return (alphanum.slice(0, 2) || handle.slice(0, 2)).toUpperCase();
}

export function CalibratorAvatar({
  slug,
  handle,
  size = 40,
}: {
  slug: string;
  handle: string;
  size?: number;
}) {
  const h = hash(slug);
  const hue = HUES[h % HUES.length].hue;
  const hue2 = (hue + 36) % 360;
  const motif = MOTIFS[h % MOTIFS.length];
  const letters = lettersFor(handle);
  const gid = `av-${slug.replace(/[^a-z0-9]+/gi, "")}`;
  const idSafe = slug.replace(/[^a-z0-9]+/gi, "").toLowerCase();

  const patId = `pat-${idSafe}`;

  return (
    <svg
      viewBox="0 0 40 40"
      width={size}
      height={size}
      style={{ display: "block", borderRadius: "4px", overflow: "hidden" }}
      role="img"
      aria-label={handle}
    >
      <defs>
        <linearGradient id={gid} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={`hsl(${hue} 52% 34%)`} />
          <stop offset="100%" stopColor={`hsl(${hue2} 60% 18%)`} />
        </linearGradient>
        <pattern id={patId} width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill={`hsl(${hue} 90% 86%)`} opacity="0.5" />
        </pattern>
      </defs>
      <rect width="40" height="40" fill={`url(#${gid})`} />
      <rect width="40" height="40" fill={`url(#${patId})`} opacity="0.28" />
      {["circuit", "hex", "dots", "radial", "waves", "cross", "pixels", "diag", "arc", "zigzag"].includes(motif) && null}
      {motif === "circuit" && (
        <g stroke={`hsl(${hue} 95% 86%)`} fill="none" opacity="0.85" strokeWidth="1.2" strokeLinecap="round">
          <path d="M6 30H14L20 18" />
          <circle cx="6" cy="30" r="1.9" fill={`hsl(${hue} 95% 86%)`} stroke="none" />
          <path d="M13 34H26L32 28" />
          <circle cx="13" cy="34" r="1.9" fill={`hsl(${hue} 95% 86%)`} stroke="none" />
          <path d="M30 8V16L20 24" />
          <circle cx="30" cy="8" r="1.9" fill={`hsl(${hue} 95% 86%)`} stroke="none" />
        </g>
      )}
      {motif === "hex" && (
        <g stroke={`hsl(${hue} 95% 86%)`} fill="none" opacity="0.8" strokeWidth="1.1">
          <path d="M20 22 l6 3.5 v7 l-6 3.5 l-6 -3.5 v-7 z" />
          <path d="M11 7 l3.4 2 v4.4 l-3.4 2 l-3.4 -2 v-4.4 z" opacity="0.65" />
          <path d="M30 6 l2.6 1.5 v3.2 l-2.6 1.5 l-2.6 -1.5 v-3.2 z" opacity="0.65" />
        </g>
      )}
      {motif === "pixels" && (
        <g fill={`hsl(${hue} 95% 86%)`} opacity="0.8">
          <rect x="7" y="24" width="5" height="5" />
          <rect x="14" y="29" width="5" height="5" />
          <rect x="21" y="24" width="5" height="5" />
          <rect x="28" y="29" width="5" height="5" />
          <rect x="16" y="7" width="4" height="4" opacity="0.6" />
          <rect x="27" y="9" width="4" height="4" opacity="0.6" />
        </g>
      )}
      {motif === "diag" && (
        <g stroke={`hsl(${hue} 95% 86%)`} opacity="0.55" strokeWidth="2.4" strokeLinecap="round">
          <path d="M-4 36 L28 4" />
          <path d="M2 40 L34 8" opacity="0.7" />
          <path d="M-6 30 L10 -4" opacity="0.7" />
        </g>
      )}
      {motif === "arc" && (
        <g stroke={`hsl(${hue} 95% 86%)`} fill="none" strokeWidth="2.4" strokeLinecap="round">
          <path d="M7 31 A 15 15 0 0 1 33 31" />
          <path d="M13 31 A 9 9 0 0 1 27 31" opacity="0.65" />
        </g>
      )}
      {motif === "dots" && (
        <g fill={`hsl(${hue} 95% 86%)`} opacity="0.8">
          <circle cx="10" cy="10" r="2.2" />
          <circle cx="20" cy="10" r="2.2" opacity="0.55" />
          <circle cx="30" cy="10" r="2.2" />
          <circle cx="15" cy="20" r="2.2" />
          <circle cx="25" cy="20" r="2.2" opacity="0.55" />
          <circle cx="10" cy="30" r="2.2" />
          <circle cx="20" cy="30" r="2.2" opacity="0.55" />
          <circle cx="30" cy="30" r="2.2" />
        </g>
      )}
      {motif === "radial" && (
        <g stroke={`hsl(${hue} 95% 86%)`} fill="none" strokeWidth="1.8">
          <circle cx="20" cy="20" r="4" />
          <circle cx="20" cy="20" r="9" opacity="0.65" strokeDasharray="3 3" />
          <circle cx="20" cy="20" r="14" opacity="0.4" strokeDasharray="2 4" />
        </g>
      )}
      {motif === "waves" && (
        <g stroke={`hsl(${hue} 95% 86%)`} fill="none" strokeWidth="1.8" strokeLinecap="round">
          <path d="M4 26 q6 -7 12 0 t12 0" />
          <path d="M6 16 q6 -7 12 0 t12 0" opacity="0.65" />
          <path d="M8 32 q6 -7 12 0" opacity="0.45" />
        </g>
      )}
      {motif === "cross" && (
        <g stroke={`hsl(${hue} 95% 86%)`} opacity="0.8" strokeWidth="2.4" strokeLinecap="round">
          <path d="M11 27 v6 M8 30 h6" />
          <path d="M29 11 v6 M26 14 h6" opacity="0.65" />
          <path d="M14 12 v4.4 M12.8 14.2 h2.4" opacity="0.45" />
        </g>
      )}
      {motif === "zigzag" && (
        <path
          d="M6 28 L12 20 L18 26 L24 16 L30 22 L34 15"
          stroke={`hsl(${hue} 95% 86%)`}
          fill="none"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      <text
        x="20"
        y="25.5"
        textAnchor="middle"
        fontFamily="var(--font-jetbrains), monospace"
        fontSize="11"
        fontWeight="700"
        letterSpacing="0.5"
        fill="#f8fafc"
        style={{ textShadow: "0 1px 2px rgb(0 0 0 / 45%)" }}
      >
        {letters}
      </text>
    </svg>
  );
}
