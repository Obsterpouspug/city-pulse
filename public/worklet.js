import { Engine } from './dsp.js';
registerProcessor('psy', class extends AudioWorkletProcessor {
  constructor({ processorOptions: o }) {
    super(); this.e = new Engine(sampleRate, o.seed); Object.assign(this.e.data, o.data); this.e.enter('intro');
    this.port.onmessage = ({ data: m }) => { if (m.data) Object.assign(this.e.data, m.data); if (m.bike) { this.e.bikes.push(m.bike); if (this.e.bikes.length > 40) this.e.bikes.shift(); } if (m.train && this.e.trains.length < 14) this.e.trains.push(m.train); if (m.game !== undefined) this.e.game(m.game, m.seed); if (m.hot !== undefined) this.e.hot = m.hot; if (m.melody) this.e.newMelody(); if (m.jump) this.e.jump(m.jump); };
  }
  process(_, [out]) {
    const base = currentTime - this.e.frame / sampleRate; /* measured every block, so a hiccup can never shift events */ this.e.render(out[0], out[1] ?? out[0]);
    if (this.e.events.length) { for (const x of this.e.events) x.t += base; this.port.postMessage(this.e.events); this.e.events = []; }
    return true;
  }
});
