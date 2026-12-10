import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

/**
 * Thumbnail proxy: browsers may not reach overseas image CDNs (e.g. i.ytimg.com)
 * even when the backend's yt-dlp works through a proxy. This service fetches
 * thumbnails server-side (direct first, proxy as fallback), caches them on disk,
 * and serves them to the frontend from the same origin.
 */

// Only well-known video-platform image hosts are allowed (SSRF/abuse guard)
const ALLOWED_HOST_SUFFIXES = [
  'ytimg.com',
  'youtube.com',
  'youtu.be',
  'googlevideo.com',
  'bilibili.com',
  'bilibili.tv',
  'hdslb.com',
  'bstarstatic.com',
  'vimeo.com',
  'vimeocdn.com',
  'tiktok.com',
  'tiktokcdn.com',
  'cdninstagram.com',
  'fbcdn.net',
  'twimg.com',
  'x.com',
];

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export class ThumbnailError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function validateThumbUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new ThumbnailError('INVALID_INPUT', 'url 参数无效');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new ThumbnailError('INVALID_INPUT', '仅支持 http/https 图片地址');
  }
  const host = u.hostname.toLowerCase();
  // Defense-in-depth: never allow raw IP literals / localhost-ish hosts
  if (
    /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === 'metadata.google.internal' ||
    /^[0-9a-f:.]*:[0-9a-f:.]*$/.test(host) // ipv6 literals contain ':'
  ) {
    throw new ThumbnailError('FORBIDDEN', '图片域名不在允许列表中');
  }
  const allowed = ALLOWED_HOST_SUFFIXES.some(
    (h) => host === h || host.endsWith('.' + h)
  );
  if (!allowed) {
    throw new ThumbnailError('FORBIDDEN', '图片域名不在允许列表中');
  }
  return u;
}

/** Try direct first, then with proxy. Returns true on success. */
function fetchImageTo(url: string, dest: string, proxy: string): Promise<boolean> {
  const proxies: (string | undefined)[] = [''];
  if (proxy) proxies.push(proxy);

  const run = (args: string[]) =>
    new Promise<{ code: number; redirect: string }>((resolve) => {
      let child: ReturnType<typeof spawn>;
      try {
        child = spawn('curl', args, {
          stdio: ['ignore', 'pipe', 'ignore'],
        });
      } catch {
        resolve({ code: -1, redirect: '' });
        return;
      }
      let out = '';
      child.stdout?.on('data', (d) => (out += String(d)));
      let settled = false;
      const finish = (v: { code: number; redirect: string }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        // -w output: "<http_code> <redirect_url>"
        const m = out.trim().match(/^(\d{3})\s*(.*)$/);
        resolve(m ? { code: Number(m[1]), redirect: m[2].trim() } : { code: -1, redirect: '' });
      };
      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {}
        finish({ code: -1, redirect: '' });
      }, 15000);
      child.on('error', () => finish({ code: -1, redirect: '' }));
      child.on('close', () => finish({ code: -1, redirect: '' }));
    });

  const runOnce = async (startUrl: string, pxy?: string) => {
    // Follow redirects MANUALLY (max 3 hops) re-validating every hop against
    // the host whitelist — curl -L would follow redirects to arbitrary hosts.
    let current = startUrl;
    for (let hop = 0; hop <= 3; hop++) {
      const r = await run(thumbCurlArgs(current, dest, pxy));
      if (r.code >= 200 && r.code < 300) {
        const size = safeSize(dest);
        return size > 100 && looksLikeImage(dest);
      }
      if (r.code >= 300 && r.code < 400 && r.redirect) {
        let next: URL;
        try {
          next = new URL(r.redirect, current);
        } catch {
          return false;
        }
        try {
          validateThumbUrl(next.toString()); // re-check whitelist on every hop
        } catch {
          return false;
        }
        if (hop === 3) return false;
        current = next.toString();
        continue;
      }
      return false;
    }
    return false;
  };

  return (async () => {
    for (const pxy of proxies) {
      if (await runOnce(url, pxy || undefined)) return true;
      safeUnlink(dest);
    }
    return false;
  })();
}

function thumbCurlArgs(url: string, dest: string, proxy?: string): string[] {
  // NOTE: no -L here; redirects are followed manually with revalidation
  const args = ['-s', '--max-time', '12', '--max-filesize', String(MAX_IMAGE_BYTES), '-w', '%{http_code} %{redirect_url}'];
  if (proxy) args.push('-x', proxy);
  args.push('-o', dest, url);
  return args;
}

function safeSize(p: string): number {
  try {
    return fs.statSync(p).size;
  } catch {
    return 0;
  }
}

function safeUnlink(p: string): void {
  try {
    fs.unlinkSync(p);
  } catch {
    /* ignore */
  }
}

/** Magic-bytes sniff: reject HTML/JSON error pages saved with --fail-less paths */
function looksLikeImage(p: string): boolean {
  try {
    const fd = fs.openSync(p, 'r');
    const buf = Buffer.alloc(12);
    fs.readSync(fd, buf, 0, 12, 0);
    fs.closeSync(fd);
    if (buf[0] === 0xff && buf[1] === 0xd8) return true; // jpeg
    if (buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') return true;
    if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return true;
    if (buf.slice(0, 6).toString('ascii').startsWith('GIF8')) return true;
    return false;
  } catch {
    return false;
  }
}

export function sniffContentType(p: string): string {
  try {
    const fd = fs.openSync(p, 'r');
    const buf = Buffer.alloc(12);
    fs.readSync(fd, buf, 0, 12, 0);
    fs.closeSync(fd);
    if (buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') return 'image/png';
    if (buf.slice(0, 4).toString() === 'RIFF') return 'image/webp';
    if (buf.slice(0, 6).toString('ascii').startsWith('GIF8')) return 'image/gif';
  } catch {
    /* fall through */
  }
  return 'image/jpeg';
}

/**
 * Get a local cache path for the thumbnail URL, downloading if missing.
 * For YouTube URLs, falls back to the canonical hqdefault.jpg when the
 * original (often locale-localized) URL 404s.
 */
export async function getThumbnailFile(
  rawUrl: string,
  cacheDir: string,
  proxy: string
): Promise<string> {
  fs.mkdirSync(cacheDir, { recursive: true });
  const key = crypto.createHash('sha1').update(rawUrl).digest('hex');
  const dest = path.join(cacheDir, key + '.img');

  if (safeSize(dest) > 100 && looksLikeImage(dest)) return dest;
  safeUnlink(dest);

  const candidates = [rawUrl];
  // i.ytimg.com/vi_lc/<id>/maxresdefault_en.jpg style URLs may 404 → canonical fallback
  const yt = rawUrl.match(/ytimg\.com\/vi[a-z_]*\/([\w-]{6,})\//i);
  if (yt) {
    candidates.push(`https://i.ytimg.com/vi/${yt[1]}/hqdefault.jpg`);
    candidates.push(`https://i.ytimg.com/vi/${yt[1]}/mqdefault.jpg`);
  }

  for (const cand of candidates) {
    if (await fetchImageTo(cand, dest, proxy)) return dest;
  }
  safeUnlink(dest);
  throw new ThumbnailError('THUMB_FETCH_FAILED', '无法获取缩略图', 404);
}
