import type { CSSProperties } from "react";

const badgeBase: CSSProperties = {
  height: 26,
  minWidth: 52,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  border: "1px solid var(--fv-border)",
  borderRadius: 1,
  background: "#ffffff",
  padding: "0 9px",
  fontFamily: "var(--font-inter), sans-serif",
  fontSize: "10px",
  fontWeight: 700,
  letterSpacing: "0.06em",
  lineHeight: 1,
  userSelect: "none",
  boxShadow: "none",
};

export function MirLogo() {
  return (
    <span style={{ ...badgeBase, background: "linear-gradient(160deg, #2A438A 0%, #17B1C7 100%)", color: "#ffffff", gap: 4 }} title="МИР" aria-label="МИР">
      <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="12,2 22,12 12,22 2,12" fill="#ffffff" opacity="0.95" />
        <polygon points="12,6 18,12 12,18 6,12" fill="inherit" opacity="0.35" />
      </svg>
      МИР
    </span>
  );
}

export function VisaLogo() {
  return (
    <span style={{ ...badgeBase, color: "#1A1F71", letterSpacing: "0.08em", fontStyle: "italic" }} title="VISA" aria-label="VISA">
      VISA
    </span>
  );
}

export function MastercardLogo() {
  return (
    <span style={{ ...badgeBase, gap: 2 }} title="Mastercard" aria-label="Mastercard">
      <svg width="28" height="17" viewBox="0 0 32 18" aria-hidden="true">
        <circle cx="12" cy="9" r="8" fill="#EB001B" />
        <circle cx="20" cy="9" r="8" fill="#F79E1B" fillOpacity="0.9" />
        <path d="M16 2.2a8 8 0 0 1 0 13.6A8 8 0 0 1 16 2.2Z" fill="#FF5F00" />
      </svg>
    </span>
  );
}

export function SbpLogo() {
  return (
    <span style={{ ...badgeBase, background: "#1a56d8", color: "#ffffff", gap: 4 }} title="СБП" aria-label="СБП">
      <svg width="12" height="10" viewBox="0 0 24 16" aria-hidden="true">
        <rect x="1" y="1" width="22" height="14" rx="2" fill="#ffffff" opacity="0.25" />
        <path d="M5 11 L9 7 L13 9 L19 4" stroke="#ffffff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="19" cy="4" r="1.7" fill="#ffffff" />
      </svg>
      СБП
    </span>
  );
}

const PAYMENTS = [MirLogo, VisaLogo, MastercardLogo, SbpLogo] as const;

export function PaymentLogos({ size = 1 }: { size?: 1 | 2 }) {
  const style: CSSProperties = { display: "inline-flex", gap: size === 2 ? 8 : 6, alignItems: "center" };
  return (
    <span style={style} aria-label="Способы оплаты">
      {PAYMENTS.map((Logo, i) => (
        <span key={i} style={size === 2 ? { transform: "scale(1.18)", transformOrigin: "center" } : undefined}>
          <Logo />
        </span>
      ))}
    </span>
  );
}
