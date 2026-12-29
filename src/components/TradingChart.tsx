import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineStyle,
  Time,
  UTCTimestamp,
  createChart,
} from 'lightweight-charts';
import { Maximize2 } from 'lucide-react';
import {
  AIAnalysisResult,
  Candle,
  IndicatorsState,
  Position,
  PriceAlert,
  SymbolCode,
  Timeframe,
} from '../types/trading';
import { SYMBOL_SPECS, formatPrice } from '../lib/markets';
import { computeEMA, computeMACD, computeRSI } from '../lib/indicators';

interface TradingChartProps {
  symbol: SymbolCode;
  timeframe: Timeframe;
  candles: Candle[];
  indicators: IndicatorsState;
  showAILevels: boolean;
  aiAnalysis: AIAnalysisResult | null;
  openPositions: Position[];
  alerts: PriceAlert[];
  chartHeight?: number;
  feedStatus?: 'LIVE' | 'DEMO';
  feedSource?: string;
  candleError?: string | null;
  loadingCandles?: boolean;
}

interface CrosshairOHLC {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const toChartTime = (unixSec: number): UTCTimestamp => unixSec as UTCTimestamp;

export const TradingChart: React.FC<TradingChartProps> = ({
  symbol,
  timeframe,
  candles,
  indicators,
  showAILevels,
  aiAnalysis,
  openPositions,
  alerts,
  chartHeight = 360,
  feedStatus = 'DEMO',
  feedSource = 'Demo Simulator',
  candleError = null,
  loadingCandles = false,
}) => {
  const mainContainerRef = useRef<HTMLDivElement>(null);
  const rsiContainerRef = useRef<HTMLDivElement>(null);
  const macdContainerRef = useRef<HTMLDivElement>(null);

  const mainChartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const ema20SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema50SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);

  const rsiChartRef = useRef<IChartApi | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  const macdChartRef = useRef<IChartApi | null>(null);
  const macdLineRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdSignalRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdHistRef = useRef<ISeriesApi<'Histogram'> | null>(null);

  const isSyncingRef = useRef(false);
  const lastSymbolTfRef = useRef<string>('');
  const [hovered, setHovered] = useState<CrosshairOHLC | null>(null);

  const spec = SYMBOL_SPECS[symbol];
  const digits = spec.digits;

  const ema20Data = useMemo(() => computeEMA(candles, 20), [candles]);
  const ema50Data = useMemo(() => computeEMA(candles, 50), [candles]);
  const rsiData = useMemo(() => computeRSI(candles, 14), [candles]);
  const macdData = useMemo(() => computeMACD(candles, 12, 26, 9), [candles]);

  const lastCandle = candles.length ? candles[candles.length - 1] : null;
  const activeOHLC = hovered ?? lastCandle;
  const latestEma20 = ema20Data.length ? ema20Data[ema20Data.length - 1].value : null;
  const latestEma50 = ema50Data.length ? ema50Data[ema50Data.length - 1].value : null;
  const latestRsi = rsiData.length ? rsiData[rsiData.length - 1].value : null;
  const latestMacd = macdData.length ? macdData[macdData.length - 1] : null;

  const syncVisibleRange = (source: IChartApi, targets: Array<IChartApi | null>) => {
    const range = source.timeScale().getVisibleLogicalRange();
    if (!range || isSyncingRef.current) return;
    isSyncingRef.current = true;
    for (const target of targets) {
      if (target && target !== source) {
        try {
          target.timeScale().setVisibleLogicalRange(range);
        } catch {
          // Chart may have been disposed during fast indicator toggle
        }
      }
    }
    isSyncingRef.current = false;
  };

  // Initialize main candlestick chart once
  useEffect(() => {
    const container = mainContainerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: chartHeight,
      layout: {
        background: { type: ColorType.Solid, color: '#060A13' },
        textColor: '#8CA0BC',
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(22, 34, 56, 0.55)' },
        horzLines: { color: 'rgba(22, 34, 56, 0.55)' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(0, 232, 143, 0.4)',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#0F1729',
        },
        horzLine: {
          color: 'rgba(0, 232, 143, 0.4)',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#0F1729',
        },
      },
      rightPriceScale: {
        borderColor: '#162238',
        scaleMargins: { top: 0.12, bottom: 0.22 },
      },
      timeScale: {
        borderColor: '#162238',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
        barSpacing: 7,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#00E88F',
      downColor: '#FF4D6A',
      borderUpColor: '#00E88F',
      borderDownColor: '#FF4D6A',
      wickUpColor: '#00E88F',
      wickDownColor: '#FF4D6A',
      priceFormat: {
        type: 'price',
        precision: digits,
        minMove: 1 / Math.pow(10, digits),
      },
    });

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
      color: 'rgba(0, 232, 143, 0.2)',
    });
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    const ema20Series = chart.addLineSeries({
      color: '#38BDF8',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: true,
      title: 'EMA 20',
    });

    const ema50Series = chart.addLineSeries({
      color: '#A78BFA',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: true,
      title: 'EMA 50',
    });

    mainChartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    ema20SeriesRef.current = ema20Series;
    ema50SeriesRef.current = ema50Series;

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setHovered(null);
        return;
      }
      const bar = param.seriesData.get(candleSeries) as
        | { open: number; high: number; low: number; close: number }
        | undefined;
      const vol = param.seriesData.get(volumeSeries) as { value?: number } | undefined;
      if (bar) {
        setHovered({
          time: Number(param.time),
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          volume: vol?.value ?? 0,
        });
      }
    });

    chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
      syncVisibleRange(chart, [rsiChartRef.current, macdChartRef.current]);
    });

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || !mainChartRef.current) return;
      const w = Math.floor(entry.contentRect.width);
      if (w > 0) {
        mainChartRef.current.applyOptions({ width: w });
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      priceLinesRef.current = [];
      chart.remove();
      mainChartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      ema20SeriesRef.current = null;
      ema50SeriesRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update chart height cleanly when responsive breakpoint changes
  useEffect(() => {
    if (mainChartRef.current) {
      mainChartRef.current.applyOptions({ height: chartHeight });
    }
  }, [chartHeight]);

  // Update price precision & seconds visibility when symbol or timeframe changes
  useEffect(() => {
    if (!candleSeriesRef.current || !mainChartRef.current) return;
    candleSeriesRef.current.applyOptions({
      priceFormat: {
        type: 'price',
        precision: digits,
        minMove: 1 / Math.pow(10, digits),
      },
    });
    ema20SeriesRef.current?.applyOptions({
      priceFormat: { type: 'price', precision: digits, minMove: 1 / Math.pow(10, digits) },
    });
    ema50SeriesRef.current?.applyOptions({
      priceFormat: { type: 'price', precision: digits, minMove: 1 / Math.pow(10, digits) },
    });
    mainChartRef.current.applyOptions({
      timeScale: {
        timeVisible: timeframe !== '1D',
        secondsVisible: false,
      },
    });
  }, [digits, timeframe]);

  // Sync candle, volume, and EMA data strictly from provided OHLC array
  useEffect(() => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current) return;

    if (candles.length === 0) {
      candleSeriesRef.current.setData([]);
      volumeSeriesRef.current.setData([]);
      ema20SeriesRef.current?.setData([]);
      ema50SeriesRef.current?.setData([]);
      return;
    }

    const candleData = candles.map((c) => ({
      time: toChartTime(c.time) as Time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));

    const volumeData = candles.map((c) => ({
      time: toChartTime(c.time) as Time,
      value: c.volume,
      color: c.close >= c.open ? 'rgba(0, 232, 143, 0.22)' : 'rgba(255, 77, 106, 0.22)',
    }));

    candleSeriesRef.current.setData(candleData);
    volumeSeriesRef.current.setData(volumeData);

    ema20SeriesRef.current?.setData(
      indicators.ema20
        ? ema20Data.map((p) => ({ time: toChartTime(p.time) as Time, value: p.value }))
        : []
    );
    ema50SeriesRef.current?.setData(
      indicators.ema50
        ? ema50Data.map((p) => ({ time: toChartTime(p.time) as Time, value: p.value }))
        : []
    );

    const key = `${symbol}-${timeframe}`;
    if (lastSymbolTfRef.current !== key && candles.length > 0 && mainChartRef.current) {
      lastSymbolTfRef.current = key;
      const total = candles.length;
      mainChartRef.current.timeScale().setVisibleLogicalRange({
        from: Math.max(0, total - 78),
        to: total + 6,
      });
    }
  }, [candles, ema20Data, ema50Data, indicators.ema20, indicators.ema50, symbol, timeframe]);

  // Sync overlay price lines (AI Entry/SL/TP, Open positions, Alerts)
  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;

    for (const line of priceLinesRef.current) {
      try {
        series.removePriceLine(line);
      } catch {
        // Ignore stale reference
      }
    }
    priceLinesRef.current = [];

    const addLine = (price: number, color: string, title: string, lineStyle: LineStyle) => {
      if (!Number.isFinite(price) || price <= 0) return;
      const pl = series.createPriceLine({
        price,
        color,
        lineWidth: 1,
        lineStyle,
        axisLabelVisible: true,
        title,
      });
      priceLinesRef.current.push(pl);
    };

    if (showAILevels && aiAnalysis && aiAnalysis.symbol === symbol) {
      addLine(aiAnalysis.entryPrice, '#38BDF8', `AI Entry`, LineStyle.Dashed);
      addLine(aiAnalysis.stopLoss, '#FF4D6A', `AI SL`, LineStyle.Dotted);
      addLine(aiAnalysis.takeProfit, '#00E88F', `AI TP`, LineStyle.Dotted);
    }

    for (const pos of openPositions) {
      if (pos.symbol !== symbol) continue;
      const tag = pos.status === 'PENDING' ? 'Limit' : pos.side;
      addLine(
        pos.entryPrice,
        pos.side === 'BUY' ? '#00E88F' : '#FF4D6A',
        `${tag} ${pos.lots}`,
        LineStyle.Solid
      );
      if (pos.stopLoss) addLine(pos.stopLoss, '#FF4D6A', 'SL', LineStyle.Dashed);
      if (pos.takeProfit) addLine(pos.takeProfit, '#00E88F', 'TP', LineStyle.Dashed);
    }

    for (const alert of alerts) {
      if (alert.symbol === symbol && alert.active && !alert.triggered) {
        addLine(alert.targetPrice, '#F5B73B', 'Alert', LineStyle.LargeDashed);
      }
    }
  }, [symbol, showAILevels, aiAnalysis, openPositions, alerts]);

  // Mount/unmount RSI sub-pane
  useEffect(() => {
    if (!indicators.rsi) {
      rsiChartRef.current?.remove();
      rsiChartRef.current = null;
      rsiSeriesRef.current = null;
      return;
    }

    const container = rsiContainerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 108,
      layout: {
        background: { type: ColorType.Solid, color: '#060A13' },
        textColor: '#7E91AC',
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 10,
      },
      grid: {
        vertLines: { color: 'rgba(22, 34, 56, 0.45)' },
        horzLines: { color: 'rgba(22, 34, 56, 0.45)' },
      },
      rightPriceScale: {
        borderColor: '#162238',
        scaleMargins: { top: 0.14, bottom: 0.14 },
      },
      timeScale: {
        borderColor: '#162238',
        visible: !indicators.macd,
        timeVisible: timeframe !== '1D',
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: 'rgba(0, 232, 143, 0.35)', width: 1, style: LineStyle.Dashed },
        horzLine: { color: 'rgba(148, 163, 184, 0.3)', width: 1, style: LineStyle.Dashed },
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: true, pinch: true },
    });

    const rsiSeries = chart.addLineSeries({
      color: '#F5B73B',
      lineWidth: 2,
      priceFormat: { type: 'price', precision: 1, minMove: 0.1 },
    });
    rsiSeries.createPriceLine({
      price: 70,
      color: 'rgba(255, 77, 106, 0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: '',
    });
    rsiSeries.createPriceLine({
      price: 30,
      color: 'rgba(0, 232, 143, 0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: '',
    });

    rsiChartRef.current = chart;
    rsiSeriesRef.current = rsiSeries;

    if (rsiData.length) {
      rsiSeries.setData(rsiData.map((p) => ({ time: toChartTime(p.time) as Time, value: p.value })));
    }
    if (mainChartRef.current) {
      const range = mainChartRef.current.timeScale().getVisibleLogicalRange();
      if (range) chart.timeScale().setVisibleLogicalRange(range);
    }

    chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
      syncVisibleRange(chart, [mainChartRef.current, macdChartRef.current]);
    });

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && rsiChartRef.current) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) rsiChartRef.current.applyOptions({ width: w });
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      chart.remove();
      rsiChartRef.current = null;
      rsiSeriesRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicators.rsi, indicators.macd]);

  // Update RSI series data live
  useEffect(() => {
    if (!rsiSeriesRef.current || !indicators.rsi) return;
    rsiSeriesRef.current.setData(
      rsiData.map((p) => ({ time: toChartTime(p.time) as Time, value: p.value }))
    );
  }, [rsiData, indicators.rsi]);

  // Mount/unmount MACD sub-pane
  useEffect(() => {
    if (!indicators.macd) {
      macdChartRef.current?.remove();
      macdChartRef.current = null;
      macdLineRef.current = null;
      macdSignalRef.current = null;
      macdHistRef.current = null;
      return;
    }

    const container = macdContainerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 112,
      layout: {
        background: { type: ColorType.Solid, color: '#060A13' },
        textColor: '#7E91AC',
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 10,
      },
      grid: {
        vertLines: { color: 'rgba(22, 34, 56, 0.45)' },
        horzLines: { color: 'rgba(22, 34, 56, 0.45)' },
      },
      rightPriceScale: {
        borderColor: '#162238',
        scaleMargins: { top: 0.16, bottom: 0.16 },
      },
      timeScale: {
        borderColor: '#162238',
        visible: true,
        timeVisible: timeframe !== '1D',
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: 'rgba(0, 232, 143, 0.35)', width: 1, style: LineStyle.Dashed },
        horzLine: { color: 'rgba(148, 163, 184, 0.3)', width: 1, style: LineStyle.Dashed },
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: true, pinch: true },
    });

    const histSeries = chart.addHistogramSeries({
      priceFormat: { type: 'price', precision: digits > 3 ? 5 : 2, minMove: digits > 3 ? 0.00001 : 0.01 },
    });
    const macdLine = chart.addLineSeries({
      color: '#38BDF8',
      lineWidth: 1,
      priceLineVisible: false,
      priceFormat: { type: 'price', precision: digits > 3 ? 5 : 2, minMove: digits > 3 ? 0.00001 : 0.01 },
    });
    const signalLine = chart.addLineSeries({
      color: '#FF4D6A',
      lineWidth: 1,
      priceLineVisible: false,
      priceFormat: { type: 'price', precision: digits > 3 ? 5 : 2, minMove: digits > 3 ? 0.00001 : 0.01 },
    });

    macdChartRef.current = chart;
    macdHistRef.current = histSeries;
    macdLineRef.current = macdLine;
    macdSignalRef.current = signalLine;

    if (macdData.length) {
      histSeries.setData(
        macdData.map((p) => ({
          time: toChartTime(p.time) as Time,
          value: p.histogram,
          color: p.histogram >= 0 ? 'rgba(0, 232, 143, 0.58)' : 'rgba(255, 77, 106, 0.58)',
        }))
      );
      macdLine.setData(macdData.map((p) => ({ time: toChartTime(p.time) as Time, value: p.macd })));
      signalLine.setData(macdData.map((p) => ({ time: toChartTime(p.time) as Time, value: p.signal })));
    }
    if (mainChartRef.current) {
      const range = mainChartRef.current.timeScale().getVisibleLogicalRange();
      if (range) chart.timeScale().setVisibleLogicalRange(range);
    }

    chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
      syncVisibleRange(chart, [mainChartRef.current, rsiChartRef.current]);
    });

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && macdChartRef.current) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) macdChartRef.current.applyOptions({ width: w });
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      chart.remove();
      macdChartRef.current = null;
      macdLineRef.current = null;
      macdSignalRef.current = null;
      macdHistRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicators.macd, digits]);

  // Update MACD data live
  useEffect(() => {
    if (!indicators.macd || !macdHistRef.current || !macdLineRef.current || !macdSignalRef.current) {
      return;
    }
    macdHistRef.current.setData(
      macdData.map((p) => ({
        time: toChartTime(p.time) as Time,
        value: p.histogram,
        color: p.histogram >= 0 ? 'rgba(0, 232, 143, 0.58)' : 'rgba(255, 77, 106, 0.58)',
      }))
    );
    macdLineRef.current.setData(
      macdData.map((p) => ({ time: toChartTime(p.time) as Time, value: p.macd }))
    );
    macdSignalRef.current.setData(
      macdData.map((p) => ({ time: toChartTime(p.time) as Time, value: p.signal }))
    );
  }, [macdData, indicators.macd]);

  const handleFitView = () => {
    if (!mainChartRef.current || candles.length === 0) return;
    const total = candles.length;
    mainChartRef.current.timeScale().setVisibleLogicalRange({
      from: Math.max(0, total - 78),
      to: total + 6,
    });
  };

  const isUp = activeOHLC ? activeOHLC.close >= activeOHLC.open : true;

  return (
    <div className="w-full bg-[#060A13] overflow-hidden">
      {/* Main OHLC + EMA overlay legend */}
      <div className="relative">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2.5 pb-1.5 text-[11px] font-mono tabular-nums">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {activeOHLC && (
              <>
                <span className="text-[#7E91AC]">
                  O <span className={isUp ? 'text-[#00E88F]' : 'text-[#FF4D6A]'}>{formatPrice(symbol, activeOHLC.open)}</span>
                </span>
                <span className="text-[#7E91AC]">
                  H <span className={isUp ? 'text-[#00E88F]' : 'text-[#FF4D6A]'}>{formatPrice(symbol, activeOHLC.high)}</span>
                </span>
                <span className="text-[#7E91AC]">
                  L <span className={isUp ? 'text-[#00E88F]' : 'text-[#FF4D6A]'}>{formatPrice(symbol, activeOHLC.low)}</span>
                </span>
                <span className="text-[#7E91AC]">
                  C <span className={isUp ? 'text-[#00E88F]' : 'text-[#FF4D6A]'}>{formatPrice(symbol, activeOHLC.close)}</span>
                </span>
              </>
            )}
            {indicators.ema20 && latestEma20 !== null && (
              <span className="text-[#38BDF8]">EMA20 {formatPrice(symbol, latestEma20)}</span>
            )}
            {indicators.ema50 && latestEma50 !== null && (
              <span className="text-[#A78BFA]">EMA50 {formatPrice(symbol, latestEma50)}</span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`text-[10px] font-mono font-semibold ${
                feedStatus === 'LIVE' ? 'text-[#00E88F]' : 'text-[#F5B73B]'
              }`}
            >
              {feedStatus} · {feedSource}
            </span>
            <button
              type="button"
              onClick={handleFitView}
              title="Reset chart zoom"
              aria-label="Reset chart zoom"
              className="flex items-center gap-1 px-2 py-1 text-[11px] font-sans text-[#9BB0CB] hover:text-[#ECF2FA] hover:bg-[#0F1729] rounded transition-colors min-h-[28px] whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Fit</span>
            </button>
          </div>
        </div>
        <div className="relative" style={{ height: chartHeight }}>
          <div ref={mainContainerRef} className="w-full h-full touch-pan-y" />
          {(loadingCandles || candleError) && candles.length === 0 && (
            <div className="absolute inset-0 bg-[#060A13]/92 flex flex-col items-center justify-center p-6 text-center gap-2">
              <div className="text-sm font-medium text-[#ECF2FA]">
                {loadingCandles ? `Loading ${symbol} ${timeframe} OHLC...` : 'OHLC Data Unavailable'}
              </div>
              {candleError && (
                <p className="text-xs text-[#9BB0CB] max-w-sm leading-relaxed">{candleError}</p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* RSI Sub-pane */}
      {indicators.rsi && (
        <div className="border-t border-[#162238]">
          <div className="flex items-center justify-between px-3 py-1 text-[11px] font-mono tabular-nums bg-[#080D18]">
            <span className="text-[#9BB0CB]">
              RSI (14){' '}
              <span
                className={
                  latestRsi !== null && latestRsi >= 70
                    ? 'text-[#FF4D6A]'
                    : latestRsi !== null && latestRsi <= 30
                    ? 'text-[#00E88F]'
                    : 'text-[#F5B73B]'
                }
              >
                {latestRsi !== null ? latestRsi.toFixed(1) : '—'}
              </span>
            </span>
            <span className="text-[#7E91AC] text-[10px]">OB 70 · OS 30</span>
          </div>
          <div ref={rsiContainerRef} className="w-full h-[108px]" />
        </div>
      )}

      {/* MACD Sub-pane */}
      {indicators.macd && (
        <div className="border-t border-[#162238]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1 text-[11px] font-mono tabular-nums bg-[#080D18]">
            <div className="flex items-center gap-3">
              <span className="text-[#9BB0CB]">MACD (12, 26, 9)</span>
              <span className="text-[#38BDF8]">
                {latestMacd ? latestMacd.macd.toFixed(digits > 3 ? 5 : 2) : '—'}
              </span>
              <span className="text-[#FF4D6A]">
                {latestMacd ? latestMacd.signal.toFixed(digits > 3 ? 5 : 2) : '—'}
              </span>
              <span
                className={
                  latestMacd && latestMacd.histogram >= 0 ? 'text-[#00E88F]' : 'text-[#FF4D6A]'
                }
              >
                {latestMacd
                  ? `${latestMacd.histogram >= 0 ? '+' : ''}${latestMacd.histogram.toFixed(
                      digits > 3 ? 5 : 2
                    )}`
                  : '—'}
              </span>
            </div>
          </div>
          <div ref={macdContainerRef} className="w-full h-[112px]" />
        </div>
      )}
    </div>
  );
};
