// Progress as a beam of light with a bright head.
export default function Beam({ value, live = false, tone = '' }) {
  return (
    <div className={`beamline ${live ? 'live' : ''} ${tone}`} role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <i style={{ transform: `scaleX(${value})` }} /><b style={{ left: `${value * 100}%` }} />
    </div>
  );
}
