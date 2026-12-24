// Two pages in one document: #drill and #progress. Section ids differ from the hashes on purpose:
// if they matched, the browser would scroll past the header to the section.
{
  const route = () => {
    const page = location.hash === '#progress' ? 'progress' : 'drill';
    if (page === 'progress' && Drill.playing) Drill.leave();
    for (const p of ['drill', 'progress']) {
      $(`page-${p}`).hidden = p !== page;
      if (p === page) $(`nav-${p}`).setAttribute('aria-current', 'page'); else $(`nav-${p}`).removeAttribute('aria-current');
    }
    scrollTo(0, 0);
    Tip.hide();
    if (page === 'progress') Progress.render();
  };
  Store.start(); // first, so the pages open with the saved history
  Drill.init();
  Progress.init();
  addEventListener('hashchange', route);
  route();
}
