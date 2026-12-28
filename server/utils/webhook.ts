import net from 'net';
import { CommunitySettings } from '../types';

function isPrivateOrLoopbackIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // private RFC1918
  if (a === 192 && b === 168) return true; // private RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrLoopbackIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // unique local fc00::/7
  if (
    lower.startsWith('fe8') ||
    lower.startsWith('fe9') ||
    lower.startsWith('fea') ||
    lower.startsWith('feb')
  ) {
    return true; // link-local fe80::/10
  }
  if (lower.startsWith('::ffff:')) {
    const mappedV4 = lower.slice('::ffff:'.length);
    if (net.isIPv4(mappedV4)) return isPrivateOrLoopbackIPv4(mappedV4);
  }
  return false;
}

/**
 * Validates that a webhook URL uses HTTPS and does not target localhost,
 * internal cloud metadata hosts, or private IP ranges (SSRF protection).
 */
export function isValidWebhookUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;

  const rawHost = parsed.hostname.toLowerCase();
  if (!rawHost) return false;

  // Strip IPv6 brackets if present
  const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'metadata'
  ) {
    return false;
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    return !isPrivateOrLoopbackIPv4(host);
  }
  if (ipVersion === 6) {
    return !isPrivateOrLoopbackIPv6(host);
  }

  // Require at least one dot for a public domain name
  if (!host.includes('.')) return false;

  return true;
}

/**
 * Dispatches an outbound JSON webhook compatible with Slack, Discord, and generic
 * HTTP receivers. Enforces HTTPS + SSRF protection and a 4-second timeout.
 * Never throws; returns true if the remote server responded with HTTP 2xx.
 */
export async function dispatchWebhook(
  settings: CommunitySettings,
  event: string,
  payload: Record<string, unknown>
): Promise<boolean> {
  const url = (settings.webhookUrl || '').trim();
  if (!url || !isValidWebhookUrl(url)) {
    return false;
  }

  const enabledEvents = Array.isArray(settings.webhookEvents) ? settings.webhookEvents : [];
  if (!enabledEvents.includes(event)) {
    return false;
  }

  const community = settings.communityName || 'NanCommunity';
  const summaryText =
    typeof payload.summary === 'string' && payload.summary.trim()
      ? payload.summary.trim()
      : `[${community}] ${event}: ${String(payload.title || 'Community update')}`;

  const body = {
    text: summaryText,
    event,
    community,
    data: payload,
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'NanCommunity-Webhook/2.0',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    return response.ok;
  } catch (err) {
    console.warn(`[Webhook] Delivery failed for event "${event}":`, err instanceof Error ? err.message : err);
    return false;
  } finally {
    clearTimeout(timeout);
  }
}
