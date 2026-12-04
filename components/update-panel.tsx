"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const JOBS = [
  { id: "macro", label: "宏观与收盘" },
  { id: "earnings", label: "盘后财报" },
  { id: "all", label: "全部跑一遍" },
] as const;

export function UpdatePanel({ requiresToken }: { requiresToken: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [log, setLog] = useState<string | null>(null);

  async function run(job: string) {
    setPending(job);
    setMessage(null);
    setLog(null);
    try {
      const response = await fetch("/api/update", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { "x-update-token": token } : {}),
        },
        body: JSON.stringify({ job }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; log?: string };
      if (!response.ok || !data.ok) {
        setMessage(data.error || "这次更新没有完成。");
      } else {
        setMessage("这次更新跑完了。下面是记录。");
      }
      setLog(data.log ?? null);
      router.refresh();
    } catch {
      setMessage("页面没有连上更新接口。");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="stack">
      {requiresToken ? (
        <label className="muted">
          更新口令
          <input value={token} onChange={(event) => setToken(event.target.value)} style={{ display: "block", marginTop: 6, minHeight: 44, width: "min(320px, 100%)", padding: "0 10px" }} />
        </label>
      ) : null}
      <div className="actions">
        {JOBS.map((job) => (
          <button key={job.id} type="button" disabled={pending !== null} onClick={() => run(job.id)}>
            {pending === job.id ? "正在更新…" : job.label}
          </button>
        ))}
      </div>
      {pending ? <p className="muted">正在向公开页面和行情接口取数。取不到的字段会继续留空。</p> : null}
      {message ? <p>{message}</p> : null}
      {log ? <pre className="muted" style={{ whiteSpace: "pre-wrap", margin: 0 }}>{log}</pre> : null}
    </div>
  );
}
