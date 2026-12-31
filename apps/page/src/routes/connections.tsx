import { createFileRoute } from '@tanstack/react-router';
import { ConnectionsPage } from '../legal/ConnectionsPage';
import style from '../legal/legal.css?url';
import { legal } from '../workspace/messages.en-US';

export const Route = createFileRoute('/connections')({
  head: () => ({
    meta: [{ title: legal.connections }],
    links: [{ rel: 'stylesheet', href: style }],
  }),
  component: ConnectionsPage,
});
