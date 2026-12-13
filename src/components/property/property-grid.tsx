"use client";

import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { cn } from "@/lib/utils";
import type { PropertyCardView } from "@/lib/view-models";
import { PropertyCard } from "./property-card";

// FLIP layout animation: when filters change, cards that remain glide to their
// new slots, new ones blur in, removed ones shrink away.
export function PropertyGrid({ properties, className }: { properties: PropertyCardView[]; className?: string }) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.ul layout className={cn("grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3", className)}>
        <AnimatePresence mode="popLayout" initial={false}>
          {properties.map((p, i) => (
            <motion.li
              key={p.slug}
              layout
              initial={{ opacity: 0, y: 40, filter: "blur(8px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, scale: 0.94, filter: "blur(6px)" }}
              transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: Math.min(i, 6) * 0.04 }}
            >
              <PropertyCard property={p} priority={i < 3} />
            </motion.li>
          ))}
        </AnimatePresence>
      </motion.ul>
    </MotionConfig>
  );
}
