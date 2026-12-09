import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { cn } from '@/lib/utils';
import './styles.css';

const container = document.querySelector('#root');
if (!container) throw new Error('Gathering root element is missing');

createRoot(container).render(
  <StrictMode>
    <main className={cn('mx-auto max-w-3xl px-4 py-8')}>
      <h1 className="text-3xl font-semibold">Gathering</h1>
    </main>
  </StrictMode>,
);
