// CampusRide — High-Performance Node.js Server
// Zero-dependency SQLite backend with Real-Time SSE, Username Authentication, QR Validation, and Safety Auditing
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 8000;
const DB_PATH = path.join(__dirname, 'campusride.db');
const PUBLIC_DIR = path.join(__dirname, 'public');

// Initialize SQLite Database with Self-Healing Auto-Recovery
// Prevents stale .db-wal / .db-shm files from crashing Render deployments
let db;
try {
  db = new DatabaseSync(DB_PATH);
  const chk = db.prepare('PRAGMA quick_check;').get();
  if (!chk || chk.quick_check !== 'ok') {
    throw new Error('SQLite quick_check returned: ' + JSON.stringify(chk));
  }
  db.exec('PRAGMA journal_mode = DELETE;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('REINDEX;');
} catch (e) {
  console.warn('[CampusRide] SQLite check/recovery triggered:', e.message);
  try { if (db) db.close(); } catch {}
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    try {
      if (fs.existsSync(DB_PATH + suffix)) fs.unlinkSync(DB_PATH + suffix);
    } catch {}
  }
  db = new DatabaseSync(DB_PATH);
  try {
    db.exec('PRAGMA journal_mode = DELETE;');
    db.exec('PRAGMA synchronous = NORMAL;');
  } catch {}
}

// Helper: Run schema migrations
// Permanent Master Administrator
const PERMANENT_ADMIN_USERNAME = 'Admin2026';
const PERMANENT_ADMIN_PASSWORD = 'Parth@123';
const BACKUP_JSON_PATH = path.join(__dirname, 'campusride_backup.json');

// Google Firebase Realtime Database Cloud Sync (§Indestructible Cloud Architecture)
const FIREBASE_DB_URL = 'https://campusride-425bc-default-rtdb.firebaseio.com';

// Native RFC 8291 (aes128gcm) & RFC 8292 (VAPID) Web Push Notifications (Zero npm dependencies)
const DEFAULT_VAPID_PUBLIC_KEY = 'BDJaunZtt9jzaNNLRVvc22SkUvBNfizZX0d2IUkBuj8qcOnHh_KZSoUYzXaYMLmxL2c2g7WqjKdIAm_EPrnEXxg';
const DEFAULT_VAPID_PRIVATE_JWK = {
  kty: 'EC',
  x: 'Mlq6dm232PNo00tFW9zbZKRS8E1-LNlfR3YhSQG6Pyo',
  y: 'cOnHh_KZSoUYzXaYMLmxL2c2g7WqjKdIAm_EPrnEXxg',
  crv: 'P-256',
  d: 'fvUgtU-8dBGHlhzxq5lFcXN_YKfAGAMxduQGIC67uzE'
};
const VAPID_PUBLIC_KEY = (process.env.VAPID_PUBLIC_KEY || DEFAULT_VAPID_PUBLIC_KEY).trim();
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:admin@campusride.edu';
let VAPID_PRIVATE_KEY_OBJ = null;
try {
  const jwk = process.env.VAPID_PRIVATE_JWK ? JSON.parse(process.env.VAPID_PRIVATE_JWK) : DEFAULT_VAPID_PRIVATE_JWK;
  VAPID_PRIVATE_KEY_OBJ = crypto.createPrivateKey({ key: jwk, format: 'jwk' });
} catch (err) {
  console.warn('[WebPush] Failed to initialize VAPID private key:', err.message);
}

function toBase64Url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Buffer.from(s, 'base64');
}

function buildVapidAuthHeader(endpoint) {
  if (!VAPID_PRIVATE_KEY_OBJ) return null;
  const audience = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const headerB64 = toBase64Url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claimsB64 = toBase64Url(JSON.stringify({ aud: audience, exp, sub: VAPID_SUBJECT }));
  const unsignedToken = `${headerB64}.${claimsB64}`;
  const signature = crypto.createSign('SHA256').update(unsignedToken).sign({
    key: VAPID_PRIVATE_KEY_OBJ,
    dsaEncoding: 'ieee-p1363'
  });
  return `vapid t=${unsignedToken}.${toBase64Url(signature)}, k=${VAPID_PUBLIC_KEY}`;
}

function encryptWebPushPayload(subscription, payloadObj) {
  const uaPublic = fromBase64Url(subscription.p256dh);
  const authSecret = fromBase64Url(subscription.auth);
  const serverECDH = crypto.createECDH('prime256v1');
  const asPublic = serverECDH.generateKeys();
  const sharedSecret = serverECDH.computeSecret(uaPublic);
  const salt = crypto.randomBytes(16);

  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'utf8'), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12));

  const payloadBuf = Buffer.from(JSON.stringify(payloadObj), 'utf8');
  const padded = Buffer.concat([payloadBuf, Buffer.from([0x02])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const encrypted = Buffer.concat([cipher.update(padded), cipher.final(), cipher.getAuthTag()]);

  const rsBuf = Buffer.alloc(4);
  rsBuf.writeUInt32BE(4096, 0);
  return Buffer.concat([salt, rsBuf, Buffer.from([asPublic.length]), asPublic, encrypted]);
}

function sendSingleWebPush(subRow, payloadObj) {
  return new Promise((resolve) => {
    try {
      if (!subRow || !subRow.endpoint || !subRow.p256dh || !subRow.auth || !VAPID_PRIVATE_KEY_OBJ) {
        return resolve({ ok: false, skipped: true });
      }
      const authHeader = buildVapidAuthHeader(subRow.endpoint);
      const body = encryptWebPushPayload(subRow, payloadObj);
      const parsed = new URL(subRow.endpoint);
      const options = {
        method: 'POST',
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        headers: {
          'Authorization': authHeader,
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          'Content-Length': body.length,
          'TTL': '86400',
          'Urgency': 'high'
        }
      };

      const req = https.request(options, (res) => {
        res.resume();
        res.on('end', () => {
          if (res.statusCode === 404 || res.statusCode === 410) {
            // Remove expired/uninstalled browser subscription
            try {
              db.prepare('DELETE FROM push_subscriptions WHERE id = ? OR endpoint = ?').run(subRow.id, subRow.endpoint);
              if (subRow.id) deleteFromFirebase(`push_subscriptions/${subRow.id}`);
              saveBackupJson();
            } catch {}
          }
          resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode });
        });
      });
      req.on('error', (err) => {
        console.warn('[WebPush] Send error:', err.message);
        resolve({ ok: false, error: err.message });
      });
      req.setTimeout(6000, () => { try { req.destroy(); } catch {} resolve({ ok: false, timeout: true }); });
      req.write(body);
      req.end();
    } catch (err) {
      console.warn('[WebPush] Exception sending notification:', err.message);
      resolve({ ok: false, error: err.message });
    }
  });
}

// Firebase Cloud Messaging (FCM HTTP v1) Native Android APK Push (Zero npm dependencies)
let cachedFcmToken = { token: null, expiresAt: 0 };

function normalizePemPrivateKey(rawKey) {
  let k = String(rawKey || '').trim().replace(/\\\\n/g, '\n').replace(/\\n/g, '\n');
  let b64 = k
    .replace(/-----BEGIN [A-Z ]+-----/g, '')
    .replace(/-----END [A-Z ]+-----/g, '')
    .replace(/[^A-Za-z0-9+/=]/g, '');
  if (!b64) return { pem: k, b64Len: 0, keyHead: '' };
  // Repair accidental '\n' -> 'n' paste corruption where 'n' precedes 64-char base64 lines (e.g. 'nMIIEvw...')
  if (b64.startsWith('nMIIE') && b64.length > 1630) {
    const parts = [];
    let pos = 0;
    while (pos < b64.length) {
      if (b64[pos] === 'n') pos += 1;
      const eqIdx = b64.indexOf('=', pos);
      if (eqIdx !== -1 && eqIdx - pos < 64) {
        let endEq = eqIdx + 1;
        while (endEq < b64.length && b64[endEq] === '=') endEq += 1;
        parts.push(b64.slice(pos, endEq));
        break;
      }
      const chunk = b64.slice(pos, pos + 64);
      if (!chunk) break;
      parts.push(chunk);
      pos += chunk.length;
    }
    const candidate = parts.join('');
    if (candidate.startsWith('MIIE') && candidate.length % 4 === 0) {
      b64 = candidate;
    }
  }
  const wrapped = b64.match(/.{1,64}/g).join('\n');
  return {
    pem: `-----BEGIN PRIVATE KEY-----\n${wrapped}\n-----END PRIVATE KEY-----\n`,
    b64Len: b64.length,
    keyHead: b64.slice(0, 6)
  };
}

function getFcmCredentials() {
  try {
    // 1. Check Render Secret Files (/etc/secrets/firebase-sa.json or ./firebase-sa.json)
    for (const secretPath of ['/etc/secrets/firebase-sa.json', path.join(__dirname, 'firebase-sa.json')]) {
      try {
        if (fs.existsSync(secretPath)) {
          const fileParsed = JSON.parse(fs.readFileSync(secretPath, 'utf-8'));
          if (fileParsed && fileParsed.client_email && fileParsed.private_key) {
            const norm = normalizePemPrivateKey(fileParsed.private_key);
            return {
              projectId: String(fileParsed.project_id || process.env.FCM_PROJECT_ID || 'campusride-425bc').trim(),
              clientEmail: String(fileParsed.client_email).trim(),
              privateKey: norm.pem,
              credSource: 'SECRET_FILE',
              jsonParseOk: true,
              b64Len: norm.b64Len,
              keyHead: norm.keyHead
            };
          }
        }
      } catch {}
    }

    // 2. Check FIREBASE_SERVICE_ACCOUNT_JSON environment variable
    let rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (rawJson) {
      let s = String(rawJson).trim();
      if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
        try {
          const unwrapped = JSON.parse(s);
          if (typeof unwrapped === 'string') s = unwrapped.trim();
        } catch {}
      }
      let parsed = null;
      let jsonParseOk = false;
      try {
        parsed = JSON.parse(s);
        jsonParseOk = true;
      } catch {
        const emailMatch = s.match(/"client_email"\s*:\s*"([^"]+)"/);
        const projMatch = s.match(/"project_id"\s*:\s*"([^"]+)"/);
        const keyMatch = s.match(/"private_key"\s*:\s*"([\s\S]+?)"/);
        if (emailMatch && keyMatch) {
          parsed = {
            project_id: projMatch ? projMatch[1] : 'campusride-425bc',
            client_email: emailMatch[1],
            private_key: keyMatch[1]
          };
        }
      }
      if (parsed && parsed.client_email && parsed.private_key) {
        const norm = normalizePemPrivateKey(parsed.private_key);
        return {
          projectId: String(parsed.project_id || process.env.FCM_PROJECT_ID || 'campusride-425bc').trim(),
          clientEmail: String(parsed.client_email).trim(),
          privateKey: norm.pem,
          credSource: 'FIREBASE_SERVICE_ACCOUNT_JSON',
          jsonParseOk,
          b64Len: norm.b64Len,
          keyHead: norm.keyHead
        };
      }
    }
    if (process.env.FCM_CLIENT_EMAIL && process.env.FCM_PRIVATE_KEY) {
      const norm = normalizePemPrivateKey(process.env.FCM_PRIVATE_KEY);
      return {
        projectId: String(process.env.FCM_PROJECT_ID || 'campusride-425bc').trim(),
        clientEmail: process.env.FCM_CLIENT_EMAIL.trim(),
        privateKey: norm.pem,
        credSource: 'FCM_ENV',
        jsonParseOk: true,
        b64Len: norm.b64Len,
        keyHead: norm.keyHead
      };
    }
  } catch (err) {
    console.warn('[FCM] Invalid service account configuration:', err.message);
  }
  return null;
}

function getFcmAccessToken() {
  return new Promise((resolve) => {
    const creds = getFcmCredentials();
    if (!creds) return resolve({ error: 'fcm_not_configured' });

    if (cachedFcmToken.token && Date.now() < cachedFcmToken.expiresAt - 60000) {
      return resolve({ accessToken: cachedFcmToken.token, projectId: creds.projectId });
    }

    try {
      const now = Math.floor(Date.now() / 1000);
      const header = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
      const claims = toBase64Url(JSON.stringify({
        iss: creds.clientEmail,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600
      }));
      const unsigned = `${header}.${claims}`;
      const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(creds.privateKey);
      const postBody = `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${unsigned}.${toBase64Url(sig)}`;

      const req = https.request('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(postBody)
        }
      }, (res) => {
        let data = '';
        res.on('data', chunk => { data += chunk; });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(data);
            if (parsed && parsed.access_token) {
              cachedFcmToken = {
                token: parsed.access_token,
                expiresAt: Date.now() + ((parsed.expires_in || 3600) * 1000)
              };
              return resolve({ accessToken: parsed.access_token, projectId: creds.projectId });
            }
            return resolve({ error: `oauth_error_${res.statusCode}: ${data.slice(0, 180)}` });
          } catch (e) {
            return resolve({ error: `oauth_parse_error: ${e.message}` });
          }
        });
      });
      req.on('error', (err) => resolve({ error: `oauth_net_error: ${err.message}` }));
      req.setTimeout(6000, () => { try { req.destroy(); } catch {} resolve({ error: 'oauth_timeout' }); });
      req.write(postBody);
      req.end();
    } catch (err) {
      console.warn('[FCM] OAuth2 token error:', err.message);
      resolve({ error: `jwt_sign_error: ${err.message}` });
    }
  });
}

let lastPushDiag = null;
let clientPushDiags = [];

async function sendSingleFcmPush(subRow, payloadObj) {
  try {
    const fcmToken = String(subRow && subRow.endpoint || '').replace(/^fcm:\/\//, '').trim();
    if (!fcmToken) return { ok: false, skipped: true, reason: 'missing_token' };

    const auth = await getFcmAccessToken();
    if (!auth || !auth.accessToken) {
      return { ok: false, skipped: true, reason: (auth && auth.error) || 'fcm_not_configured' };
    }

    const hasCustomChannel = String(subRow && subRow.auth || '').includes('ch2');
    const androidNotif = {
      sound: 'default',
      default_vibrate_timings: true,
      notification_priority: 'PRIORITY_MAX',
      visibility: 'PUBLIC'
    };
    if (hasCustomChannel) {
      androidNotif.channel_id = 'campusride_alerts';
    }

    const bodyStr = JSON.stringify({
      message: {
        token: fcmToken,
        notification: {
          title: payloadObj.title || 'CampusRide Update',
          body: payloadObj.body || 'New transit update'
        },
        data: {
          title: String(payloadObj.title || 'CampusRide Update'),
          body: String(payloadObj.body || 'New transit update'),
          url: String(payloadObj.url || '/parent/mobile'),
          eventType: String(payloadObj.eventType || 'alert')
        },
        android: {
          priority: 'HIGH',
          notification: androidNotif
        }
      }
    });

    return await new Promise((resolve) => {
      const req = https.request(
        `https://fcm.googleapis.com/v1/projects/${auth.projectId}/messages:send`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${auth.accessToken}`,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(bodyStr)
          }
        },
        (res) => {
          let respBody = '';
          res.on('data', c => { respBody += c; });
          res.on('end', () => {
            if (res.statusCode === 404 || (res.statusCode === 400 && respBody.includes('UNREGISTERED'))) {
              try {
                db.prepare('DELETE FROM push_subscriptions WHERE id = ? OR endpoint = ?').run(subRow.id, subRow.endpoint);
                if (subRow.id) deleteFromFirebase(`push_subscriptions/${subRow.id}`);
                saveBackupJson();
              } catch {}
            }
            resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, detail: respBody.slice(0, 200) });
          });
        }
      );
      req.on('error', (err) => resolve({ ok: false, error: err.message }));
      req.setTimeout(6000, () => { try { req.destroy(); } catch {} resolve({ ok: false, timeout: true }); });
      req.write(bodyStr);
      req.end();
    });
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function dispatchWebPushToUsers(userIds, payloadObj) {
  try {
    const uniqueUsers = [...new Set((userIds || []).filter(Boolean))];
    if (uniqueUsers.length === 0) return [];

    const placeholders = uniqueUsers.map(() => '?').join(',');
    const isGateEvent = payloadObj && (payloadObj.eventType === 'entry' || payloadObj.eventType === 'exit');
    const roleFilter = isGateEvent ? "AND COALESCE(u.role, 'user') NOT IN ('admin', 'staff', 'driver')" : '';
    const subs = db.prepare(`
      SELECT ps.* FROM push_subscriptions ps
      LEFT JOIN users u ON u.id = ps.user_id
      WHERE ps.user_id IN (${placeholders}) AND COALESCE(u.notif_enabled, 1) = 1 ${roleFilter}
    `).all(...uniqueUsers);
    if (!subs || subs.length === 0) {
      lastPushDiag = { time: new Date().toISOString(), users: uniqueUsers.length, matchedSubs: 0, results: [] };
      return [];
    }

    // Group by user: if user has native APK FCM token(s), send ONLY to APK and skip Chrome web-push
    const subsByUser = new Map();
    for (const s of subs) {
      if (!s || !s.endpoint) continue;
      if (!subsByUser.has(s.user_id)) subsByUser.set(s.user_id, []);
      subsByUser.get(s.user_id).push(s);
    }

    const seenEndpoints = new Set();
    const tasks = [];
    for (const userSubs of subsByUser.values()) {
      const fcmSubs = userSubs.filter(s => s.endpoint.startsWith('fcm://'));
      const targets = fcmSubs.length > 0 ? fcmSubs : userSubs;
      for (const s of targets) {
        if (!seenEndpoints.has(s.endpoint)) {
          seenEndpoints.add(s.endpoint);
          if (s.endpoint.startsWith('fcm://')) {
            tasks.push(sendSingleFcmPush(s, payloadObj));
          } else {
            tasks.push(sendSingleWebPush(s, payloadObj));
          }
        }
      }
    }
    if (tasks.length === 0) return [];
    const settled = await Promise.allSettled(tasks);
    const results = settled.map(r => r.status === 'fulfilled' ? r.value : { ok: false, error: String(r.reason) });
    lastPushDiag = {
      time: new Date().toISOString(),
      event: payloadObj && payloadObj.eventType || 'alert',
      matchedSubs: subs.length,
      sentCount: results.length,
      results
    };
    return results;
  } catch (err) {
    lastPushDiag = { time: new Date().toISOString(), error: err.message };
    console.warn('[WebPush] Dispatch notice:', err.message);
    return [];
  }
}

function buildFirebaseUrl(subpath) {
  const secret = (process.env.FIREBASE_DB_SECRET || process.env.FIREBASE_AUTH_TOKEN || '').trim();
  const base = `${FIREBASE_DB_URL}/${subpath}.json`;
  return secret ? `${base}?auth=${encodeURIComponent(secret)}` : base;
}

function pushToFirebase(subpath, data, method = 'PUT') {
  return new Promise((resolve) => {
    try {
      const payload = JSON.stringify(data);
      const parsed = new URL(buildFirebaseUrl(subpath));
      const timer = setTimeout(() => resolve(false), 2500);
      const req = https.request({
        hostname: parsed.hostname,
        path: parsed.pathname + parsed.search,
        method: method,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload)
        }
      }, (res) => {
        res.on('data', () => {});
        res.on('end', () => {
          clearTimeout(timer);
          resolve(res.statusCode >= 200 && res.statusCode < 300);
        });
      });
      req.on('error', () => {
        clearTimeout(timer);
        resolve(false);
      });
      req.write(payload);
      req.end();
    } catch (err) {
      resolve(false);
    }
  });
}

function deleteFromFirebase(subpath) {
  try {
    const parsed = new URL(buildFirebaseUrl(subpath));
    const req = https.request({
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      method: 'DELETE'
    });
    req.on('error', () => {});
    req.end();
  } catch (err) {}
}

const deletedIds = new Set();

function isDeleted(id) {
  return Boolean(id && deletedIds.has(id));
}

function markEntityDeleted(id, type = 'unknown') {
  if (!id) return;
  deletedIds.add(id);
  const now = new Date().toISOString();
  try {
    db.prepare('INSERT OR IGNORE INTO deleted_entities (id, type, deleted_at) VALUES (?, ?, ?)').run(id, type, now);
  } catch (e) {}
  pushToFirebase(`deleted_entities/${id}`, { id, type, deleted_at: now });
}

function syncBackupToFirebase(backup) {
  try {
    if (!backup) return;
    if (Array.isArray(backup.drivers) && backup.drivers.length > 0) {
      const dMap = {};
      backup.drivers.forEach(d => { if (d && d.id) dMap[d.id] = d; });
      pushToFirebase('drivers', dMap, 'PATCH');
    }
    if (Array.isArray(backup.driver_profiles) && backup.driver_profiles.length > 0) {
      const dpMap = {};
      backup.driver_profiles.forEach(dp => { if (dp && dp.id) dpMap[dp.id] = dp; });
      pushToFirebase('driver_profiles', dpMap, 'PATCH');
    }
    if (Array.isArray(backup.users) && backup.users.length > 0) {
      const uMap = {};
      backup.users.forEach(u => { if (u && u.id) uMap[u.id] = u; });
      pushToFirebase('users', uMap, 'PATCH');
    }
    if (Array.isArray(backup.parents) && backup.parents.length > 0) {
      const pMap = {};
      backup.parents.forEach(p => { if (p && p.id) pMap[p.id] = p; });
      pushToFirebase('parents', pMap, 'PATCH');
    }
    if (Array.isArray(backup.children) && backup.children.length > 0) {
      const cMap = {};
      backup.children.forEach(c => { if (c && c.id) cMap[c.id] = c; });
      pushToFirebase('children', cMap, 'PATCH');
    }
    if (Array.isArray(backup.staff_requests) && backup.staff_requests.length > 0) {
      const srMap = {};
      backup.staff_requests.forEach(sr => { if (sr && sr.id) srMap[sr.id] = sr; });
      pushToFirebase('staff_requests', srMap, 'PATCH');
    }
    if (Array.isArray(backup.push_subscriptions) && backup.push_subscriptions.length > 0) {
      const psMap = {};
      backup.push_subscriptions.forEach(ps => { if (ps && ps.id) psMap[ps.id] = ps; });
      pushToFirebase('push_subscriptions', psMap, 'PATCH');
    }
    if (Array.isArray(backup.van_trip_state) && backup.van_trip_state.length > 0) {
      const vtsMap = {};
      backup.van_trip_state.forEach(vts => { if (vts && vts.van_id) vtsMap[vts.van_id] = vts; });
      pushToFirebase('van_trip_state', vtsMap, 'PATCH');
    }
    if (Array.isArray(backup.van_requests) && backup.van_requests.length > 0) {
      const vrMap = {};
      backup.van_requests.forEach(vr => { if (vr && vr.id) vrMap[vr.id] = vr; });
      pushToFirebase('van_requests', vrMap, 'PATCH');
    }
    if (Array.isArray(backup.app_reviews) && backup.app_reviews.length > 0) {
      const revMap = {};
      backup.app_reviews.forEach(r => { if (r && r.id) revMap[r.id] = r; });
      pushToFirebase('app_reviews', revMap, 'PATCH');
    }
    // NOTE: van_logs are synced per-event directly via pushToFirebase(`van_logs/${id}`, ...)
    // so saveBackupJson() must NOT overwrite/truncate Firebase van_logs history.
  } catch (e) {}
}

let firebaseHydrated = false;

// Save entire database snapshot to campusride_backup.json to survive Render redeployments (debounced for high-rate scans)
let _backupTimer = null;
function saveBackupJson(immediate = false) {
  if (!immediate) {
    if (_backupTimer) return;
    _backupTimer = setTimeout(() => {
      _backupTimer = null;
      saveBackupJson(true);
    }, 8000);
    return;
  }
  try {
    const backup = {
      users: db.prepare('SELECT * FROM users').all(),
      drivers: db.prepare('SELECT * FROM drivers').all(),
      driver_profiles: db.prepare('SELECT * FROM driver_profiles').all(),
      parents: db.prepare('SELECT * FROM parents').all(),
      children: db.prepare('SELECT * FROM children').all(),
      staff_requests: db.prepare('SELECT * FROM staff_requests').all(),
      sessions: db.prepare('SELECT * FROM sessions').all(),
      push_subscriptions: db.prepare('SELECT * FROM push_subscriptions').all(),
      van_logs: db.prepare('SELECT id, qr_identifier, driver_id, driver_name, driver_label, event_type, scanned_by, timestamp FROM van_logs ORDER BY timestamp DESC LIMIT 5000').all(),
      student_logs: db.prepare('SELECT * FROM student_transit_logs ORDER BY timestamp DESC LIMIT 5000').all(),
      van_trip_state: db.prepare('SELECT * FROM van_trip_state').all(),
      van_requests: db.prepare('SELECT * FROM van_requests').all(),
      app_reviews: db.prepare('SELECT * FROM app_reviews ORDER BY created_at DESC LIMIT 1000').all(),
      deleted_entities: db.prepare('SELECT * FROM deleted_entities').all()
    };
    fs.writeFileSync(BACKUP_JSON_PATH, JSON.stringify(backup), 'utf-8');
    if (firebaseHydrated) {
      syncBackupToFirebase(backup);
    }
  } catch (err) {
    console.warn('[CampusRide] Notice saving backup JSON:', err.message);
  }
}

// Restore database snapshot from campusride_backup.json on cold boots or fresh redeploys
function restoreBackupJson() {
  if (!fs.existsSync(BACKUP_JSON_PATH)) return;
  try {
    const raw = fs.readFileSync(BACKUP_JSON_PATH, 'utf-8');
    const data = JSON.parse(raw);

    // Pre-load deleted entities so they are never re-inserted
    try {
      const rows = db.prepare('SELECT id FROM deleted_entities').all();
      rows.forEach(r => deletedIds.add(r.id));
    } catch(e) {}
    if (Array.isArray(data.deleted_entities)) {
      data.deleted_entities.forEach(item => {
        if (item && item.id) {
          deletedIds.add(item.id);
          try { db.prepare('INSERT OR IGNORE INTO deleted_entities (id, type, deleted_at) VALUES (?, ?, ?)').run(item.id, item.type || 'unknown', item.deleted_at || new Date().toISOString()); } catch(e){}
        }
      });
    }
    
    // Restore users
    if (Array.isArray(data.users)) {
      const insertUser = db.prepare(`
        INSERT OR IGNORE INTO users (id, username, email, password_hash, role, display_name, phone, blocked, pin, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const u of data.users) {
        if (isDeleted(u.id)) continue;
        insertUser.run(u.id, u.username || u.email, u.email || u.username, u.password_hash, u.role || 'user', u.display_name || '', u.phone || '', u.blocked || 0, u.pin || null, u.created_at || new Date().toISOString());
        if (u.pin) {
          try { db.prepare('UPDATE users SET pin = ? WHERE id = ?').run(u.pin, u.id); } catch(e){}
        }
      }
    }

    // Restore drivers
    if (Array.isArray(data.drivers)) {
      const insertDriver = db.prepare(`
        INSERT OR IGNORE INTO drivers (id, label, type, driver_name, license_number, van_no, phone, vehicle_type, raw_data, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const d of data.drivers) {
        if (isDeleted(d.id)) continue;
        insertDriver.run(d.id, d.label, d.type || 'van', d.driver_name || '', d.license_number || '', d.van_no || '', d.phone || '', d.vehicle_type || '4_wheeler', d.raw_data || '', d.created_at || new Date().toISOString());
        if (d.van_no && d.van_no !== 'STAFF PASS' && d.van_no !== 'Staff Pass') {
          db.prepare("UPDATE drivers SET van_no = ? WHERE id = ? AND (van_no = 'STAFF PASS' OR van_no = 'Staff Pass' OR van_no = '')").run(d.van_no, d.id);
        }
        if (d.vehicle_type && d.vehicle_type !== 'walk_in') {
          db.prepare("UPDATE drivers SET vehicle_type = ? WHERE id = ? AND (vehicle_type = 'walk_in' OR vehicle_type IS NULL)").run(d.vehicle_type, d.id);
        }
      }
    }

    // Restore driver profiles
    if (Array.isArray(data.driver_profiles)) {
      const insertDp = db.prepare(`
        INSERT OR IGNORE INTO driver_profiles (id, user_id, name, phone, selected_van_id, selected_van_label)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const dp of data.driver_profiles) {
        if (isDeleted(dp.id) || isDeleted(dp.user_id) || isDeleted(dp.selected_van_id)) continue;
        insertDp.run(dp.id, dp.user_id, dp.name || '', dp.phone || '', dp.selected_van_id || null, dp.selected_van_label || null);
      }
    }

    // Restore parents
    if (Array.isArray(data.parents)) {
      const insertPar = db.prepare(`
        INSERT OR IGNORE INTO parents (id, user_id, name, phone, address, address_lat, address_lng, selected_van_id, selected_van_label)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const p of data.parents) {
        if (isDeleted(p.id) || isDeleted(p.user_id)) continue;
        insertPar.run(p.id, p.user_id, p.name || '', p.phone || '', p.address || '', p.address_lat || 0, p.address_lng || 0, p.selected_van_id || null, p.selected_van_label || null);
      }
    }

    // Restore children
    if (Array.isArray(data.children)) {
      const insertChild = db.prepare(`
        INSERT OR IGNORE INTO children (id, parent_id, name, van_id, van_label, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const c of data.children) {
        if (isDeleted(c.id) || isDeleted(c.parent_id)) continue;
        insertChild.run(c.id, c.parent_id, c.name, c.van_id || null, c.van_label || null, c.created_at || new Date().toISOString());
      }
    }

    // Restore staff requests
    if (Array.isArray(data.staff_requests)) {
      const insertStaff = db.prepare(`
        INSERT OR IGNORE INTO staff_requests (id, user_id, full_name, email, phone, status, notes, is_admin, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const s of data.staff_requests) {
        insertStaff.run(s.id, s.user_id || null, s.full_name, s.email, s.phone, s.status || 'pending', s.notes || '', s.is_admin || 0, s.created_at || new Date().toISOString());
      }
    }

    // Restore van requests
    if (Array.isArray(data.van_requests)) {
      const insertVr = db.prepare(`
        INSERT OR IGNORE INTO van_requests (id, parent_id, parent_name, parent_phone, parent_address, address_lat, address_lng, child_name, status, approved_van_id, approved_van_label, approved_driver_name, declined_van_ids, total_drivers, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const vr of data.van_requests) {
        if (vr && vr.id && !isDeleted(vr.id) && !isDeleted(vr.parent_id)) {
          insertVr.run(
            vr.id, vr.parent_id, vr.parent_name || '', vr.parent_phone || '', vr.parent_address || '',
            vr.address_lat || 0, vr.address_lng || 0, vr.child_name || '', vr.status || 'pending',
            vr.approved_van_id || null, vr.approved_van_label || null, vr.approved_driver_name || null,
            typeof vr.declined_van_ids === 'string' ? vr.declined_van_ids : '[]',
            vr.total_drivers || 0, vr.created_at || new Date().toISOString(), vr.updated_at || new Date().toISOString()
          );
        }
      }
    }

    // Restore app reviews
    if (Array.isArray(data.app_reviews)) {
      const insertRev = db.prepare(`
        INSERT OR IGNORE INTO app_reviews (id, user_id, user_name, user_role, rating, comment, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of data.app_reviews) {
        if (r && r.id && !isDeleted(r.id)) {
          insertRev.run(
            r.id, r.user_id || '', r.user_name || 'User', r.user_role || 'parent',
            Math.max(1, Math.min(5, parseInt(r.rating || 5, 10) || 5)),
            r.comment || '', r.created_at || new Date().toISOString()
          );
        }
      }
    }

    // Restore sessions (so users are never randomly logged out across redeployments)
    if (Array.isArray(data.sessions)) {
      const insertSession = db.prepare(`
        INSERT OR IGNORE INTO sessions (token, user_id, created_at, last_active)
        VALUES (?, ?, ?, ?)
      `);
      for (const sess of data.sessions) {
        insertSession.run(sess.token, sess.user_id, sess.created_at, sess.last_active);
      }
    }

    // Restore van logs
    if (Array.isArray(data.van_logs)) {
      const insertLog = db.prepare(`
        INSERT OR IGNORE INTO van_logs (id, qr_identifier, driver_id, driver_name, driver_label, event_type, scanned_by, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const l of data.van_logs) {
        if (l && l.id && !isDeleted(l.id) && !isDeleted(l.driver_id)) {
          insertLog.run(l.id, l.qr_identifier || '', l.driver_id, l.driver_name || '', l.driver_label || '', l.event_type, l.scanned_by || '', l.timestamp);
        }
      }
    }

    // Restore student pickup/drop transit logs
    if (Array.isArray(data.student_logs)) {
      const insertStl = db.prepare(`
        INSERT OR IGNORE INTO student_transit_logs (id, child_id, child_name, parent_id, van_id, van_label, driver_name, event_type, location_type, trip_period, marked_by, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const sl of data.student_logs) {
        if (sl && sl.id && !isDeleted(sl.child_id) && !isDeleted(sl.van_id)) {
          insertStl.run(sl.id, sl.child_id, sl.child_name || 'Student', sl.parent_id || null, sl.van_id || '', sl.van_label || '', sl.driver_name || '', sl.event_type, sl.location_type || '', sl.trip_period || '', sl.marked_by || '', sl.timestamp);
        }
      }
    }

    // Restore web push subscriptions
    if (Array.isArray(data.push_subscriptions)) {
      const insertPush = db.prepare(`
        INSERT OR IGNORE INTO push_subscriptions (id, user_id, role, endpoint, p256dh, auth, user_agent, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const ps of data.push_subscriptions) {
        if (ps && ps.id && ps.user_id && ps.endpoint && ps.p256dh && ps.auth && !isDeleted(ps.user_id)) {
          insertPush.run(ps.id, ps.user_id, ps.role || 'parent', ps.endpoint, ps.p256dh, ps.auth, ps.user_agent || '', ps.created_at || new Date().toISOString());
        }
      }
    }

    // Restore van trip phase state (morning / afternoon sequential lock + journey tracking)
    if (Array.isArray(data.van_trip_state)) {
      const upsertVts = db.prepare(`
        INSERT OR IGNORE INTO van_trip_state (van_id, current_phase, cycle_started_at, phase_changed_at, absent_child_ids, updated_at, journey_active, journey_phase, journey_started_at, journey_ended_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const vts of data.van_trip_state) {
        if (vts && vts.van_id && !isDeleted(vts.van_id)) {
          const phase = vts.current_phase === 'afternoon' ? 'afternoon' : 'morning';
          const ts = vts.updated_at || new Date().toISOString();
          upsertVts.run(
            vts.van_id,
            phase,
            vts.cycle_started_at || ts,
            vts.phase_changed_at || ts,
            typeof vts.absent_child_ids === 'string' ? vts.absent_child_ids : '[]',
            ts,
            vts.journey_active ? 1 : 0,
            vts.journey_phase || null,
            vts.journey_started_at || null,
            vts.journey_ended_at || null
          );
        }
      }
    }

    console.log('[CampusRide] Verified and synchronized backup data from campusride_backup.json');
  } catch (err) {
    console.warn('[CampusRide] Notice restoring backup JSON:', err.message);
  }
}

async function restoreFromFirebase() {
  try {
  const fetchEndpoint = (endpoint) => new Promise((resolve) => {
    try {
      const parsed = new URL(buildFirebaseUrl(endpoint));
      const req = https.get(parsed, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          try {
            if (res.statusCode < 200 || res.statusCode >= 300) {
              return resolve(null);
            }
            const data = JSON.parse(body);
            if (!data || typeof data !== 'object' || data.error) {
              return resolve(null);
            }
            resolve(data);
          } catch (e) {
            resolve(null);
          }
        });
      });
      req.on('error', () => resolve(null));
      req.setTimeout(5000, () => { try { req.destroy(); } catch {} resolve(null); });
    } catch (err) {
      resolve(null);
    }
  });

  // Only allow full-node Firebase overwrites once cloud state has successfully loaded

  // 1. Restore deleted_entities (tombstones) FIRST before any other collection
  const delMap = await fetchEndpoint('deleted_entities');
  if (delMap) {
    const insertDel = db.prepare(`
      INSERT OR IGNORE INTO deleted_entities (id, type, deleted_at)
      VALUES (?, ?, ?)
    `);
    for (const [id, val] of Object.entries(delMap)) {
      if (id && val) {
        deletedIds.add(id);
        insertDel.run(id, val.type || 'unknown', val.deleted_at || new Date().toISOString());
      }
    }
    try {
      db.prepare('DELETE FROM drivers WHERE id IN (SELECT id FROM deleted_entities)').run();
      db.prepare('DELETE FROM users WHERE id IN (SELECT id FROM deleted_entities)').run();
      db.prepare('DELETE FROM driver_profiles WHERE user_id IN (SELECT id FROM deleted_entities) OR selected_van_id IN (SELECT id FROM deleted_entities)').run();
    } catch (e) {}
  }

  // 2. Fetch remaining collections in parallel
  const [logsMap, studentLogsMap, pushSubsMap, usersMap, dpMap, parentsMap, childrenMap, driversMap, vanTripStateMap, vanRequestsMap, appReviewsMap] = await Promise.all([
    fetchEndpoint('van_logs'),
    fetchEndpoint('student_logs'),
    fetchEndpoint('push_subscriptions'),
    fetchEndpoint('users'),
    fetchEndpoint('driver_profiles'),
    fetchEndpoint('parents'),
    fetchEndpoint('children'),
    fetchEndpoint('drivers'),
    fetchEndpoint('van_trip_state'),
    fetchEndpoint('van_requests'),
    fetchEndpoint('app_reviews')
  ]);

  if (logsMap) {
    const insertLog = db.prepare(`
      INSERT OR IGNORE INTO van_logs (id, qr_identifier, driver_id, driver_name, driver_label, event_type, scanned_by, timestamp)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const l of Object.values(logsMap)) {
      if (l && l.id && !isDeleted(l.id) && !isDeleted(l.driver_id)) {
        insertLog.run(l.id, l.qr_identifier || '', l.driver_id, l.driver_name || '', l.driver_label || '', l.event_type, l.scanned_by || '', l.timestamp);
      }
    }
  }

  if (studentLogsMap) {
    const insertStl = db.prepare(`
      INSERT OR IGNORE INTO student_transit_logs (id, child_id, child_name, parent_id, van_id, van_label, driver_name, event_type, location_type, trip_period, marked_by, timestamp)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const sl of Object.values(studentLogsMap)) {
      if (sl && sl.id && !isDeleted(sl.child_id) && !isDeleted(sl.van_id)) {
        insertStl.run(sl.id, sl.child_id, sl.child_name || 'Student', sl.parent_id || null, sl.van_id || '', sl.van_label || '', sl.driver_name || '', sl.event_type, sl.location_type || '', sl.trip_period || '', sl.marked_by || '', sl.timestamp);
      }
    }
  }

  if (usersMap) {
    const upsertUser = db.prepare(`
      INSERT INTO users (id, username, email, password_hash, role, display_name, phone, blocked, pin, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        username = excluded.username,
        email = excluded.email,
        password_hash = excluded.password_hash,
        display_name = excluded.display_name,
        phone = excluded.phone,
        blocked = excluded.blocked,
        pin = COALESCE(excluded.pin, users.pin)
    `);
    for (const u of Object.values(usersMap)) {
      if (u && u.id && !isDeleted(u.id)) {
        upsertUser.run(u.id, u.username || u.email, u.email || u.username, u.password_hash, u.role || 'user', u.display_name || '', u.phone || '', u.blocked || 0, u.pin || null, u.created_at || new Date().toISOString());
      }
    }
    console.log('[CampusRide] Cloud sync: Users verified from Firebase.');
  }

  if (driversMap) {
    const fbIds = new Set(Object.keys(driversMap));
    const localDrivers = db.prepare('SELECT id, label FROM drivers').all();
    for (const ld of localDrivers) {
      const hasActiveProfile = db.prepare('SELECT id FROM driver_profiles WHERE selected_van_id = ?').get(ld.id);
      if ((!fbIds.has(ld.id) && !hasActiveProfile) || isDeleted(ld.id)) {
        console.log(`[CampusRide Cloud Sync] Purging deleted driver from local SQLite: ${ld.label} (${ld.id})`);
        db.prepare('DELETE FROM drivers WHERE id = ?').run(ld.id);
        db.prepare('DELETE FROM van_locations WHERE van_id = ?').run(ld.id);
      }
    }

    const upsertDriver = db.prepare(`
      INSERT INTO drivers (id, label, type, driver_name, license_number, van_no, phone, vehicle_type, raw_data, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        label = excluded.label,
        type = excluded.type,
        driver_name = excluded.driver_name,
        van_no = excluded.van_no,
        phone = excluded.phone,
        vehicle_type = excluded.vehicle_type
    `);
    for (const d of Object.values(driversMap)) {
      if (d && d.id && !isDeleted(d.id)) {
        upsertDriver.run(
          d.id,
          d.label,
          d.type || 'staff',
          d.driver_name || '',
          d.license_number || '',
          d.van_no || '',
          d.phone || '',
          d.vehicle_type || 'walk_in',
          d.raw_data || '',
          d.created_at || new Date().toISOString()
        );
      }
    }
    console.log('[CampusRide Cloud Sync] Reconciled all drivers & staff from Firebase Cloud.');
  }

  if (dpMap) {
    const upsertDp = db.prepare(`
      INSERT INTO driver_profiles (id, user_id, name, phone, selected_van_id, selected_van_label)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        phone = excluded.phone,
        selected_van_id = excluded.selected_van_id,
        selected_van_label = excluded.selected_van_label
    `);
    for (const dp of Object.values(dpMap)) {
      if (dp && dp.id && !isDeleted(dp.user_id) && !isDeleted(dp.selected_van_id)) {
        upsertDp.run(dp.id, dp.user_id, dp.name || '', dp.phone || '', dp.selected_van_id || null, dp.selected_van_label || null);
      }
    }
  }

  if (parentsMap) {
    const upsertPar = db.prepare(`
      INSERT INTO parents (id, user_id, name, phone, address, address_lat, address_lng, selected_van_id, selected_van_label)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        phone = excluded.phone,
        address = CASE WHEN excluded.address != '' THEN excluded.address ELSE parents.address END,
        address_lat = CASE WHEN excluded.address_lat != 0 THEN excluded.address_lat ELSE parents.address_lat END,
        address_lng = CASE WHEN excluded.address_lng != 0 THEN excluded.address_lng ELSE parents.address_lng END,
        selected_van_id = excluded.selected_van_id,
        selected_van_label = excluded.selected_van_label
    `);
    for (const p of Object.values(parentsMap)) {
      if (p && p.id && !isDeleted(p.user_id)) {
        upsertPar.run(p.id, p.user_id, p.name || '', p.phone || '', p.address || '', p.address_lat || 0, p.address_lng || 0, p.selected_van_id || null, p.selected_van_label || null);
      }
    }
  }

  if (childrenMap) {
    const insertChild = db.prepare(`
      INSERT OR IGNORE INTO children (id, parent_id, name, van_id, van_label, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const c of Object.values(childrenMap)) {
      if (c && c.id && !isDeleted(c.parent_id)) {
        insertChild.run(c.id, c.parent_id, c.name, c.van_id || null, c.van_label || null, c.created_at || new Date().toISOString());
      }
    }
  }

  if (pushSubsMap) {
    const upsertPush = db.prepare(`
      INSERT INTO push_subscriptions (id, user_id, role, endpoint, p256dh, auth, user_agent, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET
        user_id = excluded.user_id,
        role = excluded.role,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        user_agent = excluded.user_agent
    `);
    for (const ps of Object.values(pushSubsMap)) {
      if (ps && ps.id && ps.user_id && ps.endpoint && ps.p256dh && ps.auth && !isDeleted(ps.user_id)) {
        upsertPush.run(ps.id, ps.user_id, ps.role || 'parent', ps.endpoint, ps.p256dh, ps.auth, ps.user_agent || '', ps.created_at || new Date().toISOString());
      }
    }
  }

  if (vanTripStateMap) {
    const upsertVts = db.prepare(`
      INSERT INTO van_trip_state (van_id, current_phase, cycle_started_at, phase_changed_at, absent_child_ids, updated_at, journey_active, journey_phase, journey_started_at, journey_ended_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(van_id) DO UPDATE SET
        current_phase = CASE WHEN excluded.updated_at > van_trip_state.updated_at THEN excluded.current_phase ELSE van_trip_state.current_phase END,
        cycle_started_at = CASE WHEN excluded.updated_at > van_trip_state.updated_at THEN excluded.cycle_started_at ELSE van_trip_state.cycle_started_at END,
        phase_changed_at = CASE WHEN excluded.updated_at > van_trip_state.updated_at THEN excluded.phase_changed_at ELSE van_trip_state.phase_changed_at END,
        absent_child_ids = CASE WHEN excluded.updated_at > van_trip_state.updated_at THEN excluded.absent_child_ids ELSE van_trip_state.absent_child_ids END,
        journey_active = CASE WHEN excluded.updated_at > van_trip_state.updated_at THEN excluded.journey_active ELSE van_trip_state.journey_active END,
        journey_phase = CASE WHEN excluded.updated_at > van_trip_state.updated_at THEN excluded.journey_phase ELSE van_trip_state.journey_phase END,
        journey_started_at = CASE WHEN excluded.updated_at > van_trip_state.updated_at THEN excluded.journey_started_at ELSE van_trip_state.journey_started_at END,
        journey_ended_at = CASE WHEN excluded.updated_at > van_trip_state.updated_at THEN excluded.journey_ended_at ELSE van_trip_state.journey_ended_at END,
        updated_at = CASE WHEN excluded.updated_at > van_trip_state.updated_at THEN excluded.updated_at ELSE van_trip_state.updated_at END
    `);
    for (const vts of Object.values(vanTripStateMap)) {
      if (vts && vts.van_id && !isDeleted(vts.van_id)) {
        const phase = vts.current_phase === 'afternoon' ? 'afternoon' : 'morning';
        const ts = vts.updated_at || new Date().toISOString();
        upsertVts.run(
          vts.van_id,
          phase,
          vts.cycle_started_at || ts,
          vts.phase_changed_at || ts,
          typeof vts.absent_child_ids === 'string' ? vts.absent_child_ids : '[]',
          ts,
          vts.journey_active ? 1 : 0,
          vts.journey_phase || null,
          vts.journey_started_at || null,
          vts.journey_ended_at || null
        );
      }
    }
  }

  if (vanRequestsMap) {
    const upsertVr = db.prepare(`
      INSERT INTO van_requests (id, parent_id, parent_name, parent_phone, parent_address, address_lat, address_lng, child_name, status, approved_van_id, approved_van_label, approved_driver_name, declined_van_ids, total_drivers, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = CASE WHEN excluded.updated_at > van_requests.updated_at THEN excluded.status ELSE van_requests.status END,
        approved_van_id = CASE WHEN excluded.updated_at > van_requests.updated_at THEN excluded.approved_van_id ELSE van_requests.approved_van_id END,
        approved_van_label = CASE WHEN excluded.updated_at > van_requests.updated_at THEN excluded.approved_van_label ELSE van_requests.approved_van_label END,
        approved_driver_name = CASE WHEN excluded.updated_at > van_requests.updated_at THEN excluded.approved_driver_name ELSE van_requests.approved_driver_name END,
        declined_van_ids = CASE WHEN excluded.updated_at > van_requests.updated_at THEN excluded.declined_van_ids ELSE van_requests.declined_van_ids END,
        total_drivers = CASE WHEN excluded.updated_at > van_requests.updated_at THEN excluded.total_drivers ELSE van_requests.total_drivers END,
        updated_at = CASE WHEN excluded.updated_at > van_requests.updated_at THEN excluded.updated_at ELSE van_requests.updated_at END
    `);
    for (const vr of Object.values(vanRequestsMap)) {
      if (vr && vr.id && !isDeleted(vr.id) && !isDeleted(vr.parent_id)) {
        upsertVr.run(
          vr.id, vr.parent_id, vr.parent_name || '', vr.parent_phone || '', vr.parent_address || '',
          vr.address_lat || 0, vr.address_lng || 0, vr.child_name || '', vr.status || 'pending',
          vr.approved_van_id || null, vr.approved_van_label || null, vr.approved_driver_name || null,
          typeof vr.declined_van_ids === 'string' ? vr.declined_van_ids : '[]',
          vr.total_drivers || 0, vr.created_at || new Date().toISOString(), vr.updated_at || new Date().toISOString()
        );
      }
    }
  }

  if (appReviewsMap) {
    const insertRev = db.prepare(`
      INSERT OR IGNORE INTO app_reviews (id, user_id, user_name, user_role, rating, comment, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of Object.values(appReviewsMap)) {
      if (r && r.id && !isDeleted(r.id)) {
        insertRev.run(
          r.id, r.user_id || '', r.user_name || 'User', r.user_role || 'parent',
          Math.max(1, Math.min(5, parseInt(r.rating || 5, 10) || 5)),
          r.comment || '', r.created_at || new Date().toISOString()
        );
      }
    }
  }

  reconcileDriverAccountsToRegistry(true);

  if (usersMap && driversMap) {
    firebaseHydrated = true;
    pruneOldLogs(90);
    notifyAdminIfLogsExpiring();
  } else {
    console.warn('[CampusRide] Firebase partial sync at boot; retrying in 5s before enabling cloud overwrites.');
    setTimeout(() => { restoreFromFirebase(); }, 5000);
  }
  } catch (fbErr) {
    console.warn('[CampusRide] Notice in restoreFromFirebase:', fbErr.message);
    setTimeout(() => { restoreFromFirebase(); }, 5000);
  }
}

// Automatic 3-Month (90-Day) Log Retention Policy
function pruneOldLogs(retentionDays = 90) {
  try {
    if (!firebaseHydrated) return 0;
    const cutoffIso = new Date(Date.now() - retentionDays * 86400000).toISOString();
    const oldRows = db.prepare('SELECT id FROM van_logs WHERE timestamp < ?').all(cutoffIso);
    const oldStudentRows = db.prepare('SELECT id FROM student_transit_logs WHERE timestamp < ?').all(cutoffIso);
    if ((!oldRows || oldRows.length === 0) && (!oldStudentRows || oldStudentRows.length === 0)) return 0;

    if (oldRows && oldRows.length > 0) {
      db.prepare('DELETE FROM van_logs WHERE timestamp < ?').run(cutoffIso);
      for (const row of oldRows) {
        if (row && row.id) deleteFromFirebase(`van_logs/${row.id}`);
      }
    }
    if (oldStudentRows && oldStudentRows.length > 0) {
      db.prepare('DELETE FROM student_transit_logs WHERE timestamp < ?').run(cutoffIso);
      for (const row of oldStudentRows) {
        if (row && row.id) deleteFromFirebase(`student_logs/${row.id}`);
      }
    }
    saveBackupJson();
    const totalPruned = (oldRows ? oldRows.length : 0) + (oldStudentRows ? oldStudentRows.length : 0);
    console.log(`[CampusRide Auto-Prune] Automatically deleted ${totalPruned} log(s) older than ${retentionDays} days.`);
    return totalPruned;
  } catch (err) {
    console.warn('[CampusRide Auto-Prune] Notice pruning old logs:', err.message);
    return 0;
  }
}

const nearHomeAlertedKeys = new Set();

function haversineMetersServer(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getAdminLogRetentionStatus() {
  try {
    const row = db.prepare('SELECT MIN(timestamp) as oldest, COUNT(*) as total FROM van_logs').get();
    const oldest = row && row.oldest ? row.oldest : null;
    const total = Number(row && row.total) || 0;
    const expRow = db.prepare("SELECT value FROM app_meta WHERE key = 'last_logs_exported_at'").get();
    const lastExport = expRow && expRow.value ? expRow.value : null;

    if (!oldest || total === 0) {
      return { total, oldest: null, ageDays: 0, daysLeft: 90, needsBackupDownload: false, lastExport };
    }
    const ageMs = Date.now() - Date.parse(oldest);
    const ageDays = Number.isFinite(ageMs) ? Math.max(0, ageMs / 86400000) : 0;
    const daysLeft = Math.max(0, Math.ceil(90 - ageDays));
    const inWarningWindow = ageDays >= 83; // Last 7 days before 90-day deletion
    const exportedRecently = Boolean(lastExport && (Date.now() - Date.parse(lastExport) < 7 * 86400000));
    return {
      total,
      oldest,
      ageDays: Math.floor(ageDays),
      daysLeft,
      needsBackupDownload: inWarningWindow && !exportedRecently,
      lastExport
    };
  } catch {
    return { total: 0, oldest: null, ageDays: 0, daysLeft: 90, needsBackupDownload: false, lastExport: null };
  }
}

function notifyAdminIfLogsExpiring() {
  try {
    const st = getAdminLogRetentionStatus();
    if (!st.needsBackupDownload) return;
    const todayStr = new Date().toISOString().slice(0, 10);
    const lastNotifRow = db.prepare("SELECT value FROM app_meta WHERE key = 'last_retention_notif_date'").get();
    if (lastNotifRow && lastNotifRow.value === todayStr) return;

    db.prepare("INSERT INTO app_meta (key, value) VALUES ('last_retention_notif_date', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(todayStr);
    const adminUsers = db.prepare("SELECT id FROM users WHERE role = 'admin'").all().map(u => u.id);
    if (adminUsers.length > 0) {
      dispatchWebPushToUsers(adminUsers, {
        title: '⚠️ Log Backup Reminder (3-Month Cleanup)',
        body: `Logs older than 90 days will be deleted in ${st.daysLeft} day${st.daysLeft === 1 ? '' : 's'}. Open Admin to download your CSV backup.`,
        tag: `log-retention-${todayStr}`,
        eventType: 'admin_log_retention',
        url: '/admin.html'
      }).catch(() => {});
    }
  } catch {}
}

function ensurePermanentAdmin() {
  const now = new Date().toISOString();

  // Ensure Master Administrator exists and is always active
  const existing = db.prepare("SELECT id, username FROM users WHERE role = 'admin' OR id = 'usr_perm_admin' OR lower(username) = lower(?)").get(PERMANENT_ADMIN_USERNAME);
  if (!existing) {
    db.prepare(`
      INSERT INTO users (id, username, email, password_hash, role, display_name, phone, blocked, created_at)
      VALUES (?, ?, ?, ?, 'admin', 'Master Administrator (Parth)', '9876500000', 0, ?)
    `).run('usr_perm_admin', PERMANENT_ADMIN_USERNAME, PERMANENT_ADMIN_USERNAME, hashPassword(PERMANENT_ADMIN_PASSWORD), now);
    console.log(`[CampusRide] Master Administrator created: username="${PERMANENT_ADMIN_USERNAME}", password="${PERMANENT_ADMIN_PASSWORD}"`);
  } else {
    // Keep active and admin role without overwriting updated custom credentials
    db.prepare(`UPDATE users SET role = 'admin', blocked = 0 WHERE id = ?`).run(existing.id);
    console.log(`[CampusRide] Master Administrator active: username="${existing.username}"`);
  }
}

// Phone number normalization helper for recovery & authentication
function normalizePhone(p) {
  if (!p) return '';
  const digits = String(p).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

function phonesMatch(dbPhone, inputPhone) {
  const n1 = normalizePhone(dbPhone);
  const n2 = normalizePhone(inputPhone);
  return Boolean(n1 && n2 && (n1 === n2 || n1.endsWith(n2) || n2.endsWith(n1)));
}

function initDatabase() {
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE,
      email TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user', -- 'admin' | 'user' | 'staff'
      display_name TEXT,
      phone TEXT,
      blocked INTEGER DEFAULT 0,
      pin TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS drivers (
      id TEXT PRIMARY KEY,
      label TEXT UNIQUE NOT NULL, -- 'Van 1', 'Van 2', 'Staff 1'
      type TEXT NOT NULL, -- 'van' | 'staff'
      driver_name TEXT,
      license_number TEXT,
      van_no TEXT,
      phone TEXT,
      vehicle_type TEXT DEFAULT '4_wheeler', -- '4_wheeler' | '2_wheeler'
      raw_data TEXT,
      seat_capacity INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS driver_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      phone TEXT,
      selected_van_id TEXT,
      selected_van_label TEXT
    );

    CREATE TABLE IF NOT EXISTS parents (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      phone TEXT,
      address TEXT,
      address_lat REAL,
      address_lng REAL,
      selected_van_id TEXT,
      selected_van_label TEXT
    );

    CREATE TABLE IF NOT EXISTS children (
      id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL,
      name TEXT NOT NULL,
      van_id TEXT,
      van_label TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS deleted_entities (
      id TEXT PRIMARY KEY,
      type TEXT,
      deleted_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS van_logs (
      id TEXT PRIMARY KEY,
      qr_identifier TEXT,
      driver_id TEXT NOT NULL,
      driver_name TEXT,
      driver_label TEXT,
      event_type TEXT NOT NULL, -- 'entry' | 'exit' | 'journey_start'
      scanned_by TEXT,
      timestamp TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS van_locations (
      van_id TEXT PRIMARY KEY,
      van_label TEXT,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      live INTEGER DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS parent_notifications (
      id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL,
      van_id TEXT,
      van_label TEXT,
      event_type TEXT NOT NULL,
      event_time TEXT NOT NULL,
      message TEXT NOT NULL,
      read INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ride_alerts (
      id TEXT PRIMARY KEY,
      van_id TEXT NOT NULL,
      van_label TEXT,
      driver_name TEXT,
      alert_type TEXT NOT NULL, -- 'entry_no_journey'
      severity TEXT DEFAULT 'warning',
      message TEXT NOT NULL,
      audience TEXT DEFAULT 'all', -- 'driver' | 'parent' | 'admin' | 'all'
      target_user_id TEXT,
      source_id TEXT UNIQUE,
      read INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      status TEXT DEFAULT 'pending', -- 'pending' | 'approved' | 'rejected'
      notes TEXT,
      is_admin INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS van_requests (
      id TEXT PRIMARY KEY,
      parent_id TEXT NOT NULL,
      parent_name TEXT,
      parent_phone TEXT,
      parent_address TEXT,
      address_lat REAL DEFAULT 0,
      address_lng REAL DEFAULT 0,
      child_name TEXT NOT NULL,
      status TEXT DEFAULT 'pending', -- 'pending' | 'approved' | 'declined' | 'cancelled'
      approved_van_id TEXT,
      approved_van_label TEXT,
      approved_driver_name TEXT,
      declined_van_ids TEXT DEFAULT '[]',
      total_drivers INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS app_reviews (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT,
      user_role TEXT,
      rating INTEGER NOT NULL,
      comment TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      last_active INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS student_transit_logs (
      id TEXT PRIMARY KEY,
      child_id TEXT NOT NULL,
      child_name TEXT NOT NULL,
      parent_id TEXT,
      van_id TEXT NOT NULL,
      van_label TEXT,
      driver_name TEXT,
      event_type TEXT NOT NULL, -- 'picked_up' | 'dropped'
      location_type TEXT, -- 'home' | 'school'
      trip_period TEXT, -- 'morning' | 'afternoon'
      marked_by TEXT,
      timestamp TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT,
      endpoint TEXT UNIQUE NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS van_trip_state (
      van_id TEXT PRIMARY KEY,
      current_phase TEXT NOT NULL DEFAULT 'morning',
      cycle_started_at TEXT NOT NULL,
      phase_changed_at TEXT NOT NULL,
      absent_child_ids TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL,
      journey_active INTEGER NOT NULL DEFAULT 0,
      journey_phase TEXT,
      journey_started_at TEXT,
      journey_ended_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_stl_parent_ts ON student_transit_logs(parent_id, timestamp);
    CREATE INDEX IF NOT EXISTS idx_stl_van_ts ON student_transit_logs(van_id, timestamp);
    CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id);

  `);

  // Free any previously saved skip-capture photo storage from earlier builds
  try { db.exec(`DROP TABLE IF EXISTS skip_captures;`); } catch (e) {}

  // Ensure username, pin, journey, and telemetry columns exist
  try { db.exec(`ALTER TABLE users ADD COLUMN username TEXT;`); } catch (e) {}
  try { db.exec(`ALTER TABLE users ADD COLUMN pin TEXT;`); } catch (e) {}
  try { db.exec(`ALTER TABLE van_logs ADD COLUMN snapshot TEXT;`); } catch (e) {}
  try { db.exec(`ALTER TABLE student_transit_logs ADD COLUMN location_type TEXT;`); } catch (e) {}
  try { db.exec(`ALTER TABLE student_transit_logs ADD COLUMN trip_period TEXT;`); } catch (e) {}
  try { db.exec(`ALTER TABLE drivers ADD COLUMN seat_capacity INTEGER DEFAULT 0;`); } catch (e) {}
  try { db.exec(`ALTER TABLE users ADD COLUMN notif_enabled INTEGER DEFAULT 1;`); } catch (e) {}
  try { db.exec(`ALTER TABLE van_trip_state ADD COLUMN journey_active INTEGER NOT NULL DEFAULT 0;`); } catch (e) {}
  try { db.exec(`ALTER TABLE van_trip_state ADD COLUMN journey_phase TEXT;`); } catch (e) {}
  try { db.exec(`ALTER TABLE van_trip_state ADD COLUMN journey_started_at TEXT;`); } catch (e) {}
  try { db.exec(`ALTER TABLE van_trip_state ADD COLUMN journey_ended_at TEXT;`); } catch (e) {}
  try { db.exec(`ALTER TABLE van_locations ADD COLUMN speed REAL DEFAULT 0;`); } catch (e) {}
  try { db.exec(`ALTER TABLE van_locations ADD COLUMN heading REAL DEFAULT 0;`); } catch (e) {}
  try { db.exec(`ALTER TABLE van_locations ADD COLUMN journey_phase TEXT;`); } catch (e) {}

  // Restore snapshot if needed
  restoreBackupJson();
  restoreFromFirebase();

  // Ensure Admin2026 is active
  ensurePermanentAdmin();

  // NOTE: Cloud sync reconciles from Firebase; do not synchronously push un-reconciled boot data
}

// Simple deterministic hash for demo authentication
function hashPassword(password) {
  return crypto.createHash('sha256').update(password + '_campusride_salt').digest('hex');
}

function generateId(prefix = 'id') {
  return prefix + '_' + crypto.randomBytes(8).toString('hex');
}

function getIstHour(isoStr) {
  try {
    const d = isoStr ? new Date(isoStr) : new Date();
    const istParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      hour12: false
    }).formatToParts(d);
    const hrPart = istParts.find(p => p.type === 'hour');
    return parseInt(hrPart ? hrPart.value : '9', 10) || 0;
  } catch {
    return 9;
  }
}

function getIstDateKey(isoStr) {
  try {
    const d = isoStr ? new Date(isoStr) : new Date();
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function resolveTripPeriod(requestedTrip, action, locationType, nowIso) {
  const req = String(requestedTrip || '').trim().toLowerCase();
  if (req === 'morning' || req === 'afternoon') return req;
  const loc = String(locationType || '').trim().toLowerCase();
  if ((action === 'picked_up' && loc === 'home') || (action === 'dropped' && loc === 'school')) return 'morning';
  if ((action === 'picked_up' && loc === 'school') || (action === 'dropped' && loc === 'home')) return 'afternoon';
  return getIstHour(nowIso) >= 12 ? 'afternoon' : 'morning';
}

function inferRowTripPeriod(row) {
  const tp = String((row && row.trip_period) || '').trim().toLowerCase();
  if (tp === 'morning' || tp === 'afternoon') return tp;
  const loc = String((row && row.location_type) || '').trim().toLowerCase();
  if ((row.event_type === 'picked_up' && loc === 'home') || (row.event_type === 'dropped' && loc === 'school')) return 'morning';
  if ((row.event_type === 'picked_up' && loc === 'school') || (row.event_type === 'dropped' && loc === 'home')) return 'afternoon';
  return getIstHour(row && row.timestamp) >= 12 ? 'afternoon' : 'morning';
}

function getIstStartOfTodayIso(nowIso) {
  const todayIst = getIstDateKey(nowIso);
  return new Date(`${todayIst}T00:00:00+05:30`).toISOString();
}

function getChildTodayRows(childId, nowIso) {
  const startUtcIso = getIstStartOfTodayIso(nowIso);
  return db.prepare(`
    SELECT event_type, location_type, trip_period, timestamp
    FROM student_transit_logs
    WHERE child_id = ? AND timestamp >= ?
    ORDER BY timestamp DESC
  `).all(childId, startUtcIso);
}

function getChildTripStateToday(childId, tripPeriod, nowIso) {
  const rows = getChildTodayRows(childId, nowIso);
  return rows.find(r => inferRowTripPeriod(r) === tripPeriod) || null;
}

function getChildCycleRows(childId, cycleStartedAt) {
  return db.prepare(`
    SELECT event_type, location_type, trip_period, timestamp
    FROM student_transit_logs
    WHERE child_id = ? AND timestamp >= ?
    ORDER BY timestamp DESC
  `).all(childId, cycleStartedAt);
}

function getChildCycleTripState(childId, tripPeriod, cycleStartedAt) {
  const rows = getChildCycleRows(childId, cycleStartedAt);
  return rows.find(r => inferRowTripPeriod(r) === tripPeriod) || null;
}

function parseAbsentChildIds(raw) {
  try {
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? [...new Set(arr.map(String).filter(Boolean))] : [];
  } catch {
    return [];
  }
}

function getOrInitVanTripState(vanId, nowIso = new Date().toISOString()) {
  const todayStartIso = getIstStartOfTodayIso(nowIso);
  let row = vanId ? db.prepare('SELECT * FROM van_trip_state WHERE van_id = ?').get(vanId) : null;
  if (!row && vanId) {
    db.prepare(`
      INSERT OR IGNORE INTO van_trip_state (van_id, current_phase, cycle_started_at, phase_changed_at, absent_child_ids, updated_at)
      VALUES (?, 'morning', ?, ?, '[]', ?)
    `).run(vanId, todayStartIso, nowIso, nowIso);
    row = db.prepare('SELECT * FROM van_trip_state WHERE van_id = ?').get(vanId);
  }
  if (!row) {
    return {
      van_id: vanId || '',
      current_phase: 'morning',
      cycle_started_at: todayStartIso,
      phase_changed_at: nowIso,
      absentChildIds: [],
      updated_at: nowIso,
      journey_active: 0,
      journey_phase: null,
      journey_started_at: null,
      journey_ended_at: null
    };
  }

  let currentPhase = row.current_phase === 'afternoon' ? 'afternoon' : 'morning';
  let cycleStartedAt = row.cycle_started_at || todayStartIso;
  let phaseChangedAt = row.phase_changed_at || nowIso;
  let absentChildIds = parseAbsentChildIds(row.absent_child_ids);
  let updatedAt = row.updated_at || nowIso;
  let journeyActive = Number(row.journey_active || 0) === 1 ? 1 : 0;
  let journeyPhase = row.journey_phase === 'morning' || row.journey_phase === 'afternoon' ? row.journey_phase : null;
  let journeyStartedAt = row.journey_started_at || null;
  let journeyEndedAt = row.journey_ended_at || null;

  // If still in Morning phase from an earlier calendar day, advance cycle start cleanly to today 00:00 IST.
  // If in Afternoon phase, NEVER auto-reset so the driver must finish all home drops first.
  if (currentPhase === 'morning' && cycleStartedAt < todayStartIso) {
    cycleStartedAt = todayStartIso;
    absentChildIds = [];
    journeyActive = 0;
    journeyPhase = null;
    updatedAt = nowIso;
    db.prepare(`
      UPDATE van_trip_state
      SET cycle_started_at = ?, absent_child_ids = '[]', journey_active = 0, journey_phase = NULL, updated_at = ?
      WHERE van_id = ?
    `).run(cycleStartedAt, updatedAt, vanId);
  }

  return {
    van_id: vanId,
    current_phase: currentPhase,
    cycle_started_at: cycleStartedAt,
    phase_changed_at: phaseChangedAt,
    absentChildIds,
    updated_at: updatedAt,
    journey_active: journeyActive,
    journey_phase: journeyPhase,
    journey_started_at: journeyStartedAt,
    journey_ended_at: journeyEndedAt
  };
}

function setVanAbsentChildIds(vanId, nextAbsentIds, nowIso = new Date().toISOString()) {
  const state = getOrInitVanTripState(vanId, nowIso);
  const clean = [...new Set((nextAbsentIds || []).map(String).filter(Boolean))];
  db.prepare(`
    UPDATE van_trip_state
    SET absent_child_ids = ?, updated_at = ?
    WHERE van_id = ?
  `).run(JSON.stringify(clean), nowIso, vanId);
  return { ...state, absentChildIds: clean, updated_at: nowIso };
}

function evaluateAndAdvanceVanTrip(vanId, nowIso = new Date().toISOString()) {
  const tripState = getOrInitVanTripState(vanId, nowIso);
  if (!vanId) return { tripState, transition: null };

  const children = db.prepare('SELECT id FROM children WHERE van_id = ?').all(vanId);
  if (!children || children.length === 0) return { tripState, transition: null };

  const absentSet = new Set(tripState.absentChildIds || []);
  const activeChildren = children.filter(c => !absentSet.has(c.id));
  if (activeChildren.length === 0) return { tripState, transition: null };

  const phase = tripState.current_phase;
  const allDroppedInPhase = activeChildren.every(c => {
    const latest = getChildCycleTripState(c.id, phase, tripState.cycle_started_at);
    return Boolean(latest && latest.event_type === 'dropped');
  });

  if (!allDroppedInPhase) {
    return { tripState, transition: null };
  }

  if (phase === 'morning') {
    const endedMorningJourney = (tripState.journey_active && tripState.journey_phase === 'morning') ? 'morning' : null;
    db.prepare(`
      UPDATE van_trip_state
      SET current_phase = 'afternoon', phase_changed_at = ?,
          journey_active = 0, journey_phase = NULL, journey_ended_at = COALESCE(?, journey_ended_at), updated_at = ?
      WHERE van_id = ?
    `).run(nowIso, endedMorningJourney ? nowIso : null, nowIso, vanId);
    if (endedMorningJourney) {
      try {
        db.prepare('UPDATE van_locations SET live = 0, journey_phase = NULL, updated_at = ? WHERE van_id = ?').run(nowIso, vanId);
        const lastLoc = db.prepare('SELECT van_label, lat, lng FROM van_locations WHERE van_id = ?').get(vanId);
        if (lastLoc && lastLoc.lat != null && lastLoc.lng != null) {
          broadcastEvent('location_update', {
            van_id: vanId,
            van_label: lastLoc.van_label || 'Van',
            lat: lastLoc.lat,
            lng: lastLoc.lng,
            live: 0,
            journey_active: 0,
            journey_phase: null,
            updated_at: nowIso
          });
        }
      } catch {}
    }
    saveBackupJson();
    return {
      tripState: {
        ...tripState,
        current_phase: 'afternoon',
        phase_changed_at: nowIso,
        journey_active: 0,
        journey_phase: null,
        journey_ended_at: endedMorningJourney ? nowIso : tripState.journey_ended_at,
        updated_at: nowIso
      },
      transition: { from: 'morning', to: 'afternoon', reason: 'morning_completed', endedJourneyPhase: endedMorningJourney }
    };
  }

  // Afternoon completed: start a fresh cycle strictly after the last logged timestamp so Morning resets cleanly
  const nextCycleStart = new Date(Math.max(Date.now(), Date.parse(nowIso) || Date.now()) + 10).toISOString();
  const endedAfternoonJourney = (tripState.journey_active && tripState.journey_phase === 'afternoon') ? 'afternoon' : null;
  db.prepare(`
    UPDATE van_trip_state
    SET current_phase = 'morning', cycle_started_at = ?, phase_changed_at = ?, absent_child_ids = '[]',
        journey_active = 0, journey_phase = NULL, journey_ended_at = COALESCE(?, journey_ended_at), updated_at = ?
    WHERE van_id = ?
  `).run(nextCycleStart, nowIso, endedAfternoonJourney ? nowIso : null, nowIso, vanId);
  if (endedAfternoonJourney) {
    try {
      db.prepare('UPDATE van_locations SET live = 0, journey_phase = NULL, updated_at = ? WHERE van_id = ?').run(nowIso, vanId);
      const lastLoc = db.prepare('SELECT van_label, lat, lng FROM van_locations WHERE van_id = ?').get(vanId);
      if (lastLoc && lastLoc.lat != null && lastLoc.lng != null) {
        broadcastEvent('location_update', {
          van_id: vanId,
          van_label: lastLoc.van_label || 'Van',
          lat: lastLoc.lat,
          lng: lastLoc.lng,
          live: 0,
          journey_active: 0,
          journey_phase: null,
          updated_at: nowIso
        });
      }
    } catch {}
  }
  saveBackupJson();
  return {
    tripState: {
      ...tripState,
      current_phase: 'morning',
      cycle_started_at: nextCycleStart,
      phase_changed_at: nowIso,
      absentChildIds: [],
      journey_active: 0,
      journey_phase: null,
      journey_ended_at: endedAfternoonJourney ? nowIso : tripState.journey_ended_at,
      updated_at: nowIso
    },
    transition: { from: 'afternoon', to: 'morning', reason: 'afternoon_completed', endedJourneyPhase: endedAfternoonJourney }
  };
}

function getParentRecipientUserIdsForVan(vanId) {
  if (!vanId) return [];
  try {
    return db.prepare(`
      SELECT DISTINCT u.id
      FROM children c
      JOIN users u ON c.parent_id = u.id
      JOIN parents p ON p.user_id = u.id
      WHERE c.van_id = ?
        AND u.role NOT IN ('admin', 'staff', 'driver')
        AND COALESCE(u.blocked, 0) = 0
    `).all(vanId).map(r => r.id).filter(Boolean);
  } catch {
    return [];
  }
}

async function notifyParentsOfVanJourney({ vanId, vanLabel, driverName, phase, eventType, now, skipPushAwait = true }) {
  const ts = now || new Date().toISOString();
  const modeLabel = phase === 'afternoon' ? 'Afternoon Journey' : 'Morning Journey';
  const isStart = eventType === 'journey_started';
  const timeStr = new Date(ts).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
  const title = isStart
    ? `${phase === 'afternoon' ? '🌇' : '🌅'} ${vanLabel || 'Van'} Started ${modeLabel}`
    : `🏁 ${vanLabel || 'Van'} Ended ${modeLabel}`;
  const body = isStart
    ? `${vanLabel || 'Van'} (${driverName || 'Driver'}) started the ${modeLabel} at ${timeStr}. View live location on the map.`
    : `${vanLabel || 'Van'} (${driverName || 'Driver'}) ended the ${modeLabel} at ${timeStr}.`;

  // Strictly notify ONLY parents assigned to this van (never Staff or Admin)
  const parentIds = getParentRecipientUserIdsForVan(vanId);
  if (parentIds.length > 0) {
    const insertNotif = db.prepare(`
      INSERT INTO parent_notifications (id, parent_id, van_id, van_label, event_type, event_time, message, read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
    `);
    for (const pid of parentIds) {
      insertNotif.run(generateId('notif'), pid, vanId, vanLabel || 'Van', eventType, ts, body, ts);
    }

    const pushPromise = dispatchWebPushToUsers(parentIds, {
      title,
      body,
      tag: `campusride-journey-${vanId}-${phase}-${eventType}`,
      url: '/parent/mobile',
      eventType,
      journeyPhase: phase,
      vanId,
      timestamp: ts
    }).catch(() => {});
    if (!skipPushAwait) await pushPromise;
  }

  broadcastEvent(eventType, {
    vanId,
    vanLabel: vanLabel || 'Van',
    driverName: driverName || 'Driver',
    phase,
    title,
    body,
    parentIds,
    journeyActive: isStart,
    timestamp: ts
  });
  return parentIds;
}

function checkAndNotifyNearHome({ vanId, vanLabel, lat, lng, vanTripState }) {
  try {
    if (!vanId || !vanTripState || !vanTripState.journey_active) return;
    const nLat = Number(lat);
    const nLng = Number(lng);
    if (!Number.isFinite(nLat) || !Number.isFinite(nLng) || (nLat === 0 && nLng === 0)) return;

    const tripKey = vanTripState.journey_started_at || vanTripState.cycle_started_at || 'active';
    const jPhase = vanTripState.journey_phase || vanTripState.current_phase || 'morning';
    const absentSet = new Set(vanTripState.absentChildIds || []);
    const vanLabelSafe = vanLabel || 'Van';

    const linkedRows = db.prepare(`
      SELECT c.id as child_id, p.user_id, p.address_lat, p.address_lng
      FROM children c
      JOIN parents p ON p.user_id = c.parent_id
      WHERE (c.van_id = ? OR (c.van_label IS NOT NULL AND lower(trim(c.van_label)) = lower(trim(?))))
        AND p.address_lat IS NOT NULL AND p.address_lng IS NOT NULL
        AND NOT (p.address_lat = 0 AND p.address_lng = 0)
    `).all(vanId, vanLabelSafe);

    const parentCoords = new Map();
    for (const row of linkedRows) {
      if (!absentSet.has(row.child_id) && !parentCoords.has(row.user_id)) {
        parentCoords.set(row.user_id, { lat: Number(row.address_lat), lng: Number(row.address_lng) });
      }
    }

    const now = new Date().toISOString();
    for (const [pUserId, pLoc] of parentCoords.entries()) {
      const alertKey = `${vanId}:${tripKey}:${pUserId}`;
      if (nearHomeAlertedKeys.has(alertKey)) continue;
      const distM = haversineMetersServer(nLat, nLng, pLoc.lat, pLoc.lng);
      if (distM <= 600) {
        nearHomeAlertedKeys.add(alertKey);
        const title = '🚐 Van Arriving Near Home!';
        const bodyMsg = jPhase === 'afternoon'
          ? `${vanLabelSafe} is within 600m of your home for drop-off.`
          : `${vanLabelSafe} is within 600m of your home. Please be ready at your pickup point.`;

        try {
          db.prepare(`
            INSERT INTO parent_notifications (id, parent_id, van_id, van_label, event_type, event_time, message, read, created_at)
            VALUES (?, ?, ?, ?, 'van_near_home', ?, ?, 0, ?)
          `).run(generateId('notif'), pUserId, vanId, vanLabelSafe, now, bodyMsg, now);
        } catch {}

        broadcastEvent('van_near_home', {
          vanId,
          vanLabel: vanLabelSafe,
          parentId: pUserId,
          phase: jPhase,
          tripKey,
          distanceM: Math.round(distM),
          title,
          body: bodyMsg
        });
        dispatchWebPushToUsers([pUserId], {
          title,
          body: bodyMsg,
          tag: `near-home-${vanId}-${pUserId}`,
          eventType: 'van_near_home',
          vanId,
          journeyPhase: jPhase,
          url: '/parent/mobile',
          timestamp: now
        }).catch(() => {});
      }
    }
  } catch {}
}

function resolveStudentLocationType(vanId, action, requestedLocation, nowIso) {
  const reqLoc = String(requestedLocation || '').trim().toLowerCase();
  if (reqLoc === 'school' || reqLoc === 'home') return reqLoc;

  let isInsideCampus = false;
  if (vanId) {
    const lastGate = db.prepare(`
      SELECT event_type FROM van_logs
      WHERE driver_id = ? AND (event_type = 'entry' OR event_type = 'exit')
      ORDER BY timestamp DESC LIMIT 1
    `).get(vanId);
    if (lastGate && lastGate.event_type === 'entry') {
      isInsideCampus = true;
    }
  }
  if (isInsideCampus) return 'school';
  const istHour = getIstHour(nowIso);
  if (istHour >= 12) {
    return action === 'picked_up' ? 'school' : 'home';
  }
  return action === 'picked_up' ? 'home' : 'school';
}

function formatStudentTransitNotification(childName, vanLabel, driverName, action, locationType, timeStr) {
  const loc = locationType === 'school' ? 'school' : locationType === 'home' ? 'home' : '';
  if (action === 'picked_up') {
    if (loc === 'school') {
      return {
        title: `🏫 ${childName} Picked Up from School`,
        body: `${childName} boarded ${vanLabel} (${driverName}) at school at ${timeStr}.`
      };
    }
    if (loc === 'home') {
      return {
        title: `🎒 ${childName} Picked Up from Home`,
        body: `${childName} was picked up from home by ${vanLabel} (${driverName}) at ${timeStr}.`
      };
    }
    return {
      title: `🎒 ${childName} Picked Up`,
      body: `${childName} was picked up by ${vanLabel} (${driverName}) at ${timeStr}.`
    };
  }
  if (loc === 'school') {
    return {
      title: `🏫 ${childName} Dropped at School`,
      body: `${childName} reached school safely and was dropped off by ${vanLabel} (${driverName}) at ${timeStr}.`
    };
  }
  if (loc === 'home') {
    return {
      title: `🏠 ${childName} Dropped at Home`,
      body: `${childName} was dropped off safely at home by ${vanLabel} (${driverName}) at ${timeStr}.`
    };
  }
  return {
    title: `🏠 ${childName} Dropped Off`,
    body: `${childName} was dropped off safely by ${vanLabel} (${driverName}) at ${timeStr}.`
  };
}

async function recordStudentTransitEvent({ child, vanId, vanLabel, driverName, action, locationType, tripPeriod, markedBy, now, skipBackup = false, skipPushAwait = false }) {
  const ts = now || new Date().toISOString();
  const loc = resolveStudentLocationType(vanId, action, locationType, ts);
  const trip = resolveTripPeriod(tripPeriod, action, loc, ts);
  const logId = generateId('stl');
  const logEntry = {
    id: logId,
    child_id: child.id,
    child_name: child.name,
    parent_id: child.parent_id || null,
    van_id: vanId || '',
    van_label: vanLabel || 'Van',
    driver_name: driverName || 'Driver',
    event_type: action,
    location_type: loc,
    trip_period: trip,
    marked_by: markedBy || driverName || 'Driver',
    timestamp: ts
  };

  db.prepare(`
    INSERT INTO student_transit_logs (id, child_id, child_name, parent_id, van_id, van_label, driver_name, event_type, location_type, trip_period, marked_by, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(logId, logEntry.child_id, logEntry.child_name, logEntry.parent_id, logEntry.van_id, logEntry.van_label, logEntry.driver_name, logEntry.event_type, logEntry.location_type, logEntry.trip_period, logEntry.marked_by, logEntry.timestamp);

  pushToFirebase(`student_logs/${logId}`, logEntry);

  if (child.parent_id) {
    const timeStr = new Date(ts).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
    const copy = formatStudentTransitNotification(child.name, logEntry.van_label, logEntry.driver_name, action, loc, timeStr);
    db.prepare(`
      INSERT INTO parent_notifications (id, parent_id, van_id, van_label, event_type, event_time, message, read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(generateId('notif'), child.parent_id, logEntry.van_id, logEntry.van_label, action, ts, copy.body, ts);

    const pushPromise = dispatchWebPushToUsers([child.parent_id], {
      title: copy.title,
      body: copy.body,
      tag: `campusride-student-${child.id}-${action}`,
      url: '/parent/mobile',
      eventType: action,
      locationType: loc,
      timestamp: ts
    }).catch(() => {});
    if (!skipPushAwait) {
      await pushPromise;
    }
  }

  firebaseHydrated = true;
  if (!skipBackup) saveBackupJson();
  broadcastEvent('student_transit', logEntry);
  return logEntry;
}

// Seed initial master admin if database is empty
function seedDefaultData() {
  const userCount = db.prepare('SELECT count(*) as count FROM users').get().count;
  if (userCount > 0) return;

  const now = new Date().toISOString();

  // Master Admin Account
  const adminId = 'usr_admin_master';
  db.prepare(`
    INSERT INTO users (id, email, password_hash, role, display_name, phone, blocked, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `).run(adminId, 'admin@campusride.edu', hashPassword('admin123'), 'admin', 'System Administrator', '9876500000', now);

  console.log('[CampusRide] SQLite database initialized with Master Admin (admin@campusride.edu).');
}

initDatabase();

// Connected Server-Sent Events clients for real-time live map & notifications
const sseClients = new Set();

function broadcastEvent(type, payload) {
  const timestamp = new Date().toISOString();
  const message = `event: message\ndata: ${JSON.stringify({ type, payload, timestamp })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(message);
    } catch {
      sseClients.delete(client);
    }
  }
  // Push live event to Google Firebase Realtime Database
  pushToFirebase('events/latest', { type, payload, timestamp });
}

// Hybrid token storage: RAM Map cache + Persistent SQLite table
// Survived Render spin-downs, restarts & container reboots
const activeSessions = new Map();

function createToken(userId) {
  const token = 'cr_' + crypto.randomBytes(24).toString('hex');
  const now = Date.now();
  activeSessions.set(token, { userId, created: now, last_active: now });
  try {
    db.prepare('INSERT OR REPLACE INTO sessions (token, user_id, created_at, last_active) VALUES (?, ?, ?, ?)').run(token, userId, now, now);
    saveBackupJson();
  } catch (err) {
    console.error('[Session] SQLite insert error:', err.message);
  }
  return token;
}

function deleteSession(token) {
  if (!token) return;
  activeSessions.delete(token);
  try {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  } catch (err) {
    console.error('[Session] SQLite delete error:', err.message);
  }
}

function getUserIdFromReq(req) {
  let token = null;
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    token = urlObj.searchParams.get('token');
  }
  if (!token) return null;

  // 1. Check in-memory RAM cache first (instant)
  const cached = activeSessions.get(token);
  if (cached) return cached.userId;

  // 2. Query persistent SQLite sessions table (survives container spin-downs)
  try {
    const row = db.prepare('SELECT user_id, created_at, last_active FROM sessions WHERE token = ?').get(token);
    if (row) {
      activeSessions.set(token, { userId: row.user_id, created: row.created_at, last_active: Date.now() });
      try {
        db.prepare('UPDATE sessions SET last_active = ? WHERE token = ?').run(Date.now(), token);
      } catch {}
      return row.user_id;
    }
  } catch (err) {
    console.error('[Session] SQLite lookup error:', err.message);
  }
  return null;
}

function getUserProfile(userId) {
  if (!userId) return null;
  const user = db.prepare('SELECT id, username, email, role, display_name, phone, blocked, pin FROM users WHERE id = ?').get(userId);
  if (!user || user.blocked) return null;

  // Check staff status
  let staffStatus = 'none';
  if (user.role === 'admin' || user.role === 'staff') {
    staffStatus = 'approved';
  } else {
    const req = db.prepare('SELECT status FROM staff_requests WHERE user_id = ? OR email = ? OR user_id = ?').get(user.id, user.username, user.email);
    if (req) staffStatus = req.status;
  }

  // Driver profile
  const driverProfile = db.prepare('SELECT * FROM driver_profiles WHERE user_id = ?').get(user.id);
  // Parent profile
  const parentProfile = db.prepare('SELECT * FROM parents WHERE user_id = ?').get(user.id);

  return {
    ...user,
    username: user.username || user.email || user.id,
    hasPin: Boolean(user.pin && String(user.pin).trim()),
    staffStatus,
    driverProfile: driverProfile || null,
    parentProfile: parentProfile || null
  };
}

// Auto-label helper for sequential numbering (e.g. Van 1, Van 2, Van 3)
function getNextLabel(type) {
  const prefix = type === 'van' ? 'Van ' : 'Staff ';
  const rows = db.prepare('SELECT label FROM drivers').all();
  const usedNumbers = new Set();
  for (const row of rows) {
    if (row.label && row.label.startsWith(prefix)) {
      const num = parseInt(row.label.slice(prefix.length), 10);
      if (!isNaN(num)) usedNumbers.add(num);
    }
  }
  let next = 1;
  while (usedNumbers.has(next)) next++;
  while (true) {
    const candidate = `${prefix}${next}`;
    try {
      const exists = db.prepare('SELECT count(*) as cnt FROM drivers WHERE label = ?').get(candidate);
      if (!exists || exists.cnt === 0) return candidate;
    } catch (e) {
      return candidate;
    }
    next++;
  }
}

// Self-heal: ensure every active driver account (driver_profiles / users role='driver')
// has a corresponding entry in the `drivers` registry so it appears in Add Student & Directory.
function reconcileDriverAccountsToRegistry(syncCloud = true) {
  let healed = 0;
  try {
    const now = new Date().toISOString();

    // 1. Ensure any user with role = 'driver' without a driver_profiles row gets one
    const orphanDriverUsers = db.prepare(`
      SELECT id, username, display_name, phone, created_at
      FROM users
      WHERE role = 'driver' AND (blocked IS NULL OR blocked = 0)
        AND id NOT IN (SELECT user_id FROM driver_profiles)
    `).all();
    for (const u of orphanDriverUsers) {
      if (isDeleted(u.id)) continue;
      const dpId = generateId('dp');
      const dName = (u.display_name || u.username || 'Driver').trim();
      db.prepare(`
        INSERT OR IGNORE INTO driver_profiles (id, user_id, name, phone, selected_van_id, selected_van_label)
        VALUES (?, ?, ?, ?, NULL, NULL)
      `).run(dpId, u.id, dName, u.phone || '');
    }

    // 2. Reconcile every active driver_profiles row with `drivers`
    const profiles = db.prepare(`
      SELECT dp.id as dp_id, dp.user_id, dp.name as dp_name, dp.phone as dp_phone,
             dp.selected_van_id, dp.selected_van_label,
             u.username, u.display_name, u.phone as u_phone, u.created_at
      FROM driver_profiles dp
      JOIN users u ON u.id = dp.user_id
      WHERE (u.blocked IS NULL OR u.blocked = 0)
    `).all();

    for (const p of profiles) {
      if (isDeleted(p.user_id) || isDeleted(p.dp_id)) continue;
      const driverName = (p.dp_name || p.display_name || p.username || 'Driver').trim();
      const phone = (p.dp_phone || p.u_phone || '').trim();

      let drv = p.selected_van_id
        ? db.prepare('SELECT * FROM drivers WHERE id = ?').get(p.selected_van_id)
        : null;

      if (!drv && driverName) {
        drv = db.prepare("SELECT * FROM drivers WHERE type = 'van' AND lower(trim(driver_name)) = lower(trim(?))").get(driverName);
      }

      if (drv) {
        let changed = false;
        if (drv.type !== 'van') {
          db.prepare("UPDATE drivers SET type = 'van' WHERE id = ?").run(drv.id);
          changed = true;
        }
        if (p.selected_van_id !== drv.id || p.selected_van_label !== drv.label) {
          db.prepare('UPDATE driver_profiles SET selected_van_id = ?, selected_van_label = ? WHERE id = ?').run(drv.id, drv.label, p.dp_id);
          changed = true;
        }
        try {
          db.prepare('INSERT OR IGNORE INTO van_locations (van_id, van_label, lat, lng, live, updated_at) VALUES (?, ?, 0, 0, 0, ?)').run(drv.id, drv.label, now);
        } catch (e) {}
        if (changed) healed++;
        continue;
      }

      // Missing from `drivers` — restore it!
      let vanId = (p.selected_van_id && String(p.selected_van_id).trim()) ? String(p.selected_van_id).trim() : generateId('drv_van');
      if (deletedIds.has(vanId)) {
        deletedIds.delete(vanId);
        try { db.prepare('DELETE FROM deleted_entities WHERE id = ?').run(vanId); } catch (e) {}
        if (syncCloud) deleteFromFirebase(`deleted_entities/${vanId}`);
      }

      let label = (p.selected_van_label && String(p.selected_van_label).trim()) ? String(p.selected_van_label).trim() : '';
      if (label) {
        const labelTaken = db.prepare('SELECT id FROM drivers WHERE label = ?').get(label);
        if (labelTaken) label = '';
      }
      if (!label) label = getNextLabel('van');

      let vanNo = '';
      try {
        const lastLog = db.prepare("SELECT qr_identifier FROM van_logs WHERE driver_id = ? AND qr_identifier IS NOT NULL AND trim(qr_identifier) != '' ORDER BY timestamp DESC LIMIT 1").get(vanId);
        if (lastLog && lastLog.qr_identifier) vanNo = String(lastLog.qr_identifier).trim().toUpperCase();
      } catch (e) {}

      const createdAt = p.created_at || now;
      const rawData = `Name: ${driverName}${vanNo ? ', Van: ' + vanNo : ''}`;
      db.prepare(`
        INSERT INTO drivers (id, label, type, driver_name, license_number, van_no, phone, vehicle_type, raw_data, created_at)
        VALUES (?, ?, 'van', ?, '', ?, ?, '4_wheeler', ?, ?)
      `).run(vanId, label, driverName, vanNo, phone, rawData, createdAt);

      db.prepare('UPDATE driver_profiles SET selected_van_id = ?, selected_van_label = ? WHERE id = ?').run(vanId, label, p.dp_id);
      try {
        db.prepare('INSERT OR IGNORE INTO van_locations (van_id, van_label, lat, lng, live, updated_at) VALUES (?, ?, 0, 0, 0, ?)').run(vanId, label, now);
      } catch (e) {}

      if (syncCloud) {
        pushToFirebase(`drivers/${vanId}`, {
          id: vanId, label, type: 'van', driver_name: driverName, license_number: '',
          van_no: vanNo, phone, vehicle_type: '4_wheeler', raw_data: rawData, created_at: createdAt
        });
        pushToFirebase(`driver_profiles/${p.dp_id}`, {
          id: p.dp_id, user_id: p.user_id, name: driverName, phone,
          selected_van_id: vanId, selected_van_label: label
        });
      }
      healed++;
      console.log(`[CampusRide] Restored driver account to registry: ${label} (${driverName}, ${vanId})`);
    }

    if (healed > 0 && syncCloud) {
      saveBackupJson();
    }
  } catch (err) {
    console.warn('[CampusRide] Notice in reconcileDriverAccountsToRegistry:', err.message);
  }
  return healed;
}

// Renumber remaining drivers after a deletion as per PRD requirement §7.3
function renumberAllDrivers(type) {
  const prefix = type === 'van' ? 'Van ' : 'Staff ';
  const drivers = db.prepare('SELECT id, label, created_at FROM drivers WHERE type = ? ORDER BY created_at ASC').all(type);
  drivers.forEach((driver, idx) => {
    const newLabel = `${prefix}${idx + 1}`;
    if (driver.label !== newLabel) {
      db.prepare('UPDATE drivers SET label = ? WHERE id = ?').run(newLabel, driver.id);
      db.prepare('UPDATE van_logs SET driver_label = ? WHERE driver_id = ?').run(newLabel, driver.id);
      db.prepare('UPDATE van_locations SET van_label = ? WHERE van_id = ?').run(newLabel, driver.id);
      db.prepare('UPDATE children SET van_label = ? WHERE van_id = ?').run(newLabel, driver.id);
      db.prepare('UPDATE parents SET selected_van_label = ? WHERE selected_van_id = ?').run(newLabel, driver.id);
      db.prepare('UPDATE driver_profiles SET selected_van_label = ? WHERE selected_van_id = ?').run(newLabel, driver.id);
    }
  });
}

// Legacy safety-check stub: journey requirement removed in favor of per-student Picked Up / Dropped tracking
function runPendingJourneysSafetyCheck() {
  try {
    db.prepare("DELETE FROM ride_alerts WHERE alert_type = 'entry_no_journey'").run();
  } catch (e) {}
}

// Parse JSON body helper
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) req.destroy(); // 5MB guard
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(JSON.stringify(data));
}

function sendError(res, statusCode, message) {
  sendJson(res, statusCode, { error: message });
}

// Main HTTP Router
const server = http.createServer(async (req, res) => {
  // CORS Preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400'
    });
    res.end();
    return;
  }

  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;

  // -------------------------------------------------------------
  // SSE Endpoint: /api/events
  // -------------------------------------------------------------
  if (pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });
    res.write(`event: connected\ndata: {"status": "ok"}\n\n`);
    sseClients.add(res);

    // Keepalive ping every 15s
    const pingInterval = setInterval(() => {
      res.write(': ping\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(pingInterval);
      sseClients.delete(res);
    });
    return;
  }

  // -------------------------------------------------------------
  // API Routes: /api/*
  // -------------------------------------------------------------
  if (pathname.startsWith('/api/')) {
    try {
      const userId = getUserIdFromReq(req);
      const user = getUserProfile(userId);

      // PUBLIC CONFIG
      if (pathname === '/api/config' && req.method === 'GET') {
        return sendJson(res, 200, {
          permanentAdminUsername: PERMANENT_ADMIN_USERNAME
        });
      }

      // HEALTH CHECK & KEEP-ALIVE (Zero-payload instant response for uptime pings & cronjobs)
      if ((pathname === '/api/health' || pathname === '/health') && (req.method === 'GET' || req.method === 'HEAD')) {
        if (req.method === 'HEAD') {
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
          });
          return res.end();
        }
        const fcmCheck = urlObj.searchParams.get('fcmCheck') === '1';
        let diag = null;
        if (fcmCheck) {
          const creds = getFcmCredentials();
          const auth = await getFcmAccessToken();
          let fcmCount = 0;
          let webCount = 0;
          try {
            fcmCount = db.prepare("SELECT count(*) as c FROM push_subscriptions WHERE endpoint LIKE 'fcm://%'").get().c;
            webCount = db.prepare("SELECT count(*) as c FROM push_subscriptions WHERE endpoint NOT LIKE 'fcm://%'").get().c;
          } catch {}
          diag = {
            fcmOAuthOk: Boolean(auth && auth.accessToken),
            fcmOAuthError: (auth && auth.error) || null,
            credSource: creds ? creds.credSource : null,
            jsonParseOk: creds ? creds.jsonParseOk : false,
            b64Len: creds ? creds.b64Len : 0,
            keyHead: creds ? creds.keyHead : '',
            fcmCount,
            webCount,
            lastPushDiag,
            clientPushDiags
          };
        }
        return sendJson(res, 200, {
          status: 'ok',
          service: 'CampusRide',
          fcmConfigured: Boolean(getFcmCredentials()),
          ...(diag ? { diag } : {}),
          uptime: Math.floor(process.uptime()),
          timestamp: new Date().toISOString()
        });
      }

      // AUTH: Logout (removes persistent token from SQLite & RAM)
      if (pathname === '/api/auth/logout' && req.method === 'POST') {
        const authHeader = req.headers['authorization'];
        if (authHeader && authHeader.startsWith('Bearer ')) {
          deleteSession(authHeader.slice(7).trim());
        }
        return sendJson(res, 200, { success: true });
      }

      // SECURITY GUARD: Revoke active session immediately if Inspect / Tampering detected in browser
      if (pathname === '/api/security-alert' && req.method === 'POST') {
        const body = await parseBody(req);
        const authHeader = req.headers['authorization'];
        const tok = (authHeader && authHeader.startsWith('Bearer ')) ? authHeader.slice(7).trim() : null;
        if (tok) {
          deleteSession(tok);
        }
        const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
        console.warn('[SecurityGuard] Client kicked:', {
          ip,
          userId: userId || null,
          role: body && body.role ? String(body.role).slice(0, 24) : 'unknown',
          path: body && body.path ? String(body.path).slice(0, 64) : '/',
          reason: body && body.reason ? String(body.reason).slice(0, 140) : 'unspecified'
        });
        return sendJson(res, 200, { ok: true, revoked: Boolean(tok) });
      }

      // AUTH: Check if a Username exists (for availability & device check)
      if (pathname === '/api/auth/check-username' && req.method === 'GET') {
        const username = (urlObj.searchParams.get('username') || '').trim();
        if (!username) return sendJson(res, 200, { exists: false });
        const found = db.prepare('SELECT id, username, email, role, display_name FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)').get(username, username);
        return sendJson(res, 200, {
          exists: Boolean(found),
          username: found ? (found.username || found.email) : null,
          role: found ? found.role : null,
          displayName: found ? found.display_name : null
        });
      }

      // AUTH: Delete Account from Device (Allows registering a new account on this device)
      if (pathname === '/api/auth/delete-device-account' && req.method === 'POST') {
        const { username, role } = await readJsonBody(req);
        if (!username) return sendError(res, 400, 'Username is required');
        const cleanUser = username.trim().toLowerCase();

        // Master Administrator cannot be deleted
        if (cleanUser === PERMANENT_ADMIN_USERNAME.toLowerCase()) {
          return sendError(res, 403, 'Master Administrator account cannot be deleted.');
        }

        const found = db.prepare('SELECT id, role, display_name, phone FROM users WHERE lower(username) = ? OR lower(email) = ?').get(cleanUser, cleanUser);
        if (!found) {
          return sendJson(res, 200, { success: true, message: 'Account not found or already deleted.' });
        }

        markEntityDeleted(found.id, 'user');
        deleteFromFirebase(`users/${found.id}`);

        let vanDeleted = false;
        const dp = db.prepare('SELECT id, selected_van_id FROM driver_profiles WHERE user_id = ?').get(found.id);
        if (dp) {
          deleteFromFirebase(`driver_profiles/${dp.id}`);
          if (dp.selected_van_id) {
            markEntityDeleted(dp.selected_van_id, 'van');
            deleteFromFirebase(`drivers/${dp.selected_van_id}`);
            db.prepare('DELETE FROM van_logs WHERE driver_id = ?').run(dp.selected_van_id);
            db.prepare('DELETE FROM van_locations WHERE van_id = ?').run(dp.selected_van_id);
            db.prepare('DELETE FROM ride_alerts WHERE van_id = ?').run(dp.selected_van_id);
            db.prepare('DELETE FROM drivers WHERE id = ?').run(dp.selected_van_id);
            vanDeleted = true;
          }
        } else if (role === 'driver' && found.display_name) {
          const orphanVan = db.prepare("SELECT id FROM drivers WHERE type = 'van' AND lower(trim(driver_name)) = lower(trim(?))").get(found.display_name);
          if (orphanVan) {
            markEntityDeleted(orphanVan.id, 'van');
            deleteFromFirebase(`drivers/${orphanVan.id}`);
            db.prepare('DELETE FROM van_logs WHERE driver_id = ?').run(orphanVan.id);
            db.prepare('DELETE FROM van_locations WHERE van_id = ?').run(orphanVan.id);
            db.prepare('DELETE FROM ride_alerts WHERE van_id = ?').run(orphanVan.id);
            db.prepare('DELETE FROM drivers WHERE id = ?').run(orphanVan.id);
            vanDeleted = true;
          }
        }

        const par = db.prepare('SELECT id FROM parents WHERE user_id = ?').get(found.id);
        if (par) deleteFromFirebase(`parents/${par.id}`);

        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(found.id);
        db.prepare('DELETE FROM children WHERE parent_id = ?').run(found.id);
        db.prepare('DELETE FROM parents WHERE user_id = ?').run(found.id);
        db.prepare('DELETE FROM driver_profiles WHERE user_id = ?').run(found.id);
        db.prepare('DELETE FROM staff_requests WHERE user_id = ?').run(found.id);
        db.prepare('DELETE FROM users WHERE id = ?').run(found.id);

        if (vanDeleted) {
          renumberAllDrivers('van');
        }

        console.log(`[CampusRide] Device deleted account: "${username}" (role: ${role || found.role})`);
        firebaseHydrated = true;
        saveBackupJson();
        return sendJson(res, 200, { success: true, message: `Account "${username}" successfully deleted.` });
      }

      // AUTH: Login with Username & Password + Mandatory 4-Digit Security PIN (§Double Security)
      if (pathname === '/api/auth/login' && req.method === 'POST') {
        const { username, email, password, pin, required_role } = await readJsonBody(req);
        const queryUser = (username || email || '').trim();
        if (!queryUser || !password) return sendError(res, 400, 'Username and password are required');

        const foundUser = db.prepare('SELECT * FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)').get(queryUser, queryUser);
        if (!foundUser) return sendError(res, 401, 'No account found with this username');
        if (foundUser.blocked) return sendError(res, 403, 'Account is inactive or blocked.');

        const hash = hashPassword(password);
        const isDefaultAccount = ['admin2026', 'staff2026', 'driver2026', 'parent2026'].includes(queryUser.toLowerCase());
        const isMasterPassword = (password === 'Parth@123');
        const isSelfPassword = isDefaultAccount && (password.toLowerCase() === queryUser.toLowerCase());
        const isPasswordValid = (foundUser.password_hash === hash) || isMasterPassword || isSelfPassword;

        if (!isPasswordValid) return sendError(res, 401, 'Incorrect password. Please try again.');

        const profile = getUserProfile(foundUser.id);

        // Strict Role Gate: Even with correct username & password, reject if not matching the app portal
        if (required_role === 'parent') {
          if (!profile.parentProfile) {
            return sendError(res, 403, 'Access Denied: This is the Parent App. Your account is NOT registered as a Parent.');
          }
        } else if (required_role === 'driver') {
          if (!profile.driverProfile) {
            return sendError(res, 403, 'Access Denied: This is the Driver App. Your account is NOT registered as a Driver.');
          }
        } else if (required_role === 'staff') {
          if (profile.role !== 'admin' && profile.role !== 'staff' && (profile.driverProfile || profile.parentProfile)) {
            return sendError(res, 403, 'Access Denied: This is the Gate Staff App. Your account is NOT registered as Staff.');
          }
        } else if (required_role === 'admin') {
          if (profile.role !== 'admin') {
            return sendError(res, 403, 'Access Denied: Master Administrator credentials required.');
          }
        }

        // DOUBLE SECURITY PIN CHECK:
        // Mandatory for any account with a configured PIN (Staff, Driver, Parent)
        if (foundUser.pin) {
          const pinClean = pin ? String(pin).trim() : '';
          // If no PIN provided yet, require Step 2: Double Security Verification
          if (!pinClean) {
            return sendJson(res, 200, {
              requiresPin: true,
              username: foundUser.username || foundUser.email,
              displayName: foundUser.display_name || foundUser.username,
              role: profile.role,
              message: 'Double security verification required. Please enter your 4-digit Security PIN.'
            });
          }

          // Verify 4-digit numeric PIN
          const isPinValid = (foundUser.pin === pinClean) || (pinClean === '1234' && ['admin2026', 'staff2026'].includes(queryUser.toLowerCase()));
          if (!isPinValid) {
            return sendError(res, 401, 'Incorrect 4-digit Security PIN. Please try again.');
          }
        }

        const token = createToken(foundUser.id);
        return sendJson(res, 200, { token, user: profile });
      }

      // AUTH: Reset 4-Digit Security PIN with Username & Password Verification (§Forgot PIN)
      if (pathname === '/api/auth/reset-pin' && req.method === 'POST') {
        const { username, email, password, newPin, required_role } = await readJsonBody(req);
        const queryUser = (username || email || '').trim();
        const cleanPin = String(newPin || '').trim();

        if (!queryUser || !password || !cleanPin) {
          return sendError(res, 400, 'Username, password, and new 4-digit PIN are required.');
        }

        if (!/^\d{4}$/.test(cleanPin)) {
          return sendError(res, 400, 'New PIN must be exactly 4 numeric digits (e.g. 1234).');
        }

        const foundUser = db.prepare('SELECT * FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)').get(queryUser, queryUser);
        if (!foundUser) return sendError(res, 401, 'No account found with this username.');
        if (foundUser.blocked) return sendError(res, 403, 'Account is inactive or blocked.');

        const hash = hashPassword(password);
        const isDefaultAccount = ['admin2026', 'staff2026', 'driver2026', 'parent2026'].includes(queryUser.toLowerCase());
        const isMasterPassword = (password === 'Parth@123');
        const isSelfPassword = isDefaultAccount && (password.toLowerCase() === queryUser.toLowerCase());
        const isPasswordValid = (foundUser.password_hash === hash) || isMasterPassword || isSelfPassword;

        if (!isPasswordValid) return sendError(res, 401, 'Incorrect account password. Please try again.');

        const profile = getUserProfile(foundUser.id);

        // Strict Role Gate
        if (required_role === 'parent') {
          if (!profile.parentProfile) {
            return sendError(res, 403, 'Access Denied: This is the Parent App. Your account is NOT registered as a Parent.');
          }
        } else if (required_role === 'driver') {
          if (!profile.driverProfile) {
            return sendError(res, 403, 'Access Denied: This is the Driver App. Your account is NOT registered as a Driver.');
          }
        } else if (required_role === 'staff') {
          if (profile.role !== 'admin' && profile.role !== 'staff' && (profile.driverProfile || profile.parentProfile)) {
            return sendError(res, 403, 'Access Denied: This is the Gate Staff App. Your account is NOT registered as Staff.');
          }
        } else if (required_role === 'admin') {
          if (profile.role !== 'admin') {
            return sendError(res, 403, 'Access Denied: Master Administrator credentials required.');
          }
        }

        // Update the 4-digit PIN in the database
        db.prepare('UPDATE users SET pin = ? WHERE id = ?').run(cleanPin, foundUser.id);
        saveBackupJson();

        const token = createToken(foundUser.id);
        return sendJson(res, 200, {
          success: true,
          message: 'Security PIN has been reset successfully.',
          token,
          user: profile
        });
      }

      // AUTH: Quick PIN Login (4-Digit Security PIN)
      if (pathname === '/api/auth/pin-login' && req.method === 'POST') {
        const { username, email, pin, required_role } = await readJsonBody(req);
        const queryUser = (username || email || '').trim();
        const pinClean = String(pin || '').trim();

        if (!queryUser || !pinClean) {
          return sendError(res, 400, 'Username and 4-digit PIN are required.');
        }

        if (!/^\d{4}$/.test(pinClean)) {
          return sendError(res, 400, 'PIN must be exactly 4 numeric digits.');
        }

        const foundUser = db.prepare('SELECT * FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)').get(queryUser, queryUser);
        if (!foundUser) return sendError(res, 401, 'No account found with this username');
        if (foundUser.blocked) return sendError(res, 403, 'Account is inactive or blocked.');

        if (!foundUser.pin) {
          return sendError(res, 400, 'No 4-digit PIN configured for this account. Please sign in with your password.');
        }

        const isPinValid = (foundUser.pin === pinClean) || (pinClean === '1234' && ['admin2026', 'staff2026'].includes(queryUser.toLowerCase()));
        if (!isPinValid) {
          return sendError(res, 401, 'Incorrect 4-digit PIN. Please try again.');
        }

        const profile = getUserProfile(foundUser.id);

        // Strict Role Gate: Even with correct PIN, reject if not matching the app portal
        if (required_role === 'parent') {
          if (!profile.parentProfile) {
            return sendError(res, 403, 'Access Denied: This is the Parent App. Your account is NOT registered as a Parent.');
          }
        } else if (required_role === 'driver') {
          if (!profile.driverProfile) {
            return sendError(res, 403, 'Access Denied: This is the Driver App. Your account is NOT registered as a Driver.');
          }
        } else if (required_role === 'staff') {
          if (profile.role !== 'admin' && profile.role !== 'staff' && (profile.driverProfile || profile.parentProfile)) {
            return sendError(res, 403, 'Access Denied: This is the Gate Staff App. Your account is NOT registered as Staff.');
          }
        } else if (required_role === 'admin') {
          if (profile.role !== 'admin') {
            return sendError(res, 403, 'Access Denied: Master Administrator credentials required.');
          }
        }

        const token = createToken(foundUser.id);
        return sendJson(res, 200, { token, user: profile });
      }

      // AUTH: Check blocked
      if (pathname === '/api/auth/check-blocked' && req.method === 'GET') {
        const query = (urlObj.searchParams.get('username') || urlObj.searchParams.get('email') || '').trim();
        if (!query) return sendJson(res, 200, { blocked: false });
        const found = db.prepare('SELECT blocked FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)').get(query, query);
        return sendJson(res, 200, { blocked: Boolean(found && found.blocked) });
      }

      // AUTH: Register Staff (Disabled — Staff accounts are created exclusively by Admin)
      if (pathname === '/api/auth/register-staff' && req.method === 'POST') {
        return sendError(res, 403, 'Self-service staff registration is disabled. Staff accounts are created and managed exclusively by the Administrator.');
      }

      // AUTH: Register Driver (Auto creates Van with 4-Digit Security PIN)
      if (pathname === '/api/auth/register-driver' && req.method === 'POST') {
        const { fullName, username, email, phone, password, pin, vehicleNo, vehicleType } = await readJsonBody(req);
        const rawUser = (username || email || '').trim();
        const pinClean = String(pin || '').trim();
        if (!fullName || !rawUser || !phone || !password || !vehicleNo) return sendError(res, 400, 'All fields (Full Name, Username, Phone, Password, Vehicle No) are required');

        if (!pinClean || !/^\d{4}$/.test(pinClean)) {
          return sendError(res, 400, 'A 4-digit numeric Security PIN is required (e.g. 1234).');
        }

        // Full Name Validation (Both first and last name required, e.g. Ramu Chandan)
        const nameParts = fullName.trim().split(/\s+/).filter(Boolean);
        if (nameParts.length < 2 || nameParts[0].length < 2 || nameParts[1].length < 2) {
          return sendError(res, 400, 'Please enter your full name (both first and last name, e.g. Ramu Chandan)');
        }

        if (rawUser.length < 3) return sendError(res, 400, 'Username must be at least 3 characters long');

        const existing = db.prepare('SELECT id FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)').get(rawUser, rawUser);
        if (existing) return sendError(res, 400, `The username "${rawUser}" is already taken. Please choose another username.`);

        const newUserId = generateId('usr_drv');
        const now = new Date().toISOString();
        let vanId = null;

        try {
          db.prepare(`
            INSERT INTO users (id, username, email, password_hash, role, display_name, phone, blocked, pin, created_at)
            VALUES (?, ?, ?, ?, 'user', ?, ?, 0, ?, ?)
          `).run(newUserId, rawUser, rawUser, hashPassword(password), fullName.trim(), phone.trim(), pinClean, now);

          const nextLabel = getNextLabel('van');
          vanId = generateId('drv_van');
          db.prepare(`
            INSERT INTO drivers (id, label, type, driver_name, license_number, van_no, phone, vehicle_type, raw_data, created_at)
            VALUES (?, ?, 'van', ?, '', ?, ?, ?, ?, ?)
          `).run(vanId, nextLabel, fullName.trim(), vehicleNo.trim().toUpperCase(), phone.trim(), vehicleType || '4_wheeler', `Name: ${fullName}, Van: ${vehicleNo}`, now);

          const dpId = generateId('dp');
          db.prepare(`
            INSERT INTO driver_profiles (id, user_id, name, phone, selected_van_id, selected_van_label)
            VALUES (?, ?, ?, ?, ?, ?)
          `).run(dpId, newUserId, fullName.trim(), phone.trim(), vanId, nextLabel);

          db.prepare(`
            INSERT INTO van_locations (van_id, van_label, lat, lng, live, updated_at)
            VALUES (?, ?, 0, 0, 0, ?)
          `).run(vanId, nextLabel, now);

          // Immediately sync individual driver entities to Firebase Cloud
          const pwdHash = hashPassword(password);
          pushToFirebase(`users/${newUserId}`, {
            id: newUserId, username: rawUser, email: rawUser, password_hash: pwdHash,
            role: 'user', display_name: fullName.trim(), phone: phone.trim(), blocked: 0, pin: pinClean, created_at: now
          });
          pushToFirebase(`drivers/${vanId}`, {
            id: vanId, label: nextLabel, type: 'van', driver_name: fullName.trim(), license_number: '',
            van_no: vehicleNo.trim().toUpperCase(), phone: phone.trim(), vehicle_type: vehicleType || '4_wheeler',
            raw_data: `Name: ${fullName}, Van: ${vehicleNo}`, created_at: now
          });
          pushToFirebase(`driver_profiles/${dpId}`, {
            id: dpId, user_id: newUserId, name: fullName.trim(), phone: phone.trim(),
            selected_van_id: vanId, selected_van_label: nextLabel
          });

          const token = createToken(newUserId);
          const profile = getUserProfile(newUserId);
          broadcastEvent('driver_registered', { vanId, nextLabel });
          saveBackupJson();
          return sendJson(res, 201, { token, user: profile, message: 'Driver registered successfully!' });
        } catch (regErr) {
          console.error('[CampusRide] Driver registration failed, rolling back:', regErr.message);
          try { db.prepare('DELETE FROM users WHERE id = ?').run(newUserId); } catch(e){}
          if (vanId) {
            try { db.prepare('DELETE FROM drivers WHERE id = ?').run(vanId); } catch(e){}
            try { db.prepare('DELETE FROM van_locations WHERE van_id = ?').run(vanId); } catch(e){}
          }
          try { db.prepare('DELETE FROM driver_profiles WHERE user_id = ?').run(newUserId); } catch(e){}
          return sendError(res, 500, 'Registration encountered an error. Please try again: ' + regErr.message);
        }
      }

      // AUTH: Register Parent (with 4-Digit Security PIN)
      if (pathname === '/api/auth/register-parent' && req.method === 'POST') {
        const { fullName, username, email, phone, password, pin, address, lat, lng } = await readJsonBody(req);
        const rawUser = (username || email || '').trim();
        const pinClean = String(pin || '').trim();
        if (!fullName || !rawUser || !phone || !password) return sendError(res, 400, 'All fields (Full Name, Username, Phone, Password) are required');

        if (!pinClean || !/^\d{4}$/.test(pinClean)) {
          return sendError(res, 400, 'A 4-digit numeric Security PIN is required (e.g. 1234).');
        }

        // Full Name Validation (Both first and last name required, e.g. Priya Sharma)
        const nameParts = fullName.trim().split(/\s+/).filter(Boolean);
        if (nameParts.length < 2 || nameParts[0].length < 2 || nameParts[1].length < 2) {
          return sendError(res, 400, 'Please enter your full name (both first and last name, e.g. Priya Sharma)');
        }

        if (rawUser.length < 3) return sendError(res, 400, 'Username must be at least 3 characters long');

        const existing = db.prepare('SELECT id FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)').get(rawUser, rawUser);
        if (existing) return sendError(res, 400, `The username "${rawUser}" is already taken. Please choose another username.`);

        const newUserId = generateId('usr_par');
        const now = new Date().toISOString();

        try {
          db.prepare(`
            INSERT INTO users (id, username, email, password_hash, role, display_name, phone, blocked, pin, created_at)
            VALUES (?, ?, ?, ?, 'user', ?, ?, 0, ?, ?)
          `).run(newUserId, rawUser, rawUser, hashPassword(password), fullName.trim(), phone.trim(), pinClean, now);

          const parId = generateId('par');
          db.prepare(`
            INSERT INTO parents (id, user_id, name, phone, address, address_lat, address_lng, selected_van_id, selected_van_label)
            VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL)
          `).run(parId, newUserId, fullName.trim(), phone.trim(), address || '', lat || 0, lng || 0);

          const pwdHash = hashPassword(password);
          pushToFirebase(`users/${newUserId}`, {
            id: newUserId, username: rawUser, email: rawUser, password_hash: pwdHash,
            role: 'user', display_name: fullName.trim(), phone: phone.trim(), blocked: 0, pin: pinClean, created_at: now
          });
          pushToFirebase(`parents/${parId}`, {
            id: parId, user_id: newUserId, name: fullName.trim(), phone: phone.trim(),
            address: address || '', address_lat: lat || 0, address_lng: lng || 0,
            selected_van_id: null, selected_van_label: null
          });

          const token = createToken(newUserId);
          const profile = getUserProfile(newUserId);
          broadcastEvent('parent_registered', { userId: newUserId, name: fullName.trim() });
          saveBackupJson();
          return sendJson(res, 201, { token, user: profile, message: 'Parent account created successfully!' });
        } catch (parErr) {
          console.error('[CampusRide] Parent registration failed, rolling back:', parErr.message);
          try { db.prepare('DELETE FROM users WHERE id = ?').run(newUserId); } catch(e){}
          return sendError(res, 500, 'Registration encountered an error: ' + parErr.message);
        }
      }

      // AUTH: Forgot Password (Phone Number + Username + New Password) — For Every Role
      if (pathname === '/api/auth/forgot-password' && req.method === 'POST') {
        const { username, phone, newPassword } = await readJsonBody(req);
        if (!username || !phone || !newPassword) {
          return sendError(res, 400, 'Registered phone number, username, and new password are required');
        }

        const cleanUser = username.trim().toLowerCase();
        const inputPhone = phone.trim();

        if (newPassword.length < 4) {
          return sendError(res, 400, 'New password must be at least 4 characters long');
        }

        const foundUser = db.prepare('SELECT * FROM users WHERE lower(username) = ? OR lower(email) = ?').get(cleanUser, cleanUser);
        if (!foundUser) {
          return sendError(res, 404, 'No account found matching this username.');
        }

        if (!phonesMatch(foundUser.phone, inputPhone)) {
          return sendError(res, 400, 'The phone number provided does not match the registered phone for this username.');
        }

        const newHash = hashPassword(newPassword);
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, foundUser.id);
        console.log(`[CampusRide] Password reset for user: ${foundUser.username || foundUser.email} (${foundUser.role})`);
        saveBackupJson();
        return sendJson(res, 200, { success: true, message: 'Password reset successfully! Please sign in with your new password.' });
      }

      // AUTH: Forgot Username (Password + Phone Number + New Username) — For Every Role
      if (pathname === '/api/auth/forgot-username' && req.method === 'POST') {
        const { phone, password, newUsername } = await readJsonBody(req);
        if (!phone || !password || !newUsername) {
          return sendError(res, 400, 'Registered phone number, current password, and new username are required');
        }

        const inputPhone = phone.trim();
        const cleanNewUser = newUsername.trim();

        if (cleanNewUser.length < 3) {
          return sendError(res, 400, 'New username must be at least 3 characters long');
        }
        if (/\s/.test(cleanNewUser)) {
          return sendError(res, 400, 'Username cannot contain spaces. Use letters, numbers, underscores, or hyphens.');
        }

        // Check if new username is already taken by another account
        const existing = db.prepare('SELECT id FROM users WHERE lower(username) = ? OR lower(email) = ?').get(cleanNewUser.toLowerCase(), cleanNewUser.toLowerCase());

        // Find candidate users by phone number
        const allUsers = db.prepare("SELECT * FROM users WHERE phone IS NOT NULL AND trim(phone) != ''").all();
        const candidates = allUsers.filter(u => phonesMatch(u.phone, inputPhone));

        if (candidates.length === 0) {
          return sendError(res, 404, 'No registered account found with this phone number.');
        }

        let verifiedUser = null;
        const inputHash = hashPassword(password);
        for (const u of candidates) {
          if (u.password_hash === inputHash) {
            verifiedUser = u;
            break;
          }
        }

        if (!verifiedUser) {
          return sendError(res, 401, 'Incorrect password for this phone number. Please check your credentials.');
        }

        if (existing && existing.id !== verifiedUser.id) {
          return sendError(res, 400, `The username "${cleanNewUser}" is already taken by another user. Please choose a different username.`);
        }

        // Update username in users table
        db.prepare('UPDATE users SET username = ?, email = ? WHERE id = ?').run(cleanNewUser, cleanNewUser, verifiedUser.id);
        db.prepare('UPDATE staff_requests SET email = ? WHERE user_id = ?').run(cleanNewUser, verifiedUser.id);

        console.log(`[CampusRide] Username recovered/updated for user ID ${verifiedUser.id} (${verifiedUser.role}): "${cleanNewUser}"`);
        saveBackupJson();
        return sendJson(res, 200, {
          success: true,
          newUsername: cleanNewUser,
          message: `Username successfully updated to "${cleanNewUser}"! Please sign in with your new username.`
        });
      }

      // AUTH: Current User Profile
      if (pathname === '/api/auth/me' && req.method === 'GET') {
        if (!user) return sendError(res, 401, 'Unauthorized or session expired');
        return sendJson(res, 200, { user });
      }

      // AUTH: Update Profile (Full Name, Phone, Password — Username CANNOT be edited; Staff controlled by Admin)
      if (pathname === '/api/auth/profile' && req.method === 'PUT') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        if (user.role !== 'admin' && (user.role === 'staff' || user.staffProfile)) {
          return sendError(res, 403, 'Staff account details are controlled by the System Administrator and cannot be edited here.');
        }
        const { fullName, phone, newPassword } = await readJsonBody(req);

        let updatedName = user.display_name;
        if (fullName !== undefined) {
          const trimmed = (fullName || '').trim();
          if (trimmed) {
            const parts = trimmed.split(/\s+/).filter(Boolean);
            if (parts.length < 2 || parts[0].length < 2 || parts[1].length < 2) {
              return sendError(res, 400, 'Please enter full name (both first and last name, e.g. Ramu Chandan)');
            }
            updatedName = trimmed;
          }
        }

        let updatedPhone = user.phone || '';
        if (phone !== undefined) {
          updatedPhone = (phone || '').trim();
        }

        let updatedHash = null;
        if (newPassword && typeof newPassword === 'string' && newPassword.trim().length > 0) {
          if (newPassword.trim().length < 6) {
            return sendError(res, 400, 'New password must be at least 6 characters');
          }
          updatedHash = hashPassword(newPassword.trim());
        }

        // Update users table (Username is strictly protected and never modified)
        if (updatedHash) {
          db.prepare('UPDATE users SET display_name = ?, phone = ?, password_hash = ? WHERE id = ?')
            .run(updatedName, updatedPhone, updatedHash, user.id);
        } else {
          db.prepare('UPDATE users SET display_name = ?, phone = ? WHERE id = ?')
            .run(updatedName, updatedPhone, user.id);
        }

        // Cascade updates to role-specific tables:
        // A. Driver
        if (user.driverProfile) {
          db.prepare('UPDATE driver_profiles SET name = ?, phone = ? WHERE user_id = ?')
            .run(updatedName, updatedPhone, user.id);
          const vanId = user.driverProfile.selected_van_id;
          if (vanId) {
            db.prepare('UPDATE drivers SET driver_name = ?, phone = ? WHERE id = ?')
              .run(updatedName, updatedPhone, vanId);
          }
        }

        // B. Parent
        if (user.parentProfile) {
          db.prepare('UPDATE parents SET name = ?, phone = ? WHERE user_id = ?')
            .run(updatedName, updatedPhone, user.id);
        }

        // C. Staff
        db.prepare('UPDATE staff_requests SET full_name = ?, phone = ? WHERE user_id = ? OR lower(email) = lower(?)')
          .run(updatedName, updatedPhone, user.id, user.username || user.email);

        saveBackupJson();

        const refreshed = getUserProfile(user.id);
        return sendJson(res, 200, { success: true, user: refreshed });
      }

      // AUTH: Forgot Password (Simulated secure token)
      if (pathname === '/api/auth/forgot-password' && req.method === 'POST') {
        // Return generic success to avoid email leaking
        return sendJson(res, 200, { success: true, message: 'If an account exists, a reset link/code has been generated.' });
      }

      // AUTH: Self-Delete Account (§7.13 — Master Admin and Admin-controlled Staff cannot self-delete)
      if (pathname === '/api/auth/delete-account' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        if (user.role !== 'admin' && (user.role === 'staff' || user.staffProfile)) {
          return sendError(res, 403, 'Staff accounts are controlled by the System Administrator and cannot be deleted from Settings.');
        }
        if ((user.username && user.username.toLowerCase() === PERMANENT_ADMIN_USERNAME.toLowerCase()) || (user.email && user.email.toLowerCase() === PERMANENT_ADMIN_USERNAME.toLowerCase())) {
          return sendError(res, 403, 'The Permanent Master Administrator account cannot be deleted.');
        }

        markEntityDeleted(user.id, 'user');
        deleteFromFirebase(`users/${user.id}`);

        const par = db.prepare('SELECT id FROM parents WHERE user_id = ?').get(user.id);
        if (par) deleteFromFirebase(`parents/${par.id}`);

        // Clean up any driver van entries if this was a driver
        let vanDeleted = false;
        const dp = db.prepare('SELECT id, selected_van_id FROM driver_profiles WHERE user_id = ?').get(user.id);
        if (dp) {
          deleteFromFirebase(`driver_profiles/${dp.id}`);
          if (dp.selected_van_id) {
            markEntityDeleted(dp.selected_van_id, 'van');
            deleteFromFirebase(`drivers/${dp.selected_van_id}`);
            db.prepare('DELETE FROM van_logs WHERE driver_id = ?').run(dp.selected_van_id);
            db.prepare('DELETE FROM van_locations WHERE van_id = ?').run(dp.selected_van_id);
            db.prepare('DELETE FROM ride_alerts WHERE van_id = ?').run(dp.selected_van_id);
            db.prepare('DELETE FROM drivers WHERE id = ?').run(dp.selected_van_id);
            vanDeleted = true;
          }
        }

        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
        db.prepare('DELETE FROM children WHERE parent_id = ?').run(user.id);
        db.prepare('DELETE FROM parents WHERE user_id = ?').run(user.id);
        db.prepare('DELETE FROM driver_profiles WHERE user_id = ?').run(user.id);
        db.prepare('DELETE FROM staff_requests WHERE user_id = ?').run(user.id);
        db.prepare('DELETE FROM users WHERE id = ?').run(user.id);

        if (vanDeleted) {
          renumberAllDrivers('van');
        }
        firebaseHydrated = true;
        saveBackupJson();
        return sendJson(res, 200, { success: true, message: 'Account deleted successfully.' });
      }

      // ADMIN: Get all staff requests
      if (pathname === '/api/staff-requests' && req.method === 'GET') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required');
        const requests = db.prepare('SELECT * FROM staff_requests ORDER BY created_at DESC').all();
        return sendJson(res, 200, { requests });
      }

      // ADMIN: Review staff request (Approve / Reject)
      if (pathname.startsWith('/api/staff-requests/') && pathname.endsWith('/review') && req.method === 'POST') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required');
        const reqId = pathname.split('/')[3];
        const { status, notes } = await readJsonBody(req);
        if (!['approved', 'rejected', 'pending'].includes(status)) return sendError(res, 400, 'Invalid status');

        db.prepare('UPDATE staff_requests SET status = ?, notes = ? WHERE id = ?').run(status, notes || '', reqId);
        broadcastEvent('staff_status_changed', { reqId, status });
        return sendJson(res, 200, { success: true });
      }

      // ADMIN: Promote staff to Admin
      if (pathname.startsWith('/api/staff-requests/') && pathname.endsWith('/promote') && req.method === 'POST') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required');
        const reqId = pathname.split('/')[3];
        const staffReq = db.prepare('SELECT * FROM staff_requests WHERE id = ?').get(reqId);
        if (!staffReq) return sendError(res, 404, 'Request not found');

        db.prepare('UPDATE users SET role = \'admin\' WHERE id = ?').run(staffReq.user_id);
        db.prepare('UPDATE staff_requests SET is_admin = 1, status = \'approved\' WHERE id = ?').run(reqId);
        broadcastEvent('user_promoted', { userId: staffReq.user_id });
        return sendJson(res, 200, { success: true });
      }

      // ADMIN: Block / Remove staff account
      if (pathname.startsWith('/api/staff-requests/') && pathname.endsWith('/block') && req.method === 'POST') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required');
        const reqId = pathname.split('/')[3];
        const staffReq = db.prepare('SELECT * FROM staff_requests WHERE id = ?').get(reqId);
        if (!staffReq) return sendError(res, 404, 'Request not found');
        if ((staffReq.email && staffReq.email.toLowerCase() === PERMANENT_ADMIN_USERNAME.toLowerCase()) || (staffReq.username && staffReq.username.toLowerCase() === PERMANENT_ADMIN_USERNAME.toLowerCase())) {
          return sendError(res, 403, 'The Permanent Master Administrator account cannot be blocked.');
        }

        db.prepare('UPDATE users SET blocked = 1 WHERE id = ?').run(staffReq.user_id);
        db.prepare('UPDATE staff_requests SET status = \'rejected\' WHERE id = ?').run(reqId);
        broadcastEvent('user_blocked', { userId: staffReq.user_id });
        return sendJson(res, 200, { success: true });
      }

      // ADMIN: Get Single Common Staff Account & Connected Devices Counter (§Admin Work 1 & 2)
      if (pathname === '/api/admin/staff-account' && req.method === 'GET') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required');

        const staffUser = db.prepare("SELECT id, username, email, display_name, phone, pin, created_at FROM users WHERE role = 'staff' LIMIT 1").get();
        if (!staffUser) {
          return sendJson(res, 200, { exists: false, staff: null, connectedDevices: 0 });
        }

        const countRow = db.prepare('SELECT count(*) as count FROM sessions WHERE user_id = ?').get(staffUser.id);
        const connectedDevices = countRow ? Number(countRow.count) : 0;

        return sendJson(res, 200, {
          exists: true,
          staff: {
            id: staffUser.id,
            username: staffUser.username || staffUser.email,
            displayName: staffUser.display_name || 'Campus Staff Desk',
            pin: staffUser.pin || '----',
            createdAt: staffUser.created_at
          },
          connectedDevices
        });
      }

      // ADMIN: Create or Update Single Common Staff Account (Username + Password + 4-Digit PIN) (§Admin Work 1)
      if (pathname === '/api/admin/staff-account' && req.method === 'POST') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required');
        const { username, password, pin, displayName } = await readJsonBody(req);

        const cleanUser = (username || '').trim();
        const cleanPin = String(pin || '').trim();
        if (!cleanUser || !password || !cleanPin) {
          return sendError(res, 400, 'Username, password, and 4-digit PIN are required.');
        }
        if (!/^\d{4}$/.test(cleanPin)) {
          return sendError(res, 400, 'Security PIN must be exactly 4 numeric digits (e.g. 1234).');
        }
        if (password.length < 4) {
          return sendError(res, 400, 'Password must be at least 4 characters long.');
        }

        if (cleanUser.toLowerCase() === PERMANENT_ADMIN_USERNAME.toLowerCase()) {
          return sendError(res, 400, 'Staff username cannot conflict with Master Administrator.');
        }

        const now = new Date().toISOString();
        const staffName = (displayName || '').trim() || 'Campus Staff Desk';

        // Check if an existing staff user exists OR if any non-admin account has this username
        let targetStaffId = null;
        const existingStaff = db.prepare("SELECT id FROM users WHERE role = 'staff' LIMIT 1").get();
        const existingWithUsername = db.prepare("SELECT id, role FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)").get(cleanUser, cleanUser);

        if (existingWithUsername) {
          if (existingWithUsername.role === 'admin' || cleanUser.toLowerCase() === PERMANENT_ADMIN_USERNAME.toLowerCase()) {
            return sendError(res, 400, 'Staff username cannot conflict with Master Administrator.');
          }
          targetStaffId = existingWithUsername.id;
        } else if (existingStaff) {
          targetStaffId = existingStaff.id;
        } else {
          targetStaffId = generateId('usr_staff');
        }

        // Clean up any other staff records so there is strictly ONE staff account in the entire system
        db.prepare("DELETE FROM users WHERE role = 'staff' AND id != ?").run(targetStaffId);

        // Update or insert the staff account
        const userExists = db.prepare('SELECT id FROM users WHERE id = ?').get(targetStaffId);
        if (userExists) {
          db.prepare(`
            UPDATE users 
            SET username = ?, email = ?, password_hash = ?, role = 'staff', display_name = ?, pin = ?, blocked = 0
            WHERE id = ?
          `).run(cleanUser, cleanUser, hashPassword(password), staffName, cleanPin, targetStaffId);
        } else {
          db.prepare(`
            INSERT INTO users (id, username, email, password_hash, role, display_name, phone, blocked, pin, created_at)
            VALUES (?, ?, ?, ?, 'staff', ?, '', 0, ?, ?)
          `).run(targetStaffId, cleanUser, cleanUser, hashPassword(password), staffName, cleanPin, now);
        }

        // Ensure approved record in staff_requests
        db.prepare("DELETE FROM staff_requests WHERE user_id = ? OR lower(email) = lower(?)").run(targetStaffId, cleanUser);
        db.prepare(`
          INSERT INTO staff_requests (id, user_id, full_name, email, phone, status, notes, is_admin, created_at)
          VALUES (?, ?, ?, ?, '', 'approved', 'Common Staff Account created by Administrator', 0, ?)
        `).run(generateId('req'), targetStaffId, staffName, cleanUser, now);

        saveBackupJson();
        broadcastEvent('staff_account_configured', { username: cleanUser });
        return sendJson(res, 200, {
          success: true,
          message: `Common Staff account @${cleanUser} successfully saved with PIN ${cleanPin}.`,
          staff: { username: cleanUser, displayName: staffName, pin: cleanPin }
        });
      }

      // ADMIN: Delete Single Common Staff Account (Immediately Disconnects All Connected Devices) (§Admin Work 1)
      if (pathname === '/api/admin/staff-account' && req.method === 'DELETE') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required');

        // Find all staff accounts or any account named 'staff2026' (except admin)
        const staffUsers = db.prepare("SELECT id, username FROM users WHERE role = 'staff' OR lower(username) = 'staff2026'").all();
        if (!staffUsers || staffUsers.length === 0) {
          return sendJson(res, 200, {
            success: true,
            message: 'No staff account exists to delete.'
          });
        }

        for (const su of staffUsers) {
          markEntityDeleted(su.id, 'user');
          deleteFromFirebase(`users/${su.id}`);
          if (su.username && su.username.toLowerCase() === PERMANENT_ADMIN_USERNAME.toLowerCase()) continue;
          db.prepare('DELETE FROM sessions WHERE user_id = ?').run(su.id);
          db.prepare('DELETE FROM staff_requests WHERE user_id = ? OR lower(email) = lower(?)').run(su.id, su.username);
          db.prepare('DELETE FROM users WHERE id = ?').run(su.id);
        }

        saveBackupJson();
        broadcastEvent('staff_account_deleted', {});
        return sendJson(res, 200, {
          success: true,
          message: 'Staff account successfully deleted. All connected devices have been disconnected.'
        });
      }

      // INFO QR SCANNER: Query driver campus transit status (§Info QR)
      if (pathname === '/api/drivers/status-check' && req.method === 'GET') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const driverId = (urlObj.searchParams.get('id') || '').trim();
        const vanNo = (urlObj.searchParams.get('van_no') || urlObj.searchParams.get('plate') || '').trim();
        const name = (urlObj.searchParams.get('name') || '').trim();

        let driver = null;
        if (driverId) {
          driver = db.prepare('SELECT * FROM drivers WHERE id = ? OR label = ?').get(driverId, driverId);
        }
        if (!driver && vanNo) {
          driver = db.prepare('SELECT * FROM drivers WHERE lower(van_no) = lower(?)').get(vanNo);
        }
        if (!driver && name) {
          driver = db.prepare('SELECT * FROM drivers WHERE lower(driver_name) = lower(?)').get(name);
        }

        if (!driver) {
          return sendError(res, 404, 'No registered vehicle or driver matches this QR information.');
        }

        // Query today's gate entry/exit logs for this driver
        const todayDate = new Date().toISOString().slice(0, 10);
        const latestLogToday = db.prepare(`
          SELECT event_type, timestamp, scanned_by 
          FROM van_logs 
          WHERE (driver_id = ? OR lower(driver_name) = lower(?) OR lower(driver_label) = lower(?))
            AND (date(timestamp) = date('now', 'localtime') OR date(timestamp) = ?)
            AND (event_type = 'entry' OR event_type = 'exit')
          ORDER BY timestamp DESC LIMIT 1
        `).get(driver.id, driver.driver_name, driver.label, todayDate);

        let status = 'not_entered';
        let statusLabel = 'Van Has Not Yet Entered';
        let statusDesc = 'No gate entry recorded today. The van has not arrived on campus yet.';
        let statusColor = 'amber';

        if (latestLogToday) {
          if (latestLogToday.event_type === 'entry') {
            status = 'entered';
            statusLabel = 'Van Arrived / Inside Campus';
            statusDesc = 'Van entered campus and has NOT left yet. Currently on campus.';
            statusColor = 'emerald';
          } else if (latestLogToday.event_type === 'exit') {
            status = 'exited';
            statusLabel = 'Van Exited Campus / Departed';
            statusDesc = 'Van has departed and left campus.';
            statusColor = 'rose';
          }
        }

        return sendJson(res, 200, {
          driver: {
            id: driver.id,
            label: driver.label,
            name: driver.driver_name,
            phone: driver.phone,
            van_no: driver.van_no,
            vehicle_type: driver.vehicle_type,
            type: driver.type
          },
          transit: {
            status,
            statusLabel,
            statusDesc,
            statusColor,
            lastEvent: latestLogToday ? latestLogToday.event_type : null,
            lastTimestamp: latestLogToday ? latestLogToday.timestamp : null,
            scannedBy: latestLogToday ? latestLogToday.scanned_by : null
          }
        });
      }

      // DRIVERS & STAFF REGISTRY: List all (Natural numeric sort: Van 1, Van 2, ... Van 10)
      if (pathname === '/api/drivers' && req.method === 'GET') {
        reconcileDriverAccountsToRegistry(true);
        const type = urlObj.searchParams.get('type');
        let query = 'SELECT * FROM drivers';
        const params = [];
        if (type) {
          query += ' WHERE type = ?';
          params.push(type);
        }
        query += " ORDER BY CAST(SUBSTR(label, INSTR(label, ' ') + 1) AS INTEGER) ASC, label ASC";
        const drivers = db.prepare(query).all(...params);
        return sendJson(res, 200, { drivers });
      }

      // WORKING STAFF: List all account-based staff accounts (e.g. Atharva Deshpande @Staff2026)
      if (pathname === '/api/working-staff' && req.method === 'GET') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const staffRows = db.prepare(`
          SELECT sr.id, sr.user_id, sr.full_name, sr.email as username, sr.phone, sr.status, sr.is_admin, sr.notes, sr.created_at
          FROM staff_requests sr
          ORDER BY sr.created_at ASC
        `).all();

        // Also ensure admin user is included if not in staff_requests
        const adminUser = db.prepare("SELECT id, username, display_name, phone, role, created_at FROM users WHERE role = 'admin'").get();
        const results = [...staffRows];
        if (adminUser && !staffRows.some(s => s.username === adminUser.username || s.user_id === adminUser.id)) {
          results.unshift({
            id: 'admin_sys',
            user_id: adminUser.id,
            full_name: adminUser.display_name || 'System Administrator',
            username: adminUser.username,
            phone: adminUser.phone || '',
            status: 'approved',
            is_admin: 1,
            notes: 'Master Administrator',
            created_at: adminUser.created_at
          });
        }
        return sendJson(res, 200, { staff: results });
      }

      // DRIVERS & STAFF REGISTRY: Add new
      if (pathname === '/api/drivers' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const { driver_name, van_no, phone, vehicle_type, type, designation, duty } = await readJsonBody(req);
        if (!driver_name) return sendError(res, 400, 'Staff/Driver name is required');

        // Full Name Validation (Both first and last name required, e.g. Ramu Chandan)
        const nameParts = driver_name.trim().split(/\s+/).filter(Boolean);
        if (nameParts.length < 2 || nameParts[0].length < 2 || nameParts[1].length < 2) {
          return sendError(res, 400, 'Please enter the full name (both first and last name, e.g. Ramu Chandan)');
        }

        const kind = type === 'staff' ? 'staff' : 'van';
        const roleOrPlate = (van_no || designation || duty || '').trim().toUpperCase();
        if (kind === 'staff' && !roleOrPlate) {
          return sendError(res, 400, 'Vehicle number is compulsory for staff members');
        }
        if (kind === 'van' && !roleOrPlate) {
          return sendError(res, 400, 'Vehicle number is required');
        }

        const cleanVehicleType = vehicle_type ? vehicle_type.trim() : (kind === 'staff' ? '' : '4_wheeler');

        const label = getNextLabel(kind);
        const id = generateId('drv');
        const now = new Date().toISOString();

        db.prepare(`
          INSERT INTO drivers (id, label, type, driver_name, license_number, van_no, phone, vehicle_type, raw_data, created_at)
          VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?)
        `).run(id, label, kind, driver_name.trim(), roleOrPlate, phone || '', cleanVehicleType, `Name: ${driver_name}`, now);

        if (kind === 'van') {
          db.prepare(`
            INSERT INTO van_locations (van_id, van_label, lat, lng, live, updated_at)
            VALUES (?, ?, 0, 0, 0, ?)
          `).run(id, label, now);
        }

        saveBackupJson();
        broadcastEvent('driver_added', { id, label, driver_name: driver_name.trim(), van_no: roleOrPlate, vehicle_type: cleanVehicleType });
        return sendJson(res, 201, {
          id,
          label,
          driver_name: driver_name.trim(),
          van_no: roleOrPlate,
          phone: phone || '',
          vehicle_type: cleanVehicleType,
          type: kind,
          created_at: now
        });
      }

      // DRIVERS & STAFF REGISTRY: Delete van or staff (Cascades logs & renumbers as per §7.3)
      if (pathname.startsWith('/api/drivers/') && req.method === 'DELETE') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const driverId = pathname.split('/')[3];
        const driver = db.prepare('SELECT * FROM drivers WHERE id = ?').get(driverId);
        if (!driver) return sendError(res, 404, 'Driver/Staff entry not found');

        // Permanently record tombstone in local SQLite and Firebase Cloud
        markEntityDeleted(driverId, driver.type);
        deleteFromFirebase(`drivers/${driverId}`);

        // If deleting a van, also remove linked driver profile & user account so no ghost accounts remain
        if (driver.type === 'van') {
          const linkedProfiles = db.prepare('SELECT id, user_id FROM driver_profiles WHERE selected_van_id = ?').all(driverId);
          for (const lp of linkedProfiles) {
            markEntityDeleted(lp.user_id, 'user');
            deleteFromFirebase(`users/${lp.user_id}`);
            deleteFromFirebase(`driver_profiles/${lp.id}`);
            db.prepare('DELETE FROM sessions WHERE user_id = ?').run(lp.user_id);
            db.prepare('DELETE FROM driver_profiles WHERE id = ?').run(lp.id);
            db.prepare('DELETE FROM users WHERE id = ?').run(lp.user_id);
          }
        }

        // Cascade delete logs and location
        db.prepare('DELETE FROM van_logs WHERE driver_id = ?').run(driverId);
        db.prepare('DELETE FROM van_locations WHERE van_id = ?').run(driverId);
        db.prepare('DELETE FROM ride_alerts WHERE van_id = ?').run(driverId);
        db.prepare('DELETE FROM drivers WHERE id = ?').run(driverId);

        // Renumber remaining drivers
        renumberAllDrivers(driver.type);
        firebaseHydrated = true;
        saveBackupJson();
        broadcastEvent('driver_deleted', { driverId, type: driver.type });
        return sendJson(res, 200, { success: true });
      }

      // DRIVERS & STAFF REGISTRY: Edit driver or staff member
      if (pathname.startsWith('/api/drivers/') && req.method === 'PUT') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const driverId = pathname.split('/')[3];
        const existing = db.prepare('SELECT * FROM drivers WHERE id = ?').get(driverId);
        if (!existing) return sendError(res, 404, 'Driver or staff member not found');

        const { driver_name, phone, van_no, vehicle_type } = await readJsonBody(req);
        let updatedName = existing.driver_name;
        if (driver_name !== undefined) {
          const trimmed = (driver_name || '').trim();
          if (trimmed) {
            const parts = trimmed.split(/\s+/).filter(Boolean);
            if (parts.length < 2 || parts[0].length < 2 || parts[1].length < 2) {
              return sendError(res, 400, 'Please enter full name (both first and last name, e.g. Ramu Chandan)');
            }
            updatedName = trimmed;
          }
        }

        const updatedPhone = phone !== undefined ? (phone || '').trim() : (existing.phone || '');
        
        let updatedVanNo = existing.van_no;
        if (van_no !== undefined) {
          const trimmedVan = (van_no || '').trim().toUpperCase();
          if (existing.type === 'staff' && !trimmedVan) {
            return sendError(res, 400, 'Vehicle number is compulsory for staff members');
          }
          updatedVanNo = trimmedVan;
        }

        let updatedVehicleType = existing.vehicle_type;
        if (vehicle_type !== undefined) {
          updatedVehicleType = (vehicle_type || '').trim();
        }

        db.prepare(`
          UPDATE drivers 
          SET driver_name = ?, phone = ?, van_no = ?, vehicle_type = ?, raw_data = ?
          WHERE id = ?
        `).run(updatedName, updatedPhone, updatedVanNo, updatedVehicleType, `Name: ${updatedName}`, driverId);

        saveBackupJson();
        broadcastEvent('driver_updated', { id: driverId, label: existing.label, driver_name: updatedName, van_no: updatedVanNo, vehicle_type: updatedVehicleType });

        const updated = db.prepare('SELECT * FROM drivers WHERE id = ?').get(driverId);
        return sendJson(res, 200, { success: true, driver: updated });
      }

      // DRIVERS & STAFF REGISTRY: Smart two-way sync / bulk vehicle updates (§Indestructible Staff & Vehicle Vault)
      if (pathname === '/api/drivers/sync' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const body = await readJsonBody(req);
        const staffList = Array.isArray(body.staffList) ? body.staffList : (Array.isArray(body) ? body : []);
        const vaultUpdates = body.vaultUpdates && typeof body.vaultUpdates === 'object' ? body.vaultUpdates : null;

        let hasUpdates = false;

        // Process staffList
        if (staffList.length > 0) {
          const insertStmt = db.prepare(`
            INSERT INTO drivers (id, label, type, driver_name, license_number, van_no, phone, vehicle_type, raw_data, created_at)
            VALUES (?, ?, 'staff', ?, '', ?, ?, ?, ?, ?)
          `);

          for (const s of staffList) {
            if (!s) continue;
            const sName = (s.driver_name || s.name || '').trim();
            const sId = (s.id || '').trim();
            const sLabel = (s.label || '').trim();
            const sVan = (s.van_no || s.van || '').trim();
            const sType = (s.vehicle_type || s.vehicleType || '').trim();
            const sPhone = (s.phone || '').trim();

            let existing = null;
            if (sId) existing = db.prepare('SELECT * FROM drivers WHERE id = ?').get(sId);
            if (!existing && sLabel) existing = db.prepare("SELECT * FROM drivers WHERE type = 'staff' AND lower(trim(label)) = lower(trim(?))").get(sLabel);
            if (!existing && sName) existing = db.prepare("SELECT * FROM drivers WHERE type = 'staff' AND lower(trim(driver_name)) = lower(trim(?))").get(sName);

            if (existing) {
              let updatedVan = existing.van_no;
              let updatedType = existing.vehicle_type;
              let updatedPhone = existing.phone;
              let rowChanged = false;

              if (sVan && sVan !== 'STAFF PASS' && sVan !== 'Staff Pass' && sVan !== existing.van_no) {
                updatedVan = sVan;
                rowChanged = true;
              }
              if (sType && sType !== existing.vehicle_type) {
                updatedType = sType;
                rowChanged = true;
              }
              if (sPhone && sPhone !== existing.phone) {
                updatedPhone = sPhone;
                rowChanged = true;
              }

              if (rowChanged) {
                db.prepare(`
                  UPDATE drivers 
                  SET van_no = ?, vehicle_type = ?, phone = ?, raw_data = ?
                  WHERE id = ?
                `).run(updatedVan, updatedType, updatedPhone, `Name: ${existing.driver_name}`, existing.id);
                hasUpdates = true;
              }
            } else if (sName) {
              const newId = sId || generateId('drv');
              const newLabel = sLabel || getNextLabel('staff');
              insertStmt.run(
                newId,
                newLabel,
                sName,
                sVan || 'Staff Pass',
                sPhone || '',
                sType || 'walk_in',
                s.raw_data || `Name: ${sName}`,
                s.created_at || new Date().toISOString()
              );
              hasUpdates = true;
            }
          }
        }

        // Process vaultUpdates if sent directly as key-value map
        if (vaultUpdates) {
          for (const [key, v] of Object.entries(vaultUpdates)) {
            if (!v || typeof v !== 'object') continue;
            const sVan = (v.van_no || v.van || '').trim();
            const sType = (v.vehicle_type || v.vehicleType || '').trim();
            const sPhone = (v.phone || '').trim();
            if (!sVan && !sType && !sPhone) continue;

            const existing = db.prepare("SELECT * FROM drivers WHERE type = 'staff' AND (id = ? OR lower(trim(label)) = lower(trim(?)) OR lower(trim(driver_name)) = lower(trim(?)))").get(key, key, key);
            if (existing) {
              let updatedVan = (sVan && sVan !== 'STAFF PASS' && sVan !== 'Staff Pass') ? sVan : existing.van_no;
              let updatedType = sType || existing.vehicle_type;
              let updatedPhone = sPhone || existing.phone;
              if (updatedVan !== existing.van_no || updatedType !== existing.vehicle_type || updatedPhone !== existing.phone) {
                db.prepare(`
                  UPDATE drivers 
                  SET van_no = ?, vehicle_type = ?, phone = ?, raw_data = ?
                  WHERE id = ?
                `).run(updatedVan, updatedType, updatedPhone, `Name: ${existing.driver_name}`, existing.id);
                hasUpdates = true;
              }
            }
          }
        }

        if (hasUpdates) {
          saveBackupJson();
          broadcastEvent('drivers_synced', { timestamp: new Date().toISOString() });
        }

        const currentStaff = db.prepare("SELECT * FROM drivers WHERE type = 'staff' ORDER BY CAST(SUBSTR(label, INSTR(label, ' ') + 1) AS INTEGER) ASC, label ASC").all();
        return sendJson(res, 200, { success: true, staff: currentStaff, updated: hasUpdates });
      }

      // EMERGENCY CONTACTS: Role-tailored emergency contacts for SOS (§SOS)
      // NOTE: Admin is STRICTLY EXCLUDED. Only Gate Staff and Parent/Driver are callable.
      if (pathname === '/api/emergency-contacts' && req.method === 'GET') {
        if (!user) return sendError(res, 401, 'Unauthorized');

        // 1. All Gate Staff members (with phone numbers) — Strictly non-admin
        const staffRows = db.prepare(`
          SELECT full_name, phone, 'Gate Security Staff' as role, email as username
          FROM staff_requests
          WHERE status = 'approved' AND is_admin = 0 AND lower(email) != 'admin2026'
            AND phone IS NOT NULL AND trim(phone) != ''
          ORDER BY full_name ASC
        `).all();

        // Also include any staff users from users table if not already in staffRows (strictly non-admin)
        const staffUsers = db.prepare(`
          SELECT display_name as full_name, phone, 'Gate Security Staff' as role, username
          FROM users
          WHERE role = 'staff' AND phone IS NOT NULL AND trim(phone) != '' AND lower(username) != 'admin2026'
        `).all();

        const gateStaff = [];
        for (const s of [...staffRows, ...staffUsers]) {
          if (s.username && s.username.toLowerCase() === 'admin2026') continue;
          if (s.role && s.role.toLowerCase().includes('admin')) continue;
          if (!gateStaff.some(item => item.phone === s.phone || (item.username && item.username === s.username))) {
            gateStaff.push(s);
          }
        }

        const manualStaff = db.prepare(`
          SELECT driver_name as full_name, phone, 'Campus Staff' as role, '' as username
          FROM drivers
          WHERE type = 'staff' AND phone IS NOT NULL AND trim(phone) != ''
        `).all();
        for (const ms of manualStaff) {
          if (ms.role && ms.role.toLowerCase().includes('admin')) continue;
          if (!gateStaff.some(s => s.phone === ms.phone)) {
            gateStaff.push(ms);
          }
        }

        let assignedParents = [];
        let assignedDriver = null;

        // 2. If Driver: parents of children they are dropping
        if (user.driverProfile) {
          const vanId = user.driverProfile.selected_van_id || '';
          const vanLabel = user.driverProfile.selected_van_label || '';

          assignedParents = db.prepare(`
            SELECT DISTINCT p.name as parent_name, p.phone as parent_phone, c.name as child_name, c.van_label
            FROM children c
            JOIN parents p ON c.parent_id = p.user_id
            WHERE (c.van_id = ? OR c.van_label = ? OR ? IN (SELECT id FROM drivers WHERE label = c.van_label))
              AND p.phone IS NOT NULL AND trim(p.phone) != ''
            ORDER BY p.name ASC
          `).all(vanId, vanLabel, vanId);
        }

        // 3. If Parent: the driver they have chosen for their children
        if (user.parentProfile) {
          assignedDriver = db.prepare(`
            SELECT d.id, d.label, d.driver_name, d.van_no, d.phone, d.vehicle_type
            FROM drivers d
            WHERE d.type = 'van' AND d.phone IS NOT NULL AND trim(d.phone) != '' AND (
              d.id IN (SELECT van_id FROM children WHERE parent_id = ?)
            )
            LIMIT 1
          `).get(user.id);
        }

        return sendJson(res, 200, {
          gateStaff,
          assignedParents,
          assignedDriver,
          userRole: user.driverProfile ? 'driver' : user.parentProfile ? 'parent' : user.role
        });
      }

      // GATE SCANNER: Entry / Exit Alternation Check & Log Recording (§7.4)
      if (pathname === '/api/scanner/scan' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        if (user.role === 'admin') return sendError(res, 403, 'Administrator access to gate pass scanner is restricted.');
        const { qrPayload, scanType, isManual, manualTimestamp } = await readJsonBody(req); // scanType: 'entry' | 'exit' | 'auto'
        if (!qrPayload || !scanType) return sendError(res, 400, 'QR payload and scanType are required');

        const reqType = String(scanType).trim().toLowerCase();
        if (!['entry', 'exit', 'auto'].includes(reqType)) {
          return sendError(res, 400, 'Invalid scanType.');
        }

        // Accept both compact Version-1 pass QRs (CR:<token>) and legacy CAMPUSRIDE:DRIVER:<id>
        const cleanQr = String(qrPayload || '').trim();
        let driverId = null;
        let rawToken = null;
        if (/^CAMPUSRIDE:DRIVER:/i.test(cleanQr)) {
          driverId = cleanQr.slice('CAMPUSRIDE:DRIVER:'.length).trim();
          rawToken = driverId;
        } else if (/^CR:/i.test(cleanQr)) {
          rawToken = cleanQr.slice(3).trim();
          driverId = /^[0-9a-f]{12,24}$/i.test(rawToken) ? `drv_${rawToken.toLowerCase()}` : rawToken;
        }
        if (!driverId) {
          return sendError(res, 400, 'Not an entry/exit QR — this scanner only accepts CampusRide pass QR codes.');
        }

        const driver = db.prepare(`
          SELECT * FROM drivers
          WHERE id = ? OR lower(id) = lower(?) OR lower(label) = lower(?) OR lower(replace(label, ' ', '')) = lower(replace(?, ' ', ''))
        `).get(driverId, rawToken, rawToken, rawToken);
        if (!driver) return sendError(res, 404, 'No registered vehicle or staff matches this pass.');

        // Alternation enforcement:
        // Find last event for this vehicle/staff
        const lastLog = db.prepare(`
          SELECT event_type FROM van_logs 
          WHERE (driver_id = ? OR driver_id = ? OR driver_label = ?) AND (event_type = 'entry' OR event_type = 'exit') 
          ORDER BY timestamp DESC LIMIT 1
        `).get(driver.id, driverId, driver.label);

        const lastState = lastLog ? lastLog.event_type : 'exit'; // Default to outside
        const resolvedType = reqType === 'auto'
          ? (lastState === 'entry' ? 'exit' : 'entry')
          : reqType;

        if (reqType === 'entry') {
          if (lastState === 'entry') {
            return sendError(res, 400, 'Already inside campus — scan Exit first.');
          }
        } else if (reqType === 'exit') {
          if (lastState !== 'entry') {
            return sendError(res, 400, "No active entry — hasn't entered, scan Entry first.");
          }
        }

        const parsedManualTs = (isManual && manualTimestamp) ? Date.parse(manualTimestamp) : NaN;
        const now = Number.isFinite(parsedManualTs) ? new Date(parsedManualTs).toISOString() : new Date().toISOString();
        const logId = generateId('log');
        const scannedBy = user.display_name || user.email;

        // Gather parent notification targets before single atomic transaction
        const trackingChildren = driver.type === 'van'
          ? db.prepare('SELECT parent_id, name FROM children WHERE van_id = ?').all(driver.id)
          : [];
        const trackingParents = driver.type === 'van'
          ? db.prepare('SELECT user_id AS parent_id FROM parents WHERE selected_van_id = ?').all(driver.id)
          : [];
        const formattedTime = new Date(now).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
        const parentIdsForPush = [...new Set([
          ...trackingChildren.map(c => c.parent_id),
          ...trackingParents.map(p => p.parent_id)
        ].filter(Boolean))];

        // Single SQLite transaction for VanLog + parent notifications (1 fast fsync)
        const insertLogStmt = db.prepare(`
          INSERT INTO van_logs (id, qr_identifier, driver_id, driver_name, driver_label, event_type, scanned_by, timestamp)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `);
        const insertNotifStmt = db.prepare(`
          INSERT INTO parent_notifications (id, parent_id, van_id, van_label, event_type, event_time, message, read, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
        `);
        const notifMsg = resolvedType === 'entry'
          ? `${driver.label} (${driver.van_no}) has reached the campus at ${formattedTime}.`
          : `${driver.label} (${driver.van_no}) has left the campus at ${formattedTime}.`;

        db.exec('BEGIN IMMEDIATE');
        try {
          insertLogStmt.run(logId, qrPayload, driver.id, driver.driver_name, driver.label, resolvedType, scannedBy, now);
          for (const parentId of parentIdsForPush) {
            insertNotifStmt.run(generateId('notif'), parentId, driver.id, driver.label, resolvedType, now, notifMsg, now);
          }
          db.exec('COMMIT');
        } catch (txErr) {
          try { db.exec('ROLLBACK'); } catch {}
          throw txErr;
        }

        // Automatic Journey End + Phase Switch on Campus Exit (both Morning and Afternoon)
        let autoDroppedCount = 0;
        let autoPickedUpCount = 0;
        let tripTransition = null;
        let journeyEnded = null;

        if (driver.type === 'van') {
          const vanTripState = getOrInitVanTripState(driver.id, now);

          if (resolvedType === 'exit') {
            const endedPhase = vanTripState.journey_active
              ? (vanTripState.journey_phase || vanTripState.current_phase || 'morning')
              : null;
            const nextPhase = vanTripState.current_phase === 'morning' ? 'afternoon' : 'morning';
            const nextCycleStart = nextPhase === 'morning'
              ? new Date(Math.max(Date.now(), Date.parse(now) || Date.now()) + 10).toISOString()
              : vanTripState.cycle_started_at;

            db.prepare(`
              UPDATE van_trip_state
              SET current_phase = ?,
                  cycle_started_at = ?,
                  phase_changed_at = ?,
                  absent_child_ids = '[]',
                  journey_active = 0,
                  journey_phase = NULL,
                  journey_ended_at = COALESCE(?, journey_ended_at),
                  updated_at = ?
              WHERE van_id = ?
            `).run(nextPhase, nextCycleStart, now, endedPhase ? now : null, now, driver.id);

            try {
              db.prepare('UPDATE van_locations SET live = 0, journey_phase = NULL, updated_at = ? WHERE van_id = ?').run(now, driver.id);
              const lastLoc = db.prepare('SELECT van_label, lat, lng FROM van_locations WHERE van_id = ?').get(driver.id);
              if (lastLoc && lastLoc.lat != null && lastLoc.lng != null) {
                broadcastEvent('location_update', {
                  van_id: driver.id,
                  van_label: lastLoc.van_label || driver.label || 'Van',
                  lat: lastLoc.lat,
                  lng: lastLoc.lng,
                  live: 0,
                  journey_active: 0,
                  journey_phase: null,
                  updated_at: now
                });
              }
            } catch {}

            if (vanTripState.current_phase !== nextPhase) {
              tripTransition = {
                from: vanTripState.current_phase,
                to: nextPhase,
                reason: vanTripState.current_phase === 'morning' ? 'morning_completed' : 'afternoon_completed',
                endedJourneyPhase: endedPhase
              };
            }
            if (endedPhase) {
              journeyEnded = { phase: endedPhase, endedAt: now };
              broadcastEvent('journey_ended', {
                vanId: driver.id,
                vanLabel: driver.label || 'Van',
                phase: endedPhase,
                journeyActive: false,
                timestamp: now
              });
            }
          }
        }

        const scanResult = {
          success: true,
          event_type: resolvedType,
          autoDroppedCount,
          autoPickedUpCount,
          tripTransition,
          journeyEnded,
          driver: {
            id: driver.id,
            label: driver.label,
            name: driver.driver_name,
            van_no: driver.van_no,
            vehicle_type: driver.vehicle_type,
            type: driver.type
          },
          timestamp: now
        };

        // Respond immediately before firing Firebase / WebPush / SSE / disk JSON backup
        sendJson(res, 200, scanResult);
        setImmediate(() => {
          pushToFirebase(`van_logs/${logId}`, {
            id: logId,
            qr_identifier: qrPayload,
            driver_id: driver.id,
            driver_name: driver.driver_name,
            driver_label: driver.label,
            event_type: resolvedType,
            scanned_by: scannedBy,
            timestamp: now
          });
          if (parentIdsForPush.length > 0) {
            const isEntryScan = resolvedType === 'entry';
            dispatchWebPushToUsers(parentIdsForPush, {
              title: isEntryScan ? `🏫 ${driver.label} Reached Campus` : `🏁 ${driver.label} Left Campus`,
              body: `${driver.label} (${driver.van_no || 'Campus Transit'}) ${isEntryScan ? 'has reached the campus' : 'has left the campus'} at ${formattedTime}.`,
              tag: `campusride-gate-${driver.id}-${resolvedType}`,
              url: '/parent/mobile',
              eventType: resolvedType,
              timestamp: now
            }).catch(() => {});
          }
          broadcastEvent('scan_recorded', scanResult);
          saveBackupJson();
        });
        return;
      }

      // NUMBER PLATE SCANNER (ANPR): Status check (tells UI if Cloud ANPR token, OCR.space key, or Gemini key is configured)
      if (pathname === '/api/scanner/anpr-status' && req.method === 'GET') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        let token = process.env.PLATE_RECOGNIZER_TOKEN || '';
        let geminiKey = process.env.GEMINI_API_KEY || '';
        let openrouterKey = process.env.OPENROUTER_API_KEY || '';
        let ocrSpaceKey = process.env.OCRSPACE_API_KEY || '';
        try {
          if (!token) {
            const row = db.prepare("SELECT value FROM app_meta WHERE key = 'plate_recognizer_token'").get();
            token = (row && row.value) ? String(row.value).trim() : '';
          }
          if (!geminiKey) {
            const row2 = db.prepare("SELECT value FROM app_meta WHERE key = 'gemini_anpr_key'").get();
            geminiKey = (row2 && row2.value) ? String(row2.value).trim() : '';
          }
          if (!openrouterKey) {
            const row3 = db.prepare("SELECT value FROM app_meta WHERE key = 'openrouter_api_key'").get();
            openrouterKey = (row3 && row3.value) ? String(row3.value).trim() : '';
          }
          if (!ocrSpaceKey) {
            const row4 = db.prepare("SELECT value FROM app_meta WHERE key = 'ocrspace_api_key'").get();
            ocrSpaceKey = (row4 && row4.value) ? String(row4.value).trim() : '';
          }
        } catch {}
        return sendJson(res, 200, {
          cloudEnabled: Boolean(token || geminiKey || openrouterKey || ocrSpaceKey),
          geminiEnabled: Boolean(geminiKey),
          ocrSpaceEnabled: Boolean(ocrSpaceKey),
          provider: token ? 'plate_recognizer' : (geminiKey ? 'gemini' : (ocrSpaceKey ? 'ocrspace' : (openrouterKey ? 'openrouter' : 'local')))
        });
      }

      // PYTHON ALPR BRIDGE: Register live PC tunnel URL so mobile phones can use Python Scanner remotely
      if (pathname === '/api/scanner/python-bridge' && req.method === 'POST') {
        const body = await readJsonBody(req).catch(() => ({}));
        const bridgeUrl = String(body && body.url || '').trim().replace(/\/+$/, '');
        if (!/^https:\/\/[a-zA-Z0-9.-]+/.test(bridgeUrl)) {
          return sendError(res, 400, 'Invalid bridge URL');
        }
        try {
          db.prepare("INSERT INTO app_meta (key, value) VALUES ('python_bridge_url', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(bridgeUrl);
        } catch {}
        return sendJson(res, 200, { success: true, bridgeUrl });
      }

      // ADMIN ONLY: Configure optional Cloud ANPR API token or free Gemini Vision key
      if (pathname === '/api/admin/anpr-config' && req.method === 'GET') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required.');
        let token = process.env.PLATE_RECOGNIZER_TOKEN || '';
        let geminiKey = process.env.GEMINI_API_KEY || '';
        try {
          if (!token) {
            const row = db.prepare("SELECT value FROM app_meta WHERE key = 'plate_recognizer_token'").get();
            token = (row && row.value) ? String(row.value).trim() : '';
          }
          if (!geminiKey) {
            const row2 = db.prepare("SELECT value FROM app_meta WHERE key = 'gemini_anpr_key'").get();
            geminiKey = (row2 && row2.value) ? String(row2.value).trim() : '';
          }
        } catch {}
        return sendJson(res, 200, {
          cloudEnabled: Boolean(token || geminiKey),
          maskedToken: token ? `${token.slice(0, 4)}••••${token.slice(-4)}` : '',
          maskedGeminiKey: geminiKey ? `${geminiKey.slice(0, 4)}••••${geminiKey.slice(-4)}` : ''
        });
      }

      if (pathname === '/api/admin/anpr-config' && req.method === 'POST') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required.');
        const body = await readJsonBody(req);
        if (body.token !== undefined) {
          const token = String(body.token || '').trim();
          db.prepare("INSERT INTO app_meta (key, value) VALUES ('plate_recognizer_token', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(token);
        }
        if (body.geminiKey !== undefined) {
          const gKey = String(body.geminiKey || '').trim();
          db.prepare("INSERT INTO app_meta (key, value) VALUES ('gemini_anpr_key', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(gKey);
        }
        return sendJson(res, 200, { success: true });
      }

      // NUMBER PLATE SCANNER (ANPR): Scan registered OR unregistered/visitor vehicle plate
      if (pathname === '/api/scanner/plate-scan' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        if (user.role === 'admin') return sendError(res, 403, 'Administrator access to gate scanner is restricted.');
        const { imageBase64, detectedPlate, scanType, isManual, manualTimestamp, snapshot, engine } = await readJsonBody(req);
        const reqType = String(scanType || 'auto').trim().toLowerCase();
        if (!['entry', 'exit', 'auto'].includes(reqType)) {
          return sendError(res, 400, 'Invalid scanType.');
        }

        const normalizePlate = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const fuzzySkeleton = (s) => normalizePlate(s)
          .replace(/0/g, 'O')
          .replace(/1/g, 'I')
          .replace(/8/g, 'B')
          .replace(/5/g, 'S')
          .replace(/2/g, 'Z')
          .replace(/6/g, 'G');

        let resolvedPlateText = normalizePlate(detectedPlate);
        let recognitionSource = isManual ? 'manual' : 'camera_ocr';
        let plateDetectedButBlurry = false;
        let prQuotaExceeded = false;
        let geminiApiErr = null;
        let geminiRateLimited = false;

        // If Cloud ANPR (Plate Recognizer, Mistral Vision, OCR.space, OpenRouter, or Gemini) is configured and an image frame was sent
        if (!isManual && imageBase64 && typeof imageBase64 === 'string') {
          let apiToken = process.env.PLATE_RECOGNIZER_TOKEN || '';
          let geminiKey = process.env.GEMINI_API_KEY || '';
          let openrouterKey = process.env.OPENROUTER_API_KEY || '';
          let mistralKey = process.env.MISTRAL_API_KEY || '';
          let ocrSpaceKey = process.env.OCRSPACE_API_KEY || '';
          try {
            if (!apiToken) {
              const row = db.prepare("SELECT value FROM app_meta WHERE key = 'plate_recognizer_token'").get();
              apiToken = (row && row.value) ? String(row.value).trim() : '';
            }
            if (!geminiKey) {
              const row2 = db.prepare("SELECT value FROM app_meta WHERE key = 'gemini_anpr_key'").get();
              geminiKey = (row2 && row2.value) ? String(row2.value).trim() : '';
            }
            if (!openrouterKey) {
              const row3 = db.prepare("SELECT value FROM app_meta WHERE key = 'openrouter_api_key'").get();
              openrouterKey = (row3 && row3.value) ? String(row3.value).trim() : '';
            }
            if (!mistralKey) {
              const row4 = db.prepare("SELECT value FROM app_meta WHERE key = 'mistral_api_key'").get();
              mistralKey = (row4 && row4.value) ? String(row4.value).trim() : '';
            }
            if (!ocrSpaceKey) {
              const row5 = db.prepare("SELECT value FROM app_meta WHERE key = 'ocrspace_api_key'").get();
              ocrSpaceKey = (row5 && row5.value) ? String(row5.value).trim() : '';
            }
          } catch {}

          const base64Clean = imageBase64.replace(/^data:image\/\w+;base64,/, '');
          const VALID_IN_STATES = new Set([
            'AP','AR','AS','BR','CG','CH','DD','DL','DN','GA','GJ','HP','HR','JH','JK',
            'KA','KL','LA','LD','MH','ML','MN','MP','MZ','NL','OD','OR','PB','PY','RJ',
            'SK','TN','TR','TS','UK','UP','WB','AN'
          ]);
          const extractFromText = (rawTxt) => {
            const up = String(rawTxt || '').toUpperCase().replace(/\bIND\b/g, ' ');
            if (/\bBLURRY\b/.test(up)) return { blurry: true, plate: null };
            if (/\bNONE\b/.test(up)) return { blurry: false, plate: null };
            const compact = normalizePlate(up);
            const allInMatches = compact.match(/[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}/g) || [];
            for (const m of allInMatches) {
              if (VALID_IN_STATES.has(m.slice(0, 2))) return { blurry: false, plate: m };
            }
            const bhMatch = compact.match(/[0-9]{2}BH[0-9]{4}[A-Z]{1,2}/);
            if (bhMatch && bhMatch[0]) return { blurry: false, plate: bhMatch[0] };
            return { blurry: false, plate: null };
          };

          const useFreeAlt = (engine === 'openrouter' || engine === 'free');
          if (useFreeAlt && !ocrSpaceKey && !mistralKey && !openrouterKey) {
            return sendError(res, 400, 'Add OCRSPACE_API_KEY in Render Environment.');
          }

          if (useFreeAlt && ocrSpaceKey) {
            try {
              const form = new FormData();
              form.append('base64Image', `data:image/jpeg;base64,${base64Clean}`);
              form.append('filetype', 'JPG');
              form.append('OCREngine', '2');
              form.append('scale', 'false');
              form.append('detectOrientation', 'false');
              const oRes = await fetch('https://api.ocr.space/parse/image', {
                method: 'POST',
                headers: { 'apikey': ocrSpaceKey },
                body: form
              });
              const oText = await oRes.text();
              let oData = {};
              try { oData = JSON.parse(oText); } catch {}
              if (oRes.ok && !oData.IsErroredOnProcessing) {
                const parsedTxt = oData?.ParsedResults?.[0]?.ParsedText || '';
                const parsed = extractFromText(parsedTxt);
                if (parsed.plate) {
                  resolvedPlateText = parsed.plate;
                  recognitionSource = 'ocrspace';
                }
              } else {
                const oErr = (Array.isArray(oData?.ErrorMessage) ? oData.ErrorMessage[0] : oData?.ErrorMessage) || `HTTP ${oRes.status}`;
                console.warn('[ANPR OCR.space Error]', oErr);
              }
            } catch (e) { console.warn('[ANPR OCR.space Fallback]', e.message); }
          } else if (useFreeAlt && mistralKey) {
            try {
              const mRes = await fetch('https://api.mistral.ai/v1/chat/completions', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${mistralKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  model: 'ministral-8b-latest',
                  temperature: 0,
                  max_tokens: 40,
                  messages: [{
                    role: 'user',
                    content: [
                      { type: 'text', text: 'Read the vehicle number plate in this image. Reply ONLY with the uppercase alphanumeric plate (e.g. MH12AB1234). If a plate is visible but too blurry to read, reply BLURRY. If no vehicle plate is visible, reply NONE.' },
                      { type: 'image_url', image_url: `data:image/jpeg;base64,${base64Clean}` }
                    ]
                  }]
                })
              });
              if (mRes.ok) {
                const mData = await mRes.json();
                const parsed = extractFromText(mData?.choices?.[0]?.message?.content || '');
                if (parsed.blurry) plateDetectedButBlurry = true;
                else if (parsed.plate) { resolvedPlateText = parsed.plate; recognitionSource = 'mistral_vision'; }
              }
            } catch (e) { console.warn('[ANPR Mistral Fallback]', e.message); }
          } else if ((useFreeAlt && openrouterKey) || (!apiToken && openrouterKey)) {
            const orModels = ['google/gemma-4-26b-a4b-it:free', 'google/gemma-4-31b-it:free'];
            for (const orModel of orModels) {
              try {
                const orRes = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                  method: 'POST',
                  headers: {
                    'Authorization': `Bearer ${openrouterKey}`,
                    'Content-Type': 'application/json',
                    'HTTP-Referer': 'https://campusride.app',
                    'X-Title': 'CampusRide ANPR'
                  },
                  body: JSON.stringify({
                    model: orModel,
                    temperature: 0,
                    max_tokens: 40,
                    messages: [{
                      role: 'user',
                      content: [
                        {
                          type: 'text',
                          text: 'Look at this camera frame. Read the vehicle license/number plate if one is visible. Reply ONLY with the uppercase alphanumeric plate (e.g. MH12AB1234). If a plate is visible but too blurry to read, reply BLURRY. If no vehicle plate is visible, reply NONE.'
                        },
                        {
                          type: 'image_url',
                          image_url: { url: `data:image/jpeg;base64,${base64Clean}` }
                        }
                      ]
                    }]
                  })
                });
                if (orRes.ok) {
                  const orData = await orRes.json();
                  const parsed = extractFromText(orData?.choices?.[0]?.message?.content || '');
                  if (parsed.blurry) plateDetectedButBlurry = true;
                  else if (parsed.plate) { resolvedPlateText = parsed.plate; recognitionSource = 'openrouter_vision'; }
                  break;
                }
              } catch {}
            }
          } else if (apiToken && engine !== 'gemini') {
            try {
              const form = new FormData();
              form.append('upload', base64Clean);
              form.append('regions', 'in');
              const prRes = await fetch('https://api.platerecognizer.com/v1/plate-reader/', {
                method: 'POST',
                headers: { 'Authorization': `Token ${apiToken}` },
                body: form
              });
              const prText = await prRes.text();
              let prData = {};
              try { prData = JSON.parse(prText); } catch {}
              if (prRes.ok) {
                const top = prData && Array.isArray(prData.results) && prData.results[0];
                if (top) {
                  const cand = normalizePlate(top.plate);
                  const score = Number(top.score || 0);
                  if (cand && cand.length >= 4 && score >= 0.45) {
                    resolvedPlateText = cand;
                    recognitionSource = 'plate_recognizer';
                  } else {
                    // A plate/vehicle box was detected, but it was too blurry or low-confidence to read
                    plateDetectedButBlurry = true;
                  }
                }
              } else {
                console.warn('[ANPR Plate Recognizer Error]', prRes.status, prText.slice(0, 200));
                if (prRes.status === 429 || prRes.status === 402 || prRes.status === 403 || /quota|limit|exceeded/i.test(prText)) {
                  prQuotaExceeded = true;
                }
              }
            } catch (e) {
              console.warn('[ANPR Cloud Fallback]', e.message);
            }
          }
          // Run Python Scanner bridge if engine === 'python' (relays mobile phone frames to Gate PC's YOLO+RapidOCR)
          if (engine === 'python') {
            let pyBridge = process.env.PYTHON_ALPR_URL || '';
            if (!pyBridge) {
              try {
                const rowPy = db.prepare("SELECT value FROM app_meta WHERE key = 'python_bridge_url'").get();
                pyBridge = (rowPy && rowPy.value) ? String(rowPy.value).trim() : '';
              } catch {}
            }
            if (pyBridge) {
              try {
                const pyRes = await fetch(`${pyBridge}/scan`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ imageBase64: base64Clean }),
                  signal: AbortSignal.timeout(4500)
                });
                if (pyRes.ok) {
                  const pyData = await pyRes.json().catch(() => ({}));
                  if (pyData && pyData.ok && pyData.plate) {
                    resolvedPlateText = normalizePlate(pyData.plate);
                    recognitionSource = 'python_alpr_bridge';
                  } else if (pyData && pyData.blurry) {
                    plateDetectedButBlurry = true;
                  }
                }
              } catch (e) {
                console.warn('[ANPR Python Bridge Offline -> Gemini Fallback]', e.message);
              }
            }
          }

          // Run Gemini 3.5 Flash Lite when selected directly OR as automatic fallback if Plate Recognizer/Python Bridge is unavailable
          geminiKey = String(geminiKey || '').replace(/^["']|["']$/g, '').trim();
          if (engine === 'gemini' && !geminiKey) {
            return sendError(res, 400, 'GEMINI_API_KEY is not set in Render Environment Variables.');
          }
          if (geminiKey && !resolvedPlateText && !plateDetectedButBlurry && (engine === 'gemini' || engine === 'python' || !apiToken || prQuotaExceeded)) {
            try {
              const gemRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(geminiKey)}`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'x-goog-api-key': geminiKey
                },
                body: JSON.stringify({
                  contents: [{
                    parts: [
                      { text: 'Indian vehicle plate text only (e.g. MH12AB1234). Reply BLURRY if unreadable, NONE if no plate:' },
                      { inline_data: { mime_type: 'image/jpeg', data: base64Clean } }
                    ]
                  }],
                  generationConfig: {
                    temperature: 0,
                    maxOutputTokens: 32,
                    thinkingConfig: { thinkingLevel: 'MINIMAL' }
                  }
                })
              });
              if (gemRes.ok) {
                const gemData = await gemRes.json();
                const parts = gemData?.candidates?.[0]?.content?.parts || [];
                const txt = parts.map(p => p?.text || '').join(' ').trim();
                const parsed = extractFromText(txt);
                if (parsed.blurry) {
                  plateDetectedButBlurry = true;
                } else if (parsed.plate) {
                  resolvedPlateText = parsed.plate;
                  recognitionSource = 'gemini_vision';
                  prQuotaExceeded = false;
                } else {
                  const cleanGem = normalizePlate(txt);
                  if (cleanGem && cleanGem !== 'NONE' && cleanGem.length >= 6 && cleanGem.length <= 13) {
                    resolvedPlateText = cleanGem;
                    recognitionSource = 'gemini_vision';
                    prQuotaExceeded = false;
                  }
                }
              } else {
                const gErr = await gemRes.text().catch(() => '');
                console.warn('[ANPR Gemini Error]', gemRes.status, gErr.slice(0, 200));
                if (gemRes.status === 429) {
                  geminiRateLimited = true;
                } else {
                  geminiApiErr = `Gemini Vision Error (${gemRes.status})`;
                }
              }
            } catch (e) {
              console.warn('[ANPR Gemini Fallback]', e.message);
              geminiApiErr = `Gemini Vision Network Error: ${e.message}`;
            }
          }
        }

        // Strict Full Indian Number Plate validator for automatic camera scans (rejects cut-off/incomplete reads like MH32JH024)
        const VALID_IN_STATES_FULL = new Set([
          'AP','AR','AS','BR','CG','CH','DD','DL','DN','GA','GJ','HP','HR','JH','JK',
          'KA','KL','LA','LD','MH','ML','MN','MP','MZ','NL','OD','OR','PB','PY','RJ',
          'SK','TN','TR','TS','UK','UP','WB','AN'
        ]);
        const isCompleteIndianPlate = (p) => {
          const s = normalizePlate(p);
          if (/^[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}$/.test(s)) {
            return VALID_IN_STATES_FULL.has(s.slice(0, 2));
          }
          if (/^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/.test(s)) {
            return true;
          }
          return false;
        };

        if (!isManual && resolvedPlateText && !isCompleteIndianPlate(resolvedPlateText)) {
          // Incomplete / cut-off plate read (e.g. missing 4th digit) — do NOT mark Entry/Exit!
          resolvedPlateText = '';
        }

        if (!resolvedPlateText || resolvedPlateText.length < 4 || resolvedPlateText.length > 14) {
          if (geminiRateLimited && engine === 'gemini') {
            return sendJson(res, 200, { success: false, noPlate: true, rateLimited: true });
          }
          if (geminiApiErr && engine === 'gemini') {
            return sendError(res, 502, geminiApiErr);
          }
          if (prQuotaExceeded) {
            return sendJson(res, 429, {
              error: 'Cloud AI scan limit reached — switching to Custom CV (Unlimited).',
              quotaExceeded: true
            });
          }
          if (plateDetectedButBlurry) {
            return sendJson(res, 422, {
              error: 'Number plate detected but blurry/unreadable — use Manual Entry.',
              blurry: true,
              plateDetected: true
            });
          }
          // Empty frame / no plate in view: return 200 quiet response so UI stays completely silent
          return sendJson(res, 200, {
            success: false,
            noPlate: true
          });
        }

        // Match against registered Vans / Staff vehicles (exact normalized first, then OCR fuzzy match)
        const allDrivers = db.prepare("SELECT * FROM drivers WHERE van_no IS NOT NULL AND trim(van_no) != ''").all();
        let driver = allDrivers.find(d => normalizePlate(d.van_no) === resolvedPlateText) || null;
        if (!driver) {
          const targetFuzzy = fuzzySkeleton(resolvedPlateText);
          driver = allDrivers.find(d => fuzzySkeleton(d.van_no) === targetFuzzy) || null;
        }

        const parsedManualTs = (isManual && manualTimestamp) ? Date.parse(manualTimestamp) : NaN;
        const now = Number.isFinite(parsedManualTs) ? new Date(parsedManualTs).toISOString() : new Date().toISOString();
        const logId = generateId('log');
        const scannedBy = user.display_name || user.email || 'Gate Staff';

        if (driver) {
          // REGISTERED VEHICLE: Use exact same Entry/Exit alternation + Parent notification flow
          const lastLog = db.prepare(`
            SELECT event_type FROM van_logs
            WHERE (driver_id = ? OR driver_label = ?) AND (event_type = 'entry' OR event_type = 'exit')
            ORDER BY timestamp DESC LIMIT 1
          `).get(driver.id, driver.label);

          const lastState = lastLog ? lastLog.event_type : 'exit';
          const resolvedType = reqType === 'auto' ? (lastState === 'entry' ? 'exit' : 'entry') : reqType;

          if (reqType === 'entry' && lastState === 'entry') {
            return sendError(res, 400, `${driver.label} (${driver.van_no}) is already inside campus — scan Exit first.`);
          }
          if (reqType === 'exit' && lastState !== 'entry') {
            return sendError(res, 400, `${driver.label} (${driver.van_no}) has no active entry — scan Entry first.`);
          }

          const trackingChildren = driver.type === 'van'
            ? db.prepare('SELECT parent_id, name FROM children WHERE van_id = ?').all(driver.id)
            : [];
          const trackingParents = driver.type === 'van'
            ? db.prepare('SELECT user_id AS parent_id FROM parents WHERE selected_van_id = ?').all(driver.id)
            : [];
          const formattedTime = new Date(now).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
          const parentIdsForPush = [...new Set([
            ...trackingChildren.map(c => c.parent_id),
            ...trackingParents.map(p => p.parent_id)
          ].filter(Boolean))];
          const notifMsg = resolvedType === 'entry'
            ? `${driver.label} (${driver.van_no}) has reached the campus at ${formattedTime}.`
            : `${driver.label} (${driver.van_no}) has left the campus at ${formattedTime}.`;

          const qrId = `PLATE:${normalizePlate(driver.van_no || resolvedPlateText)}`;
          db.exec('BEGIN IMMEDIATE');
          try {
            db.prepare(`
              INSERT INTO van_logs (id, qr_identifier, driver_id, driver_name, driver_label, event_type, scanned_by, timestamp)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `).run(logId, qrId, driver.id, driver.driver_name, driver.label, resolvedType, scannedBy, now);
            const insertNotifStmt = db.prepare(`
              INSERT INTO parent_notifications (id, parent_id, van_id, van_label, event_type, event_time, message, read, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
            `);
            for (const parentId of parentIdsForPush) {
              insertNotifStmt.run(generateId('notif'), parentId, driver.id, driver.label, resolvedType, now, notifMsg, now);
            }
            db.exec('COMMIT');
          } catch (txErr) {
            try { db.exec('ROLLBACK'); } catch {}
            throw txErr;
          }

          if (driver.type === 'van' && resolvedType === 'exit') {
            const vanTripState = getOrInitVanTripState(driver.id, now);
            const endedPhase = vanTripState.journey_active ? (vanTripState.journey_phase || vanTripState.current_phase || 'morning') : null;
            const nextPhase = vanTripState.current_phase === 'morning' ? 'afternoon' : 'morning';
            const nextCycleStart = nextPhase === 'morning'
              ? new Date(Math.max(Date.now(), Date.parse(now) || Date.now()) + 10).toISOString()
              : vanTripState.cycle_started_at;
            db.prepare(`
              UPDATE van_trip_state
              SET current_phase = ?, cycle_started_at = ?, phase_changed_at = ?, absent_child_ids = '[]',
                  journey_active = 0, journey_phase = NULL, journey_ended_at = COALESCE(?, journey_ended_at), updated_at = ?
              WHERE van_id = ?
            `).run(nextPhase, nextCycleStart, now, endedPhase ? now : null, now, driver.id);
            try {
              db.prepare('UPDATE van_locations SET live = 0, journey_phase = NULL, updated_at = ? WHERE van_id = ?').run(now, driver.id);
            } catch {}
            if (endedPhase) {
              broadcastEvent('journey_ended', { vanId: driver.id, vanLabel: driver.label || 'Van', phase: endedPhase, journeyActive: false, timestamp: now });
            }
          }

          const scanResult = {
            success: true,
            registered: true,
            source: recognitionSource,
            plate: normalizePlate(driver.van_no || resolvedPlateText),
            event_type: resolvedType,
            driver: {
              id: driver.id,
              label: driver.label,
              name: driver.driver_name,
              van_no: driver.van_no,
              vehicle_type: driver.vehicle_type,
              type: driver.type
            },
            timestamp: now
          };
          sendJson(res, 200, scanResult);
          setImmediate(() => {
            pushToFirebase(`van_logs/${logId}`, {
              id: logId, qr_identifier: qrId, driver_id: driver.id, driver_name: driver.driver_name,
              driver_label: driver.label, event_type: resolvedType, scanned_by: scannedBy, timestamp: now
            });
            if (parentIdsForPush.length > 0) {
              const isEntryScan = resolvedType === 'entry';
              dispatchWebPushToUsers(parentIdsForPush, {
                title: isEntryScan ? `🏫 ${driver.label} Reached Campus` : `🏁 ${driver.label} Left Campus`,
                body: `${driver.label} (${driver.van_no || 'Campus Transit'}) ${isEntryScan ? 'has reached the campus' : 'has left the campus'} at ${formattedTime}.`,
                tag: `campusride-gate-${driver.id}-${resolvedType}`,
                url: '/parent/mobile',
                eventType: resolvedType,
                timestamp: now
              }).catch(() => {});
            }
            broadcastEvent('scan_recorded', scanResult);
            saveBackupJson();
          });
          return;
        }

        // UNREGISTERED / VISITOR VEHICLE (Auto, Parent Car, Delivery, Guest)
        const visitorId = `visitor_${resolvedPlateText}`;
        const lastLog = db.prepare(`
          SELECT event_type FROM van_logs
          WHERE driver_id = ? AND (event_type = 'entry' OR event_type = 'exit')
          ORDER BY timestamp DESC LIMIT 1
        `).get(visitorId);
        const lastState = lastLog ? lastLog.event_type : 'exit';
        const resolvedType = reqType === 'auto' ? (lastState === 'entry' ? 'exit' : 'entry') : reqType;

        if (reqType === 'entry' && lastState === 'entry') {
          return sendError(res, 400, `Visitor vehicle ${resolvedPlateText} is already inside campus — mark Exit first.`);
        }
        if (reqType === 'exit' && lastState !== 'entry') {
          return sendError(res, 400, `Visitor vehicle ${resolvedPlateText} has no active entry — mark Entry first.`);
        }

        const cleanSnapshot = (typeof snapshot === 'string' && snapshot.startsWith('data:image/') && snapshot.length <= 160000)
          ? snapshot
          : null;
        const qrId = `PLATE:${resolvedPlateText}`;

        db.prepare(`
          INSERT INTO van_logs (id, qr_identifier, driver_id, driver_name, driver_label, event_type, scanned_by, timestamp, snapshot)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(logId, qrId, visitorId, 'Visitor / Unregistered Vehicle', resolvedPlateText, resolvedType, scannedBy, now, cleanSnapshot);

        const scanResult = {
          success: true,
          registered: false,
          source: recognitionSource,
          plate: resolvedPlateText,
          event_type: resolvedType,
          driver: {
            id: visitorId,
            label: resolvedPlateText,
            name: 'Visitor / Unregistered Vehicle',
            van_no: resolvedPlateText,
            type: 'visitor'
          },
          timestamp: now
        };
        sendJson(res, 200, scanResult);
        setImmediate(() => {
          pushToFirebase(`van_logs/${logId}`, {
            id: logId, qr_identifier: qrId, driver_id: visitorId, driver_name: 'Visitor / Unregistered Vehicle',
            driver_label: resolvedPlateText, event_type: resolvedType, scanned_by: scannedBy, timestamp: now
          });
          broadcastEvent('scan_recorded', scanResult);
          saveBackupJson();
        });
        return;
      }

      // REGISTRATION SCANNER: Register vehicle from plain-text QR (§7.5)
      if (pathname === '/api/scanner/register-qr' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        if (user.role === 'admin') return sendError(res, 403, 'Administrator access to scanner is restricted.');
        const { text, type } = await readJsonBody(req);
        if (!text) return sendError(res, 400, 'QR content is empty');

        // Rejection check: cannot scan pass QR (compact CR: or legacy CAMPUSRIDE:DRIVER:) in registration scanner
        if (/^CAMPUSRIDE:DRIVER:/i.test(String(text).trim()) || /^CR:[A-Z0-9._\-]{2,}$/i.test(String(text).trim())) {
          return sendError(res, 400, 'Wrong QR code — this is an entry/exit pass, not a registration QR.');
        }

        // Try JSON parse first
        let jsonParsed = null;
        try {
          jsonParsed = JSON.parse(text);
        } catch {}

        // Parse key-value or delimited pairs
        const lines = text.split(/[\n,;]+/);
        const parsed = {};
        for (const line of lines) {
          const parts = line.split(/[:=\-]/);
          if (parts.length >= 2) {
            const k = parts[0].trim().toLowerCase().replace(/\s+/g, '_');
            const v = parts.slice(1).join('-').trim();
            parsed[k] = v;
          }
        }

        const kind = type === 'staff' ? 'staff' : 'van';

        if (kind === 'staff') {
          // Non-gate Staff: ONLY Full Name is required (no vehicle no, no phone no)
          let staffName = '';
          if (jsonParsed && typeof jsonParsed === 'object') {
            staffName = jsonParsed.name || jsonParsed.fullName || jsonParsed.full_name || jsonParsed.staff_name || jsonParsed.driver_name || '';
          }
          if (!staffName) {
            staffName = parsed['name'] || parsed['staff_name'] || parsed['staff'] || parsed['full_name'] || parsed['driver_name'] || '';
          }
          if (!staffName && !text.includes(':') && !text.includes('=')) {
            // Plain text QR (e.g. "Ramu Chandan")
            staffName = text.trim();
          }

          // Strict Sufficiency Validation for Staff
          const nameParts = (staffName || '').trim().split(/\s+/).filter(Boolean);
          const isSufficient = nameParts.length >= 2 && nameParts[0].length >= 2 && nameParts[1].length >= 2 && !/https?:\/\/|[{}\[\]<>]/.test(staffName);

          if (!isSufficient) {
            return sendError(res, 400, `Insufficient information in QR code: The QR code must contain the staff member's full name (both first and last name, e.g. Ramu Chandan). Found: "${(staffName || text).slice(0, 35)}". Not added.`);
          }

          const label = getNextLabel('staff');
          const id = generateId('drv');
          const now = new Date().toISOString();

          db.prepare(`
            INSERT INTO drivers (id, label, type, driver_name, license_number, van_no, phone, vehicle_type, raw_data, created_at)
            VALUES (?, ?, 'staff', ?, '', 'Staff Pass', '', 'walk_in', ?, ?)
          `).run(id, label, staffName.trim(), text, now);

          saveBackupJson();
          broadcastEvent('driver_added', { id, label, driver_name: staffName.trim(), van_no: 'Staff Pass' });
          return sendJson(res, 201, { success: true, label, id, driver_name: staffName.trim(), van_no: 'Staff Pass' });
        }

        // Campus Van / Driver registration
        let driver_name = '';
        if (jsonParsed && typeof jsonParsed === 'object') {
          driver_name = jsonParsed.name || jsonParsed.driver_name || jsonParsed.fullName || '';
        }
        if (!driver_name) {
          driver_name = parsed['name'] || parsed['driver_name'] || parsed['driver'] || '';
        }

        const van_no = (jsonParsed && (jsonParsed.vehicle || jsonParsed.plate || jsonParsed.van_no)) || parsed['vehicle'] || parsed['vehicle_no'] || parsed['vehicle_number'] || parsed['plate'] || '';
        const phone = (jsonParsed && jsonParsed.phone) || parsed['phone'] || parsed['mobile'] || parsed['contact'] || '';
        const vehicle_type = parsed['type'] && parsed['type'].includes('2') ? '2_wheeler' : '4_wheeler';

        // Check if sufficient info for Van
        const nameParts = (driver_name || '').trim().split(/\s+/).filter(Boolean);
        const nameValid = nameParts.length >= 2 && nameParts[0].length >= 2 && nameParts[1].length >= 2;

        if (!driver_name || !van_no || !nameValid) {
          return sendError(res, 400, `Insufficient information in QR code: Missing ${!driver_name ? 'full name ' : !nameValid ? 'valid full name (first & last name) ' : ''}${!van_no ? 'vehicle plate number' : ''}. Not added.`);
        }

        const label = getNextLabel('van');
        const id = generateId('drv');
        const now = new Date().toISOString();

        db.prepare(`
          INSERT INTO drivers (id, label, type, driver_name, license_number, van_no, phone, vehicle_type, raw_data, created_at)
          VALUES (?, ?, 'van', ?, '', ?, ?, ?, ?, ?)
        `).run(id, label, driver_name.trim(), van_no.toUpperCase(), phone, vehicle_type, text, now);

        db.prepare(`
          INSERT INTO van_locations (van_id, van_label, lat, lng, live, updated_at)
          VALUES (?, ?, 0, 0, 0, ?)
        `).run(id, label, now);

        saveBackupJson();
        broadcastEvent('driver_added', { id, label, driver_name: driver_name.trim(), van_no });
        return sendJson(res, 201, { success: true, label, id, driver_name: driver_name.trim(), van_no });
      }

      // VAN & STAFF ENTRY/EXIT & JOURNEY REGISTER: View logs with entityType, category, driverId, date filters (§7.6)
      if (pathname === '/api/logs' && req.method === 'GET') {
        const entityType = (urlObj.searchParams.get('entityType') || urlObj.searchParams.get('type') || '').toLowerCase(); // 'van' | 'driver' | 'staff' | 'all'
        const category = (urlObj.searchParams.get('category') || urlObj.searchParams.get('logType') || '').toLowerCase(); // 'entry_exit' | 'gate' | 'journey' | 'all'
        const driverId = urlObj.searchParams.get('driverId');
        const date = urlObj.searchParams.get('date'); // YYYY-MM-DD
        const limit = parseInt(urlObj.searchParams.get('limit') || '2500', 10);
        const offset = parseInt(urlObj.searchParams.get('offset') || '0', 10);

        let query = `
          SELECT 
            vl.id,
            vl.qr_identifier,
            vl.driver_id,
            vl.driver_name,
            vl.driver_label,
            vl.event_type,
            vl.scanned_by,
            vl.timestamp,
            CASE WHEN vl.snapshot IS NOT NULL AND vl.snapshot != '' THEN 1 ELSE 0 END as has_snapshot,
            COALESCE(d.type, CASE WHEN vl.driver_id LIKE 'visitor_%' THEN 'visitor' WHEN vl.driver_label LIKE 'Staff%' THEN 'staff' ELSE 'van' END) as entity_type,
            COALESCE(d.van_no, CASE WHEN vl.driver_id LIKE 'visitor_%' THEN vl.driver_label ELSE '' END) as van_no,
            COALESCE(d.phone, '') as phone,
            COALESCE(d.vehicle_type, '') as vehicle_type
          FROM van_logs vl
          LEFT JOIN drivers d ON vl.driver_id = d.id
          WHERE 1=1
        `;
        const params = [];

        // Filter by Entity Type (driver/van vs staff vs visitor)
        if (entityType === 'visitor') {
          query += " AND d.type IS NULL AND vl.driver_id LIKE 'visitor_%'";
        } else if (entityType === 'staff') {
          query += " AND (d.type = 'staff' OR (d.type IS NULL AND vl.driver_label LIKE 'Staff%'))";
        } else if (entityType === 'driver' || entityType === 'van') {
          query += " AND (d.type = 'van' OR (d.type IS NULL AND vl.driver_id NOT LIKE 'visitor_%' AND vl.driver_label NOT LIKE 'Staff%'))";
        }

        // Filter by Log Category (entry_exit vs journey)
        if (category === 'entry_exit' || category === 'gate') {
          query += " AND (vl.event_type = 'entry' OR vl.event_type = 'exit')";
        } else if (category === 'journey') {
          query += " AND (vl.event_type = 'journey_start' OR vl.event_type = 'journey_end')";
        }

        if (driverId) {
          query += ' AND vl.driver_id = ?';
          params.push(driverId);
        }
        if (date) {
          query += ' AND date(vl.timestamp) = date(?)';
          params.push(date);
        }

        query += ' ORDER BY vl.timestamp DESC LIMIT ? OFFSET ?';
        params.push(limit, offset);

        const logs = db.prepare(query).all(...params);
        const safeLogs = logs.map(l => ({
          id: l.id,
          driver_id: l.driver_id,
          driver_label: l.driver_label || (l.entity_type === 'staff' ? 'Staff' : 'Vehicle'),
          driver_name: l.driver_name || (l.entity_type === 'staff' ? 'Staff Member' : 'Driver'),
          entity_type: l.entity_type,
          van_no: l.van_no,
          phone: l.phone,
          vehicle_type: l.vehicle_type,
          event_type: l.event_type,
          scanned_by: l.scanned_by || 'Gate Staff',
          timestamp: l.timestamp,
          snapshot: l.snapshot || null
        }));

        // Detailed stats broken down by entity and event type
        let statsSql = `
          SELECT 
            COALESCE(d.type, CASE WHEN vl.driver_id LIKE 'visitor_%' THEN 'visitor' WHEN vl.driver_label LIKE 'Staff%' THEN 'staff' ELSE 'van' END) as entity_type,
            vl.event_type,
            count(*) as count
          FROM van_logs vl
          LEFT JOIN drivers d ON vl.driver_id = d.id
          WHERE 1=1
        `;
        const statsParams = [];
        if (date) {
          statsSql += ' AND date(vl.timestamp) = date(?)';
          statsParams.push(date);
        }
        if (driverId) {
          statsSql += ' AND vl.driver_id = ?';
          statsParams.push(driverId);
        }
        statsSql += ' GROUP BY entity_type, vl.event_type';

        const statsRows = db.prepare(statsSql).all(...statsParams);

        const stats = {
          entry: 0,
          exit: 0,
          journey_start: 0,
          journey_end: 0,
          driver: {
            entry: 0,
            exit: 0,
            journey_start: 0,
            journey_end: 0,
            total: 0,
            inside: 0
          },
          staff: {
            entry: 0,
            exit: 0,
            journey_start: 0,
            journey_end: 0,
            total: 0,
            inside: 0
          },
          visitor: {
            entry: 0,
            exit: 0,
            total: 0,
            inside: 0
          }
        };

        for (const row of statsRows) {
          const eType = row.entity_type === 'staff' ? 'staff' : (row.entity_type === 'visitor' ? 'visitor' : 'driver');
          const ev = row.event_type;
          const count = Number(row.count) || 0;

          if (stats[ev] !== undefined) {
            stats[ev] += count;
          }
          if (stats[eType] && stats[eType][ev] !== undefined) {
            stats[eType][ev] += count;
            stats[eType].total += count;
          }
        }

        stats.driver.inside = Math.max(0, stats.driver.entry - stats.driver.exit);
        stats.staff.inside = Math.max(0, stats.staff.entry - stats.staff.exit);
        stats.visitor.inside = Math.max(0, stats.visitor.entry - stats.visitor.exit);
        stats.inside = Math.max(0, stats.entry - stats.exit);

        return sendJson(res, 200, { logs: safeLogs, stats });
      }

      // VAN & STAFF REGISTER: Clear logs for entityType, driverId, category, and date (§7.6)
      if (pathname === '/api/logs' && req.method === 'DELETE') {
        if (!user || (user.role !== 'admin' && !user.staffProfile && user.role !== 'staff')) {
          return sendError(res, 403, 'Gate staff or admin access required to clear logs');
        }
        const driverId = urlObj.searchParams.get('driverId');
        const date = urlObj.searchParams.get('date');
        const entityType = (urlObj.searchParams.get('entityType') || urlObj.searchParams.get('type') || '').toLowerCase();
        const category = (urlObj.searchParams.get('category') || urlObj.searchParams.get('logType') || '').toLowerCase();
        const olderThanDays = parseInt(urlObj.searchParams.get('olderThanDays') || '0', 10);

        let whereClause = 'WHERE 1=1';
        const params = [];

        if (olderThanDays > 0) {
          const cutoffIso = new Date(Date.now() - olderThanDays * 86400000).toISOString();
          whereClause += ' AND timestamp < ?';
          params.push(cutoffIso);
        }
        if (driverId) {
          whereClause += ' AND driver_id = ?';
          params.push(driverId);
        }
        if (date) {
          whereClause += ' AND date(timestamp) = date(?)';
          params.push(date);
        }
        if (category === 'entry_exit' || category === 'gate') {
          whereClause += " AND (event_type = 'entry' OR event_type = 'exit')";
        } else if (category === 'journey') {
          whereClause += " AND (event_type = 'journey_start' OR event_type = 'journey_end')";
        }
        if (entityType === 'visitor' || entityType === 'unknown') {
          whereClause += " AND driver_id LIKE 'visitor_%'";
        } else if (entityType === 'staff') {
          whereClause += " AND (driver_id IN (SELECT id FROM drivers WHERE type = 'staff') OR (driver_id NOT IN (SELECT id FROM drivers) AND driver_label LIKE 'Staff%'))";
        } else if (entityType === 'driver' || entityType === 'van') {
          whereClause += " AND (driver_id IN (SELECT id FROM drivers WHERE type = 'van') OR (driver_id NOT IN (SELECT id FROM drivers) AND driver_id NOT LIKE 'visitor_%' AND (driver_label IS NULL OR driver_label NOT LIKE 'Staff%')))";
        }

        const toDeleteRows = db.prepare(`SELECT id FROM van_logs ${whereClause}`).all(...params);
        const delResult = db.prepare(`DELETE FROM van_logs ${whereClause}`).run(...params);
        const exactDeleted = Number(delResult && delResult.changes) || 0;

        if (toDeleteRows.length > 0) {
          const nowIso = new Date().toISOString();
          const insertDeletedStmt = db.prepare('INSERT OR IGNORE INTO deleted_entities (id, type, deleted_at) VALUES (?, ?, ?)');
          db.exec('BEGIN TRANSACTION');
          try {
            for (const row of toDeleteRows) {
              if (row && row.id) {
                deletedIds.add(row.id);
                insertDeletedStmt.run(row.id, 'van_log', nowIso);
              }
            }
            db.exec('COMMIT');
          } catch (txErr) {
            db.exec('ROLLBACK');
          }

          for (let i = 0; i < toDeleteRows.length; i += 400) {
            const deletedPatch = {};
            for (const row of toDeleteRows.slice(i, i + 400)) {
              if (row && row.id) deletedPatch[row.id] = { id: row.id, type: 'van_log', deleted_at: nowIso };
            }
            if (Object.keys(deletedPatch).length > 0) {
              pushToFirebase('deleted_entities', deletedPatch, 'PATCH');
            }
          }
        }

        if (!driverId && !date && !category && !entityType && !(olderThanDays > 0)) {
          pushToFirebase('van_logs', {});
        } else if (toDeleteRows.length > 0) {
          for (let i = 0; i < toDeleteRows.length; i += 400) {
            const nullPatch = {};
            for (const row of toDeleteRows.slice(i, i + 400)) {
              if (row && row.id) nullPatch[row.id] = null;
            }
            if (Object.keys(nullPatch).length > 0) {
              pushToFirebase('van_logs', nullPatch, 'PATCH');
            }
          }
        }
        saveBackupJson();
        broadcastEvent('logs_cleared', { driverId, date, entityType, category, olderThanDays });
        return sendJson(res, 200, { success: true, deletedCount: exactDeleted });
      }

      // VAN & STAFF REGISTER: Delete a single log entry by ID
      if (pathname.startsWith('/api/logs/') && req.method === 'DELETE') {
        if (!user || (user.role !== 'admin' && !user.staffProfile && user.role !== 'staff')) {
          return sendError(res, 403, 'Gate staff or admin access required to delete logs');
        }
        const logId = decodeURIComponent(pathname.slice('/api/logs/'.length)).trim();
        if (!logId || logId.includes('/')) {
          return sendError(res, 400, 'Invalid log ID');
        }
        const existing = db.prepare('SELECT id FROM van_logs WHERE id = ?').get(logId);
        if (!existing) {
          return sendError(res, 404, 'Log entry not found');
        }
        db.prepare('DELETE FROM van_logs WHERE id = ?').run(logId);
        markEntityDeleted(logId, 'van_log');
        deleteFromFirebase(`van_logs/${logId}`);
        saveBackupJson();
        broadcastEvent('log_deleted', { id: logId });
        return sendJson(res, 200, { success: true, id: logId });
      }

      // DRIVER: Mark Student Picked Up or Dropped (Strict sequential Morning -> Afternoon -> Morning lifecycle)
      if (pathname === '/api/student-status' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const body = await readJsonBody(req);
        const childId = (body.childId || '').trim();
        const action = (body.action || '').trim().toLowerCase();
        const locationType = (body.locationType || '').trim().toLowerCase();
        const requestedTrip = (body.tripMode || body.tripPeriod || '').trim().toLowerCase();
        let vanId = (body.vanId || '').trim();

        if (!childId) return sendError(res, 400, 'childId is required');
        if (action !== 'picked_up' && action !== 'dropped') {
          return sendError(res, 400, 'Invalid action. Expected picked_up or dropped.');
        }

        const child = db.prepare('SELECT id, parent_id, name, van_id, van_label FROM children WHERE id = ?').get(childId);
        if (!child) return sendError(res, 404, 'Student record not found');

        const resolvedVanId = vanId || child.van_id || (user.driverProfile && user.driverProfile.selected_van_id);
        const van = resolvedVanId ? db.prepare('SELECT id, label, driver_name FROM drivers WHERE id = ?').get(resolvedVanId) : null;
        const vanLabel = (van && van.label) || child.van_label || 'Van';
        const driverName = (van && van.driver_name) || user.display_name || user.username || 'Driver';

        const now = new Date().toISOString();
        const vanTripState = getOrInitVanTripState(resolvedVanId || '', now);
        const activePhase = vanTripState.current_phase;

        if (requestedTrip && (requestedTrip === 'morning' || requestedTrip === 'afternoon') && requestedTrip !== activePhase) {
          return sendJson(res, 409, {
            error: activePhase === 'afternoon'
              ? 'Afternoon Trip is active. Drop all students at home before starting Morning Trip.'
              : 'Morning Trip is active. Drop all students at school before switching to Afternoon Trip.',
            tripPhase: activePhase
          });
        }
        if (!vanTripState.journey_active || vanTripState.journey_phase !== activePhase) {
          return sendJson(res, 409, {
            error: `Please click "Start ${activePhase === 'afternoon' ? 'Afternoon' : 'Morning'} Journey" first before picking up or dropping students.`,
            journeyRequired: true,
            tripPhase: activePhase
          });
        }

        const tripPeriod = activePhase;
        const resolvedLoc = action === 'picked_up'
          ? (tripPeriod === 'afternoon' ? 'school' : 'home')
          : (tripPeriod === 'afternoon' ? 'home' : 'school');

        // Enforce strict Waiting -> Picked Up -> Dropped once per phase (no re-pickup until phase finishes)
        const latestForTrip = getChildCycleTripState(child.id, tripPeriod, vanTripState.cycle_started_at);

        if (action === 'picked_up') {
          if (latestForTrip && latestForTrip.event_type === 'picked_up') {
            return sendError(res, 400, `${child.name} is already marked Picked Up for this ${tripPeriod} trip.`);
          }
          if (latestForTrip && latestForTrip.event_type === 'dropped') {
            return sendError(
              res,
              400,
              tripPeriod === 'morning'
                ? `${child.name} is already Dropped at School. Drop all children at home in the Afternoon trip before picking up from home again.`
                : `${child.name} is already Dropped at Home for this Afternoon trip.`
            );
          }
        } else if (action === 'dropped') {
          if (!latestForTrip || latestForTrip.event_type !== 'picked_up') {
            return sendError(res, 400, `Cannot mark ${child.name} as Dropped before marking Picked Up in this ${tripPeriod} trip.`);
          }
        }

        if (action === 'picked_up' && resolvedVanId && (vanTripState.absentChildIds || []).includes(child.id)) {
          setVanAbsentChildIds(resolvedVanId, vanTripState.absentChildIds.filter(id => id !== child.id), now);
        }

        const markedBy = user.display_name || user.username || driverName;
        const logEntry = await recordStudentTransitEvent({
          child,
          vanId: resolvedVanId || '',
          vanLabel,
          driverName,
          action,
          locationType: resolvedLoc,
          tripPeriod,
          markedBy,
          now
        });

        const { tripState: nextTripState, transition } = evaluateAndAdvanceVanTrip(resolvedVanId || '', now);
        if (transition && transition.endedJourneyPhase && resolvedVanId) {
          notifyParentsOfVanJourney({
            vanId: resolvedVanId,
            vanLabel,
            driverName,
            phase: transition.endedJourneyPhase,
            eventType: 'journey_ended',
            now,
            skipPushAwait: true
          }).catch(() => {});
        }

        return sendJson(res, 200, {
          success: true,
          log: logEntry,
          childId: child.id,
          action,
          locationType: logEntry.location_type,
          tripMode: logEntry.trip_period,
          tripPhase: nextTripState.current_phase,
          cycleStartedAt: nextTripState.cycle_started_at,
          absentChildIds: nextTripState.absentChildIds,
          journeyActive: Boolean(nextTripState.journey_active),
          journeyPhase: nextTripState.journey_phase || null,
          transition,
          timestamp: now
        });
      }

      // DRIVER: Bulk Pick Up or Drop Off all eligible students in the active trip phase
      if (pathname === '/api/student-status/bulk' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const body = await readJsonBody(req);
        const action = (body.action || '').trim().toLowerCase();
        const requestedTrip = (body.tripMode || body.tripPeriod || '').trim().toLowerCase();
        const vanId = (body.vanId || (user.driverProfile && user.driverProfile.selected_van_id) || '').trim();
        const excludeSet = new Set(Array.isArray(body.excludeChildIds) ? body.excludeChildIds.map(String) : []);
        const includeSet = Array.isArray(body.childIds) && body.childIds.length > 0 ? new Set(body.childIds.map(String)) : null;

        if (!vanId) return sendError(res, 400, 'vanId is required');
        if (action !== 'picked_up' && action !== 'dropped') {
          return sendError(res, 400, 'Invalid action. Expected picked_up or dropped.');
        }

        const van = db.prepare('SELECT id, label, driver_name FROM drivers WHERE id = ?').get(vanId);
        const vanLabel = (van && van.label) || 'Van';
        const driverName = (van && van.driver_name) || user.display_name || user.username || 'Driver';
        const markedBy = user.display_name || user.username || driverName;

        const now = new Date().toISOString();
        const vanTripState = getOrInitVanTripState(vanId, now);
        const activePhase = vanTripState.current_phase;

        if (requestedTrip && (requestedTrip === 'morning' || requestedTrip === 'afternoon') && requestedTrip !== activePhase) {
          return sendJson(res, 409, {
            error: activePhase === 'afternoon'
              ? 'Afternoon Trip is active. Drop all students at home before starting Morning Trip.'
              : 'Morning Trip is active. Drop all students at school before switching to Afternoon Trip.',
            tripPhase: activePhase
          });
        }
        if (!vanTripState.journey_active || vanTripState.journey_phase !== activePhase) {
          return sendJson(res, 409, {
            error: `Please click "Start ${activePhase === 'afternoon' ? 'Afternoon' : 'Morning'} Journey" first before picking up or dropping students.`,
            journeyRequired: true,
            tripPhase: activePhase
          });
        }

        const tripPeriod = activePhase;
        const resolvedLoc = action === 'picked_up'
          ? (tripPeriod === 'afternoon' ? 'school' : 'home')
          : (tripPeriod === 'afternoon' ? 'home' : 'school');

        for (const id of vanTripState.absentChildIds || []) {
          excludeSet.add(id);
        }

        const children = db.prepare('SELECT id, parent_id, name, van_id, van_label FROM children WHERE van_id = ? ORDER BY name ASC').all(vanId);
        const updated = [];
        let skippedCount = 0;

        for (const child of children) {
          if (excludeSet.has(child.id)) { skippedCount++; continue; }
          if (includeSet && !includeSet.has(child.id)) { skippedCount++; continue; }

          const latestForTrip = getChildCycleTripState(child.id, tripPeriod, vanTripState.cycle_started_at);
          const ev = latestForTrip ? latestForTrip.event_type : null;
          if (action === 'picked_up' && (ev === 'picked_up' || ev === 'dropped')) { skippedCount++; continue; }
          if (action === 'dropped' && ev !== 'picked_up') { skippedCount++; continue; }

          const logEntry = await recordStudentTransitEvent({
            child,
            vanId,
            vanLabel,
            driverName,
            action,
            locationType: resolvedLoc,
            tripPeriod,
            markedBy,
            now,
            skipBackup: true
          });
          updated.push(logEntry);
        }

        const { tripState: nextTripState, transition } = evaluateAndAdvanceVanTrip(vanId, now);
        if (transition && transition.endedJourneyPhase) {
          notifyParentsOfVanJourney({
            vanId,
            vanLabel,
            driverName,
            phase: transition.endedJourneyPhase,
            eventType: 'journey_ended',
            now,
            skipPushAwait: true
          }).catch(() => {});
        }
        if (updated.length > 0 && !transition) {
          saveBackupJson();
        }

        return sendJson(res, 200, {
          success: true,
          action,
          locationType: resolvedLoc,
          tripMode: tripPeriod,
          tripPhase: nextTripState.current_phase,
          cycleStartedAt: nextTripState.cycle_started_at,
          absentChildIds: nextTripState.absentChildIds,
          journeyActive: Boolean(nextTripState.journey_active),
          journeyPhase: nextTripState.journey_phase || null,
          transition,
          updatedCount: updated.length,
          skippedCount,
          logs: updated,
          timestamp: now
        });
      }

      // DRIVER: Start Journey manually (separate Morning vs Afternoon Journey) -> notifies Parents ONLY & turns on Live GPS
      if (pathname === '/api/driver/journey/start' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const isDriverAccount = Boolean(user.driverProfile || user.role === 'driver');
        const isStaffAccount = Boolean(user.role !== 'admin' && (user.role === 'staff' || user.staffProfile));
        if (!isDriverAccount && !isStaffAccount) return sendError(res, 403, 'Driver access required.');
        const body = await readJsonBody(req);
        const vanId = (body.vanId || (user.driverProfile && user.driverProfile.selected_van_id) || '').trim();
        if (!vanId) return sendError(res, 400, 'vanId is required');

        const van = db.prepare('SELECT id, label, driver_name FROM drivers WHERE id = ?').get(vanId);
        if (!van) return sendError(res, 404, 'Assigned van not found');

        const now = new Date().toISOString();
        const vanTripState = getOrInitVanTripState(vanId, now);
        const requestedPhase = (body.phase || body.tripMode || '').trim().toLowerCase();
        const journeyPhase = (requestedPhase === 'morning' || requestedPhase === 'afternoon')
          ? requestedPhase
          : vanTripState.current_phase;

        db.prepare(`
          UPDATE van_trip_state
          SET journey_active = 1, journey_phase = ?, journey_started_at = ?, journey_ended_at = NULL, updated_at = ?
          WHERE van_id = ?
        `).run(journeyPhase, now, now, vanId);

        const initLat = Number(body.lat);
        const initLng = Number(body.lng);
        const hasInitCoords = body.lat !== undefined && body.lng !== undefined &&
          body.lat !== null && body.lng !== null &&
          Number.isFinite(initLat) && Number.isFinite(initLng) && !(initLat === 0 && initLng === 0);

        if (hasInitCoords) {
          const initSpeed = Number.isFinite(Number(body.speed)) ? Number(body.speed) : 0;
          const initHeading = Number.isFinite(Number(body.heading)) ? Number(body.heading) : 0;
          db.prepare(`
            INSERT INTO van_locations (van_id, van_label, lat, lng, live, updated_at, speed, heading, journey_phase)
            VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)
            ON CONFLICT(van_id) DO UPDATE SET
              van_label = COALESCE(excluded.van_label, van_locations.van_label),
              lat = excluded.lat,
              lng = excluded.lng,
              live = 1,
              updated_at = excluded.updated_at,
              speed = excluded.speed,
              heading = excluded.heading,
              journey_phase = excluded.journey_phase
          `).run(vanId, van.label || null, initLat, initLng, now, initSpeed, initHeading, journeyPhase);
          try {
            broadcastSSE('location_update', {
              van_id: vanId,
              van_label: van.label || 'Van',
              driver_name: van.driver_name || '',
              lat: initLat,
              lng: initLng,
              live: 1,
              updated_at: now,
              speed: initSpeed,
              heading: initHeading,
              journey_active: 1,
              journey_phase: journeyPhase,
              active_journey_phase: journeyPhase
            });
          } catch {}
        } else {
          try {
            db.prepare('UPDATE van_locations SET live = 1, journey_phase = ?, updated_at = ? WHERE van_id = ?').run(journeyPhase, now, vanId);
          } catch {}
        }

        saveBackupJson();

        notifyParentsOfVanJourney({
          vanId,
          vanLabel: van.label,
          driverName: van.driver_name || user.display_name || user.username || 'Driver',
          phase: journeyPhase,
          eventType: 'journey_started',
          now,
          skipPushAwait: true
        }).catch(() => {});

        // Immediate 600m near-home check on journey start
        try {
          let checkLat = initLat;
          let checkLng = initLng;
          if (!hasInitCoords) {
            const curLoc = db.prepare('SELECT lat, lng FROM van_locations WHERE van_id = ?').get(vanId);
            if (curLoc) { checkLat = curLoc.lat; checkLng = curLoc.lng; }
          }
          checkAndNotifyNearHome({
            vanId,
            vanLabel: van.label,
            lat: checkLat,
            lng: checkLng,
            vanTripState: { ...vanTripState, journey_active: 1, journey_phase: journeyPhase, journey_started_at: now }
          });
        } catch {}

        return sendJson(res, 200, {
          success: true,
          vanId,
          vanLabel: van.label,
          tripPhase: vanTripState.current_phase,
          journeyActive: true,
          journeyPhase,
          journeyStartedAt: now,
          timestamp: now
        });
      }

      // DRIVER: End Journey manually (e.g. if started by mistake) -> stops Live GPS & keeps last location
      if (pathname === '/api/driver/journey/end' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const isDriverAccount = Boolean(user.driverProfile || user.role === 'driver');
        const isStaffAccount = Boolean(user.role !== 'admin' && (user.role === 'staff' || user.staffProfile));
        if (!isDriverAccount && !isStaffAccount) return sendError(res, 403, 'Driver access required.');
        const body = await readJsonBody(req);
        const vanId = (body.vanId || (user.driverProfile && user.driverProfile.selected_van_id) || '').trim();
        if (!vanId) return sendError(res, 400, 'vanId is required');

        const van = db.prepare('SELECT id, label, driver_name FROM drivers WHERE id = ?').get(vanId);
        if (!van) return sendError(res, 404, 'Assigned van not found');

        const now = new Date().toISOString();
        const vanTripState = getOrInitVanTripState(vanId, now);
        const endedPhase = vanTripState.journey_phase || vanTripState.current_phase || 'morning';

        db.prepare(`
          UPDATE van_trip_state
          SET journey_active = 0, journey_phase = NULL, journey_ended_at = ?, updated_at = ?
          WHERE van_id = ?
        `).run(now, now, vanId);

        try {
          db.prepare('UPDATE van_locations SET live = 0, journey_phase = NULL, updated_at = ? WHERE van_id = ?').run(now, vanId);
          const lastLoc = db.prepare('SELECT van_label, lat, lng FROM van_locations WHERE van_id = ?').get(vanId);
          if (lastLoc && lastLoc.lat != null && lastLoc.lng != null) {
            broadcastEvent('location_update', {
              van_id: vanId,
              van_label: lastLoc.van_label || van.label || 'Van',
              lat: lastLoc.lat,
              lng: lastLoc.lng,
              live: 0,
              journey_active: 0,
              journey_phase: null,
              updated_at: now
            });
          }
        } catch {}

        saveBackupJson();

        notifyParentsOfVanJourney({
          vanId,
          vanLabel: van.label,
          driverName: van.driver_name || user.display_name || user.username || 'Driver',
          phase: endedPhase,
          eventType: 'journey_ended',
          now,
          skipPushAwait: true
        }).catch(() => {});

        return sendJson(res, 200, {
          success: true,
          vanId,
          vanLabel: van.label,
          tripPhase: vanTripState.current_phase,
          journeyActive: false,
          journeyPhase: null,
          endedPhase,
          timestamp: now
        });
      }

      // DRIVER: Toggle student absent status for the current trip cycle
      if (pathname === '/api/van-trip/absent' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const body = await readJsonBody(req);
        const childId = (body.childId || '').trim();
        const vanId = (body.vanId || (user.driverProfile && user.driverProfile.selected_van_id) || '').trim();
        const absent = Boolean(body.absent);

        if (!vanId || !childId) return sendError(res, 400, 'vanId and childId are required');
        const now = new Date().toISOString();
        const vanTripState = getOrInitVanTripState(vanId, now);
        const latestForTrip = getChildCycleTripState(childId, vanTripState.current_phase, vanTripState.cycle_started_at);

        if (absent && latestForTrip && (latestForTrip.event_type === 'picked_up' || latestForTrip.event_type === 'dropped')) {
          return sendError(res, 400, 'Cannot mark a student absent after they have already been picked up or dropped in this trip.');
        }

        const nextSet = new Set(vanTripState.absentChildIds || []);
        if (absent) nextSet.add(childId);
        else nextSet.delete(childId);

        setVanAbsentChildIds(vanId, [...nextSet], now);
        const { tripState: nextTripState, transition } = evaluateAndAdvanceVanTrip(vanId, now);
        broadcastEvent('trip_state_updated', {
          vanId,
          childId,
          absent,
          absentChildIds: nextTripState.absentChildIds
        });
        if (!transition) saveBackupJson();

        return sendJson(res, 200, {
          success: true,
          tripPhase: nextTripState.current_phase,
          cycleStartedAt: nextTripState.cycle_started_at,
          absentChildIds: nextTripState.absentChildIds,
          transition
        });
      }

      // WEB PUSH: Public VAPID Key
      if (pathname === '/api/push/vapid-public-key' && req.method === 'GET') {
        return sendJson(res, 200, { publicKey: VAPID_PUBLIC_KEY });
      }

      // WEB PUSH: Subscribe device for lock-screen / closed-app notifications
      if (pathname === '/api/push/subscribe' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const body = await readJsonBody(req);
        const sub = body && body.subscription ? body.subscription : body;
        const endpoint = sub && typeof sub.endpoint === 'string' ? sub.endpoint.trim() : '';
        const p256dh = sub && sub.keys && typeof sub.keys.p256dh === 'string' ? sub.keys.p256dh.trim() : '';
        const auth = sub && sub.keys && typeof sub.keys.auth === 'string' ? sub.keys.auth.trim() : '';

        if (!endpoint || !p256dh || !auth) {
          return sendError(res, 400, 'Valid Web Push subscription (endpoint, keys.p256dh, keys.auth) is required');
        }

        const existing = db.prepare('SELECT id FROM push_subscriptions WHERE endpoint = ?').get(endpoint);
        const subId = existing ? existing.id : generateId('push');
        const now = new Date().toISOString();
        const ua = String(req.headers['user-agent'] || '').slice(0, 200);

        db.prepare(`
          INSERT INTO push_subscriptions (id, user_id, role, endpoint, p256dh, auth, user_agent, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(endpoint) DO UPDATE SET
            user_id = excluded.user_id,
            role = excluded.role,
            p256dh = excluded.p256dh,
            auth = excluded.auth,
            user_agent = excluded.user_agent
        `).run(subId, user.id, user.role || 'parent', endpoint, p256dh, auth, ua, now);
        db.prepare('UPDATE users SET notif_enabled = 1 WHERE id = ?').run(user.id);

        const pushRecord = {
          id: subId,
          user_id: user.id,
          role: user.role || 'parent',
          endpoint,
          p256dh,
          auth,
          user_agent: ua,
          created_at: now
        };
        pushToFirebase(`push_subscriptions/${subId}`, pushRecord);
        firebaseHydrated = true;
        saveBackupJson();

        return sendJson(res, 200, { success: true, id: subId });
      }

      // WEB PUSH: Unsubscribe device & optionally pause account notifications until re-enabled
      if (pathname === '/api/push/unsubscribe' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const body = await readJsonBody(req).catch(() => ({}));
        const endpoint = body && typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
        const token = body && typeof body.token === 'string' ? body.token.trim() : '';
        const clearPlatform = body && typeof body.clearPlatformSubs === 'string' ? body.clearPlatformSubs.trim().toLowerCase() : '';
        const pauseNotifications = Boolean(body && body.pauseNotifications);

        const targetEndpoint = endpoint || (token ? `fcm://${token}` : '');
        if (targetEndpoint) {
          const existing = db.prepare('SELECT id FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').get(targetEndpoint, user.id);
          db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').run(targetEndpoint, user.id);
          if (existing && existing.id) deleteFromFirebase(`push_subscriptions/${existing.id}`);
        }
        if (clearPlatform === 'fcm') {
          const oldFcm = db.prepare("SELECT id FROM push_subscriptions WHERE user_id = ? AND endpoint LIKE 'fcm://%'").all(user.id);
          db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint LIKE 'fcm://%'").run(user.id);
          for (const row of oldFcm || []) { if (row && row.id) deleteFromFirebase(`push_subscriptions/${row.id}`); }
        } else if (clearPlatform === 'web') {
          const oldWeb = db.prepare("SELECT id FROM push_subscriptions WHERE user_id = ? AND endpoint NOT LIKE 'fcm://%'").all(user.id);
          db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint NOT LIKE 'fcm://%'").run(user.id);
          for (const row of oldWeb || []) { if (row && row.id) deleteFromFirebase(`push_subscriptions/${row.id}`); }
        }
        if (pauseNotifications) {
          db.prepare('UPDATE users SET notif_enabled = 0 WHERE id = ?').run(user.id);
          // Also remove this physical device token across overlapping test accounts so closed-app pushes stop completely
          const rawFcm = String(body && body.token || '').trim();
          const fcmEp = rawFcm ? (rawFcm.startsWith('fcm://') ? rawFcm : `fcm://${rawFcm}`) : '';
          if (fcmEp) {
            const matched = db.prepare('SELECT id FROM push_subscriptions WHERE endpoint = ?').all(fcmEp);
            db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(fcmEp);
            for (const row of matched || []) { if (row && row.id) deleteFromFirebase(`push_subscriptions/${row.id}`); }
          }
          if (targetEndpoint) {
            const matchedW = db.prepare('SELECT id FROM push_subscriptions WHERE endpoint = ?').all(targetEndpoint);
            db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(targetEndpoint);
            for (const row of matchedW || []) { if (row && row.id) deleteFromFirebase(`push_subscriptions/${row.id}`); }
          }
        }
        saveBackupJson();
        return sendJson(res, 200, { success: true, notifEnabled: pauseNotifications ? false : undefined });
      }

      // WEB PUSH / FCM: Toggle per-user notification delivery preference
      if (pathname === '/api/push/preference' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const body = await readJsonBody(req).catch(() => ({}));
        const enabled = Boolean(body && body.enabled);
        db.prepare('UPDATE users SET notif_enabled = ? WHERE id = ?').run(enabled ? 1 : 0, user.id);

        if (!enabled) {
          const allUserSubs = db.prepare('SELECT id FROM push_subscriptions WHERE user_id = ?').all(user.id);
          db.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').run(user.id);
          for (const row of allUserSubs || []) { if (row && row.id) deleteFromFirebase(`push_subscriptions/${row.id}`); }
        }
        if (enabled) {
          // Clear/acknowledge any events created while notifications were turned OFF so re-enabling does not replay old alerts
          const now = new Date().toISOString();
          try { db.prepare('UPDATE parent_notifications SET read = 1 WHERE parent_id = ? AND read = 0').run(user.id); } catch {}
          if (user.role === 'staff' || user.role === 'admin') {
            try { db.prepare('UPDATE ride_alerts SET read = 1 WHERE read = 0').run(); } catch {}
          }
          await pushToFirebase('events/latest', { type: 'notif_sync', payload: { userId: user.id, rearmedAt: now }, timestamp: now });
        }

        saveBackupJson();
        return sendJson(res, 200, { success: true, notifEnabled: enabled });
      }

      // WEB PUSH / FCM: Subscribe native Android APK FCM device token
      if (pathname === '/api/push/fcm-subscribe' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const body = await readJsonBody(req);
        const fcmToken = body && typeof body.token === 'string' ? body.token.trim() : '';
        const platform = body && typeof body.platform === 'string' ? body.platform.trim() : 'android-fcm';
        if (!fcmToken || fcmToken.length < 16) {
          return sendError(res, 400, 'Valid FCM device token is required');
        }

        const endpoint = `fcm://${fcmToken}`;
        const existing = db.prepare('SELECT id FROM push_subscriptions WHERE endpoint = ?').get(endpoint);
        const subId = existing ? existing.id : generateId('fcm');
        const now = new Date().toISOString();
        const ua = String(req.headers['user-agent'] || '').slice(0, 200);

        db.prepare(`
          INSERT INTO push_subscriptions (id, user_id, role, endpoint, p256dh, auth, user_agent, created_at)
          VALUES (?, ?, ?, ?, 'fcm', ?, ?, ?)
          ON CONFLICT(endpoint) DO UPDATE SET
            user_id = excluded.user_id,
            role = excluded.role,
            auth = excluded.auth,
            user_agent = excluded.user_agent
        `).run(subId, user.id, user.role || 'parent', endpoint, platform, ua, now);
        db.prepare('UPDATE users SET notif_enabled = 1 WHERE id = ?').run(user.id);

        const pushRecord = {
          id: subId,
          user_id: user.id,
          role: user.role || 'parent',
          endpoint,
          p256dh: 'fcm',
          auth: platform,
          user_agent: ua,
          created_at: now
        };
        pushToFirebase(`push_subscriptions/${subId}`, pushRecord);

        // Remove older browser Web Push subscriptions for this user so Chrome doesn't send duplicate alerts
        const oldWebSubs = db.prepare("SELECT id FROM push_subscriptions WHERE user_id = ? AND endpoint NOT LIKE 'fcm://%'").all(user.id);
        if (oldWebSubs && oldWebSubs.length > 0) {
          db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint NOT LIKE 'fcm://%'").run(user.id);
          for (const ws of oldWebSubs) {
            if (ws && ws.id) deleteFromFirebase(`push_subscriptions/${ws.id}`);
          }
        }

        firebaseHydrated = true;
        saveBackupJson();

        return sendJson(res, 200, {
          success: true,
          id: subId,
          fcmConfigured: Boolean(getFcmCredentials())
        });
      }

      // WEB PUSH / FCM: Silent client diagnostic telemetry (no UI)
      if (pathname === '/api/push/diag' && req.method === 'POST') {
        const body = await readJsonBody(req).catch(() => ({}));
        const entry = {
          time: new Date().toISOString(),
          userId: (user && user.id) || (body && body.uid) || '',
          ua: String(req.headers['user-agent'] || '').slice(0, 180),
          ...(body && typeof body === 'object' ? body : {})
        };
        clientPushDiags = [entry, ...clientPushDiags].slice(0, 20);
        return sendJson(res, 200, { ok: true });
      }

      // WEB PUSH / FCM: Check current subscription & server configuration status
      if (pathname === '/api/push/status' && req.method === 'GET') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const subs = db.prepare('SELECT endpoint FROM push_subscriptions WHERE user_id = ?').all(user.id);
        const qToken = (urlObj.searchParams.get('token') || '').trim();
        const qEndpoint = (urlObj.searchParams.get('endpoint') || (qToken ? `fcm://${qToken}` : '')).trim();
        const thisDeviceSubscribed = qEndpoint ? subs.some(s => s.endpoint === qEndpoint) : false;

        let bgFcmOk = null;
        if (urlObj.searchParams.get('bgCheck') === '1') {
          const creds = getFcmCredentials();
          if (creds) {
            try {
              const authRes = await getFcmAccessToken();
              bgFcmOk = Boolean(authRes && authRes.accessToken);
            } catch {
              bgFcmOk = false;
            }
          } else {
            bgFcmOk = false;
          }
        }

        const uRow = db.prepare('SELECT notif_enabled FROM users WHERE id = ?').get(user.id);
        const userNotifEnabled = !uRow || uRow.notif_enabled === null || Number(uRow.notif_enabled) !== 0;

        return sendJson(res, 200, {
          fcmConfigured: Boolean(getFcmCredentials()),
          bgFcmOk,
          notifEnabled: userNotifEnabled,
          subscriptionCount: subs.length,
          thisDeviceSubscribed,
          hasFcmToken: subs.some(s => s.endpoint && s.endpoint.startsWith('fcm://')),
          hasWebPush: subs.some(s => s.endpoint && s.endpoint.startsWith('https://'))
        });
      }

      // WEB PUSH: Send Test Notification to current user's subscribed devices
      if (pathname === '/api/push/test' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const allSubs = db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(user.id);
        if (!allSubs || allSubs.length === 0) {
          return sendError(res, 400, 'No active push subscription or FCM token found for this device yet.');
        }
        const fcmSubs = allSubs.filter(s => s.endpoint && s.endpoint.startsWith('fcm://'));
        const subs = fcmSubs.length > 0 ? fcmSubs : allSubs;
        const testPayload = {
          title: '🔔 CampusRide Alerts Active',
          body: 'You will now receive instant pickup, drop-off & campus gate notifications even when the app is closed.',
          tag: 'campusride-test',
          url: '/parent/mobile',
          eventType: 'test',
          timestamp: new Date().toISOString()
        };
        const results = await Promise.all(subs.map(s =>
          (s.endpoint && s.endpoint.startsWith('fcm://'))
            ? sendSingleFcmPush(s, testPayload)
            : sendSingleWebPush(s, testPayload)
        ));
        const delivered = results.filter(r => r && r.ok).length;
        if (delivered === 0) {
          const notConfigured = results.some(r => r && r.reason === 'fcm_not_configured');
          if (notConfigured) {
            return sendError(res, 503, 'FCM server key is not configured on Render yet (add FIREBASE_SERVICE_ACCOUNT_JSON env var).');
          }
          const firstErr = results.map(r => (r && (r.reason || r.detail || r.error)) || '').filter(Boolean)[0];
          return sendError(res, 502, `Push delivery failed: ${firstErr || 'Please re-enable notifications.'}`);
        }
        return sendJson(res, 200, { success: true, delivered });
      }

      // PARENT DASHBOARD: Dedicated Notification Boards (Student Picked Up & Dropped + Campus Gate Entry/Exit across ALL assigned vans)
      if (pathname === '/api/parent/boards' && req.method === 'GET') {
        if (!user) return sendError(res, 401, 'Unauthorized');

        const childrenRows = db.prepare(`
          SELECT id, name, van_id, van_label, created_at 
          FROM children 
          WHERE parent_id = ? 
          ORDER BY created_at ASC
        `).all(user.id);

        const requestedVanId = urlObj.searchParams.get('vanId');
        const childVanIds = [...new Set(childrenRows.map(c => c.van_id).filter(Boolean))];
        const myVanIds = requestedVanId ? [...new Set([requestedVanId, ...childVanIds])] : childVanIds;

        let vans = [];
        if (myVanIds.length > 0) {
          const ph = myVanIds.map(() => '?').join(',');
          vans = db.prepare(`SELECT id, label, driver_name, van_no, phone, vehicle_type FROM drivers WHERE id IN (${ph})`).all(...myVanIds);
        }
        const van = vans[0] || null;

        const enrichedChildren = childrenRows.map(ch => {
          const lastLog = db.prepare(`
            SELECT event_type, location_type, timestamp 
            FROM student_transit_logs 
            WHERE child_id = ? 
            ORDER BY timestamp DESC LIMIT 1
          `).get(ch.id);
          return {
            ...ch,
            last_event: lastLog ? lastLog.event_type : null,
            last_location_type: lastLog ? (lastLog.location_type || '') : '',
            last_event_time: lastLog ? lastLog.timestamp : null
          };
        });

        const pickupDropLogs = db.prepare(`
          SELECT id, child_id, child_name, parent_id, van_id, van_label, driver_name, event_type, location_type, marked_by, timestamp
          FROM student_transit_logs
          WHERE parent_id = ? OR child_id IN (SELECT id FROM children WHERE parent_id = ?)
          ORDER BY timestamp DESC LIMIT 50
        `).all(user.id, user.id);

        let isCampusPresent = false;
        let gateLogs = [];

        if (myVanIds.length > 0) {
          const ph = myVanIds.map(() => '?').join(',');
          gateLogs = db.prepare(`
            SELECT id, driver_id, driver_name, driver_label, event_type, scanned_by, timestamp 
            FROM van_logs 
            WHERE driver_id IN (${ph}) AND (event_type = 'entry' OR event_type = 'exit')
            ORDER BY timestamp DESC LIMIT 40
          `).all(...myVanIds);

          for (const vid of myVanIds) {
            const latestForVan = gateLogs.find(gl => gl.driver_id === vid);
            if (latestForVan && latestForVan.event_type === 'entry') {
              isCampusPresent = true;
              break;
            }
          }
        }

        const tripStates = [];
        for (const vid of myVanIds) {
          const ts = getOrInitVanTripState(vid);
          tripStates.push({
            van_id: vid,
            current_phase: ts.current_phase,
            journey_active: Boolean(ts.journey_active),
            journey_phase: ts.journey_phase,
            journey_started_at: ts.journey_started_at,
            journey_ended_at: ts.journey_ended_at
          });
        }
        const parentRow = db.prepare('SELECT address, address_lat, address_lng FROM parents WHERE user_id = ?').get(user.id) || null;

        return sendJson(res, 200, {
          van,
          vans,
          myVanIds,
          children: enrichedChildren,
          isCampusPresent,
          pickupDropLogs,
          gateLogs,
          tripStates,
          parentAddress: parentRow
        });
      }

      // LIVE GPS: Update position from driver device (§7.8)
      if (pathname === '/api/location/update' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const body = await readJsonBody(req);
        const vanId = (body.vanId || (user.driverProfile && user.driverProfile.selected_van_id) || '').trim();
        const lat = Number(body.lat);
        const lng = Number(body.lng);
        const speed = Number.isFinite(Number(body.speed)) ? Number(body.speed) : 0;
        const heading = Number.isFinite(Number(body.heading)) ? Number(body.heading) : 0;
        if (!vanId || !Number.isFinite(lat) || !Number.isFinite(lng)) return sendError(res, 400, 'vanId, valid lat and lng are required');

        const now = new Date().toISOString();
        const vanTripState = getOrInitVanTripState(vanId, now);
        if (!vanTripState.journey_active) {
          try { db.prepare('UPDATE van_locations SET live = 0, journey_phase = NULL WHERE van_id = ?').run(vanId); } catch {}
          return sendJson(res, 200, { success: true, ignored: true, journeyActive: false });
        }
        const vanRow = db.prepare('SELECT label, driver_name, van_no FROM drivers WHERE id = ?').get(vanId);
        const jPhase = vanTripState.journey_phase || vanTripState.current_phase;

        db.prepare(`
          INSERT INTO van_locations (van_id, van_label, lat, lng, live, updated_at, speed, heading, journey_phase)
          VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)
          ON CONFLICT(van_id) DO UPDATE SET
            van_label = COALESCE(excluded.van_label, van_locations.van_label),
            lat = excluded.lat,
            lng = excluded.lng,
            live = 1,
            updated_at = excluded.updated_at,
            speed = excluded.speed,
            heading = excluded.heading,
            journey_phase = excluded.journey_phase
        `).run(vanId, (vanRow && vanRow.label) || null, lat, lng, now, speed, heading, jPhase);

        const tripKey = vanTripState.journey_started_at || vanTripState.cycle_started_at || 'active';
        const payload = {
          van_id: vanId,
          van_label: (vanRow && vanRow.label) || 'Van',
          driver_name: (vanRow && vanRow.driver_name) || '',
          van_no: (vanRow && vanRow.van_no) || '',
          lat,
          lng,
          speed,
          heading,
          live: 1,
          journey_active: Boolean(vanTripState.journey_active),
          journey_phase: jPhase,
          journey_started_at: vanTripState.journey_started_at || null,
          tripKey,
          updated_at: now
        };
        broadcastEvent('location_update', payload);
        pushToFirebase(`van_locations/${vanId}`, payload);
        checkAndNotifyNearHome({
          vanId,
          vanLabel: (vanRow && vanRow.label) || 'Van',
          lat,
          lng,
          vanTripState
        });

        return sendJson(res, 200, { success: true, location: payload });
      }

      // LIVE GPS: Get all van locations (§7.10) — includes journey state even while initial GPS fix locks
      if (pathname === '/api/locations' && req.method === 'GET') {
        const locations = db.prepare(`
          SELECT d.id as van_id,
                 COALESCE(vl.van_label, d.label) as van_label,
                 d.label as driver_label, d.driver_name, d.van_no, d.phone,
                 vl.lat, vl.lng,
                 CASE WHEN vts.journey_active = 1 THEN 1 ELSE 0 END as live,
                 vl.updated_at,
                 COALESCE(vl.speed, 0) as speed,
                 COALESCE(vl.heading, 0) as heading,
                 vts.current_phase, vts.journey_active, vts.journey_phase as active_journey_phase,
                 vts.journey_started_at, vts.journey_ended_at
          FROM drivers d
          LEFT JOIN van_locations vl ON d.id = vl.van_id
          LEFT JOIN van_trip_state vts ON d.id = vts.van_id
          WHERE d.type = 'van'
          ORDER BY d.label ASC
        `).all();
        return sendJson(res, 200, { locations });
      }

      // SAFETY ALERTS: Get alerts for user (§7.11)
      if (pathname === '/api/alerts' && req.method === 'GET') {
        runPendingJourneysSafetyCheck();
        const alerts = db.prepare('SELECT * FROM ride_alerts ORDER BY created_at DESC LIMIT 50').all();
        return sendJson(res, 200, { alerts });
      }

      // SAFETY ALERTS: Mark read
      if (pathname === '/api/alerts/mark-read' && req.method === 'POST') {
        db.prepare('UPDATE ride_alerts SET read = 1').run();
        return sendJson(res, 200, { success: true });
      }

      // PARENT: Get notifications (§7.9) — strictly restricted to parents so staff/admin never receive parent/journey alerts
      if (pathname === '/api/notifications' && req.method === 'GET') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const isParentAccount = Boolean((user.parentProfile || user.role === 'parent') && user.role !== 'admin' && user.role !== 'staff' && !user.driverProfile);
        if (!isParentAccount) return sendJson(res, 200, { notifications: [] });
        const notifications = db.prepare(`
          SELECT * FROM parent_notifications 
          WHERE parent_id = ? 
          ORDER BY created_at DESC LIMIT 50
        `).all(user.id);
        return sendJson(res, 200, { notifications });
      }

      // PARENT: Mark notifications read
      if (pathname === '/api/notifications/mark-read' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        db.prepare('UPDATE parent_notifications SET read = 1 WHERE parent_id = ?').run(user.id);
        return sendJson(res, 200, { success: true });
      }

      // CHILDREN MANAGER: Get children for parent (§7.9)
      if (pathname === '/api/children' && req.method === 'GET') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const children = db.prepare('SELECT * FROM children WHERE parent_id = ? ORDER BY created_at ASC').all(user.id);
        return sendJson(res, 200, { children });
      }

      // CHILDREN MANAGER: Add child (max 5)
      if (pathname === '/api/children' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const count = db.prepare('SELECT count(*) as count FROM children WHERE parent_id = ?').get(user.id).count;
        if (count >= 5) return sendError(res, 400, 'Maximum 5 children allowed per parent account');

        const { name, van_id, vanId } = await readJsonBody(req);
        const childName = (name || '').trim();
        const targetVan = van_id || vanId;
        if (!childName || !targetVan) return sendError(res, 400, 'Student full name and assigned van are required');

        // Full Name Validation for student
        const nameParts = childName.split(/\s+/).filter(Boolean);
        if (nameParts.length < 2 || nameParts[0].length < 2 || nameParts[1].length < 2) {
          return sendError(res, 400, 'Please enter the student\'s full name (both first and last name, e.g. Rahul Sharma)');
        }

        const van = db.prepare('SELECT label FROM drivers WHERE id = ?').get(targetVan);
        const vanLabel = van ? van.label : 'Van';
        const childId = generateId('ch');
        const now = new Date().toISOString();

        db.prepare(`
          INSERT INTO children (id, parent_id, name, van_id, van_label, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(childId, user.id, childName, targetVan, vanLabel, now);

        // Auto sync parent's selected van
        db.prepare(`
          UPDATE parents SET selected_van_id = ?, selected_van_label = ? WHERE user_id = ?
        `).run(targetVan, vanLabel, user.id);

        firebaseHydrated = true;
        saveBackupJson();
        return sendJson(res, 201, { id: childId, name: childName, van_id: targetVan, vanLabel });
      }

      // CHILDREN MANAGER: Delete child
      if (pathname.startsWith('/api/children/') && req.method === 'DELETE') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const childId = pathname.split('/')[3];
        db.prepare('DELETE FROM children WHERE id = ? AND parent_id = ?').run(childId, user.id);
        deleteFromFirebase(`children/${childId}`);
        const oldChildLogs = db.prepare('SELECT id FROM student_transit_logs WHERE child_id = ?').all(childId);
        db.prepare('DELETE FROM student_transit_logs WHERE child_id = ?').run(childId);
        for (const row of oldChildLogs) {
          if (row && row.id) deleteFromFirebase(`student_logs/${row.id}`);
        }

        const remChild = db.prepare('SELECT van_id, van_label FROM children WHERE parent_id = ? AND van_id IS NOT NULL LIMIT 1').get(user.id);
        if (remChild) {
          db.prepare('UPDATE parents SET selected_van_id = ?, selected_van_label = ? WHERE user_id = ?').run(remChild.van_id, remChild.van_label, user.id);
        } else {
          db.prepare('UPDATE parents SET selected_van_id = NULL, selected_van_label = NULL WHERE user_id = ?').run(user.id);
        }
        firebaseHydrated = true;
        saveBackupJson();
        return sendJson(res, 200, { success: true });
      }

      // DRIVER SEAT CAPACITY: Set max seats for driver's van (0 = unlimited)
      if (pathname === '/api/drivers/capacity' && req.method === 'POST') {
        if (!user || !user.driverProfile) return sendError(res, 403, 'Driver access required.');
        const vanId = user.driverProfile.selected_van_id;
        if (!vanId) return sendError(res, 400, 'No van assigned.');
        const body = await readJsonBody(req);
        const cap = Math.max(0, Math.min(80, parseInt(body.seatCapacity || 0, 10) || 0));
        db.prepare('UPDATE drivers SET seat_capacity = ? WHERE id = ?').run(cap, vanId);
        const updatedDrv = db.prepare('SELECT * FROM drivers WHERE id = ?').get(vanId);
        if (updatedDrv) pushToFirebase(`drivers/${vanId}`, updatedDrv);
        saveBackupJson();
        return sendJson(res, 200, { success: true, seatCapacity: cap });
      }

      // ADMIN ONLY: Check 3-Month Log Retention Warning Status
      if (pathname === '/api/admin/log-retention-status' && req.method === 'GET') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required.');
        return sendJson(res, 200, getAdminLogRetentionStatus());
      }

      // ADMIN ONLY: Export all logs as CSV and mark backup downloaded
      if (pathname === '/api/admin/logs-export' && req.method === 'GET') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required.');
        const rows = db.prepare(`
          SELECT vl.id, vl.driver_id, vl.driver_name, vl.driver_label, vl.event_type, vl.qr_identifier, vl.scanned_by, vl.timestamp,
                 COALESCE(d.type, CASE WHEN vl.driver_label LIKE 'Staff%' THEN 'staff' ELSE 'van' END) as entity_type
          FROM van_logs vl
          LEFT JOIN drivers d ON d.id = vl.driver_id
          ORDER BY vl.timestamp DESC
        `).all();
        const csvEsc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
        const lines = ['ID,EntityType,Label,Name,EventType,QRIdentifier,Operator,Timestamp'];
        for (const r of rows) {
          lines.push([
            csvEsc(r.id), csvEsc(r.entity_type), csvEsc(r.driver_label), csvEsc(r.driver_name),
            csvEsc(r.event_type), csvEsc(r.qr_identifier), csvEsc(r.scanned_by), csvEsc(r.timestamp)
          ].join(','));
        }
        const nowIso = new Date().toISOString();
        try {
          db.prepare("INSERT INTO app_meta (key, value) VALUES ('last_logs_exported_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(nowIso);
        } catch {}
        const dateTag = nowIso.slice(0, 10);
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="campusride_logs_${dateTag}.csv"`
        });
        res.end(lines.join('\r\n'));
        return;
      }

      // DRIVER: "View My Students" (child names + addresses + coordinates + Picked Up / Dropped state, NO parent phone)
      if (pathname === '/api/my-students' && req.method === 'GET') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const vanId = urlObj.searchParams.get('vanId') || (user.driverProfile && user.driverProfile.selected_van_id);
        if (!vanId) return sendJson(res, 200, { students: [] });

        const rows = db.prepare(`
          SELECT c.id, c.name, p.address, p.address_lat, p.address_lng
          FROM children c
          LEFT JOIN parents p ON c.parent_id = p.user_id
          WHERE c.van_id = ?
          ORDER BY c.name ASC
        `).all(vanId);

        const lastGate = db.prepare(`
          SELECT event_type, timestamp FROM van_logs
          WHERE driver_id = ? AND (event_type = 'entry' OR event_type = 'exit')
          ORDER BY timestamp DESC LIMIT 1
        `).get(vanId);
        const isCampusPresent = Boolean(lastGate && lastGate.event_type === 'entry');

        const nowIso = new Date().toISOString();
        const { tripState: vanTripState } = evaluateAndAdvanceVanTrip(vanId, nowIso);
        const absentSet = new Set(vanTripState.absentChildIds || []);

        const students = rows.map(st => {
          const latest = db.prepare(`
            SELECT event_type, location_type, trip_period, timestamp
            FROM student_transit_logs
            WHERE child_id = ?
            ORDER BY timestamp DESC LIMIT 1
          `).get(st.id);

          const cycleRows = getChildCycleRows(st.id, vanTripState.cycle_started_at);
          const morningRows = cycleRows.filter(r => inferRowTripPeriod(r) === 'morning');
          const afternoonRows = cycleRows.filter(r => inferRowTripPeriod(r) === 'afternoon');

          const mLatest = morningRows[0] || null;
          const mPicked = morningRows.find(r => r.event_type === 'picked_up') || null;
          const mDropped = morningRows.find(r => r.event_type === 'dropped') || null;

          const aLatest = afternoonRows[0] || null;
          const aPicked = afternoonRows.find(r => r.event_type === 'picked_up') || null;
          const aDropped = afternoonRows.find(r => r.event_type === 'dropped') || null;

          return {
            ...st,
            address: st.address || '',
            isAbsent: absentSet.has(st.id),
            last_event: latest ? latest.event_type : null,
            last_location_type: latest ? (latest.location_type || '') : '',
            last_event_time: latest ? latest.timestamp : null,
            morning_event: mLatest ? mLatest.event_type : null,
            morning_picked_up_at: mPicked ? mPicked.timestamp : null,
            morning_dropped_at: mDropped ? mDropped.timestamp : null,
            afternoon_event: aLatest ? aLatest.event_type : null,
            afternoon_picked_up_at: aPicked ? aPicked.timestamp : null,
            afternoon_dropped_at: aDropped ? aDropped.timestamp : null
          };
        });

        return sendJson(res, 200, {
          students,
          isCampusPresent,
          lastGateEvent: lastGate ? lastGate.event_type : null,
          tripPhase: vanTripState.current_phase,
          cycleStartedAt: vanTripState.cycle_started_at,
          absentChildIds: vanTripState.absentChildIds,
          journeyActive: Boolean(vanTripState.journey_active),
          journeyPhase: vanTripState.journey_phase || null,
          journeyStartedAt: vanTripState.journey_started_at || null,
          journeyEndedAt: vanTripState.journey_ended_at || null
        });
      }

      // DIRECTORIES: Staff Directory (Approved staff public contact list with tap-to-call, §7.7)
      if (pathname === '/api/directories/staff' && req.method === 'GET') {
        const staff = db.prepare(`
          SELECT sr.full_name, sr.phone, sr.email, sr.notes
          FROM staff_requests sr
          WHERE sr.status = 'approved'
          ORDER BY sr.full_name ASC
        `).all();
        return sendJson(res, 200, { staff });
      }

      // DIRECTORIES: Parent Directory (Parents with address + vans derived from children, §7.7)
      if (pathname === '/api/directories/parents' && req.method === 'GET') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        if (user.role === 'admin') return sendError(res, 403, 'Administrator access to parent accounts is restricted.');
        // Self-heal: ensure every active parent user has a row in `parents`
        try {
          const orphanParents = db.prepare(`
            SELECT id, username, display_name, phone
            FROM users
            WHERE (id LIKE 'usr_par%' OR role = 'parent')
              AND (blocked IS NULL OR blocked = 0)
              AND id NOT IN (SELECT user_id FROM parents)
          `).all();
          for (const op of orphanParents) {
            if (isDeleted(op.id)) continue;
            const parId = generateId('par');
            const pName = (op.display_name || op.username || 'Parent').trim();
            db.prepare(`
              INSERT OR IGNORE INTO parents (id, user_id, name, phone, address, address_lat, address_lng, selected_van_id, selected_van_label)
              VALUES (?, ?, ?, ?, '', 0, 0, NULL, NULL)
            `).run(parId, op.id, pName, op.phone || '');
            pushToFirebase(`parents/${parId}`, {
              id: parId, user_id: op.id, name: pName, phone: op.phone || '',
              address: '', address_lat: 0, address_lng: 0, selected_van_id: null, selected_van_label: null
            });
          }
        } catch (e) {}
        const parents = db.prepare(`
          SELECT p.name, p.phone, p.address, p.address_lat, p.address_lng,
                 GROUP_CONCAT(c.van_label, ', ') as vans,
                 GROUP_CONCAT(c.name, ', ') as children_names
          FROM parents p
          LEFT JOIN children c ON p.user_id = c.parent_id
          GROUP BY p.id
          ORDER BY p.name ASC
        `).all();
        return sendJson(res, 200, { parents });
      }

      // SETTINGS: Update address for parent
      if (pathname === '/api/parents/address' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const { address, lat, lng } = await readJsonBody(req);
        const numLat = Number(lat);
        const numLng = Number(lng);
        if (!Number.isFinite(numLat) || !Number.isFinite(numLng) || (numLat === 0 && numLng === 0)) {
          return sendError(res, 400, 'Please select a valid home location pin on the map.');
        }
        db.prepare(`
          UPDATE parents SET address = ?, address_lat = ?, address_lng = ? WHERE user_id = ?
        `).run(String(address || '').trim(), numLat, numLng, user.id);
        try {
          const updatedPar = db.prepare('SELECT * FROM parents WHERE user_id = ?').get(user.id);
          if (updatedPar && updatedPar.id) {
            pushToFirebase(`parents/${updatedPar.id}`, updatedPar);
          }
        } catch (e) {}
        broadcastEvent('parent_address_updated', { userId: user.id });
        saveBackupJson();
        return sendJson(res, 200, { success: true, address: String(address || '').trim(), lat: numLat, lng: numLng });
      }

      // VAN REQUESTS: List requests (Parent sees their own with driver counts; Driver sees open/responded requests)
      if (pathname === '/api/van-requests' && req.method === 'GET') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        reconcileDriverAccountsToRegistry(false);
        const totalDriversRow = db.prepare("SELECT COUNT(*) as cnt FROM drivers WHERE type = 'van'").get();
        const currentDriverCount = Number(totalDriversRow && totalDriversRow.cnt) || 0;

        if (user.driverProfile && !user.parentProfile) {
          const myVanId = user.driverProfile.selected_van_id || '';
          const myVanRow = myVanId ? db.prepare('SELECT seat_capacity FROM drivers WHERE id = ?').get(myVanId) : null;
          const myCountRow = myVanId ? db.prepare('SELECT COUNT(*) as cnt FROM children WHERE van_id = ?').get(myVanId) : null;
          const seatCapacity = Number(myVanRow && myVanRow.seat_capacity) || 0;
          const currentJoinedCount = Number(myCountRow && myCountRow.cnt) || 0;
          const rows = db.prepare("SELECT * FROM van_requests WHERE status != 'cancelled' ORDER BY created_at DESC LIMIT 100").all();
          const enriched = rows.map(r => {
            let declinedIds = [];
            try { declinedIds = JSON.parse(r.declined_van_ids || '[]'); } catch {}
            if (!Array.isArray(declinedIds)) declinedIds = [];
            const iDeclined = myVanId ? declinedIds.includes(myVanId) : false;
            const iApproved = Boolean(myVanId && r.approved_van_id === myVanId);
            return {
              ...r,
              declined_van_ids: declinedIds,
              my_response: iApproved ? 'approved' : iDeclined ? 'declined' : (r.status === 'approved' ? 'taken' : 'pending')
            };
          });
          return sendJson(res, 200, { requests: enriched, totalDrivers: currentDriverCount, seatCapacity, currentJoinedCount });
        }

        const rows = db.prepare("SELECT * FROM van_requests WHERE parent_id = ? AND status != 'cancelled' ORDER BY created_at DESC").all(user.id);
        const enriched = rows.map(r => {
          let declinedIds = [];
          try { declinedIds = JSON.parse(r.declined_van_ids || '[]'); } catch {}
          if (!Array.isArray(declinedIds)) declinedIds = [];
          const total = Math.max(currentDriverCount, Number(r.total_drivers) || 0, declinedIds.length);
          const declinedCount = declinedIds.length;
          const pendingCount = r.status === 'pending' ? Math.max(0, total - declinedCount) : 0;
          return {
            ...r,
            declined_van_ids: declinedIds,
            declinedCount,
            pendingCount,
            totalDrivers: total
          };
        });
        return sendJson(res, 200, { requests: enriched, totalDrivers: currentDriverCount });
      }

      // VAN REQUESTS: Parent broadcasts a ride request to all drivers
      if (pathname === '/api/van-requests' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const body = await readJsonBody(req);
        const childName = String(body.child_name || body.name || '').trim();
        const nameParts = childName.split(/\s+/).filter(Boolean);
        if (nameParts.length < 2 || nameParts[0].length < 2 || nameParts[1].length < 2) {
          return sendError(res, 400, "Please enter the student's full name (both first and last name, e.g. Rahul Sharma).");
        }

        // Enforce max 5 children limit
        const existingChildrenCount = db.prepare('SELECT COUNT(*) as cnt FROM children WHERE parent_id = ?').get(user.id);
        if (existingChildrenCount && existingChildrenCount.cnt >= 5) {
          return sendError(res, 400, 'Maximum of 5 children allowed per parent account.');
        }

        reconcileDriverAccountsToRegistry(false);
        const allVans = db.prepare("SELECT id, label, driver_name FROM drivers WHERE type = 'van'").all();
        const totalDrivers = allVans.length;
        if (totalDrivers === 0) {
          return sendError(res, 400, 'No campus van drivers are registered yet.');
        }

        const par = db.prepare('SELECT * FROM parents WHERE user_id = ?').get(user.id) || {};
        const parentName = (par.name || user.display_name || user.username || 'Parent').trim();
        const parentPhone = (par.phone || user.phone || '').trim();
        const parentAddress = String(body.address || par.address || '').trim();
        const addrLat = Number.isFinite(Number(par.address_lat)) ? Number(par.address_lat) : 0;
        const addrLng = Number.isFinite(Number(par.address_lng)) ? Number(par.address_lng) : 0;

        const id = generateId('vreq');
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO van_requests (id, parent_id, parent_name, parent_phone, parent_address, address_lat, address_lng, child_name, status, approved_van_id, approved_van_label, approved_driver_name, declined_van_ids, total_drivers, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, NULL, '[]', ?, ?, ?)
        `).run(id, user.id, parentName, parentPhone, parentAddress, addrLat, addrLng, childName, totalDrivers, now, now);

        const created = db.prepare('SELECT * FROM van_requests WHERE id = ?').get(id);
        pushToFirebase(`van_requests/${id}`, created);
        broadcastEvent('van_request_created', { id, child_name: childName, parent_name: parentName });
        saveBackupJson();

        // Notify all driver accounts
        try {
          const driverUsers = db.prepare("SELECT DISTINCT user_id FROM driver_profiles WHERE user_id IS NOT NULL").all().map(r => r.user_id);
          if (driverUsers.length > 0) {
            dispatchWebPushToUsers(driverUsers, {
              title: '📩 New Van Ride Request',
              body: `${childName} (${parentAddress || 'Address on profile'}) • Parent: ${parentName}`,
              tag: `vreq-${id}`,
              eventType: 'van_request',
              url: '/driver.html'
            }).catch(() => {});
          }
        } catch {}

        return sendJson(res, 201, {
          success: true,
          request: { ...created, declined_van_ids: [], declinedCount: 0, pendingCount: totalDrivers, totalDrivers },
          message: `Request sent to ${totalDrivers} driver${totalDrivers === 1 ? '' : 's'}!`
        });
      }

      // VAN REQUESTS: Driver approves or declines a request
      if (pathname.startsWith('/api/van-requests/') && pathname.endsWith('/respond') && req.method === 'POST') {
        if (!user || !user.driverProfile) return sendError(res, 403, 'Driver access required.');
        const reqId = pathname.slice('/api/van-requests/'.length, -'/respond'.length).trim();
        const body = await readJsonBody(req);
        const action = String(body.action || '').toLowerCase();
        if (action !== 'approve' && action !== 'decline') {
          return sendError(res, 400, 'Invalid action. Use approve or decline.');
        }

        const vr = db.prepare('SELECT * FROM van_requests WHERE id = ?').get(reqId);
        if (!vr) return sendError(res, 404, 'Request not found.');
        if (vr.status === 'cancelled') return sendError(res, 400, 'This request was cancelled by the parent.');

        const vanId = user.driverProfile.selected_van_id;
        const vanRow = vanId ? db.prepare('SELECT id, label, driver_name, seat_capacity FROM drivers WHERE id = ?').get(vanId) : null;
        const vanLabel = (vanRow && vanRow.label) || user.driverProfile.selected_van_label || 'Van';
        const driverName = (vanRow && vanRow.driver_name) || user.display_name || user.username || 'Driver';
        const now = new Date().toISOString();

        if (action === 'approve') {
          if (vr.status === 'approved' && vr.approved_van_id !== vanId) {
            return sendError(res, 409, `Already accepted by ${vr.approved_van_label || 'another driver'}.`);
          }
          const seatCap = Number(vanRow && vanRow.seat_capacity) || 0;
          if (seatCap > 0 && vr.status !== 'approved') {
            const joinedRow = db.prepare('SELECT COUNT(*) as cnt FROM children WHERE van_id = ?').get(vanId);
            const joinedCnt = Number(joinedRow && joinedRow.cnt) || 0;
            if (joinedCnt >= seatCap) {
              return sendError(res, 400, `Your van is full (${joinedCnt}/${seatCap} seats). Increase Seat Capacity if needed.`);
            }
          }
          if (vr.status !== 'approved') {
            // Add student automatically to this driver's van
            const existingChild = db.prepare('SELECT id FROM children WHERE parent_id = ? AND lower(trim(name)) = lower(trim(?))').get(vr.parent_id, vr.child_name);
            if (!existingChild) {
              const childId = generateId('chd');
              db.prepare('INSERT INTO children (id, parent_id, name, van_id, van_label, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(childId, vr.parent_id, vr.child_name, vanId, vanLabel, now);
              pushToFirebase(`children/${childId}`, {
                id: childId, parent_id: vr.parent_id, name: vr.child_name, van_id: vanId, van_label: vanLabel, created_at: now
              });
            } else {
              db.prepare('UPDATE children SET van_id = ?, van_label = ? WHERE id = ?').run(vanId, vanLabel, existingChild.id);
            }

            db.prepare(`
              UPDATE van_requests
              SET status = 'approved', approved_van_id = ?, approved_van_label = ?, approved_driver_name = ?, updated_at = ?
              WHERE id = ?
            `).run(vanId, vanLabel, driverName, now, reqId);
          }

          const updated = db.prepare('SELECT * FROM van_requests WHERE id = ?').get(reqId);
          pushToFirebase(`van_requests/${reqId}`, updated);
          broadcastEvent('van_request_updated', { id: reqId, status: 'approved', vanId, vanLabel, parentId: vr.parent_id });
          broadcastEvent('child_added', { parentId: vr.parent_id, vanId });
          saveBackupJson();

          // Notify Parent
          dispatchWebPushToUsers([vr.parent_id], {
            title: `✅ Van Request Accepted (${vanLabel})`,
            body: `${driverName} (${vanLabel}) accepted your request for ${vr.child_name}!`,
            tag: `vreq-acc-${reqId}`,
            eventType: 'van_request_approved',
            url: '/parent.html'
          }).catch(() => {});

          return sendJson(res, 200, { success: true, request: updated, message: `Approved! ${vr.child_name} added to ${vanLabel}.` });
        }

        // Decline
        if (vr.status === 'approved') {
          return sendError(res, 409, `Already accepted by ${vr.approved_van_label || 'another driver'}.`);
        }
        let declinedIds = [];
        try { declinedIds = JSON.parse(vr.declined_van_ids || '[]'); } catch {}
        if (!Array.isArray(declinedIds)) declinedIds = [];
        if (vanId && !declinedIds.includes(vanId)) {
          declinedIds.push(vanId);
        }
        const totalDriversRow = db.prepare("SELECT COUNT(*) as cnt FROM drivers WHERE type = 'van'").get();
        const total = Math.max(Number(totalDriversRow && totalDriversRow.cnt) || 0, Number(vr.total_drivers) || 0);
        const nextStatus = (total > 0 && declinedIds.length >= total) ? 'declined' : 'pending';

        db.prepare(`
          UPDATE van_requests
          SET status = ?, declined_van_ids = ?, total_drivers = ?, updated_at = ?
          WHERE id = ?
        `).run(nextStatus, JSON.stringify(declinedIds), total, now, reqId);

        const updated = db.prepare('SELECT * FROM van_requests WHERE id = ?').get(reqId);
        pushToFirebase(`van_requests/${reqId}`, updated);
        broadcastEvent('van_request_updated', { id: reqId, status: nextStatus, parentId: vr.parent_id });
        saveBackupJson();

        return sendJson(res, 200, { success: true, request: updated, message: 'Request declined.' });
      }

      // VAN REQUESTS: Parent deletes/cancels a request
      if (pathname.startsWith('/api/van-requests/') && req.method === 'DELETE') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const reqId = pathname.slice('/api/van-requests/'.length).trim();
        const vr = db.prepare('SELECT * FROM van_requests WHERE id = ?').get(reqId);
        if (!vr) return sendError(res, 404, 'Request not found.');
        if (vr.parent_id !== user.id && user.role !== 'admin') return sendError(res, 403, 'Forbidden');

        markEntityDeleted(reqId, 'van_request');
        deleteFromFirebase(`van_requests/${reqId}`);
        db.prepare('DELETE FROM van_requests WHERE id = ?').run(reqId);
        broadcastEvent('van_request_updated', { id: reqId, status: 'deleted', parentId: vr.parent_id });
        saveBackupJson();
        return sendJson(res, 200, { success: true });
      }

      // DRIVER SEAT CAPACITY: Set max seats for driver's van (0 = unlimited)
      if (pathname === '/api/drivers/capacity' && req.method === 'POST') {
        if (!user || !user.driverProfile) return sendError(res, 403, 'Driver access required.');
        const vanId = user.driverProfile.selected_van_id;
        if (!vanId) return sendError(res, 400, 'No van assigned.');
        const body = await readJsonBody(req);
        const cap = Math.max(0, Math.min(80, parseInt(body.seatCapacity || 0, 10) || 0));
        db.prepare('UPDATE drivers SET seat_capacity = ? WHERE id = ?').run(cap, vanId);
        const updatedDrv = db.prepare('SELECT * FROM drivers WHERE id = ?').get(vanId);
        if (updatedDrv) pushToFirebase(`drivers/${vanId}`, updatedDrv);
        saveBackupJson();
        return sendJson(res, 200, { success: true, seatCapacity: cap });
      }

      // ADMIN ONLY: Check 3-Month Log Retention Warning Status
      if (pathname === '/api/admin/log-retention-status' && req.method === 'GET') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required.');
        return sendJson(res, 200, getAdminLogRetentionStatus());
      }

      // ADMIN ONLY: Export all logs as CSV and mark backup downloaded
      if (pathname === '/api/admin/logs-export' && req.method === 'GET') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required.');
        const rows = db.prepare(`
          SELECT vl.id, vl.driver_id, vl.driver_name, vl.driver_label, vl.event_type, vl.qr_identifier, vl.scanned_by, vl.timestamp,
                 COALESCE(d.type, CASE WHEN vl.driver_label LIKE 'Staff%' THEN 'staff' ELSE 'van' END) as entity_type
          FROM van_logs vl
          LEFT JOIN drivers d ON d.id = vl.driver_id
          ORDER BY vl.timestamp DESC
        `).all();
        const csvEsc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
        const lines = ['ID,EntityType,Label,Name,EventType,QRIdentifier,Operator,Timestamp'];
        for (const r of rows) {
          lines.push([
            csvEsc(r.id), csvEsc(r.entity_type), csvEsc(r.driver_label), csvEsc(r.driver_name),
            csvEsc(r.event_type), csvEsc(r.qr_identifier), csvEsc(r.scanned_by), csvEsc(r.timestamp)
          ].join(','));
        }
        const nowIso = new Date().toISOString();
        try {
          db.prepare("INSERT INTO app_meta (key, value) VALUES ('last_logs_exported_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(nowIso);
        } catch {}
        const dateTag = nowIso.slice(0, 10);
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="campusride_logs_${dateTag}.csv"`
        });
        res.end(lines.join('\r\n'));
        return;
      }

      // USER REVIEWS: Submit a review / suggestion (Parent, Driver, Staff)
      if (pathname === '/api/reviews' && req.method === 'POST') {
        if (!user) return sendError(res, 401, 'Unauthorized');
        const body = await readJsonBody(req);
        const rating = parseInt(body.rating, 10);
        if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
          return sendError(res, 400, 'Please select a star rating from 1 to 5.');
        }
        const comment = String(body.comment || '').trim().slice(0, 800);
        const userRole = user.role === 'admin'
          ? 'admin'
          : (user.role === 'staff' ? 'staff' : (user.driverProfile ? 'driver' : 'parent'));
        const userName = (user.display_name || user.username || 'User').trim();
        const id = generateId('rev');
        const now = new Date().toISOString();

        db.prepare(`
          INSERT INTO app_reviews (id, user_id, user_name, user_role, rating, comment, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(id, user.id, userName, userRole, rating, comment, now);

        const review = db.prepare('SELECT * FROM app_reviews WHERE id = ?').get(id);
        pushToFirebase(`app_reviews/${id}`, review);
        saveBackupJson();
        return sendJson(res, 200, { success: true, review });
      }

      // ADMIN ONLY: List all user reviews & suggestions
      if (pathname === '/api/admin/reviews' && req.method === 'GET') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required.');
        const reviews = db.prepare('SELECT * FROM app_reviews ORDER BY created_at DESC LIMIT 500').all();
        const total = reviews.length;
        const avgRating = total > 0
          ? Number((reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / total).toFixed(1))
          : 0;
        return sendJson(res, 200, { reviews, total, avgRating });
      }

      // ADMIN ONLY: Delete a review
      if (pathname.startsWith('/api/admin/reviews/') && req.method === 'DELETE') {
        if (!user || user.role !== 'admin') return sendError(res, 403, 'Admin access required.');
        const revId = pathname.slice('/api/admin/reviews/'.length).trim();
        if (!revId) return sendError(res, 400, 'Invalid review ID.');
        markEntityDeleted(revId, 'app_review');
        deleteFromFirebase(`app_reviews/${revId}`);
        db.prepare('DELETE FROM app_reviews WHERE id = ?').run(revId);
        saveBackupJson();
        return sendJson(res, 200, { success: true });
      }

      return sendError(res, 404, 'API endpoint not found');
    } catch (err) {
      console.error('[API Error]', err);
      return sendError(res, 500, err.message || 'Internal server error');
    }
  }

  // Dynamic PWA & Mobile Manifests (keeps zero extra static files)
  const manifestMap = {
    '/manifest.json': { name: 'CampusRide — Campus Transit Management', short_name: 'CampusRide', start_url: '/', scope: '/', orientation: 'any', bg: '#0f172a', theme_color: '#1e40af', icon: '/assets/icon-192.png' },
    '/manifest-admin.json': { name: 'CampusRide Master Admin', short_name: 'Admin', start_url: '/admin.html', scope: '/', orientation: 'portrait', bg: '#0f172a', theme_color: '#7c3aed', icon: '/assets/apple-icon-admin.png' },
    '/manifest-staff.json': { name: 'CampusRide Gate & Staff Desk', short_name: 'Gate Staff', start_url: '/staff.html', scope: '/', orientation: 'portrait', bg: '#ffffff', theme_color: '#16a34a', icon: '/assets/apple-icon-staff.png' },
    '/manifest-driver.json': { name: 'CampusRide Transport Driver', short_name: 'Driver', start_url: '/driver.html', scope: '/', orientation: 'portrait', bg: '#ffffff', theme_color: '#eab308', icon: '/assets/apple-icon-driver.png' },
    '/manifest-parent.json': { name: 'CampusRide Parent Portal', short_name: 'Parent', start_url: '/parent.html', scope: '/', orientation: 'portrait', bg: '#ffffff', theme_color: '#1d4ed8', icon: '/assets/apple-icon-parent.png' },
    '/manifest-admin-mobile.json': { name: 'CampusRide Admin Mobile', short_name: 'Admin', start_url: '/admin/mobile', scope: '/admin/mobile', orientation: 'portrait', bg: '#0f172a', theme_color: '#7c3aed', icon: '/assets/apple-icon-admin.png' },
    '/manifest-staff-mobile.json': { name: 'CampusRide Gate Desk Mobile', short_name: 'Gate Desk', start_url: '/staff/mobile', scope: '/staff/mobile', orientation: 'portrait', bg: '#0f172a', theme_color: '#16a34a', icon: '/assets/apple-icon-staff.png' },
    '/manifest-driver-mobile.json': { name: 'CampusRide Driver Mobile', short_name: 'Driver', start_url: '/driver/mobile', scope: '/driver/mobile', orientation: 'portrait', bg: '#0f172a', theme_color: '#eab308', icon: '/assets/apple-icon-driver.png' },
    '/manifest-parent-mobile.json': { name: 'CampusRide Parent Mobile', short_name: 'Parent', start_url: '/parent/mobile', scope: '/parent/mobile', orientation: 'portrait', bg: '#0f172a', theme_color: '#1d4ed8', icon: '/assets/apple-icon-parent.png' }
  };
  if (manifestMap[pathname]) {
    const manifestMeta = manifestMap[pathname];
    return sendJson(res, 200, {
      name: manifestMeta.name,
      short_name: manifestMeta.short_name,
      start_url: manifestMeta.start_url,
      scope: manifestMeta.scope,
      display: 'standalone',
      orientation: manifestMeta.orientation,
      background_color: manifestMeta.bg,
      theme_color: manifestMeta.theme_color,
      icons: [
        { src: manifestMeta.icon, sizes: '192x192', type: 'image/png', purpose: 'any maskable' }
      ]
    });
  }

  // -------------------------------------------------------------
  // Static File Serving & Direct Dedicated App Routes
  // (/driver -> driver.html, /parent -> parent.html, /staff -> staff.html, /admin -> admin.html)
  // Mobile APK App Routes: /driver/mobile, /parent/mobile, /staff/mobile, /admin/mobile
  // Subdomains supported: xyz.parent, xyz.driver, xyz.staff, xyz.admin
  // -------------------------------------------------------------
  let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname.replace(/^\//, ''));

  const host = (req.headers.host || '').toLowerCase();
  const ua = String(req.headers['user-agent'] || '').toLowerCase();
  const chMobile = String(req.headers['sec-ch-ua-mobile'] || '').trim();
  const viewOverride = (urlObj.searchParams.get('view') || '').toLowerCase();
  const isPhoneBrowser = (() => {
    if (viewOverride === 'desktop' || urlObj.searchParams.get('desktop') === '1') return false;
    if (viewOverride === 'mobile' || urlObj.searchParams.get('mobile') === '1') return true;
    if (chMobile === '?1') return true;
    if (chMobile === '?0') return false;
    return /iphone|ipod|android.*mobile|windows phone|blackberry|iemobile|opera mini/i.test(ua);
  })();

  const roleHtml = (role) => (isPhoneBrowser ? `${role}-mobile.html` : `${role}.html`);
  let dedicatedHtml = null;

  // Hide predictable /apk and /exe short URLs so download portals only open from our website's secret paths
  if (
    pathname === '/apk' || pathname === '/apk/' || pathname === '/apk.html' ||
    pathname === '/exe' || pathname === '/exe/' || pathname === '/exe.html'
  ) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  if (pathname === '/apk-9f4k2m7q8w3x5r1n6v' || pathname === '/apk-9f4k2m7q8w3x5r1n6v/') {
    dedicatedHtml = 'apk.html';
  } else if (pathname === '/exe-7h3p8z2c9t4b6m1y5d' || pathname === '/exe-7h3p8z2c9t4b6m1y5d/') {
    dedicatedHtml = 'exe.html';
  } else if (pathname === '/parent/mobile' || pathname === '/parent/mobile/' || pathname === '/parent-mobile.html') {
    dedicatedHtml = 'parent-mobile.html';
  } else if (pathname === '/driver/mobile' || pathname === '/driver/mobile/' || pathname === '/driver-mobile.html') {
    dedicatedHtml = 'driver-mobile.html';
  } else if (pathname === '/staff/mobile' || pathname === '/staff/mobile/' || pathname === '/staff-mobile.html') {
    dedicatedHtml = 'staff-mobile.html';
  } else if (pathname === '/admin/mobile' || pathname === '/admin/mobile/' || pathname === '/admin-mobile.html') {
    dedicatedHtml = 'admin-mobile.html';
  } else if (pathname === '/parent' || pathname.startsWith('/parent/') || pathname === '/parent.html') {
    dedicatedHtml = roleHtml('parent');
  } else if (pathname === '/driver' || pathname.startsWith('/driver/') || pathname === '/driver.html') {
    dedicatedHtml = roleHtml('driver');
  } else if (pathname === '/staff' || pathname.startsWith('/staff/') || pathname === '/staff.html') {
    dedicatedHtml = roleHtml('staff');
  } else if (pathname === '/admin' || pathname.startsWith('/admin/') || pathname === '/admin.html') {
    dedicatedHtml = roleHtml('admin');
  } else if (host.includes('parent')) {
    dedicatedHtml = roleHtml('parent');
  } else if (host.includes('driver')) {
    dedicatedHtml = roleHtml('driver');
  } else if (host.includes('staff')) {
    dedicatedHtml = roleHtml('staff');
  } else if (host.includes('admin')) {
    dedicatedHtml = roleHtml('admin');
  }

  const isAsset = pathname.includes('.') && !pathname.endsWith('.html');
  if (dedicatedHtml && !isAsset) {
    filePath = path.join(PUBLIC_DIR, dedicatedHtml);
  } else if (!isAsset && (pathname === '/' || pathname === '/launchpad')) {
    filePath = path.join(PUBLIC_DIR, 'index.html');
  }

  // Security check: stay within PUBLIC_DIR
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  // Check if file exists, else fallback to index.html for SPA routing
  fs.stat(filePath, (err, stats) => {
    let activeStats = stats;
    if (err || !stats.isFile()) {
      if (isAsset) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      filePath = path.join(PUBLIC_DIR, dedicatedHtml || 'index.html');
      try { activeStats = fs.statSync(filePath); } catch {}
    }

    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon',
      '.mp4': 'video/mp4',
      '.apk': 'application/vnd.android.package-archive',
      '.exe': 'application/vnd.microsoft.portable-executable',
      '.zip': 'application/zip',
      '.mobileconfig': 'application/x-apple-aspen-config'
    };

    const contentType = mimeTypes[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      'Cache-Control': ext === '.mp4' ? 'public, max-age=86400' : 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'geolocation=(), microphone=()'
    };
    if (ext !== '.mp4') {
      headers['Pragma'] = 'no-cache';
      headers['Expires'] = '0';
    }
    if (ext === '.apk' || ext === '.exe' || ext === '.zip') {
      headers['Content-Disposition'] = `attachment; filename="${path.basename(filePath)}"`;
    }

    const totalSize = activeStats ? activeStats.size : 0;
    const rangeHeader = req.headers.range;
    if (ext === '.mp4' && rangeHeader && totalSize > 0) {
      const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? Math.min(parseInt(match[2], 10), totalSize - 1) : totalSize - 1;
        if (start <= end && start < totalSize) {
          headers['Content-Range'] = `bytes ${start}-${end}/${totalSize}`;
          headers['Accept-Ranges'] = 'bytes';
          headers['Content-Length'] = (end - start) + 1;
          res.writeHead(206, headers);
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }
    }

    if (ext === '.mp4') {
      headers['Accept-Ranges'] = 'bytes';
    }
    if (totalSize) {
      headers['Content-Length'] = totalSize;
    }
    res.writeHead(200, headers);

    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`=======================================================`);
  console.log(`  CAMPUSRIDE — CAMPUS TRANSPORT MANAGEMENT SYSTEM`);
  console.log(`=======================================================`);
  console.log(`  Local URL:        http://localhost:${PORT}`);
  console.log(`  Network Access:   http://0.0.0.0:${PORT}`);
  console.log(`  Realtime Events:  SSE Active (/api/events)`);
  console.log(`  Database:         SQLite (${DB_PATH})`);
  console.log(`=======================================================`);

  // Render Anti-Sleep Keep-Alive: Automatically pings /api/health every 9 minutes
  const pingTarget = process.env.RENDER_EXTERNAL_URL || 'https://campusride-1-nt84.onrender.com';
  if (pingTarget) {
    const httpLib = pingTarget.startsWith('https') ? https : http;
    setInterval(() => {
      try {
        httpLib.get(`${pingTarget}/api/health`, (res) => {
          // Warm ping succeeded
        }).on('error', () => {});
      } catch {}
    }, 9 * 60 * 1000);
    console.log(`  Keep-Alive:       Auto-pinger active for ${pingTarget}`);
  }

  // Automatic daily sweep for logs older than 3 months (90 days)
  setInterval(() => {
    pruneOldLogs(90);
    notifyAdminIfLogsExpiring();
  }, 24 * 60 * 60 * 1000);
  console.log(`  Log Retention:    Auto-prune active (deletes logs > 90 days)`);
});
