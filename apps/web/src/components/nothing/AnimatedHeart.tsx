"use client";

import React, { useEffect, useRef, useState } from "react";
import { Heart } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

interface AnimatedHeartProps {
  liked: boolean;
  size?: number;
  accentColor?: string;
  unlikedColor?: string;
  className?: string;
}

const BURST_ANGLES = [0, 60, 120, 180, 240, 300];

export const AnimatedHeart: React.FC<AnimatedHeartProps> = ({
  liked,
  size = 12,
  accentColor = "#f43f5e",
  unlikedColor = "currentColor",
  className = "",
}) => {
  const prefersReducedMotion = useReducedMotion();
  const prevLikedRef = useRef<boolean>(liked);
  const [animSeq, setAnimSeq] = useState(0);
  const [showParticles, setShowParticles] = useState(false);

  useEffect(() => {
    const wasLiked = prevLikedRef.current;
    prevLikedRef.current = liked;

    if (!wasLiked && liked && !prefersReducedMotion) {
      setAnimSeq((s) => {
        const next = s + 1;
        // Trigger subtle particle burst on every other like interaction for variety
        if (next % 2 === 1) {
          setShowParticles(true);
        }
        return next;
      });
    } else if (wasLiked && !liked) {
      setShowParticles(false);
    }
  }, [liked, prefersReducedMotion]);

  useEffect(() => {
    if (!showParticles) return;
    const t = setTimeout(() => setShowParticles(false), 450);
    return () => clearTimeout(t);
  }, [showParticles]);

  const variantIdx = animSeq % 3;
  const scaleFrames = prefersReducedMotion
    ? [1]
    : !liked
      ? [0.92, 1]
      : variantIdx === 0
        ? [1, 1.32, 0.96, 1]
        : variantIdx === 1
          ? [1, 1.2, 0.95, 1.14, 1]
          : [1, 1.26, 1];

  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: `${size}px`, height: `${size}px` }}
    >
      <motion.span
        key={`${liked ? "liked" : "unliked"}-${animSeq}`}
        initial={false}
        animate={{ scale: scaleFrames }}
        transition={{
          duration: prefersReducedMotion ? 0 : variantIdx === 1 ? 0.42 : 0.3,
          ease: "easeOut",
        }}
        className="inline-flex items-center justify-center"
      >
        <Heart
          size={size}
          className="transition-colors duration-200 motion-reduce:transition-none"
          style={{
            color: liked ? accentColor : unlikedColor,
            fill: liked ? accentColor : "none",
          }}
        />
      </motion.span>

      <AnimatePresence>
        {showParticles && !prefersReducedMotion && (
          <span
            className="absolute inset-0 pointer-events-none overflow-visible"
            aria-hidden="true"
          >
            {BURST_ANGLES.map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const dist = Math.max(9, Math.round(size * 0.9));
              const tx = Math.cos(rad) * dist;
              const ty = Math.sin(rad) * dist;
              return (
                <motion.span
                  key={deg}
                  initial={{ opacity: 0.95, x: 0, y: 0, scale: 0.6 }}
                  animate={{ opacity: 0, x: tx, y: ty, scale: 1.1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.4, ease: "easeOut" }}
                  className="absolute left-1/2 top-1/2 w-1 h-1 -ml-0.5 -mt-0.5 rounded-full"
                  style={{ backgroundColor: accentColor }}
                />
              );
            })}
          </span>
        )}
      </AnimatePresence>
    </span>
  );
};
