export type SymbolCode = 'XAUUSD' | 'XAUUSDm' | 'XAGUSD' | 'EURUSD';

export type Timeframe = '1m' | '5m' | '15m' | '1H' | '4H' | '1D';

export type DataFeedMode = 'demo' | 'live_spot' | 'live_verified';

export type ConnectionState = 'LIVE' | 'DEMO' | 'NOT_CONFIGURED' | 'ERROR';

export interface SymbolSpec {
  code: SymbolCode;
  name: string;
  shortName: string;
  brokerSymbolHint: string;
  category: 'Gold' | 'Silver' | 'Forex';
  contractSize: number; // oz per lot or units per lot
  digits: number;
  pipSize: number;
  defaultSpread: number;
  minLot: number;
  lotStep: number;
  maxLot: number;
  basePrice: number;
  volatility: number;
  description: string;
}

export interface Candle {
  time: number; // Unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketQuote {
  symbol: SymbolCode;
  bid: number;
  ask: number;
  price: number;
  open24h: number;
  high24h: number;
  low24h: number;
  change: number;
  changePct: number;
  spread: number;
  timestamp: string;
  source: string;
  mode: DataFeedMode;
  status: 'LIVE' | 'DEMO';
  mappedSymbol?: string;
  referencePrice?: number | null;
  xmAuthorized?: boolean;
  error?: string | null;
  sparkline?: number[];
}

export interface FeedDiagnostic {
  id: string;
  label: string;
  symbol: string;
  provider: string;
  status: ConnectionState;
  httpStatus: number | null;
  lastUpdated: string | null;
  price: number | null;
  latencyMs: number | null;
  message: string;
}

export interface MarketStatusResponse {
  checkedAt: string;
  twelveDataConfigured: boolean;
  aiConfigured: boolean;
  feeds: FeedDiagnostic[];
}

export interface IndicatorsState {
  ema20: boolean;
  ema50: boolean;
  rsi: boolean;
  macd: boolean;
}

export interface IndicatorSnapshot {
  ema20: number | null;
  ema50: number | null;
  rsi14: number | null;
  macdLine: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  trendBias: 'Bullish' | 'Bearish' | 'Neutral';
  rsiZone: 'Overbought' | 'Oversold' | 'Neutral';
  macdMomentum: 'Bullish' | 'Bearish' | 'Flat';
  support: number;
  resistance: number;
  atr14: number;
}

export interface AIAnalysisResult {
  id: string;
  symbol: SymbolCode;
  timeframe: Timeframe;
  signal: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  riskRewardRatio: string;
  rationale: string;
  keyFactors: string[];
  invalidation: string;
  dataSource: DataFeedMode;
  generatedAt: string;
}

export type OrderSide = 'BUY' | 'SELL';
export type OrderType = 'MARKET' | 'LIMIT';

export interface Position {
  id: string;
  symbol: SymbolCode;
  side: OrderSide;
  type: OrderType;
  lots: number;
  entryPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  leverage: number;
  marginUsed: number;
  openedAt: string;
  status: 'OPEN' | 'PENDING';
  aiTag?: boolean;
}

export type ExitReason = 'Manual' | 'Stop Loss' | 'Take Profit';

export interface ClosedTrade {
  id: string;
  symbol: SymbolCode;
  side: OrderSide;
  lots: number;
  entryPrice: number;
  closePrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  pnl: number;
  pnlPct: number;
  pips: number;
  exitReason: ExitReason;
  openedAt: string;
  closedAt: string;
  durationSec: number;
  aiTag?: boolean;
}

export interface PriceAlert {
  id: string;
  symbol: SymbolCode;
  condition: 'ABOVE' | 'BELOW';
  targetPrice: number;
  note: string;
  active: boolean;
  triggered: boolean;
  createdAt: string;
  triggeredAt?: string;
}

export interface PaperAccount {
  startingBalance: number;
  balance: number;
  leverage: number;
  createdAt: string;
}

export interface ToastNotice {
  id: string;
  title: string;
  message: string;
  tone: 'success' | 'danger' | 'warning' | 'info';
}
