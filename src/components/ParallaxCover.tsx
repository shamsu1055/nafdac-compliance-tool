import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';

export interface ParallaxCoverProps {
  onStartVetting: () => void;
  onSelectRegulation: (section: string) => void;
}

interface ShowcaseItem {
  id: string;
  label: string;
  image: string;
  regulation: string;
  callout: string;
}

const SHOWCASE_ITEMS: ShowcaseItem[] = [
  {
    id: 'serum',
    label: 'Serum',
    image: '/assets/parallax/cover-subject.png',
    regulation: 'Regulation 6(1)',
    callout: 'Metric net content verified',
  },
  {
    id: 'perfume',
    label: 'Perfume',
    image: '/assets/parallax/cover-perfume.png',
    regulation: 'Regulation 5(9)',
    callout: 'Fragrance allergen disclosure',
  },
  {
    id: 'bodyspray',
    label: 'Body spray',
    image: '/assets/parallax/cover-bodyspray.png',
    regulation: 'Second Schedule',
    callout: 'Pressurized container caution',
  },
  {
    id: 'lotion',
    label: 'Lotion',
    image: '/assets/parallax/cover-lotion.png',
    regulation: 'Regulation 3(4)',
    callout: 'Origin and claim accuracy',
  },
  {
    id: 'cream',
    label: 'Cream',
    image: '/assets/parallax/cover-cream.png',
    regulation: 'Regulation 9(1)',
    callout: 'Batch and expiry markings',
  },
];

const AUTO_ADVANCE_MS = 6500;

const CLAMP = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export const ParallaxCover: React.FC<ParallaxCoverProps> = ({
  onStartVetting,
  onSelectRegulation,
}) => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const bgLayerRef = useRef<HTMLDivElement | null>(null);
  const titleLayerRef = useRef<HTMLDivElement | null>(null);
  const subjectLayerRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const scrolledPastRef = useRef(false);

  const [logoError, setLogoError] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [userSelected, setUserSelected] = useState(false);
  const [isScrolledPast, setIsScrolledPast] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // Warm-decode the secondary product cutouts after mount for instant tab switches
  useEffect(() => {
    const loaders = SHOWCASE_ITEMS.slice(1).map((item) => {
      const img = new Image();
      img.src = item.image;
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {
          // ignore decode interruptions on unmount
        });
      }
      return img;
    });
    return () => {
      loaders.length = 0;
    };
  }, []);

  // Gentle auto-advance every 6.5s when cover is active and undisturbed
  useEffect(() => {
    if (
      prefersReducedMotion ||
      isHovered ||
      isFocused ||
      userSelected ||
      isScrolledPast
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SHOWCASE_ITEMS.length);
    }, AUTO_ADVANCE_MS);

    return () => window.clearInterval(timer);
  }, [prefersReducedMotion, isHovered, isFocused, userSelected, isScrolledPast]);

  // Cinema-smooth delta-time exponential damping parallax engine
  useEffect(() => {
    const section = sectionRef.current;
    const bgEl = bgLayerRef.current;
    const titleEl = titleLayerRef.current;
    const subjectEl = subjectLayerRef.current;
    if (!section || !bgEl || !titleEl || !subjectEl) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarsePointerQuery = window.matchMedia('(pointer: coarse)');

    let reducedMotion = reducedMotionQuery.matches;
    let coarsePointer = coarsePointerQuery.matches;
    setPrefersReducedMotion(reducedMotion);

    let targetScroll = 0;
    let currentScroll = 0;
    let targetPointerX = 0;
    let targetPointerY = 0;
    let currentPointerX = 0;
    let currentPointerY = 0;
    let rafId: number | null = null;
    let lastTime: number | null = null;

    const applyTransforms = () => {
      if (reducedMotion) {
        bgEl.style.transform = 'translate3d(0, 36px, 0) scale(1.16)';
        titleEl.style.transform = 'none';
        titleEl.style.opacity = '1';
        titleEl.style.filter = 'none';
        subjectEl.style.transform = 'none';
        return;
      }

      const px = coarsePointer ? 0 : currentPointerX;
      const py = coarsePointer ? 0 : currentPointerY;
      const p = currentScroll;

      // z-10 background: slow downward depth lag + subtle pointer drift within vertical overscan
      const bgShiftY = CLAMP(36 + p * 58 + py * 7, -40, 102);
      const bgShiftX = px * 13;
      const bgScale = 1.16 + p * 0.06;
      bgEl.style.transform = `translate3d(${bgShiftX.toFixed(2)}px, ${bgShiftY.toFixed(2)}px, 0) scale(${bgScale.toFixed(4)})`;

      // z-20 monumental title: intermediate depth drift, smooth runway fade, subtle optical rack-focus
      const titleShiftY = p * 66 - py * 4;
      const titleShiftX = -px * 5.5;
      const titleOpacity = CLAMP(1 - Math.max(0, p - 0.44) / 0.5, 0, 1);
      const blurPx = CLAMP(Math.max(0, p - 0.16) / 0.74, 0, 1) * 4;
      titleEl.style.transform = `translate3d(${titleShiftX.toFixed(2)}px, ${titleShiftY.toFixed(2)}px, 0)`;
      titleEl.style.opacity = titleOpacity.toFixed(3);
      titleEl.style.filter = blurPx < 0.08 ? 'none' : `blur(${blurPx.toFixed(2)}px)`;

      // z-30 foreground cosmetic cutout: forward push + opposing fine-pointer parallax,
      // clamped inside bottom overscan (-36px) so the basalt plinth never detaches from the bottom edge
      const subjectShiftY = CLAMP(-p * 24 - py * 8, -32, 10);
      const subjectShiftX = -px * 20;
      const subjectScale = 1 + p * 0.11;
      subjectEl.style.transform = `translate3d(${subjectShiftX.toFixed(2)}px, ${subjectShiftY.toFixed(2)}px, 0) scale(${subjectScale.toFixed(4)})`;
    };

    const tick = (now: number) => {
      rafId = null;

      if (reducedMotion) {
        lastTime = null;
        applyTransforms();
        return;
      }

      const dt = lastTime === null ? 1 / 60 : Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const scrollAlpha = 1 - Math.exp(-dt * 9.5);
      currentScroll += (targetScroll - currentScroll) * scrollAlpha;

      if (coarsePointer) {
        currentPointerX = 0;
        currentPointerY = 0;
      } else {
        const pointerAlpha = 1 - Math.exp(-dt * 7.5);
        currentPointerX += (targetPointerX - currentPointerX) * pointerAlpha;
        currentPointerY += (targetPointerY - currentPointerY) * pointerAlpha;
      }

      const scrollDelta = Math.abs(targetScroll - currentScroll);
      const pointerDelta = coarsePointer
        ? 0
        : Math.max(
            Math.abs(targetPointerX - currentPointerX),
            Math.abs(targetPointerY - currentPointerY)
          );

      const keepRunning = scrollDelta > 0.0005 || pointerDelta > 0.0008;

      if (!keepRunning) {
        currentScroll = targetScroll;
        currentPointerX = coarsePointer ? 0 : targetPointerX;
        currentPointerY = coarsePointer ? 0 : targetPointerY;
        lastTime = null;
      }

      applyTransforms();

      if (keepRunning) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const scheduleFrame = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const computeScrollTarget = () => {
      const rect = section.getBoundingClientRect();
      const travelSpan = Math.max(
        rect.height - window.innerHeight * 0.55,
        window.innerHeight * 0.6,
        1
      );
      return CLAMP(-rect.top / travelSpan, 0, 1);
    };

    const syncScrollThreshold = (p: number) => {
      const past = p > 0.25;
      if (past !== scrolledPastRef.current) {
        scrolledPastRef.current = past;
        setIsScrolledPast(past);
      }
    };

    const updateScroll = () => {
      targetScroll = computeScrollTarget();
      syncScrollThreshold(targetScroll);
      scheduleFrame();
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (reducedMotion || coarsePointer || e.pointerType !== 'mouse') return;
      const rect = section.getBoundingClientRect();
      if (rect.width <= 0 || window.innerHeight <= 0) return;
      targetPointerX = CLAMP(((e.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
      targetPointerY = CLAMP((e.clientY / window.innerHeight - 0.5) * 2, -1, 1);
      scheduleFrame();
    };

    const handlePointerLeave = () => {
      if (reducedMotion || coarsePointer) return;
      targetPointerX = 0;
      targetPointerY = 0;
      scheduleFrame();
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      setPrefersReducedMotion(reducedMotion);
      if (reducedMotion) {
        targetPointerX = 0;
        targetPointerY = 0;
        currentPointerX = 0;
        currentPointerY = 0;
        currentScroll = 0;
        lastTime = null;
      }
      scheduleFrame();
    };

    const handlePointerTypeChange = (e: MediaQueryListEvent) => {
      coarsePointer = e.matches;
      if (coarsePointer) {
        targetPointerX = 0;
        targetPointerY = 0;
        currentPointerX = 0;
        currentPointerY = 0;
      }
      scheduleFrame();
    };

    // Snap initial state on mount so initial paint is exact with zero jump
    targetScroll = computeScrollTarget();
    currentScroll = targetScroll;
    syncScrollThreshold(targetScroll);
    applyTransforms();

    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll, { passive: true });
    section.addEventListener('pointermove', handlePointerMove, { passive: true });
    section.addEventListener('pointerleave', handlePointerLeave, { passive: true });
    reducedMotionQuery.addEventListener('change', handleMotionChange);
    coarsePointerQuery.addEventListener('change', handlePointerTypeChange);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', updateScroll);
      section.removeEventListener('pointermove', handlePointerMove);
      section.removeEventListener('pointerleave', handlePointerLeave);
      reducedMotionQuery.removeEventListener('change', handleMotionChange);
      coarsePointerQuery.removeEventListener('change', handlePointerTypeChange);
    };
  }, []);

  const handleSelectTab = useCallback((index: number) => {
    setActiveIndex(index);
    setUserSelected(true);
  }, []);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = SHOWCASE_ITEMS.length;
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIndex = (index + 1) % count;
    } else if (e.key === 'ArrowLeft') {
      nextIndex = (index - 1 + count) % count;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = count - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      handleSelectTab(nextIndex);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const activeItem = SHOWCASE_ITEMS[activeIndex] ?? SHOWCASE_ITEMS[0];

  return (
    <section
      ref={sectionRef}
      aria-label="NAFDAC Cosmetics Compliance Vetting Studio"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsFocused(false);
        }
      }}
      className="relative isolate z-10 w-full h-[145dvh] motion-reduce:h-[100dvh] bg-[#081914] text-[#F3EFE6] select-none no-print border-b border-[#1F382E]"
    >
      <div className="sticky top-0 h-[100dvh] min-h-[580px] w-full overflow-hidden bg-[#081914]">
        {/* z-10: Overscanned architectural study background plate */}
        <div
          ref={bgLayerRef}
          aria-hidden="true"
          className="absolute inset-x-0 -top-14 -bottom-14 z-10 pointer-events-none will-change-transform origin-center"
          style={{ transform: 'translate3d(0, 36px, 0) scale(1.16)' }}
        >
          <img
            src="/assets/parallax/cover-scene.jpg"
            alt=""
            className="w-full h-full object-cover object-center"
          />
          {/* Subtle edge-framing depth gradient preserving central emerald paneling */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 80% 70% at 50% 44%, rgba(9, 35, 27, 0) 40%, rgba(5, 16, 12, 0.44) 100%)',
            }}
          />
        </div>

        {/* z-20: Monumental live HTML/CSS serif title sandwiched between background and foreground plinth */}
        <div
          ref={titleLayerRef}
          className="absolute inset-0 z-20 flex flex-col items-center justify-center px-3 sm:px-8 pb-[22dvh] sm:pb-[16dvh] pointer-events-none will-change-transform"
        >
          <h1
            className="font-gazette uppercase text-center text-[#F3EFE6] font-normal leading-[0.92] tracking-[-0.02em] max-w-full"
            style={{
              fontSize: 'clamp(2.55rem, min(10vw, 15dvh), 9.5rem)',
            }}
          >
            <span className="block">Cosmetic</span>
            <span className="block">Compliance</span>
          </h1>
        </div>

        {/* z-30: Interactive 5-cosmetic foreground RGBA plinth showcase stack */}
        <div
          ref={subjectLayerRef}
          aria-hidden="true"
          className="absolute inset-x-0 -bottom-9 top-0 z-30 pointer-events-none will-change-transform origin-bottom overflow-hidden"
        >
          {SHOWCASE_ITEMS.map((item, idx) => {
            const isActive = idx === activeIndex;
            return (
              <div
                key={item.id}
                className={`absolute inset-0 flex items-end justify-center origin-bottom transition-[opacity,transform] duration-500 ease-[var(--ease-snappy)] ${
                  isActive
                    ? 'opacity-100 translate-y-0 scale-100'
                    : 'opacity-0 translate-y-[14px] scale-[0.97]'
                }`}
              >
                <img
                  src={item.image}
                  alt=""
                  loading="eager"
                  {...(idx > 0 ? { decoding: 'async' } : {})}
                  className="h-[68dvh] sm:h-[82dvh] w-auto max-w-none object-contain object-bottom"
                />
              </div>
            );
          })}
        </div>

        {/* z-40: Minimal top corner anchors (bar-free, generous top padding) */}
        <div className="absolute inset-x-0 top-0 z-40 px-4 sm:px-9 lg:px-12 pt-5 sm:pt-8 flex items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {!logoError ? (
              <img
                src="/static/nafdac-logo.png"
                alt="NAFDAC Seal"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-7 h-7 sm:w-9 sm:h-9 object-contain shrink-0"
              />
            ) : (
              <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#0F6A45] text-[#F3EFE6] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
            )}
            <span className="font-gazette text-[0.975rem] sm:text-[1.35rem] tracking-[-0.015em] text-[#F3EFE6] whitespace-nowrap">
              NAFDAC · CHP Vetter
            </span>
          </div>

          <button
            type="button"
            onClick={onStartVetting}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full bg-[#09231B]/65 hover:bg-[#0F6A45]/90 backdrop-blur-md border border-[#F3EFE6]/35 hover:border-[#F3EFE6]/70 text-[#F3EFE6] type-sm font-medium transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09231B]"
          >
            <span>Start vetting</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* z-40: Bottom plinth controls (5-cosmetic switcher + dynamic Gazette regulation callout) */}
        <div className="absolute inset-x-0 bottom-0 z-40 px-3 sm:px-9 lg:px-12 pb-4 sm:pb-7 lg:pb-8 flex flex-col lg:flex-row items-center lg:items-end justify-between gap-2.5 sm:gap-3 pointer-events-none">
          {/* Dynamic regulation callout linked to active product on the plinth */}
          <button
            type="button"
            onClick={() => onSelectRegulation(activeItem.regulation)}
            className="order-1 lg:order-2 pointer-events-auto inline-flex items-center gap-2 sm:gap-2.5 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-full bg-[#081914]/82 hover:bg-[#102920]/95 backdrop-blur-md border border-[#F3EFE6]/25 hover:border-[#6EE7B7]/60 text-[#F3EFE6] type-sm font-medium shadow-lg transition-[color,background-color,border-color] duration-200 ease-[var(--ease-snappy)] cursor-pointer max-w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7] focus-visible:ring-offset-2 focus-visible:ring-offset-[#081914]"
          >
            <CheckCircle2 className="w-4 h-4 text-[#6EE7B7] shrink-0" aria-hidden="true" />
            <span className="truncate">
              {activeItem.regulation} · {activeItem.callout}
            </span>
          </button>

          {/* Connected 5-cosmetic plinth showcase selector */}
          <div
            role="tablist"
            aria-label="Cosmetic category showcase"
            className="order-2 lg:order-1 pointer-events-auto inline-flex flex-wrap sm:flex-nowrap items-center justify-center gap-0.5 sm:gap-1 p-1 rounded-full bg-[#081914]/82 backdrop-blur-md border border-[#F3EFE6]/20 shadow-lg max-w-full"
          >
            {SHOWCASE_ITEMS.map((item, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => handleSelectTab(idx)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`relative px-2 sm:px-3 py-1.5 rounded-full type-sm whitespace-nowrap cursor-pointer transition-[color,background-color] duration-200 ease-[var(--ease-snappy)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7] ${
                    isActive
                      ? 'text-[#F3EFE6] font-medium bg-[#F3EFE6]/10'
                      : 'text-[#F3EFE6]/72 hover:text-[#F3EFE6] hover:bg-[#F3EFE6]/5 font-normal'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-2.5 bottom-0.5 h-[2px] rounded-full bg-[#6EE7B7]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
