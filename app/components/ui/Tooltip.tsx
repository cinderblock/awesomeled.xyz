import * as RadixTooltip from '@radix-ui/react-tooltip';
import { useState } from 'react';

/**
 * One provider for every tooltip on the page (mounted by the layout). A
 * provider per tooltip made each table row carry several of them, which
 * showed up as slow renders on the big tables.
 */
export function TooltipProvider({ children }: { children: React.ReactNode }) {
  return <RadixTooltip.Provider delayDuration={250}>{children}</RadixTooltip.Provider>;
}

/**
 * Styled tooltip (replaces the browser's ugly `title=` bubbles).
 * Only use for EXTRA information — never to repeat the trigger's own label.
 * Opens on hover and keyboard focus, and on a tap when the trigger is plain
 * text or a badge. Tapping a link or a button does what it says instead, so
 * what a touch user needs to know about one belongs inline or in MoreInfo.
 * Renders children unwrapped when there is no content.
 */
export function Tooltip({
  content,
  children,
}: {
  content: React.ReactNode;
  children: React.ReactElement;
}) {
  const [open, setOpen] = useState(false);
  if (content == null || content === '') return children;
  return (
    <RadixTooltip.Root open={open} onOpenChange={setOpen}>
      <RadixTooltip.Trigger
        asChild
        onClick={(event) => {
          const { pointerType } = event.nativeEvent as PointerEvent;
          if (pointerType !== 'touch' || event.currentTarget.matches('a, button')) return;
          // Radix closes a tooltip on every click unless told not to. The next
          // tap, here or elsewhere, closes it like any tap outside.
          event.preventDefault();
          setOpen(true);
        }}
      >
        {children}
      </RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content className="ui-tooltip" sideOffset={6} collisionPadding={8}>
          {content}
          <RadixTooltip.Arrow className="ui-tooltip-arrow" />
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}
