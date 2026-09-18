import type { ProjectTone } from '../types/project'

type ProjectWaveformProps = {
  tone: ProjectTone
  large?: boolean
}

const bars = [22, 31, 17, 44, 56, 32, 68, 48, 76, 35, 58, 25, 46, 64, 38, 54, 29, 42, 20, 35, 16, 27, 13, 21]

export function ProjectWaveform({ tone, large = false }: ProjectWaveformProps): React.JSX.Element {
  return (
    <div aria-hidden="true" className={`audio-wave audio-wave-${tone}${large ? ' audio-wave-large' : ''}`}>
      {bars.map((height, index) => <span key={index} style={{ height: `${height}%` }} />)}
    </div>
  )
}
