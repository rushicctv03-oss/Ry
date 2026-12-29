import React, { useState } from 'react';
import { X } from 'lucide-react';
import { formatCurrency } from '../lib/markets';

interface ResetAccountModalProps {
  open: boolean;
  currentBalance: number;
  currentLeverage: number;
  onClose: () => void;
  onReset: (startingBalance: number, leverage: number, clearHistory: boolean) => void;
}

const BALANCE_PRESETS = [5000, 10000, 25000, 50000, 100000];
const LEVERAGE_PRESETS = [20, 50, 100, 200];

export const ResetAccountModal: React.FC<ResetAccountModalProps> = ({
  open,
  currentBalance,
  currentLeverage,
  onClose,
  onReset,
}) => {
  const [selectedBalance, setSelectedBalance] = useState(10000);
  const [selectedLeverage, setSelectedLeverage] = useState(currentLeverage);
  const [clearHistory, setClearHistory] = useState(true);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-[#0A101D] border border-[#162238] rounded-t-3xl sm:rounded-2xl p-5 space-y-5"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-account-title"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 id="reset-account-title" className="text-base font-display font-semibold text-[#ECF2FA]">
              Reset Paper Account
            </h2>
            <p className="text-xs text-[#7E91AC] mt-0.5 font-mono tabular-nums">
              Current balance {formatCurrency(currentBalance)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#9BB0CB] hover:text-[#ECF2FA] hover:bg-[#0F1729]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#9BB0CB]">Virtual Starting Balance</label>
          <div className="grid grid-cols-3 gap-2">
            {BALANCE_PRESETS.map((amount) => (
              <button
                key={amount}
                type="button"
                onClick={() => setSelectedBalance(amount)}
                className={`min-h-[44px] px-2 rounded-lg text-xs font-mono tabular-nums font-medium border transition-colors whitespace-nowrap ${
                  selectedBalance === amount
                    ? 'bg-[#00E88F]/15 border-[#00E88F] text-[#00F59B]'
                    : 'bg-[#060A13] border-[#162238] text-[#9BB0CB] hover:text-[#ECF2FA]'
                }`}
              >
                ${(amount / 1000).toFixed(0)}k
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#9BB0CB]">Default Leverage</label>
          <div className="grid grid-cols-4 gap-2">
            {LEVERAGE_PRESETS.map((lev) => (
              <button
                key={lev}
                type="button"
                onClick={() => setSelectedLeverage(lev)}
                className={`min-h-[44px] rounded-lg text-xs font-mono tabular-nums font-medium border transition-colors whitespace-nowrap ${
                  selectedLeverage === lev
                    ? 'bg-[#00E88F]/15 border-[#00E88F] text-[#00F59B]'
                    : 'bg-[#060A13] border-[#162238] text-[#9BB0CB] hover:text-[#ECF2FA]'
                }`}
              >
                1:{lev}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-3 min-h-[44px] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={clearHistory}
            onChange={(e) => setClearHistory(e.target.checked)}
            className="w-4 h-4 accent-[#00E88F] rounded"
          />
          <span className="text-xs text-[#9BB0CB]">Also clear open positions and trade history</span>
        </label>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] px-4 rounded-xl border border-[#162238] text-sm font-medium text-[#9BB0CB] hover:text-[#ECF2FA] hover:bg-[#0F1729] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onReset(selectedBalance, selectedLeverage, clearHistory);
              onClose();
            }}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#00E88F] hover:bg-[#00F59B] text-[#03140D] text-sm font-semibold transition-colors"
          >
            Confirm Reset
          </button>
        </div>
      </div>
    </div>
  );
};
