import Link from "next/link";
import { SiteHeader } from "@/components/site-header";

export default function NotFound() {
  return (
    <>
      <SiteHeader current="home" />
      <main className="wrap sheet pad">
        <h2>没有这条记录</h2>
        <p className="muted">它可能还没写入，或者链接写错了。</p>
        <p><Link href="/">返回月历</Link></p>
      </main>
    </>
  );
}
