import React, { useMemo, useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { ClosedTrade, PaperAccount } from '../types/trading';
import { formatCurrency, formatDuration, formatPrice } from '../lib/markets';
import { EquityCurve } from './EquityCurve';

interface HistoryPerformanceViewProps {
  account: PaperAccount;
  equity: number;
  usedMargin: number;
  freeMargin: number;
  history: ClosedTrade[];
  onOpenResetModal: () => void;
  onStartTrading: () => void;
}

type HistoryFilter = 'ALL' | 'XAUUSD' | 'XAUUSDm' | 'WINS' | 'LOSSES';

export const HistoryPerformanceView: React.FC<HistoryPerformanceViewProps> = ({
  account,
  equity,
  usedMargin,
  freeMargin,
  history,
  onOpenResetModal,
  onStartTrading,
}) => {
  const [filter, setFilter] = useState<HistoryFilter>('ALL');

  const stats = useMemo(() => {
    const wins = history.filter((t) => t.pnl > 0);
    const losses = history.filter((t) => t.pnl < 0);
    const netPnl = history.reduce((sum, t) => sum + t.pnl, 0);
    const grossProfit = wins.reduce((sum, t) => sum + t.pnl, 0);
    const grossLoss = Math.abs(losses.reduce((sum, t) => sum + t.pnl, 0));
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;
    const winRate = history.length > 0 ? (wins.length / history.length) * 100 : 0;
    const avgWin = wins.length > 0 ? grossProfit / wins.length : 0;
    const avgLoss = losses.length > 0 ? -grossLoss / losses.length : 0;
    const best = history.length ? Math.max(...history.map((t) => t.pnl)) : 0;
    const worst = history.length ? Math.min(...history.map((t) => t.pnl)) : 0;
    const returnPct =
      account.startingBalance > 0
        ? ((equity - account.startingBalance) / account.startingBalance) * 100
        : 0;

    // Max drawdown across closed trade sequence
    const sorted = [...history].sort(
      (a, b) => new Date(a.closedAt).getTime() - new Date(b.closedAt).getTime()
    );
    let peak = account.startingBalance;
    let running = account.startingBalance;
    let maxDDPct = 0;
    for (const t of sorted) {
      running += t.pnl;
      if (running > peak) peak = running;
      if (peak > 0) {
        const dd = ((peak - running) / peak) * 100;
        if (dd > maxDDPct) maxDDPct = dd;
      }
    }

    return {
      total: history.length,
      winCount: wins.length,
      lossCount: losses.length,
      netPnl,
      winRate,
      profitFactor,
      avgWin,
      avgLoss,
      best,
      worst,
      returnPct,
      maxDDPct,
    };
  }, [history, account.startingBalance, equity]);

  const filtered = useMemo(() => {
    return history.filter((t) => {
      if (filter === 'XAUUSD') return t.symbol === 'XAUUSD';
      if (filter === 'XAUUSDm') return t.symbol === 'XAUUSDm';
      if (filter === 'WINS') return t.pnl > 0;
      if (filter === 'LOSSES') return t.pnl < 0;
      return true;
    });
  }, [history, filter]);

  const handleExportCsv = () => {
    const header = 'Time Closed,Symbol,Side,Lots,Entry,Close,SL,TP,Pips,PnL USD,Exit Reason,Duration\n';
    const rows = history
      .map(
        (t) =>
          `${t.closedAt},${t.symbol},${t.side},${t.lots},${t.entryPrice},${t.closePrice},${
            t.stopLoss ?? ''
          },${t.takeProfit ?? ''},${t.pips},${t.pnl.toFixed(2)},${t.exitReason},${formatDuration(
            t.durationSec
          )}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mt30-paper-history-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 lg:p-6 max-w-6xl mx-auto space-y-6 pb-24 lg:pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-display font-bold text-[#ECF2FA]">
            Trading History & Performance
          </h1>
          <p className="text-xs text-[#7E91AC] mt-0.5">
            Paper account ledger · Stored locally in this browser
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={history.length === 0}
            className="min-h-[40px] px-3 rounded-lg border border-[#162238] bg-[#0A101D] hover:bg-[#0F1729] disabled:opacity-40 text-xs font-medium text-[#ECF2FA] flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={onOpenResetModal}
            className="min-h-[40px] px-3 rounded-lg border border-[#162238] bg-[#0A101D] hover:bg-[#0F1729] text-xs font-medium text-[#9BB0CB] hover:text-[#ECF2FA] flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Account</span>
          </button>
        </div>
      </div>

      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-[#0A101D] border border-[#162238]">
          <div className="text-xs text-[#7E91AC]">Account Equity</div>
          <div className="text-xl font-mono tabular-nums font-bold text-[#ECF2FA] mt-1">
            {formatCurrency(equity)}
          </div>
          <div
            className={`text-xs font-mono tabular-nums mt-1 ${
              stats.returnPct >= 0 ? 'text-[#00E88F]' : 'text-[#FF4D6A]'
            }`}
          >
            {stats.returnPct >= 0 ? '+' : ''}
            {stats.returnPct.toFixed(2)}% total return
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0A101D] border border-[#162238]">
          <div className="text-xs text-[#7E91AC]">Realized P&L</div>
          <div
            className={`text-xl font-mono tabular-nums font-bold mt-1 ${
              stats.netPnl > 0
                ? 'text-[#00E88F]'
                : stats.netPnl < 0
                ? 'text-[#FF4D6A]'
                : 'text-[#ECF2FA]'
            }`}
          >
            {formatCurrency(stats.netPnl, true)}
          </div>
          <div className="text-xs font-mono tabular-nums text-[#7E91AC] mt-1">
            {stats.total} closed trades
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0A101D] border border-[#162238]">
          <div className="text-xs text-[#7E91AC]">Win Rate</div>
          <div className="text-xl font-mono tabular-nums font-bold text-[#ECF2FA] mt-1">
            {stats.winRate.toFixed(1)}%
          </div>
          <div className="text-xs font-mono tabular-nums text-[#7E91AC] mt-1">
            {stats.winCount}W · {stats.lossCount}L
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0A101D] border border-[#162238]">
          <div className="text-xs text-[#7E91AC]">Profit Factor</div>
          <div className="text-xl font-mono tabular-nums font-bold text-[#ECF2FA] mt-1">
            {stats.profitFactor === Infinity ? '∞' : stats.profitFactor.toFixed(2)}
          </div>
          <div className="text-xs font-mono tabular-nums text-[#7E91AC] mt-1">
            Max DD {stats.maxDDPct.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Equity Curve */}
      <EquityCurve
        startingBalance={account.startingBalance}
        trades={history}
        currentEquity={equity}
      />

      {/* Detailed metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-mono tabular-nums">
        <div className="p-3 rounded-lg bg-[#0A101D] border border-[#162238]">
          <span className="block font-sans text-[#7E91AC]">Avg Win</span>
          <span className="text-[#00E88F] font-semibold mt-1 block">
            {formatCurrency(stats.avgWin, true)}
          </span>
        </div>
        <div className="p-3 rounded-lg bg-[#0A101D] border border-[#162238]">
          <span className="block font-sans text-[#7E91AC]">Avg Loss</span>
          <span className="text-[#FF4D6A] font-semibold mt-1 block">
            {formatCurrency(stats.avgLoss, true)}
          </span>
        </div>
        <div className="p-3 rounded-lg bg-[#0A101D] border border-[#162238]">
          <span className="block font-sans text-[#7E91AC]">Best Trade</span>
          <span className="text-[#00E88F] font-semibold mt-1 block">
            {formatCurrency(stats.best, true)}
          </span>
        </div>
        <div className="p-3 rounded-lg bg-[#0A101D] border border-[#162238]">
          <span className="block font-sans text-[#7E91AC]">Worst Trade</span>
          <span className="text-[#FF4D6A] font-semibold mt-1 block">
            {formatCurrency(stats.worst, true)}
          </span>
        </div>
        <div className="p-3 rounded-lg bg-[#0A101D] border border-[#162238]">
          <span className="block font-sans text-[#7E91AC]">Used Margin</span>
          <span className="text-[#ECF2FA] font-semibold mt-1 block">
            {formatCurrency(usedMargin)}
          </span>
        </div>
        <div className="p-3 rounded-lg bg-[#0A101D] border border-[#162238]">
          <span className="block font-sans text-[#7E91AC]">Free Margin</span>
          <span className="text-[#ECF2FA] font-semibold mt-1 block">
            {formatCurrency(freeMargin)}
          </span>
        </div>
      </div>

      {/* Filter bar + Closed Trades */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-display font-semibold text-[#ECF2FA]">Closed Trades</h2>
          <div className="flex items-center gap-1 p-1 bg-[#0A101D] border border-[#162238] rounded-lg overflow-x-auto no-scrollbar">
            {(['ALL', 'XAUUSD', 'XAUUSDm', 'WINS', 'LOSSES'] as HistoryFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`min-h-[32px] px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  filter === f ? 'bg-[#0F1729] text-[#00E88F]' : 'text-[#7E91AC] hover:text-[#ECF2FA]'
                }`}
              >
                {f === 'ALL' ? 'All' : f === 'WINS' ? 'Wins' : f === 'LOSSES' ? 'Losses' : f}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 rounded-xl bg-[#0A101D] border border-[#162238] text-center space-y-3">
            <p className="text-sm text-[#9BB0CB]">
              {history.length === 0
                ? 'No closed paper trades yet.'
                : 'No trades match the selected filter.'}
            </p>
            {history.length === 0 && (
              <button
                type="button"
                onClick={onStartTrading}
                className="min-h-[42px] px-5 rounded-xl bg-[#00E88F] hover:bg-[#00F59B] text-[#03140D] text-xs font-semibold transition-colors"
              >
                Open Trade Ticket
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="space-y-2 md:hidden">
              {filtered.map((t) => (
                <div
                  key={t.id}
                  className="p-3.5 rounded-xl bg-[#0A101D] border border-[#162238] space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#ECF2FA]">{t.symbol}</span>
                      <span
                        className={`text-xs font-mono font-semibold ${
                          t.side === 'BUY' ? 'text-[#00E88F]' : 'text-[#FF4D6A]'
                        }`}
                      >
                        {t.side} {t.lots.toFixed(2)}
                      </span>
                    </div>
                    <span
                      className={`text-sm font-mono tabular-nums font-bold ${
                        t.pnl >= 0 ? 'text-[#00E88F]' : 'text-[#FF4D6A]'
                      }`}
                    >
                      {formatCurrency(t.pnl, true)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#9BB0CB]">
                    <span>
                      {formatPrice(t.symbol, t.entryPrice)} → {formatPrice(t.symbol, t.closePrice)}
                    </span>
                    <span>
                      {t.pips >= 0 ? '+' : ''}
                      {t.pips} pips
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#7E91AC]">
                    <span>
                      {t.exitReason} · {formatDuration(t.durationSec)}
                    </span>
                    <span className="font-mono tabular-nums">
                      {new Date(t.closedAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto rounded-xl border border-[#162238] bg-[#0A101D]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#162238] text-[#7E91AC] bg-[#060A13]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Closed</th>
                    <th className="py-3 px-3 font-medium">Symbol</th>
                    <th className="py-3 px-3 font-medium">Side</th>
                    <th className="py-3 px-3 font-medium text-right">Lots</th>
                    <th className="py-3 px-3 font-medium text-right">Entry</th>
                    <th className="py-3 px-3 font-medium text-right">Close</th>
                    <th className="py-3 px-3 font-medium text-right">Pips</th>
                    <th className="py-3 px-3 font-medium">Exit</th>
                    <th className="py-3 px-4 font-medium text-right">P&L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#162238] font-mono tabular-nums">
                  {filtered.map((t) => (
                    <tr key={t.id} className="hover:bg-[#0F1729] transition-colors">
                      <td className="py-3 px-4 text-[#9BB0CB]">
                        {new Date(t.closedAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-3 font-sans font-semibold text-[#ECF2FA]">
                        {t.symbol}
                      </td>
                      <td
                        className={`py-3 px-3 font-semibold ${
                          t.side === 'BUY' ? 'text-[#00E88F]' : 'text-[#FF4D6A]'
                        }`}
                      >
                        {t.side}
                      </td>
                      <td className="py-3 px-3 text-right text-[#ECF2FA]">{t.lots.toFixed(2)}</td>
                      <td className="py-3 px-3 text-right text-[#9BB0CB]">
                        {formatPrice(t.symbol, t.entryPrice)}
                      </td>
                      <td className="py-3 px-3 text-right text-[#ECF2FA]">
                        {formatPrice(t.symbol, t.closePrice)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right ${
                          t.pips >= 0 ? 'text-[#00E88F]' : 'text-[#FF4D6A]'
                        }`}
                      >
                        {t.pips >= 0 ? '+' : ''}
                        {t.pips}
                      </td>
                      <td className="py-3 px-3 font-sans text-[#9BB0CB]">
                        {t.exitReason} · {formatDuration(t.durationSec)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-semibold ${
                          t.pnl >= 0 ? 'text-[#00E88F]' : 'text-[#FF4D6A]'
                        }`}
                      >
                        {formatCurrency(t.pnl, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
