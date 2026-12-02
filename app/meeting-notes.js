import { t, uiLanguage } from './i18n.js';

const feedback = [
  ['', ''], ['继续加油', 'Keep going'], ['开了个好头', 'Good start'],
  ['不错', 'Not bad'], ['很好', 'Good'], ['做得漂亮', 'Well done']
];

export function meetingRecaps(tutor) {
  if (Array.isArray(tutor?.recaps)) return tutor.recaps.filter(Boolean);
  return tutor?.recap ? [tutor.recap] : [];
}

export function meetingRating(recap) {
  const score = recap.review?.score;
  return feedback[score]?.[0] ? score + ' / 5 · ' + t(...feedback[score]) : '';
}

export function meetingStatus(recap) {
  if (recap.empty || recap.review?.score === 0) {
    return t('这次还没有足够的推理可评星。', 'There’s not enough reasoning to rate this meeting.');
  }
  return recap.review ? '' : t('暂时无法评星。导师的问题已保留。', 'Could not rate this meeting. The tutor’s questions were saved.');
}

export function meetingLabel(recap, index) {
  const label = t('会话 ' + (index + 1), 'Session ' + (index + 1));
  if (!Number.isFinite(recap.endedAt)) return label;
  const date = new Intl.DateTimeFormat(uiLanguage() === 'zh' ? 'zh-CN' : 'en', { dateStyle: 'medium', timeStyle: 'short' });
  return label + ' · ' + date.format(recap.endedAt);
}
