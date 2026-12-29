import React from 'react';
import { ClosedTrade } from '../types/trading';
import { formatCurrency } from '../lib/markets';

interface EquityCurveProps {
  startingBalance: number;
  trades: ClosedTrade[];
  currentEquity: number;
}

export const EquityCurve: React.FC<EquityCurveProps> = ({
  startingBalance,
  trades,
  currentEquity,
}) => {
  const ordered = [...trades].sort(
    (a, b) => new Date(a.closedAt).getTime() - new Date(b.closedAt).getTime()
  );

  const series: Array<{ label: string; value: number }> = [
    { label: 'Start', value: startingBalance },
  ];
  let running = startingBalance;
  ordered.forEach((t, i) => {
    running += t.pnl;
    series.push({ label: `#${i + 1}`, value: running });
  });
  if (Math.abs(currentEquity - running) > 0.01) {
    series.push({ label: 'Now', value: currentEquity });
  }

  const width = 640;
  const height = 180;
  const padX = 12;
  const padY = 18;

  const vals = series.map((s) => s.value);
  const minVal = Math.min(...vals, startingBalance);
  const maxVal = Math.max(...vals, startingBalance);
  const span = maxVal - minVal || startingBalance * 0.02 || 100;
  const yMin = minVal - span * 0.12;
  const yMax = maxVal + span * 0.12;

  const coords = series.map((s, idx) => {
    const x =
      series.length === 1
        ? width / 2
        : padX + (idx / (series.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (s.value - yMin) / (yMax - yMin)) * (height - padY * 2);
    return { x, y, ...s };
  });

  const linePath = coords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padY} L ${coords[0].x.toFixed(1)} ${height - padY} Z`
      : '';

  const baseY = padY + (1 - (startingBalance - yMin) / (yMax - yMin)) * (height - padY * 2);
  const isPositive = currentEquity >= startingBalance;
  const strokeColor = isPositive ? '#00E88F' : '#FF4D6A';

  return (
    <div className="w-full">
      <div className="flex items-baseline justify-between mb-2">
        <span className="text-xs text-[#7E91AC]">Equity Curve</span>
        <span className="text-xs font-mono tabular-nums text-[#9BB0CB]">
          Start {formatCurrency(startingBalance)} · Current{' '}
          <span className={isPositive ? 'text-[#00E88F]' : 'text-[#FF4D6A]'}>
            {formatCurrency(currentEquity)}
          </span>
        </span>
      </div>
      <div className="w-full bg-[#060A13] border border-[#162238] rounded-xl p-2 overflow-hidden">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[170px]" role="img" aria-label="Account equity curve">
          <defs>
            <linearGradient id="mt30EquityGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>
          <line
            x1={padX}
            y1={baseY}
            x2={width - padX}
            y2={baseY}
            stroke="#223250"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          {areaPath && <path d={areaPath} fill="url(#mt30EquityGrad)" />}
          {coords.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          {coords.map((pt, i) =>
            i === 0 || i === coords.length - 1 ? (
              <circle
                key={`${pt.label}-${i}`}
                cx={pt.x}
                cy={pt.y}
                r="3.5"
                fill={strokeColor}
                stroke="#060A13"
                strokeWidth="1.5"
              />
            ) : null
          )}
        </svg>
        {trades.length === 0 && (
          <p className="text-center text-xs text-[#7E91AC] pb-2">
            Baseline flat at {formatCurrency(startingBalance)} until your first paper trade closes.
          </p>
        )}
      </div>
    </div>
  );
};
