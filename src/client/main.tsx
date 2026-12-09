import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AccessGate } from './access-gate.tsx';
import { cn } from '@/lib/utils';
import './styles.css';

const container = document.querySelector('#root');
if (!container) throw new Error('Gathering root element is missing');

createRoot(container).render(
  <StrictMode>
    <AccessGate>
      <BrowserRouter>
        <main className={cn('mx-auto max-w-3xl px-4 py-8')}>
          <Routes>
            <Route path="/e/:token" element={<h1 className="text-3xl font-semibold">กิจกรรม</h1>} />
            <Route path="*" element={<h1 className="text-3xl font-semibold">Gathering</h1>} />
          </Routes>
        </main>
      </BrowserRouter>
    </AccessGate>
  </StrictMode>,
);
