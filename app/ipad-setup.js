import { t } from './i18n.js';

const endpoint = '/api/ipad-setup';
const find = id => document.getElementById(id);
const trigger = find('connect-ipad');
const dialog = find('ipad-setup');
const options = find('ipad-setup-options');
const status = find('ipad-setup-status');
const retry = find('ipad-pair-retry');
const image = find('ipad-pair-qr');
let message = [];
let pending;
let expiryTimer;

function renderStatus() {
  status.hidden = !message.length;
  status.textContent = message.length ? t(...message) : '';
}

async function loadPairing() {
  pending?.abort();
  clearTimeout(expiryTimer);
  const controller = new AbortController();
  pending = controller;
  options.hidden = true;
  retry.hidden = true;
  message = ['正在准备连接…', 'Preparing your connection…'];
  renderStatus();
  try {
    const response = await fetch(endpoint, { method: 'POST', signal: controller.signal });
    const details = await response.json();
    if (controller.signal.aborted) return;
    if (!response.ok) {
      if (details.busy) {
        message = ['另一份 ProofGrill 已在运行 iPad 连接。关闭旧预览后重试。', 'Another ProofGrill preview is already serving iPad. Close the older preview and try again.'];
      } else {
        message = ['无法启动连接。请确认 Mac 接入 Wi-Fi 后重试。', 'Could not start the connection. Check your Mac’s Wi-Fi and try again.'];
      }
      retry.hidden = false;
      return;
    }
    image.src = details.qr;
    find('ipad-pair-url').textContent = details.url;
    find('ipad-pair-code').textContent = details.code;
    options.hidden = false;
    message = [];
    expiryTimer = setTimeout(() => {
      options.hidden = true;
      image.removeAttribute('src');
      retry.hidden = false;
      message = ['二维码已过期，重新获取即可。', 'This QR code has expired. Get a new one to connect.'];
      renderStatus();
    }, Math.max(0, details.expiresAt - Date.now()));
  } catch {
    if (controller.signal.aborted) return;
    retry.hidden = false;
    message = ['暂时无法读取配对信息，请重试。', 'Could not load pairing details. Try again.'];
  } finally {
    if (!controller.signal.aborted) renderStatus();
  }
}

if (['127.0.0.1', 'localhost'].includes(location.hostname)) {
  fetch(endpoint).then(async response => {
    trigger.hidden = !response.ok || !(await response.json()).available;
  }).catch(() => {});
}

trigger.addEventListener('click', () => {
  dialog.showModal();
  void loadPairing();
});
retry.addEventListener('click', () => void loadPairing());
dialog.addEventListener('close', () => {
  pending?.abort();
  clearTimeout(expiryTimer);
  image.removeAttribute('src');
});
window.addEventListener('study-language', renderStatus);
