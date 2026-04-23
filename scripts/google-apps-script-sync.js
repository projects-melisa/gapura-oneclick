/**
 * Google Apps Script — Near Real-Time Sync Trigger
 * 
 * Pushes change notifications to Vercel webhook endpoint
 * whenever Google Sheets data is modified.
 *
 * SETUP:
 * 1. Open target Google Sheet → Extensions → Apps Script
 * 2. Paste this entire file into Code.gs
 * 3. Run setupTriggers() once (will request authorization)
 * 4. Set Script Properties (Project Settings → Script Properties):
 *    - WEBHOOK_URL   = https://<your-vercel-domain>/api/integrations/google-sheets/webhook
 *    - WEBHOOK_SECRET = <same value as GOOGLE_SHEETS_WEBHOOK_SECRET in Vercel env>
 * 5. Verify: edit a cell in "NON CARGO" sheet → check Vercel function logs
 *
 * TRIGGERS INSTALLED:
 * - onSheetEdit    → fires on manual cell edits (instant, ~2-5s latency)
 * - scheduledSync  → fires every 1 minute (catches API/ImportRange writes)
 *
 * COST: $0 (Apps Script free tier = 90 min/day execution, ~6h/day trigger quota)
 */

// ─── Configuration ────────────────────────────────────────────────
const TARGET_SHEETS = ['NON CARGO', 'CGO'];
const DEBOUNCE_KEY = 'LAST_SYNC_TS';
const DEBOUNCE_MS = 30000; // 30s — skip if synced within this window

// ─── Core Webhook Dispatch ────────────────────────────────────────
// Complexity: Time O(1) | Space O(1)
function dispatchWebhook(triggerType, sheetName, rowNumber) {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('WEBHOOK_URL');
  const secret = props.getProperty('WEBHOOK_SECRET');

  if (!url || !secret) {
    console.error('[SYNC] Missing WEBHOOK_URL or WEBHOOK_SECRET in Script Properties');
    return;
  }

  // Debounce: skip if last sync was within threshold
  const now = Date.now();
  const lastSync = parseInt(props.getProperty(DEBOUNCE_KEY) || '0', 10);
  if (now - lastSync < DEBOUNCE_MS) {
    console.log('[SYNC] Debounced — last sync ' + ((now - lastSync) / 1000).toFixed(0) + 's ago');
    return;
  }

  const payload = {
    triggerType: triggerType,
    sheetName: sheetName || '',
    rowNumber: rowNumber || 0,
    timestamp: new Date().toISOString(),
    spreadsheetId: SpreadsheetApp.getActiveSpreadsheet().getId(),
  };

  const options = {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-irrs-webhook-secret': secret },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
    // 10s timeout — Vercel responds 202 immediately, sync runs in background
    followRedirects: true,
  };

  try {
    const response = UrlFetchApp.fetch(url, options);
    const code = response.getResponseCode();

    if (code >= 200 && code < 300) {
      props.setProperty(DEBOUNCE_KEY, String(now));
      console.log('[SYNC] Webhook dispatched — ' + code + ' — trigger: ' + triggerType);
    } else {
      console.error('[SYNC] Webhook failed — ' + code + ' — ' + response.getContentText().substring(0, 200));
    }
  } catch (err) {
    console.error('[SYNC] Webhook fetch error: ' + err.message);
  }
}

// ─── Trigger: Manual Cell Edits (Instant) ─────────────────────────
// Installable trigger — fires on user edits in browser
function onSheetEdit(e) {
  if (!e || !e.source) return;

  const sheet = e.source.getActiveSheet();
  const name = sheet.getName();

  if (TARGET_SHEETS.indexOf(name) === -1) return;

  const row = e.range ? e.range.getRow() : 0;
  dispatchWebhook('onEdit', name, row);
}

// ─── Trigger: Scheduled Poll (Every 1 Min) ────────────────────────
// Catches programmatic edits (API, ImportRange, add-ons)
function scheduledSync() {
  // Check if any target sheet was modified since last sync
  // Apps Script has no native "last modified" per sheet,
  // so we always dispatch — server-side SyncService handles dedup
  dispatchWebhook('scheduled', '', 0);
}

// ─── Trigger Installation ─────────────────────────────────────────
// Run this ONCE to install both triggers.
// Go to Run → setupTriggers → Authorize when prompted.
function setupTriggers() {
  // Remove existing triggers to avoid duplicates
  const existing = ScriptApp.getProjectTriggers();
  for (var i = 0; i < existing.length; i++) {
    ScriptApp.deleteTrigger(existing[i]);
  }

  // 1. Installable onEdit trigger — instant on manual edits
  ScriptApp.newTrigger('onSheetEdit')
    .forSpreadsheet(SpreadsheetApp.getActive())
    .onEdit()
    .create();

  // 2. Time-driven trigger — every 1 minute for programmatic edits
  ScriptApp.newTrigger('scheduledSync')
    .timeBased()
    .everyMinutes(1)
    .create();

  console.log('[SETUP] Triggers installed:');
  console.log('  - onSheetEdit (installable onEdit)');
  console.log('  - scheduledSync (every 1 min)');

  // Verify Script Properties exist
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('WEBHOOK_URL');
  const secret = props.getProperty('WEBHOOK_SECRET');

  if (!url) console.warn('[SETUP] ⚠ WEBHOOK_URL not set in Script Properties!');
  if (!secret) console.warn('[SETUP] ⚠ WEBHOOK_SECRET not set in Script Properties!');
  if (url && secret) console.log('[SETUP] ✓ Script Properties configured');
}

// ─── Manual Test ──────────────────────────────────────────────────
// Run this to test webhook connectivity without waiting for edit
function testWebhook() {
  // Reset debounce so test always fires
  PropertiesService.getScriptProperties().deleteProperty(DEBOUNCE_KEY);
  dispatchWebhook('manual_test', 'NON CARGO', 0);
}

// ─── Cleanup ──────────────────────────────────────────────────────
// Run to remove all triggers (e.g., before re-deploying)
function removeTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    ScriptApp.deleteTrigger(triggers[i]);
  }
  console.log('[CLEANUP] All triggers removed');
}
