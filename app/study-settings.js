import { bindInterface, setUiLanguage, t, uiLanguage } from './i18n.js';
import { clearStudyMemory, listStudyMemory } from './proof-notes.js';
import { changeMemoryGeneration, memoryEnabled, setMemoryEnabled } from './study-memory.js';

export function installSettings(currentDocument) {
  const panel = document.createElement('dialog');
  panel.className = 'study-dialog';
  panel.setAttribute('aria-labelledby', 'settings-title');
  panel.innerHTML = `
    <header><h2 id="settings-title"></h2><form method="dialog"><button class="close-card">×</button></form></header>
    <label class="study-field"><span id="settings-language-label"></span>
      <select id="settings-language"><option value="zh">中文</option><option value="en">English</option></select>
    </label>
    <label class="study-field"><span id="settings-memory-label"></span><input id="settings-memory" type="checkbox"></label>
    <p class="study-settings-explanation" id="settings-memory-explanation"></p>
    <div id="settings-paper-memory" hidden><details><summary id="settings-memory-count"></summary><ol id="settings-memory-list"></ol></details>
      <button class="button" id="settings-clear-memory" type="button"></button>
    </div>`;
  document.body.append(panel);
  const find = id => panel.querySelector('#' + id);
  const select = find('settings-language');
  const toggle = find('settings-memory');
  const clear = find('settings-clear-memory');
  let revision = 0;
  async function render() {
    const token = ++revision;
    const documentId = currentDocument();
    find('settings-title').textContent = t('设置');
    panel.querySelector('.close-card').setAttribute('aria-label', t('关闭', 'Close'));
    find('settings-language-label').textContent = t('界面语言', 'Interface language');
    find('settings-memory-label').textContent = t('AI 记忆', 'AI memory');
    find('settings-memory-explanation').textContent = t('在此浏览器按论文保留近期问答，供下次继续使用。', 'Keep recent exchanges per paper in this browser so the tutor can pick up where you left off.');
    select.value = uiLanguage();
    toggle.checked = memoryEnabled();
    find('settings-paper-memory').hidden = !documentId;
    if (!documentId) return;
    clear.textContent = t('清除此处记忆', 'Clear memory here');
    const entries = await listStudyMemory(documentId).catch(() => []);
    if (token !== revision) return;
    clear.disabled = !entries.length;
    find('settings-memory-count').textContent = t('这里的记忆 · ' + entries.length + ' 条', 'Memory here · ' + entries.length);
    find('settings-memory-list').replaceChildren(...entries.slice().reverse().map(entry => {
      const row = document.createElement('li');
      const question = document.createElement('strong');
      const answer = document.createElement('p');
      question.textContent = entry.question;
      answer.textContent = entry.answer;
      row.append(question, answer);
      return row;
    }));
  }
  for (const button of document.querySelectorAll('[data-study-settings]')) {
    button.addEventListener('click', () => {
      void render();
      panel.showModal();
    });
  }
  select.addEventListener('change', () => setUiLanguage(select.value));
  toggle.addEventListener('change', () => setMemoryEnabled(toggle.checked));
  window.addEventListener('study-language', () => { if (panel.open) void render(); });
  clear.addEventListener('click', async () => {
    const id = currentDocument();
    if (!id || !confirm(t('清除此处保存的 AI 问答记忆？', 'Clear saved AI exchanges here?'))) return;
    try {
      await clearStudyMemory(id);
      changeMemoryGeneration();
    } catch {
      find('settings-memory-count').textContent = t('未能清除记忆，请重试。', 'Could not clear memory. Please try again.');
      return;
    }
    await render();
  });
  bindInterface();
}
