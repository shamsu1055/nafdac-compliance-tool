import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Cloud, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { AppView } from './TopHeader.tsx';

export interface CurvedStudioHeroProps {
  historyCount: number;
  isDark: boolean;
  isExiting: boolean;
  isReturning: boolean;
  firebaseUser: {
    uid: string;
    displayName: string | null;
    email: string | null;
    photoURL: string | null;
  } | null;
  authReady: boolean;
  isSigningIn: boolean;
  onSelectView: (view: Exclude<AppView, 'landing'>) => void;
  onStartVetting: () => void;
  onSelectRegulation: (section: string) => void;
  onOpenCloudSync: () => void;
  onSignInGoogle: () => void;
  onToggleTheme: () => void;
}

interface CarouselCardItem {
  id: string;
  category: string;
  regulation: string;
  clauseNote: string;
  image: string;
  objectPosition: string;
  motionVariant: 'a' | 'b';
  motionDelay: string;
}

const IMG_SERUM = new URL(
  '../assets/images/cosmetic_serum_dropper_1797590124777.jpg',
  import.meta.url
).href;
const IMG_PERFUME = new URL(
  '../assets/images/cosmetic_perfume_flacon_1797590127746.jpg',
  import.meta.url
).href;
const IMG_AEROSOL = new URL(
  '../assets/images/cosmetic_aerosol_spray_1797590127956.jpg',
  import.meta.url
).href;
const IMG_LOTION = new URL(
  '../assets/images/cosmetic_body_lotion_1797590127243.jpg',
  import.meta.url
).href;
const IMG_CREAM = new URL(
  '../assets/images/cosmetic_face_cream_1797590125278.jpg',
  import.meta.url
).href;
const IMG_SOAP = new URL(
  '../assets/images/cosmetic_botanical_soap_1797590128982.jpg',
  import.meta.url
).href;
const IMG_TOILET_CLEANER = new URL(
  '../assets/images/household_toilet_cleaner_1797593224184.jpg',
  import.meta.url
).href;
const IMG_DETERGENT = new URL(
  '../assets/images/household_laundry_detergent_1797593225203.jpg',
  import.meta.url
).href;
const IMG_HAND_WASH = new URL(
  '../assets/images/household_hand_wash_1797593227008.jpg',
  import.meta.url
).href;
const IMG_AIR_FRESHENER = new URL(
  '../assets/images/household_air_freshener_1797593226138.jpg',
  import.meta.url
).href;
const IMG_INCENSE = new URL(
  '../assets/images/household_incense_sticks_1797593229303.jpg',
  import.meta.url
).href;

// 16 spaced Cosmetics & Household Products (CHP) cards for seamless 100vw edge-to-edge coverage
const CAROUSEL_CARDS: CarouselCardItem[] = [
  {
    id: 'serum-net',
    category: 'Facial Serum',
    regulation: 'Regulation 6(1)',
    clauseNote: 'Metric net content',
    image: IMG_SERUM,
    objectPosition: '50% 48%',
    motionVariant: 'a',
    motionDelay: '0s',
  },
  {
    id: 'hand-wash-inci',
    category: 'Liquid Hand Wash',
    regulation: 'Regulation 5(1)',
    clauseNote: 'Ingredient order',
    image: IMG_HAND_WASH,
    objectPosition: '50% 50%',
    motionVariant: 'b',
    motionDelay: '-1.8s',
  },
  {
    id: 'perfume-allergen',
    category: 'Eau de Parfum',
    regulation: 'Regulation 5(9)',
    clauseNote: 'Fragrance allergens',
    image: IMG_PERFUME,
    objectPosition: '50% 45%',
    motionVariant: 'a',
    motionDelay: '-3.4s',
  },
  {
    id: 'detergent-factory',
    category: 'Laundry Detergent',
    regulation: 'Regulation 7(1)',
    clauseNote: 'Factory address',
    image: IMG_DETERGENT,
    objectPosition: '50% 50%',
    motionVariant: 'b',
    motionDelay: '-5.1s',
  },
  {
    id: 'aerosol-caution',
    category: 'Body Mist Spray',
    regulation: 'Second Schedule',
    clauseNote: 'Pressurized caution',
    image: IMG_AEROSOL,
    objectPosition: '48% 55%',
    motionVariant: 'a',
    motionDelay: '-2.6s',
  },
  {
    id: 'toilet-cleaner-warnings',
    category: 'Toilet Cleaner',
    regulation: 'Regulation 13',
    clauseNote: 'Safety & hazard warnings',
    image: IMG_TOILET_CLEANER,
    objectPosition: '50% 50%',
    motionVariant: 'b',
    motionDelay: '-6.4s',
  },
  {
    id: 'lotion-origin',
    category: 'Body Lotion',
    regulation: 'Regulation 3(4)',
    clauseNote: 'Origin & claims',
    image: IMG_LOTION,
    objectPosition: '48% 52%',
    motionVariant: 'a',
    motionDelay: '-4.2s',
  },
  {
    id: 'air-freshener-identity',
    category: 'Air Freshener',
    regulation: 'Regulation 4',
    clauseNote: 'Product identity',
    image: IMG_AIR_FRESHENER,
    objectPosition: '50% 54%',
    motionVariant: 'b',
    motionDelay: '-7.5s',
  },
  {
    id: 'cream-dates',
    category: 'Botanical Cream',
    regulation: 'Regulation 9(1)',
    clauseNote: 'Date markings',
    image: IMG_CREAM,
    objectPosition: '56% 52%',
    motionVariant: 'a',
    motionDelay: '-1.2s',
  },
  {
    id: 'incense-storage',
    category: 'Incense Sticks',
    regulation: 'Regulation 10',
    clauseNote: 'Storage & handling',
    image: IMG_INCENSE,
    objectPosition: '50% 52%',
    motionVariant: 'b',
    motionDelay: '-8.3s',
  },
  {
    id: 'soap-exemptions',
    category: 'Cleansing Soap',
    regulation: 'Regulation 14',
    clauseNote: 'Soap provisions',
    image: IMG_SOAP,
    objectPosition: '50% 52%',
    motionVariant: 'a',
    motionDelay: '-5.8s',
  },
  {
    id: 'detergent-regno',
    category: 'Liquid Detergent',
    regulation: 'Regulation 12',
    clauseNote: 'Registration number',
    image: IMG_DETERGENT,
    objectPosition: '50% 42%',
    motionVariant: 'b',
    motionDelay: '-9.1s',
  },
  {
    id: 'elixir-batch',
    category: 'Botanical Elixir',
    regulation: 'Regulation 8',
    clauseNote: 'Batch marking',
    image: IMG_SERUM,
    objectPosition: '50% 60%',
    motionVariant: 'a',
    motionDelay: '-3.0s',
  },
  {
    id: 'diffuser-origin',
    category: 'Reed Diffuser',
    regulation: 'Regulation 11(1)',
    clauseNote: 'Country of origin',
    image: IMG_AIR_FRESHENER,
    objectPosition: '46% 48%',
    motionVariant: 'b',
    motionDelay: '-6.9s',
  },
  {
    id: 'hand-cleanser-legibility',
    category: 'Hand Cleanser',
    regulation: 'Regulation 3(1)',
    clauseNote: 'English legibility',
    image: IMG_HAND_WASH,
    objectPosition: '50% 56%',
    motionVariant: 'a',
    motionDelay: '-4.7s',
  },
  {
    id: 'toilet-gel-scope',
    category: 'Toilet Disinfectant',
    regulation: 'Regulation 2',
    clauseNote: 'Mandatory scope',
    image: IMG_TOILET_CLEANER,
    objectPosition: '50% 44%',
    motionVariant: 'b',
    motionDelay: '-2.1s',
  },
];

// Cylinder geometry constants (1440 x 1080 architectural unit basis)
const STAGE_W = 1440;
const STAGE_H = 1080;
const PITCH = 196;
const NUM_CARDS = CAROUSEL_CARDS.length;
const TRACK_LEN = PITCH * NUM_CARDS; // 3136u seamless ring
const AUTO_DRIFT_SPEED = 50; // ~50u per second right -> left
const CORNER_RADIUS_U = 15;

/**
 * Builds a rounded quadrilateral SVG path string in pixels for `clip-path: path(...)`.
 * Four corners are (0, yTL), (w, yTR), (w, yBR), (0, yBL).
 */
function buildRoundedQuadPath(
  w: number,
  yTL: number,
  yTR: number,
  yBR: number,
  yBL: number,
  r: number
): string {
  const pts: Array<[number, number]> = [
    [0, yTL],
    [w, yTR],
    [w, yBR],
    [0, yBL],
  ];

  const commands: string[] = [];
  for (let i = 0; i < 4; i++) {
    const prev = pts[(i + 3) % 4];
    const curr = pts[i];
    const next = pts[(i + 1) % 4];

    const vx1 = prev[0] - curr[0];
    const vy1 = prev[1] - curr[1];
    const len1 = Math.hypot(vx1, vy1) || 1;
    const d1 = Math.min(r, len1 * 0.45);

    const vx2 = next[0] - curr[0];
    const vy2 = next[1] - curr[1];
    const len2 = Math.hypot(vx2, vy2) || 1;
    const d2 = Math.min(r, len2 * 0.45);

    const sx = curr[0] + (vx1 / len1) * d1;
    const sy = curr[1] + (vy1 / len1) * d1;
    const ex = curr[0] + (vx2 / len2) * d2;
    const ey = curr[1] + (vy2 / len2) * d2;

    if (i === 0) {
      commands.push(`M ${sx.toFixed(2)} ${sy.toFixed(2)}`);
    } else {
      commands.push(`L ${sx.toFixed(2)} ${sy.toFixed(2)}`);
    }
    commands.push(
      `Q ${curr[0].toFixed(2)} ${curr[1].toFixed(2)} ${ex.toFixed(2)} ${ey.toFixed(2)}`
    );
  }
  commands.push('Z');
  return `path('${commands.join(' ')}')`;
}

function wrapOffset(raw: number): number {
  const half = TRACK_LEN / 2;
  let v = ((raw + half) % TRACK_LEN + TRACK_LEN) % TRACK_LEN;
  v -= half;
  return v;
}

export const CurvedStudioHero: React.FC<CurvedStudioHeroProps> = ({
  historyCount,
  isDark,
  isExiting,
  isReturning,
  firebaseUser,
  authReady,
  isSigningIn,
  onSelectView,
  onStartVetting,
  onSelectRegulation,
  onOpenCloudSync,
  onSignInGoogle,
  onToggleTheme,
}) => {
  const [logoError, setLogoError] = useState(false);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 820 : false
  );
  const [isDraggingUI, setIsDraggingUI] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false
  );

  const carouselViewportRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Entrance animation element refs
  const topBarRef = useRef<HTMLDivElement | null>(null);
  const badgeRef = useRef<HTMLButtonElement | null>(null);
  const line1Ref = useRef<HTMLSpanElement | null>(null);
  const line2Ref = useRef<HTMLSpanElement | null>(null);
  const sublineRef = useRef<HTMLParagraphElement | null>(null);
  const carouselEntranceRef = useRef<HTMLDivElement | null>(null);
  const ctaWrapRef = useRef<HTMLDivElement | null>(null);
  const rightNoteRef = useRef<HTMLDivElement | null>(null);
  const bottomNoteRef = useRef<HTMLDivElement | null>(null);
  const leftMarkPath1Ref = useRef<SVGPathElement | null>(null);
  const leftMarkPath2Ref = useRef<SVGPathElement | null>(null);
  const rightArrowPathRef = useRef<SVGPathElement | null>(null);
  const rightArrowHeadRef = useRef<SVGPathElement | null>(null);
  const bottomArrowPathRef = useRef<SVGPathElement | null>(null);
  const bottomArrowHeadRef = useRef<SVGPathElement | null>(null);

  // Physics & drag tracking refs
  const scrollPosRef = useRef(0);
  const velocityRef = useRef(0);
  const draggingRef = useRef(false);
  const hasCapturedRef = useRef(false);
  const pointerDownXRef = useRef(0);
  const lastPointerXRef = useRef(0);
  const lastPointerTimeRef = useRef(0);
  const totalDragDistanceRef = useRef(0);
  const unitPxRef = useRef(1);

  // Sync mobile breakpoint (<= 820px)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 820px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // One-time Web Animations entrance sequence (skipped when prefers-reduced-motion or returning from workbench)
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || isReturning) return;

    const anims: Animation[] = [];
    const easeOut = 'cubic-bezier(0.22, 1, 0.36, 1)';

    const runAnim = (
      el: Element | null,
      keyframes: Keyframe[],
      options: KeyframeAnimationOptions
    ) => {
      if (!el || typeof el.animate !== 'function') return;
      const anim = el.animate(keyframes, { fill: 'both', ...options });
      anim.addEventListener(
        'finish',
        () => {
          anim.cancel();
        },
        { once: true }
      );
      anims.push(anim);
    };

    runAnim(
      topBarRef.current,
      [
        { opacity: 0, transform: 'translate3d(0, -14px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 520, easing: easeOut, delay: 40 }
    );

    runAnim(
      badgeRef.current,
      [
        { opacity: 0, transform: 'scale(0.92) translate3d(0, 8px, 0)' },
        { opacity: 1, transform: 'scale(1) translate3d(0, 0, 0)' },
      ],
      { duration: 480, easing: easeOut, delay: 110 }
    );

    runAnim(
      line1Ref.current,
      [
        { opacity: 0, transform: 'translate3d(0, 22px, 0)', filter: 'blur(7px)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)', filter: 'blur(0px)' },
      ],
      { duration: 640, easing: easeOut, delay: 170 }
    );

    runAnim(
      line2Ref.current,
      [
        { opacity: 0, transform: 'translate3d(0, 22px, 0)', filter: 'blur(7px)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)', filter: 'blur(0px)' },
      ],
      { duration: 640, easing: easeOut, delay: 260 }
    );

    runAnim(
      sublineRef.current,
      [
        { opacity: 0, transform: 'translate3d(0, 14px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 560, easing: easeOut, delay: 350 }
    );

    runAnim(
      carouselEntranceRef.current,
      [
        { opacity: 0, transform: 'translate3d(0, 24px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 680, easing: easeOut, delay: 380 }
    );

    runAnim(
      ctaWrapRef.current,
      [
        { opacity: 0, transform: 'scale(0.93) translate3d(0, 12px, 0)' },
        { opacity: 1, transform: 'scale(1) translate3d(0, 0, 0)' },
      ],
      { duration: 520, easing: easeOut, delay: 480 }
    );

    // Self-drawing SVG doodle strokes & arrows
    const drawStroke = (pathEl: SVGPathElement | null, delay: number, duration: number) => {
      if (!pathEl) return;
      try {
        const len = pathEl.getTotalLength();
        pathEl.style.strokeDasharray = `${len}`;
        runAnim(
          pathEl,
          [{ strokeDashoffset: len }, { strokeDashoffset: 0 }],
          { duration, delay, easing: easeOut }
        );
      } catch {
        // ignore SVG length errors if hidden on mobile
      }
    };

    drawStroke(leftMarkPath1Ref.current, 560, 420);
    drawStroke(leftMarkPath2Ref.current, 640, 380);
    drawStroke(rightArrowPathRef.current, 620, 620);
    drawStroke(rightArrowHeadRef.current, 1100, 260);
    drawStroke(bottomArrowPathRef.current, 660, 460);
    drawStroke(bottomArrowHeadRef.current, 1020, 240);

    runAnim(
      rightNoteRef.current,
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 480, delay: 560, easing: easeOut }
    );
    runAnim(
      bottomNoteRef.current,
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 480, delay: 620, easing: easeOut }
    );

    return () => {
      anims.forEach((a) => a.cancel());
    };
  }, [isMobile, isReturning]);

  // Continuous full-bleed curved cylindrical carousel engine driven by Web Animations clock
  useEffect(() => {
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = reducedMotionQuery.matches;

    let clockAnim: Animation | null = null;
    if (typeof document.documentElement.animate === 'function') {
      clockAnim = document.documentElement.animate([], {
        duration: 1e9,
        iterations: Infinity,
      });
    }

    const getClockMs = () => {
      const t = clockAnim?.currentTime;
      return typeof t === 'number' ? t : performance.now();
    };

    const computeScale = (): number => {
      if (isMobile) {
        const vw = carouselViewportRef.current?.clientWidth || window.innerWidth;
        return vw / 640;
      }
      const vw = window.innerWidth;
      const vh = Math.max(window.innerHeight, 640);
      return Math.min(vw / STAGE_W, vh / STAGE_H);
    };

    let lastClockMs = getClockMs();
    let rafId = 0;

    const layoutCards = () => {
      const u = computeScale();
      unitPxRef.current = u;

      const stageW = carouselViewportRef.current?.clientWidth || window.innerWidth;
      const stageCenterPx = stageW / 2;
      const bandCenterY =
        (carouselViewportRef.current?.clientHeight || (isMobile ? 260 : 420 * u)) / 2;

      const cardScale = isMobile ? u * 0.62 : u;

      // Dynamically anchor the cylinder's outer curve to the actual full viewport edges
      const halfSpanU = stageCenterPx / Math.max(cardScale, 0.25);
      const normSpan = isMobile ? 706 : Math.max(660, halfSpanU * 0.98);

      const scrollOffset = scrollPosRef.current;

      for (let i = 0; i < NUM_CARDS; i++) {
        const cardEl = cardRefs.current[i];
        if (!cardEl) continue;

        const rawT = i * PITCH - scrollOffset;
        const t = wrapOffset(rawT);

        // Cylinder outward horizontal push preserving ~26u gap all the way to both screen edges
        const pushedOffsetU = t * (1 + 0.083 * Math.pow(t / normSpan, 2));

        // Normalized horizontal distance from viewport center (0 at center, ~1 at screen edges)
        const d = Math.abs(pushedOffsetU) / normSpan;

        // Width expands smoothly toward outer edges
        const wU = 170 + 48 * d * d;

        const xLeftU = pushedOffsetU - wU / 2;
        const xRightU = pushedOffsetU + wU / 2;

        const qL = Math.abs(xLeftU) / normSpan;
        const qR = Math.abs(xRightU) / normSpan;

        // Outer vertical edges grow taller and taper inward like the inside of a cylinder
        const hLU = 280 + 92 * Math.pow(qL, 2.6);
        const hRU = 280 + 92 * Math.pow(qR, 2.6);
        const maxHU = Math.max(hLU, hRU);

        // Arched vertical center
        const cyDeltaU = -12 * d * d;

        // Convert geometry into CSS pixels
        const wPx = wU * cardScale;
        const hLPx = hLU * cardScale;
        const hRPx = hRU * cardScale;
        const boxHPx = maxHU * cardScale;

        const centerXLocalPx = stageCenterPx + pushedOffsetU * cardScale;
        const leftPx = centerXLocalPx - wPx / 2;
        const topPx = bandCenterY + cyDeltaU * cardScale - boxHPx / 2;

        // Skip cards completely outside the horizontal viewport clip window
        const offscreen = leftPx + wPx < -60 || leftPx > stageW + 60;
        if (offscreen) {
          cardEl.style.visibility = 'hidden';
          continue;
        }
        cardEl.style.visibility = 'visible';

        cardEl.style.width = `${wPx.toFixed(2)}px`;
        cardEl.style.height = `${boxHPx.toFixed(2)}px`;
        cardEl.style.transform = `translate3d(${leftPx.toFixed(2)}px, ${topPx.toFixed(2)}px, 0)`;

        const yTL = (boxHPx - hLPx) / 2;
        const yTR = (boxHPx - hRPx) / 2;
        const yBR = (boxHPx + hRPx) / 2;
        const yBL = (boxHPx + hLPx) / 2;
        const radiusPx = CORNER_RADIUS_U * cardScale;

        cardEl.style.clipPath = buildRoundedQuadPath(wPx, yTL, yTR, yBR, yBL, radiusPx);
      }
    };

    let isHidden = document.visibilityState === 'hidden';

    const tick = () => {
      if (isHidden) {
        rafId = 0;
        return;
      }
      const nowMs = getClockMs();
      const dt = Math.min(Math.max((nowMs - lastClockMs) / 1000, 0), 0.05);
      lastClockMs = nowMs;

      if (!draggingRef.current) {
        if (Math.abs(velocityRef.current) > 0.4) {
          scrollPosRef.current += velocityRef.current * dt;
          velocityRef.current *= Math.pow(0.05, dt);
        } else {
          velocityRef.current = 0;
        }

        if (!reducedMotion) {
          scrollPosRef.current += AUTO_DRIFT_SPEED * dt;
        }
      }

      scrollPosRef.current =
        ((scrollPosRef.current % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;

      layoutCards();
      rafId = window.requestAnimationFrame(tick);
    };

    const onVisibilityChange = () => {
      isHidden = document.visibilityState === 'hidden';
      setIsTabHidden(isHidden);
      if (isHidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        lastClockMs = getClockMs();
        if (!rafId) {
          rafId = window.requestAnimationFrame(tick);
        }
      }
    };

    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
    };

    reducedMotionQuery.addEventListener('change', onMotionChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    layoutCards();
    if (!isHidden) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      clockAnim?.cancel();
      reducedMotionQuery.removeEventListener('change', onMotionChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isMobile]);

  // Pointer / touch 1:1 drag + momentum release handlers (lazy capture preserves native button clicks)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    draggingRef.current = true;
    hasCapturedRef.current = false;
    velocityRef.current = 0;
    pointerDownXRef.current = e.clientX;
    lastPointerXRef.current = e.clientX;
    lastPointerTimeRef.current = performance.now();
    totalDragDistanceRef.current = 0;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const now = performance.now();
    const dxPx = e.clientX - lastPointerXRef.current;
    const dtSec = Math.max((now - lastPointerTimeRef.current) / 1000, 0.004);

    totalDragDistanceRef.current += Math.abs(dxPx);

    if (!hasCapturedRef.current && totalDragDistanceRef.current > 5) {
      hasCapturedRef.current = true;
      setIsDraggingUI(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if pointer is no longer active
      }
    }

    if (hasCapturedRef.current) {
      const effectiveScale = isMobile
        ? Math.max(unitPxRef.current * 0.62, 0.25)
        : Math.max(unitPxRef.current, 0.25);

      const deltaU = -dxPx / effectiveScale;
      scrollPosRef.current += deltaU;

      const instantVel = deltaU / dtSec;
      velocityRef.current = velocityRef.current * 0.4 + instantVel * 0.6;
    }

    lastPointerXRef.current = e.clientX;
    lastPointerTimeRef.current = now;
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setIsDraggingUI(false);
    if (hasCapturedRef.current && e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    hasCapturedRef.current = false;
    velocityRef.current = Math.max(-1800, Math.min(1800, velocityRef.current));
  };

  const handleCardActivate = (regulation: string) => {
    if (totalDragDistanceRef.current > 7) return;
    onSelectRegulation(regulation);
  };

  const renderCarouselCards = () =>
    CAROUSEL_CARDS.map((card, idx) => (
      <button
        key={card.id}
        ref={(el) => {
          cardRefs.current[idx] = el;
        }}
        type="button"
        onClick={() => handleCardActivate(card.regulation)}
        aria-label={`${card.category} — inspect ${card.regulation} (${card.clauseNote})`}
        className="group absolute top-0 left-0 overflow-hidden bg-[#DCE7CE] dark:bg-[#10231B] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] select-none"
        style={{
          willChange: 'transform, clip-path',
          cursor: isDraggingUI ? 'grabbing' : 'grab',
        }}
      >
        <img
          src={card.image}
          alt={`${card.category} unbranded studio packaging`}
          draggable={false}
          decoding="async"
          referrerPolicy="no-referrer"
          className={`w-full h-full object-cover pointer-events-none select-none ${
            card.motionVariant === 'a' ? 'studio-motion-a' : 'studio-motion-b'
          }`}
          style={{
            objectPosition: card.objectPosition,
            animationDelay: card.motionDelay,
            animationPlayState: isTabHidden || isExiting ? 'paused' : 'running',
          }}
        />

        {/* Minimal frosted circular icon at bottom-left at rest; sleek regulation pill reveals softly on hover/focus */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-2.5 sm:p-3 flex items-center gap-2">
          <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/30 dark:bg-black/35 backdrop-blur-md border border-white/55 text-white flex items-center justify-center shrink-0 transition-transform duration-200 ease-out group-hover:scale-108 group-hover:bg-white/40">
            <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 drop-shadow-[0_1px_1px_rgba(0,0,0,0.28)]" />
          </span>

          <span className="min-w-0 max-w-[calc(100%-2.5rem)] px-2.5 py-1 rounded-full bg-[#082B1D]/82 backdrop-blur-md border border-white/20 text-white text-[11px] font-medium leading-none truncate opacity-0 -translate-x-1.5 transition-all duration-200 ease-out group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0">
            {card.category} · {card.regulation}
          </span>
        </div>
      </button>
    ));

  const morphClass = isExiting
    ? 'hero-morph-exit'
    : isReturning
    ? 'hero-morph-enter'
    : '';

  // Responsive phone / narrow layout (<= 820px)
  if (isMobile) {
    return (
      <section
        aria-label="NAFDAC CHP AI Vetting Assistant"
        className={`relative w-full min-h-[100dvh] bg-[var(--surface-page)] text-[var(--ink-primary)] flex flex-col justify-between overflow-hidden no-print ${morphClass}`}
      >
        {/* Mobile Top Bar */}
        <div
          ref={topBarRef}
          className="px-4 pt-4 pb-2 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {!logoError ? (
              <img
                src="/static/nafdac-logo.png"
                alt="NAFDAC Seal"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-8 h-8 object-contain shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[var(--accent-primary)] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
            )}
            <span className="font-gazette text-[1.0625rem] font-semibold tracking-[-0.015em] text-[var(--ink-primary)] whitespace-nowrap truncate">
              NAFDAC <span className="text-[var(--accent-ink)] font-normal">· CHP AI Vetting</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={firebaseUser ? onOpenCloudSync : onSignInGoogle}
              disabled={!firebaseUser && (!authReady || isSigningIn)}
              aria-label={firebaseUser ? 'Manage Google Cloud Sync' : 'Sign in with Google'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[var(--surface-sheet)] border border-[var(--border-subtle)] text-[var(--accent-ink)] overflow-hidden"
            >
              {firebaseUser?.photoURL ? (
                <img
                  src={firebaseUser.photoURL}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Cloud className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[var(--surface-sheet)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-[#E6D19E]" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onStartVetting}
              className="px-3.5 py-2 rounded-full bg-[var(--accent-primary)] text-white text-[13.5px] font-semibold whitespace-nowrap shrink-0"
            >
              Vet a label
            </button>
          </div>
        </div>

        {/* Mobile Copy Stack */}
        <div className="px-5 pt-4 pb-3 text-center flex flex-col items-center">
          <button
            ref={badgeRef}
            type="button"
            onClick={() => onSelectView('regulations')}
            className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-[var(--accent-tint)] text-[var(--accent-ink)] text-[13.5px] font-medium"
          >
            NAFDAC · S.I. No. 79 of 2021
          </button>

          <h1
            className="mt-4 font-display-tight font-bold text-[var(--ink-primary)] leading-[1.03] tracking-[-0.032em]"
            style={{ fontSize: 'clamp(2.4rem, 9.4vw, 3.45rem)' }}
          >
            <span ref={line1Ref} className="block">
              CHP AI Vetting
            </span>
            <span ref={line2Ref} className="block tracking-[-0.022em]">
              Assistant
            </span>
          </h1>

          <p
            ref={sublineRef}
            className="mt-3.5 text-[15px] leading-[1.6] text-[var(--ink-muted)] max-w-[36ch]"
          >
            Inspect packaging proofs against all 65 verbatim clauses of the 2021 Cosmetics
            Labelling Regulations before review.
          </p>
        </div>

        {/* Mobile Scaled Full-Bleed Curved Carousel Band (260px) */}
        <div ref={carouselEntranceRef} className="w-full py-2">
          <div
            ref={carouselViewportRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUpOrCancel}
            onPointerCancel={handlePointerUpOrCancel}
            className="relative w-full h-[260px] overflow-hidden touch-pan-y select-none"
            style={{ cursor: isDraggingUI ? 'grabbing' : 'grab' }}
          >
            {renderCarouselCards()}
          </div>
        </div>

        {/* Mobile Bottom CTA + Handwritten Note */}
        <div className="px-5 pt-2 pb-8 flex flex-col items-center gap-3">
          <div
            ref={ctaWrapRef}
            className={`p-[6px] rounded-full border-[1.5px] border-dashed border-[var(--accent-primary)]/70 dark:border-emerald-400/60 transition-transform duration-200 ${
              isExiting ? 'cta-ring-pulse' : ''
            }`}
          >
            <button
              type="button"
              onClick={onStartVetting}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] active:scale-[0.97] text-white text-[15px] font-semibold transition-all whitespace-nowrap"
            >
              <span>Start label vetting</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          <p
            ref={bottomNoteRef}
            className="font-handwriting text-[22px] text-[var(--accent-ink)] leading-none"
          >
            65 verbatim clauses · Drag cards to explore
          </p>
        </div>
      </section>
    );
  }

  // Desktop Full-Bleed Studio Hero (`--u = min(100vw/1440, max(100dvh, 640px)/1080)`)
  // Top bar and curved carousel span 100vw edge-to-edge while copy, notes & CTA stay crisply proportioned.
  return (
    <section
      aria-label="NAFDAC CHP AI Vetting Assistant"
      className={`relative w-full h-[100dvh] min-h-[640px] bg-[var(--surface-page)] text-[var(--ink-primary)] overflow-hidden no-print ${morphClass}`}
      style={
        {
          '--u': 'min(100vw / 1440, max(100dvh, 640px) / 1080)',
        } as React.CSSProperties
      }
    >
      {/* Full-Bleed Top Bar (spans 100% viewport width with centered nav) */}
      <div
        ref={topBarRef}
        className="absolute inset-x-0 top-0 z-30 grid grid-cols-[1fr_auto_1fr] items-center"
        style={{
          height: 'calc(96 * var(--u))',
          paddingLeft: 'max(28px, calc(37 * var(--u)))',
          paddingRight: 'max(28px, calc(39 * var(--u)))',
        }}
      >
        {/* Logo Lockup */}
        <div className="justify-self-start">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center text-left shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            style={{ gap: 'calc(11 * var(--u))' }}
          >
            {!logoError ? (
              <img
                src="/static/nafdac-logo.png"
                alt="NAFDAC Seal"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="object-contain shrink-0"
                style={{
                  width: 'calc(36 * var(--u))',
                  height: 'calc(36 * var(--u))',
                }}
              />
            ) : (
              <div
                className="rounded-lg bg-[var(--accent-primary)] text-white flex items-center justify-center shrink-0"
                style={{
                  width: 'calc(36 * var(--u))',
                  height: 'calc(36 * var(--u))',
                }}
              >
                <ShieldCheck
                  style={{ width: 'calc(20 * var(--u))', height: 'calc(20 * var(--u))' }}
                />
              </div>
            )}
            <span
              className="font-gazette font-semibold tracking-[-0.015em] text-[var(--ink-primary)] whitespace-nowrap"
              style={{ fontSize: 'calc(20 * var(--u))' }}
            >
              NAFDAC{' '}
              <span className="text-[var(--accent-ink)] font-normal">· CHP AI Vetting</span>
            </span>
          </button>
        </div>

        {/* Dead-Center Primary Navigation */}
        <nav
          aria-label="Hero primary navigation"
          className="justify-self-center flex items-center"
          style={{ gap: 'calc(32 * var(--u))' }}
        >
          <button
            type="button"
            onClick={onStartVetting}
            className="font-semibold text-[var(--accent-ink)] hover:opacity-80 transition-opacity whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-sm"
            style={{ fontSize: 'calc(16.4 * var(--u))' }}
          >
            Label vetting
          </button>
          <button
            type="button"
            onClick={() => onSelectView('history')}
            className="font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-sm"
            style={{ fontSize: 'calc(16.4 * var(--u))' }}
          >
            Vetting archive
            {historyCount > 0 && (
              <span className="ml-1 tabular-nums text-[var(--ink-muted)]">
                ({historyCount})
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSelectView('regulations')}
            className="font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-sm"
            style={{ fontSize: 'calc(16.4 * var(--u))' }}
          >
            Regulations gazette
          </button>
        </nav>

        {/* Right Pill Controls: Google Cloud Sync + Theme Switch + Primary Action */}
        <div
          className="justify-self-end flex items-center shrink-0"
          style={{ gap: 'calc(10 * var(--u))' }}
        >
          {firebaseUser ? (
            <button
              type="button"
              onClick={onOpenCloudSync}
              title={`Cloud synced as ${firebaseUser.email || 'Google Account'}`}
              className="inline-flex items-center justify-center rounded-full bg-[var(--surface-sheet)] border border-[var(--accent-primary)]/40 hover:border-[var(--accent-primary)] text-[var(--accent-ink)] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              style={{
                height: 'calc(40 * var(--u))',
                paddingLeft: 'calc(7 * var(--u))',
                paddingRight: 'calc(14 * var(--u))',
                gap: 'calc(7 * var(--u))',
                fontSize: 'calc(14 * var(--u))',
              }}
            >
              {firebaseUser.photoURL ? (
                <img
                  src={firebaseUser.photoURL}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="rounded-full object-cover shrink-0"
                  style={{ width: 'calc(26 * var(--u))', height: 'calc(26 * var(--u))' }}
                />
              ) : (
                <span
                  className="rounded-full bg-[var(--accent-primary)] text-white font-bold flex items-center justify-center shrink-0"
                  style={{
                    width: 'calc(26 * var(--u))',
                    height: 'calc(26 * var(--u))',
                    fontSize: 'calc(11 * var(--u))',
                  }}
                >
                  {(firebaseUser.displayName || firebaseUser.email || 'U').slice(0, 1).toUpperCase()}
                </span>
              )}
              <span>Synced</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!authReady || isSigningIn}
              onClick={onSignInGoogle}
              title="Sign in with Google for Google Cloud Sync"
              className="inline-flex items-center justify-center rounded-full bg-[var(--surface-sheet)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/50 text-[var(--ink-primary)] hover:text-[var(--accent-ink)] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              style={{
                height: 'calc(40 * var(--u))',
                paddingLeft: 'calc(15 * var(--u))',
                paddingRight: 'calc(16 * var(--u))',
                gap: 'calc(7 * var(--u))',
                fontSize: 'calc(14.5 * var(--u))',
              }}
            >
              <Cloud
                className="text-[var(--accent-ink)]"
                style={{ width: 'calc(15 * var(--u))', height: 'calc(15 * var(--u))' }}
              />
              <span>{isSigningIn ? 'Signing in...' : 'Sign in'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light studio theme' : 'Switch to dark emerald theme'}
            className="inline-flex items-center justify-center rounded-full bg-[var(--surface-sheet)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--ink-primary)] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            style={{
              height: 'calc(40 * var(--u))',
              paddingLeft: 'calc(15 * var(--u))',
              paddingRight: 'calc(16 * var(--u))',
              gap: 'calc(7 * var(--u))',
              fontSize: 'calc(14.5 * var(--u))',
            }}
          >
            {isDark ? (
              <>
                <Sun
                  className="text-[#E6D19E]"
                  style={{ width: 'calc(15 * var(--u))', height: 'calc(15 * var(--u))' }}
                />
                <span>Mint</span>
              </>
            ) : (
              <>
                <Moon
                  className="text-[var(--accent-ink)]"
                  style={{ width: 'calc(15 * var(--u))', height: 'calc(15 * var(--u))' }}
                />
                <span>Dark</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onStartVetting}
            className="inline-flex items-center justify-center rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] active:scale-[0.97] text-white font-medium transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            style={{
              height: 'calc(40 * var(--u))',
              paddingLeft: 'calc(20 * var(--u))',
              paddingRight: 'calc(20 * var(--u))',
              fontSize: 'calc(15 * var(--u))',
            }}
          >
            Vet a label
          </button>
        </div>
      </div>

      {/* Full-Bleed Edge-to-Edge Curved Cylindrical Carousel Band (100vw, pure top positioning so Web Animations never clobber vertical centering) */}
      <div
        className="absolute inset-x-0 z-10 pointer-events-none"
        style={{
          top: 'calc(50% - 69 * var(--u))',
          height: 'calc(420 * var(--u))',
        }}
      >
        <div ref={carouselEntranceRef} className="w-full h-full">
          <div
            ref={carouselViewportRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUpOrCancel}
            onPointerCancel={handlePointerUpOrCancel}
            aria-label="Interactive cosmetic and household product regulation showcase carousel — drag to spin or click a card to open its Gazette clause"
            className="relative w-full h-full pointer-events-auto overflow-hidden select-none"
            style={{ cursor: isDraggingUI ? 'grabbing' : 'grab' }}
          >
            {renderCarouselCards()}
          </div>
        </div>
      </div>

      {/* Centered 1440 x 1080 Copy, Handwritten Notes & CTA Stage Overlay */}
      <div
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none"
        style={{
          width: 'calc(1440 * var(--u))',
          height: 'calc(1080 * var(--u))',
        }}
      >
        {/* Mint Statutory Badge — Centered at top 115u */}
        <div
          className="absolute inset-x-0 flex justify-center"
          style={{ top: 'calc(115 * var(--u))' }}
        >
          <button
            ref={badgeRef}
            type="button"
            onClick={() => onSelectView('regulations')}
            className="pointer-events-auto inline-flex items-center justify-center rounded-full bg-[var(--accent-tint)] hover:brightness-97 dark:border dark:border-emerald-500/30 text-[var(--accent-ink)] font-medium transition-all whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
            style={{
              height: 'calc(37 * var(--u))',
              paddingLeft: 'calc(20 * var(--u))',
              paddingRight: 'calc(20 * var(--u))',
              fontSize: 'calc(16.2 * var(--u))',
            }}
          >
            NAFDAC · Cosmetics Labelling Regulations, 2021
          </button>
        </div>

        {/* Display Headline (Inter Tight 700) — Centered at top 176u */}
        <div
          className="absolute inset-x-0 text-center"
          style={{ top: 'calc(176 * var(--u))' }}
        >
          <h1
            className="font-display-tight font-bold text-[var(--ink-primary)] mx-auto"
            style={{
              fontSize: 'calc(88 * var(--u))',
              lineHeight: 'calc(92 * var(--u))',
              letterSpacing: '-0.035em',
            }}
          >
            <span ref={line1Ref} className="block">
              CHP AI Vetting
            </span>
            <span
              ref={line2Ref}
              className="block"
              style={{ letterSpacing: '-0.022em' }}
            >
              Assistant
            </span>
          </h1>
        </div>

        {/* Three-Line Subline — Centered at top 392u */}
        <div
          className="absolute inset-x-0 flex justify-center text-center"
          style={{ top: 'calc(392 * var(--u))' }}
        >
          <p
            ref={sublineRef}
            className="font-sans font-normal text-[var(--ink-muted)]"
            style={{
              fontSize: 'calc(20.6 * var(--u))',
              lineHeight: 'calc(31.5 * var(--u))',
              maxWidth: 'calc(640 * var(--u))',
            }}
          >
            Inspect packaging artwork and label photos against all 65
            <br />
            verbatim clauses of S.I. No. 79 of 2021. Catch missing declarations,
            <br />
            origin claims, and ingredient cautions before review.
          </p>
        </div>

        {/* Left Hand-Drawn "//" Editorial Mark at (263, 377) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 64 58"
          fill="none"
          className="absolute text-[var(--accent-ink)]"
          style={{
            left: 'calc(263 * var(--u))',
            top: 'calc(377 * var(--u))',
            width: 'calc(50 * var(--u))',
            height: 'calc(46 * var(--u))',
          }}
        >
          <path
            ref={leftMarkPath1Ref}
            d="M14 44 C20 30, 26 19, 34 8"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            ref={leftMarkPath2Ref}
            d="M32 48 C38 35, 44 25, 52 15"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </svg>

        {/* Right Hand-Drawn Note & Curving Arrow (arrow begins strictly BELOW note text) */}
        <div
          ref={rightNoteRef}
          aria-hidden="true"
          className="absolute font-handwriting font-semibold text-[var(--accent-ink)] text-center leading-[1.04]"
          style={{
            left: 'calc(1182 * var(--u))',
            top: 'calc(308 * var(--u))',
            fontSize: 'calc(29 * var(--u))',
            transform: 'rotate(15deg)',
            width: 'calc(176 * var(--u))',
          }}
        >
          <span className="block">Inspect any</span>
          <span className="block">clause</span>
        </div>

        <svg
          aria-hidden="true"
          viewBox="0 0 130 148"
          fill="none"
          className="absolute text-[var(--accent-ink)]"
          style={{
            left: 'calc(1176 * var(--u))',
            top: 'calc(384 * var(--u))',
            width: 'calc(118 * var(--u))',
            height: 'calc(134 * var(--u))',
          }}
        >
          <path
            ref={rightArrowPathRef}
            d="M84 6 C100 44, 88 92, 34 126"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            ref={rightArrowHeadRef}
            d="M32 106 L29 129 L52 125"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {/* Bottom-Left Hand-Drawn Note & Curving Arrow Pointing to CTA (matches video angle & balance) */}
        <div
          ref={bottomNoteRef}
          aria-hidden="true"
          className="absolute font-handwriting font-semibold text-[var(--accent-ink)] whitespace-nowrap"
          style={{
            left: 'calc(472 * var(--u))',
            top: 'calc(938 * var(--u))',
            fontSize: 'calc(27.5 * var(--u))',
            transform: 'rotate(22deg)',
          }}
        >
          65 clauses
        </div>

        <svg
          aria-hidden="true"
          viewBox="0 0 86 52"
          fill="none"
          className="absolute text-[var(--accent-ink)]"
          style={{
            left: 'calc(526 * var(--u))',
            top: 'calc(904 * var(--u))',
            width: 'calc(76 * var(--u))',
            height: 'calc(46 * var(--u))',
          }}
        >
          <path
            ref={bottomArrowPathRef}
            d="M8 22 C30 6, 56 10, 74 30"
            stroke="currentColor"
            strokeWidth="2.7"
            strokeLinecap="round"
          />
          <path
            ref={bottomArrowHeadRef}
            d="M60 32 L76 32 L73 16"
            stroke="currentColor"
            strokeWidth="2.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {/* Dashed-Ring Primary CTA Button — Centered at top 901u */}
        <div
          ref={ctaWrapRef}
          className="absolute inset-x-0 flex justify-center"
          style={{ top: 'calc(901 * var(--u))' }}
        >
          <div
            className={`pointer-events-auto group/cta inline-flex items-center justify-center rounded-full border-[1.7px] border-dashed border-[var(--accent-primary)]/75 dark:border-emerald-400/65 transition-transform duration-250 ease-out hover:scale-[1.035] ${
              isExiting ? 'cta-ring-pulse' : ''
            }`}
            style={{ padding: 'calc(7 * var(--u))' }}
          >
            <button
              type="button"
              onClick={onStartVetting}
              disabled={isExiting}
              className="inline-flex items-center justify-center rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] active:scale-[0.97] text-white font-semibold transition-[background-color,transform] duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-page)]"
              style={{
                height: 'calc(58 * var(--u))',
                paddingLeft: 'calc(28 * var(--u))',
                paddingRight: 'calc(26 * var(--u))',
                gap: 'calc(9 * var(--u))',
                fontSize: 'calc(17.5 * var(--u))',
              }}
            >
              <span>Start label vetting</span>
              <ArrowRight
                className="transition-transform duration-200 ease-out group-hover/cta:translate-x-0.5"
                style={{ width: 'calc(18 * var(--u))', height: 'calc(18 * var(--u))' }}
              />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
