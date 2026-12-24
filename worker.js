// ZonCompare Cloudflare Worker — Static Site + Security Headers
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = decodeURIComponent(url.pathname);

    // Block accidental access to dotfiles or runtime state
    if (pathname.includes('/.') || pathname.startsWith('/automation/data') || pathname.startsWith('/automation/.env')) {
      return new Response('Forbidden', { status: 403 });
    }

    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('X-Frame-Options', 'SAMEORIGIN');

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  }
};
