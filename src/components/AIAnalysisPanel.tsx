import React from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Eye,
  EyeOff,
  Loader2,
  Minus,
  RefreshCw,
  Send,
  AlertCircle,
} from 'lucide-react';
import {
  AIAnalysisResult,
  DataFeedMode,
  IndicatorSnapshot,
  SymbolCode,
  Timeframe,
} from '../types/trading';
import { formatPrice, getFeedLabel } from '../lib/markets';

interface AIAnalysisPanelProps {
  symbol: SymbolCode;
  timeframe: Timeframe;
  currentPrice: number;
  dataMode: DataFeedMode;
  snapshot: IndicatorSnapshot;
  analysis: AIAnalysisResult | null;
  loading: boolean;
  error: string | null;
  showOnChart: boolean;
  onToggleShowOnChart: () => void;
  onAnalyze: () => void;
  onApplyToOrder: (result: AIAnalysisResult) => void;
}

export const AIAnalysisPanel: React.FC<AIAnalysisPanelProps> = ({
  symbol,
  timeframe,
  currentPrice,
  dataMode,
  snapshot,
  analysis,
  loading,
  error,
  showOnChart,
  onToggleShowOnChart,
  onAnalyze,
  onApplyToOrder,
}) => {
  const isFreshMatch = analysis && analysis.symbol === symbol && analysis.timeframe === timeframe;

  const signalStyle =
    analysis?.signal === 'BUY'
      ? {
          bg: 'bg-[#00E88F]/10',
          border: 'border-[#00E88F]/35',
          text: 'text-[#00E88F]',
          Icon: ArrowUpRight,
          label: 'BUY',
        }
      : analysis?.signal === 'SELL'
      ? {
          bg: 'bg-[#FF4D6A]/10',
          border: 'border-[#FF4D6A]/35',
          text: 'text-[#FF4D6A]',
          Icon: ArrowDownRight,
          label: 'SELL',
        }
      : {
          bg: 'bg-[#F5B73B]/10',
          border: 'border-[#F5B73B]/35',
          text: 'text-[#F5B73B]',
          Icon: Minus,
          label: 'HOLD',
        };

  return (
    <div className="flex flex-col h-full bg-[#0A101D]">
      {/* Header & Action */}
      <div className="p-4 border-b border-[#162238] space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-display font-semibold text-[#ECF2FA]">
              AI Market Analysis
            </h2>
            <p className="text-xs text-[#7E91AC] mt-0.5 font-mono tabular-nums">
              {symbol} · {timeframe} · {getFeedLabel(dataMode)}
            </p>
          </div>
          {analysis && (
            <button
              type="button"
              onClick={onToggleShowOnChart}
              className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 ${
                showOnChart
                  ? 'bg-[#0F1729] border-[#00E88F]/50 text-[#00E88F]'
                  : 'bg-transparent border-[#162238] text-[#9BB0CB] hover:text-[#ECF2FA]'
              }`}
            >
              {showOnChart ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{showOnChart ? 'On Chart' : 'Hidden'}</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onAnalyze}
          disabled={loading}
          className="w-full min-h-[44px] px-4 rounded-xl bg-[#00E88F] hover:bg-[#00F59B] disabled:opacity-60 text-[#03140D] text-sm font-semibold flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Analyzing {symbol} {timeframe}...</span>
            </>
          ) : (
            <>
              <RefreshCw className="w-4 h-4" />
              <span>{isFreshMatch ? 'Refresh AI Analysis' : `Analyze ${symbol} ${timeframe}`}</span>
            </>
          )}
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Error state */}
        {error && (
          <div className="p-3.5 rounded-xl bg-[#FF4D6A]/10 border border-[#FF4D6A]/35 space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-[#FF4D6A] shrink-0 mt-0.5" />
              <p className="text-xs text-[#FFD6DD] leading-relaxed">{error}</p>
            </div>
            <button
              type="button"
              onClick={onAnalyze}
              disabled={loading}
              className="text-xs font-medium text-[#FF4D6A] underline underline-offset-2 hover:text-[#FF788E]"
            >
              Retry analysis
            </button>
          </div>
        )}

        {/* Loading skeleton */}
        {loading && !analysis && (
          <div className="space-y-3 animate-pulse">
            <div className="h-20 rounded-xl bg-[#0F1729]" />
            <div className="grid grid-cols-3 gap-2">
              <div className="h-16 rounded-lg bg-[#0F1729]" />
              <div className="h-16 rounded-lg bg-[#0F1729]" />
              <div className="h-16 rounded-lg bg-[#0F1729]" />
            </div>
            <div className="h-20 rounded-lg bg-[#0F1729]" />
          </div>
        )}

        {/* AI Signal Card */}
        {analysis && (
          <div className="space-y-4">
            {!isFreshMatch && (
              <p className="text-[11px] text-[#F5B73B]">
                Showing last analysis for {analysis.symbol} {analysis.timeframe}. Run refresh to evaluate {symbol} {timeframe}.
              </p>
            )}

            <div className={`p-4 rounded-xl border ${signalStyle.bg} ${signalStyle.border}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <signalStyle.Icon className={`w-6 h-6 ${signalStyle.text}`} />
                  <span className={`text-2xl font-display font-bold tracking-tight ${signalStyle.text}`}>
                    {signalStyle.label}
                  </span>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[#9BB0CB]">Confidence</div>
                  <div className="text-lg font-mono tabular-nums font-semibold text-[#ECF2FA]">
                    {analysis.confidence}%
                  </div>
                </div>
              </div>
              <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#9BB0CB] font-mono tabular-nums">
                <span>R:R {analysis.riskRewardRatio}</span>
                <span>
                  {new Date(analysis.generatedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  · {getFeedLabel(analysis.dataSource)}
                </span>
              </div>
            </div>

            {/* Entry / Stop Loss / Take Profit */}
            <div className="grid grid-cols-3 gap-2">
              <div className="p-2.5 rounded-lg bg-[#060A13] border border-[#162238]">
                <div className="text-[11px] text-[#7E91AC]">Entry Price</div>
                <div className="text-sm font-mono tabular-nums font-semibold text-[#38BDF8] mt-1">
                  {formatPrice(analysis.symbol, analysis.entryPrice)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#060A13] border border-[#162238]">
                <div className="text-[11px] text-[#7E91AC]">Stop Loss</div>
                <div className="text-sm font-mono tabular-nums font-semibold text-[#FF4D6A] mt-1">
                  {formatPrice(analysis.symbol, analysis.stopLoss)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#060A13] border border-[#162238]">
                <div className="text-[11px] text-[#7E91AC]">Take Profit</div>
                <div className="text-sm font-mono tabular-nums font-semibold text-[#00E88F] mt-1">
                  {formatPrice(analysis.symbol, analysis.takeProfit)}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onApplyToOrder(analysis)}
              className="w-full min-h-[42px] px-3 rounded-lg bg-[#0F1729] hover:bg-[#162238] border border-[#223250] text-xs font-medium text-[#ECF2FA] flex items-center justify-center gap-2 transition-colors"
            >
              <Send className="w-3.5 h-3.5 text-[#00E88F]" />
              <span>Apply Entry, SL & TP to Paper Order</span>
            </button>

            <div className="space-y-2">
              <h3 className="text-xs font-medium text-[#9BB0CB]">Rationale</h3>
              <p className="text-[13px] text-[#D7E2F1] leading-relaxed">{analysis.rationale}</p>
            </div>

            {analysis.keyFactors.length > 0 && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-medium text-[#9BB0CB]">Key Factors</h3>
                <ul className="space-y-1.5">
                  {analysis.keyFactors.map((factor, idx) => (
                    <li key={idx} className="text-xs text-[#9BB0CB] leading-relaxed flex gap-2">
                      <span className="text-[#00E88F] font-mono shrink-0">{idx + 1}.</span>
                      <span>{factor}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="pt-2 border-t border-[#162238]">
              <div className="text-[11px] text-[#7E91AC]">Invalidation</div>
              <p className="text-xs text-[#9BB0CB] mt-0.5 leading-relaxed">{analysis.invalidation}</p>
            </div>
          </div>
        )}

        {/* Live Technical Indicator Snapshot (Always available) */}
        <div className="space-y-2.5 pt-2 border-t border-[#162238]">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium text-[#9BB0CB]">Live Indicator Summary</h3>
            <span
              className={`text-xs font-medium ${
                snapshot.trendBias === 'Bullish'
                  ? 'text-[#00E88F]'
                  : snapshot.trendBias === 'Bearish'
                  ? 'text-[#FF4D6A]'
                  : 'text-[#F5B73B]'
              }`}
            >
              {snapshot.trendBias}
            </span>
          </div>

          <div className="divide-y divide-[#162238] text-xs font-mono tabular-nums">
            <div className="flex items-center justify-between py-2">
              <span className="text-[#7E91AC] font-sans">Spot / Last Close</span>
              <span className="text-[#ECF2FA]">{formatPrice(symbol, currentPrice)}</span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[#7E91AC] font-sans">EMA 20</span>
              <span className="text-[#38BDF8]">{formatPrice(symbol, snapshot.ema20)}</span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[#7E91AC] font-sans">EMA 50</span>
              <span className="text-[#A78BFA]">{formatPrice(symbol, snapshot.ema50)}</span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[#7E91AC] font-sans">RSI (14)</span>
              <span
                className={
                  snapshot.rsiZone === 'Overbought'
                    ? 'text-[#FF4D6A]'
                    : snapshot.rsiZone === 'Oversold'
                    ? 'text-[#00E88F]'
                    : 'text-[#F5B73B]'
                }
              >
                {snapshot.rsi14 !== null ? snapshot.rsi14.toFixed(1) : '—'} · {snapshot.rsiZone}
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[#7E91AC] font-sans">MACD Histogram</span>
              <span
                className={
                  snapshot.macdMomentum === 'Bullish'
                    ? 'text-[#00E88F]'
                    : snapshot.macdMomentum === 'Bearish'
                    ? 'text-[#FF4D6A]'
                    : 'text-[#9BB0CB]'
                }
              >
                {snapshot.macdHistogram !== null
                  ? `${snapshot.macdHistogram >= 0 ? '+' : ''}${snapshot.macdHistogram.toFixed(
                      symbol === 'EURUSD' ? 5 : 2
                    )}`
                  : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[#7E91AC] font-sans">Support / Resistance</span>
              <span className="text-[#9BB0CB]">
                {formatPrice(symbol, snapshot.support)} / {formatPrice(symbol, snapshot.resistance)}
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[#7E91AC] font-sans">ATR (14)</span>
              <span className="text-[#9BB0CB]">{formatPrice(symbol, snapshot.atr14)}</span>
            </div>
          </div>

          <p className="text-[11px] text-[#7E91AC] leading-relaxed pt-1">
            AI analysis evaluates technical indicators for educational simulation only and is not financial advice.
          </p>
        </div>
      </div>
    </div>
  );
};
