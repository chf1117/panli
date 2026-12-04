import { listQuotes, listWatchlist } from "@/lib/db";
import { SiteHeader } from "@/components/site-header";

export default function WatchlistPage() {
  const items = listWatchlist();
  const quotes = new Map(listQuotes().map((quote) => [quote.symbol, quote]));
  return (
    <>
      <SiteHeader current="watchlist" />
      <main className="wrap sheet pad">
        <h2 style={{ marginTop: 0, fontFamily: "var(--serif)", fontSize: 32 }}>自选</h2>
        <p className="muted">
          名单存在数据目录的数据库里。容器重建不会清掉它。OpenAI 未上市，只记事件。SpaceX 用代码 SPCX。MARA 和 Riot 不在名单里。
          收盘价只有采集任务解析成功后才出现。
        </p>
        <div className="stock-list">
          {items.map((item) => {
            const quote = quotes.get(item.symbol);
            return (
              <article key={item.symbol} className="stock">
                <h3>{item.name}</h3>
                <p className="muted" style={{ margin: "4px 0 8px" }}>{item.nameEn} · {item.symbol}</p>
                <dl className="kv">
                  <dt>状态</dt><dd>{item.listing === "private" ? "未上市" : "已上市"}</dd>
                  <dt>股价</dt><dd>{item.trackPrice ? "跟踪" : "不记自家股价"}</dd>
                  <dt>最近收盘</dt>
                  <dd>
                    {!item.trackPrice ? "—" : quote ? `${quote.closeText}（${quote.sessionDate}）` : "尚未记录"}
                  </dd>
                </dl>
                <p className="muted">{item.note}</p>
              </article>
            );
          })}
        </div>
      </main>
    </>
  );
}
