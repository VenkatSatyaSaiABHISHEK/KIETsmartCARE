import crypto from "crypto";

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

let cachedToken: { token: string; expiresAt: number } | null = null;

function getServiceAccount(): ServiceAccount | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        return {
          ...parsed,
          private_key: String(parsed.private_key).replace(/\\n/g, "\n"),
        };
      }
    } catch {
      // fall through to individual env vars
    }
  }

  const project_id = process.env.FIREBASE_PROJECT_ID;
  const client_email = process.env.FIREBASE_CLIENT_EMAIL;
  const private_key = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (project_id && client_email && private_key) {
    return { project_id, client_email, private_key };
  }
  return null;
}

async function getFcmAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt > now + 60) {
    return cachedToken.token;
  }

  const tokenUri = sa.token_uri || "https://oauth2.googleapis.com/token";
  const b64 = (obj: object) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: tokenUri,
    exp: now + 3600,
    iat: now,
  })}`;

  const signature = crypto
    .createSign("RSA-SHA256")
    .update(unsigned)
    .sign(sa.private_key, "base64url");

  const res = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${unsigned}.${signature}`,
  });
  const json = await res.json();
  if (!res.ok || !json.access_token) {
    throw new Error(`FCM OAuth error: ${json.error_description || json.error || res.status}`);
  }

  cachedToken = {
    token: json.access_token,
    expiresAt: now + (Number(json.expires_in) || 3600),
  };
  return cachedToken.token;
}

export interface PushPayload {
  to: string;
  title?: string;
  body?: string;
  sound?: string;
  channelId?: string;
  dataOnly?: boolean;
  data?: Record<string, string>;
}

/**
 * Sends push notifications directly via Firebase FCM HTTP v1 for native FCM tokens,
 * and falls back to Expo Push API for legacy ExponentPushToken[...] tokens.
 */
export async function dispatchPushMessages(messages: PushPayload[]): Promise<{
  fcmSent: number;
  expoSent: number;
  errors: string[];
}> {
  const fcmMessages = messages.filter((m) => m.to && !m.to.startsWith("ExponentPushToken["));
  const expoMessages = messages.filter((m) => m.to && m.to.startsWith("ExponentPushToken["));
  const errors: string[] = [];
  let fcmSent = 0;
  let expoSent = 0;

  if (fcmMessages.length > 0) {
    const sa = getServiceAccount();
    if (!sa) {
      errors.push("Missing FIREBASE_SERVICE_ACCOUNT_JSON on server");
    } else {
      const accessToken = await getFcmAccessToken(sa);
      const endpoint = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

      await Promise.all(
        fcmMessages.map(async (msg) => {
          try {
            const fcmBody: any = {
              message: {
                token: msg.to,
                data: msg.data || {},
                android: {
                  priority: "HIGH",
                },
              },
            };
            if (!msg.dataOnly && (msg.title || msg.body)) {
              fcmBody.message.notification = {
                title: msg.title || "",
                body: msg.body || "",
              };
              fcmBody.message.android.notification = {
                channel_id: msg.channelId || "kiet_medicine_reminders_v5",
                sound: msg.sound || "chime_reminder",
                default_vibrate_timings: true,
                notification_priority: "PRIORITY_MAX",
              };
            }

            const r = await fetch(endpoint, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(fcmBody),
            });
            if (r.ok) {
              fcmSent += 1;
            } else {
              const errText = await r.text().catch(() => String(r.status));
              errors.push(`FCM ${r.status}: ${errText}`);
            }
          } catch (e: any) {
            errors.push(e?.message || "FCM send failed");
          }
        })
      );
    }
  }

  if (expoMessages.length > 0) {
    const CHUNK_SIZE = 100;
    for (let i = 0; i < expoMessages.length; i += CHUNK_SIZE) {
      const chunk = expoMessages.slice(i, i + CHUNK_SIZE).map((m) => ({
        to: m.to,
        ...(m.title ? { title: m.title } : {}),
        ...(m.body ? { body: m.body } : {}),
        ...(m.sound ? { sound: m.sound } : {}),
        ...(m.channelId ? { channelId: m.channelId } : {}),
        priority: "high",
        ...(!m.title && !m.body ? { _contentAvailable: true } : {}),
        data: m.data || {},
      }));
      try {
        const res = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Accept-Encoding": "gzip, deflate",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(chunk),
        });
        if (res.ok) expoSent += chunk.length;
      } catch (e: any) {
        errors.push(e?.message || "Expo send failed");
      }
    }
  }

  return { fcmSent, expoSent, errors };
}
