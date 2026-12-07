import { View } from "nsh";

export interface SkeletonProps {
  height?: number;
  width?: number;
  class?: string;
}

/** Lightweight neutral placeholder bar during async loading. */
export function Skeleton(props: SkeletonProps) {
  return (
    <View
      class={`bg-muted rounded-(--radius) ${props.class ?? ""}`}
      style={{
        height: props.height ?? 16,
        ...(props.width !== undefined ? { width: props.width } : {}),
      }}
    />
  );
}
