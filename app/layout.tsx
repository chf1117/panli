import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";

const themeScript = `(function(){function sync(){var dark=document.documentElement.classList.contains("dark");document.querySelectorAll("[data-theme-toggle]").forEach(function(b){b.setAttribute("aria-checked",dark?"true":"false");b.setAttribute("aria-label",dark?"切换为浅色":"切换为深色");});}try{var q=new URLSearchParams(location.search).get("theme");if(q==="dark"||q==="light")localStorage.setItem("panli-theme",q);var t=localStorage.getItem("panli-theme");var dark=t==="dark"||(!t&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",dark);}catch(e){}if(!window.__panliTheme){window.__panliTheme=1;document.addEventListener("click",function(e){var b=e.target&&e.target.closest&&e.target.closest("[data-theme-toggle]");if(!b)return;var next=!document.documentElement.classList.contains("dark");document.documentElement.classList.toggle("dark",next);try{localStorage.setItem("panli-theme",next?"dark":"light");}catch(_){}sync();});if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",sync);else sync();}})();`;

export const metadata: Metadata = {
  title: "盘历",
  description: "按北京时间编排的宏观、加密与财报月历。",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection();
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {children}
      </body>
    </html>
  );
}
