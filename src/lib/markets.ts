import { Candle, SymbolCode, SymbolSpec, Timeframe } from '../types/trading';

export const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1H', '4H', '1D'];

export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1H': 3600,
  '4H': 14400,
  '1D': 86400,
};

export const SYMBOL_SPECS: Record<SymbolCode, SymbolSpec> = {
  XAUUSD: {
    code: 'XAUUSD',
    name: 'Gold Spot',
    shortName: 'Gold / USD',
    brokerSymbolHint: 'XAU/USD · GC=F',
    category: 'Gold',
    contractSize: 100, // 100 troy oz per standard lot
    digits: 2,
    pipSize: 0.1,
    defaultSpread: 0.28,
    minLot: 0.01,
    lotStep: 0.01,
    maxLot: 20,
    basePrice: 3575.35,
    volatility: 0.00055,
    description: 'Standard spot gold contract (100 oz / lot)',
  },
  XAUUSDm: {
    code: 'XAUUSDm',
    name: 'Gold Mini (XM)',
    shortName: 'Gold Mini',
    brokerSymbolHint: 'XM Gold Mini',
    category: 'Gold',
    contractSize: 10, // 10 troy oz per mini lot
    digits: 2,
    pipSize: 0.1,
    defaultSpread: 0.34,
    minLot: 0.01,
    lotStep: 0.01,
    maxLot: 50,
    basePrice: 3575.35,
    volatility: 0.00058,
    description: 'Gold Mini practice contract (DEMO mode until an authorized XM feed is connected)',
  },
  XAGUSD: {
    code: 'XAGUSD',
    name: 'Silver Spot',
    shortName: 'Silver / USD',
    brokerSymbolHint: 'XAG/USD · SI=F',
    category: 'Silver',
    contractSize: 5000,
    digits: 3,
    pipSize: 0.01,
    defaultSpread: 0.025,
    minLot: 0.01,
    lotStep: 0.01,
    maxLot: 10,
    basePrice: 42.0,
    volatility: 0.0009,
    description: 'Spot silver contract (5,000 oz / lot)',
  },
  EURUSD: {
    code: 'EURUSD',
    name: 'Euro / US Dollar',
    shortName: 'EUR / USD',
    brokerSymbolHint: 'EURUSD=X',
    category: 'Forex',
    contractSize: 100000,
    digits: 5,
    pipSize: 0.0001,
    defaultSpread: 0.00014,
    minLot: 0.01,
    lotStep: 0.01,
    maxLot: 50,
    basePrice: 1.0678,
    volatility: 0.00028,
    description: 'Major currency pair (100,000 units / lot)',
  },
};

export const SYMBOL_LIST: SymbolCode[] = ['XAUUSD', 'XAUUSDm', 'XAGUSD', 'EURUSD'];

// Deterministic pseudo-random generator for reproducible demo candles
function createRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hashKey(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) + 1;
}

export function roundPrice(symbol: SymbolCode, value: number): number {
  const d = SYMBOL_SPECS[symbol].digits;
  return Number(value.toFixed(d));
}

export function formatPrice(symbol: SymbolCode, value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const d = SYMBOL_SPECS[symbol].digits;
  return value.toLocaleString('en-US', {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
}

export function formatCurrency(value: number, signed = false): string {
  if (!Number.isFinite(value)) return '$0.00';
  const abs = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (value < 0) return `-$${abs}`;
  if (signed && value > 0) return `+$${abs}`;
  return `$${abs}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0s';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ${Math.round(seconds % 60)}s`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h`;
}

export function calculatePnl(
  symbol: SymbolCode,
  side: 'BUY' | 'SELL',
  lots: number,
  entryPrice: number,
  currentPrice: number
): number {
  const spec = SYMBOL_SPECS[symbol];
  const diff = side === 'BUY' ? currentPrice - entryPrice : entryPrice - currentPrice;
  return diff * lots * spec.contractSize;
}

export function calculatePips(
  symbol: SymbolCode,
  side: 'BUY' | 'SELL',
  entryPrice: number,
  closePrice: number
): number {
  const spec = SYMBOL_SPECS[symbol];
  const diff = side === 'BUY' ? closePrice - entryPrice : entryPrice - closePrice;
  return Number((diff / spec.pipSize).toFixed(1));
}

export function calculateRequiredMargin(
  symbol: SymbolCode,
  lots: number,
  price: number,
  leverage: number
): number {
  const spec = SYMBOL_SPECS[symbol];
  const notional = lots * spec.contractSize * price;
  return notional / Math.max(1, leverage);
}

/**
 * Generates realistic OHLC candlestick series with trends, swings, and mean reversion.
 * When anchorPrice is supplied (from verified live spot API), the final close matches anchorPrice exactly.
 */
export function generateDemoCandles(
  symbol: SymbolCode,
  timeframe: Timeframe,
  anchorPrice?: number,
  count = 160
): Candle[] {
  const spec = SYMBOL_SPECS[symbol];
  const stepSec = TIMEFRAME_SECONDS[timeframe];
  const nowSec = Math.floor(Date.now() / 1000);
  const latestTime = Math.floor(nowSec / stepSec) * stepSec;

  // Use same base wave seed for XAUUSD and XAUUSDm so mini tracks gold closely
  const seedSymbol = symbol === 'XAUUSDm' ? 'XAUUSD' : symbol;
  const rng = createRng(hashKey(`${seedSymbol}-${timeframe}-mt30-2026`));

  // Volatility scales with sqrt of timeframe minutes
  const tfMultiplier = Math.sqrt(stepSec / 60);
  const barVol = spec.volatility * Math.min(tfMultiplier, 9.5);

  const rawCandles: Candle[] = [];
  let price = 100; // normalized before scaling to target price

  // Regime drift for authentic swing structure
  let regime = 0.00015;
  let regimeCounter = 0;

  for (let i = 0; i < count; i++) {
    if (regimeCounter <= 0) {
      regime = (rng() - 0.48) * barVol * 0.85;
      regimeCounter = 10 + Math.floor(rng() * 18);
    }
    regimeCounter--;

    const wave = Math.sin(i / 9) * barVol * 0.35 + Math.cos(i / 21) * barVol * 0.25;
    const shock = (rng() - 0.5) * 2 * barVol * 1.45;
    const open = price;
    const change = price * (regime + wave + shock);
    const close = Math.max(0.01, open + change);

    const wickUp = Math.abs(rng() * barVol * price * 1.1);
    const wickDown = Math.abs(rng() * barVol * price * 1.1);
    const high = Math.max(open, close) + wickUp;
    const low = Math.max(0.01, Math.min(open, close) - wickDown);

    const volumeBase = symbol === 'EURUSD' ? 2800 : symbol === 'XAGUSD' ? 1400 : 850;
    const volume = Math.round(volumeBase * (0.55 + rng() * 1.35 + Math.abs(shock) / (barVol + 1e-6) * 0.45));

    rawCandles.push({
      time: latestTime - (count - 1 - i) * stepSec,
      open,
      high,
      low,
      close,
      volume,
    });

    price = close;
  }

  const targetClose = anchorPrice && anchorPrice > 0 ? anchorPrice : spec.basePrice;
  const lastRaw = rawCandles[rawCandles.length - 1].close;
  const scale = targetClose / lastRaw;

  return rawCandles.map((c, idx) => {
    const isLast = idx === rawCandles.length - 1;
    const open = roundPrice(symbol, c.open * scale);
    const close = isLast ? roundPrice(symbol, targetClose) : roundPrice(symbol, c.close * scale);
    const high = roundPrice(symbol, Math.max(c.high * scale, open, close));
    const low = roundPrice(symbol, Math.min(c.low * scale, open, close));
    return {
      time: c.time,
      open,
      high,
      low,
      close,
      volume: c.volume,
    };
  });
}

export function getTimeframeMs(timeframe: Timeframe): number {
  return TIMEFRAME_SECONDS[timeframe] * 1000;
}

export function getFeedLabel(mode: 'demo' | 'live_spot' | 'live_verified'): string {
  if (mode === 'live_verified' || mode === 'live_spot') return 'LIVE';
  return 'DEMO';
}
