import { Text, View, platform, type JSX } from "nsh";

export interface CardProps {
  title?: string;
  description?: string;
  class?: string;
  headerRight?: JSX.Element;
  children?: JSX.Element;
}

/** Neutral Proposal A hairline card container. */
export function Card(props: CardProps) {
  return (
    <View class={`bg-card/88 border border-border rounded-lg p-4 gap-3 min-w-0 max-w-full ${props.class ?? ""}`}>
      <If when={Boolean(props.title || props.description || props.headerRight)}>
        <View class={platform.desktop ? "flex-row items-start justify-between gap-3" : "gap-2"}>
          <View class={platform.desktop ? "flex-1 min-w-0 gap-1" : "min-w-0 gap-1"}>
            <If when={Boolean(props.title)}>
              <Text class="text-sm font-semibold text-card-foreground">{props.title}</Text>
            </If>
            <If when={Boolean(props.description)}>
              <Text class="text-xs text-muted-foreground">{props.description}</Text>
            </If>
          </View>
          {platform.desktop ? props.headerRight : (
            <If when={Boolean(props.headerRight)}>
              <View class="max-w-full items-start">{props.headerRight}</View>
            </If>
          )}
        </View>
      </If>
      {props.children}
    </View>
  );
}
