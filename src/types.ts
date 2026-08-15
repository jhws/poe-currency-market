export interface ExchangeMarket {
  league: string;
  market_id: string;
  market_pair: [string, string];
  volume_traded: Record<string, number>;
  lowest_stock: Record<string, number>;
  highest_stock: Record<string, number>;
  lowest_ratio: Record<string, number>;
  highest_ratio: Record<string, number>;
}

export interface ExchangeSnapshot {
  next_change_id: number;
  markets: ExchangeMarket[];
}

// A directed conversion edge: 1 unit of `from` yields `rate` units of `to`,
// backed by the best observed listing in the sampled window.
export interface RateEdge {
  from: string;
  to: string;
  rate: number;
  volume: number;
  observedInHours: number;
}

export interface NameMap {
  // internal item path (e.g. "Metadata/Items/Currency/CurrencyRerollRare") -> friendly name
  [internalId: string]: string;
}
