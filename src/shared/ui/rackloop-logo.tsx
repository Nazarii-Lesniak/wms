"use client";

import { MotionConfig, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

export type RackLoopLogoVariant = "static" | "hero";
export type RackLoopLogoSize = "sm" | "hero";

export interface RackLoopLogoProps {
  readonly variant?: RackLoopLogoVariant;
  readonly size?: RackLoopLogoSize;
  readonly showWordmark?: boolean;
  readonly wordmarkClassName?: string;
  readonly className?: string;
}

export function getLogoBoxClassName(size: RackLoopLogoSize): string {
  if (size === "sm") {
    return "relative inline-flex h-8 w-8 shrink-0 items-center justify-center";
  }
  return "relative inline-flex h-[160px] w-[160px] shrink-0 items-center justify-center md:h-[200px] md:w-[200px]";
}

export function shouldAnimateRackLoopLogo(params: {
  readonly variant: RackLoopLogoVariant;
  readonly isDesktop: boolean;
  readonly prefersReducedMotion: boolean;
}): boolean {
  return params.variant === "hero" && params.isDesktop && !params.prefersReducedMotion;
}

function IsometricBox({
  x,
  y,
  topFill,
  leftFill,
  rightFill,
}: {
  readonly x: number;
  readonly y: number;
  readonly topFill: string;
  readonly leftFill: string;
  readonly rightFill: string;
}) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <polygon points="0,-16 18,-6 0,4 -18,-6" fill={topFill} />
      <polygon points="-18,-6 0,4 0,24 -18,14" fill={leftFill} />
      <polygon points="18,-6 0,4 0,24 18,14" fill={rightFill} />
    </g>
  );
}

export function RackLoopLogo({
  variant = "static",
  size = "sm",
  showWordmark = false,
  wordmarkClassName = "font-display text-base font-bold tracking-tight text-[var(--color-ink)]",
  className = "",
}: RackLoopLogoProps) {
  const reducedMotion = useReducedMotion() ?? false;
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    if (variant !== "hero" || typeof window === "undefined") {
      return;
    }
    const mediaQuery = window.matchMedia("(min-width: 1024px)");
    const updateMatch = () => setIsDesktop(mediaQuery.matches);
    updateMatch();
    mediaQuery.addEventListener("change", updateMatch);
    return () => mediaQuery.removeEventListener("change", updateMatch);
  }, [variant]);

  const animateHero = shouldAnimateRackLoopLogo({
    variant,
    isDesktop,
    prefersReducedMotion: reducedMotion,
  });

  const boxClass = getLogoBoxClassName(size);

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`.trim()}>
      <span
        className={boxClass}
        data-logo-variant={variant}
        data-logo-animated={animateHero ? "true" : "false"}
      >
        <MotionConfig reducedMotion="user">
          <svg viewBox="0 0 120 120" className="h-full w-full" role="img" aria-label="RackLoop">
            <rect
              x="8"
              y="8"
              width="104"
              height="104"
              rx="20"
              fill="var(--color-surface-elevated)"
              stroke="var(--color-border)"
              strokeWidth="2"
            />
            <path
              d="M36 68 C30 50, 42 32, 60 32 C78 32, 90 50, 84 68 C78 86, 42 86, 36 68 Z"
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="2"
              strokeDasharray="4 4"
              opacity="0.45"
            />
            {animateHero ? (
              <>
                <motion.g
                  animate={{ y: [0, -5, 0], opacity: [0.92, 1, 0.92] }}
                  transition={{
                    duration: 3.6,
                    repeat: Number.POSITIVE_INFINITY,
                    ease: "easeInOut",
                  }}
                >
                  <IsometricBox
                    x={60}
                    y={38}
                    topFill="#60a5fa"
                    leftFill="#2563eb"
                    rightFill="#1d4ed8"
                  />
                </motion.g>
                <motion.g
                  animate={{ x: [0, -4, 0], y: [0, 3, 0] }}
                  transition={{
                    duration: 3.6,
                    delay: 0.4,
                    repeat: Number.POSITIVE_INFINITY,
                    ease: "easeInOut",
                  }}
                >
                  <IsometricBox
                    x={42}
                    y={68}
                    topFill="#94a3b8"
                    leftFill="#475569"
                    rightFill="#334155"
                  />
                </motion.g>
                <motion.g
                  animate={{ x: [0, 4, 0], y: [0, 3, 0] }}
                  transition={{
                    duration: 3.6,
                    delay: 0.8,
                    repeat: Number.POSITIVE_INFINITY,
                    ease: "easeInOut",
                  }}
                >
                  <IsometricBox
                    x={78}
                    y={68}
                    topFill="#93c5fd"
                    leftFill="#3b82f6"
                    rightFill="#1e40af"
                  />
                </motion.g>
              </>
            ) : (
              <>
                <IsometricBox
                  x={60}
                  y={38}
                  topFill="#60a5fa"
                  leftFill="#2563eb"
                  rightFill="#1d4ed8"
                />
                <IsometricBox
                  x={42}
                  y={68}
                  topFill="#94a3b8"
                  leftFill="#475569"
                  rightFill="#334155"
                />
                <IsometricBox
                  x={78}
                  y={68}
                  topFill="#93c5fd"
                  leftFill="#3b82f6"
                  rightFill="#1e40af"
                />
              </>
            )}
          </svg>
        </MotionConfig>
      </span>
      {showWordmark ? <span className={wordmarkClassName}>RackLoop</span> : null}
    </span>
  );
}
