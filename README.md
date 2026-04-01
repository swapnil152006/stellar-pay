# StellarPay – Simple XLM Payment dApp
> Send XLM on Stellar Testnet using Freighter Wallet

---

## 📁 Folder Structure

```
stellar-pay/
├── index.html      ← Main HTML shell + CDN script tags
├── style.css       ← Dark space theme + responsive layout
├── app.js          ← All logic: wallet, balance, transactions
└── README.md       ← This file
```

---

## ⚡ Quick Start (3 minutes)

### Step 1 — Install Freighter Wallet
1. Go to **https://www.freighter.app/**
2. Click "Add to Chrome" (or Firefox)
3. Follow the extension setup → create a new wallet or import one
4. **IMPORTANT:** Save your seed phrase somewhere safe

### Step 2 — Switch Freighter to Testnet
1. Open the Freighter extension popup
2. Click the **network selector** at the top (shows "Mainnet" by default)
3. Select **"Test SDF Network"** (this is Stellar Testnet)
4. You'll see your address now says TESTNET at the top

### Step 3 — Fund Your Account with Friendbot
Your testnet account starts with 0 XLM. Friendbot gives you free testnet XLM:

**Option A – Use the app:**
After connecting your wallet, click the "🚰 Fund this account with Friendbot" link.

**Option B – Use curl / browser:**
```
https://friendbot.stellar.org?addr=YOUR_PUBLIC_KEY
```
Replace `YOUR_PUBLIC_KEY` with your Freighter public key (starts with G...).
You'll receive 10,000 testnet XLM instantly.

### Step 4 — Run the App Locally

**Option A — Python (simplest):**
```bash
cd stellar-pay
python3 -m http.server 8080
# Open http://localhost:8080
```

**Option B — Node.js / npx:**
```bash
cd stellar-pay
npx serve .
# Open the URL shown in terminal (usually http://localhost:3000)
```

**Option C — VS Code Live Server:**
- Install the "Live Server" extension in VS Code
- Right-click `index.html` → "Open with Live Server"

> ⚠️ **Do NOT open index.html directly as a file:// URL.**
> Freighter and the Stellar SDK require an HTTP server (localhost is fine).

---

## 🔧 How It Works — Step by Step

### 1. Page Load
- The starfield canvas animation starts
- `StellarSdk` is initialised, connecting to Horizon Testnet (`https://horizon-testnet.stellar.org`)
- The app silently checks if Freighter has a previous session and restores it if so

### 2. Connect Wallet
- User clicks **"Connect Wallet"**
- App calls `freighterApi.isConnected()` to check extension is present
- Calls `freighterApi.requestAccess()` → Freighter popup appears
- User approves → app receives the **public key**
- Calls `HorizonServer.loadAccount(publicKey)` to fetch XLM balance
- UI transitions to the connected view

### 3. Send XLM
```
User fills in:
  • Recipient Address  (validated with StellarSdk.StrKey)
  • Amount in XLM     (validated against balance)
  • Memo (optional)

App:
  1. Loads sender account from Horizon (gets sequence number)
  2. Builds Transaction:
       TransactionBuilder → addOperation(payment) → setTimeout(30) → build()
  3. Serialises to XDR (transaction.toXDR())
  4. Sends XDR to Freighter (signTransaction) → popup appears
  5. User approves in Freighter popup
  6. App reconstructs signed tx from XDR
  7. Submits to Horizon: HorizonServer.submitTransaction(signedTx)
  8. Gets back { hash } → displayed in UI
  9. Links to https://stellar.expert/explorer/testnet/tx/{hash}
 10. Balance auto-refreshes
```

### 4. Error Handling
The app catches and translates Stellar error codes:

| Error Code        | User Message                                           |
|-------------------|--------------------------------------------------------|
| `op_underfunded`  | Insufficient XLM balance                              |
| `op_no_destination` | Recipient account doesn't exist on testnet         |
| `op_bad_auth`     | Authentication error — reconnect wallet               |
| `tx_bad_seq`      | Sequence mismatch — try again                         |
| HTTP 404 on load  | Account not funded — shows Friendbot link             |
| User cancels Freighter | "Transaction cancelled by user"                |

---

## 🔑 Key Files Explained

### `index.html`
Defines the page structure. Two CDN scripts are loaded:
- `@stellar/stellar-sdk` → provides `window.StellarSdk` (transaction building)
- `@stellar/freighter-api` → provides `window.freighterApi` (wallet signing)

### `style.css`
Pure CSS — no framework required. Uses CSS custom properties (`--cyan`, `--bg-card`, etc.) for consistent theming. Fully responsive down to 320px.

### `app.js`
Three key objects/modules:
- **`freighter`** — compatibility wrapper for Freighter API v1 and v2
- **`state`** — single source of truth (publicKey, balance, txHistory)
- **`HorizonServer`** — Stellar SDK Horizon client for Testnet

---

## 🔄 SDK Version Notes

If you see errors in the console, it may be due to CDN version mismatches. Check current versions and update the `<script>` src in `index.html`:

```html
<!-- Check latest at: https://unpkg.com/@stellar/stellar-sdk -->
<script src="https://unpkg.com/@stellar/stellar-sdk@13.1.0/dist/stellar-sdk.min.js"></script>

<!-- Check latest at: https://unpkg.com/@stellar/freighter-api -->
<script src="https://unpkg.com/@stellar/freighter-api@2.1.3/dist/index.min.js"></script>
```

---

## 🌐 Testnet Resources
- **Stellar Expert (Testnet):** https://stellar.expert/explorer/testnet
- **Horizon Testnet API:** https://horizon-testnet.stellar.org
- **Friendbot:** https://friendbot.stellar.org?addr=YOUR_KEY
- **Freighter Wallet:** https://www.freighter.app/
- **Stellar SDK Docs:** https://stellar.github.io/js-stellar-sdk/

---

## 🎁 Bonus Features Implemented
- ✅ Copy public key button (clipboard API with fallback)
- ✅ Last 3 transaction history with Explorer links
- ✅ Real-time input validation (address format + balance check)
- ✅ MAX button to auto-fill spendable amount
- ✅ Session restore on page refresh (if Freighter still permitted)
- ✅ Animated starfield background
- ✅ Toast notifications
- ✅ Friendbot quick-fund link

---

## ⚠️ Security Notes
- This dApp runs **entirely in your browser** — no backend server
- Your **private keys never leave Freighter** — only signed XDR is transmitted
- This is for **Testnet only** — testnet XLM has no real value
- Do NOT use real XLM (Mainnet) with this dApp without a full security audit
