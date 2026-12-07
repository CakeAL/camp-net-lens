import { Text, View, platform, type JSX } from "nsh";

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  right?: JSX.Element;
}

/** Page/section header with optional right-aligned actions. */
export function SectionHeader(props: SectionHeaderProps) {
  return (
    <View class={platform.desktop ? "flex-row items-center justify-between gap-3" : "gap-2"}>
      <View class={platform.desktop ? "flex-1 min-w-0 gap-0.5" : "min-w-0 gap-0.5"}>
        <Text class="text-base font-semibold text-foreground">{props.title}</Text>
        <If when={Boolean(props.subtitle)}>
          <Text class="text-xs text-muted-foreground">{props.subtitle}</Text>
        </If>
      </View>
      {props.right}
    </View>
  );
}
