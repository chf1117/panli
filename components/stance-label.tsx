import type { StanceKind } from "@/lib/display";

/** 利好后跟绿色上涨箭头，利空后跟红色下跌箭头。涨跌互现、尚未记录等不加箭头。 */
export function StanceLabel({
  kind,
  label,
  className,
}: {
  kind: StanceKind;
  label: string;
  className?: string;
}) {
  const dir = kind === "bull" ? "up" : kind === "bear" ? "down" : null;
  return (
    <span className={className}>
      {label}
      {dir ? (
        <svg
          className={`stance-arrow stance-arrow-${dir}`}
          viewBox="0 0 12 12"
          aria-hidden="true"
          focusable="false"
        >
          {dir === "up" ? (
            <path d="M6 1.2 11.3 7.2H8.15V10.8H3.85V7.2H.7Z" />
          ) : (
            <path d="M6 10.8.7 4.8H3.85V1.2H8.15V4.8H11.3Z" />
          )}
        </svg>
      ) : null}
    </span>
  );
}

export function stanceCardClass(kind: StanceKind): string {
  if (kind === "bull") return " stance-card-bull";
  if (kind === "bear") return " stance-card-bear";
  return "";
}
