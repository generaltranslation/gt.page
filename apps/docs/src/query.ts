import type { Guide } from './guides.ts';
import { products } from './navigation.ts';

export function searchGuides(guides: Guide[], query: string) {
  const tokens = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const terms = tokens.filter(
    (word) => !/^(how|do|i|can|my|a|the|to|is|are|where|what)$/.test(word)
  );
  const words = terms.length ? terms : tokens;
  return guides
    .flatMap((guide) => {
      const name = products[guide.product].name;
      const title = guide.title.toLowerCase();
      const matches = (text: string) =>
        words.every((word) => text.toLowerCase().includes(word));
      if (matches(title))
        return [{ guide, title: guide.title, hash: '', score: 0 }];
      const heading = guide.sections.find((s) => matches(s.title));
      if (heading)
        return [{ guide, title: heading.title, hash: heading.id, score: 1 }];
      if (matches([name, title, guide.description].join(' ')))
        return [{ guide, title: guide.title, hash: '', score: 2 }];
      const section = guide.sections.find((s) =>
        matches([name, title, s.title, s.text].join(' '))
      );
      if (section)
        return [
          {
            guide,
            title: section.title,
            hash: section.id,
            score: 3,
          },
        ];
      if (matches(guide.markdown))
        return [{ guide, title: guide.title, hash: '', score: 4 }];
      return [];
    })
    .sort((a, b) => a.score - b.score);
}
