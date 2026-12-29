import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const TWELVE_DATA_API_KEY = process.env.TWELVE_DATA_API_KEY?.trim() || '';

const ALLOWED_SYMBOLS = new Set(['XAUUSD', 'XAUUSDm', 'XAGUSD', 'EURUSD']);
const ALLOWED_TIMEFRAMES = new Set(['1m', '5m', '15m', '1H', '4H', '1D']);

const TWELVE_INTERVAL_MAP: Record<string, string> = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min',
  '1H': '1h',
  '4H': '4h',
  '1D': '1day',
};

const TWELVE_SYMBOL_MAP: Record<string, string> = {
  XAUUSD: 'XAU/USD',
  XAGUSD: 'XAG/USD',
  EURUSD: 'EUR/USD',
};

const YAHOO_SYMBOL_MAP: Record<string, { ticker: string; label: string }> = {
  XAUUSD: { ticker: 'GC=F', label: 'COMEX Gold Futures (GC=F)' },
  XAGUSD: { ticker: 'SI=F', label: 'COMEX Silver Futures (SI=F)' },
  EURUSD: { ticker: 'EURUSD=X', label: 'Yahoo FX (EURUSD=X)' },
};

const YAHOO_INTERVAL_MAP: Record<string, { interval: string; range: string; aggregate4h?: boolean }> = {
  '1m': { interval: '1m', range: '1d' },
  '5m': { interval: '5m', range: '5d' },
  '15m': { interval: '15m', range: '5d' },
  '1H': { interval: '60m', range: '1mo' },
  '4H': { interval: '60m', range: '2mo', aggregate4h: true },
  '1D': { interval: '1d', range: '6mo' },
};

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface CandleBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface SpotFetchResult {
  ok: boolean;
  price: number | null;
  bid?: number | null;
  ask?: number | null;
  prevClose?: number | null;
  updatedAt: string | null;
  source: string;
  mappedSymbol: string;
  httpStatus: number | null;
  latencyMs: number | null;
  error: string | null;
  fetchedAtMs: number;
}

interface CandleFetchResult {
  ok: boolean;
  candles: CandleBar[];
  source: string;
  mappedSymbol: string;
  httpStatus: number | null;
  latencyMs: number | null;
  updatedAt: string | null;
  error: string | null;
  fetchedAtMs: number;
}

const spotCache = new Map<string, SpotFetchResult>();
const candleCache = new Map<string, CandleFetchResult>();
const SPOT_TTL_MS = 12_000;
const CANDLE_TTL_MS = 45_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 5500
): Promise<{ res: globalThis.Response; latencyMs: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = Date.now();
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MT30-TRADING/1.0',
        ...(init.headers ?? {}),
      },
    });
    return { res, latencyMs: Date.now() - start };
  } finally {
    clearTimeout(timer);
  }
}

function normalizeAndSortCandles(bars: CandleBar[]): CandleBar[] {
  const byTime = new Map<number, CandleBar>();
  for (const b of bars) {
    if (
      !Number.isFinite(b.time) ||
      !Number.isFinite(b.open) ||
      !Number.isFinite(b.high) ||
      !Number.isFinite(b.low) ||
      !Number.isFinite(b.close) ||
      b.open <= 0 ||
      b.close <= 0
    ) {
      continue;
    }
    const sec = Math.floor(b.time);
    byTime.set(sec, {
      time: sec,
      open: b.open,
      high: Math.max(b.high, b.open, b.close),
      low: Math.min(b.low, b.open, b.close),
      close: b.close,
      volume: Number.isFinite(b.volume) && b.volume >= 0 ? b.volume : 0,
    });
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

function aggregateTo4H(hourly: CandleBar[]): CandleBar[] {
  const bucketSec = 4 * 3600;
  const groups = new Map<number, CandleBar>();
  for (const bar of hourly) {
    const bucket = Math.floor(bar.time / bucketSec) * bucketSec;
    const existing = groups.get(bucket);
    if (!existing) {
      groups.set(bucket, { ...bar, time: bucket });
    } else {
      existing.high = Math.max(existing.high, bar.high);
      existing.low = Math.min(existing.low, bar.low);
      existing.close = bar.close;
      existing.volume += bar.volume;
    }
  }
  return Array.from(groups.values()).sort((a, b) => a.time - b.time);
}

async function fetchGoldApiSpot(asset: 'XAU' | 'XAG', force = false): Promise<SpotFetchResult> {
  const cacheKey = `GOLDAPI_${asset}`;
  const cached = spotCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.fetchedAtMs < SPOT_TTL_MS) {
    return cached;
  }

  try {
    const { res, latencyMs } = await fetchWithTimeout(`https://api.gold-api.com/price/${asset}`);
    if (!res.ok) {
      const fail: SpotFetchResult = {
        ok: false,
        price: null,
        updatedAt: null,
        source: 'gold-api.com',
        mappedSymbol: asset === 'XAU' ? 'XAU/USD' : 'XAG/USD',
        httpStatus: res.status,
        latencyMs,
        error: `gold-api.com returned HTTP ${res.status}`,
        fetchedAtMs: Date.now(),
      };
      spotCache.set(cacheKey, fail);
      return fail;
    }
    const data = (await res.json()) as { price?: number; updatedAt?: string; symbol?: string };
    if (typeof data.price === 'number' && Number.isFinite(data.price) && data.price > 0) {
      const okEntry: SpotFetchResult = {
        ok: true,
        price: data.price,
        updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
        source: 'gold-api.com',
        mappedSymbol: asset === 'XAU' ? 'XAU/USD' : 'XAG/USD',
        httpStatus: res.status,
        latencyMs,
        error: null,
        fetchedAtMs: Date.now(),
      };
      spotCache.set(cacheKey, okEntry);
      return okEntry;
    }
    const badData: SpotFetchResult = {
      ok: false,
      price: null,
      updatedAt: null,
      source: 'gold-api.com',
      mappedSymbol: asset === 'XAU' ? 'XAU/USD' : 'XAG/USD',
      httpStatus: res.status,
      latencyMs,
      error: 'gold-api.com returned invalid price payload.',
      fetchedAtMs: Date.now(),
    };
    spotCache.set(cacheKey, badData);
    return badData;
  } catch (err) {
    const fail: SpotFetchResult = {
      ok: false,
      price: null,
      updatedAt: null,
      source: 'gold-api.com',
      mappedSymbol: asset === 'XAU' ? 'XAU/USD' : 'XAG/USD',
      httpStatus: null,
      latencyMs: null,
      error: err instanceof Error ? `gold-api.com unreachable: ${err.message}` : 'gold-api.com request failed.',
      fetchedAtMs: Date.now(),
    };
    spotCache.set(cacheKey, fail);
    return fail;
  }
}

async function fetchYahooCandles(
  symbol: string,
  timeframe: string,
  force = false
): Promise<CandleFetchResult> {
  const mapping = YAHOO_SYMBOL_MAP[symbol];
  const tfCfg = YAHOO_INTERVAL_MAP[timeframe];
  if (!mapping || !tfCfg) {
    return {
      ok: false,
      candles: [],
      source: 'Yahoo Finance',
      mappedSymbol: symbol,
      httpStatus: null,
      latencyMs: null,
      updatedAt: null,
      error: `No verified OHLC symbol mapping for ${symbol} ${timeframe}.`,
      fetchedAtMs: Date.now(),
    };
  }

  const cacheKey = `YF_${symbol}_${timeframe}`;
  const cached = candleCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.fetchedAtMs < CANDLE_TTL_MS) {
    return cached;
  }

  const url = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(mapping.ticker)}`);
  url.searchParams.set('interval', tfCfg.interval);
  url.searchParams.set('range', tfCfg.range);

  try {
    const { res, latencyMs } = await fetchWithTimeout(url.toString(), {}, 6500);
    if (!res.ok) {
      const fail: CandleFetchResult = {
        ok: false,
        candles: [],
        source: mapping.label,
        mappedSymbol: mapping.ticker,
        httpStatus: res.status,
        latencyMs,
        updatedAt: null,
        error: `Yahoo Finance (${mapping.ticker}) returned HTTP ${res.status}`,
        fetchedAtMs: Date.now(),
      };
      candleCache.set(cacheKey, fail);
      return fail;
    }

    const json = (await res.json()) as {
      chart?: {
        result?: Array<{
          meta?: {
            regularMarketPrice?: number;
            regularMarketTime?: number;
            chartPreviousClose?: number;
          };
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              open?: Array<number | null>;
              high?: Array<number | null>;
              low?: Array<number | null>;
              close?: Array<number | null>;
              volume?: Array<number | null>;
            }>;
          };
        }>;
        error?: { description?: string };
      };
    };

    const result = json.chart?.result?.[0];
    const timestamps = result?.timestamp ?? [];
    const quote = result?.indicators?.quote?.[0];
    if (!result || !quote || timestamps.length === 0) {
      const fail: CandleFetchResult = {
        ok: false,
        candles: [],
        source: mapping.label,
        mappedSymbol: mapping.ticker,
        httpStatus: res.status,
        latencyMs,
        updatedAt: null,
        error: json.chart?.error?.description || `No OHLC bars returned for ${mapping.ticker}.`,
        fetchedAtMs: Date.now(),
      };
      candleCache.set(cacheKey, fail);
      return fail;
    }

    const rawBars: CandleBar[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const t = timestamps[i];
      const o = quote.open?.[i];
      const h = quote.high?.[i];
      const l = quote.low?.[i];
      const c = quote.close?.[i];
      const v = quote.volume?.[i] ?? 0;
      if (t == null || o == null || h == null || l == null || c == null) continue;
      rawBars.push({ time: t, open: o, high: h, low: l, close: c, volume: v || 0 });
    }

    const normalized = normalizeAndSortCandles(rawBars);
    const candles = tfCfg.aggregate4h ? aggregateTo4H(normalized) : normalized;
    const trimmed = candles.slice(-220);

    if (trimmed.length === 0) {
      const fail: CandleFetchResult = {
        ok: false,
        candles: [],
        source: mapping.label,
        mappedSymbol: mapping.ticker,
        httpStatus: res.status,
        latencyMs,
        updatedAt: null,
        error: `Parsed zero valid OHLC bars for ${mapping.ticker}.`,
        fetchedAtMs: Date.now(),
      };
      candleCache.set(cacheKey, fail);
      return fail;
    }

    const marketTime = result.meta?.regularMarketTime
      ? new Date(result.meta.regularMarketTime * 1000).toISOString()
      : new Date(trimmed[trimmed.length - 1].time * 1000).toISOString();

    const okEntry: CandleFetchResult = {
      ok: true,
      candles: trimmed,
      source: mapping.label,
      mappedSymbol: mapping.ticker,
      httpStatus: res.status,
      latencyMs,
      updatedAt: marketTime,
      error: null,
      fetchedAtMs: Date.now(),
    };
    candleCache.set(cacheKey, okEntry);
    return okEntry;
  } catch (err) {
    const fail: CandleFetchResult = {
      ok: false,
      candles: [],
      source: mapping.label,
      mappedSymbol: mapping.ticker,
      httpStatus: null,
      latencyMs: null,
      updatedAt: null,
      error: err instanceof Error ? `OHLC feed unreachable: ${err.message}` : 'OHLC feed request failed.',
      fetchedAtMs: Date.now(),
    };
    candleCache.set(cacheKey, fail);
    return fail;
  }
}

async function fetchYahooSpot(symbol: 'EURUSD', force = false): Promise<SpotFetchResult> {
  const cacheKey = `YF_SPOT_${symbol}`;
  const cached = spotCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.fetchedAtMs < SPOT_TTL_MS) {
    return cached;
  }
  const bars = await fetchYahooCandles(symbol, '15m', force);
  if (bars.ok && bars.candles.length > 0) {
    const last = bars.candles[bars.candles.length - 1];
    const open = bars.candles[Math.max(0, bars.candles.length - 96)].open;
    const entry: SpotFetchResult = {
      ok: true,
      price: last.close,
      prevClose: open,
      updatedAt: bars.updatedAt || new Date().toISOString(),
      source: bars.source,
      mappedSymbol: bars.mappedSymbol,
      httpStatus: bars.httpStatus,
      latencyMs: bars.latencyMs,
      error: null,
      fetchedAtMs: Date.now(),
    };
    spotCache.set(cacheKey, entry);
    return entry;
  }
  return {
    ok: false,
    price: null,
    updatedAt: null,
    source: bars.source,
    mappedSymbol: bars.mappedSymbol,
    httpStatus: bars.httpStatus,
    latencyMs: bars.latencyMs,
    error: bars.error,
    fetchedAtMs: Date.now(),
  };
}

async function fetchTwelveDataQuote(symbol: string, force = false): Promise<SpotFetchResult | null> {
  if (!TWELVE_DATA_API_KEY) return null;
  const pair = TWELVE_SYMBOL_MAP[symbol];
  if (!pair) return null;

  const cacheKey = `TD_Q_${pair}`;
  const cached = spotCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.fetchedAtMs < SPOT_TTL_MS) {
    return cached;
  }

  try {
    const url = new URL('https://api.twelvedata.com/price');
    url.searchParams.set('symbol', pair);
    url.searchParams.set('apikey', TWELVE_DATA_API_KEY);
    const { res, latencyMs } = await fetchWithTimeout(url.toString());
    const data = (await res.json()) as { price?: string; status?: string; message?: string };
    const price = Number(data.price);
    if (res.ok && data.status !== 'error' && Number.isFinite(price) && price > 0) {
      const entry: SpotFetchResult = {
        ok: true,
        price,
        updatedAt: new Date().toISOString(),
        source: 'Twelve Data',
        mappedSymbol: pair,
        httpStatus: res.status,
        latencyMs,
        error: null,
        fetchedAtMs: Date.now(),
      };
      spotCache.set(cacheKey, entry);
      return entry;
    }
    const fail: SpotFetchResult = {
      ok: false,
      price: null,
      updatedAt: null,
      source: 'Twelve Data',
      mappedSymbol: pair,
      httpStatus: res.status,
      latencyMs,
      error: data.message || `Twelve Data returned HTTP ${res.status}`,
      fetchedAtMs: Date.now(),
    };
    spotCache.set(cacheKey, fail);
    return fail;
  } catch (err) {
    return {
      ok: false,
      price: null,
      updatedAt: null,
      source: 'Twelve Data',
      mappedSymbol: pair,
      httpStatus: null,
      latencyMs: null,
      error: err instanceof Error ? `Twelve Data error: ${err.message}` : 'Twelve Data unreachable.',
      fetchedAtMs: Date.now(),
    };
  }
}

async function fetchTwelveDataCandles(
  symbol: string,
  timeframe: string,
  force = false
): Promise<CandleFetchResult | null> {
  if (!TWELVE_DATA_API_KEY) return null;
  const pair = TWELVE_SYMBOL_MAP[symbol];
  const interval = TWELVE_INTERVAL_MAP[timeframe];
  if (!pair || !interval) return null;

  const cacheKey = `TD_C_${pair}_${interval}`;
  const cached = candleCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.fetchedAtMs < CANDLE_TTL_MS) {
    return cached;
  }

  try {
    const url = new URL('https://api.twelvedata.com/time_series');
    url.searchParams.set('symbol', pair);
    url.searchParams.set('interval', interval);
    url.searchParams.set('outputsize', '180');
    url.searchParams.set('apikey', TWELVE_DATA_API_KEY);
    const { res, latencyMs } = await fetchWithTimeout(url.toString(), {}, 6500);
    const data = (await res.json()) as {
      status?: string;
      message?: string;
      values?: Array<{
        datetime: string;
        open: string;
        high: string;
        low: string;
        close: string;
        volume?: string;
      }>;
    };
    if (!res.ok || data.status === 'error' || !Array.isArray(data.values)) {
      const fail: CandleFetchResult = {
        ok: false,
        candles: [],
        source: 'Twelve Data',
        mappedSymbol: pair,
        httpStatus: res.status,
        latencyMs,
        updatedAt: null,
        error: data.message || `Twelve Data OHLC returned HTTP ${res.status}`,
        fetchedAtMs: Date.now(),
      };
      candleCache.set(cacheKey, fail);
      return fail;
    }

    const parsed = normalizeAndSortCandles(
      data.values.map((bar) => {
        const ms = Date.parse(bar.datetime.includes('T') ? bar.datetime : `${bar.datetime}Z`);
        return {
          time: Math.floor(ms / 1000),
          open: Number(bar.open),
          high: Number(bar.high),
          low: Number(bar.low),
          close: Number(bar.close),
          volume: Number(bar.volume) || 0,
        };
      })
    );

    const entry: CandleFetchResult = {
      ok: parsed.length > 0,
      candles: parsed,
      source: 'Twelve Data',
      mappedSymbol: pair,
      httpStatus: res.status,
      latencyMs,
      updatedAt: parsed.length ? new Date(parsed[parsed.length - 1].time * 1000).toISOString() : null,
      error: parsed.length ? null : 'Twelve Data returned zero valid candles.',
      fetchedAtMs: Date.now(),
    };
    candleCache.set(cacheKey, entry);
    return entry;
  } catch (err) {
    return {
      ok: false,
      candles: [],
      source: 'Twelve Data',
      mappedSymbol: pair,
      httpStatus: null,
      latencyMs: null,
      updatedAt: null,
      error: err instanceof Error ? err.message : 'Twelve Data OHLC request failed.',
      fetchedAtMs: Date.now(),
    };
  }
}

const app = express();
app.use(express.json({ limit: '256kb' }));

// Detailed connection verification endpoint
app.get('/api/market/status', async (req: Request, res: Response) => {
  const force = req.query.force === '1';
  const [xauTd, xauGoldApi, goldOhlc, xag, eur] = await Promise.all([
    fetchTwelveDataQuote('XAUUSD', force),
    fetchGoldApiSpot('XAU', force),
    TWELVE_DATA_API_KEY
      ? fetchTwelveDataCandles('XAUUSD', '15m', force)
      : fetchYahooCandles('XAUUSD', '15m', force),
    fetchGoldApiSpot('XAG', force),
    fetchYahooSpot('EURUSD', force),
  ]);

  const xauSpot = xauTd?.ok ? xauTd : xauGoldApi;
  const aiConfigured = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );

  const feeds = [
    {
      id: 'xauusd-spot',
      label: 'XAUUSD Spot Price',
      symbol: xauSpot.mappedSymbol,
      provider: xauSpot.source,
      status: xauSpot.ok ? 'LIVE' : 'ERROR',
      httpStatus: xauSpot.httpStatus,
      lastUpdated: xauSpot.updatedAt,
      price: xauSpot.price,
      latencyMs: xauSpot.latencyMs,
      message: xauSpot.ok
        ? `Verified live quote from ${xauSpot.source}.`
        : xauSpot.error || 'Unavailable.',
    },
    {
      id: 'xauusd-ohlc',
      label: 'Gold OHLC Candles',
      symbol: goldOhlc?.mappedSymbol || 'GC=F',
      provider: goldOhlc?.source || 'Yahoo Finance',
      status: goldOhlc?.ok ? 'LIVE' : 'ERROR',
      httpStatus: goldOhlc?.httpStatus ?? null,
      lastUpdated: goldOhlc?.updatedAt ?? null,
      price: goldOhlc?.candles?.length ? goldOhlc.candles[goldOhlc.candles.length - 1].close : null,
      latencyMs: goldOhlc?.latencyMs ?? null,
      message: goldOhlc?.ok
        ? `Verified ${goldOhlc.candles.length} real OHLC bars (${goldOhlc.mappedSymbol}).`
        : goldOhlc?.error || 'OHLC feed unavailable.',
    },
    {
      id: 'xauusdm-demo',
      label: 'XAUUSDm (Gold Mini)',
      symbol: 'XAUUSDm',
      provider: 'Demo Practice Mode',
      status: 'DEMO',
      httpStatus: null,
      lastUpdated: null,
      price: null,
      latencyMs: null,
      message: 'Running in DEMO mode for practice until an authorized XM broker feed is connected.',
    },
    {
      id: 'xagusd-spot',
      label: 'XAGUSD Silver Spot',
      symbol: xag.mappedSymbol,
      provider: xag.source,
      status: xag.ok ? 'LIVE' : 'ERROR',
      httpStatus: xag.httpStatus,
      lastUpdated: xag.updatedAt,
      price: xag.price,
      latencyMs: xag.latencyMs,
      message: xag.ok ? `Verified live quote from ${xag.source}.` : xag.error || 'Unavailable.',
    },
    {
      id: 'eurusd-spot',
      label: 'EURUSD FX Spot',
      symbol: eur.mappedSymbol,
      provider: eur.source,
      status: eur.ok ? 'LIVE' : 'ERROR',
      httpStatus: eur.httpStatus,
      lastUpdated: eur.updatedAt,
      price: eur.price,
      latencyMs: eur.latencyMs,
      message: eur.ok ? `Verified live quote from ${eur.source}.` : eur.error || 'Unavailable.',
    },
    {
      id: 'gemini-ai',
      label: 'Gemini AI Analysis',
      symbol: 'gemini-helium',
      provider: 'Server-Side API',
      status: aiConfigured ? 'LIVE' : 'NOT_CONFIGURED',
      httpStatus: null,
      lastUpdated: aiConfigured ? new Date().toISOString() : null,
      price: null,
      latencyMs: null,
      message: aiConfigured
        ? 'AI analysis ready.'
        : 'AI analysis unavailable right now.',
    },
  ];

  res.json({
    checkedAt: new Date().toISOString(),
    twelveDataConfigured: Boolean(TWELVE_DATA_API_KEY),
    aiConfigured,
    feeds,
  });
});

// Live verified quotes endpoint — strictly separates verified LIVE vs unverified DEMO
app.get('/api/market/quotes', async (req: Request, res: Response) => {
  const force = req.query.force === '1';
  const [xauTd, xauPublic, xagPublic, eurPublic] = await Promise.all([
    fetchTwelveDataQuote('XAUUSD', force),
    fetchGoldApiSpot('XAU', force),
    fetchGoldApiSpot('XAG', force),
    fetchYahooSpot('EURUSD', force),
  ]);

  const xau = xauTd?.ok ? xauTd : xauPublic;
  const xag = xagPublic;
  const eur = eurPublic;

  const quotes: Record<string, unknown> = {};
  const errors: Record<string, string> = {};

  if (xau.ok && xau.price !== null) {
    quotes.XAUUSD = {
      price: xau.price,
      bid: xau.bid ?? null,
      ask: xau.ask ?? null,
      prevClose: xau.prevClose ?? null,
      updatedAt: xau.updatedAt || new Date().toISOString(),
      source: xau.source,
      mappedSymbol: xau.mappedSymbol,
      mode: xauTd?.ok ? 'live_verified' : 'live_spot',
      status: 'LIVE',
      xmAuthorized: false,
      error: null,
    };
  } else {
    errors.XAUUSD = xau.error || 'XAUUSD live feed unavailable.';
  }

  // XAUUSDm remains strictly DEMO until an authorized XM broker feed is connected
  quotes.XAUUSDm = {
    price: null,
    updatedAt: null,
    source: 'Demo Mode (Practice)',
    mappedSymbol: 'XAUUSDm',
    mode: 'demo',
    status: 'DEMO',
    xmAuthorized: false,
    referencePrice: xau.ok ? xau.price : null,
    error: 'XAUUSDm is in DEMO mode until an authorized XM broker feed is connected.',
  };

  if (xag.ok && xag.price !== null) {
    quotes.XAGUSD = {
      price: xag.price,
      updatedAt: xag.updatedAt || new Date().toISOString(),
      source: xag.source,
      mappedSymbol: xag.mappedSymbol,
      mode: 'live_spot',
      status: 'LIVE',
      error: null,
    };
  } else {
    errors.XAGUSD = xag.error || 'XAGUSD live feed unavailable.';
  }

  if (eur.ok && eur.price !== null) {
    quotes.EURUSD = {
      price: eur.price,
      prevClose: eur.prevClose ?? null,
      updatedAt: eur.updatedAt || new Date().toISOString(),
      source: eur.source,
      mappedSymbol: eur.mappedSymbol,
      mode: 'live_spot',
      status: 'LIVE',
      error: null,
    };
  } else {
    errors.EURUSD = eur.error || 'EURUSD live feed unavailable.';
  }

  res.json({
    quotes,
    errors,
    twelveDataConfigured: Boolean(TWELVE_DATA_API_KEY),
    fetchedAt: new Date().toISOString(),
  });
});

// Real OHLC historical candles endpoint — never returns fabricated candles
app.get('/api/market/candles', async (req: Request, res: Response) => {
  const symbol = typeof req.query.symbol === 'string' ? req.query.symbol : '';
  const timeframe = typeof req.query.timeframe === 'string' ? req.query.timeframe : '';
  const force = req.query.force === '1';

  if (!ALLOWED_SYMBOLS.has(symbol) || !ALLOWED_TIMEFRAMES.has(timeframe)) {
    res.status(400).json({ error: 'Invalid symbol or timeframe.' });
    return;
  }

  // XAUUSDm remains strictly DEMO until an authorized XM broker feed is connected
  if (symbol === 'XAUUSDm') {
    const refSpot = await fetchGoldApiSpot('XAU', false);
    res.json({
      symbol,
      timeframe,
      mode: 'demo',
      status: 'DEMO',
      xmAuthorized: false,
      source: 'Demo Mode (Practice)',
      mappedSymbol: 'XAUUSDm',
      updatedAt: null,
      referencePrice: refSpot.ok ? refSpot.price : null,
      candles: null,
      error:
        'XAUUSDm is running in DEMO mode for practice until an authorized XM broker feed is connected. Use XAUUSD for live market data.',
    });
    return;
  }

  // Try Twelve Data first when configured
  const td = await fetchTwelveDataCandles(symbol, timeframe, force);
  if (td?.ok && td.candles.length > 0) {
    res.json({
      symbol,
      timeframe,
      mode: 'live_verified',
      status: 'LIVE',
      source: td.source,
      mappedSymbol: td.mappedSymbol,
      updatedAt: td.updatedAt,
      candles: td.candles,
      error: null,
    });
    return;
  }

  // Fallback to verified Yahoo Finance OHLC candles (COMEX GC=F / SI=F / EURUSD=X)
  const yf = await fetchYahooCandles(symbol, timeframe, force);
  if (yf.ok && yf.candles.length > 0) {
    res.json({
      symbol,
      timeframe,
      mode: 'live_verified',
      status: 'LIVE',
      source: yf.source,
      mappedSymbol: yf.mappedSymbol,
      updatedAt: yf.updatedAt,
      candles: yf.candles,
      error: null,
    });
    return;
  }

  res.status(502).json({
    symbol,
    timeframe,
    mode: 'demo',
    status: 'DEMO',
    source: yf.source,
    mappedSymbol: yf.mappedSymbol,
    updatedAt: null,
    candles: null,
    error: td?.error || yf.error || `Unable to retrieve verified OHLC candles for ${symbol}.`,
  });
});

// Server-side Gemini AI BUY / SELL / HOLD technical analysis endpoint
interface AnalysisPayload {
  symbol?: string;
  timeframe?: string;
  currentPrice?: number;
  dataSource?: string;
  indicators?: {
    ema20?: number | null;
    ema50?: number | null;
    rsi14?: number | null;
    macdLine?: number | null;
    macdSignal?: number | null;
    macdHistogram?: number | null;
    support?: number;
    resistance?: number;
    atr14?: number;
  };
  recentCandles?: Array<{
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  }>;
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

app.post('/api/ai/analyze', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as AnalysisPayload;
  const symbol = typeof body.symbol === 'string' ? body.symbol : '';
  const timeframe = typeof body.timeframe === 'string' ? body.timeframe : '';

  if (!ALLOWED_SYMBOLS.has(symbol) || !ALLOWED_TIMEFRAMES.has(timeframe)) {
    res.status(400).json({ error: 'Invalid symbol or timeframe supplied.' });
    return;
  }

  if (!isFiniteNumber(body.currentPrice) || body.currentPrice <= 0) {
    res.status(400).json({ error: 'A valid positive current price is required.' });
    return;
  }

  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'MY_GEMINI_API_KEY') {
    res.status(503).json({
      error: 'AI analysis service is unavailable because GEMINI_API_KEY is not configured in Settings > Secrets.',
    });
    return;
  }

  const ind = body.indicators ?? {};
  const digits = symbol === 'EURUSD' ? 5 : symbol === 'XAGUSD' ? 3 : 2;
  const fmt = (n: unknown) => (isFiniteNumber(n) ? n.toFixed(digits) : 'N/A');

  const safeCandles = Array.isArray(body.recentCandles)
    ? body.recentCandles
        .slice(-20)
        .filter(
          (c) =>
            c &&
            isFiniteNumber(c.open) &&
            isFiniteNumber(c.high) &&
            isFiniteNumber(c.low) &&
            isFiniteNumber(c.close)
        )
        .map((c) => ({
          o: Number(c.open.toFixed(digits)),
          h: Number(c.high.toFixed(digits)),
          l: Number(c.low.toFixed(digits)),
          c: Number(c.close.toFixed(digits)),
        }))
    : [];

  const prompt = [
    `Analyze the following technical snapshot for ${symbol} on the ${timeframe} timeframe.`,
    `Data source status: ${body.dataSource === 'live_verified' ? 'Verified Live OHLC' : body.dataSource === 'live_spot' ? 'Verified Live Spot' : 'Simulated Demo Data (Unverified)'}.`,
    `Current Price: ${fmt(body.currentPrice)}`,
    `EMA 20: ${fmt(ind.ema20)}`,
    `EMA 50: ${fmt(ind.ema50)}`,
    `RSI (14): ${isFiniteNumber(ind.rsi14) ? ind.rsi14.toFixed(2) : 'N/A'}`,
    `MACD Line: ${isFiniteNumber(ind.macdLine) ? ind.macdLine.toFixed(4) : 'N/A'}`,
    `MACD Signal: ${isFiniteNumber(ind.macdSignal) ? ind.macdSignal.toFixed(4) : 'N/A'}`,
    `MACD Histogram: ${isFiniteNumber(ind.macdHistogram) ? ind.macdHistogram.toFixed(4) : 'N/A'}`,
    `ATR (14): ${fmt(ind.atr14)}`,
    `Recent Support: ${fmt(ind.support)}`,
    `Recent Resistance: ${fmt(ind.resistance)}`,
    `Recent 20 candles (o,h,l,c): ${JSON.stringify(safeCandles)}`,
    '',
    'Provide a disciplined, realistic BUY, SELL, or HOLD trade plan:',
    '- For BUY: stopLoss MUST be strictly below entryPrice and takeProfit strictly above entryPrice.',
    '- For SELL: stopLoss MUST be strictly above entryPrice and takeProfit strictly below entryPrice.',
    '- For HOLD: still provide actionable breakout/retest reference entryPrice, stopLoss, and takeProfit levels around current structure.',
    '- Keep levels realistic relative to ATR(14) and recent support/resistance.',
    '- Target risk-to-reward roughly between 1:1.6 and 1:3.0 when momentum supports it.',
    '- Keep rationale concise (2 sentences), practical, and grounded strictly in the provided indicators.',
    '- Provide 3 short keyFactors.',
  ].join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a senior quantitative technical analyst specializing in XAUUSD Gold and FX price action. Return only grounded, mathematically consistent JSON trade levels with no hype or guarantees.',
      input: prompt,
      store: false,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            signal: { type: 'string', enum: ['BUY', 'SELL', 'HOLD'] },
            confidence: { type: 'number', description: 'Integer 35 to 92 reflecting indicator confluence' },
            entryPrice: { type: 'number' },
            stopLoss: { type: 'number' },
            takeProfit: { type: 'number' },
            riskRewardRatio: { type: 'string', description: 'Formatted like 1:2.1' },
            rationale: { type: 'string' },
            keyFactors: {
              type: 'array',
              items: { type: 'string' },
            },
            invalidation: { type: 'string' },
          },
          required: [
            'signal',
            'confidence',
            'entryPrice',
            'stopLoss',
            'takeProfit',
            'riskRewardRatio',
            'rationale',
            'keyFactors',
            'invalidation',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'The AI model returned an empty response. Please try again.' });
      return;
    }

    const parsed = JSON.parse(rawText) as {
      signal: 'BUY' | 'SELL' | 'HOLD';
      confidence: number;
      entryPrice: number;
      stopLoss: number;
      takeProfit: number;
      riskRewardRatio: string;
      rationale: string;
      keyFactors: string[];
      invalidation: string;
    };

    const round = (n: number) => Number(n.toFixed(digits));
    const entryPrice = isFiniteNumber(parsed.entryPrice) ? round(parsed.entryPrice) : round(body.currentPrice);
    const atrFallback = isFiniteNumber(ind.atr14) && ind.atr14 > 0 ? ind.atr14 : body.currentPrice * 0.0025;

    let stopLoss = isFiniteNumber(parsed.stopLoss) ? round(parsed.stopLoss) : round(entryPrice - atrFallback * 1.4);
    let takeProfit = isFiniteNumber(parsed.takeProfit) ? round(parsed.takeProfit) : round(entryPrice + atrFallback * 2.8);

    if (parsed.signal === 'SELL') {
      if (stopLoss <= entryPrice) stopLoss = round(entryPrice + atrFallback * 1.4);
      if (takeProfit >= entryPrice) takeProfit = round(entryPrice - atrFallback * 2.8);
    } else {
      if (stopLoss >= entryPrice) stopLoss = round(entryPrice - atrFallback * 1.4);
      if (takeProfit <= entryPrice) takeProfit = round(entryPrice + atrFallback * 2.8);
    }

    const risk = Math.abs(entryPrice - stopLoss);
    const reward = Math.abs(takeProfit - entryPrice);
    const computedRR = risk > 0 ? `1:${(reward / risk).toFixed(1)}` : parsed.riskRewardRatio || '1:2.0';

    const validSignal =
      parsed.signal === 'BUY' || parsed.signal === 'SELL' || parsed.signal === 'HOLD'
        ? parsed.signal
        : 'HOLD';

    res.json({
      id: `ai-${Date.now()}`,
      symbol,
      timeframe,
      signal: validSignal,
      confidence: Math.max(30, Math.min(95, Math.round(Number(parsed.confidence) || 60))),
      entryPrice,
      stopLoss,
      takeProfit,
      riskRewardRatio: computedRR,
      rationale: String(parsed.rationale || 'Analysis generated from current indicator structure.'),
      keyFactors: Array.isArray(parsed.keyFactors)
        ? parsed.keyFactors.slice(0, 4).map((f) => String(f))
        : [],
      invalidation: String(parsed.invalidation || 'Close beyond the stop-loss level invalidates the setup.'),
      dataSource:
        body.dataSource === 'live_verified'
          ? 'live_verified'
          : body.dataSource === 'live_spot'
          ? 'live_spot'
          : 'demo',
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Gemini AI analysis error:', err);
    const message = err instanceof Error ? err.message : 'Unknown error';
    if (message.includes('API_KEY') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
      res.status(503).json({
        error: 'Please check your GEMINI_API_KEY configuration in Settings > Secrets and try again.',
      });
      return;
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      res.status(429).json({
        error: 'AI analysis rate limit reached. Wait a moment and retry.',
      });
      return;
    }
    res.status(502).json({
      error: 'Unable to complete AI analysis right now. Please try again.',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MT30 TRADING server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
