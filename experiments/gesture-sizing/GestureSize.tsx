import icon from '../../src/ui/assets/gesture-size.svg';

export function GestureSize({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled: boolean }) {
  return <label className="gesture-size"><img src={icon} alt="" />
    <input aria-label="Gesture 尺寸" inputMode="decimal" value={value} disabled={disabled} onChange={event => onChange(event.target.value)} />
  </label>;
}
