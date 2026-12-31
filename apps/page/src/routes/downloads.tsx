import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { availableDownloads } from '../library/download.server';
import { Downloads } from '../workspace/Downloads';
import style from '../workspace/downloads.css?url';
import { workspace } from '../workspace/messages.en-US';

const listDownloads = createServerFn({ method: 'GET' }).handler(() =>
  availableDownloads(getRequest())
);

export const Route = createFileRoute('/downloads')({
  loader: () => listDownloads(),
  head: () => ({
    meta: [{ title: workspace.downloadPage }],
    links: [{ rel: 'stylesheet', href: style }],
  }),
  component: () => <Downloads available={Route.useLoaderData()} />,
});
