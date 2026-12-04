import Link from "next/link";
import { ThemeToggle } from "./theme-toggle";

export function SiteHeader({ current }: { current: "home" | "watchlist" | "updates" | "guide" }) {
  return (
    <header className="wrap top">
      <Link href="/" className="brand">
        <span className="seal" aria-hidden="true">
          <svg className="brand-mark" viewBox="0 0 48 48">
            <rect x="14" y="2.5" width="5.5" height="10" rx="2.75" fill="currentColor" />
            <rect x="28.5" y="2.5" width="5.5" height="10" rx="2.75" fill="currentColor" />
            <rect x="6" y="8" width="36" height="36" rx="8" fill="currentColor" />
            <g fill="var(--accent)">
              <rect x="12" y="22.5" width="6.5" height="6.5" rx="1.5" />
              <rect x="20.75" y="22.5" width="6.5" height="6.5" rx="1.5" />
              <rect x="29.5" y="22.5" width="6.5" height="6.5" rx="1.5" />
              <rect x="12" y="32" width="6.5" height="6.5" rx="1.5" />
              <rect x="29.5" y="32" width="6.5" height="6.5" rx="1.5" />
            </g>
          </svg>
        </span>
        <span>
          <h1>盘历</h1>
          <p>宏观、加密和财报，都排进同一本月历。</p>
        </span>
      </Link>
      <nav className="nav">
        <Link href="/" aria-current={current === "home" ? "page" : undefined}>首页</Link>
        <Link href="/watchlist" aria-current={current === "watchlist" ? "page" : undefined}>自选</Link>
        <Link href="/updates" aria-current={current === "updates" ? "page" : undefined}>更新</Link>
        <Link href="/guide" aria-current={current === "guide" ? "page" : undefined}>说明</Link>
        <ThemeToggle />
      </nav>
    </header>
  );
}
