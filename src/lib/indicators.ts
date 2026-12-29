import { Candle, IndicatorSnapshot } from '../types/trading';

export interface SeriesPoint {
  time: number;
  value: number;
}

export interface MACDPoint {
  time: number;
  macd: number;
  signal: number;
  histogram: number;
}

export function computeEMA(candles: Candle[], period: number): SeriesPoint[] {
  if (candles.length < period) return [];
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += candles[i].close;
  }
  let prev = sum / period;
  const result: SeriesPoint[] = [{ time: candles[period - 1].time, value: prev }];

  for (let i = period; i < candles.length; i++) {
    prev = candles[i].close * k + prev * (1 - k);
    result.push({ time: candles[i].time, value: prev });
  }
  return result;
}

export function computeRSI(candles: Candle[], period = 14): SeriesPoint[] {
  if (candles.length <= period) return [];
  let gainSum = 0;
  let lossSum = 0;

  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  const toRsi = (g: number, l: number) => {
    if (l === 0) return 100;
    const rs = g / l;
    return 100 - 100 / (1 + rs);
  };

  const result: SeriesPoint[] = [{ time: candles[period].time, value: toRsi(avgGain, avgLoss) }];

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result.push({ time: candles[i].time, value: toRsi(avgGain, avgLoss) });
  }

  return result;
}

export function computeMACD(
  candles: Candle[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): MACDPoint[] {
  if (candles.length < slowPeriod + signalPeriod) return [];

  const fastEma = computeEMA(candles, fastPeriod);
  const slowEma = computeEMA(candles, slowPeriod);
  const fastMap = new Map(fastEma.map((p) => [p.time, p.value]));

  const macdSeries: SeriesPoint[] = [];
  for (const s of slowEma) {
    const f = fastMap.get(s.time);
    if (f !== undefined) {
      macdSeries.push({ time: s.time, value: f - s.value });
    }
  }

  if (macdSeries.length < signalPeriod) return [];

  const k = 2 / (signalPeriod + 1);
  let sigSum = 0;
  for (let i = 0; i < signalPeriod; i++) {
    sigSum += macdSeries[i].value;
  }
  let signalPrev = sigSum / signalPeriod;

  const result: MACDPoint[] = [
    {
      time: macdSeries[signalPeriod - 1].time,
      macd: macdSeries[signalPeriod - 1].value,
      signal: signalPrev,
      histogram: macdSeries[signalPeriod - 1].value - signalPrev,
    },
  ];

  for (let i = signalPeriod; i < macdSeries.length; i++) {
    const macd = macdSeries[i].value;
    signalPrev = macd * k + signalPrev * (1 - k);
    result.push({
      time: macdSeries[i].time,
      macd,
      signal: signalPrev,
      histogram: macd - signalPrev,
    });
  }

  return result;
}

export function computeATR(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const start = Math.max(1, candles.length - period);
  let sum = 0;
  let count = 0;
  for (let i = start; i < candles.length; i++) {
    const curr = candles[i];
    const prev = candles[i - 1];
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low - prev.close)
    );
    sum += tr;
    count++;
  }
  return count > 0 ? sum / count : 0;
}

export function buildIndicatorSnapshot(candles: Candle[]): IndicatorSnapshot {
  const ema20Series = computeEMA(candles, 20);
  const ema50Series = computeEMA(candles, 50);
  const rsiSeries = computeRSI(candles, 14);
  const macdSeries = computeMACD(candles, 12, 26, 9);

  const ema20 = ema20Series.length ? ema20Series[ema20Series.length - 1].value : null;
  const ema50 = ema50Series.length ? ema50Series[ema50Series.length - 1].value : null;
  const rsi14 = rsiSeries.length ? rsiSeries[rsiSeries.length - 1].value : null;
  const lastMacd = macdSeries.length ? macdSeries[macdSeries.length - 1] : null;
  const lastClose = candles.length ? candles[candles.length - 1].close : 0;

  let trendBias: 'Bullish' | 'Bearish' | 'Neutral' = 'Neutral';
  if (ema20 !== null && ema50 !== null) {
    if (lastClose > ema20 && ema20 >= ema50) trendBias = 'Bullish';
    else if (lastClose < ema20 && ema20 <= ema50) trendBias = 'Bearish';
  }

  let rsiZone: 'Overbought' | 'Oversold' | 'Neutral' = 'Neutral';
  if (rsi14 !== null) {
    if (rsi14 >= 70) rsiZone = 'Overbought';
    else if (rsi14 <= 30) rsiZone = 'Oversold';
  }

  let macdMomentum: 'Bullish' | 'Bearish' | 'Flat' = 'Flat';
  if (lastMacd) {
    if (lastMacd.histogram > 0) macdMomentum = 'Bullish';
    else if (lastMacd.histogram < 0) macdMomentum = 'Bearish';
  }

  const windowSlice = candles.slice(-30);
  const support = windowSlice.length ? Math.min(...windowSlice.map((c) => c.low)) : lastClose;
  const resistance = windowSlice.length ? Math.max(...windowSlice.map((c) => c.high)) : lastClose;
  const atr14 = computeATR(candles, 14);

  return {
    ema20,
    ema50,
    rsi14,
    macdLine: lastMacd ? lastMacd.macd : null,
    macdSignal: lastMacd ? lastMacd.signal : null,
    macdHistogram: lastMacd ? lastMacd.histogram : null,
    trendBias,
    rsiZone,
    macdMomentum,
    support,
    resistance,
    atr14,
  };
}
