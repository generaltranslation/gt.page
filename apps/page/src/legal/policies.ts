import type { LegalPageName } from '../workspace/LegalLinks';
import { legal } from '../workspace/messages.en-US';
import { pageLabels, privacy, terms } from './messages.en-US';

function policy(page: LegalPageName) {
  const source = page === 'privacy' ? privacy : terms;
  const sections: typeof source.sections = {
    ...source.sections,
    contact: { title: pageLabels.contact, paragraphs: [] },
  };
  return {
    ...source,
    href: '/legal/' + page,
    title: legal[page].title,
    sections: Object.entries(sections).map(([id, section], index) => ({
      ...section,
      id,
      title:
        page === 'terms' ? index + 1 + '. ' + section.title : section.title,
    })),
  };
}

export const policies = { privacy: policy('privacy'), terms: policy('terms') };
