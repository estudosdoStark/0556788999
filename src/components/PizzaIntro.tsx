import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';

interface PizzaIntroProps {
  restaurantName: string;
  onComplete: () => void;
}

interface SliceDef {
  id: number;
  crustPath: string;
  saucePath: string;
  cheesePath: string;
  pepperoni: Array<{ cx: number; cy: number; r: number }>;
  basil?: { cx: number; cy: number; rotate: number };
  charSpots: Array<{ cx: number; cy: number; r: number }>;
  dx: number;
  dy: number;
  rot: number;
}

const CX = 160;
const CY = 160;
const R_OUTER = 122;
const R_SAUCE = 104;
const R_CHEESE = 95;

function polar(cx: number, cy: number, r: number, angleRad: number): [number, number] {
  return [
    Number((cx + r * Math.cos(angleRad)).toFixed(2)),
    Number((cy + r * Math.sin(angleRad)).toFixed(2)),
  ];
}

function buildWedgePath(rOuter: number, rInner: number, a0: number, a1: number): string {
  const [x0, y0] = polar(CX, CY, rOuter, a0);
  const [x1, y1] = polar(CX, CY, rOuter, a1);
  if (rInner <= 0) {
    return `M ${CX} ${CY} L ${x0} ${y0} A ${rOuter} ${rOuter} 0 0 1 ${x1} ${y1} Z`;
  }
  const [ix1, iy1] = polar(CX, CY, rInner, a1);
  const [ix0, iy0] = polar(CX, CY, rInner, a0);
  return `M ${x0} ${y0} A ${rOuter} ${rOuter} 0 0 1 ${x1} ${y1} L ${ix1} ${iy1} A ${rInner} ${rInner} 0 0 0 ${ix0} ${iy0} Z`;
}

export function PizzaIntro({ restaurantName, onComplete }: PizzaIntroProps) {
  const [phase, setPhase] = useState<'enter' | 'slice' | 'split' | 'exit'>('enter');

  const slices = useMemo<SliceDef[]>(() => {
    const count = 6;
    const step = (Math.PI * 2) / count;
    return Array.from({ length: count }, (_, i) => {
      const a0 = i * step - Math.PI / 2;
      const a1 = (i + 1) * step - Math.PI / 2;
      const mid = (a0 + a1) / 2;

      const [px1, py1] = polar(CX, CY, 52, mid - 0.14);
      const [px2, py2] = polar(CX, CY, 78, mid + 0.17);
      const [bx, by] = polar(CX, CY, 44, mid + 0.16);
      const [char1x, char1y] = polar(CX, CY, 113, a0 + 0.24);
      const [char2x, char2y] = polar(CX, CY, 115, a1 - 0.28);

      return {
        id: i,
        crustPath: buildWedgePath(R_OUTER, R_SAUCE - 2, a0, a1),
        saucePath: buildWedgePath(R_SAUCE, 0, a0, a1),
        cheesePath: buildWedgePath(R_CHEESE, 0, a0 + 0.03, a1 - 0.03),
        pepperoni: [
          { cx: px1, cy: py1, r: 9.5 },
          { cx: px2, cy: py2, r: 8 },
        ],
        basil:
          i % 2 === 0
            ? { cx: bx, cy: by, rotate: (mid * 180) / Math.PI + 35 }
            : undefined,
        charSpots: [
          { cx: char1x, cy: char1y, r: 4.5 },
          { cx: char2x, cy: char2y, r: 3.5 },
        ],
        dx: Number((Math.cos(mid) * 52).toFixed(2)),
        dy: Number((Math.sin(mid) * 52).toFixed(2)),
        rot: i % 2 === 0 ? 5 : -5,
      };
    });
  }, []);

  const cutLines = useMemo(() => {
    // 3 diameter lines across 60° intervals
    return [0, 60, 120].map((deg, idx) => {
      const rad = ((deg - 90) * Math.PI) / 180;
      const [x1, y1] = polar(CX, CY, R_OUTER + 10, rad);
      const [x2, y2] = polar(CX, CY, R_OUTER + 10, rad + Math.PI);
      return { id: idx, x1, y1, x2, y2 };
    });
  }, []);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      onComplete();
      return;
    }

    const tSlice = window.setTimeout(() => setPhase('slice'), 200);
    const tSplit = window.setTimeout(() => setPhase('split'), 920);
    const tExit = window.setTimeout(() => setPhase('exit'), 1320);
    const tDone = window.setTimeout(() => onComplete(), 1700);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onComplete();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(tSlice);
      window.clearTimeout(tSplit);
      window.clearTimeout(tExit);
      window.clearTimeout(tDone);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onComplete]);

  const isSplitting = phase === 'split' || phase === 'exit';

  return (
    <AnimatePresence>
      <motion.div
        role="presentation"
        onClick={onComplete}
        initial={{ opacity: 1 }}
        animate={{ opacity: phase === 'exit' ? 0 : 1 }}
        transition={{ duration: 0.36, ease: 'easeOut' }}
        className={`fixed inset-0 z-50 bg-[#FAF6F0] flex flex-col items-center justify-center p-6 select-none ${
          phase === 'exit' ? 'pointer-events-none' : 'cursor-pointer'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onComplete();
          }}
          className="absolute top-5 right-5 px-3 py-1.5 text-xs font-semibold text-[#655B54] hover:text-[#1A1614] border border-[#E5DDD0] bg-[#FFFDF9] rounded-lg transition-colors cursor-pointer"
        >
          Pular
        </button>

        <motion.div
          initial={{ scale: 0.88, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="relative w-64 h-64 sm:w-72 sm:h-72"
        >
          <svg
            viewBox="0 0 320 320"
            className="w-full h-full overflow-visible"
            aria-hidden="true"
          >
            {/* Subtle warm plate shadow */}
            <motion.circle
              cx={CX}
              cy={CY + 6}
              r={R_OUTER + 4}
              fill="#E5DDD0"
              initial={{ opacity: 0.45, scale: 1 }}
              animate={{
                opacity: isSplitting ? 0 : 0.45,
                scale: isSplitting ? 1.15 : 1,
              }}
              transition={{ duration: 0.4 }}
            />

            {/* 6 Pizza Slices */}
            {slices.map((slice) => (
              <motion.g
                key={slice.id}
                initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
                animate={
                  isSplitting
                    ? {
                        x: slice.dx,
                        y: slice.dy,
                        rotate: slice.rot,
                        opacity: phase === 'exit' ? 0 : 0.96,
                      }
                    : { x: 0, y: 0, rotate: 0, opacity: 1 }
                }
                transition={{
                  duration: 0.46,
                  ease: [0.22, 1, 0.36, 1],
                }}
                style={{ transformOrigin: `${CX}px ${CY}px` }}
              >
                {/* Wood-fired crust */}
                <path d={slice.crustPath} fill="#D99B58" stroke="#C1803D" strokeWidth="1" />
                {slice.charSpots.map((spot, idx) => (
                  <circle
                    key={idx}
                    cx={spot.cx}
                    cy={spot.cy}
                    r={spot.r}
                    fill="#7A4822"
                    opacity={0.45}
                  />
                ))}

                {/* Tomato sauce */}
                <path d={slice.saucePath} fill="#C83228" />

                {/* Melted mozzarella */}
                <path d={slice.cheesePath} fill="#FFF2CF" opacity={0.96} />

                {/* Pepperoni slices */}
                {slice.pepperoni.map((pep, idx) => (
                  <g key={idx}>
                    <circle cx={pep.cx} cy={pep.cy} r={pep.r} fill="#A8251C" />
                    <circle
                      cx={pep.cx - 2.5}
                      cy={pep.cy - 2}
                      r={pep.r * 0.25}
                      fill="#DE6C5E"
                      opacity={0.7}
                    />
                  </g>
                ))}

                {/* Fresh basil leaf */}
                {slice.basil && (
                  <ellipse
                    cx={slice.basil.cx}
                    cy={slice.basil.cy}
                    rx={6.5}
                    ry={3.4}
                    fill="#3F703D"
                    transform={`rotate(${slice.basil.rotate} ${slice.basil.cx} ${slice.basil.cy})`}
                  />
                )}
              </motion.g>
            ))}

            {/* Animated slicing strokes */}
            {phase !== 'enter' &&
              cutLines.map((line, idx) => (
                <motion.line
                  key={line.id}
                  x1={line.x1}
                  y1={line.y1}
                  x2={line.x2}
                  y2={line.y2}
                  stroke="#FAF6F0"
                  strokeWidth={isSplitting ? 0 : 3.2}
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0.95 }}
                  animate={{
                    pathLength: 1,
                    opacity: isSplitting ? 0 : 0.95,
                  }}
                  transition={{
                    pathLength: {
                      duration: 0.22,
                      delay: idx * 0.18,
                      ease: 'easeInOut',
                    },
                    opacity: { duration: 0.2 },
                  }}
                />
              ))}
          </svg>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: phase === 'exit' ? 0 : 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.1 }}
          className="mt-4 text-center"
        >
          <p className="font-display text-2xl font-extrabold tracking-tight text-[#1A1614]">
            {restaurantName}
          </p>
          <p className="mt-1 text-xs font-medium text-[#655B54]">
            Preparando o cardápio...
          </p>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
