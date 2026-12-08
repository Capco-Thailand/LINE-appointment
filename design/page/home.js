const views = [...document.querySelectorAll('[data-view]')];
const links = [...document.querySelectorAll('#event-views a')];

function showView() {
  const activeView = views.find((view) => `#${view.id}` === location.hash) ?? views[0];
  for (const view of views) {
    view.hidden = view !== activeView;
  }
  for (const link of links) {
    if (link.hash === `#${activeView.id}`) {
      link.setAttribute('aria-current', 'location');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

showView();
window.addEventListener('hashchange', showView);
