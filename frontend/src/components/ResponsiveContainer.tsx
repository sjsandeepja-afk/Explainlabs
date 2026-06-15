import React from "react";
import { View, StyleSheet, ViewStyle } from "react-native";
import { useBreakpoint } from "@/src/hooks/useBreakpoint";

type Props = {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  /** Override default maxWidth (e.g., narrower for login) */
  maxWidth?: number;
};

/**
 * Centers content with a sensible max width on tablets / foldables / web.
 * On phones (< 600pt shortest edge) it's a no-op pass-through.
 */
export default function ResponsiveContainer({ children, style, maxWidth }: Props) {
  const { contentMaxWidth, isTablet } = useBreakpoint();
  if (!isTablet) {
    return <View style={[styles.passthrough, style]}>{children}</View>;
  }
  const cap = maxWidth ?? contentMaxWidth;
  return (
    <View style={[styles.center, style]}>
      <View style={[styles.inner, { maxWidth: cap }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  passthrough: { flex: 1 },
  center: { flex: 1, alignItems: "center" },
  inner: { flex: 1, width: "100%" },
});
