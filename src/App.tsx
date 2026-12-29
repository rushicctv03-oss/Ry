import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  CandlestickChart,
  History,
  List,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AIAnalysisResult,
  Candle,
  ClosedTrade,
  DataFeedMode,
  IndicatorsState,
  MarketQuote,
  MarketStatusResponse,
  OrderSide,
  OrderType,
  PaperAccount,
  Position,
  PriceAlert,
  SymbolCode,
  Timeframe,
  ToastNotice,
} from './types/trading';
import {
  SYMBOL_LIST,
  SYMBOL_SPECS,
  TIMEFRAMES,
  TIMEFRAME_SECONDS,
  calculatePips,
  calculatePnl,
  calculateRequiredMargin,
  formatCurrency,
  formatPrice,
  generateDemoCandles,
  roundPrice,
} from './lib/markets';
import { buildIndicatorSnapshot } from './lib/indicators';
import { playAlertTone } from './lib/sound';
import {
  loadAccount,
  loadAlerts,
  loadHistory,
  loadPositions,
  loadPrefs,
  saveAccount,
  saveAlerts,
  saveHistory,
  savePositions,
  savePrefs,
} from './lib/storage';
import { TradingChart } from './components/TradingChart';
import { AIAnalysisPanel } from './components/AIAnalysisPanel';
import { OrderPanel, PrefillOrder } from './components/OrderPanel';
import { WatchlistAlertsPanel } from './components/WatchlistAlertsPanel';
import { HistoryPerformanceView } from './components/HistoryPerformanceView';
import { ResetAccountModal } from './components/ResetAccountModal';
import { ApiStatusModal } from './components/ApiStatusModal';

type MobileTab = 'chart' | 'ai' | 'trade' | 'markets' | 'history';
type DesktopPage = 'terminal' | 'markets' | 'history';
type DockTab = 'ai' | 'trade' | 'watchlist' | 'alerts';

function buildInitialQuotes(): Record<SymbolCode, MarketQuote> {
  const result = {} as Record<SymbolCode, MarketQuote>;
  const nowIso = new Date().toISOString();
  for (const sym of SYMBOL_LIST) {
    const spec = SYMBOL_SPECS[sym];
    const open = roundPrice(sym, spec.basePrice * 0.9965);
    const price = spec.basePrice;
    const half = spec.defaultSpread / 2;
    const sparkline = Array.from({ length: 18 }, (_, i) =>
      roundPrice(sym, open + (price - open) * (i / 17) + Math.sin(i * 0.9) * spec.basePrice * 0.0005)
    );
    result[sym] = {
      symbol: sym,
      bid: roundPrice(sym, price - half),
      ask: roundPrice(sym, price + half),
      price,
      open24h: open,
      high24h: roundPrice(sym, price * 1.003),
      low24h: roundPrice(sym, open * 0.9988),
      change: roundPrice(sym, price - open),
      changePct: ((price - open) / open) * 100,
      spread: spec.defaultSpread,
      timestamp: nowIso,
      source: 'Waiting for API...',
      mode: 'demo',
      status: 'DEMO',
      mappedSymbol: spec.brokerSymbolHint,
      xmAuthorized: false,
      error: null,
      sparkline,
    };
  }
  return result;
}

export default function App() {
  const initialPrefs = useMemo(() => loadPrefs(), []);

  const [symbol, setSymbol] = useState<SymbolCode>(initialPrefs.symbol);
  const [timeframe, setTimeframe] = useState<Timeframe>(initialPrefs.timeframe);
  const [indicators, setIndicators] = useState<IndicatorsState>(initialPrefs.indicators);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(initialPrefs.soundEnabled);
  const [favorites, setFavorites] = useState<SymbolCode[]>(initialPrefs.favorites);

  const [mobileTab, setMobileTab] = useState<MobileTab>('chart');
  const [desktopPage, setDesktopPage] = useState<DesktopPage>('terminal');
  const [dockTab, setDockTab] = useState<DockTab>('trade');

  const [quotes, setQuotes] = useState<Record<SymbolCode, MarketQuote>>(() => buildInitialQuotes());
  const [candlesByKey, setCandlesByKey] = useState<Record<string, Candle[]>>({});
  const [candleStatusByKey, setCandleStatusByKey] = useState<Record<string, 'LIVE' | 'DEMO'>>({});
  const [candleModeByKey, setCandleModeByKey] = useState<Record<string, DataFeedMode>>({});
  const [candleSourceByKey, setCandleSourceByKey] = useState<Record<string, string>>({});
  const [candleErrorByKey, setCandleErrorByKey] = useState<Record<string, string | null>>({});
  const [candleUpdatedByKey, setCandleUpdatedByKey] = useState<Record<string, string | null>>({});
  const [loadingCandles, setLoadingCandles] = useState(false);

  const [isRefreshingFeed, setIsRefreshingFeed] = useState(false);
  const [quoteApiError, setQuoteApiError] = useState<string | null>(null);
  const [lastQuoteCheckAt, setLastQuoteCheckAt] = useState<string | null>(null);

  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [apiStatus, setApiStatus] = useState<MarketStatusResponse | null>(null);
  const [apiStatusLoading, setApiStatusLoading] = useState(false);
  const [apiStatusError, setApiStatusError] = useState<string | null>(null);

  const [account, setAccount] = useState<PaperAccount>(() => loadAccount());
  const [positions, setPositions] = useState<Position[]>(() => loadPositions());
  const [history, setHistory] = useState<ClosedTrade[]>(() => loadHistory());
  const [alerts, setAlerts] = useState<PriceAlert[]>(() => loadAlerts());

  const [aiAnalysis, setAiAnalysis] = useState<AIAnalysisResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [showAILevels, setShowAILevels] = useState(true);

  const [prefillOrder, setPrefillOrder] = useState<PrefillOrder | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  // Fresh refs for tick evaluator & pollers
  const positionsRef = useRef(positions);
  const alertsRef = useRef(alerts);
  const soundRef = useRef(soundEnabled);
  const quotesRef = useRef(quotes);
  const symbolRef = useRef(symbol);
  const timeframeRef = useRef(timeframe);
  const candleStatusRef = useRef(candleStatusByKey);

  useEffect(() => {
    positionsRef.current = positions;
  }, [positions]);
  useEffect(() => {
    alertsRef.current = alerts;
  }, [alerts]);
  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);
  useEffect(() => {
    quotesRef.current = quotes;
  }, [quotes]);
  useEffect(() => {
    symbolRef.current = symbol;
  }, [symbol]);
  useEffect(() => {
    timeframeRef.current = timeframe;
  }, [timeframe]);
  useEffect(() => {
    candleStatusRef.current = candleStatusByKey;
  }, [candleStatusByKey]);

  // Persist user data locally
  useEffect(() => saveAccount(account), [account]);
  useEffect(() => savePositions(positions), [positions]);
  useEffect(() => saveHistory(history), [history]);
  useEffect(() => saveAlerts(alerts), [alerts]);
  useEffect(
    () => savePrefs({ symbol, timeframe, indicators, soundEnabled, favorites }),
    [symbol, timeframe, indicators, soundEnabled, favorites]
  );

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const pushToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ ...notice, id }, ...prev].slice(0, 3));
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4800);
  }, []);

  const activeKey = `${symbol}_${timeframe}`;
  const activeCandles = candlesByKey[activeKey] ?? [];
  const activeQuote = quotes[symbol];
  const activeCandleStatus: 'LIVE' | 'DEMO' = candleStatusByKey[activeKey] ?? 'DEMO';
  const activeMode: DataFeedMode = candleModeByKey[activeKey] ?? activeQuote.mode;
  const activeSource: string = candleSourceByKey[activeKey] ?? activeQuote.source;
  const activeCandleError = candleErrorByKey[activeKey] ?? null;
  const activeLastUpdated = candleUpdatedByKey[activeKey] ?? activeQuote.timestamp;

  // Overall truthful badge for the active market: LIVE only when actual verified quote is LIVE
  const activeBadgeStatus: 'LIVE' | 'DEMO' = activeQuote.status;

  // Indicators ALWAYS computed strictly from activeCandles (never synthetic when empty!)
  const indicatorSnapshot = useMemo(() => buildIndicatorSnapshot(activeCandles), [activeCandles]);

  // Derived account equity & margin
  const { equity, usedMargin, freeMargin, floatingPnl } = useMemo(() => {
    let floatSum = 0;
    let marginSum = 0;
    for (const pos of positions) {
      if (pos.status !== 'OPEN') continue;
      const q = quotes[pos.symbol];
      const mark = pos.side === 'BUY' ? q.bid : q.ask;
      floatSum += calculatePnl(pos.symbol, pos.side, pos.lots, pos.entryPrice, mark);
      marginSum += pos.marginUsed;
    }
    const eq = account.balance + floatSum;
    return {
      equity: eq,
      usedMargin: marginSum,
      freeMargin: Math.max(0, eq - marginSum),
      floatingPnl: floatSum,
    };
  }, [positions, quotes, account.balance]);

  // Close a position or cancel a pending limit order
  const closePosition = useCallback(
    (id: string, reason: 'Manual' | 'Stop Loss' | 'Take Profit' = 'Manual', overridePrice?: number) => {
      const target = positionsRef.current.find((p) => p.id === id);
      if (!target) return;

      if (target.status === 'PENDING') {
        setPositions((prev) => prev.filter((p) => p.id !== id));
        pushToast({
          title: 'Limit Order Cancelled',
          message: `${target.side} ${target.lots.toFixed(2)} ${target.symbol}`,
          tone: 'info',
        });
        return;
      }

      const q = quotesRef.current[target.symbol];
      const closePrice = roundPrice(
        target.symbol,
        overridePrice ?? (target.side === 'BUY' ? q.bid : q.ask)
      );
      const pnl = calculatePnl(target.symbol, target.side, target.lots, target.entryPrice, closePrice);
      const pips = calculatePips(target.symbol, target.side, target.entryPrice, closePrice);
      const nowIso = new Date().toISOString();
      const durationSec = Math.max(
        1,
        Math.round((Date.now() - new Date(target.openedAt).getTime()) / 1000)
      );
      const pnlPct = target.marginUsed > 0 ? (pnl / target.marginUsed) * 100 : 0;

      const closed: ClosedTrade = {
        id: target.id,
        symbol: target.symbol,
        side: target.side,
        lots: target.lots,
        entryPrice: target.entryPrice,
        closePrice,
        stopLoss: target.stopLoss,
        takeProfit: target.takeProfit,
        pnl,
        pnlPct,
        pips,
        exitReason: reason,
        openedAt: target.openedAt,
        closedAt: nowIso,
        durationSec,
        aiTag: target.aiTag,
      };

      setPositions((prev) => prev.filter((p) => p.id !== id));
      setHistory((prev) => [closed, ...prev]);
      setAccount((prev) => ({
        ...prev,
        balance: Number((prev.balance + pnl).toFixed(2)),
      }));

      if (soundRef.current) playAlertTone('close');
      pushToast({
        title: `${reason === 'Manual' ? 'Closed' : reason} · ${target.symbol}`,
        message: `${target.side} ${target.lots.toFixed(2)} lots ${formatCurrency(pnl, true)}`,
        tone: pnl >= 0 ? 'success' : 'danger',
      });
    },
    [pushToast]
  );

  // Evaluate SL/TP, pending limit orders, and price alerts whenever prices update
  const evaluateTriggers = useCallback(
    (updatedQuotes: Record<SymbolCode, MarketQuote>) => {
      const currentPositions = positionsRef.current;
      if (currentPositions.length > 0) {
        const toTriggerFill: string[] = [];
        const toClose: Array<{ id: string; reason: 'Stop Loss' | 'Take Profit'; price: number }> = [];

        for (const pos of currentPositions) {
          const q = updatedQuotes[pos.symbol];
          if (pos.status === 'PENDING') {
            if (pos.side === 'BUY' && q.ask <= pos.entryPrice) {
              toTriggerFill.push(pos.id);
            } else if (pos.side === 'SELL' && q.bid >= pos.entryPrice) {
              toTriggerFill.push(pos.id);
            }
          } else {
            const mark = pos.side === 'BUY' ? q.bid : q.ask;
            if (pos.stopLoss !== null) {
              if (pos.side === 'BUY' && mark <= pos.stopLoss) {
                toClose.push({ id: pos.id, reason: 'Stop Loss', price: pos.stopLoss });
                continue;
              }
              if (pos.side === 'SELL' && mark >= pos.stopLoss) {
                toClose.push({ id: pos.id, reason: 'Stop Loss', price: pos.stopLoss });
                continue;
              }
            }
            if (pos.takeProfit !== null) {
              if (pos.side === 'BUY' && mark >= pos.takeProfit) {
                toClose.push({ id: pos.id, reason: 'Take Profit', price: pos.takeProfit });
              } else if (pos.side === 'SELL' && mark <= pos.takeProfit) {
                toClose.push({ id: pos.id, reason: 'Take Profit', price: pos.takeProfit });
              }
            }
          }
        }

        if (toTriggerFill.length > 0) {
          setPositions((prev) =>
            prev.map((p) =>
              toTriggerFill.includes(p.id)
                ? { ...p, status: 'OPEN', openedAt: new Date().toISOString() }
                : p
            )
          );
          if (soundRef.current) playAlertTone('fill');
          pushToast({
            title: 'Limit Order Filled',
            message: `${toTriggerFill.length} pending order triggered.`,
            tone: 'info',
          });
        }

        for (const item of toClose) {
          closePosition(item.id, item.reason, item.price);
        }
      }

      const currentAlerts = alertsRef.current;
      if (currentAlerts.length > 0) {
        const triggered: PriceAlert[] = [];
        for (const alert of currentAlerts) {
          if (!alert.active || alert.triggered) continue;
          const p = updatedQuotes[alert.symbol].price;
          if (
            (alert.condition === 'ABOVE' && p >= alert.targetPrice) ||
            (alert.condition === 'BELOW' && p <= alert.targetPrice)
          ) {
            triggered.push(alert);
          }
        }
        if (triggered.length > 0) {
          const idSet = new Set(triggered.map((a) => a.id));
          const nowIso = new Date().toISOString();
          setAlerts((prev) =>
            prev.map((a) => (idSet.has(a.id) ? { ...a, triggered: true, triggeredAt: nowIso } : a))
          );
          if (soundRef.current) playAlertTone('alert');
          for (const a of triggered) {
            pushToast({
              title: `Price Alert · ${a.symbol}`,
              message: `Crossed ${a.condition.toLowerCase()} ${formatPrice(a.symbol, a.targetPrice)}${
                a.note ? ` (${a.note})` : ''
              }`,
              tone: 'warning',
            });
          }
        }
      }
    },
    [closePosition, pushToast]
  );

  // Fetch verified live quotes from server API
  const refreshLiveQuotes = useCallback(
    async (manual = false) => {
      if (manual) setIsRefreshingFeed(true);
      try {
        const res = await fetch(`/api/market/quotes${manual ? '?force=1' : ''}`);
        if (!res.ok) {
          const msg = `Market quote API returned HTTP ${res.status}.`;
          setQuoteApiError(msg);
          if (manual) {
            pushToast({ title: 'API Unavailable', message: msg, tone: 'danger' });
          }
          return;
        }

        const data = (await res.json()) as {
          quotes?: Record<
            string,
            {
              price: number | null;
              bid?: number | null;
              ask?: number | null;
              prevClose?: number | null;
              updatedAt: string | null;
              source: string;
              mappedSymbol?: string;
              mode: DataFeedMode;
              status: 'LIVE' | 'DEMO';
              xmAuthorized?: boolean;
              referencePrice?: number | null;
              error?: string | null;
            }
          >;
          errors?: Record<string, string>;
          fetchedAt?: string;
        };

        setLastQuoteCheckAt(data.fetchedAt || new Date().toISOString());
        const incomingMap = data.quotes ?? {};
        const errorMap = data.errors ?? {};

        let updatedRef = quotesRef.current;
        setQuotes((prev) => {
          const next = { ...prev };
          for (const sym of SYMBOL_LIST) {
            const incoming = incomingMap[sym];
            const prevQuote = prev[sym];
            const spec = SYMBOL_SPECS[sym];
            const half = spec.defaultSpread / 2;

            if (incoming && incoming.status === 'LIVE' && incoming.price !== null && incoming.price > 0) {
              const price = roundPrice(sym, incoming.price);
              const bid = incoming.bid && incoming.bid > 0 ? roundPrice(sym, incoming.bid) : roundPrice(sym, price - half);
              const ask = incoming.ask && incoming.ask > 0 ? roundPrice(sym, incoming.ask) : roundPrice(sym, price + half);
              const open24h =
                incoming.prevClose && incoming.prevClose > 0
                  ? roundPrice(sym, incoming.prevClose)
                  : prevQuote.status === 'LIVE'
                  ? prevQuote.open24h
                  : price;
              const change = roundPrice(sym, price - open24h);
              const changePct = open24h > 0 ? (change / open24h) * 100 : 0;
              const spark =
                prevQuote.status === 'LIVE'
                  ? [...(prevQuote.sparkline ?? []).slice(-17), price]
                  : [price];

              next[sym] = {
                ...prevQuote,
                price,
                bid,
                ask,
                spread: roundPrice(sym, Math.max(0, ask - bid)),
                open24h,
                high24h: prevQuote.status === 'LIVE' ? Math.max(prevQuote.high24h, price) : price,
                low24h: prevQuote.status === 'LIVE' ? Math.min(prevQuote.low24h, price) : price,
                change,
                changePct,
                timestamp: incoming.updatedAt || new Date().toISOString(),
                source: incoming.source,
                mappedSymbol: incoming.mappedSymbol || spec.brokerSymbolHint,
                mode: incoming.mode,
                status: 'LIVE',
                xmAuthorized: Boolean(incoming.xmAuthorized),
                referencePrice: incoming.referencePrice ?? null,
                error: null,
                sparkline: spark,
              };
            } else {
              // Explicitly mark DEMO when live feed failed or XM broker feed is unconfigured
              next[sym] = {
                ...prevQuote,
                source: incoming?.source || 'Demo Simulator',
                mappedSymbol: incoming?.mappedSymbol || spec.brokerSymbolHint,
                mode: 'demo',
                status: 'DEMO',
                xmAuthorized: false,
                referencePrice: incoming?.referencePrice ?? prevQuote.referencePrice ?? null,
                error: errorMap[sym] || incoming?.error || 'Live API unavailable.',
              };
            }
          }
          updatedRef = next;
          return next;
        });

        evaluateTriggers(updatedRef);

        // Surface real API errors cleanly without crying wolf over unconfigured optional XM feed unless manual
        const nonXmErrors = Object.entries(errorMap).filter(([k]) => k !== 'XAUUSDm');
        if (nonXmErrors.length > 0) {
          setQuoteApiError(nonXmErrors.map(([k, v]) => `${k}: ${v}`).join(' · '));
        } else {
          setQuoteApiError(null);
        }

        if (manual) {
          const liveCount = Object.values(incomingMap).filter((q) => q?.status === 'LIVE').length;
          pushToast({
            title: liveCount > 0 ? 'Live Feed Verified' : 'Live Feed Unavailable',
            message:
              liveCount > 0
                ? `${liveCount} market${liveCount > 1 ? 's' : ''} receiving verified live quotes. XAUUSDm is in DEMO mode.`
                : 'Could not reach live market APIs. Showing clearly labeled DEMO data.',
            tone: liveCount > 0 ? 'success' : 'danger',
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? `Network error: ${err.message}` : 'Unable to reach /api/market/quotes.';
        setQuoteApiError(msg);
        setQuotes((prev) => {
          const next = { ...prev };
          for (const sym of SYMBOL_LIST) {
            next[sym] = { ...prev[sym], status: 'DEMO', mode: 'demo', error: msg };
          }
          return next;
        });
        if (manual) {
          pushToast({ title: 'API Unreachable', message: msg, tone: 'danger' });
        }
      } finally {
        if (manual) setIsRefreshingFeed(false);
      }
    },
    [evaluateTriggers, pushToast]
  );

  // Load real OHLC candles strictly from backend API (never disguise fake bars as LIVE)
  const loadCandlesFor = useCallback(async (sym: SymbolCode, tf: Timeframe, force = false) => {
    const key = `${sym}_${tf}`;
    if (force) setLoadingCandles(true);
    try {
      const res = await fetch(
        `/api/market/candles?symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(tf)}${force ? '&force=1' : ''}`
      );
      const data = (await res.json()) as {
        mode?: DataFeedMode;
        status?: 'LIVE' | 'DEMO';
        source?: string;
        mappedSymbol?: string;
        updatedAt?: string | null;
        referencePrice?: number | null;
        candles?: Candle[] | null;
        error?: string | null;
      };

      if (res.ok && data.status === 'LIVE' && Array.isArray(data.candles) && data.candles.length > 0) {
        setCandlesByKey((prev) => ({ ...prev, [key]: data.candles as Candle[] }));
        setCandleStatusByKey((prev) => ({ ...prev, [key]: 'LIVE' }));
        setCandleModeByKey((prev) => ({ ...prev, [key]: data.mode || 'live_verified' }));
        setCandleSourceByKey((prev) => ({ ...prev, [key]: data.source || 'Verified OHLC' }));
        setCandleUpdatedByKey((prev) => ({ ...prev, [key]: data.updatedAt || new Date().toISOString() }));
        setCandleErrorByKey((prev) => ({ ...prev, [key]: null }));
        return;
      }

      // If XAUUSDm (no XM broker OHLC feed), generate clearly labeled DEMO candles so user can still practice paper trading
      if (sym === 'XAUUSDm') {
        const demoAnchor = data.referencePrice ?? quotesRef.current[sym].price;
        setCandlesByKey((prev) => {
          if (prev[key] && !force) return prev;
          return { ...prev, [key]: generateDemoCandles(sym, tf, demoAnchor) };
        });
        setCandleStatusByKey((prev) => ({ ...prev, [key]: 'DEMO' }));
        setCandleModeByKey((prev) => ({ ...prev, [key]: 'demo' }));
        setCandleSourceByKey((prev) => ({ ...prev, [key]: data.source || 'Demo Mode (Practice)' }));
        setCandleUpdatedByKey((prev) => ({ ...prev, [key]: new Date().toISOString() }));
        setCandleErrorByKey((prev) => ({
          ...prev,
          [key]:
            data.error ||
            'XAUUSDm is running in DEMO mode for practice until an authorized XM broker feed is connected.',
        }));
        return;
      }

      // For XAUUSD/XAGUSD/EURUSD when real OHLC API fails: do NOT fabricate fake candles as live!
      setCandleStatusByKey((prev) => ({ ...prev, [key]: 'DEMO' }));
      setCandleModeByKey((prev) => ({ ...prev, [key]: 'demo' }));
      setCandleSourceByKey((prev) => ({ ...prev, [key]: data.source || 'OHLC Feed Error' }));
      setCandleErrorByKey((prev) => ({
        ...prev,
        [key]: data.error || `Unable to load real OHLC candles for ${sym} ${tf}.`,
      }));
    } catch (err) {
      setCandleStatusByKey((prev) => ({ ...prev, [key]: 'DEMO' }));
      setCandleModeByKey((prev) => ({ ...prev, [key]: 'demo' }));
      setCandleErrorByKey((prev) => ({
        ...prev,
        [key]: err instanceof Error ? `OHLC network error: ${err.message}` : 'Failed to fetch OHLC candles.',
      }));
    } finally {
      if (force) setLoadingCandles(false);
    }
  }, []);

  // Verify all provider connections for the API Status modal
  const verifyApiStatus = useCallback(async (force = true) => {
    setApiStatusLoading(true);
    setApiStatusError(null);
    try {
      const res = await fetch(`/api/market/status${force ? '?force=1' : ''}`);
      if (!res.ok) {
        setApiStatusError(`Status endpoint returned HTTP ${res.status}.`);
        return;
      }
      const data = (await res.json()) as MarketStatusResponse;
      setApiStatus(data);
    } catch (err) {
      setApiStatusError(err instanceof Error ? err.message : 'Unable to reach server status endpoint.');
    } finally {
      setApiStatusLoading(false);
    }
  }, []);

  const openApiStatusModal = () => {
    setStatusModalOpen(true);
    void verifyApiStatus(true);
  };

  // Poll verified live quotes every 15s
  useEffect(() => {
    void refreshLiveQuotes(false);
    const poll = setInterval(() => void refreshLiveQuotes(false), 15_000);
    return () => clearInterval(poll);
  }, [refreshLiveQuotes]);

  // Load real OHLC candles immediately on symbol/timeframe change and poll every 45s
  useEffect(() => {
    void loadCandlesFor(symbol, timeframe, true);
    const pollCandles = setInterval(() => void loadCandlesFor(symbol, timeframe, false), 45_000);
    return () => clearInterval(pollCandles);
  }, [symbol, timeframe, loadCandlesFor]);

  // Simulated tick engine runs EXCLUSIVELY for symbols whose status === 'DEMO'
  // Verified LIVE symbols NEVER receive random drift or fabricated ticks!
  useEffect(() => {
    const tick = setInterval(() => {
      const currentQuotes = quotesRef.current;
      let anyDemoUpdated = false;
      const nextQuotes = { ...currentQuotes };

      for (const sym of SYMBOL_LIST) {
        const prev = currentQuotes[sym];
        if (prev.status === 'LIVE') {
          // Strictly forbid synthetic ticks on LIVE symbols
          continue;
        }
        anyDemoUpdated = true;
        const spec = SYMBOL_SPECS[sym];
        const drift = (Math.random() - 0.5) * 2 * prev.price * (spec.volatility * 0.25);
        const nextPrice = roundPrice(sym, Math.max(0.001, prev.price + drift));
        const half = spec.defaultSpread / 2;
        const change = roundPrice(sym, nextPrice - prev.open24h);
        nextQuotes[sym] = {
          ...prev,
          price: nextPrice,
          bid: roundPrice(sym, nextPrice - half),
          ask: roundPrice(sym, nextPrice + half),
          high24h: Math.max(prev.high24h, nextPrice),
          low24h: Math.min(prev.low24h, nextPrice),
          change,
          changePct: prev.open24h > 0 ? (change / prev.open24h) * 100 : 0,
          sparkline: [...(prev.sparkline ?? []).slice(-17), nextPrice],
          timestamp: new Date().toISOString(),
        };
      }

      if (!anyDemoUpdated) return;

      setQuotes(nextQuotes);
      evaluateTriggers(nextQuotes);

      // Update demo chart bar ONLY when active symbol/timeframe is genuinely DEMO
      const activeSym = symbolRef.current;
      const activeTf = timeframeRef.current;
      const key = `${activeSym}_${activeTf}`;
      if (candleStatusRef.current[key] === 'LIVE') {
        return;
      }
      if (activeSym !== 'XAUUSDm' && currentQuotes[activeSym].status === 'LIVE') {
        return;
      }

      const latestPrice = nextQuotes[activeSym].price;
      const stepSec = TIMEFRAME_SECONDS[activeTf];
      const bucketSec = Math.floor(Date.now() / 1000 / stepSec) * stepSec;

      setCandlesByKey((prev) => {
        const list = prev[key];
        if (!list || list.length === 0) return prev;
        const last = list[list.length - 1];
        if (bucketSec > last.time) {
          return {
            ...prev,
            [key]: [
              ...list.slice(-199),
              {
                time: bucketSec,
                open: last.close,
                high: Math.max(last.close, latestPrice),
                low: Math.min(last.close, latestPrice),
                close: latestPrice,
                volume: Math.round(10 + Math.random() * 40),
              },
            ],
          };
        }
        return {
          ...prev,
          [key]: [
            ...list.slice(0, -1),
            {
              ...last,
              high: Math.max(last.high, latestPrice),
              low: Math.min(last.low, latestPrice),
              close: latestPrice,
              volume: last.volume + Math.round(Math.random() * 12),
            },
          ],
        };
      });
    }, 1800);

    return () => clearInterval(tick);
  }, [evaluateTriggers]);

  const handleSelectSymbol = (sym: SymbolCode) => {
    setSymbol(sym);
    if (!isDesktop && mobileTab === 'markets') setMobileTab('chart');
    if (isDesktop && desktopPage === 'markets') setDesktopPage('terminal');
  };

  const handleToggleIndicator = (key: keyof IndicatorsState) => {
    setIndicators((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleRefreshAll = () => {
    void refreshLiveQuotes(true);
    void loadCandlesFor(symbol, timeframe, true);
  };

  const handleRunAIAnalysis = async () => {
    if (activeCandles.length < 20) {
      setAiError('Wait for OHLC candles to load before running AI technical analysis.');
      return;
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol,
          timeframe,
          currentPrice: activeQuote.price,
          dataSource: activeMode,
          indicators: indicatorSnapshot,
          recentCandles: activeCandles.slice(-24),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data?.error || 'Unable to generate AI analysis right now.');
        return;
      }
      setAiAnalysis(data as AIAnalysisResult);
      setShowAILevels(true);
      pushToast({
        title: `AI Signal · ${data.symbol} ${data.timeframe}`,
        message: `${data.signal} (${data.confidence}% confidence) · R:R ${data.riskRewardRatio}`,
        tone: data.signal === 'BUY' ? 'success' : data.signal === 'SELL' ? 'danger' : 'warning',
      });
    } catch {
      setAiError('Network error while requesting AI analysis. Please retry.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyAIToOrder = (result: AIAnalysisResult) => {
    const orderSide: OrderSide = result.signal === 'SELL' ? 'SELL' : 'BUY';
    setSymbol(result.symbol);
    setPrefillOrder({
      symbol: result.symbol,
      side: orderSide,
      type: result.signal === 'HOLD' ? 'LIMIT' : 'MARKET',
      entryPrice: result.entryPrice,
      stopLoss: result.stopLoss,
      takeProfit: result.takeProfit,
      aiTag: true,
      stamp: Date.now(),
    });
    if (isDesktop) {
      setDesktopPage('terminal');
      setDockTab('trade');
    } else {
      setMobileTab('trade');
    }
  };

  const handlePlaceOrder = (order: {
    symbol: SymbolCode;
    side: OrderSide;
    type: OrderType;
    lots: number;
    entryPrice: number;
    stopLoss: number | null;
    takeProfit: number | null;
    leverage: number;
    aiTag?: boolean;
  }): string | null => {
    const spec = SYMBOL_SPECS[order.symbol];
    if (order.lots < spec.minLot || order.lots > spec.maxLot) {
      return `Volume must be between ${spec.minLot} and ${spec.maxLot} lots.`;
    }
    if (order.stopLoss !== null) {
      if (order.side === 'BUY' && order.stopLoss >= order.entryPrice) {
        return 'BUY Stop Loss must be below entry price.';
      }
      if (order.side === 'SELL' && order.stopLoss <= order.entryPrice) {
        return 'SELL Stop Loss must be above entry price.';
      }
    }
    if (order.takeProfit !== null) {
      if (order.side === 'BUY' && order.takeProfit <= order.entryPrice) {
        return 'BUY Take Profit must be above entry price.';
      }
      if (order.side === 'SELL' && order.takeProfit >= order.entryPrice) {
        return 'SELL Take Profit must be below entry price.';
      }
    }

    const reqMargin = calculateRequiredMargin(order.symbol, order.lots, order.entryPrice, order.leverage);
    if (reqMargin > freeMargin) {
      return `Insufficient free margin. Need ${formatCurrency(reqMargin)}.`;
    }

    const newPos: Position = {
      id: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol: order.symbol,
      side: order.side,
      type: order.type,
      lots: order.lots,
      entryPrice: order.entryPrice,
      stopLoss: order.stopLoss,
      takeProfit: order.takeProfit,
      leverage: order.leverage,
      marginUsed: reqMargin,
      openedAt: new Date().toISOString(),
      status: order.type === 'LIMIT' ? 'PENDING' : 'OPEN',
      aiTag: order.aiTag,
    };

    setPositions((prev) => [newPos, ...prev]);
    if (soundEnabled) playAlertTone('fill');
    pushToast({
      title: order.type === 'LIMIT' ? 'Pending Order Placed' : 'Position Opened',
      message: `${order.side} ${order.lots.toFixed(2)} ${order.symbol} @ ${formatPrice(order.symbol, order.entryPrice)}`,
      tone: order.side === 'BUY' ? 'success' : 'danger',
    });
    return null;
  };

  const handleCloseAll = () => {
    const open = positionsRef.current.filter((p) => p.status === 'OPEN');
    for (const p of open) closePosition(p.id, 'Manual');
  };

  const handleUpdateSLTP = (id: string, sl: number | null, tp: number | null) => {
    setPositions((prev) => prev.map((p) => (p.id === id ? { ...p, stopLoss: sl, takeProfit: tp } : p)));
    pushToast({ title: 'SL/TP Updated', message: 'Position risk levels saved.', tone: 'info' });
  };

  const handleCreateAlert = (input: {
    symbol: SymbolCode;
    condition: 'ABOVE' | 'BELOW';
    targetPrice: number;
    note: string;
  }) => {
    const newAlert: PriceAlert = {
      id: `al-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      symbol: input.symbol,
      condition: input.condition,
      targetPrice: roundPrice(input.symbol, input.targetPrice),
      note: input.note,
      active: true,
      triggered: false,
      createdAt: new Date().toISOString(),
    };
    setAlerts((prev) => [newAlert, ...prev]);
    pushToast({
      title: 'Price Alert Created',
      message: `${input.symbol} ${input.condition.toLowerCase()} ${formatPrice(input.symbol, input.targetPrice)}`,
      tone: 'info',
    });
  };

  const handleResetAccount = (startingBalance: number, leverage: number, clearHistory: boolean) => {
    setAccount({
      startingBalance,
      balance: startingBalance,
      leverage,
      createdAt: new Date().toISOString(),
    });
    if (clearHistory) {
      setPositions([]);
      setHistory([]);
    }
    pushToast({
      title: 'Paper Account Reset',
      message: `Virtual balance set to ${formatCurrency(startingBalance)} (1:${leverage}).`,
      tone: 'success',
    });
  };

  const handleQuickSide = (side: OrderSide) => {
    setPrefillOrder({
      symbol,
      side,
      type: 'MARKET',
      entryPrice: side === 'BUY' ? activeQuote.ask : activeQuote.bid,
      stopLoss: null,
      takeProfit: null,
      stamp: Date.now(),
    });
    if (isDesktop) setDockTab('trade');
    else setMobileTab('trade');
  };

  const positiveChange = activeQuote.change >= 0;
  const activePositionsCount = positions.filter((p) => p.status === 'OPEN').length;
  const activeAlertsCount = alerts.filter((a) => a.active && !a.triggered).length;
  const formattedUpdated = activeLastUpdated
    ? new Date(activeLastUpdated).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '—';

  const activeBannerError =
    symbol === 'XAUUSDm' && activeQuote.status === 'DEMO'
      ? activeQuote.error || 'XAUUSDm is running in DEMO mode for practice until an authorized XM broker feed is connected.'
      : activeCandleError || quoteApiError;

  return (
    <div className="min-h-screen h-[100dvh] flex flex-col bg-[#05080F] text-[#ECF2FA] overflow-hidden">
      {/* Top Bar — existing dark UI preserved, now with truthful LIVE/DEMO button opening API Status */}
      <header className="h-[52px] lg:h-[58px] shrink-0 px-4 lg:px-6 bg-[#070C17] border-b border-[#162238] flex items-center justify-between gap-4 lg:gap-8 z-30">
        <button
          type="button"
          onClick={() => {
            setDesktopPage('terminal');
            setMobileTab('chart');
          }}
          className="text-base lg:text-lg font-display font-bold tracking-tight text-[#ECF2FA] whitespace-nowrap shrink-0"
        >
          MT30 <span className="text-[#00E88F]">TRADING</span>
        </button>

        <nav className="hidden lg:flex items-center gap-7 text-sm font-medium">
          {(
            [
              { id: 'terminal', label: 'Terminal' },
              { id: 'markets', label: 'Markets' },
              { id: 'history', label: 'History' },
            ] as const
          ).map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => setDesktopPage(nav.id)}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                desktopPage === nav.id
                  ? 'text-[#ECF2FA] border-[#00E88F]'
                  : 'text-[#8CA0BC] border-transparent hover:text-[#ECF2FA]'
              }`}
            >
              {nav.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openApiStatusModal}
            aria-label="Open API connection status"
            className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-mono font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              activeBadgeStatus === 'LIVE'
                ? 'bg-[#00E88F]/10 border-[#00E88F]/40 text-[#00E88F] hover:bg-[#00E88F]/20'
                : 'bg-[#F5B73B]/10 border-[#F5B73B]/40 text-[#F5B73B] hover:bg-[#F5B73B]/20'
            }`}
          >
            {activeBadgeStatus === 'LIVE' ? (
              <Wifi className="w-3.5 h-3.5" />
            ) : (
              <WifiOff className="w-3.5 h-3.5" />
            )}
            <span>{activeBadgeStatus}</span>
          </button>

          <button
            type="button"
            onClick={() => setResetModalOpen(true)}
            className="hidden lg:flex items-center gap-2 min-h-[36px] px-3.5 rounded-lg bg-[#0F1729] hover:bg-[#162238] border border-[#223250] text-xs font-mono tabular-nums text-[#ECF2FA] transition-colors whitespace-nowrap shrink-0"
          >
            <Wallet className="w-3.5 h-3.5 text-[#00E88F]" />
            <span>{formatCurrency(equity)}</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {isDesktop ? (
          desktopPage === 'terminal' ? (
            <div className="flex-1 min-h-0 flex overflow-hidden">
              {/* Left Chart Column */}
              <div className="flex-1 min-w-0 flex flex-col overflow-y-auto bg-[#05080F]">
                {/* Market Header */}
                <div className="px-5 py-3 bg-[#080D18] border-b border-[#162238] flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-1 p-1 bg-[#05080F] border border-[#162238] rounded-lg">
                      {(['XAUUSD', 'XAUUSDm'] as SymbolCode[]).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => handleSelectSymbol(s)}
                          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            symbol === s
                              ? 'bg-[#00E88F] text-[#03140D]'
                              : 'text-[#9BB0CB] hover:text-[#ECF2FA]'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                      {symbol !== 'XAUUSD' && symbol !== 'XAUUSDm' && (
                        <span className="px-3 py-1.5 rounded-md text-xs font-semibold bg-[#00E88F] text-[#03140D] whitespace-nowrap shrink-0">
                          {symbol}
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline gap-3 font-mono tabular-nums">
                      <span className="text-2xl font-bold text-[#ECF2FA]">
                        {formatPrice(symbol, activeQuote.price)}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          positiveChange ? 'text-[#00E88F]' : 'text-[#FF4D6A]'
                        }`}
                      >
                        {positiveChange ? '+' : ''}
                        {formatPrice(symbol, activeQuote.change)} ({positiveChange ? '+' : ''}
                        {activeQuote.changePct.toFixed(2)}%)
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleRefreshAll}
                      className="text-xs font-mono tabular-nums text-[#9BB0CB] hover:text-[#ECF2FA] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingFeed || loadingCandles ? 'animate-spin text-[#00E88F]' : ''}`} />
                      <span>
                        <span className={activeBadgeStatus === 'LIVE' ? 'text-[#00E88F] font-semibold' : 'text-[#F5B73B] font-semibold'}>
                          {activeBadgeStatus}
                        </span>{' '}
                        · {activeQuote.source} · {formattedUpdated}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-4 text-[11px] font-mono tabular-nums text-[#7E91AC]">
                    <span>
                      Spread <span className="text-[#ECF2FA]">{formatPrice(symbol, activeQuote.spread)}</span>
                    </span>
                    {symbol === 'XAUUSDm' && activeQuote.referencePrice ? (
                      <span>
                        Spot Ref{' '}
                        <span className="text-[#9BB0CB]">
                          {formatPrice('XAUUSD', activeQuote.referencePrice)}
                        </span>
                      </span>
                    ) : (
                      <>
                        <span>
                          H <span className="text-[#ECF2FA]">{formatPrice(symbol, activeQuote.high24h)}</span>
                        </span>
                        <span>
                          L <span className="text-[#ECF2FA]">{formatPrice(symbol, activeQuote.low24h)}</span>
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Explicit API / XM Unverified Warning Banner */}
                {activeBannerError && (
                  <div className="px-5 py-2 bg-[#F5B73B]/10 border-b border-[#F5B73B]/30 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 text-[#FBE1A6] min-w-0">
                      <AlertTriangle className="w-3.5 h-3.5 text-[#F5B73B] shrink-0" />
                      <span className="truncate">{activeBannerError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={openApiStatusModal}
                      className="text-[#F5B73B] hover:text-[#FFD166] font-medium whitespace-nowrap shrink-0 underline underline-offset-2"
                    >
                      API Status
                    </button>
                  </div>
                )}

                {/* Timeframes & Indicators Toolbar */}
                <div className="px-5 py-2 bg-[#060A13] border-b border-[#162238] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1">
                    {TIMEFRAMES.map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        onClick={() => setTimeframe(tf)}
                        className={`min-h-[32px] px-3 rounded-md text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 ${
                          timeframe === tf
                            ? 'bg-[#0F1729] text-[#00E88F] border border-[#00E88F]/40'
                            : 'text-[#8CA0BC] hover:text-[#ECF2FA] border border-transparent'
                        }`}
                      >
                        {tf}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#7E91AC] mr-1" />
                    {(
                      [
                        { key: 'ema20', label: 'EMA 20', color: 'text-[#38BDF8] border-[#38BDF8]/40 bg-[#38BDF8]/10' },
                        { key: 'ema50', label: 'EMA 50', color: 'text-[#A78BFA] border-[#A78BFA]/40 bg-[#A78BFA]/10' },
                        { key: 'rsi', label: 'RSI 14', color: 'text-[#F5B73B] border-[#F5B73B]/40 bg-[#F5B73B]/10' },
                        { key: 'macd', label: 'MACD', color: 'text-[#00E88F] border-[#00E88F]/40 bg-[#00E88F]/10' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => handleToggleIndicator(item.key)}
                        className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-mono font-medium border transition-colors whitespace-nowrap shrink-0 ${
                          indicators[item.key]
                            ? item.color
                            : 'text-[#7E91AC] border-[#162238] hover:text-[#ECF2FA]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Candlestick Chart */}
                <TradingChart
                  symbol={symbol}
                  timeframe={timeframe}
                  candles={activeCandles}
                  indicators={indicators}
                  showAILevels={showAILevels}
                  aiAnalysis={aiAnalysis}
                  openPositions={positions}
                  alerts={alerts}
                  feedStatus={activeCandleStatus}
                  feedSource={activeSource}
                  candleError={activeCandleError}
                  loadingCandles={loadingCandles && activeCandles.length === 0}
                  chartHeight={indicators.rsi && indicators.macd ? 360 : indicators.rsi || indicators.macd ? 420 : 500}
                />

                {/* Bottom Open Positions Strip */}
                <div className="border-t border-[#162238] bg-[#070C17] flex-1 min-h-[150px]">
                  <div className="px-5 py-2.5 border-b border-[#162238] flex items-center justify-between text-xs">
                    <div className="flex flex-wrap items-center gap-4 font-medium">
                      <span className="text-[#ECF2FA]">Open Positions ({activePositionsCount})</span>
                      <span className="font-mono tabular-nums text-[#7E91AC]">
                        Floating{' '}
                        <span
                          className={
                            floatingPnl > 0
                              ? 'text-[#00E88F]'
                              : floatingPnl < 0
                              ? 'text-[#FF4D6A]'
                              : 'text-[#9BB0CB]'
                          }
                        >
                          {formatCurrency(floatingPnl, true)}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-[#7E91AC]">
                        Margin {formatCurrency(usedMargin)} / Free {formatCurrency(freeMargin)}
                      </span>
                    </div>
                    {activePositionsCount > 1 && (
                      <button
                        type="button"
                        onClick={handleCloseAll}
                        className="text-[#FF4D6A] hover:text-[#FF788E] font-medium"
                      >
                        Close All
                      </button>
                    )}
                  </div>

                  {positions.length === 0 ? (
                    <div className="px-5 py-6 text-xs text-[#7E91AC]">
                      No active paper positions. Place a Buy or Sell order from the right panel or run AI analysis to generate Entry, Stop Loss, and Take Profit levels.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="text-[#7E91AC] border-b border-[#162238]">
                          <tr>
                            <th className="py-2 px-5 font-medium">Symbol</th>
                            <th className="py-2 px-3 font-medium">Side</th>
                            <th className="py-2 px-3 font-medium text-right">Lots</th>
                            <th className="py-2 px-3 font-medium text-right">Entry</th>
                            <th className="py-2 px-3 font-medium text-right">Mark</th>
                            <th className="py-2 px-3 font-medium text-right">SL / TP</th>
                            <th className="py-2 px-3 font-medium text-right">P&L</th>
                            <th className="py-2 px-5 font-medium text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#162238] font-mono tabular-nums">
                          {positions.map((pos) => {
                            const q = quotes[pos.symbol];
                            const mark = pos.side === 'BUY' ? q.bid : q.ask;
                            const pnl =
                              pos.status === 'OPEN'
                                ? calculatePnl(pos.symbol, pos.side, pos.lots, pos.entryPrice, mark)
                                : 0;
                            return (
                              <tr key={pos.id} className="hover:bg-[#0F1729]">
                                <td className="py-2.5 px-5 font-sans font-semibold text-[#ECF2FA]">
                                  <button type="button" onClick={() => handleSelectSymbol(pos.symbol)}>
                                    {pos.symbol}
                                  </button>
                                </td>
                                <td
                                  className={`py-2.5 px-3 font-semibold ${
                                    pos.side === 'BUY' ? 'text-[#00E88F]' : 'text-[#FF4D6A]'
                                  }`}
                                >
                                  {pos.status === 'PENDING' ? `${pos.side} LIMIT` : pos.side}
                                </td>
                                <td className="py-2.5 px-3 text-right">{pos.lots.toFixed(2)}</td>
                                <td className="py-2.5 px-3 text-right text-[#9BB0CB]">
                                  {formatPrice(pos.symbol, pos.entryPrice)}
                                </td>
                                <td className="py-2.5 px-3 text-right text-[#ECF2FA]">
                                  {pos.status === 'OPEN' ? formatPrice(pos.symbol, mark) : '—'}
                                </td>
                                <td className="py-2.5 px-3 text-right text-[#9BB0CB]">
                                  {pos.stopLoss ? formatPrice(pos.symbol, pos.stopLoss) : '—'} /{' '}
                                  {pos.takeProfit ? formatPrice(pos.symbol, pos.takeProfit) : '—'}
                                </td>
                                <td
                                  className={`py-2.5 px-3 text-right font-semibold ${
                                    pos.status === 'PENDING'
                                      ? 'text-[#F5B73B]'
                                      : pnl >= 0
                                      ? 'text-[#00E88F]'
                                      : 'text-[#FF4D6A]'
                                  }`}
                                >
                                  {pos.status === 'PENDING' ? 'Waiting' : formatCurrency(pnl, true)}
                                </td>
                                <td className="py-2.5 px-5 text-right font-sans">
                                  <button
                                    type="button"
                                    onClick={() => closePosition(pos.id)}
                                    className="text-[#FF4D6A] hover:text-[#FF788E] font-medium"
                                  >
                                    {pos.status === 'PENDING' ? 'Cancel' : 'Close'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Docked Panel */}
              <aside className="w-[376px] xl:w-[404px] shrink-0 border-l border-[#162238] bg-[#0A101D] flex flex-col overflow-hidden">
                <div className="grid grid-cols-4 border-b border-[#162238] bg-[#070C17] shrink-0">
                  {(
                    [
                      { id: 'trade', label: 'Trade' },
                      { id: 'ai', label: 'AI Signal' },
                      { id: 'watchlist', label: 'Watch' },
                      { id: 'alerts', label: `Alerts${activeAlertsCount ? ` (${activeAlertsCount})` : ''}` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setDockTab(tab.id)}
                      className={`min-h-[44px] text-xs font-medium border-b-2 transition-colors whitespace-nowrap px-1 ${
                        dockTab === tab.id
                          ? 'text-[#00E88F] border-[#00E88F] bg-[#0A101D]'
                          : 'text-[#7E91AC] border-transparent hover:text-[#ECF2FA]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex-1 min-h-0 overflow-hidden">
                  {dockTab === 'trade' && (
                    <OrderPanel
                      symbol={symbol}
                      quotes={quotes}
                      account={account}
                      equity={equity}
                      usedMargin={usedMargin}
                      freeMargin={freeMargin}
                      positions={positions}
                      prefill={prefillOrder}
                      onPlaceOrder={handlePlaceOrder}
                      onClosePosition={(id) => closePosition(id, 'Manual')}
                      onCloseAll={handleCloseAll}
                      onUpdateSLTP={handleUpdateSLTP}
                      onOpenResetModal={() => setResetModalOpen(true)}
                      onSelectSymbol={handleSelectSymbol}
                    />
                  )}
                  {dockTab === 'ai' && (
                    <AIAnalysisPanel
                      symbol={symbol}
                      timeframe={timeframe}
                      currentPrice={activeQuote.price}
                      dataMode={activeMode}
                      snapshot={indicatorSnapshot}
                      analysis={aiAnalysis}
                      loading={aiLoading}
                      error={aiError}
                      showOnChart={showAILevels}
                      onToggleShowOnChart={() => setShowAILevels((v) => !v)}
                      onAnalyze={() => void handleRunAIAnalysis()}
                      onApplyToOrder={handleApplyAIToOrder}
                    />
                  )}
                  {(dockTab === 'watchlist' || dockTab === 'alerts') && (
                    <WatchlistAlertsPanel
                      activeSymbol={symbol}
                      quotes={quotes}
                      favorites={favorites}
                      alerts={alerts}
                      soundEnabled={soundEnabled}
                      defaultSubTab={dockTab === 'alerts' ? 'alerts' : 'watchlist'}
                      onSelectSymbol={handleSelectSymbol}
                      onToggleFavorite={(sym) =>
                        setFavorites((prev) =>
                          prev.includes(sym) ? prev.filter((x) => x !== sym) : [...prev, sym]
                        )
                      }
                      onCreateAlert={handleCreateAlert}
                      onDeleteAlert={(id) => setAlerts((prev) => prev.filter((a) => a.id !== id))}
                      onResetAlert={(id) =>
                        setAlerts((prev) =>
                          prev.map((a) => (a.id === id ? { ...a, triggered: false, triggeredAt: undefined } : a))
                        )
                      }
                      onToggleSound={() => setSoundEnabled((v) => !v)}
                    />
                  )}
                </div>
              </aside>
            </div>
          ) : desktopPage === 'markets' ? (
            <div className="flex-1 overflow-y-auto p-6 max-w-4xl w-full mx-auto">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-display font-bold text-[#ECF2FA]">
                    Markets & Price Alerts
                  </h1>
                  <p className="text-xs text-[#7E91AC] mt-0.5">
                    Select XAUUSD or XAUUSDm to open the terminal chart. Tap API Status to verify live data sources.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openApiStatusModal}
                  className="min-h-[38px] px-3.5 rounded-lg border border-[#162238] bg-[#0A101D] hover:bg-[#0F1729] text-xs font-medium text-[#ECF2FA] whitespace-nowrap"
                >
                  Check API Status
                </button>
              </div>
              <div className="rounded-2xl border border-[#162238] overflow-hidden min-h-[540px]">
                <WatchlistAlertsPanel
                  activeSymbol={symbol}
                  quotes={quotes}
                  favorites={favorites}
                  alerts={alerts}
                  soundEnabled={soundEnabled}
                  onSelectSymbol={handleSelectSymbol}
                  onToggleFavorite={(sym) =>
                    setFavorites((prev) =>
                      prev.includes(sym) ? prev.filter((x) => x !== sym) : [...prev, sym]
                    )
                  }
                  onCreateAlert={handleCreateAlert}
                  onDeleteAlert={(id) => setAlerts((prev) => prev.filter((a) => a.id !== id))}
                  onResetAlert={(id) =>
                    setAlerts((prev) =>
                      prev.map((a) => (a.id === id ? { ...a, triggered: false, triggeredAt: undefined } : a))
                    )
                  }
                  onToggleSound={() => setSoundEnabled((v) => !v)}
                />
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              <HistoryPerformanceView
                account={account}
                equity={equity}
                usedMargin={usedMargin}
                freeMargin={freeMargin}
                history={history}
                onOpenResetModal={() => setResetModalOpen(true)}
                onStartTrading={() => {
                  setDesktopPage('terminal');
                  setDockTab('trade');
                }}
              />
            </div>
          )
        ) : (
          /* MOBILE ANDROID-FIRST VIEW */
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden pb-[60px]">
            {mobileTab === 'chart' && (
              <div className="flex-1 overflow-y-auto">
                <div className="px-4 py-3 bg-[#080D18] border-b border-[#162238] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 p-1 bg-[#05080F] border border-[#162238] rounded-lg">
                      {(['XAUUSD', 'XAUUSDm'] as SymbolCode[]).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => handleSelectSymbol(s)}
                          className={`min-h-[34px] px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                            symbol === s ? 'bg-[#00E88F] text-[#03140D]' : 'text-[#9BB0CB]'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                      {symbol !== 'XAUUSD' && symbol !== 'XAUUSDm' && (
                        <span className="min-h-[34px] px-3 flex items-center rounded-md text-xs font-semibold bg-[#00E88F] text-[#03140D] whitespace-nowrap">
                          {symbol}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleRefreshAll}
                      aria-label="Refresh market feed"
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border border-[#162238] bg-[#060A13] text-[#9BB0CB]"
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${isRefreshingFeed || loadingCandles ? 'animate-spin text-[#00E88F]' : ''}`}
                      />
                    </button>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                    <div>
                      <span className="text-2xl font-bold text-[#ECF2FA]">
                        {formatPrice(symbol, activeQuote.price)}
                      </span>
                      <span
                        className={`ml-2 text-xs font-medium ${
                          positiveChange ? 'text-[#00E88F]' : 'text-[#FF4D6A]'
                        }`}
                      >
                        {positiveChange ? '+' : ''}
                        {activeQuote.changePct.toFixed(2)}%
                      </span>
                    </div>
                    <span className="text-[11px] text-[#7E91AC]">{formattedUpdated}</span>
                  </div>
                </div>

                {/* Mobile Error / XM Status Notice */}
                {activeBannerError && (
                  <div className="px-3.5 py-2 bg-[#F5B73B]/10 border-b border-[#F5B73B]/30 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#FBE1A6] truncate">{activeBannerError}</span>
                    <button
                      type="button"
                      onClick={openApiStatusModal}
                      className="text-[#F5B73B] font-semibold underline shrink-0"
                    >
                      Status
                    </button>
                  </div>
                )}

                {/* Timeframe Strip */}
                <div className="px-3 py-2 bg-[#060A13] border-b border-[#162238] flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {TIMEFRAMES.map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTimeframe(tf)}
                      className={`min-h-[38px] min-w-[46px] px-2.5 rounded-lg text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 ${
                        timeframe === tf
                          ? 'bg-[#0F1729] text-[#00E88F] border border-[#00E88F]/45'
                          : 'text-[#8CA0BC] border border-transparent'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>

                {/* Indicators Toggle Strip */}
                <div className="px-3 py-2 bg-[#060A13] border-b border-[#162238] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {(
                    [
                      { key: 'ema20', label: 'EMA 20', active: 'text-[#38BDF8] border-[#38BDF8]/50 bg-[#38BDF8]/10' },
                      { key: 'ema50', label: 'EMA 50', active: 'text-[#A78BFA] border-[#A78BFA]/50 bg-[#A78BFA]/10' },
                      { key: 'rsi', label: 'RSI 14', active: 'text-[#F5B73B] border-[#F5B73B]/50 bg-[#F5B73B]/10' },
                      { key: 'macd', label: 'MACD', active: 'text-[#00E88F] border-[#00E88F]/50 bg-[#00E88F]/10' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleToggleIndicator(item.key)}
                      className={`min-h-[34px] px-2.5 rounded-md text-[11px] font-mono font-medium border whitespace-nowrap shrink-0 ${
                        indicators[item.key] ? item.active : 'text-[#7E91AC] border-[#162238]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Candlestick Chart */}
                <TradingChart
                  symbol={symbol}
                  timeframe={timeframe}
                  candles={activeCandles}
                  indicators={indicators}
                  showAILevels={showAILevels}
                  aiAnalysis={aiAnalysis}
                  openPositions={positions}
                  alerts={alerts}
                  feedStatus={activeCandleStatus}
                  feedSource={activeSource}
                  candleError={activeCandleError}
                  loadingCandles={loadingCandles && activeCandles.length === 0}
                  chartHeight={310}
                />
              </div>
            )}

            {mobileTab === 'ai' && (
              <div className="flex-1 min-h-0 overflow-hidden">
                <AIAnalysisPanel
                  symbol={symbol}
                  timeframe={timeframe}
                  currentPrice={activeQuote.price}
                  dataMode={activeMode}
                  snapshot={indicatorSnapshot}
                  analysis={aiAnalysis}
                  loading={aiLoading}
                  error={aiError}
                  showOnChart={showAILevels}
                  onToggleShowOnChart={() => setShowAILevels((v) => !v)}
                  onAnalyze={() => void handleRunAIAnalysis()}
                  onApplyToOrder={handleApplyAIToOrder}
                />
              </div>
            )}

            {mobileTab === 'trade' && (
              <div className="flex-1 min-h-0 overflow-hidden">
                <OrderPanel
                  symbol={symbol}
                  quotes={quotes}
                  account={account}
                  equity={equity}
                  usedMargin={usedMargin}
                  freeMargin={freeMargin}
                  positions={positions}
                  prefill={prefillOrder}
                  onPlaceOrder={handlePlaceOrder}
                  onClosePosition={(id) => closePosition(id, 'Manual')}
                  onCloseAll={handleCloseAll}
                  onUpdateSLTP={handleUpdateSLTP}
                  onOpenResetModal={() => setResetModalOpen(true)}
                  onSelectSymbol={handleSelectSymbol}
                />
              </div>
            )}

            {mobileTab === 'markets' && (
              <div className="flex-1 min-h-0 overflow-hidden">
                <WatchlistAlertsPanel
                  activeSymbol={symbol}
                  quotes={quotes}
                  favorites={favorites}
                  alerts={alerts}
                  soundEnabled={soundEnabled}
                  onSelectSymbol={handleSelectSymbol}
                  onToggleFavorite={(sym) =>
                    setFavorites((prev) =>
                      prev.includes(sym) ? prev.filter((x) => x !== sym) : [...prev, sym]
                    )
                  }
                  onCreateAlert={handleCreateAlert}
                  onDeleteAlert={(id) => setAlerts((prev) => prev.filter((a) => a.id !== id))}
                  onResetAlert={(id) =>
                    setAlerts((prev) =>
                      prev.map((a) => (a.id === id ? { ...a, triggered: false, triggeredAt: undefined } : a))
                    )
                  }
                  onToggleSound={() => setSoundEnabled((v) => !v)}
                />
              </div>
            )}

            {mobileTab === 'history' && (
              <div className="flex-1 overflow-y-auto">
                <HistoryPerformanceView
                  account={account}
                  equity={equity}
                  usedMargin={usedMargin}
                  freeMargin={freeMargin}
                  history={history}
                  onOpenResetModal={() => setResetModalOpen(true)}
                  onStartTrading={() => setMobileTab('trade')}
                />
              </div>
            )}
          </div>
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation */}
      {!isDesktop && (
        <nav
          aria-label="Primary mobile navigation"
          className="fixed bottom-0 left-0 right-0 z-40 h-[60px] pb-safe bg-[#070C17]/95 backdrop-blur-md border-t border-[#162238] grid grid-cols-5 items-center"
        >
          {(
            [
              { id: 'chart', label: 'Chart', Icon: CandlestickChart },
              { id: 'ai', label: 'AI Signal', Icon: Sparkles },
              { id: 'trade', label: 'Trade', Icon: BarChart3, badge: activePositionsCount },
              { id: 'markets', label: 'Markets', Icon: List, badge: activeAlertsCount },
              { id: 'history', label: 'History', Icon: History },
            ] as Array<{
              id: MobileTab;
              label: string;
              Icon: React.ComponentType<{ className?: string }>;
              badge?: number;
            }>
          ).map(({ id, label, Icon, badge }) => {
            const active = mobileTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setMobileTab(id)}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#00E88F]' : 'text-[#7E91AC]'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {badge && badge > 0 ? (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#00E88F] text-[#03140D] text-[9px] font-mono font-bold flex items-center justify-center">
                      {badge}
                    </span>
                  ) : null}
                </div>
                <span className="text-[10px] font-medium tracking-tight leading-none">{label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Toast Notifications */}
      <div className="fixed top-[60px] right-3 left-3 sm:left-auto sm:w-[340px] z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto p-3 rounded-xl border bg-[#0A101D]/95 backdrop-blur-md shadow-xl flex items-start justify-between gap-2 ${
              toast.tone === 'success'
                ? 'border-[#00E88F]/50'
                : toast.tone === 'danger'
                ? 'border-[#FF4D6A]/50'
                : toast.tone === 'warning'
                ? 'border-[#F5B73B]/50'
                : 'border-[#223250]'
            }`}
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#ECF2FA] flex items-center gap-1.5">
                {toast.tone === 'warning' && <Bell className="w-3.5 h-3.5 text-[#F5B73B] shrink-0" />}
                <span className="truncate">{toast.title}</span>
              </div>
              <p className="text-[11px] text-[#9BB0CB] mt-0.5 leading-snug">{toast.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== toast.id))}
              aria-label="Dismiss notification"
              className="text-[#7E91AC] hover:text-[#ECF2FA] p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      {/* Modals */}
      <ResetAccountModal
        open={resetModalOpen}
        currentBalance={account.balance}
        currentLeverage={account.leverage}
        onClose={() => setResetModalOpen(false)}
        onReset={handleResetAccount}
      />
      <ApiStatusModal
        open={statusModalOpen}
        status={apiStatus}
        loading={apiStatusLoading}
        error={apiStatusError}
        onClose={() => setStatusModalOpen(false)}
        onVerify={() => void verifyApiStatus(true)}
      />
      {/* Suppress unused warning if lastQuoteCheckAt is queried */}
      <span className="sr-only" aria-hidden="true">
        {lastQuoteCheckAt ?? ''}
      </span>
    </div>
  );
}
