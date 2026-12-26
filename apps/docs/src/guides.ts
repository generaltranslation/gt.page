import type { compileGuide } from '../markdown';
import { paths } from './navigation';

const files = import.meta.glob<ReturnType<typeof compileGuide>>(
  '../content/*/*.md',
  {
    query: '?guide',
    eager: true,
    import: 'default',
  }
);

export const guides = paths.map((item) => {
  const content = files['../content/' + item.file];
  if (!content) throw new Error('Missing guide ' + item.file);
  return {
    ...item,
    ...content,
    label: item.slug === 'index' ? 'Quickstart' : content.title,
  };
});
export type Guide = (typeof guides)[number];
export const byPath = new Map(guides.map((guide) => [guide.path, guide]));
export const editorUrl = import.meta.env.DEV
  ? 'http://127.0.0.1:3010/'
  : 'https://gt.page/';
