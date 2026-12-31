import { formatMessage } from '../editor/locale';
import type { LegalPageName } from '../workspace/LegalLinks';
import { legal, workspace } from '../workspace/messages.en-US';
import style from './legal.css?url';

export function legalHead(page?: LegalPageName) {
  const title = formatMessage(workspace.pageTitle, {
    title: page ? legal[page].title : legal.resources,
  });
  return {
    meta: [{ title }],
    links: [{ rel: 'stylesheet', href: style }],
  };
}
