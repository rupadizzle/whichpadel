import { SITEMAP_GROUPS, renderGroup } from '../../lib/sitemap.js';

export function getStaticPaths() {
  return SITEMAP_GROUPS.map(group => ({ params: { group } }));
}

export function GET({ params }) {
  return new Response(renderGroup(params.group), { headers: { 'Content-Type': 'application/xml' } });
}
