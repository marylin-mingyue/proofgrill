import { MacSpeechInput } from '/voice-audio.js';
import { spokenTutorText } from '/tutor-narration.js';

const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

export class ProofSpeech {
  constructor({ onTurn, onState, aloud, audioOnMac, recognitionLocale }) {
    this.onTurn = onTurn;
    this.onState = onState;
    this.aloud = aloud;
    this.audioOnMac = audioOnMac;
    this.recognitionLocale = recognitionLocale;
    this.armed = false;
    this.generation = 0;
    this.fastRetries = 0;
  }

  get useMacSpeech() {
    return this.audioOnMac() && MacSpeechInput.supported;
  }

  get available() {
    return this.useMacSpeech || Boolean(Recognition);
  }

  get canSpeak() {
    return this.useMacSpeech || Boolean(globalThis.speechSynthesis && globalThis.SpeechSynthesisUtterance);
  }

  start() {
    if (!this.available || this.armed) return;
    this.armed = true;
    this.fastRetries = 0;
    this.onState('正在打开麦克风…', true);
    this.listen();
  }

  stop(message = '') {
    this.generation += 1;
    this.armed = false;
    clearTimeout(this.replyTimer);
    clearTimeout(this.retryTimer);
    this.resumeAfterSpeech = null;
    const active = this.active;
    this.active = null;
    active?.abort();
    globalThis.speechSynthesis?.cancel();
    this.onState(message, false);
  }

  listen() {
    if (!this.armed || this.active || this.resumeAfterSpeech) return;
    let active;
    const useMacSpeech = this.useMacSpeech;
    try {
      active = useMacSpeech ? new MacSpeechInput() : new Recognition();
    } catch {
      this.stop('语音无法启动。请在 Safari 重试，或点「打字」。');
      return;
    }
    this.active = active;
    const begin = performance.now();
    let finalText = '';
    let failure = '';
    const locale = this.recognitionLocale?.();
    active.lang = locale || navigator.language || 'en-US';
    if (useMacSpeech) active.fixedLanguage = Boolean(locale);
    active.interimResults = false;
    active.continuous = false;
    active.onstart = () => {
      if (this.active === active) this.onState('正在听', true);
    };
    active.onspeechstart = () => {
      if (this.active === active) this.onState('正在转写…', true);
    };
    active.onresult = event => {
      if (this.active !== active) return;
      const parts = [];
      let language = active.lang;
      for (let index = 0; index < event.results.length; index++) {
        const result = event.results[index];
        if (result.isFinal && result[0]?.transcript) {
          parts.push(result[0].transcript);
          language = result[0].language || language;
        }
      }
      const transcript = parts.join(' ').trim();
      if (!transcript || (!useMacSpeech && transcript === finalText)) return;
      finalText = transcript;
      this.onState('正在听', true);
      this.onTurn(finalText, language);
    };
    active.onerror = event => {
      if (this.active === active) failure = event.error;
    };
    active.onend = () => {
      if (this.active !== active) return;
      this.active = null;
      if (!this.armed) return;
      if (failure && !['no-speech', 'aborted'].includes(failure)) {
        const message = failure === 'not-allowed' || failure === 'service-not-allowed'
          ? '麦克风未获授权。请在 Safari 允许使用麦克风。'
          : failure === 'mac-transcription' ? 'Mac 转写中断。点「继续对话」重试，或打字。'
          : '语音连接中断。点「继续对话」重试，或打字。';
        this.stop(message);
        return;
      }
      if (!finalText) {
        this.fastRetries = performance.now() - begin < 800 ? this.fastRetries + 1 : 0;
        if (this.fastRetries > 2) {
          this.stop('语音暂未连上。可以重试或打字。');
          return;
        }
        this.retryTimer = setTimeout(() => this.listen(), 250);
        return;
      }
      this.fastRetries = 0;
      this.listen();
    };
    try {
      active.start();
    } catch {
      this.active = null;
      this.stop('此浏览器未能开启语音。可以在 Safari 重试，或打字。');
    }
  }

  mute() {
    if (this.active instanceof MacSpeechInput) this.active.mute();
    const resume = this.resumeAfterSpeech;
    if (!resume) return;
    globalThis.speechSynthesis.cancel();
    resume();
  }

  speakReply(text, replay = false, onStart = () => {}, language = 'en') {
    if (!this.armed || !text || (!replay && !this.aloud()) || !this.canSpeak) return false;
    const active = this.active;
    if (active instanceof MacSpeechInput) {
      this.onState('正在准备朗读…', true);
      void active.play(text, () => {
        this.onState('导师在说话，麦克风暂歇', true);
        onStart();
      }, language).then(() => {
        if (this.active === active) this.onState('正在听', true);
      }, error => {
        if (this.active !== active) return;
        if (error.name !== 'AbortError') this.onState('朗读未成功，可以点字幕上的「重播」。', true);
        else if (!active.playback) this.onState('正在听', true);
      });
      return true;
    }
    if (this.resumeAfterSpeech || !globalThis.speechSynthesis) return false;
    clearTimeout(this.retryTimer);
    this.active = null;
    active?.abort();
    const generation = this.generation;
    let resumed = false;
    const resume = () => {
      if (resumed || generation !== this.generation || !this.armed) return;
      resumed = true;
      this.resumeAfterSpeech = null;
      clearTimeout(this.replyTimer);
      this.listen();
    };
    this.resumeAfterSpeech = resume;
    const base = language.toLowerCase().split('-')[0];
    const utterance = new SpeechSynthesisUtterance(base === 'en' ? spokenTutorText(text) : text);
    utterance.lang = ({ en: 'en-US', zh: 'zh-CN', es: 'es-ES', ja: 'ja-JP', fr: 'fr-FR' })[language] ?? language;
    const localVoices = speechSynthesis.getVoices().filter(voice => voice.localService && voice.lang.toLowerCase().split('-')[0] === base);
    const matchingVoice = localVoices.find(voice => voice.lang.toLowerCase() === utterance.lang.toLowerCase()) ?? localVoices[0];
    const naturalVoice = base === 'en' ? localVoices.find(voice => /\bava\b.*\b(?:premium|enhanced)\b/i.test(voice.name)) ?? matchingVoice : matchingVoice;
    if (naturalVoice) utterance.voice = naturalVoice;
    utterance.rate = .94;
    utterance.onstart = onStart;
    utterance.onend = resume;
    utterance.onerror = resume;
    this.onState('导师在说话，麦克风暂歇', true);
    this.replyTimer = setTimeout(() => this.mute(), Math.max(8000, Math.min(45000, text.length * 370)));
    try {
      speechSynthesis.speak(utterance);
      return true;
    } catch {
      resume();
      return false;
    }
  }
}
