import { createFileRoute } from '@tanstack/react-router';
import { legalHead } from '../legal/head';
import { LegalIndex } from '../legal/LegalPage';

export const Route = createFileRoute('/legal/')({
  head: () => legalHead(),
  component: LegalIndex,
});
