import React, { useEffect, useState } from 'react';
import { Minus, Plus, RotateCcw, X } from 'lucide-react';
import {
  MarketQuote,
  OrderSide,
  OrderType,
  PaperAccount,
  Position,
  SymbolCode,
} from '../types/trading';
import {
  SYMBOL_SPECS,
  calculatePnl,
  calculateRequiredMargin,
  formatCurrency,
  formatPrice,
  roundPrice,
} from '../lib/markets';

export interface PrefillOrder {
  symbol: SymbolCode;
  side: OrderSide;
  type: OrderType;
  entryPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  aiTag?: boolean;
  stamp: number;
}

interface OrderPanelProps {
  symbol: SymbolCode;
  quotes: Record<SymbolCode, MarketQuote>;
  account: PaperAccount;
  equity: number;
  usedMargin: number;
  freeMargin: number;
  positions: Position[];
  prefill: PrefillOrder | null;
  onPlaceOrder: (order: {
    symbol: SymbolCode;
    side: OrderSide;
    type: OrderType;
    lots: number;
    entryPrice: number;
    stopLoss: number | null;
    takeProfit: number | null;
    leverage: number;
    aiTag?: boolean;
  }) => string | null;
  onClosePosition: (id: string) => void;
  onCloseAll: () => void;
  onUpdateSLTP: (id: string, sl: number | null, tp: number | null) => void;
  onOpenResetModal: () => void;
  onSelectSymbol: (sym: SymbolCode) => void;
}

const LOT_PRESETS = [0.01, 0.05, 0.1, 0.5, 1.0];
const LEVERAGES = [20, 50, 100, 200];

export const OrderPanel: React.FC<OrderPanelProps> = ({
  symbol,
  quotes,
  account,
  equity,
  usedMargin,
  freeMargin,
  positions,
  prefill,
  onPlaceOrder,
  onClosePosition,
  onCloseAll,
  onUpdateSLTP,
  onOpenResetModal,
  onSelectSymbol,
}) => {
  const spec = SYMBOL_SPECS[symbol];
  const quote = quotes[symbol];

  const [side, setSide] = useState<OrderSide>('BUY');
  const [orderType, setOrderType] = useState<OrderType>('MARKET');
  const [lots, setLots] = useState<string>('0.10');
  const [entryInput, setEntryInput] = useState<string>('');
  const [slInput, setSlInput] = useState<string>('');
  const [tpInput, setTpInput] = useState<string>('');
  const [leverage, setLeverage] = useState<number>(account.leverage);
  const [aiTag, setAiTag] = useState(false);
  const [feedback, setFeedback] = useState<{ msg: string; error: boolean } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSL, setEditSL] = useState<string>('');
  const [editTP, setEditTP] = useState<string>('');

  useEffect(() => {
    setLeverage(account.leverage);
  }, [account.leverage]);

  // Apply AI signal prefill
  useEffect(() => {
    if (!prefill) return;
    setSide(prefill.side);
    setOrderType(prefill.type);
    setEntryInput(prefill.entryPrice.toFixed(SYMBOL_SPECS[prefill.symbol].digits));
    setSlInput(
      prefill.stopLoss !== null ? prefill.stopLoss.toFixed(SYMBOL_SPECS[prefill.symbol].digits) : ''
    );
    setTpInput(
      prefill.takeProfit !== null
        ? prefill.takeProfit.toFixed(SYMBOL_SPECS[prefill.symbol].digits)
        : ''
    );
    setAiTag(Boolean(prefill.aiTag));
    setFeedback({ msg: `Loaded ${prefill.side} setup for ${prefill.symbol}`, error: false });
  }, [prefill]);

  // Reset limit/SL/TP inputs when changing symbol manually
  useEffect(() => {
    setEntryInput('');
    setSlInput('');
    setTpInput('');
    setAiTag(false);
    setFeedback(null);
  }, [symbol]);

  const numericLots = Math.max(spec.minLot, Number(lots) || spec.minLot);
  const executionPrice =
    orderType === 'LIMIT' && Number(entryInput) > 0
      ? Number(entryInput)
      : side === 'BUY'
      ? quote.ask
      : quote.bid;

  const parsedSL = slInput.trim() === '' ? null : Number(slInput);
  const parsedTP = tpInput.trim() === '' ? null : Number(tpInput);
  const requiredMargin = calculateRequiredMargin(symbol, numericLots, executionPrice, leverage);

  const estimatedRisk =
    parsedSL !== null && Number.isFinite(parsedSL) && parsedSL > 0
      ? Math.abs(calculatePnl(symbol, side, numericLots, executionPrice, parsedSL))
      : null;
  const estimatedReward =
    parsedTP !== null && Number.isFinite(parsedTP) && parsedTP > 0
      ? Math.abs(calculatePnl(symbol, side, numericLots, executionPrice, parsedTP))
      : null;
  const rrRatio =
    estimatedRisk && estimatedReward && estimatedRisk > 0
      ? `1:${(estimatedReward / estimatedRisk).toFixed(1)}`
      : null;

  const handleAdjustLot = (delta: number) => {
    const next = Math.max(spec.minLot, Math.min(spec.maxLot, Number(lots || 0.01) + delta));
    setLots(next.toFixed(2));
  };

  const handleQuickSLTP = () => {
    const offset = spec.category === 'Gold' ? 8 : spec.category === 'Silver' ? 0.35 : 0.0025;
    const sl = side === 'BUY' ? executionPrice - offset : executionPrice + offset;
    const tp = side === 'BUY' ? executionPrice + offset * 2 : executionPrice - offset * 2;
    setSlInput(roundPrice(symbol, sl).toFixed(spec.digits));
    setTpInput(roundPrice(symbol, tp).toFixed(spec.digits));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = onPlaceOrder({
      symbol,
      side,
      type: orderType,
      lots: numericLots,
      entryPrice: roundPrice(symbol, executionPrice),
      stopLoss: parsedSL !== null && Number.isFinite(parsedSL) && parsedSL > 0 ? roundPrice(symbol, parsedSL) : null,
      takeProfit: parsedTP !== null && Number.isFinite(parsedTP) && parsedTP > 0 ? roundPrice(symbol, parsedTP) : null,
      leverage,
      aiTag,
    });

    if (err) {
      setFeedback({ msg: err, error: true });
    } else {
      setFeedback({
        msg: `${orderType === 'MARKET' ? 'Opened' : 'Placed limit'} ${side} ${numericLots.toFixed(2)} ${symbol}`,
        error: false,
      });
      setAiTag(false);
    }
  };

  const floatingPnl = equity - account.balance;
  const openCount = positions.filter((p) => p.status === 'OPEN').length;

  return (
    <div className="flex flex-col h-full bg-[#0A101D]">
      {/* Virtual Account Summary */}
      <div className="p-4 border-b border-[#162238] space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] text-[#7E91AC]">Paper Account · Virtual Funds</div>
            <div className="text-lg font-mono tabular-nums font-bold text-[#ECF2FA]">
              {formatCurrency(equity)}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenResetModal}
            className="min-h-[36px] px-2.5 rounded-lg border border-[#162238] hover:border-[#223250] bg-[#060A13] text-xs text-[#9BB0CB] hover:text-[#ECF2FA] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
          <div>
            <span className="block text-[#7E91AC] font-sans">Balance</span>
            <span className="text-[#9BB0CB]">{formatCurrency(account.balance)}</span>
          </div>
          <div>
            <span className="block text-[#7E91AC] font-sans">Floating</span>
            <span
              className={
                floatingPnl > 0 ? 'text-[#00E88F]' : floatingPnl < 0 ? 'text-[#FF4D6A]' : 'text-[#9BB0CB]'
              }
            >
              {formatCurrency(floatingPnl, true)}
            </span>
          </div>
          <div>
            <span className="block text-[#7E91AC] font-sans">Free Margin</span>
            <span className="text-[#9BB0CB]">{formatCurrency(freeMargin)}</span>
          </div>
        </div>
      </div>

      {/* Scrollable Ticket + Positions */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* BUY / SELL Selector */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSide('SELL')}
              className={`min-h-[52px] rounded-xl border text-center transition-colors ${
                side === 'SELL'
                  ? 'bg-[#FF4D6A] border-[#FF4D6A] text-white'
                  : 'bg-[#060A13] border-[#162238] text-[#FF4D6A] hover:border-[#FF4D6A]/50'
              }`}
            >
              <span className="block text-[11px] font-medium opacity-90">SELL</span>
              <span className="block text-sm font-mono tabular-nums font-bold">
                {formatPrice(symbol, quote.bid)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSide('BUY')}
              className={`min-h-[52px] rounded-xl border text-center transition-colors ${
                side === 'BUY'
                  ? 'bg-[#00E88F] border-[#00E88F] text-[#03140D]'
                  : 'bg-[#060A13] border-[#162238] text-[#00E88F] hover:border-[#00E88F]/50'
              }`}
            >
              <span className="block text-[11px] font-medium opacity-90">BUY</span>
              <span className="block text-sm font-mono tabular-nums font-bold">
                {formatPrice(symbol, quote.ask)}
              </span>
            </button>
          </div>

          {/* Market / Limit Switch */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#060A13] rounded-lg border border-[#162238]">
            {(['MARKET', 'LIMIT'] as OrderType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setOrderType(t);
                  if (t === 'LIMIT' && !entryInput) {
                    setEntryInput((side === 'BUY' ? quote.ask : quote.bid).toFixed(spec.digits));
                  }
                }}
                className={`min-h-[34px] rounded-md text-xs font-medium transition-colors ${
                  orderType === t ? 'bg-[#0F1729] text-[#ECF2FA]' : 'text-[#7E91AC] hover:text-[#ECF2FA]'
                }`}
              >
                {t === 'MARKET' ? 'Market Order' : 'Pending Limit'}
              </button>
            ))}
          </div>

          {/* Limit Entry Price */}
          {orderType === 'LIMIT' && (
            <div className="space-y-1.5">
              <label className="text-xs text-[#9BB0CB]" htmlFor="mt30-entry">
                Limit Entry Price
              </label>
              <input
                id="mt30-entry"
                type="number"
                step={Math.pow(10, -spec.digits)}
                value={entryInput}
                onChange={(e) => setEntryInput(e.target.value)}
                placeholder={formatPrice(symbol, quote.price)}
                className="w-full min-h-[44px] px-3 rounded-lg bg-[#060A13] border border-[#162238] focus:border-[#00E88F] outline-none text-sm font-mono tabular-nums text-[#ECF2FA]"
              />
            </div>
          )}

          {/* Lot Size */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label className="text-[#9BB0CB]" htmlFor="mt30-lots">
                Volume (Lots)
              </label>
              <span className="text-[#7E91AC] font-mono tabular-nums">
                {(numericLots * spec.contractSize).toLocaleString('en-US')}{' '}
                {spec.category === 'Forex' ? 'units' : 'oz'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleAdjustLot(-0.01)}
                aria-label="Decrease lot size"
                className="min-w-[44px] min-h-[44px] rounded-lg bg-[#060A13] border border-[#162238] text-[#9BB0CB] hover:text-[#ECF2FA] flex items-center justify-center"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                id="mt30-lots"
                type="number"
                min={spec.minLot}
                max={spec.maxLot}
                step={spec.lotStep}
                value={lots}
                onChange={(e) => setLots(e.target.value)}
                className="flex-1 min-h-[44px] text-center rounded-lg bg-[#060A13] border border-[#162238] focus:border-[#00E88F] outline-none text-sm font-mono tabular-nums font-semibold text-[#ECF2FA]"
              />
              <button
                type="button"
                onClick={() => handleAdjustLot(0.01)}
                aria-label="Increase lot size"
                className="min-w-[44px] min-h-[44px] rounded-lg bg-[#060A13] border border-[#162238] text-[#9BB0CB] hover:text-[#ECF2FA] flex items-center justify-center"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {LOT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setLots(preset.toFixed(2))}
                  className={`min-h-[32px] rounded-md text-[11px] font-mono tabular-nums border transition-colors ${
                    Number(lots) === preset
                      ? 'bg-[#00E88F]/15 border-[#00E88F]/60 text-[#00E88F]'
                      : 'bg-[#060A13] border-[#162238] text-[#7E91AC] hover:text-[#ECF2FA]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* SL / TP Inputs */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#9BB0CB]">Stop Loss & Take Profit</span>
              <button
                type="button"
                onClick={handleQuickSLTP}
                className="text-[11px] text-[#00E88F] hover:text-[#00F59B] font-medium"
              >
                Auto 1:2
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="mt30-sl" className="text-[11px] text-[#FF4D6A]">
                  Stop Loss
                </label>
                <input
                  id="mt30-sl"
                  type="number"
                  step={Math.pow(10, -spec.digits)}
                  value={slInput}
                  onChange={(e) => setSlInput(e.target.value)}
                  placeholder="Optional"
                  className="w-full min-h-[42px] px-2.5 rounded-lg bg-[#060A13] border border-[#162238] focus:border-[#FF4D6A] outline-none text-xs font-mono tabular-nums text-[#ECF2FA]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="mt30-tp" className="text-[11px] text-[#00E88F]">
                  Take Profit
                </label>
                <input
                  id="mt30-tp"
                  type="number"
                  step={Math.pow(10, -spec.digits)}
                  value={tpInput}
                  onChange={(e) => setTpInput(e.target.value)}
                  placeholder="Optional"
                  className="w-full min-h-[42px] px-2.5 rounded-lg bg-[#060A13] border border-[#162238] focus:border-[#00E88F] outline-none text-xs font-mono tabular-nums text-[#ECF2FA]"
                />
              </div>
            </div>
          </div>

          {/* Leverage */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#7E91AC]">Leverage</span>
            <div className="flex items-center gap-1">
              {LEVERAGES.map((lev) => (
                <button
                  key={lev}
                  type="button"
                  onClick={() => setLeverage(lev)}
                  className={`min-h-[30px] px-2 rounded text-[11px] font-mono tabular-nums transition-colors ${
                    leverage === lev
                      ? 'bg-[#0F1729] text-[#ECF2FA] border border-[#223250]'
                      : 'text-[#7E91AC] hover:text-[#ECF2FA] border border-transparent'
                  }`}
                >
                  1:{lev}
                </button>
              ))}
            </div>
          </div>

          {/* Margin & Risk preview */}
          <div className="p-3 rounded-lg bg-[#060A13] border border-[#162238] space-y-1.5 text-[11px] font-mono tabular-nums">
            <div className="flex justify-between">
              <span className="text-[#7E91AC] font-sans">Est. Margin</span>
              <span className={requiredMargin > freeMargin ? 'text-[#FF4D6A]' : 'text-[#ECF2FA]'}>
                {formatCurrency(requiredMargin)}
              </span>
            </div>
            {(estimatedRisk !== null || estimatedReward !== null) && (
              <div className="flex justify-between">
                <span className="text-[#7E91AC] font-sans">Risk / Reward</span>
                <span>
                  <span className="text-[#FF4D6A]">
                    {estimatedRisk !== null ? `-${formatCurrency(estimatedRisk)}` : '—'}
                  </span>{' '}
                  <span className="text-[#7E91AC]">/</span>{' '}
                  <span className="text-[#00E88F]">
                    {estimatedReward !== null ? `+${formatCurrency(estimatedReward)}` : '—'}
                  </span>
                  {rrRatio && <span className="text-[#9BB0CB] ml-1">({rrRatio})</span>}
                </span>
              </div>
            )}
          </div>

          <button
            type="submit"
            className={`w-full min-h-[46px] rounded-xl text-sm font-semibold transition-all active:scale-[0.99] ${
              side === 'BUY'
                ? 'bg-[#00E88F] hover:bg-[#00F59B] text-[#03140D]'
                : 'bg-[#FF4D6A] hover:bg-[#FF647D] text-white'
            }`}
          >
            {orderType === 'MARKET'
              ? `${side} ${numericLots.toFixed(2)} ${symbol} @ ${formatPrice(symbol, executionPrice)}`
              : `Place ${side} Limit @ ${formatPrice(symbol, executionPrice)}`}
          </button>

          {feedback && (
            <p
              className={`text-xs text-center ${
                feedback.error ? 'text-[#FF4D6A]' : 'text-[#00E88F]'
              }`}
            >
              {feedback.msg}
            </p>
          )}
        </form>

        {/* Open Positions & Pending Orders */}
        <div className="pt-3 border-t border-[#162238] space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium text-[#9BB0CB]">
              Positions & Orders ({positions.length})
            </h3>
            {openCount > 1 && (
              <button
                type="button"
                onClick={onCloseAll}
                className="text-[11px] font-medium text-[#FF4D6A] hover:text-[#FF788E]"
              >
                Close All
              </button>
            )}
          </div>

          {positions.length === 0 ? (
            <p className="text-xs text-[#7E91AC] py-4 text-center">
              No open positions yet. Execute a paper trade above.
            </p>
          ) : (
            <div className="space-y-2">
              {positions.map((pos) => {
                const posQuote = quotes[pos.symbol];
                const mark = pos.side === 'BUY' ? posQuote.bid : posQuote.ask;
                const pnl =
                  pos.status === 'OPEN'
                    ? calculatePnl(pos.symbol, pos.side, pos.lots, pos.entryPrice, mark)
                    : 0;
                const isEditing = editingId === pos.id;

                return (
                  <div
                    key={pos.id}
                    className="p-3 rounded-xl bg-[#060A13] border border-[#162238] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectSymbol(pos.symbol)}
                        className="text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-[#ECF2FA]">{pos.symbol}</span>
                          <span
                            className={`text-[11px] font-mono font-semibold ${
                              pos.side === 'BUY' ? 'text-[#00E88F]' : 'text-[#FF4D6A]'
                            }`}
                          >
                            {pos.status === 'PENDING' ? `${pos.side} LIMIT` : pos.side}
                          </span>
                          <span className="text-[11px] font-mono text-[#7E91AC]">
                            {pos.lots.toFixed(2)}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#7E91AC] mt-0.5">
                          {formatPrice(pos.symbol, pos.entryPrice)} →{' '}
                          {pos.status === 'OPEN' ? formatPrice(pos.symbol, mark) : 'Waiting'}
                        </div>
                      </button>

                      <div className="text-right">
                        <div
                          className={`text-xs font-mono tabular-nums font-semibold ${
                            pos.status === 'PENDING'
                              ? 'text-[#F5B73B]'
                              : pnl >= 0
                              ? 'text-[#00E88F]'
                              : 'text-[#FF4D6A]'
                          }`}
                        >
                          {pos.status === 'PENDING' ? 'Pending' : formatCurrency(pnl, true)}
                        </div>
                        <div className="text-[10px] font-mono text-[#7E91AC] mt-0.5">
                          Margin {formatCurrency(pos.marginUsed)}
                        </div>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="space-y-2 pt-1 border-t border-[#162238]">
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            step={Math.pow(10, -SYMBOL_SPECS[pos.symbol].digits)}
                            value={editSL}
                            onChange={(e) => setEditSL(e.target.value)}
                            placeholder="SL price"
                            className="min-h-[34px] px-2 rounded bg-[#0A101D] border border-[#162238] text-xs font-mono text-[#ECF2FA]"
                          />
                          <input
                            type="number"
                            step={Math.pow(10, -SYMBOL_SPECS[pos.symbol].digits)}
                            value={editTP}
                            onChange={(e) => setEditTP(e.target.value)}
                            placeholder="TP price"
                            className="min-h-[34px] px-2 rounded bg-[#0A101D] border border-[#162238] text-xs font-mono text-[#ECF2FA]"
                          />
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const sl = editSL.trim() ? Number(editSL) : null;
                              const tp = editTP.trim() ? Number(editTP) : null;
                              onUpdateSLTP(
                                pos.id,
                                sl !== null && Number.isFinite(sl) && sl > 0 ? sl : null,
                                tp !== null && Number.isFinite(tp) && tp > 0 ? tp : null
                              );
                              setEditingId(null);
                            }}
                            className="flex-1 min-h-[32px] rounded bg-[#00E88F] text-[#03140D] text-[11px] font-semibold"
                          >
                            Save SL/TP
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-2.5 min-h-[32px] rounded border border-[#162238] text-[#9BB0CB]"
                            aria-label="Cancel edit"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between pt-1.5 border-t border-[#162238] text-[11px]">
                        <span className="font-mono tabular-nums text-[#7E91AC]">
                          SL {pos.stopLoss ? formatPrice(pos.symbol, pos.stopLoss) : '—'} · TP{' '}
                          {pos.takeProfit ? formatPrice(pos.symbol, pos.takeProfit) : '—'}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(pos.id);
                              setEditSL(pos.stopLoss ? String(pos.stopLoss) : '');
                              setEditTP(pos.takeProfit ? String(pos.takeProfit) : '');
                            }}
                            className="text-[#9BB0CB] hover:text-[#ECF2FA] font-medium"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => onClosePosition(pos.id)}
                            className="text-[#FF4D6A] hover:text-[#FF788E] font-medium"
                          >
                            {pos.status === 'PENDING' ? 'Cancel' : 'Close'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {usedMargin > 0 && (
            <div className="text-[11px] font-mono tabular-nums text-[#7E91AC] flex justify-between pt-1">
              <span>Used Margin</span>
              <span>{formatCurrency(usedMargin)}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
