const source=document.getElementById('source'), ink=document.getElementById('ink'), lines=document.getElementById('lines');

export function syncScroll() {
  ink.scrollTop = lines.scrollTop = source.scrollTop;
  ink.scrollLeft = source.scrollLeft;
}

export function renderSource() {
  lines.replaceChildren();
  ink.replaceChildren();
  const text = source.value;
  if (text.length>40000) {
    source.classList.remove('colored');
    return;
  }
  const count = text.split('\n').length;
  for (let i = 1; i <= count; i++) {
    const number = document.createElement('span');
    number.textContent = i;
    lines.append(number);
  }
  const color = /(?<comment>\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(?<word>\b(?:include|namespace|using|return|auto|const|int|double|bool|void|true|false|for|if|else|while|msec|sec)\b)|(?<call>\b\w+(?=\s*\())|(?<number>\b\d+(?:\.\d*)?)/g;
  let start = 0;
  for (const match of text.matchAll(color)) {
    const token = document.createElement('span');
    token.className = Object.keys(match.groups).find(key => match.groups[key]);
    token.textContent = match[0];
    ink.append(text.slice(start, match.index), token);
    start = match.index + match[0].length;
  }
  ink.append(text.slice(start) + '\n');
  source.classList.add('colored');
  syncScroll();
}
