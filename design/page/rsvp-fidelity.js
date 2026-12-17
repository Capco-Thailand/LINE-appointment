const fidelityParameters = new URLSearchParams(location.search);

if (fidelityParameters.get('appearance') === 'ui05') {
  document.documentElement.dataset.rsvpAppearance = 'ui05';
  const useReferenceBrand = fidelityParameters.get('brand') !== 'gathering';
  const pageName = location.pathname.split('/').at(-1);
  const assetUrl = (asset) => new URL('../assets/ui05/' + asset, location.href).href;
  const brand = document.querySelector('.topbar strong, .topbar a[href="home.html"]');
  brand.classList.add('fidelity-brand');
  if (useReferenceBrand) {
    const mascot = document.createElement('img');
    mascot.src = assetUrl('mascot.png');
    mascot.alt = '';
    mascot.width = 32;
    mascot.height = 32;
    brand.replaceChildren(mascot, document.createTextNode('มาจอย'));
    document.title = document.title.replace('Gathering', 'มาจอย');
  }

  const preview = (page, scenario) => {
    const url = new URL(page, location.href);
    url.searchParams.set('appearance', 'ui05');
    if (scenario) url.searchParams.set('scenario', scenario);
    if (!useReferenceBrand) url.searchParams.set('brand', 'gathering');
    return url.href;
  };
  const eventNav = document.querySelector('nav[aria-label="เมนูนัดหมาย"]');
  const [response, attendees] = eventNav.querySelectorAll('a');
  const onAttendees = pageName === 'rsvp-attendees.html';
  const onForm = pageName === 'rsvp-form.html';
  response.href = onForm ? location.href : preview('rsvp-saved.html');
  if (onAttendees && fidelityParameters.get('scenario') === 'unanswered') response.href = preview('rsvp-form.html');
  attendees.href = onAttendees ? location.href : preview('rsvp-attendees.html');
  document.querySelectorAll('a[href^="?scenario="], a[href="rsvp-form.html"]').forEach((link) => {
    const url = new URL(link.href);
    link.href = preview('rsvp-form.html', url.searchParams.get('scenario'));
  });

  const status = document.querySelector('main .status');
  let refresh = document.querySelector('#refresh-event');
  if (!refresh) {
    const toolbar = document.createElement('div');
    toolbar.className = 'actions fidelity-event-toolbar';
    status.before(toolbar);
    refresh = document.createElement('button');
    refresh.type = 'button';
    const feedback = document.createElement('p');
    feedback.className = 'fidelity-refresh-feedback';
    feedback.setAttribute('role', 'status');
    toolbar.append(status, refresh);
    toolbar.after(feedback);
    refresh.addEventListener('click', () => { feedback.textContent = 'อัปเดตข้อมูลแล้ว'; });
  }
  const refreshIcon = document.createElement('img');
  refreshIcon.src = assetUrl('refresh.png');
  refreshIcon.alt = '';
  refreshIcon.width = 14;
  refreshIcon.height = 14;
  refresh.setAttribute('aria-label', 'ดูข้อมูลล่าสุด');
  refresh.classList.add('fidelity-refresh');
  refresh.replaceChildren(refreshIcon);

  if (onForm && fidelityParameters.get('scenario') === 'editing') {
    const guest = document.querySelector('#guest-count');
    const secondNote = document.querySelector('#food-note-1');
    guest.value = '0';
    secondNote.value = 'เผ็ดน้อย';
    secondNote.dispatchEvent(new Event('input', { bubbles: true }));
  }
}
