import { useRef, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { scrollBehavior } from '~/lib/motion';
import { CATEGORIES } from '~/lib/types';

export function CategoryNav() {
  const location = useLocation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(false);

  const isHome = location.pathname === '/' || location.pathname === '';

  // Get current category from path
  const currentCategory = CATEGORIES.find(
    (cat) => location.pathname === cat.path || location.pathname.startsWith(cat.path + '/')
  );
  const currentIndex = currentCategory ? CATEGORIES.indexOf(currentCategory) : -1;

  // Set navigation direction class before view transition starts. This is an
  // intentional imperative handoff to CSS (read via [data-nav-direction]); it
  // must land before React re-renders, so an effect would be too late.
  const handleNavClick = (targetIndex: number) => {
    const direction = targetIndex > currentIndex ? 'left' : 'right';
    // Must run synchronously on click, before React Router captures the
    // view-transition snapshot — an effect would fire too late, so the
    // immutability rule's "use an effect" suggestion doesn't apply here.
    // eslint-disable-next-line react-hooks/immutability
    document.documentElement.dataset.navDirection = direction;
  };

  const updateScrollArrows = () => {
    const el = scrollRef.current;
    if (!el) return;
    setShowLeftArrow(el.scrollLeft > 0);
    setShowRightArrow(el.scrollLeft < el.scrollWidth - el.clientWidth - 1);
  };

  useEffect(() => {
    updateScrollArrows();
    window.addEventListener('resize', updateScrollArrows);
    return () => window.removeEventListener('resize', updateScrollArrows);
  }, []);

  useEffect(() => {
    if (currentCategory && scrollRef.current) {
      const strip = scrollRef.current;
      const activeTab = strip.querySelector<HTMLElement>(`[data-category="${currentCategory.id}"]`);
      if (activeTab) {
        // Center the tab by scrolling the strip itself. `scrollIntoView` on
        // the tab also moved the browser's keyboard starting point to it, so
        // the first Tab press on a category page landed on the *next* tab,
        // past the logo, the search box and the tabs before it.
        const tab = activeTab.getBoundingClientRect();
        const box = strip.getBoundingClientRect();
        strip.scrollTo({
          left: strip.scrollLeft + tab.left - box.left - (box.width - tab.width) / 2,
          behavior: scrollBehavior(),
        });
      }
    }
  }, [currentCategory]);

  // Back/forward navigations have no click, so clear the direction to fall back
  // to the default transition. Clearing on a timer instead would race the live
  // view transition and restart its animation (slide -> fade) mid-flight.
  useEffect(() => {
    const onPop = () => {
      delete document.documentElement.dataset.navDirection;
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const scroll = (direction: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const scrollAmount = 200;
    el.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: scrollBehavior(),
    });
  };

  const navClasses = [
    'category-nav',
    isHome ? 'category-nav--hidden' : 'category-nav--visible',
  ].join(' ');

  return (
    <nav className={navClasses} aria-label="Categories">
      {/* The arrows are for a mouse. The keyboard does not need them, because a
          focused tab scrolls into view, and it must not land on one: an arrow
          disappears at the end of the strip and would take the focus along. */}
      <button
        onClick={() => scroll('left')}
        className={`category-nav-arrow category-nav-arrow--left${showLeftArrow ? ' category-nav-arrow--shown' : ''}`}
        aria-label="Scroll left"
        tabIndex={-1}
      >
        <ChevronLeft size={16} />
      </button>

      {/* Scrollable tabs container */}
      <div ref={scrollRef} onScroll={updateScrollArrows} className="category-nav-scroll">
        <div className="category-nav-tabs">
          {CATEGORIES.map((category, index) => {
            const isActive = currentCategory?.id === category.id;
            return (
              <Link
                key={category.id}
                to={category.path}
                prefetch="render"
                viewTransition
                onClick={() => handleNavClick(index)}
                data-category={category.id}
                className={`category-tab ${isActive ? 'category-tab--active' : ''}`}
                style={
                  {
                    '--tab-index': index,
                    '--tab-hue': category.color.hue,
                  } as React.CSSProperties
                }
              >
                {category.name}
              </Link>
            );
          })}
        </div>
      </div>

      <button
        onClick={() => scroll('right')}
        className={`category-nav-arrow category-nav-arrow--right${showRightArrow ? ' category-nav-arrow--shown' : ''}`}
        aria-label="Scroll right"
        tabIndex={-1}
      >
        <ChevronRight size={16} />
      </button>
    </nav>
  );
}
