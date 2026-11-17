import { Platform } from '../types';

interface PlatformPattern {
  platform: Platform;
  patterns: RegExp[];
  extractId: (url: string) => string | null;
}

const PLATFORMS: PlatformPattern[] = [
  {
    platform: 'youtube',
    patterns: [
      /^https?:\/\/(www\.)?youtube\.com\/watch\?v=[\w-]+/i,
      /^https?:\/\/youtu\.be\/[\w-]+/i,
      /^https?:\/\/(www\.)?youtube\.com\/shorts\/[\w-]+/i,
      /^https?:\/\/m\.youtube\.com\/watch\?v=[\w-]+/i,
    ],
    extractId: (url: string) => {
      const m1 = url.match(/[?&]v=([\w-]+)/);
      if (m1) return m1[1];
      const m2 = url.match(/youtu\.be\/([\w-]+)/);
      if (m2) return m2[1];
      const m3 = url.match(/shorts\/([\w-]+)/);
      if (m3) return m3[1];
      return null;
    },
  },
  {
    platform: 'bilibili',
    patterns: [
      /^https?:\/\/(www\.)?bilibili\.com\/video\/[a-zA-Z0-9]+/i,
      /^https?:\/\/b23\.tv\/[a-zA-Z0-9]+/i,
      /^https?:\/\/m\.bilibili\.com\/video\/[a-zA-Z0-9]+/i,
    ],
    extractId: (url: string) => {
      const m = url.match(/video\/([a-zA-Z0-9]+)/);
      if (m) return m[1];
      const m2 = url.match(/b23\.tv\/([a-zA-Z0-9]+)/);
      if (m2) return m2[1];
      return null;
    },
  },
  {
    platform: 'vimeo',
    patterns: [
      /^https?:\/\/(www\.)?vimeo\.com\/\d+/i,
      /^https?:\/\/player\.vimeo\.com\/video\/\d+/i,
    ],
    extractId: (url: string) => {
      const m = url.match(/vimeo\.com\/(\d+)/);
      if (m) return m[1];
      const m2 = url.match(/video\/(\d+)/);
      if (m2) return m2[1];
      return null;
    },
  },
  {
    platform: 'x',
    patterns: [
      /^https?:\/\/(www\.)?twitter\.com\/\w+\/status\/\d+/i,
      /^https?:\/\/(www\.)?x\.com\/\w+\/status\/\d+/i,
      /^https?:\/\/t\.co\/[\w]+/i,
      /^https?:\/\/mobile\.twitter\.com\/\w+\/status\/\d+/i,
    ],
    extractId: (url: string) => {
      const m = url.match(/status\/(\d+)/);
      if (m) return m[1];
      return null;
    },
  },
  {
    platform: 'tiktok',
    patterns: [
      /^https?:\/\/(www\.)?tiktok\.com\/@[\w.-]+\/video\/\d+/i,
      /^https?:\/\/vm\.tiktok\.com\/[\w]+/i,
      /^https?:\/\/m\.tiktok\.com\/v\/\d+/i,
      /^https?:\/\/(www\.)?tiktok\.com\/t\/[\w]+/i,
    ],
    extractId: (url: string) => {
      const m = url.match(/video\/(\d+)/);
      if (m) return m[1];
      const m2 = url.match(/v\/(\d+)/);
      if (m2) return m2[1];
      return null;
    },
  },
  {
    platform: 'instagram',
    patterns: [
      /^https?:\/\/(www\.)?instagram\.com\/p\/[\w-]+/i,
      /^https?:\/\/(www\.)?instagram\.com\/reel\/[\w-]+/i,
      /^https?:\/\/(www\.)?instagram\.com\/reels\/[\w-]+/i,
      /^https?:\/\/instagr\.am\/p\/[\w-]+/i,
    ],
    extractId: (url: string) => {
      const m = url.match(/\/(p|reel|reels)\/([\w-]+)/);
      if (m) return m[2];
      return null;
    },
  },
];

export interface DetectionResult {
  platform: Platform;
  id: string;
  valid: boolean;
}

export function detectPlatform(url: string): DetectionResult {
  if (!url || typeof url !== 'string') {
    return { platform: 'unknown', id: '', valid: false };
  }

  const trimmed = url.trim();
  for (const p of PLATFORMS) {
    if (p.patterns.some((rx) => rx.test(trimmed))) {
      const id = p.extractId(trimmed);
      return { platform: p.platform, id: id ?? '', valid: !!id };
    }
  }
  return { platform: 'unknown', id: '', valid: false };
}

export function isValidUrl(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

export const PLATFORM_NAMES: Record<Platform, string> = {
  youtube: 'YouTube',
  bilibili: 'Bilibili',
  vimeo: 'Vimeo',
  x: 'X (Twitter)',
  tiktok: 'TikTok',
  instagram: 'Instagram',
  unknown: 'Unknown',
};