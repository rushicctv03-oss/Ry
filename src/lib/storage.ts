import {
  ClosedTrade,
  IndicatorsState,
  PaperAccount,
  Position,
  PriceAlert,
  SymbolCode,
  Timeframe,
} from '../types/trading';

const KEYS = {
  account: 'mt30_paper_account_v1',
  positions: 'mt30_positions_v1',
  history: 'mt30_history_v1',
  alerts: 'mt30_alerts_v1',
  prefs: 'mt30_prefs_v1',
};

export interface UserPrefs {
  symbol: SymbolCode;
  timeframe: Timeframe;
  indicators: IndicatorsState;
  soundEnabled: boolean;
  favorites: SymbolCode[];
}

export const DEFAULT_ACCOUNT: PaperAccount = {
  startingBalance: 10000,
  balance: 10000,
  leverage: 100,
  createdAt: new Date().toISOString(),
};

export const DEFAULT_PREFS: UserPrefs = {
  symbol: 'XAUUSD',
  timeframe: '15m',
  indicators: {
    ema20: true,
    ema50: true,
    rsi: true,
    macd: false,
  },
  soundEnabled: true,
  favorites: ['XAUUSD', 'XAUUSDm'],
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota full or unavailable
  }
}

export const loadAccount = (): PaperAccount => {
  const acc = readJson<PaperAccount>(KEYS.account, DEFAULT_ACCOUNT);
  if (typeof acc?.balance !== 'number' || !Number.isFinite(acc.balance)) return DEFAULT_ACCOUNT;
  return acc;
};
export const saveAccount = (account: PaperAccount) => writeJson(KEYS.account, account);

export const loadPositions = (): Position[] => {
  const list = readJson<Position[]>(KEYS.positions, []);
  return Array.isArray(list) ? list : [];
};
export const savePositions = (positions: Position[]) => writeJson(KEYS.positions, positions);

export const loadHistory = (): ClosedTrade[] => {
  const list = readJson<ClosedTrade[]>(KEYS.history, []);
  return Array.isArray(list) ? list : [];
};
export const saveHistory = (history: ClosedTrade[]) => writeJson(KEYS.history, history);

export const loadAlerts = (): PriceAlert[] => {
  const list = readJson<PriceAlert[]>(KEYS.alerts, []);
  return Array.isArray(list) ? list : [];
};
export const saveAlerts = (alerts: PriceAlert[]) => writeJson(KEYS.alerts, alerts);

export const loadPrefs = (): UserPrefs => {
  const p = readJson<Partial<UserPrefs>>(KEYS.prefs, DEFAULT_PREFS);
  return {
    symbol: p.symbol || DEFAULT_PREFS.symbol,
    timeframe: p.timeframe || DEFAULT_PREFS.timeframe,
    indicators: {
      ema20: p.indicators?.ema20 ?? true,
      ema50: p.indicators?.ema50 ?? true,
      rsi: p.indicators?.rsi ?? true,
      macd: p.indicators?.macd ?? false,
    },
    soundEnabled: p.soundEnabled ?? true,
    favorites: Array.isArray(p.favorites) ? p.favorites : DEFAULT_PREFS.favorites,
  };
};
export const savePrefs = (prefs: UserPrefs) => writeJson(KEYS.prefs, prefs);
