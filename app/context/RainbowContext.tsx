import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { usePrefersReducedMotion } from '~/hooks/usePrefersReducedMotion';

type RainbowScopeElement = HTMLElement | SVGElement;

interface RainbowContextType {
  getHue: () => number;
  getIsMouseOnPage: () => boolean;
  registerScope: (el: RainbowScopeElement) => () => void;
  /** Ask iOS for motion access (must be called from a user gesture); no-op elsewhere */
  requestTilt: () => void;
}

const RainbowContext = createContext<RainbowContextType>({
  getHue: () => 0,
  getIsMouseOnPage: () => false,
  registerScope: () => () => {},
  requestTilt: () => {},
});

export function RainbowProvider({ children }: { children: ReactNode }) {
  // Less motion asked for: the colors stay, but hold still
  const reducedMotion = usePrefersReducedMotion();
  const lastMouseX = useRef<number | null>(null);
  const hueRef = useRef(0);
  const isMouseOnPageRef = useRef(false);
  // Per-frame writes go only to registered consumer elements. Setting the
  // variable on :root instead would invalidate inherited styles for the whole
  // document every frame, which crawls on large pages.
  const scopesRef = useRef(new Set<RainbowScopeElement>());

  const updateCssHue = () => {
    const hue = String(hueRef.current);
    for (const el of scopesRef.current) {
      el.style.setProperty('--rainbow-hue', hue);
    }
  };

  useEffect(() => {
    const MOUSE_SENSITIVITY = 0.25;

    const handleMouseMove = (e: MouseEvent) => {
      if (lastMouseX.current !== null) {
        const deltaX = e.clientX - lastMouseX.current;
        hueRef.current = (hueRef.current + deltaX * MOUSE_SENSITIVITY + 360) % 360;
      }
      lastMouseX.current = e.clientX;
      isMouseOnPageRef.current = true;
    };

    const handleMouseEnter = (e: MouseEvent) => {
      lastMouseX.current = e.clientX;
      isMouseOnPageRef.current = true;
    };

    const handleMouseLeave = () => {
      lastMouseX.current = null;
      isMouseOnPageRef.current = false;
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseenter', handleMouseEnter);
    document.addEventListener('mouseleave', handleMouseLeave);

    // Touch devices have no cursor: device tilt (gamma = left/right roll)
    // plays the mouse-X role instead. Delta-based like the mouse, so only
    // CHANGES in tilt move the hue. Note: iOS requires a permission prompt
    // (DeviceOrientationEvent.requestPermission) before events flow, and we
    // don't show one for a decorative effect — Android and other platforms
    // deliver events without asking.
    const TILT_SENSITIVITY = 3; // degrees of hue per degree of roll
    let lastGamma: number | null = null;
    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma == null) return;
      if (lastGamma !== null) {
        const delta = e.gamma - lastGamma;
        // Ignore wild jumps (crossing the ±90° flip point)
        if (Math.abs(delta) < 30) {
          hueRef.current = (hueRef.current + delta * TILT_SENSITIVITY + 360) % 360;
        }
      }
      lastGamma = e.gamma;
    };
    if (typeof window.DeviceOrientationEvent !== 'undefined') {
      window.addEventListener('deviceorientation', handleOrientation);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseenter', handleMouseEnter);
      document.removeEventListener('mouseleave', handleMouseLeave);
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, []);

  useEffect(() => {
    if (reducedMotion) return;

    const RAINBOW_SPEED = 60; // degrees per second
    let frame = 0;
    let lastTimestamp: number | null = null;

    const animate = (timestamp: number) => {
      const deltaTime = lastTimestamp === null ? 0 : (timestamp - lastTimestamp) / 1000;
      lastTimestamp = timestamp;

      hueRef.current = (hueRef.current + RAINBOW_SPEED * deltaTime + 360) % 360;
      // Update CSS directly, no React state update!
      updateCssHue();

      frame = requestAnimationFrame(animate);
    };

    frame = requestAnimationFrame(animate);

    return () => cancelAnimationFrame(frame);
  }, [reducedMotion]);

  // iOS gates deviceorientation behind a permission prompt that can only be
  // triggered from a user gesture (see the tilt listener above). Tapping any
  // rainbow text calls this; after 'granted', the already-registered listener
  // starts receiving events. One attempt per page load; silently ignored on
  // platforms without requestPermission (they never needed it) or on denial.
  const tiltRequestedRef = useRef(false);
  const requestTilt = useCallback(() => {
    if (tiltRequestedRef.current) return;
    tiltRequestedRef.current = true;
    const doe = window.DeviceOrientationEvent as unknown as
      | { requestPermission?: () => Promise<string> }
      | undefined;
    doe?.requestPermission?.().catch(() => {});
  }, []);

  const contextValue = useMemo(
    () => ({
      getHue: () => hueRef.current,
      getIsMouseOnPage: () => isMouseOnPageRef.current,
      registerScope: (el: RainbowScopeElement) => {
        scopesRef.current.add(el);
        el.style.setProperty('--rainbow-hue', String(hueRef.current));
        return () => {
          scopesRef.current.delete(el);
        };
      },
      requestTilt,
    }),
    [requestTilt]
  );

  return <RainbowContext.Provider value={contextValue}>{children}</RainbowContext.Provider>;
}

export function useRainbow() {
  return useContext(RainbowContext);
}

// Ref callback that marks an element as a rainbow scope: the animated
// --rainbow-hue is written to it each frame.
export function useRainbowScope() {
  const { registerScope } = useRainbow();
  const cleanupRef = useRef<(() => void) | null>(null);

  return useCallback(
    (el: RainbowScopeElement | null) => {
      cleanupRef.current?.();
      cleanupRef.current = el ? registerScope(el) : null;
    },
    [registerScope]
  );
}
