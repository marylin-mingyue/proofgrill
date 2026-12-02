const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;

function asWav(samples, rate) {
  const outputRate = 16000;
  const stride = rate / outputRate;
  const count = Math.floor(samples.length / stride);
  const buffer = new ArrayBuffer(44 + count * 2);
  const data = new DataView(buffer);
  const literal = (offset, text) => [...text].forEach((letter, index) => data.setUint8(offset + index, letter.charCodeAt(0)));
  literal(0, 'RIFF');
  data.setUint32(4, buffer.byteLength - 8, true);
  literal(8, 'WAVEfmt ');
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  data.setUint32(24, outputRate, true);
  data.setUint32(28, outputRate * 2, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  literal(36, 'data');
  data.setUint32(40, count * 2, true);
  for (let index = 0; index < count; index++) {
    const start = Math.floor(index * stride);
    const end = Math.max(start + 1, Math.floor((index + 1) * stride));
    let sum = 0;
    for (let source = start; source < end; source++) sum += samples[source];
    const average = Math.max(-1, Math.min(1, sum / (end - start)));
    data.setInt16(44 + index * 2, average * 32767, true);
  }
  return buffer;
}

export class MacSpeechInput {
  static supported = Boolean(AudioContext && globalThis.AudioWorkletNode && navigator.mediaDevices?.getUserMedia);
  controller = new AbortController();
  queue = Promise.resolve();

  start() {
    void this.capture().catch(error => {
      if (this.controller.signal.aborted) return;
      this.onerror?.({ error: error.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture' });
      this.abort();
    });
  }

  async capture() {
    const context = this.context = new AudioContext();
    const resume = context.resume();
    resume.catch(() => {});
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }, video: false
    });
    if (this.controller.signal.aborted) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    this.stream = stream;
    await resume;
    await context.audioWorklet.addModule('/voice-capture-worklet.js');
    if (this.controller.signal.aborted) return;
    const source = this.source = context.createMediaStreamSource(stream);
    const worklet = this.worklet = new AudioWorkletNode(context, 'proof-phrase-capture');
    worklet.port.onmessage = ({ data }) => {
      if (this.controller.signal.aborted) return;
      if (data.type === 'speech') {
        this.onspeechstart?.();
      } else if (data.type === 'phrase') {
        this.queue = this.queue.then(() => this.transcribe(data.samples, context.sampleRate)).catch(() => {
          if (!this.controller.signal.aborted) {
            this.onerror?.({ error: 'mac-transcription' });
            this.abort();
          }
        });
      }
    };
    source.connect(worklet);
    worklet.connect(context.destination);
    this.onstart?.();
  }

  async transcribe(samples, rate) {
    const signal = this.controller.signal;
    if (signal.aborted) return;
    const params = new URLSearchParams({ lang: this.lang });
    if (this.fixedLanguage) params.set('fixed', '1');
    const response = await fetch('/api/transcribe?' + params, {
      method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: asWav(samples, rate), signal
    });
    if (!response.ok) throw new Error('Mac transcription failed');
    const { transcript, language } = await response.json();
    if (transcript) this.onresult?.({ results: [{ 0: { transcript, language }, isFinal: true }] });
    else this.onstart?.();
  }

  async play(text, onPlay, language = 'en') {
    if (!this.worklet || !this.context) throw new Error('Audio output is not ready');
    this.mute();
    const playback = this.playback = new AbortController();
    const signal = AbortSignal.any([this.controller.signal, playback.signal]);
    const fetchSignal = AbortSignal.any([signal, AbortSignal.timeout(45000)]);
    const context = this.context;
    const resume = context.resume();
    resume.catch(() => {});
    let source;
    try {
      const response = await fetch('/api/speak?lang=' + encodeURIComponent(language), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: text, signal: fetchSignal });
      if (!response.ok) throw new Error('Mac speech playback failed');
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      await resume;
      signal.throwIfAborted();
      this.worklet.port.postMessage('pause');
      this.stream.getAudioTracks().forEach(track => { track.enabled = false; });
      source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      const finished = new Promise((resolve, reject) => {
        source.onended = resolve;
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
      finished.catch(() => {});
      onPlay();
      source.start();
      await finished;
    } finally {
      if (source) {
        try { source.stop(); } catch {}
        source.disconnect();
      }
      if (this.playback === playback) {
        this.playback = null;
        this.worklet.port.postMessage('resume');
        this.stream.getAudioTracks().forEach(track => { track.enabled = true; });
      }
    }
  }

  mute() {
    this.playback?.abort();
  }

  abort() {
    this.controller.abort();
    this.worklet?.disconnect();
    this.source?.disconnect();
    this.stream?.getTracks().forEach(track => track.stop());
    this.context?.close().catch(() => {});
    this.onend?.();
  }
}
