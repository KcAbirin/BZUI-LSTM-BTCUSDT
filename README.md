# LSTM Crypto Paper-Trading Bot (BTC/USDT)

Laboratory activity: building and testing an LSTM crypto trading bot.

Author: Kc Jane Abirin · 2023-3771 · IT4D · MSU-IIT

## 1. Project overview

This project extends the [msuiit-ph/BZUI-LSTM-BTCUSDT](https://github.com/msuiit-ph/BZUI-LSTM-BTCUSDT) forecasting web app into an automated paper-trading bot.

The original app fetches live BTC/USDT candles, trains a tiny single-cell LSTM (`tiny-lstm.js`) in the browser and draws a 20-candle forecast. This version adds:

- a virtual wallet stored only in JavaScript (USDT, BTC, equity, Profit/Loss)
- a bot that turns each LSTM forecast into a BUY, SELL or HOLD decision
- simulated order execution with a trade history
- a dashboard card with Start, Stop and Reset controls, live balances and a trade table

### Files

| File | Role |
| --- | --- |
| `index.html` | Dashboard layout (bzUI). Adds the **Paper-trading bot** card. |
| `app.js` | Fetches candles, trains the LSTM, forecasts and draws the chart. Adds `runBot()`, which calls the bot once per new closed candle and updates the bot card. |
| `trading-bot.js` | **New.** Dummy account, signal rules and order execution. |
| `tiny-lstm.js` | Single-cell LSTM with BPTT training (unchanged). |
| `unroll-graph.js` | Unrolled LSTM network visualisation (unchanged). |
| `screenshots/` | Test evidence. |

## 2. Dummy account and trading strategy

### 2.1 Virtual wallet (`trading-bot.js`)

The wallet is a plain JavaScript object:

```js
{
  initialUsdt: 10000, initialBtc: 0,
  usdt: 10000, btc: 0,
  feesPaid: 0,
  trades: [],                       // in-memory trade history
  signals: { BUY: 0, SELL: 0, HOLD: 0 },
  lastSignal: null
}
```

- **Total equity (USDT)** = `usdt + btc × last closed price`
- **Net Profit/Loss** = `equity − initial equity` (also shown as a %)
- **Position state**: *Holding cash (flat)*, *Holding BTC (long)* or *Mixed (cash + BTC)*
- **Reset account** restores 10,000 USDT and 0 BTC and clears the trade history.

Nothing is saved to a server or to the browser's storage. Reloading the page also resets the account.

### 2.2 Signal rules (BUY / SELL / HOLD)

Each time a new closed candle arrives, `trainAndForecast()` retrains the LSTM and returns a 20-step forecast. The bot then computes:

```
expected change % = (forecast price / last closed price − 1) × 100
last closed price = closes[closes.length − 1]
```

| Condition | Decision |
| --- | --- |
| change ≥ +threshold **and** USDT is available | **BUY** |
| change ≤ −threshold **and** BTC is held | **SELL** |
| anything else | **HOLD** |

The bot evaluates each closed candle **once**, so it cannot trade twice on the same candle.

"Signal from" chooses which forecast price is compared:

- **Next candle (+1)**: `forecast[0]`. Very small moves; needs a low threshold.
- **End of forecast (+20)**: `forecast[19]`. Larger moves; works with ±0.05%.

### 2.3 Order execution

- Orders fill at the **last closed candle price**.
- **Sizing rule:** fixed BTC quantity per order (default 0.01 BTC). A BUY is capped by the USDT available; a SELL is capped by the BTC held.
- **Fee:** 0.1% of each order's value is deducted, to make the simulation more realistic.
- Each trade is added to the history with: time, side, price, quantity, value, forecast price, predicted % change, USDT after, BTC after and equity after.

### 2.4 Chosen parameters

| Parameter | Value used | Purpose |
| --- | --- | --- |
| `SYMBOL` | BTCUSDT | Spot pair from public klines |
| `INTERVAL` | 1s | Candle timeframe during the test |
| Candles loaded | 300 | Training data size |
| `WINDOW` / `HORIZON` | 20 / 20 | LSTM input length / forecast steps |
| `EPOCHS_PER_CANDLE` / `LR` | 30 / 0.005 | Training per new closed candle |
| Initial dummy balance | 10,000.00 USDT, 0 BTC | Virtual capital |
| Signal threshold | ±0.01% | Minimum predicted move to trade |
| Signal from | End of forecast (+20) | Which forecast step is compared |
| Trade size | 0.01 BTC | Fixed quantity per order |
| Fee | 0.1% per order | Simulated trading fee |

## 3. How to run

You need [VS Code](https://code.visualstudio.com/) with the **Live Server** extension, and a browser. No `npm install` is needed.

1. Get the project files:
   - **Download:** on this repository page, click **Code** → **Download ZIP**, then unzip it.
   - **Or clone with Git:** `git clone https://github.com/KcAbirin/BZUI-LSTM-BTCUSDT.git`
2. Open the folder in VS Code (**File** → **Open Folder**).
3. Right-click `index.html` and choose **Open with Live Server**. The page opens at `http://127.0.0.1:5500/index.html`.
4. Wait until the chart shows live candles and a forecast.
5. In the **Paper-trading bot** card, pick a threshold, signal step and trade size, then click **Start**.
6. Watch the balances and the trade table. Click **Stop** to pause or **Reset account** to start over.

Opening `index.html` by double-clicking it will not work, because the browser blocks JavaScript modules on `file://` pages.

## 4. Test results and screenshots

**Test settings:** timeframe `1s`, 300 candles, window size 20, threshold `±0.01%`, signal from `End of forecast (+20)`, trade size `0.01 BTC`, fee 0.1%. The bot ran for about 1 minute (55 closed candles, 17:56:44 to 17:57:31 on 18 December 2026).

### Screenshot 1: Dummy account and portfolio summary

![Dummy account and portfolio summary](screenshots/01-account-summary.png)

### Screenshot 2: Simulated trade execution log

![Simulated trade execution log](screenshots/02-trade-log.png)

### Screenshot 3: LSTM forecast chart and network visualisations

![LSTM forecast chart](screenshots/03-forecast-chart.png)

![Live LSTM network and unrolled cells](screenshots/04-network.png)

### Analysis

- **Trades:** over 55 one-second candles the bot made 25 BUY and 3 SELL orders and held on 27 candles (28 executed trades in total).
- **Result:** equity went from 10,000.00 to 9,980.84 USDT, a net loss of 19.16 USDT (-0.192%). Fees were 12.21 USDT of that loss. The rest came from the price falling to 44,421.10 after the bot had bought most of its BTC at around 44,440 to 44,474. At the end the account held 0.214706 BTC and 443.37 USDT.
- **Model accuracy:** over 241 predicted candles the LSTM MAPE was 0.008%, against 0.004% for the repeat-last-close baseline. The LSTM did not beat the naive baseline, so it learned little that is useful for 1-second prices.
- **Behaviour:** the forecast mostly followed the recent trend. From 17:56:46 to 17:57:09 the price rose from 44,440 to 44,459 and the model predicted further rises of about +0.04% to +0.09% every second, so the bot bought 23 times in a row until it ran out of USDT (trade 25 was a partial buy of 0.004706 BTC with the last 209 USDT). The forecast also flipped direction quickly: trades 26 to 28 were SELL, SELL, BUY at the same price of 44,470.45 within three seconds.
- **Threshold effect:** a ±0.01% threshold is small compared with how far the 20-step forecast moves, so the bot traded on about half of the candles. A higher threshold or a smaller trade size would reduce over-trading and fees.
- **Takeaway:** on 1-second candles the predicted moves are tiny and noisy, and the 0.1% fee per order is larger than the typical gain. The bot followed the forecast as designed, but the forecast was not accurate enough to trade profitably.

## 5. Limitations

- The LSTM has only 14 parameters and is retrained from random weights, so results differ on every run.
- 1-second prices are mostly noise; the forecast is not a reliable trading signal.
- Orders fill at the last close with no slippage or order book, so real trading would perform worse.
- This is an educational simulation and not financial advice.

## Credits

Based on [msuiit-ph/BZUI-LSTM-BTCUSDT](https://github.com/msuiit-ph/BZUI-LSTM-BTCUSDT). UI built with [bzUI](https://github.com/bonezegei/bzUI).
