import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { BTC_MOVE_THRESHOLD, IMPORTANCE_LABEL } from "@/lib/importance";
import { beijingNow, defaultWindow } from "@/lib/time";

export const metadata = { title: "说明 · 盘历" };

export default function GuidePage() {
  const window = defaultWindow(beijingNow());
  return (
    <>
      <SiteHeader current="guide" />
      <main className="wrap stack">
        <section className="sheet pad guide">
          <h2 className="page-title">说明</h2>
          <p className="muted">盘历怎么读：颜色是什么意思、月历显示多久、哪些数字会写进来。</p>
          <p><Link href="/" className="back-btn"><span aria-hidden="true">←</span> 返回月历</Link></p>
        </section>

        <section className="sheet pad section guide">
          <h3>重要性</h3>
          <p className="muted">月历格子里的圆点和事件顶部的小标签，用同一套三档颜色。</p>
          <ul className="legend-list">
            <li><i className="dot dot-red" /><strong>红</strong><span>{IMPORTANCE_LABEL.red}</span></li>
            <li><i className="dot dot-orange" /><strong>橙</strong><span>{IMPORTANCE_LABEL.orange}</span></li>
            <li><i className="dot dot-yellow" /><strong>黄</strong><span>{IMPORTANCE_LABEL.yellow}</span></li>
          </ul>
          <p className="muted">比特币相关事件按事后 1 小时波动衡量，门槛是 {Math.round(BTC_MOVE_THRESHOLD * 100)}%。这是窗口里看到的涨跌，不是事件造成的结论。</p>
          <ul>
            <li>比特币季度期权到期：先标关注（黄）。事后 1 小时波动达到门槛标重大（红）；低于门槛仍是关注，并注明影响有限。</li>
            <li>爆仓、以及大型交易所被盗：只有同时满足「已确认、有可核到来源」和「比特币波动达到门槛」才列入日历，并标重大（红）。有确切时刻的看事件后 1 小时；没有确切时刻的看 UTC 当天。条件没齐不出现在月历上。</li>
          </ul>
          <p className="muted">某条事件事后被改过级别，会记在那条事件的详情页里，原来的级别不抹掉。</p>
        </section>

        <section className="sheet pad section guide">
          <h3>采集标准</h3>
          <ul>
            <li>期权只采集比特币的季度到期，不采集美股期权，也不收每周或普通月度到期。因为对比特币价格的影响往往看起来有限，这类事件先标关注，而不是重要。最大痛点只在有可核对的免费来源时写入；采不到就留空，不编造，也不使用需要付费密钥的接口。</li>
            <li>爆仓：要同时有可核对的爆仓记录，并且比特币 1 小时波动达到 {Math.round(BTC_MOVE_THRESHOLD * 100)}%，才收录并标红。只满足其中一条的不收。目前还没有可用的免费、可核对爆仓来源，因此暂时不采集爆仓事件。</li>
            <li>交易所被盗或同类黑天鹅：只收录已确认、发生在大型中心化交易所（币安、Bitget、Coinbase、OKX、Bybit）的事件。优先用交易所官方公告，其次用已确认的报道（例如 CNBC）。不收传闻。Hackscan、SlowMist 这类免费汇总只用来发现线索，不是入账依据。</li>
            <li>突发事件的价格窗口：有官方给出的确切时刻，就看事件后 1 小时（用 1 分钟 K 线拼成 1 小时，不看 1 分钟本身）；没有确切时刻、影响又是持续的，就按天看。按天的规则统一为：取事件当天的 UTC 日，币安 BTCUSDT 日 K 线从开盘到收盘的涨跌，不另算北京时间的一天。无论哪种窗口，涨跌达到 {Math.round(BTC_MOVE_THRESHOLD * 100)}% 才列入日历并标红，不足 {Math.round(BTC_MOVE_THRESHOLD * 100)}% 不列入。只有日期、没有确切钟点的事件，月历和详情里只写日期，不编钟点；数字旁边写明窗口，例如「当天（UTC）」。</li>
            <li>列入的被盗事件都有一段经过简介，说明发生了什么、什么时候、涉及多少金额、怎样冻结或补偿，只写官方公告或已确认报道里的事实，并在事件里附来源链接。这里的涨跌是窗口里看到的，不是事件造成的结论。</li>
            <li>新的被盗线索由脚本从公开汇总里自动发现：同时有已知媒体（例如 CNBC、路透、CoinDesk）或官方公告的报道，并且窗口涨跌达到 {Math.round(BTC_MOVE_THRESHOLD * 100)}%，才自动列入并标红；自动列入的简介只含汇总站记录的金额、原文摘录和报道链接，脚本不改写。确认不了、或测不到价格的，只留在「更新」页的待核对线索里，不上月历。</li>
            <li>来源一律先用免费的。某个字段采不到，就保持尚未记录。不购买、也不申请 Coinglass 的付费接口密钥。</li>
          </ul>
        </section>

        <section className="sheet pad section guide">
          <h3>默认窗口与数据范围</h3>
          <p>
            默认窗口是当前月往前三个整月、往后六个整月。滑出窗口的历史留在数据目录里，不删除。
            现在的窗口是 {window.startLabel}至{window.endLabel}。
          </p>
          <p>
            共识、隐含概率、最大痛点和价格，只有采集到可核对的记录才写入，否则标为尚未记录。
            不收录 PPI 与 GDP，自选里不包含 MARA 与 Riot。价格是观察值，不写成事件造成的结果。
          </p>
        </section>

        <section className="sheet pad section guide">
          <h3>时间与价格窗口</h3>
          <ul>
            <li>所有时间北京时间在前，美东时间放在括号里。</li>
            <li>纳指和个股看两个窗口：事件后 1 小时，以及当日美股收盘。</li>
            <li>盘后公布的财报不走上面两个窗口，改看次日现金盘开盘到收盘，数字旁边写「次日现金盘（开盘至收盘）」。若次日休市，顺延到随后一个交易日，并写明原因。盘前财报仍用原来的窗口。还没走出这个窗口时，写尚未记录。</li>
            <li>次日现金盘的数字，要等那个交易日收盘之后才能写。北京时间每天 10 点跑财报任务时，次日美股往往还没开盘，所以这个窗口通常由次日现金盘收盘之后的第一次定时任务写入，也就是对应的那个北京日早上 6 点（宏观与收盘任务也会采集价格观察）；若 6 点没写上，当天 10 点的财报任务会再试一次。</li>
            <li>比特币全天交易，只看事件后 1 小时，不记美股收盘。没有确切钟点的突发事件（例如交易所被盗）改看 UTC 当天。</li>
            <li>休市写「休市」，不写 0。没有 +24 小时窗口。</li>
          </ul>
        </section>
        <section className="sheet pad section guide">
          <h3>预期从哪里来</h3>
          <ul>
            <li>CPI、非农、PCE 的共识和公布值：TradingView 经济日历公开接口。发布日和参考月份都对上才写入。共识一般在发布前一两周才出现，更远的月份保持尚未记录。</li>
            <li>CPI 和 PCE 只记年率（CPI 年率、核心 CPI 年率、PCE 年率、核心 PCE 年率）。月率若以前写进过库，仍留在库里，页面上不再显示。来源只有月率、没有年率时，写成尚未记录，不用月率代替。非农和失业率不是月率/年率序列，仍按原指标记录。</li>
            <li>2026 年 10 月 CPI，TradingView 日历和 CNBC 报道都写明劳工统计局没有给出年率（2025 年 10 月因政府停摆缺少对照数据），这一期年率保持尚未记录，不用月率或外界估算代替。</li>
            <li>美联储、日本央行这里记的是利率路径，不和 CPI 那种数据共识放在同一条里。隐含概率取自预测市场合约的买卖中间价，采集到才写入：美联储用 Kalshi，日本央行用 Polymarket。这是预测市场价格，不是 CME FedWatch。</li>
            <li>美联储会议日期以美联储公开日程为准。已经过去的会议，公布值来自美联储声明；若 Kalshi 已结算合约与声明一致，会在公布记录里注明。开放中的会议才有会前隐含概率。</li>
            <li>日本央行没有开放合约的会议保持尚未记录。</li>
            <li>个人收入与支出这条只记 PCE 物价，不收录 GDP，也不把 GDP 数字写进来。</li>
            <li>以前用的金十数据中心接口停在 2025 年 9 月，CME FedWatch 接口返回 401 或 502，已经不再调用。</li>
            <li>非农 2026 年 10 月，TradingView 的共识是 6.5 万人，CNBC 报道里引述的道琼斯调查是 5.9 万人。页面上的预期仍用 TradingView，不覆盖。这不是币安和 TradingView 的分歧，只是交叉核对时看到的差异。</li>
          </ul>
          <h3>公布后的评论，以及方向结论怎么读</h3>
          <ul>
            <li>事件详情「公布记录」里的评论，只摘已经发布、且能核到来源链接的英文原句，说明这次公布后资产价格方面的反应。不译成中文，也不由模型自行编写。对不上原文的不写，页面显示评论尚未记录。</li>
            <li>币安 App 或网页里的财经日历，以及其中的 AI 分析，目前没有找到可调用的公开接口；币安网页在这台机器上会被 AWS WAF 拦住，因此还没有把币安数字或 AI 评论文写进库。</li>
            <li>本轮已公布事件的评论，摘自 CNBC 对应该期数据的报道原句。没有找到对应报道的，页面写评论尚未记录。</li>
            <li>月历右侧当天栏和事件详情页，已经有记录的事件都会写出比特币和美股偏多还是偏空。有来源评论且评论里判断了方向时，用评论（按英文原句里的字眼判断，例如 stocks fell 记为利空，mixed picture 记为涨跌互现；没有单向判断的不写利好或利空）；否则用已经记下的价格观察（比特币看事件后 1 小时，美股看当日现金盘）。首页右侧或详情页若用了价格窗口来标方向，这是该窗口里看到的涨跌，不是事件造成的结论。没有发布、也没有来源评论时，利好或利空写尚未记录。不把「高于预期就是利空」这类规则自行套上去。</li>
          </ul>
        </section>
      </main>
    </>
  );
}
