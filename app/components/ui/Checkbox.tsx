import * as Primitive from '@radix-ui/react-checkbox';
import { Check, Minus } from 'lucide-react';

/**
 * A checkbox and its label, in one target. `indeterminate` is for a box that
 * stands for several things of which only some are on; clicking it turns on the rest.
 */
export function Checkbox({
  checked,
  onChange,
  className,
  children,
}: {
  checked: boolean | 'indeterminate';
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
          {checked === 'indeterminate' ? (
            <Minus size={12} strokeWidth={3} aria-hidden="true" />
          ) : (
            <Check size={12} strokeWidth={3} aria-hidden="true" />
          )}
        </Primitive.Indicator>
      </Primitive.Root>
      <span>{children}</span>
    </label>
  );
}
