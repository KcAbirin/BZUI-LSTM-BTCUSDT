// trading-bot.js
// In-code dummy account (virtual wallet) and LSTM signal logic for paper trading.
// No exchange account, no API keys, no real funds: every balance lives in this JavaScript object.

export const BOT_CONFIG = {
  INITIAL_USDT: 10000,     // starting virtual cash
  INITIAL_BTC: 0,          // starting virtual BTC
  THRESHOLD_PCT: 0.05,     // ±% predicted move needed to trade (changeable in the UI)
  SIGNAL_STEP: 'end',      // 'next' = forecast[0] (+1 candle), 'end' = forecast[HORIZON-1]
  TRADE_BTC: 0.01,         // order size: fixed BTC quantity per trade (changeable in the UI)
  FEE_RATE: 0.001,         // 0.1% simulated fee per order (same as a typical spot taker fee)
  MIN_BTC: 0.00001,        // smallest order the bot will place
};

/** Creates a fresh dummy account. */
export function createWallet(initialUsdt = BOT_CONFIG.INITIAL_USDT, initialBtc = BOT_CONFIG.INITIAL_BTC) {
  return {
    initialUsdt,
    initialBtc,
    usdt: initialUsdt,
    btc: initialBtc,
    feesPaid: 0,
    trades: [],          // trade history (in memory)
    signals: { BUY: 0, SELL: 0, HOLD: 0 },
    lastSignal: null,    // { side, changePct, reason, time }
  };
}

/** Restores the wallet to its starting balances and clears history. */
export function resetWallet(wallet) {
  Object.assign(wallet, createWallet(wallet.initialUsdt, wallet.initialBtc));
  return wallet;
}

/** Total portfolio value in USDT at the given BTC price. */
export const equity = (wallet, price) => wallet.usdt + wallet.btc * price;

/** Starting value of the account at the given price (BTC part marked at that price). */
export const initialEquity = (wallet, price) => wallet.initialUsdt + wallet.initialBtc * price;

/** Net Profit/Loss in USDT and %. */
export function pnl(wallet, price) {
  const start = initialEquity(wallet, price);
  const value = equity(wallet, price) - start;
  return { value, pct: start ? (value / start) * 100 : 0 };
}

/** Position state: holding cash vs holding BTC. */
export function positionState(wallet) {
  if (wallet.btc >= BOT_CONFIG.MIN_BTC && wallet.usdt >= 1) return 'Mixed (cash + BTC)';
  if (wallet.btc >= BOT_CONFIG.MIN_BTC) return 'Holding BTC (long)';
  return 'Holding cash (flat)';
}

/** Expected % change between the forecast price and the last closed price. */
export const expectedChangePct = (forecastPrice, lastClose) => (forecastPrice / lastClose - 1) * 100;

/**
 * Turns a forecast into BUY / SELL / HOLD.
 * BUY  when change >= +threshold and USDT is available.
 * SELL when change <= -threshold and BTC is held.
 * HOLD otherwise.
 */
export function decideSignal(changePct, wallet, price, thresholdPct, cfg = BOT_CONFIG) {
  const minCost = cfg.MIN_BTC * price * (1 + cfg.FEE_RATE);
  if (changePct >= thresholdPct) {
    if (wallet.usdt >= minCost) return { side: 'BUY', reason: `forecast +${changePct.toFixed(4)}% ≥ +${thresholdPct}%` };
    return { side: 'HOLD', reason: 'BUY signal but no USDT available' };
  }
  if (changePct <= -thresholdPct) {
    if (wallet.btc >= cfg.MIN_BTC) return { side: 'SELL', reason: `forecast ${changePct.toFixed(4)}% ≤ -${thresholdPct}%` };
    return { side: 'HOLD', reason: 'SELL signal but no BTC held' };
  }
  return { side: 'HOLD', reason: `forecast ${changePct.toFixed(4)}% inside ±${thresholdPct}%` };
}

/**
 * Executes a simulated order at the last closed price.
 * Sizing rule: fixed BTC quantity (tradeBtc), capped by what the wallet can afford / holds.
 * Returns the trade record, or null if nothing was executed.
 */
export function executeOrder(wallet, side, price, tradeBtc, meta = {}, cfg = BOT_CONFIG) {
  let qty;
  if (side === 'BUY') {
    const affordable = wallet.usdt / (price * (1 + cfg.FEE_RATE));
    qty = Math.min(tradeBtc, affordable);
    if (qty < cfg.MIN_BTC) return null;
    const cost = qty * price;
    const fee = cost * cfg.FEE_RATE;
    wallet.usdt -= cost + fee;
    wallet.btc += qty;
    wallet.feesPaid += fee;
  } else if (side === 'SELL') {
    qty = Math.min(tradeBtc, wallet.btc);
    if (qty < cfg.MIN_BTC) return null;
    const proceeds = qty * price;
    const fee = proceeds * cfg.FEE_RATE;
    wallet.btc -= qty;
    wallet.usdt += proceeds - fee;
    wallet.feesPaid += fee;
  } else {
    return null;
  }
  // Clean floating-point dust.
  if (Math.abs(wallet.btc) < 1e-12) wallet.btc = 0;
  if (Math.abs(wallet.usdt) < 1e-9) wallet.usdt = 0;

  const trade = {
    id: wallet.trades.length + 1,
    time: Date.now(),
    candleTime: meta.candleTime ?? null,
    side,
    price,
    qty,
    value: qty * price,
    forecastPrice: meta.forecastPrice ?? null,
    changePct: meta.changePct ?? null,
    usdtAfter: wallet.usdt,
    btcAfter: wallet.btc,
    equityAfter: equity(wallet, price),
  };
  wallet.trades.push(trade);
  return trade;
}

/**
 * One bot step for one new closed candle: signal -> (maybe) order.
 * Returns { signal, trade, changePct }.
 */
export function botStep(wallet, { lastClose, forecastPrice, candleTime, thresholdPct, tradeBtc }) {
  const changePct = expectedChangePct(forecastPrice, lastClose);
  const signal = decideSignal(changePct, wallet, lastClose, thresholdPct);
  let trade = null;
  if (signal.side !== 'HOLD') {
    trade = executeOrder(wallet, signal.side, lastClose, tradeBtc, { candleTime, forecastPrice, changePct });
    if (!trade) signal.side = 'HOLD';
  }
  wallet.signals[signal.side] += 1;
  wallet.lastSignal = { ...signal, changePct, time: candleTime };
  return { signal, trade, changePct };
}
