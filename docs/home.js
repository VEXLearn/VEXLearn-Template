// Read the same completion records as the course and its two extension labs.
function resumeCourse() {
  const start = document.getElementById('start-lesson');
  const lessons = [...document.querySelectorAll('[data-lesson]')];
  const done = new Set();
  try {
    for (const key of ['foundations-progress', 'movement', 'advanced']) {
      const ids = JSON.parse(localStorage.getItem('vexlearn-' + key + '-v1'));
      if (Array.isArray(ids)) ids.forEach(id => done.add(id));
    }
  } catch { /* Lessons remain available without browser storage. */ }

  const next = lessons.find(link => !done.has(link.dataset.checkId));
  start.href = next ? next.href : 'curriculum.html#progress';
  start.textContent = next ? (next === lessons[0] ? 'Start lesson ' : 'Continue to lesson ') + next.dataset.lesson : 'Review the course';
}

window.addEventListener('pageshow', resumeCourse);
window.addEventListener('storage', resumeCourse);
