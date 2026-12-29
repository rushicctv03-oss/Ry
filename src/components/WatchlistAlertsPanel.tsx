import React, { useEffect, useState } from 'react';
import { Bell, Plus, RotateCcw, Star, Trash2, Volume2, VolumeX } from 'lucide-react';
import { MarketQuote, PriceAlert, SymbolCode } from '../types/trading';
import { SYMBOL_LIST, SYMBOL_SPECS, formatPrice } from '../lib/markets';
import { Sparkline } from './Sparkline';

interface WatchlistAlertsPanelProps {
  activeSymbol: SymbolCode;
  quotes: Record<SymbolCode, MarketQuote>;
  favorites: SymbolCode[];
  alerts: PriceAlert[];
  soundEnabled: boolean;
  onSelectSymbol: (sym: SymbolCode) => void;
  onToggleFavorite: (sym: SymbolCode) => void;
  onCreateAlert: (alert: {
    symbol: SymbolCode;
    condition: 'ABOVE' | 'BELOW';
    targetPrice: number;
    note: string;
  }) => void;
  onDeleteAlert: (id: string) => void;
  onResetAlert: (id: string) => void;
  onToggleSound: () => void;
  defaultSubTab?: 'watchlist' | 'alerts';
}

export const WatchlistAlertsPanel: React.FC<WatchlistAlertsPanelProps> = ({
  activeSymbol,
  quotes,
  favorites,
  alerts,
  soundEnabled,
  onSelectSymbol,
  onToggleFavorite,
  onCreateAlert,
  onDeleteAlert,
  onResetAlert,
  onToggleSound,
  defaultSubTab = 'watchlist',
}) => {
  const [subTab, setSubTab] = useState<'watchlist' | 'alerts'>(defaultSubTab);
  const [alertSymbol, setAlertSymbol] = useState<SymbolCode>(activeSymbol);
  const [condition, setCondition] = useState<'ABOVE' | 'BELOW'>('ABOVE');
  const [targetPrice, setTargetPrice] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(defaultSubTab);
  }, [defaultSubTab]);

  useEffect(() => {
    setAlertSymbol(activeSymbol);
    const q = quotes[activeSymbol];
    const spec = SYMBOL_SPECS[activeSymbol];
    const bump = spec.category === 'Gold' ? 5 : spec.category === 'Silver' ? 0.25 : 0.002;
    setTargetPrice((q.price + bump).toFixed(spec.digits));
  }, [activeSymbol]);

  const sortedSymbols = [...SYMBOL_LIST].sort((a, b) => {
    const aFav = favorites.includes(a) ? 0 : 1;
    const bFav = favorites.includes(b) ? 0 : 1;
    return aFav - bFav;
  });

  const handleAddAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(targetPrice);
    if (!Number.isFinite(num) || num <= 0) {
      setFormError('Enter a valid positive target price.');
      return;
    }
    onCreateAlert({
      symbol: alertSymbol,
      condition,
      targetPrice: num,
      note: note.trim(),
    });
    setNote('');
    setFormError(null);
  };

  const activeAlertCount = alerts.filter((a) => a.active && !a.triggered).length;

  return (
    <div className="flex flex-col h-full bg-[#0A101D]">
      {/* Segmented header */}
      <div className="p-3 border-b border-[#162238] flex items-center gap-2">
        <div className="flex-1 grid grid-cols-2 gap-1 p-1 bg-[#060A13] rounded-lg border border-[#162238]">
          <button
            type="button"
            onClick={() => setSubTab('watchlist')}
            className={`min-h-[34px] rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'watchlist' ? 'bg-[#0F1729] text-[#ECF2FA]' : 'text-[#7E91AC] hover:text-[#ECF2FA]'
            }`}
          >
            Watchlist
          </button>
          <button
            type="button"
            onClick={() => setSubTab('alerts')}
            className={`min-h-[34px] rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'alerts' ? 'bg-[#0F1729] text-[#ECF2FA]' : 'text-[#7E91AC] hover:text-[#ECF2FA]'
            }`}
          >
            Alerts ({activeAlertCount})
          </button>
        </div>
        <button
          type="button"
          onClick={onToggleSound}
          title={soundEnabled ? 'Mute alert sound' : 'Enable alert sound'}
          aria-label={soundEnabled ? 'Mute alert sound' : 'Enable alert sound'}
          className="min-w-[40px] min-h-[40px] rounded-lg border border-[#162238] bg-[#060A13] flex items-center justify-center text-[#9BB0CB] hover:text-[#ECF2FA]"
        >
          {soundEnabled ? <Volume2 className="w-4 h-4 text-[#00E88F]" /> : <VolumeX className="w-4 h-4" />}
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto">
        {subTab === 'watchlist' ? (
          <div className="divide-y divide-[#162238]">
            {sortedSymbols.map((sym) => {
              const spec = SYMBOL_SPECS[sym];
              const q = quotes[sym];
              const isActive = sym === activeSymbol;
              const isFav = favorites.includes(sym);
              const positive = q.change >= 0;

              return (
                <div
                  key={sym}
                  className={`flex items-center gap-2.5 px-3 py-3 min-h-[68px] transition-colors ${
                    isActive ? 'bg-[#0F1729]' : 'hover:bg-[#0C1424]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(sym)}
                    aria-label={isFav ? `Unpin ${sym}` : `Pin ${sym}`}
                    className="min-w-[32px] min-h-[40px] flex items-center justify-center shrink-0 text-[#7E91AC] hover:text-[#F5B73B]"
                  >
                    <Star
                      className={`w-4 h-4 ${isFav ? 'fill-[#F5B73B] text-[#F5B73B]' : ''}`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectSymbol(sym)}
                    className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-sm font-semibold truncate ${
                            isActive ? 'text-[#00E88F]' : 'text-[#ECF2FA]'
                          }`}
                        >
                          {sym}
                        </span>
                        <span
                          className={`text-[10px] font-mono font-semibold ${
                            q.status === 'LIVE' ? 'text-[#00E88F]' : 'text-[#F5B73B]'
                          }`}
                        >
                          {q.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#7E91AC] truncate mt-0.5">
                        {q.status === 'LIVE'
                          ? `${q.mappedSymbol || spec.name} · ${spec.contractSize.toLocaleString()} ${spec.category === 'Forex' ? 'u' : 'oz'}`
                          : `${spec.brokerSymbolHint} · Simulated`}
                      </div>
                    </div>

                    <div className="hidden sm:block shrink-0">
                      <Sparkline
                        values={q.sparkline ?? [q.open24h, q.price]}
                        positive={positive}
                        width={54}
                        height={22}
                      />
                    </div>

                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="text-sm font-semibold text-[#ECF2FA]">
                        {formatPrice(sym, q.price)}
                      </div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          positive ? 'text-[#00E88F]' : 'text-[#FF4D6A]'
                        }`}
                      >
                        {positive ? '+' : ''}
                        {q.changePct.toFixed(2)}%
                      </div>
                    </div>
                  </button>
                </div>
              );
            })}

            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#7E91AC]">Feed Source Status</span>
                <span
                  className={`font-mono font-semibold ${
                    quotes[activeSymbol].status === 'LIVE' ? 'text-[#00E88F]' : 'text-[#F5B73B]'
                  }`}
                >
                  {quotes[activeSymbol].status}
                </span>
              </div>
              <div className="text-xs text-[#9BB0CB] leading-relaxed">
                <span className="text-[#ECF2FA] font-medium">{activeSymbol}</span>:{' '}
                {quotes[activeSymbol].source}
                {quotes[activeSymbol].mappedSymbol ? ` (${quotes[activeSymbol].mappedSymbol})` : ''}.
              </div>
              {quotes[activeSymbol].error && (
                <p className="text-[11px] text-[#F5B73B] leading-relaxed">
                  {quotes[activeSymbol].error}
                </p>
              )}
              <div className="text-[11px] text-[#7E91AC] font-mono tabular-nums">
                Updated{' '}
                {new Date(quotes[activeSymbol].timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}{' '}
                · Spread {formatPrice(activeSymbol, quotes[activeSymbol].spread)}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 space-y-5">
            <form onSubmit={handleAddAlert} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label htmlFor="alert-sym" className="text-[11px] text-[#7E91AC]">
                    Symbol
                  </label>
                  <select
                    id="alert-sym"
                    value={alertSymbol}
                    onChange={(e) => {
                      const s = e.target.value as SymbolCode;
                      setAlertSymbol(s);
                      setTargetPrice(quotes[s].price.toFixed(SYMBOL_SPECS[s].digits));
                    }}
                    className="w-full min-h-[42px] px-2.5 rounded-lg bg-[#060A13] border border-[#162238] text-xs font-medium text-[#ECF2FA] outline-none focus:border-[#00E88F]"
                  >
                    {SYMBOL_LIST.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="alert-cond" className="text-[11px] text-[#7E91AC]">
                    Trigger Condition
                  </label>
                  <select
                    id="alert-cond"
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as 'ABOVE' | 'BELOW')}
                    className="w-full min-h-[42px] px-2.5 rounded-lg bg-[#060A13] border border-[#162238] text-xs font-medium text-[#ECF2FA] outline-none focus:border-[#00E88F]"
                  >
                    <option value="ABOVE">Crosses Above</option>
                    <option value="BELOW">Crosses Below</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <label htmlFor="alert-price" className="text-[#7E91AC]">
                    Target Price
                  </label>
                  <span className="font-mono tabular-nums text-[#9BB0CB]">
                    Now {formatPrice(alertSymbol, quotes[alertSymbol].price)}
                  </span>
                </div>
                <input
                  id="alert-price"
                  type="number"
                  step={Math.pow(10, -SYMBOL_SPECS[alertSymbol].digits)}
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A13] border border-[#162238] focus:border-[#F5B73B] outline-none text-sm font-mono tabular-nums text-[#ECF2FA]"
                />
              </div>

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional note (e.g. breakout zone)"
                maxLength={60}
                className="w-full min-h-[40px] px-3 rounded-lg bg-[#060A13] border border-[#162238] focus:border-[#00E88F] outline-none text-xs text-[#ECF2FA] placeholder:text-[#647692]"
              />

              {formError && <p className="text-xs text-[#FF4D6A]">{formError}</p>}

              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[#00E88F] hover:bg-[#00F59B] text-[#03140D] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Create Price Alert</span>
              </button>
            </form>

            {/* Alert list */}
            <div className="pt-3 border-t border-[#162238] space-y-2.5">
              <h3 className="text-xs font-medium text-[#9BB0CB]">Your Alerts ({alerts.length})</h3>
              {alerts.length === 0 ? (
                <div className="text-center py-6 space-y-2">
                  <Bell className="w-5 h-5 text-[#7E91AC] mx-auto" />
                  <p className="text-xs text-[#7E91AC]">
                    No price alerts set. Add one above to monitor XAUUSD or XAUUSDm levels.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {alerts.map((alert) => (
                    <div
                      key={alert.id}
                      className={`p-3 rounded-xl border ${
                        alert.triggered
                          ? 'bg-[#F5B73B]/10 border-[#F5B73B]/40'
                          : 'bg-[#060A13] border-[#162238]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-[#ECF2FA]">
                              {alert.symbol}
                            </span>
                            <span className="text-[11px] text-[#7E91AC]">
                              {alert.condition === 'ABOVE' ? 'Above' : 'Below'}
                            </span>
                            <span className="text-xs font-mono tabular-nums font-semibold text-[#F5B73B]">
                              {formatPrice(alert.symbol, alert.targetPrice)}
                            </span>
                          </div>
                          {alert.note && (
                            <p className="text-[11px] text-[#9BB0CB] mt-0.5">{alert.note}</p>
                          )}
                          <p className="text-[10px] text-[#7E91AC] mt-1 font-mono tabular-nums">
                            {alert.triggered && alert.triggeredAt
                              ? `Triggered ${new Date(alert.triggeredAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}`
                              : 'Active · Watching price'}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {alert.triggered && (
                            <button
                              type="button"
                              onClick={() => onResetAlert(alert.id)}
                              title="Re-arm alert"
                              aria-label="Re-arm alert"
                              className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#9BB0CB] hover:text-[#00E88F] hover:bg-[#0F1729]"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteAlert(alert.id)}
                            title="Delete alert"
                            aria-label="Delete alert"
                            className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#7E91AC] hover:text-[#FF4D6A] hover:bg-[#0F1729]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
