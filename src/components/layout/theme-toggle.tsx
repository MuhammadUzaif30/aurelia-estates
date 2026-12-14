"use client";

import { useEffect } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { THEME_LABEL, THEMES } from "@/lib/theme";
import { setTheme, syncThemeColor, useTheme } from "@/lib/use-theme";

/** Header icon button: shows the theme you'd switch to. */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useTheme();
  const next = theme === "noir" ? "limestone" : "noir";

  // The server renders the default theme-color; match a saved choice once mounted
  useEffect(() => syncThemeColor(), []);

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      className={cn(
        "relative grid size-10 place-items-center rounded-full text-subtle transition-colors hover:text-foreground",
        className,
      )}
      aria-label={`Switch to ${THEME_LABEL[next].toLowerCase()} theme`}
      title={`${THEME_LABEL[next]} theme`}
    >
      <Sun
        className={cn(
          "absolute size-[18px] transition-[opacity,rotate,scale] duration-500 ease-out-expo",
          theme === "noir" ? "scale-100 rotate-0 opacity-100" : "scale-50 -rotate-90 opacity-0",
        )}
      />
      <Moon
        className={cn(
          "absolute size-[17px] transition-[opacity,rotate,scale] duration-500 ease-out-expo",
          theme === "noir" ? "scale-50 rotate-90 opacity-0" : "scale-100 rotate-0 opacity-100",
        )}
      />
    </button>
  );
}

/** Two-option switch with a sliding thumb, for the mobile menu. */
export function ThemeSwitch({ className }: { className?: string }) {
  const theme = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className={cn("relative grid grid-cols-2 rounded-full border border-border p-1", className)}>
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-contrast transition-transform duration-500 ease-out-expo",
          theme === "noir" && "translate-x-full",
        )}
      />
      {THEMES.map((t) => {
        const Icon = t === "noir" ? Moon : Sun;
        const active = theme === t;
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(t)}
            className={cn(
              "relative z-10 flex h-9 items-center justify-center gap-2 rounded-full text-sm transition-colors duration-500",
              active ? "text-canvas" : "text-subtle hover:text-contrast",
            )}
          >
            <Icon className="size-3.5" />
            {THEME_LABEL[t]}
          </button>
        );
      })}
    </div>
  );
}
