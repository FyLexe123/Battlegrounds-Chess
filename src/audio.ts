export type MusicMode = 'menu' | 'match' | 'battle'

export class AudioEngine {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private music: GainNode | null = null
  private effects: GainNode | null = null
  private timer: number | null = null
  private step = 0
  private mode: MusicMode = 'match'
  private muted = false
  private masterLevel = 0.72
  private musicLevel = 0.34
  private effectsLevel = 0.62

  async enable() {
    if (!this.context) {
      const AudioContextClass = window.AudioContext
      this.context = new AudioContextClass()
      this.master = this.context.createGain()
      this.music = this.context.createGain()
      this.effects = this.context.createGain()
      this.music.connect(this.master)
      this.effects.connect(this.master)
      this.master.connect(this.context.destination)
      this.applyLevels()
    }
    if (this.context.state === 'suspended') await this.context.resume()
    this.startMusic(this.mode)
  }

  setMode(mode: MusicMode) {
    this.mode = mode
    if (this.context?.state === 'running') this.startMusic(mode)
  }

  setMuted(muted: boolean) {
    this.muted = muted
    this.applyLevels()
  }

  setMasterVolume(value: number) {
    this.masterLevel = value
    this.applyLevels()
  }

  setMusicVolume(value: number) {
    this.musicLevel = value
    this.applyLevels()
  }

  setEffectsVolume(value: number) {
    this.effectsLevel = value
    this.applyLevels()
  }

  private applyLevels() {
    if (!this.context || !this.master || !this.music || !this.effects) return
    const now = this.context.currentTime
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.masterLevel, now, 0.04)
    this.music.gain.setTargetAtTime(this.musicLevel, now, 0.04)
    this.effects.gain.setTargetAtTime(this.effectsLevel, now, 0.025)
  }

  private startMusic(mode: MusicMode) {
    if (!this.context || !this.music) return
    if (this.timer !== null) window.clearInterval(this.timer)
    this.step = 0
    this.playMusicBar()
    const interval = mode === 'battle' ? 2200 : mode === 'menu' ? 5200 : 3600
    this.timer = window.setInterval(() => this.playMusicBar(), interval)
  }

  private playMusicBar() {
    if (!this.context || !this.music || this.context.state !== 'running') return
    const ctx = this.context
    const baseChords: Record<MusicMode, number[][]> = {
      menu: [[110, 164.81, 220], [98, 146.83, 196], [130.81, 164.81, 196], [87.31, 130.81, 174.61]],
      match: [[110, 164.81, 220], [130.81, 164.81, 196], [98, 146.83, 196], [110, 164.81, 220]],
      battle: [[73.42, 110, 146.83], [82.41, 123.47, 164.81], [65.41, 98, 130.81], [73.42, 110, 146.83]],
    }
    const chord = baseChords[this.mode][this.step % 4]
    const start = ctx.currentTime + 0.04
    const duration = this.mode === 'battle' ? 2.05 : this.mode === 'menu' ? 4.8 : 3.25
    chord.forEach((frequency, index) => {
      const oscillator = ctx.createOscillator()
      const envelope = ctx.createGain()
      const filter = ctx.createBiquadFilter()
      oscillator.type = index === 0 ? 'triangle' : 'sine'
      oscillator.frequency.setValueAtTime(frequency, start)
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(this.mode === 'battle' ? 520 : 680, start)
      envelope.gain.setValueAtTime(0.0001, start)
      envelope.gain.linearRampToValueAtTime(index === 0 ? 0.12 : 0.075, start + 0.65)
      envelope.gain.setTargetAtTime(0.0001, start + duration - 0.45, 0.35)
      oscillator.connect(filter)
      filter.connect(envelope)
      envelope.connect(this.music!)
      oscillator.start(start)
      oscillator.stop(start + duration + 0.8)
    })
    if (this.mode === 'battle') {
      const bass = ctx.createOscillator()
      const bassGain = ctx.createGain()
      bass.type = 'sine'
      bass.frequency.setValueAtTime(chord[0] / 2, start)
      bassGain.gain.setValueAtTime(0.0001, start)
      bassGain.gain.linearRampToValueAtTime(0.11, start + 0.08)
      bassGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.75)
      bass.connect(bassGain)
      bassGain.connect(this.music)
      bass.start(start)
      bass.stop(start + 0.8)
    }
    this.step += 1
  }

  playMove(capture = false) {
    if (!this.context || !this.effects || this.context.state !== 'running') return
    const ctx = this.context
    const start = ctx.currentTime
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()
    oscillator.type = capture ? 'triangle' : 'sine'
    oscillator.frequency.setValueAtTime(capture ? 190 : 520, start)
    oscillator.frequency.exponentialRampToValueAtTime(capture ? 72 : 760, start + (capture ? 0.28 : 0.11))
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.linearRampToValueAtTime(capture ? 0.32 : 0.13, start + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + (capture ? 0.38 : 0.16))
    oscillator.connect(gain)
    gain.connect(this.effects)
    oscillator.start(start)
    oscillator.stop(start + (capture ? 0.4 : 0.18))
    if (capture) this.playImpact()
  }

  playCheck() {
    if (!this.context || !this.effects || this.context.state !== 'running') return
    const ctx = this.context
    ;[440, 554.37].forEach((frequency, index) => {
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()
      const start = ctx.currentTime + index * 0.13
      oscillator.type = 'sawtooth'
      oscillator.frequency.setValueAtTime(frequency, start)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.linearRampToValueAtTime(0.12, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22)
      oscillator.connect(gain)
      gain.connect(this.effects!)
      oscillator.start(start)
      oscillator.stop(start + 0.24)
    })
  }

  private playImpact() {
    if (!this.context || !this.effects) return
    const ctx = this.context
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(95, ctx.currentTime)
    oscillator.frequency.exponentialRampToValueAtTime(38, ctx.currentTime + 0.22)
    gain.gain.setValueAtTime(0.18, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.24)
    oscillator.connect(gain)
    gain.connect(this.effects)
    oscillator.start()
    oscillator.stop(ctx.currentTime + 0.25)
  }

  dispose() {
    if (this.timer !== null) window.clearInterval(this.timer)
    this.timer = null
    void this.context?.close()
    this.context = null
    this.master = null
    this.music = null
    this.effects = null
  }
}
