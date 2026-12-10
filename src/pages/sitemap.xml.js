import { renderIndex } from '../lib/sitemap.js';

export function GET() {
  return new Response(renderIndex(), { headers: { 'Content-Type': 'application/xml' } });
}
