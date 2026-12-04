export const IMPORTANCE_LABEL = {
  red: "重大",
  orange: "重要",
  yellow: "关注",
} as const;

export type Importance = keyof typeof IMPORTANCE_LABEL;

/** 比特币季度期权、爆仓和大型交易所被盗共用的 1 小时波动门槛。 */
export const BTC_MOVE_THRESHOLD = 0.03;

export function importanceLabel(importance: Importance): string {
  return IMPORTANCE_LABEL[importance];
}

export function importanceAfterBtcMove(input: {
  kind: "liquidation" | "quarterly_expiry";
  absMove1h: number | null;
  hasVerifiedLiquidation: boolean;
}): { importance: Importance; note: string } {
  const threshold = "门槛 3%";
  if (input.kind === "liquidation") {
    if (input.absMove1h == null || !input.hasVerifiedLiquidation) {
      return {
        importance: "yellow",
        note: `爆仓要同时有可核对的爆仓记录，并且比特币 1 小时波动达到 ${threshold}，才列入日历并标红。条件没齐，不收录。`,
      };
    }
    if (input.absMove1h >= BTC_MOVE_THRESHOLD) {
      return {
        importance: "red",
        note: `有可核对的爆仓记录，且比特币 1 小时波动达到 ${threshold}，列入日历并标为重大。`,
      };
    }
    return {
      importance: "yellow",
      note: `有爆仓记录，但比特币 1 小时波动低于 ${threshold}，不收录。`,
    };
  }
  if (input.absMove1h == null) {
    return {
      importance: "yellow",
      note: `比特币季度期权到期先标关注。事后 1 小时波动还没记下来，所以不标红，也不写成影响有限。${threshold}。`,
    };
  }
  if (input.absMove1h >= BTC_MOVE_THRESHOLD) {
    return {
      importance: "red",
      note: `到期前后 1 小时波动达到 ${threshold}，标为重大。`,
    };
  }
  return {
    importance: "yellow",
    note: `到期前后 1 小时波动低于${threshold}，影响有限，不标红。`,
  };
}
