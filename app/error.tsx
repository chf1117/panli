"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="wrap sheet pad" style={{ marginTop: 24 }}>
      <h2>这一页没有打开</h2>
      <p className="muted">数据没有读出来。可以再试一次。</p>
      <button type="button" className="text-btn" onClick={() => reset()}>重试</button>
    </main>
  );
}
