import { createFileRoute } from '@tanstack/react-router';
import { legalHead } from '../legal/head';
import { LegalPage } from '../legal/LegalPage';

export const Route = createFileRoute('/legal/privacy')({
  head: () => legalHead('privacy'),
  component: () => <LegalPage page='privacy' />,
});
