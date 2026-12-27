import * as Primitive from '@radix-ui/react-checkbox';
import { Check } from 'lucide-react';

/** A checkbox and its label, in one target. */
export function Checkbox({
  checked,
  onChange,
  className,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`checkbox${className ? ` ${className}` : ''}`}>
      <Primitive.Root
        className="checkbox-box"
        checked={checked}
        onCheckedChange={(next) => onChange(next === true)}
      >
        <Primitive.Indicator className="checkbox-mark">
          <Check size={12} strokeWidth={3} aria-hidden="true" />
        </Primitive.Indicator>
      </Primitive.Root>
      <span>{children}</span>
    </label>
  );
}
