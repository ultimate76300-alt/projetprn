/**
 * Yoti Age Verification (AVS)
 * Docs: https://developers.yoti.com/age-verification/quick-start
 */

const YOTI_API = 'https://age.yoti.com/api/v1';
const YOTI_SDK_ID = process.env.YOTI_SDK_ID || '';
const YOTI_API_KEY = process.env.YOTI_API_KEY || '';

function isConfigured() {
  return Boolean(YOTI_SDK_ID && YOTI_API_KEY);
}

function headers() {
  return {
    Authorization: `Bearer ${YOTI_API_KEY}`,
    'Content-Type': 'application/json',
    'Yoti-SDK-Id': YOTI_SDK_ID,
  };
}

function launchUrl(sessionId) {
  return `https://age.yoti.com?sessionId=${encodeURIComponent(sessionId)}&sdkId=${encodeURIComponent(YOTI_SDK_ID)}`;
}

/**
 * Create OVER-18 session for French adult gate.
 */
async function createOver18Session({ callbackUrl, cancelUrl, notificationUrl, referenceId }) {
  if (!isConfigured()) {
    const err = new Error('Yoti non configuré (YOTI_SDK_ID / YOTI_API_KEY manquants)');
    err.code = 'YOTI_NOT_CONFIGURED';
    throw err;
  }

  const body = {
    type: 'OVER',
    ttl: 900,
    reference_id: referenceId || `po_${Date.now()}`,
    age_estimation: {
      allowed: true,
      threshold: 18,
      level: 'PASSIVE',
    },
    digital_id: {
      allowed: true,
      threshold: 18,
      age_estimation_allowed: true,
      age_estimation_threshold: 18,
    },
    doc_scan: {
      allowed: true,
      threshold: 18,
      authenticity: 'AUTO',
      level: 'PASSIVE',
      preset_issuing_country: 'FRA',
    },
    credit_card: { allowed: false },
    mobile: { allowed: false },
    callback: {
      auto: true,
      url: callbackUrl,
    },
    cancel_url: cancelUrl,
    synchronous_checks: true,
  };

  if (notificationUrl && String(notificationUrl).startsWith('https://')) {
    body.notification_url = notificationUrl;
  }

  const res = await fetch(`${YOTI_API}/sessions`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.context || data.message || data.error_code || `Yoti session error ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return {
    sessionId: data.id,
    expiresAt: data.expires_at,
    status: data.status,
    launchUrl: launchUrl(data.id),
  };
}

async function getSessionResult(sessionId) {
  if (!isConfigured()) {
    const err = new Error('Yoti non configuré');
    err.code = 'YOTI_NOT_CONFIGURED';
    throw err;
  }

  const res = await fetch(`${YOTI_API}/sessions/${encodeURIComponent(sessionId)}/result`, {
    method: 'GET',
    headers: headers(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.context || data.message || data.error_code || `Yoti result error ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

/** COMPLETE = passed threshold for OVER/UNDER (or age returned). FAIL = underage. */
function isAgePassed(result) {
  if (!result) return false;
  if (result.status === 'COMPLETE') return true;
  if (result.result === true) return true;
  return false;
}

module.exports = {
  isConfigured,
  createOver18Session,
  getSessionResult,
  isAgePassed,
  YOTI_SDK_ID,
};
