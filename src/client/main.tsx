import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { AccessGate } from './access-gate.tsx';
import { unavailableInvitePath } from '../shared/return-to.ts';
import { EventAccess, UnavailableEvent } from './event-access.tsx';
import { EventResponseDraftRoute } from './event-response-draft.tsx';
import { MyEvents } from './my-events.tsx';
import { EventDraftForm } from './event-draft-form.tsx';
import { EventPublicationRoute } from './event-publication.tsx';
import './styles.css';

const container = document.querySelector('#root');
if (!container) throw new Error('Gathering root element is missing');

createRoot(container).render(
  <StrictMode>
    <AccessGate>
      {(csrfToken, refreshSession) => (
        <BrowserRouter>
          <main className="access-shell">
            <Routes>
              <Route path="/" element={<MyEvents refreshSession={refreshSession} />} />
              <Route path="/events/new" element={<EventDraftForm csrfToken={csrfToken} refreshSession={refreshSession} />} />
              <Route path="/e/:segment" element={<EventAccess route="invitation" csrfToken={csrfToken} refreshSession={refreshSession} />} />
              <Route path="/events/:segment" element={<EventResponseDraftRoute csrfToken={csrfToken}
                refreshSession={refreshSession} unavailable={<UnavailableEvent />} />}>
                <Route index element={<EventAccess route="event" csrfToken={csrfToken} refreshSession={refreshSession} />} />
                <Route path="dashboard" element={<EventAccess route="dashboard" csrfToken={csrfToken} refreshSession={refreshSession} />} />
              </Route>
              <Route path="/events/:segment/edit" element={<EventAccess route="edit" csrfToken={csrfToken} refreshSession={refreshSession} />} />
              <Route path="/events/:segment/manage" element={<EventAccess route="manage" csrfToken={csrfToken} refreshSession={refreshSession} />} />
              <Route path="/events/:segment/menu" element={<EventAccess route="menu" csrfToken={csrfToken} refreshSession={refreshSession} />} />
              <Route path="/events/:segment/preview" element={<EventPublicationRoute view="preview" csrfToken={csrfToken} refreshSession={refreshSession} />} />
              <Route path="/events/:segment/share" element={<EventPublicationRoute view="share" csrfToken={csrfToken} refreshSession={refreshSession} />} />
              <Route path={unavailableInvitePath} element={<UnavailableEvent />} />
              <Route path="*" element={
                <section className="access-panel" aria-labelledby="not-found-title">
                  <h1 id="not-found-title">ไม่พบหน้านี้</h1>
                  <p>ตรวจสอบลิงก์ หรือกลับไปดูนัดหมายของคุณ</p>
                  <Link to="/" className="access-action">กลับไปหน้านัดหมายของฉัน</Link>
                </section>
              } />
            </Routes>
          </main>
        </BrowserRouter>
      )}
    </AccessGate>
  </StrictMode>,
);
