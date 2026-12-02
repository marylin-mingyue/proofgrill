import { pageLabel, t, uiLanguage } from './i18n.js';

const find = id => document.getElementById(id);
const labels = { setting: ['设定', 'Setting'], lemma: ['引理', 'Lemma'], theorem: ['定理', 'Theorem'] };
export const roadmapText = (item, key) => uiLanguage() === 'zh' ? item[key + 'Zh'] || item[key] : item[key];

export class StudyRoadmap {
  constructor(locate, retry, changeResult) {
    this.trigger = find('roadmap-trigger');
    this.panel = find('roadmap');
    this.status = find('roadmap-status');
    this.result = find('roadmap-result');
    this.list = find('roadmap-steps');
    this.road = find('roadmap-route');
    this.car = find('roadmap-car');
    this.preview = find('roadmap-preview');
    this.retry = find('roadmap-retry');
    this.routes = [];
    this.trigger.addEventListener('click', () => this.panel.hidden ? this.open() : this.close());
    find('roadmap-close').addEventListener('click', () => this.close(true));
    this.retry.addEventListener('click', retry);
    this.result.addEventListener('change', () => {
      const index = Number(this.result.value);
      this.renderRoute(index);
      changeResult(index);
    });
    find('roadmap-locate').addEventListener('click', () => {
      if (!this.selected) return;
      this.close();
      locate(this.selected);
    });
    window.addEventListener('study-language', () => {
      this.setStatus(this.statusMessage, this.canRetry);
      if (!this.routes.length) return;
      const selected = this.selected;
      this.paintResults(Number(this.result.value));
      if (selected && this.steps.includes(selected)) this.select(selected);
    });
  }

  begin() {
    this.routes = [];
    this.buttons = [];
    this.steps = [];
    this.position = null;
    this.trigger.hidden = false;
    this.result.hidden = true;
    this.road.hidden = true;
    this.preview.hidden = true;
    this.setStatus('正在从原文找 Setting、关键引理和主定理…');
  }

  reset() {
    this.close();
    this.trigger.hidden = true;
    this.routes = [];
    this.position = null;
    this.selected = null;
  }

  open() {
    if (this.trigger.hidden) return;
    this.panel.hidden = false;
    this.trigger.setAttribute('aria-expanded', 'true');
    this.paintCurrent();
  }

  close(restore = false) {
    this.animation?.cancel();
    this.panel.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
    if (restore) this.trigger.focus({ preventScroll: true });
  }

  setStatus(message, canRetry = false) {
    this.statusMessage = message;
    this.canRetry = canRetry;
    this.status.textContent = t(message ?? '');
    this.status.hidden = !message;
    this.retry.hidden = !canRetry;
  }

  showRoutes(routes, animate, preferredIndex) {
    this.routes = routes;
    if (!routes.length) {
      this.setStatus('当前选到的原文不足以确定一条可靠的证明路线。', true);
      return;
    }
    this.setStatus('');
    const index = Number.isInteger(preferredIndex) && routes[preferredIndex] ? preferredIndex : 0;
    this.paintResults(index);
    if (animate && !this.panel.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      requestAnimationFrame(() => this.drive());
    }
  }

  paintResults(index) {
    this.result.replaceChildren(...this.routes.map((route, position) => new Option(roadmapText(route, 'title'), position)));
    this.result.hidden = this.routes.length === 1;
    this.result.value = String(index);
    this.renderRoute(index);
  }

  renderRoute(index) {
    this.animation?.cancel();
    this.steps = this.routes[index].steps;
    this.selected = null;
    this.preview.hidden = true;
    this.buttons = this.steps.map(step => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'roadmap-step';
      button.setAttribute('aria-expanded', 'false');
      const dot = document.createElement('span');
      dot.className = 'roadmap-dot';
      dot.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.className = 'roadmap-step-label';
      const kind = document.createElement('small');
      kind.textContent = t(...labels[step.kind]);
      const title = document.createElement('span');
      title.textContent = roadmapText(step, 'title');
      label.append(kind, title);
      button.append(dot, label);
      button.addEventListener('click', () => this.select(step));
      return button;
    });
    this.list.replaceChildren(...this.buttons.map(button => {
      const row = document.createElement('li');
      row.append(button);
      return row;
    }));
    this.road.hidden = false;
    this.paintCurrent();
  }

  select(step) {
    this.selected = this.selected === step ? null : step;
    for (const [index, button] of this.buttons.entries()) {
      button.setAttribute('aria-expanded', String(this.steps[index] === this.selected));
    }
    this.preview.hidden = !this.selected;
    if (!this.selected) return;
    find('roadmap-preview-title').textContent = roadmapText(step, 'title');
    find('roadmap-goal').textContent = roadmapText(step, 'goal');
    find('roadmap-role').textContent = roadmapText(step, 'role');
    find('roadmap-locate').textContent = t('定位原文') + ' · ' + pageLabel(step.page);
  }

  updatePosition(page, y, anchors) {
    this.position = { page, y, anchors };
    this.paintCurrent();
  }

  carY(button) {
    const dot = button.querySelector('.roadmap-dot').getBoundingClientRect();
    return dot.top + dot.height / 2 - this.road.getBoundingClientRect().top - 18;
  }

  paintCurrent() {
    if (!this.steps || !this.routes.length) return;
    const { page, y, anchors } = this.position ?? {};
    const distance = step => Math.abs((anchors?.get(step) ?? step.y) - y);
    const nearest = this.steps.map((step, index) => ({ step, index }))
      .filter(({ step }) => step.page === page)
      .sort((a, b) => distance(a.step) - distance(b.step))[0]?.index;
    for (const [index, button] of this.buttons.entries()) {
      if (index === nearest) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    }
    this.car.classList.toggle('is-parked', nearest === undefined);
    if (!this.panel.hidden) this.car.style.transform = 'translateY(' + this.carY(this.buttons[nearest ?? 0]) + 'px)';
  }

  drive() {
    if (this.panel.hidden || !this.buttons?.length || !this.car.animate) return;
    this.animation = this.car.animate(this.buttons.map(button => ({ transform: 'translateY(' + this.carY(button) + 'px)' })), {
      duration: Math.min(2200, 950 + this.buttons.length * 150), easing: 'ease-in-out'
    });
  }
}
