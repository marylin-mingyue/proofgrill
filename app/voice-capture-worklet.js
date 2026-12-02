class PhraseCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.reset();
    this.port.onmessage = ({ data }) => {
      this.paused = data === 'pause';
      this.reset();
    };
  }

  reset() {
    this.preRoll = [];
    this.frames = [];
    this.voiced = 0;
    this.quiet = 0;
    this.length = 0;
  }

  process(inputs) {
    if (this.paused) return true;
    const input = inputs[0]?.[0];
    if (!input?.length) return true;
    let sum = 0;
    for (const sample of input) sum += sample * sample;
    const hasVoice = Math.sqrt(sum / input.length) > .009;
    const frame = input.slice();
    if (!this.length) {
      this.preRoll.push(frame);
      if (this.preRoll.length * input.length > sampleRate * .24) this.preRoll.shift();
      this.voiced = hasVoice ? this.voiced + input.length : Math.max(0, this.voiced - input.length);
      if (this.voiced < sampleRate * .065) return true;
      this.frames = this.preRoll;
      this.preRoll = [];
      this.length = this.frames.length * input.length;
      this.port.postMessage({ type: 'speech' });
      return true;
    }
    this.frames.push(frame);
    this.length += input.length;
    this.quiet = hasVoice ? 0 : this.quiet + input.length;
    if (this.quiet >= sampleRate * .5 || this.length >= sampleRate * 12) {
      const samples = new Float32Array(this.length);
      let offset = 0;
      for (const part of this.frames) {
        samples.set(part, offset);
        offset += part.length;
      }
      this.frames = [];
      this.length = this.quiet = this.voiced = 0;
      this.port.postMessage({ type: 'phrase', samples }, [samples.buffer]);
    }
    return true;
  }
}
registerProcessor('proof-phrase-capture', PhraseCapture);
