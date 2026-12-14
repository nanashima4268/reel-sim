export type SafariPlatform = 'mobile' | 'mac';

export function safariPlatform(ua: string, touches: number): SafariPlatform | null {
  if (!/Version\/[\d.]+.*Safari\//.test(ua) || /Chrome|Chromium|CriOS|FxiOS|Edg|OPiOS|DuckDuckGo|GSA\//i.test(ua)) return null;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touches > 1)) return 'mobile';
  return /Macintosh/.test(ua) ? 'mac' : null;
}

// Allow for scheduling jitter near 120 Hz. One slow load or tab switch isn't a sustained limit.
export function slowSamples(previous: number, fps: number, elapsed: number) {
  return fps > 0 && fps < 110 && elapsed >= 1000 && elapsed < 1800 ? Math.min(5, previous + 1) : 0;
}
