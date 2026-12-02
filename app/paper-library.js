import { listLibrary, movePaper, saveFolder, savePaperCatalog, setPaperDeleted } from './proof-notes.js';
import { getPaperFile } from './study-sync.js';
import { paperFrontMatter, readPaperFrontMatter } from './pdf-reader.js';
import { askCodex } from './agent.js';
import { pageLabel, t, uiLanguage } from './i18n.js';

const find = id => document.getElementById(id);
const colors = [
  ['fern', '蕨绿', 'Fern'], ['iris', '鸢尾紫', 'Iris'], ['honey', '琥珀', 'Amber'],
  ['ocean', '海蓝', 'Ocean'], ['rose', '玫瑰粉', 'Rose'], ['clay', '陶红', 'Clay']
];
const colorIds = colors.map(([id]) => id);
const trash = 'trash';
const summaryVersion = 2;

function needsSummary(paper) {
  if (paper.courseMaterial) return false;
  const { complete, summary, version } = paper.catalog ?? {};
  return !complete || ((!summary?.en || !summary?.zh) && version !== summaryVersion);
}

function noVisibleSummary(pageCount) {
  return {
    zh: `这份 PDF 共 ${pageCount} 页。抽样页里没有足够清晰的内容可概述。`,
    en: `This PDF has ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}. The sampled pages do not contain enough legible material to summarize.`
  };
}

function folderColor(folder) {
  if (!folder?.id || folder.id === '*' || folder.id === trash) return 'neutral';
  if (colorIds.includes(folder.color)) return folder.color;
  const index = [...folder.id].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) % colors.length, 0);
  return colorIds[index];
}

function icon(name) {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  const use = document.createElementNS(namespace, 'use');
  use.setAttribute('href', '#library-' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}

function element(tag, css, copy = '') {
  const node = document.createElement(tag);
  node.className = css;
  node.textContent = copy;
  return node;
}

export function installLibrary(openPaper) {
  const root = find('paper-home');
  const folderList = find('library-folders');
  const paperList = find('library-papers');
  const search = find('library-search');
  const upload = find('upload');
  const dialog = find('folder-dialog');
  const name = find('folder-name');
  const color = find('folder-color');
  const folderForm = find('folder-form');
  const saveFolderButton = folderForm.querySelector('button[type=submit]');
  let selected = '*';
  let data = { papers: [], folders: [] };
  let editedFolder;
  let epoch = 0;
  let indexing = false;
  const imported = new Map();
  const failed = new Set();

  function report(message) {
    find('home-status').textContent = message;
    find('home-status').hidden = !message;
  }

  function paintFilters(filters, counts) {
    folderList.replaceChildren(...filters.map(folder => {
      const button = element('button', 'library-folder');
      button.type = 'button';
      button.dataset.color = folderColor(folder);
      button.dataset.folder = folder.id;
      const count = counts.get(folder.id) ?? 0;
      button.dataset.count = count;
      button.setAttribute('aria-pressed', String(selected === folder.id));
      button.append(icon(folder.id === '*' ? 'stack' : folder.id === trash ? 'trash' : 'folder'), element('span', 'library-folder-name', folder.name));
      button.addEventListener('click', () => {
        selected = folder.id;
        report('');
        paint();
        [...folderList.children].find(item => item.dataset.folder === selected)?.focus({ preventScroll: true });
      });
      return button;
    }));
  }

  function paintPaper(paper, filters) {
    const catalog = paper.catalog ?? {};
    const title = catalog.title || paper.title;
    const folder = filters.find(folder => folder.id === paper.folderId) ?? filters[1];
    const row = element('li', 'library-paper');
    row.dataset.color = folderColor(folder);
    const file = element('span', 'library-file-icon');
    file.append(icon('file'));
    const body = element('div', 'library-paper-copy');
    const open = element(paper.deletedAt ? 'strong' : 'button', 'library-open-paper', title);
    if (!paper.deletedAt) {
      open.type = 'button';
      open.addEventListener('click', () => openPaper(paper.id));
    }
    const meta = [catalog.authors?.join(', '), catalog.date, catalog.publication].filter(Boolean);
    body.append(open);
    if (meta.length) body.append(element('p', 'library-paper-meta', meta.join('  ·  ')));
    const summary = catalog.summary?.[uiLanguage()];
    if (summary) body.append(element('p', 'library-paper-summary', summary));
    else if (!paper.deletedAt) {
      const unavailable = failed.has(paper.id);
      const status = unavailable ? t('暂未生成总结', 'Summary generation paused') :
        t('正在生成简短总结…', 'Generating a short summary…');
      const line = element('p', 'library-paper-pending', status);
      if (unavailable) {
        const retry = element('button', 'library-retry', t('重试', 'Retry'));
        retry.type = 'button';
        retry.addEventListener('click', () => {
          failed.delete(paper.id);
          imported.set(paper.id, null);
          startIndexing();
          paint();
        });
        line.append(' · ', retry);
      }
      body.append(line);
    }
    let page;
    try { page = JSON.parse(localStorage.getItem('tcs-reader:' + paper.id))?.position?.page; } catch {}
    if (page && !paper.deletedAt) body.append(element('small', 'library-resume', pageLabel(page)));
    if (paper.deletedAt) {
      const deleted = new Intl.DateTimeFormat(uiLanguage() === 'zh' ? 'zh-CN' : 'en', { dateStyle: 'medium' }).format(paper.deletedAt);
      body.append(element('small', 'library-resume', folder.name + ' · ' + deleted));
    }

    const actions = element('div', 'library-paper-actions');
    row.append(file, body, actions);
    if (paper.deletedAt) {
      const restore = element('button', 'button library-restore', t('恢复', 'Restore'));
      restore.type = 'button';
      restore.addEventListener('click', () => void changeDeleted(paper, false, restore));
      actions.append(restore);
      return row;
    }

    const picker = document.createElement('select');
    picker.className = 'library-move';
    const moveLabel = t('移动论文到文件夹', 'Move paper to folder') + ' · ' + title;
    picker.setAttribute('aria-label', moveLabel);
    picker.title = moveLabel;
    picker.append(...filters.slice(1, -1).map(folder => new Option(folder.name, folder.id)));
    picker.value = folder.id;
    picker.addEventListener('change', async () => {
      try { await movePaper(paper.id, picker.value); await refresh(); }
      catch { report(t('未能移动论文。', 'The paper could not be moved.')); }
    });
    const remove = element('button', 'library-icon-button library-delete');
    remove.type = 'button';
    remove.title = t('移到最近删除', 'Move to recently deleted');
    remove.setAttribute('aria-label', remove.title + ' · ' + title);
    remove.append(icon('trash'));
    remove.addEventListener('click', () => void changeDeleted(paper, true, remove));
    actions.append(picker, remove);
    return row;
  }

  async function changeDeleted(paper, deleted, button) {
    button.disabled = true;
    try {
      await setPaperDeleted(paper.id, deleted);
      await refresh();
      report(deleted ? '' : t('已恢复到原来的文件夹。', 'Restored to the original folder.'));
      folderList.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    } catch {
      button.disabled = false;
      report(t('未能更新文献状态。', 'Could not update the document.'));
    }
  }

  function paint() {
    const filters = [
      { id: '*', name: t('全部论文') }, { id: '', name: t('未分类') },
      ...[...data.folders].sort((a, b) => a.name.localeCompare(b.name)),
      { id: trash, name: t('最近删除', 'Recently deleted') }
    ];
    const current = filters.find(folder => folder.id === selected) ?? filters[0];
    const counts = new Map([['*', 0], [trash, 0]]);
    const inTrash = current.id === trash;
    for (const { folderId, deletedAt } of data.papers) {
      if (!deletedAt) counts.set('*', counts.get('*') + 1);
      const id = deletedAt ? trash : folderId;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    paintFilters(filters, counts);
    find('rename-folder').hidden = !current.id || current.id === '*' || inTrash;
    upload.hidden = inTrash;
    find('library-heading').textContent = current.name;
    const query = search.value.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
    const papers = data.papers.filter(paper => {
      if (Boolean(paper.deletedAt) !== inTrash) return false;
      if (!inTrash && current.id !== '*' && paper.folderId !== current.id) return false;
      const { title, authors, date, publication } = paper.catalog ?? {};
      const searchable = [paper.title, paper.name, title, ...(authors ?? []), date, publication].filter(Boolean).join(' ').toLocaleLowerCase();
      return query.every(term => searchable.includes(term));
    }).sort((a, b) => inTrash ? b.deletedAt - a.deletedAt : b.added - a.added);
    const total = papers.length;
    find('library-count').textContent = t(total + ' 份文献', total + (total === 1 ? ' document' : ' documents'));
    find('library-empty').hidden = Boolean(total);
    find('library-empty-text').textContent = query.length ? t('没有符合条件的论文。') :
      inTrash ? t('最近删除为空。', 'Recently deleted is empty.') : t('这个文件夹还没有论文。');
    paperList.replaceChildren(...papers.map(paper => paintPaper(paper, filters)));
  }

  async function refresh(newPaper) {
    if (newPaper) imported.set(newPaper.id, newPaper.document);
    const ticket = ++epoch;
    try {
      const library = await listLibrary();
      if (ticket !== epoch) return;
      data = library;
      for (const paper of data.papers) {
        if (paper.deletedAt || !needsSummary(paper)) imported.delete(paper.id);
      }
      paint();
      startIndexing();
    } catch { report(t('文献库暂时无法读取。', 'The library could not be loaded.')); }
  }

  function startIndexing() {
    if (indexing) return;
    const pending = data.papers.filter(paper => !paper.deletedAt && needsSummary(paper) && !failed.has(paper.id));
    const next = pending.find(paper => imported.has(paper.id)) ??
      (!root.hidden && (pending.find(paper => paper.folderId === selected) ?? pending[0]));
    if (!next) return;
    indexing = true;
    const document = imported.get(next.id);
    imported.delete(next.id);
    void indexPaper(next, document);
  }

  async function indexPaper(paper, document) {
    try {
      const fileSource = async () => readPaperFrontMatter(await getPaperFile(paper.id));
      const source = document ? await paperFrontMatter(document).catch(fileSource) : await fileSource();
      const { title, author, date, publication } = source.metadata;
      if (!source.pages.some(Boolean) && !Object.values(source.metadata).some(Boolean) && !source.images.length) {
        await savePaperCatalog(paper.id, { complete: true, version: summaryVersion, authors: [], summary: noVisibleSummary(source.pageCount) });
        return;
      }
      // Embedded PDF fields remain available when the tutor is temporarily offline.
      const embedded = { title, authors: author ? [author] : [], date, publication };
      try {
        let result;
        for (const pause of [0, 1500, 4000]) {
          if (pause) await new Promise(resolve => setTimeout(resolve, pause));
          try {
            result = await askCodex('catalog', source);
            break;
          } catch (error) {
            if (error.status !== 429 || pause === 4000) throw error;
          }
        }
        if (!Array.isArray(result?.authors)) throw new Error('Missing catalog response');
        const summary = result.summary?.zh && result.summary?.en ? result.summary : noVisibleSummary(source.pageCount);
        await savePaperCatalog(paper.id, { ...result, summary, complete: true, version: summaryVersion });
      } catch (error) {
        await savePaperCatalog(paper.id, embedded);
        throw error;
      }
    } catch {
      failed.add(paper.id);
    } finally {
      indexing = false;
      await refresh();
    }
  }

  function paintFolderColors(preset) {
    color.replaceChildren(...colors.map(([id, zh, en]) => new Option(t(zh, en), id)));
    color.value = preset;
    find('folder-color-swatch').dataset.color = preset;
  }

  function edit(folder) {
    editedFolder = folder;
    find('folder-title').textContent = t(folder ? '重命名文件夹' : '新建文件夹');
    find('folder-status').textContent = '';
    name.value = folder?.name ?? '';
    const used = new Set(data.folders.map(folderColor));
    paintFolderColors(folder ? folderColor(folder) : colorIds.find(id => !used.has(id)) ?? colorIds[data.folders.length % colors.length]);
    dialog.showModal();
    name.focus();
  }

  color.addEventListener('change', () => { find('folder-color-swatch').dataset.color = color.value; });
  find('new-folder').addEventListener('click', () => edit(null));
  find('rename-folder').addEventListener('click', () => edit(data.folders.find(folder => folder.id === selected)));
  find('cancel-folder').addEventListener('click', () => dialog.close());
  folderForm.addEventListener('submit', async event => {
    event.preventDefault();
    const value = name.value.trim();
    if (!value || saveFolderButton.disabled) return;
    if (data.folders.some(folder => folder.id !== editedFolder?.id && folder.name.toLowerCase() === value.toLowerCase())) {
      find('folder-status').textContent = t('这个名称已存在。', 'That folder name is already in use.');
      return;
    }
    saveFolderButton.disabled = true;
    try {
      const folder = { id: editedFolder?.id ?? crypto.randomUUID(), name: value, color: color.value };
      await saveFolder(folder);
      selected = folder.id;
      await refresh();
      dialog.close();
      folderList.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    } catch { find('folder-status').textContent = t('未能保存文件夹。', 'The folder could not be saved.'); }
    finally { saveFolderButton.disabled = false; }
  });
  search.addEventListener('input', paint);
  window.addEventListener('study-language', () => {
    paint();
    if (dialog.open) paintFolderColors(color.value);
  });
  void refresh();
  return { refresh, folderId: () => selected === '*' || selected === trash ? '' : selected };
}
