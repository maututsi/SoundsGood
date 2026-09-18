export function WaveMark(): React.JSX.Element {
  const bars = [18, 34, 52, 68, 44, 76, 58, 36, 22]

  return (
    <div aria-hidden="true" className="wave-mark">
      {bars.map((height, index) => <span key={index} style={{ height }} />)}
    </div>
  )
}
