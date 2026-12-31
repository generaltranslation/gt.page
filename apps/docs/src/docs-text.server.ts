import { byPath, guides } from './guides';
import { productIds, products } from './navigation';

function docsIndex(origin: string) {
  const lines = ['# GT Page and gt-grader documentation'];
  for (const product of productIds) {
    lines.push('', '## ' + products[product].name, '');
    for (const guide of guides) {
      if (guide.product !== product) continue;
      lines.push(
        `- [${guide.title}](${origin}/${guide.path}.md): ${guide.description}`
      );
    }
  }
  return lines.join('\n') + '\n';
}

export function docsText(path: string, request: Request) {
  if (path === 'llms.txt') {
    return new Response(docsIndex(new URL(request.url).origin));
  }
  if (path === 'llms-full.txt') {
    return new Response(guides.map((guide) => guide.markdown).join('\n'));
  }
  if (path.endsWith('.md')) {
    const guide = byPath.get(path.slice(0, -3));
    return guide
      ? new Response(guide.markdown)
      : new Response('Page not found', { status: 404 });
  }
}
