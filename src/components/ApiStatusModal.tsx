import React from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, ShieldCheck, Unplug, X } from 'lucide-react';
import { MarketStatusResponse } from '../types/trading';

interface ApiStatusModalProps {
  open: boolean;
  status: MarketStatusResponse | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onVerify: () => void;
}

export const ApiStatusModal: React.FC<ApiStatusModalProps> = ({
  open,
  status,
  loading,
  error,
  onClose,
  onVerify,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl max-h-[88vh] flex flex-col bg-[#0A101D] border border-[#162238] rounded-t-3xl sm:rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="api-status-title"
      >
        <div className="px-5 py-4 border-b border-[#162238] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 id="api-status-title" className="text-base font-display font-semibold text-[#ECF2FA]">
              API Connection Status
            </h2>
            <p className="text-xs text-[#7E91AC] mt-0.5 font-mono tabular-nums">
              {status
                ? `Last checked ${new Date(status.checkedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}`
                : 'Not verified yet'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close API status"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#9BB0CB] hover:text-[#ECF2FA] hover:bg-[#0F1729]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-[#FF4D6A]/10 border border-[#FF4D6A]/35 flex items-start gap-2 text-xs text-[#FFD6DD]">
              <AlertCircle className="w-4 h-4 text-[#FF4D6A] shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading && !status ? (
            <div className="space-y-2.5 animate-pulse">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-16 rounded-xl bg-[#0F1729]" />
              ))}
            </div>
          ) : (
            <div className="space-y-2.5">
              {status?.feeds.map((feed) => {
                const isLive = feed.status === 'LIVE';
                const isDemo = feed.status === 'DEMO' || feed.status === 'NOT_CONFIGURED';
                const statusColor = isLive
                  ? 'text-[#00E88F]'
                  : isDemo
                  ? 'text-[#F5B73B]'
                  : 'text-[#FF4D6A]';
                const StatusIcon = isLive ? CheckCircle2 : isDemo ? Unplug : AlertCircle;

                return (
                  <div
                    key={feed.id}
                    className="p-3.5 rounded-xl bg-[#060A13] border border-[#162238] space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#ECF2FA] truncate">
                          {feed.label}
                        </div>
                        <div className="text-[11px] font-mono text-[#7E91AC] mt-0.5 truncate">
                          {feed.provider} · {feed.symbol}
                          {feed.httpStatus !== null ? ` · HTTP ${feed.httpStatus}` : ''}
                          {feed.latencyMs !== null ? ` · ${feed.latencyMs}ms` : ''}
                        </div>
                      </div>
                      <span
                        className={`flex items-center gap-1 text-xs font-mono font-semibold shrink-0 ${statusColor}`}
                      >
                        <StatusIcon className="w-3.5 h-3.5" />
                        <span>{isDemo ? 'DEMO' : feed.status}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#9BB0CB]">{feed.message}</span>
                      <span className="font-mono tabular-nums text-[#7E91AC] shrink-0">
                        {feed.price !== null
                          ? `${feed.price.toLocaleString('en-US', { maximumFractionDigits: 5 })} · `
                          : ''}
                        {feed.lastUpdated
                          ? new Date(feed.lastUpdated).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })
                          : 'No data'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="p-4 rounded-xl bg-[#0F1729]/60 border border-[#162238] space-y-2.5 text-xs text-[#9BB0CB]">
            <div className="flex items-center gap-1.5 font-medium text-[#ECF2FA]">
              <ShieldCheck className="w-4 h-4 text-[#00E88F]" />
              <span>Ready to use — no API keys needed</span>
            </div>
            <p className="leading-relaxed text-[11px]">
              You can practice trading right away without entering any credentials.{' '}
              <span className="text-[#00E88F] font-medium">XAUUSD</span> uses verified live market data when
              available, and <span className="text-[#F5B73B] font-medium">XAUUSDm</span> runs in clearly
              labeled <span className="text-[#F5B73B] font-medium">DEMO</span> mode so simulated prices are
              never shown as live.
            </p>
            <div className="pt-2 border-t border-[#162238] space-y-1.5">
              <div className="text-[11px] font-medium text-[#ECF2FA]">
                How to connect an authorized broker feed later (optional)
              </div>
              <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed text-[#9BB0CB]">
                <li>Open an account with a broker that offers an authorized market data API or MT4/MT5 bridge.</li>
                <li>Confirm the exact Gold Mini symbol name used by your broker (for example, <span className="font-mono text-[#ECF2FA]">GOLDmicro</span> or <span className="font-mono text-[#ECF2FA]">XAUUSDm</span>).</li>
                <li>Add the broker feed credentials only on the backend server—never paste secret keys into the app interface.</li>
                <li>Update the server data route to query that authorized feed, then tap <span className="text-[#ECF2FA]">Verify Live Connections</span> below to confirm <span className="text-[#00E88F]">LIVE</span> status.</li>
              </ol>
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-[#162238] flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border border-[#162238] text-xs font-medium text-[#9BB0CB] hover:text-[#ECF2FA]"
          >
            Close
          </button>
          <button
            type="button"
            onClick={onVerify}
            disabled={loading}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#00E88F] hover:bg-[#00F59B] disabled:opacity-60 text-[#03140D] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Verifying Connections...' : 'Verify Live Connections'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
