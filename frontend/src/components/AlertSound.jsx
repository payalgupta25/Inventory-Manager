import { useState } from 'react'
import Icon from './Icon'

let audioContext

function preferenceKey(userId) {
  return `stockroom-alert-sound:${userId}`
}

export function isAlertSoundEnabled(userId) {
  try { return localStorage.getItem(preferenceKey(userId)) === 'on' } catch { return false }
}

export async function playAlertSound() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (!AudioContextClass) return false
    if (!audioContext || audioContext.state === 'closed') audioContext = new AudioContextClass()
    if (audioContext.state !== 'running') await audioContext.resume()

    const now = audioContext.currentTime
    ;[740, 988].forEach((frequency, index) => {
      const startAt = now + index * 0.14
      const oscillator = audioContext.createOscillator()
      const gain = audioContext.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.setValueAtTime(frequency, startAt)
      gain.gain.setValueAtTime(0.0001, startAt)
      gain.gain.exponentialRampToValueAtTime(0.12, startAt + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.12)
      oscillator.connect(gain)
      gain.connect(audioContext.destination)
      oscillator.start(startAt)
      oscillator.stop(startAt + 0.13)
    })
    return true
  } catch {
    return false
  }
}

export default function AlertSoundToggle({ userId }) {
  const [enabled, setEnabled] = useState(() => isAlertSoundEnabled(userId))

  async function toggle() {
    const next = !enabled
    setEnabled(next)
    try { localStorage.setItem(preferenceKey(userId), next ? 'on' : 'off') } catch { /* Sound can still be enabled for this visit. */ }
    if (next) await playAlertSound()
  }

  return (
    <button className={`sound-toggle${enabled ? ' sound-toggle-on' : ''}`} type="button" onClick={toggle} aria-pressed={enabled} aria-label={`Alert sound ${enabled ? 'on' : 'off'}. ${enabled ? 'Turn off' : 'Turn on'} alert sound`} title={`Alert sound ${enabled ? 'on' : 'off'}; click to ${enabled ? 'turn off' : 'turn on'}`}>
      <Icon name={enabled ? 'sound' : 'soundOff'} size={16} /><span>Sound {enabled ? 'on' : 'off'}</span>
    </button>
  )
}
