import { createFileRoute } from '@tanstack/react-router';
import { legalHead } from '../legal/head';
import { LegalPage } from '../legal/LegalPage';

export const Route = createFileRoute('/legal/terms')({
  head: () => legalHead('terms'),
  component: () => <LegalPage page='terms' />,
});
