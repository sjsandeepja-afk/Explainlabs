import { useEffect, useState } from "react";
import { Dimensions, Platform, ScaledSize } from "react-native";

export type Breakpoint = "compact" | "medium" | "large";

export type BreakpointInfo = {
  width: number;
  height: number;
  /** Shortest edge - source of truth for "tablet-ness" regardless of orientation */
  shortest: number;
  isLandscape: boolean;
  /** > 600pt shortest edge ≈ tablet / unfolded foldable */
  isTablet: boolean;
  /** > 840pt width in landscape ≈ large tablet / desktop */
  isLarge: boolean;
  /** Discrete bucket */
  bp: Breakpoint;
  /** Max content width — keeps text/cards readable on large screens */
  contentMaxWidth: number;
  /** Number of columns for grids */
  columns: number;
};

function compute(s: ScaledSize): BreakpointInfo {
  const { width, height } = s;
  const shortest = Math.min(width, height);
  const isLandscape = width > height;
  const isTablet = shortest >= 600; // covers iPads, Galaxy Tab, unfolded Fold
  const isLarge = width >= 840;
  const bp: Breakpoint = isLarge ? "large" : isTablet ? "medium" : "compact";

  let contentMaxWidth = width;
  if (bp === "large") contentMaxWidth = Math.min(width, 1080);
  else if (bp === "medium") contentMaxWidth = Math.min(width, 760);

  const columns = bp === "large" ? 3 : bp === "medium" ? 2 : 1;

  return { width, height, shortest, isLandscape, isTablet, isLarge, bp, contentMaxWidth, columns };
}

export function useBreakpoint(): BreakpointInfo {
  const [info, setInfo] = useState<BreakpointInfo>(() => compute(Dimensions.get("window")));

  useEffect(() => {
    const sub = Dimensions.addEventListener("change", ({ window }) => {
      setInfo(compute(window));
    });
    return () => {
      // RN >= 0.65 returns a Subscription; older returns void
      // @ts-ignore
      sub?.remove?.();
    };
  }, []);

  return info;
}

/** Helper: pick a value based on breakpoint */
export function pickByBp<T>(bp: Breakpoint, values: { compact: T; medium?: T; large?: T }): T {
  if (bp === "large") return values.large ?? values.medium ?? values.compact;
  if (bp === "medium") return values.medium ?? values.compact;
  return values.compact;
}

/** Whether to use OS-style horizontal padding for the centered container. */
export const isWeb = Platform.OS === "web";
