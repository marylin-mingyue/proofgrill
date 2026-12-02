import { boardMaterialLimit, readBoardMaterial } from './board-materials.js';

import { pageLabel, t } from './i18n.js';

const find = id => document.getElementById(id);

function icon(name) {
  const url = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(url, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(url, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  return svg;
}

export function createMaterialsPanel(currentBoard, save) {
  const dialog = find('materials-dialog');
  const home = find('materials-home');
  const preview = find('material-preview');
  const list = find('materials-list');
  const count = find('materials-count');
  const picker = find('material-files');
  const add = find('add-materials');
  const trigger = find('open-materials');
  const location = find('material-preview-location');
  const link = find('material-file-link');
  const status = find('materials-status');
  let url;
  let previewPage;

  function announce(board, message) {
    if (currentBoard() === board) status.textContent = t(message);
  }

  function clearLink() {
    if (url) {
      const old = url;
      setTimeout(() => URL.revokeObjectURL(old), 60000);
    }
    url = undefined;
    link.removeAttribute('href');
  }

  function showFile(file, passage = file.passages[0]) {
    clearLink();
    find('material-preview-name').textContent = file.name;
    previewPage = passage.page;
    paintPreviewLabel();
    find('material-excerpt').textContent = passage.text;
    url = URL.createObjectURL(new Blob([file.file], { type: file.kind === 'pdf' ? 'application/pdf' : 'text/plain;charset=utf-8' }));
    link.href = url + (passage.page ? '#page=' + passage.page : '');
    home.hidden = true;
    preview.hidden = false;
    if (!dialog.open) dialog.showModal();
    find('materials-back').focus();
  }

  function paintPreviewLabel() {
    location.textContent = previewPage ? pageLabel(previewPage) + ' · ' + t('摘录', 'Excerpt') : t('文字摘录', 'Text excerpt');
  }
  window.addEventListener('study-language', () => { paint(); paintPreviewLabel(); });

  async function remove(board, file) {
    board.materialsBusy = true;
    paint();
    announce(board, '');
    try { await save(board, board.materials.filter(item => item.id !== file.id)); }
    catch { announce(board, '资料未能移除，请重试。'); }
    finally {
      board.materialsBusy = false;
      paint();
    }
  }

  function limitMessage() {
    return t('一块白板最多添加 ' + boardMaterialLimit + ' 份资料。', 'Each board can hold up to ' + boardMaterialLimit + ' files.');
  }

  function paint() {
    const board = currentBoard();
    if (!board) return;
    const files = board.sourcePaper ? [board.sourcePaper, ...board.materials] : board.materials;
    count.textContent = files.length;
    count.hidden = !files.length;
    trigger.setAttribute('aria-label', t('白板资料') + (files.length ? ' · ' + files.length : ''));
    add.disabled = board.materialsBusy || board.materials.length >= boardMaterialLimit;
    add.title = board.materials.length >= boardMaterialLimit ? limitMessage() : '';
    find('materials-empty').hidden = files.length > 0 || board.materialsBusy;
    list.replaceChildren(...files.map(file => {
      const row = document.createElement('li');
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'materials-file';
      open.title = file.name;
      const info = document.createElement('span');
      const name = document.createElement('span');
      name.className = 'materials-filename';
      name.textContent = file.name;
      const secondary = document.createElement('small');
      secondary.className = 'materials-meta';
      const source = file === board.sourcePaper;
      if (source) {
        const range = file.from === file.to ? pageLabel(file.from) :
          t('第 ' + file.from + '–' + file.to + ' 页', 'Pages ' + file.from + '–' + file.to);
        secondary.textContent = t('原论文', 'Source PDF') + ' · ' + range;
      } else {
        secondary.textContent = file.pageCount ? 'PDF · ' + t(file.pageCount + ' 页', file.pageCount + ' pages') : t('文字资料', 'Text file');
      }
      info.append(name, secondary);
      open.append(icon('file'), info);
      open.addEventListener('click', () => showFile(file));
      row.append(open);
      if (source) return row;
      const discard = document.createElement('button');
      discard.type = 'button';
      discard.className = 'board-tool';
      discard.disabled = board.materialsBusy;
      discard.title = t('移除资料');
      discard.setAttribute('aria-label', t('移除') + ' ' + file.name);
      discard.append(icon('close'));
      discard.addEventListener('click', () => void remove(board, file));
      row.append(discard);
      return row;
    }));
  }

  async function importFiles(board, files) {
    board.materialsBusy = true;
    paint();
    const next = [...board.materials];
    const failures = [];
    try {
      for (const file of files) {
        if (next.length >= boardMaterialLimit) {
          failures.push(limitMessage());
          break;
        }
        if (next.some(item => item.name === file.name && item.file.size === file.size && item.file.lastModified === file.lastModified)) continue;
        announce(board, t('正在读「' + file.name + '」…', 'Reading “' + file.name + '”…'));
        try { next.push(await readBoardMaterial(file)); }
        catch (error) {
          const message = error.name === 'PasswordException' ? 'PDF 需要密码，请先解锁。' : error.message;
          failures.push(file.name + ' · ' + t(message));
        }
      }
      if (next.length > board.materials.length) await save(board, next);
      announce(board, failures.join(' '));
    } catch {
      announce(board, '资料未能保存，请重试。');
    } finally {
      board.materialsBusy = false;
      paint();
    }
  }

  function showList() {
    preview.hidden = true;
    home.hidden = false;
    clearLink();
    paint();
  }

  trigger.addEventListener('click', () => {
    showList();
    dialog.showModal();
  });
  add.addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => {
    const files = [...picker.files];
    picker.value = '';
    const board = currentBoard();
    if (board && !board.materialsBusy && files.length) void importFiles(board, files);
  });
  find('materials-back').addEventListener('click', () => {
    showList();
    (list.querySelector('button') ?? add).focus();
  });
  dialog.addEventListener('close', clearLink);

  return {
    paint,
    close() {
      if (dialog.open) dialog.close();
      status.textContent = '';
    },
    cite(citation) {
      const board = currentBoard();
      const file = board?.sourcePaper?.id === citation.fileId ? board.sourcePaper :
        board?.materials.find(item => item.id === citation.fileId);
      if (file) showFile(file, citation);
    }
  };
}
