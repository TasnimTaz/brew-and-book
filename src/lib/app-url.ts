const LOCAL_URL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/i;

/**
 * Public base URL for callbacks, SMS links, and emails.
 * Prefer NEXT_PUBLIC_APP_URL, but never fall back to localhost in a deployed
 * environment. Render exposes RENDER_EXTERNAL_URL automatically.
 */
export function appUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || '').trim();
  if (configured && !LOCAL_URL.test(configured)) {
    return configured.replace(/\/+$/, '');
  }

  const renderUrl = (process.env.RENDER_EXTERNAL_URL || '').trim();
  if (renderUrl) {
    return renderUrl.replace(/\/+$/, '');
  }

  return (configured || 'http://localhost:3000').replace(/\/+$/, '');
}
