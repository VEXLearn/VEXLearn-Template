'use strict';

const reader = document.querySelector('.reader');
const sheet = reader.querySelector('.sheet');
const viewer = reader.querySelector('.reader-window');
const picture = reader.querySelector('#page-image');
const pageField = reader.querySelector('[name=page]');
const chapters = reader.querySelector('#chapters');
const menu = reader.querySelector('#chapters-menu');
const zoom = reader.querySelector('#zoom');
const lastPage = Number(pageField.max);

function showChapters(open) {
  menu.classList.toggle('open', open);
  chapters.setAttribute('aria-expanded', String(open));
  if (open) menu.querySelector('a').focus();
}

function readPage() {
  let page = Number(new URL(location.href).searchParams.get('page'));
  if (!Number.isInteger(page) || page < 1 || page > lastPage) page = 3;
  pageField.value = page;
  const chapter = [...menu.querySelectorAll('nav a')].reverse().find(a => Number(a.search.slice(6)) <= page);
  menu.querySelector('[aria-current]')?.removeAttribute('aria-current');
  if (chapter) chapter.setAttribute('aria-current', 'location');
  const name = page === 20 ? 'Blank page in the original guide' : chapter?.firstChild.textContent.trim() || 'Cover';
  document.title = name + ' | Page ' + page + ' | VEXLearn Guide';
  picture.alt = 'VEXLearn Guide, page ' + page + '. ' + name + '.';
  reader.querySelector('#page-info').textContent = name + ' / Page ' + page + ' of ' + lastPage;
  reader.querySelector('#load-error').hidden = true;
  picture.src = 'guide/page-' + String(page).padStart(2, '0') + '.webp';
  reader.querySelector('.page-links').hidden = page !== 3;
  reader.querySelectorAll('a[href*="VEXLearn.Guide.V3.2.pdf"]').forEach(link => link.hash = 'page=' + page);
  for (const [id, target] of [['prev', page - 1], ['next', page + 1]]) {
    const link = reader.querySelector('#' + id);
    if (target >= 1 && target <= lastPage) {
      link.href = '?page=' + target;
      link.removeAttribute('aria-disabled');
    } else {
      link.removeAttribute('href');
      link.setAttribute('aria-disabled', 'true');
    }
  }
  showChapters(false);
  sheet.hidden = false;
  viewer.scrollTo(0, 0);
}

function navigate(page) {
  history.pushState(null, '', '?page=' + page);
  readPage();
}

picture.addEventListener('error', () => {
  sheet.hidden = true;
  reader.querySelector('#load-error').hidden = false;
});
reader.addEventListener('click', event => {
  const link = event.target.closest('a[href^="?page="]');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
  event.preventDefault();
  navigate(new URL(link.href).searchParams.get('page'));
  if (link.closest('.page-links') || !link.offsetWidth || !link.href) viewer.focus();
});
reader.querySelector('form').addEventListener('submit', event => {
  event.preventDefault();
  navigate(pageField.valueAsNumber);
});
zoom.addEventListener('change', () => {
  const position = viewer.scrollTop / sheet.offsetHeight;
  sheet.style.width = zoom.value === 'fit' ? '' : zoom.value + 'px';
  viewer.scrollTop = position * sheet.offsetHeight;
});
chapters.hidden = false;
chapters.addEventListener('click', () => showChapters(!menu.classList.contains('open')));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.classList.contains('open')) {
    showChapters(false);
    chapters.focus();
  }
  if (event.target !== viewer || zoom.value !== 'fit' || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === 'ArrowLeft') reader.querySelector('#prev').click();
  if (event.key === 'ArrowRight') reader.querySelector('#next').click();
});
window.addEventListener('popstate', readPage);
readPage();
