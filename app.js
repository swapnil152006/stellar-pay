/* ═══════════════════════════════════════════════════════════
   StellarPay – app.js
   Stellar Testnet Payment dApp
   
   Dependencies (loaded via CDN in index.html):
   - @stellar/stellar-sdk  → global: StellarSdk
   - @stellar/freighter-api → global: window.freighterApi
═══════════════════════════════════════════════════════════ */

'use strict';

// ──────────────────────────────────────────────────────────
// CONSTANTS
// ──────────────────────────────────────────────────────────

const HORIZON_URL      = 'https://horizon-testnet.stellar.org';
const NETWORK_PASS     = 'Test SDF Network ; September 2015'; // StellarSdk.Networks.TESTNET
const EXPLORER_BASE    = 'https://stellar.expert/explorer/testnet';
const FRIENDBOT_URL    = 'https://friendbot.stellar.org';
const MIN_BALANCE_HOLD = 1;       // Stellar requires ≥1 XLM to keep account open
const MAX_HISTORY      = 3;       // How many recent transactions to show

// ──────────────────────────────────────────────────────────
// STATE
// ──────────────────────────────────────────────────────────

const state = {
  publicKey:       null,   // Connected wallet public key
  balance:         null,   // Current XLM balance (string)
  isConnected:     false,  // Wallet connection state
  isSending:       false,  // Transaction in progress
  txHistory:       [],     // Array of { hash, to, amount, time }
};

// ──────────────────────────────────────────────────────────
// STELLAR SDK INITIALISATION
// (Handle SDK v11+ Horizon namespace vs legacy StellarSdk.Server)
// ──────────────────────────────────────────────────────────

let HorizonServer;

function initStellarSdk() {
  if (typeof StellarSdk === 'undefined') {
    console.error('Stellar SDK not loaded. Check CDN links in index.html.');
    return false;
  }

  // SDK v11+ exposes StellarSdk.Horizon.Server
  // SDK v10 and below exposes StellarSdk.Server
  const ServerClass = (StellarSdk.Horizon && StellarSdk.Horizon.Server)
    ? StellarSdk.Horizon.Server
    : StellarSdk.Server;

  try {
    HorizonServer = new ServerClass(HORIZON_URL);
    console.log('✓ Stellar SDK initialised – Horizon:', HORIZON_URL);
    return true;
  } catch (err) {
    console.error('Failed to initialise Horizon server:', err);
    return false;
  }
}

// ──────────────────────────────────────────────────────────
// FREIGHTER WALLET COMPATIBILITY LAYER
// Handles both Freighter API v1.x and v2.x
// ──────────────────────────────────────────────────────────

const freighter = {

  /** Check if the Freighter extension is installed in the browser */
  async isInstalled() {
    if (!window.freighterApi) return false;
    try {
      const result = await window.freighterApi.isConnected();
      // v2: returns { isConnected: boolean }
      if (result && typeof result === 'object' && 'isConnected' in result) {
        return result.isConnected;
      }
      // v1: returns boolean directly
      return Boolean(result);
    } catch (e) {
      return false;
    }
  },

  /**
   * Request wallet access – opens Freighter popup.
   * Returns the user's public key on success.
   */
  async requestAccess() {
    if (!window.freighterApi) throw new Error('Freighter extension not found.');

    // v2 API: requestAccess()
    if (typeof window.freighterApi.requestAccess === 'function') {
      const result = await window.freighterApi.requestAccess();
      // v2 may return { address: string } or { error: string }
      if (result && result.error) throw new Error(result.error);
      if (result && result.address) return result.address;
      // Some v2 builds return the address string directly
      if (typeof result === 'string' && result.startsWith('G')) return result;
    }

    // v1 API: getPublicKey()
    if (typeof window.freighterApi.getPublicKey === 'function') {
      const pk = await window.freighterApi.getPublicKey();
      if (pk && pk.startsWith && pk.startsWith('G')) return pk;
      if (pk && typeof pk === 'object' && pk.publicKey) return pk.publicKey;
    }

    throw new Error('Unable to retrieve public key from Freighter.');
  },

  /**
   * Get current address without prompting (if already permitted).
   */
  async getAddress() {
    if (!window.freighterApi) throw new Error('Freighter not found.');

    // v2
    if (typeof window.freighterApi.getAddress === 'function') {
      const result = await window.freighterApi.getAddress();
      if (result && result.address) return result.address;
      if (typeof result === 'string') return result;
    }

    // v1
    if (typeof window.freighterApi.getPublicKey === 'function') {
      const pk = await window.freighterApi.getPublicKey();
      if (typeof pk === 'string') return pk;
      if (pk && pk.publicKey) return pk.publicKey;
    }

    throw new Error('Could not retrieve address.');
  },

  /**
   * Sign a transaction XDR with Freighter.
   * Returns the signed XDR string.
   */
  async signTransaction(xdr) {
    if (!window.freighterApi) throw new Error('Freighter not found.');

    if (typeof window.freighterApi.signTransaction !== 'function') {
      throw new Error('freighterApi.signTransaction is not available.');
    }

    // v2 accepts (xdr, options)
    const result = await window.freighterApi.signTransaction(xdr, {
      networkPassphrase: NETWORK_PASS,
      network: 'TESTNET',
      accountToSign: state.publicKey,
    });

    // v2 returns { signedTxXdr: string } or { error: string }
    if (result && result.error) throw new Error(result.error);
    if (result && result.signedTxXdr) return result.signedTxXdr;

    // v1 returns the signed XDR string directly
    if (typeof result === 'string') return result;

    throw new Error('Unexpected response from Freighter signTransaction.');
  },
};

// ──────────────────────────────────────────────────────────
// STARFIELD CANVAS
// ──────────────────────────────────────────────────────────

function initStarfield() {
  const canvas = document.getElementById('starfield');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let stars = [];
  let W, H;

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  function createStars(count) {
    stars = Array.from({ length: count }, () => ({
      x:    Math.random() * W,
      y:    Math.random() * H,
      r:    Math.random() * 1.2 + 0.2,
      a:    Math.random(),
      da:   (Math.random() - 0.5) * 0.005,
      dx:   (Math.random() - 0.5) * 0.06,
      dy:   (Math.random() - 0.5) * 0.06,
    }));
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    stars.forEach(s => {
      s.x += s.dx; s.y += s.dy;
      s.a += s.da;
      if (s.a <= 0 || s.a >= 1) s.da *= -1;
      if (s.x < 0) s.x = W; if (s.x > W) s.x = 0;
      if (s.y < 0) s.y = H; if (s.y > H) s.y = 0;

      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(180, 210, 255, ${s.a * 0.6})`;
      ctx.fill();
    });
    requestAnimationFrame(draw);
  }

  resize();
  createStars(180);
  draw();
  window.addEventListener('resize', () => { resize(); createStars(180); });
}

// ──────────────────────────────────────────────────────────
// UI HELPERS
// ──────────────────────────────────────────────────────────

/** Show a short floating toast message */
function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  toast.classList.add('show');
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.classList.add('hidden'), 300);
  }, 2500);
}

/** Shorten a Stellar address: GABCD...WXYZ */
function shortenAddress(address, start = 6, end = 4) {
  if (!address || address.length < start + end + 3) return address;
  return `${address.slice(0, start)}…${address.slice(-end)}`;
}

/** Show/hide the Freighter-not-installed warning */
function showFreighterWarning(show) {
  document.getElementById('freighter-warning').classList.toggle('hidden', !show);
}

/** Render the wallet-connected state */
function renderConnectedState() {
  // Header buttons
  document.getElementById('btn-connect').classList.add('hidden');
  document.getElementById('btn-disconnect').classList.remove('hidden');

  // Cards
  document.getElementById('connect-prompt').classList.add('hidden');
  document.getElementById('wallet-card').classList.remove('hidden');
  document.getElementById('send-card').classList.remove('hidden');
  document.getElementById('tx-history-card').classList.remove('hidden');

  // Address display
  document.getElementById('wallet-address').textContent = shortenAddress(state.publicKey, 8, 6);

  // Friendbot link
  const fbLink = document.getElementById('friendbot-link');
  fbLink.href = `${FRIENDBOT_URL}?addr=${state.publicKey}`;
  fbLink.classList.remove('hidden');

  // Max hint
  updateMaxHint();
  renderTxHistory();
}

/** Render the disconnected / idle state */
function renderDisconnectedState() {
  document.getElementById('btn-connect').classList.remove('hidden');
  document.getElementById('btn-disconnect').classList.add('hidden');

  document.getElementById('connect-prompt').classList.remove('hidden');
  document.getElementById('wallet-card').classList.add('hidden');
  document.getElementById('send-card').classList.add('hidden');
  document.getElementById('tx-history-card').classList.add('hidden');
  document.getElementById('tx-result').classList.add('hidden');

  document.getElementById('balance-amount').textContent = '—';
}

/** Update the "Max: X XLM" hint in the amount field */
function updateMaxHint() {
  const hint = document.getElementById('max-hint');
  if (state.balance !== null) {
    const spendable = Math.max(0, parseFloat(state.balance) - MIN_BALANCE_HOLD - 0.00001);
    hint.textContent = `Max: ${spendable.toFixed(7)} XLM`;
  } else {
    hint.textContent = 'Max: — XLM';
  }
}

/** Set send button to loading state */
function setSendLoading(isLoading) {
  const btn  = document.getElementById('btn-send');
  const icon = document.getElementById('send-btn-icon');
  const text = document.getElementById('send-btn-text');

  btn.disabled = isLoading;
  state.isSending = isLoading;

  if (isLoading) {
    icon.innerHTML = '<span class="loading-spinner"></span>';
    text.textContent = 'Sending…';
  } else {
    icon.textContent = '✦';
    text.textContent = 'Send XLM';
  }
}

/** Render transaction result panel */
function renderTxResult({ success, hash, message, amount, to }) {
  const card = document.getElementById('tx-result');
  card.className = 'card tx-result ' + (success ? 'success' : 'error');

  const explorerLink = hash
    ? `<div class="tx-hash-row">
         <span class="tx-hash-label">Transaction Hash</span>
         <span class="tx-hash">${hash}</span>
       </div>
       <a href="${EXPLORER_BASE}/tx/${hash}" target="_blank" class="btn-explorer">
         View on Explorer ↗
       </a>`
    : '';

  card.innerHTML = `
    <div class="result-header">
      <span class="result-icon">${success ? '✅' : '❌'}</span>
      <span class="result-title ${success ? 'success-text' : 'error-text'}">
        ${success ? 'Transaction Sent!' : 'Transaction Failed'}
      </span>
    </div>
    <p class="result-detail">${message}</p>
    ${explorerLink}
    <button class="btn-dismiss" onclick="dismissResult()">Dismiss</button>
  `;

  card.classList.remove('hidden');
  card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function dismissResult() {
  document.getElementById('tx-result').classList.add('hidden');
}

/** Render transaction history */
function renderTxHistory() {
  const list = document.getElementById('tx-history-list');

  if (state.txHistory.length === 0) {
    list.innerHTML = '<li class="tx-empty">No transactions yet.</li>';
    return;
  }

  list.innerHTML = state.txHistory.map((tx, i) => `
    <li class="tx-item" style="animation-delay: ${i * 0.05}s">
      <div class="tx-item-left">
        <div class="tx-item-to">→ ${shortenAddress(tx.to, 6, 4)}</div>
        <div class="tx-item-time">${tx.time}</div>
      </div>
      <span class="tx-item-amount">−${tx.amount} XLM</span>
      <a href="${EXPLORER_BASE}/tx/${tx.hash}" target="_blank" class="tx-item-link" title="View on Explorer">↗</a>
    </li>
  `).join('');
}

// ──────────────────────────────────────────────────────────
// BALANCE
// ──────────────────────────────────────────────────────────

async function fetchBalance(publicKey) {
  try {
    const account = await HorizonServer.loadAccount(publicKey);
    const nativeBalance = account.balances.find(b => b.asset_type === 'native');
    return nativeBalance ? nativeBalance.balance : '0';
  } catch (err) {
    // 404 = account not yet funded on testnet
    if (err.response && err.response.status === 404) {
      return null; // Signals unfunded account
    }
    throw err;
  }
}

async function refreshBalance() {
  if (!state.isConnected || !state.publicKey) return;

  const refreshIcon = document.getElementById('refresh-icon')?.parentElement;
  if (refreshIcon) refreshIcon.classList.add('spinning');

  try {
    const balance = await fetchBalance(state.publicKey);
    if (balance === null) {
      document.getElementById('balance-amount').textContent = '0.00';
      state.balance = '0';
      showToast('⚠ Account not funded yet. Use Friendbot!');
    } else {
      state.balance = balance;
      document.getElementById('balance-amount').textContent = parseFloat(balance).toFixed(4);
      updateMaxHint();
    }
  } catch (err) {
    showToast('Could not fetch balance. Check network.');
    console.error('Balance fetch error:', err);
  } finally {
    if (refreshIcon) refreshIcon.classList.remove('spinning');
  }
}

// ──────────────────────────────────────────────────────────
// WALLET: CONNECT / DISCONNECT
// ──────────────────────────────────────────────────────────

async function connectWallet() {
  // 1. Check SDK is ready
  if (!HorizonServer) {
    showToast('Stellar SDK not loaded. Refresh the page.');
    return;
  }

  // 2. Check Freighter is installed
  const installed = await freighter.isInstalled();
  if (!installed) {
    showFreighterWarning(true);
    showToast('Please install Freighter wallet extension.');
    return;
  }
  showFreighterWarning(false);

  // 3. Update button state
  const btn = document.getElementById('btn-connect');
  const originalText = btn.innerHTML;
  btn.innerHTML = '<span class="loading-spinner"></span> Connecting…';
  btn.disabled = true;

  try {
    // 4. Request access from Freighter
    const publicKey = await freighter.requestAccess();

    if (!publicKey || !publicKey.startsWith('G')) {
      throw new Error('Invalid public key returned by Freighter.');
    }

    // 5. Update state
    state.publicKey  = publicKey;
    state.isConnected = true;

    // 6. Update UI
    renderConnectedState();

    // 7. Fetch balance
    await refreshBalance();

    showToast('✓ Wallet connected!');
    console.log('Connected:', publicKey);

  } catch (err) {
    console.error('Wallet connection error:', err);
    const msg = err.message || 'Connection failed.';
    showToast('Connection error: ' + msg.slice(0, 60));
  } finally {
    btn.innerHTML = originalText;
    btn.disabled = false;
  }
}

function disconnectWallet() {
  state.publicKey  = null;
  state.balance    = null;
  state.isConnected = false;

  // Clear form fields
  document.getElementById('recipient-address').value = '';
  document.getElementById('send-amount').value = '';
  document.getElementById('memo-field').value = '';

  // Reset validation UI
  clearFieldState('recipient');
  clearFieldState('amount');

  renderDisconnectedState();
  showToast('Wallet disconnected.');
}

async function copyAddress() {
  if (!state.publicKey) return;
  try {
    await navigator.clipboard.writeText(state.publicKey);
    const btn = document.getElementById('copy-btn');
    btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--success)" stroke-width="2.5">
      <polyline points="20 6 9 17 4 12"/>
    </svg>`;
    showToast('✓ Address copied!');
    setTimeout(() => {
      btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
      </svg>`;
    }, 2000);
  } catch (e) {
    // Clipboard API unavailable in some browsers
    showToast('Copy manually: ' + shortenAddress(state.publicKey));
  }
}

// ──────────────────────────────────────────────────────────
// INPUT VALIDATION
// ──────────────────────────────────────────────────────────

/** Check if a string is a valid Stellar public key */
function isValidStellarAddress(address) {
  if (!address) return false;
  try {
    // StellarSdk.StrKey.isValidEd25519PublicKey is the reliable check
    if (StellarSdk.StrKey && typeof StellarSdk.StrKey.isValidEd25519PublicKey === 'function') {
      return StellarSdk.StrKey.isValidEd25519PublicKey(address);
    }
    // Fallback: basic format check
    return /^G[A-Z0-9]{55}$/.test(address);
  } catch {
    return false;
  }
}

function setFieldState(fieldName, status /* 'valid' | 'invalid' | 'none' */, errorMsg) {
  const input  = document.getElementById(fieldName === 'recipient' ? 'recipient-address' : 'send-amount');
  const statusEl = fieldName === 'recipient' ? document.getElementById('recipient-status') : null;
  const errorEl  = document.getElementById(fieldName + '-error');

  input.classList.remove('valid', 'invalid');
  if (status === 'valid') {
    input.classList.add('valid');
    if (statusEl) statusEl.textContent = '✓';
    if (errorEl)  errorEl.classList.add('hidden');
  } else if (status === 'invalid') {
    input.classList.add('invalid');
    if (statusEl) statusEl.textContent = '✗';
    if (errorEl) {
      errorEl.textContent = errorMsg || 'Invalid';
      errorEl.classList.remove('hidden');
    }
  } else {
    if (statusEl) statusEl.textContent = '';
    if (errorEl)  errorEl.classList.add('hidden');
  }
}

function clearFieldState(fieldName) {
  setFieldState(fieldName, 'none');
}

function validateRecipient() {
  const val = document.getElementById('recipient-address').value.trim();
  if (!val) { clearFieldState('recipient'); return true; }

  if (!isValidStellarAddress(val)) {
    setFieldState('recipient', 'invalid', 'Not a valid Stellar public key (must start with G)');
    return false;
  }
  if (val === state.publicKey) {
    setFieldState('recipient', 'invalid', 'Cannot send XLM to yourself');
    return false;
  }
  setFieldState('recipient', 'valid');
  return true;
}

function validateAmount() {
  const val     = parseFloat(document.getElementById('send-amount').value);
  const balance = parseFloat(state.balance || '0');
  const maxSpend = balance - MIN_BALANCE_HOLD - 0.00001;

  if (isNaN(val) || document.getElementById('send-amount').value === '') {
    clearFieldState('amount');
    return true;
  }
  if (val <= 0) {
    setFieldState('amount', 'invalid', 'Amount must be greater than 0');
    return false;
  }
  if (val > maxSpend) {
    setFieldState('amount', 'invalid',
      `Insufficient balance. Max spendable: ${Math.max(0, maxSpend).toFixed(7)} XLM (keeping 1 XLM reserve)`
    );
    return false;
  }
  setFieldState('amount', 'valid');
  return true;
}

function setMaxAmount() {
  if (state.balance === null) return;
  const maxSpend = Math.max(0, parseFloat(state.balance) - MIN_BALANCE_HOLD - 0.00001);
  document.getElementById('send-amount').value = maxSpend.toFixed(7);
  validateAmount();
}

// ──────────────────────────────────────────────────────────
// SEND TRANSACTION
// ──────────────────────────────────────────────────────────

async function sendXLM() {

  // 0. Guard: wallet must be connected
  if (!state.isConnected || !state.publicKey) {
    showToast('Please connect your wallet first.');
    return;
  }

  // 1. Read & validate inputs
  const recipientAddress = document.getElementById('recipient-address').value.trim();
  const amountInput      = document.getElementById('send-amount').value.trim();
  const memo             = document.getElementById('memo-field').value.trim();

  const recipientOk = validateRecipient();
  const amountOk    = validateAmount();

  if (!recipientAddress) {
    setFieldState('recipient', 'invalid', 'Recipient address is required');
    return;
  }
  if (!amountInput) {
    setFieldState('amount', 'invalid', 'Amount is required');
    return;
  }
  if (!recipientOk || !amountOk) return;

  const amount = parseFloat(amountInput);
  if (isNaN(amount) || amount <= 0) {
    setFieldState('amount', 'invalid', 'Enter a valid positive amount');
    return;
  }

  // 2. Hide previous result
  dismissResult();

  // 3. Begin loading state
  setSendLoading(true);

  try {

    // ── STEP 1: Load sender account from Horizon ──
    console.log('Loading account…');
    let sourceAccount;
    try {
      sourceAccount = await HorizonServer.loadAccount(state.publicKey);
    } catch (err) {
      if (err.response && err.response.status === 404) {
        throw new Error('Your account is not funded yet. Use Friendbot to add testnet XLM!');
      }
      throw new Error('Failed to load account: ' + (err.message || 'Network error'));
    }

    // ── STEP 2: Build Transaction ──
    console.log('Building transaction…');
    let txBuilder = new StellarSdk.TransactionBuilder(sourceAccount, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: NETWORK_PASS,
    });

    // Payment operation
    txBuilder = txBuilder.addOperation(
      StellarSdk.Operation.payment({
        destination: recipientAddress,
        asset:       StellarSdk.Asset.native(),          // XLM
        amount:      amount.toFixed(7),                  // Must be a string
      })
    );

    // Optional memo
    if (memo) {
      txBuilder = txBuilder.addMemo(StellarSdk.Memo.text(memo));
    }

    // Set transaction timeout (30 seconds)
    const transaction = txBuilder.setTimeout(30).build();
    const xdr = transaction.toXDR();
    console.log('Transaction XDR built ✓');

    // ── STEP 3: Sign with Freighter ──
    console.log('Requesting Freighter signature…');
    let signedXDR;
    try {
      signedXDR = await freighter.signTransaction(xdr);
    } catch (err) {
      const msg = err.message || '';
      if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('reject') || msg.toLowerCase().includes('declined')) {
        throw new Error('Transaction was cancelled by user.');
      }
      throw new Error('Signing failed: ' + msg);
    }

    if (!signedXDR) throw new Error('Freighter returned an empty signature.');
    console.log('Transaction signed ✓');

    // ── STEP 4: Reconstruct & Submit ──
    console.log('Submitting to Stellar Testnet…');
    const signedTx = StellarSdk.TransactionBuilder.fromXDR(signedXDR, NETWORK_PASS);
    const result   = await HorizonServer.submitTransaction(signedTx);
    const txHash   = result.hash;
    console.log('Transaction submitted! Hash:', txHash);

    // ── STEP 5: Success ──
    renderTxResult({
      success: true,
      hash:    txHash,
      message: `Successfully sent ${amount.toFixed(7)} XLM to ${shortenAddress(recipientAddress)}`,
      amount:  amount.toFixed(7),
      to:      recipientAddress,
    });

    // Add to history
    addToHistory({ hash: txHash, to: recipientAddress, amount: amount.toFixed(7) });

    // Clear form
    document.getElementById('recipient-address').value = '';
    document.getElementById('send-amount').value = '';
    document.getElementById('memo-field').value = '';
    clearFieldState('recipient');
    clearFieldState('amount');

    // Refresh balance
    await refreshBalance();

  } catch (err) {
    console.error('Transaction error:', err);

    // Parse Stellar Horizon error codes for user-friendly messages
    let errorMessage = err.message || 'Transaction failed.';
    
    if (err.response && err.response.data) {
      const extras = err.response.data.extras;
      if (extras && extras.result_codes) {
        const ops = extras.result_codes.operations || [];
        const tx  = extras.result_codes.transaction;
        
        if (ops.includes('op_underfunded')) {
          errorMessage = 'Insufficient XLM balance to complete this transaction.';
        } else if (ops.includes('op_no_destination')) {
          errorMessage = 'Destination account does not exist on Stellar Testnet. It must be funded first.';
        } else if (ops.includes('op_bad_auth')) {
          errorMessage = 'Authentication error. Please reconnect your wallet.';
        } else if (tx === 'tx_bad_seq') {
          errorMessage = 'Transaction sequence mismatch. Please try again.';
        } else if (tx === 'tx_insufficient_fee') {
          errorMessage = 'Transaction fee is too low.';
        } else {
          errorMessage = `Stellar error: tx=${tx}, ops=${ops.join(', ')}`;
        }
      }
    }

    renderTxResult({
      success: false,
      message: errorMessage,
    });

  } finally {
    setSendLoading(false);
  }
}

// ──────────────────────────────────────────────────────────
// TRANSACTION HISTORY
// ──────────────────────────────────────────────────────────

function addToHistory({ hash, to, amount }) {
  const now = new Date();
  const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  state.txHistory.unshift({ hash, to, amount, time });
  if (state.txHistory.length > MAX_HISTORY) {
    state.txHistory = state.txHistory.slice(0, MAX_HISTORY);
  }
  renderTxHistory();
}

// ──────────────────────────────────────────────────────────
// SESSION RESTORE
// Attempt to reconnect silently if Freighter is still permitted.
// ──────────────────────────────────────────────────────────

async function tryRestoreSession() {
  if (!window.freighterApi) return;

  try {
    // Check if we already have permission (Freighter v2 isAllowed, v1 isConnected)
    let isAllowed = false;

    if (typeof window.freighterApi.isAllowed === 'function') {
      const result = await window.freighterApi.isAllowed();
      isAllowed = (typeof result === 'boolean') ? result : result?.isAllowed;
    } else {
      // v1 – if getPublicKey succeeds without prompting, we're connected
      const connected = await freighter.isInstalled();
      isAllowed = connected;
    }

    if (!isAllowed) return;

    const publicKey = await freighter.getAddress();
    if (!publicKey || !publicKey.startsWith('G')) return;

    state.publicKey   = publicKey;
    state.isConnected = true;
    renderConnectedState();
    await refreshBalance();
    console.log('Session restored for:', publicKey);
  } catch (e) {
    // Silent fail – user will manually connect
    console.log('No previous session to restore.');
  }
}

// ──────────────────────────────────────────────────────────
// INITIALISATION
// ──────────────────────────────────────────────────────────

async function init() {
  // 1. Start starfield
  initStarfield();

  // 2. Initialise Stellar SDK
  if (!initStellarSdk()) {
    showToast('⚠ Stellar SDK failed to load. Check console.');
    return;
  }

  // 3. Check if Freighter is installed
  const freighterInstalled = await freighter.isInstalled();
  if (!freighterInstalled && window.freighterApi === undefined) {
    // Extension not in browser at all
    showFreighterWarning(true);
  }

  // 4. Attempt silent session restore
  await tryRestoreSession();

  console.log('StellarPay initialised ✓');
}

// Run when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
