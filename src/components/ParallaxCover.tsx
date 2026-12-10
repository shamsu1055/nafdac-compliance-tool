import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';

export interface ParallaxCoverProps {
  onStartVetting: () => void;
  onSelectRegulation: (section: string) => void;
}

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
  const [logoError, setLogoError] = useState(false);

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

    let targetPointerX = 0;
    let targetPointerY = 0;
    let currentPointerX = 0;
    let currentPointerY = 0;
    let scrollProgress = 0;
    let rafId: number | null = null;

    const applyTransforms = () => {
      if (reducedMotion) {
        bgEl.style.transform = 'translate3d(0, 44px, 0) scale(1.16)';
        titleEl.style.transform = 'none';
        titleEl.style.opacity = '1';
        subjectEl.style.transform = 'none';
        return;
      }

      const px = coarsePointer ? 0 : currentPointerX;
      const py = coarsePointer ? 0 : currentPointerY;
      const p = scrollProgress;

      // z-10 background: slow downward lag + subtle pointer drift inside generous overscan
      // Base +44px offset aligns the study wall behind the foreground basalt plinth
      const bgShiftY = 44 + p * 84 + py * 7;
      const bgShiftX = px * 12;
      const bgScale = 1.16 + p * 0.03;
      bgEl.style.transform = `translate3d(${bgShiftX.toFixed(2)}px, ${bgShiftY.toFixed(2)}px, 0) scale(${bgScale.toFixed(4)})`;

      // z-20 monumental title: intermediate depth speed between wall and foreground bottle
      const titleShiftY = p * 44 - py * 3.5;
      const titleShiftX = -px * 5;
      const titleOpacity = CLAMP(1 - Math.max(0, p - 0.55) / 0.45, 0, 1);
      titleEl.style.transform = `translate3d(${titleShiftX.toFixed(2)}px, ${titleShiftY.toFixed(2)}px, 0)`;
      titleEl.style.opacity = titleOpacity.toFixed(3);

      // z-30 foreground cutout: faster upward push + opposing fine-pointer parallax,
      // clamped within bottom overscan (-36px) so the basalt plinth stays anchored to the bottom edge
      const subjectShiftY = CLAMP(-p * 24 - py * 8, -32, 12);
      const subjectShiftX = -px * 20;
      const subjectScale = 1 + p * 0.038;
      subjectEl.style.transform = `translate3d(${subjectShiftX.toFixed(2)}px, ${subjectShiftY.toFixed(2)}px, 0) scale(${subjectScale.toFixed(4)})`;
    };

    const tick = () => {
      rafId = null;
      if (reducedMotion) {
        applyTransforms();
        return;
      }

      const dx = targetPointerX - currentPointerX;
      const dy = targetPointerY - currentPointerY;
      const needsLerp = !coarsePointer && (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001);

      if (needsLerp) {
        currentPointerX += dx * 0.09;
        currentPointerY += dy * 0.09;
      } else {
        currentPointerX = targetPointerX;
        currentPointerY = targetPointerY;
      }

      applyTransforms();

      if (needsLerp) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const scheduleFrame = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const updateScroll = () => {
      const rect = section.getBoundingClientRect();
      const vh = Math.max(rect.height, window.innerHeight, 1);
      scrollProgress = CLAMP(-rect.top / vh, 0, 1);
      scheduleFrame();
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (reducedMotion || coarsePointer || e.pointerType !== 'mouse') return;
      const rect = section.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      targetPointerX = CLAMP(((e.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
      targetPointerY = CLAMP(((e.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);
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
      if (reducedMotion) {
        targetPointerX = 0;
        targetPointerY = 0;
        currentPointerX = 0;
        currentPointerY = 0;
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

    updateScroll();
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

  return (
    <section
      ref={sectionRef}
      aria-label="NAFDAC Cosmetics Compliance Vetting Studio"
      className="relative isolate z-10 w-full h-[100dvh] min-h-[580px] overflow-hidden bg-[#09231B] text-[#F3EFE6] select-none no-print border-b border-[#1F382E]"
    >
      {/* z-10: Overscanned architectural study background plate */}
      <div
        ref={bgLayerRef}
        aria-hidden="true"
        className="absolute inset-0 z-10 pointer-events-none will-change-transform origin-center"
        style={{ transform: 'translate3d(0, 44px, 0) scale(1.16)' }}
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
              'radial-gradient(ellipse 80% 70% at 50% 44%, rgba(9, 35, 27, 0) 40%, rgba(5, 16, 12, 0.42) 100%)',
          }}
        />
      </div>

      {/* z-20: Monumental live HTML/CSS serif title sandwiched between background and foreground bottle */}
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

      {/* z-30: Foreground transparent RGBA serum bottle + cosmetic carton + basalt plinth cutout */}
      <div
        ref={subjectLayerRef}
        aria-hidden="true"
        className="absolute inset-x-0 -bottom-9 top-0 z-30 pointer-events-none will-change-transform origin-bottom flex items-end justify-center overflow-hidden"
      >
        <img
          src="/assets/parallax/cover-subject.png"
          alt=""
          className="h-[68dvh] sm:h-[82dvh] w-auto max-w-none object-contain object-bottom"
        />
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

      {/* z-40: Interactive plinth callout positioned in the open pocket beside the cosmetic carton */}
      <div className="absolute z-40 bottom-6 inset-x-4 flex justify-center md:inset-x-auto md:bottom-[19dvh] md:left-[calc(50%+19.5dvh)]">
        <button
          type="button"
          onClick={() => onSelectRegulation('Regulation 6(1)')}
          className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-[#0B1C16]/78 hover:bg-[#102920]/95 backdrop-blur-md border border-[#F3EFE6]/25 hover:border-[#6EE7B7]/60 text-[#F3EFE6] type-sm font-medium shadow-lg transition-colors duration-200 cursor-pointer max-w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EE7B7] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09231B]"
        >
          <CheckCircle2 className="w-4 h-4 text-[#6EE7B7] shrink-0" aria-hidden="true" />
          <span className="truncate">Regulation 6(1) · Net content verified</span>
        </button>
      </div>
    </section>
  );
};
