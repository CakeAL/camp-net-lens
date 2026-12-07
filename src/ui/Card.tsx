import { Text, View, type JSX } from "nsh";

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
    <View class={`bg-card/88 border border-border rounded-lg p-4 gap-3 ${props.class ?? ""}`}>
      <If when={Boolean(props.title || props.description || props.headerRight)}>
        <View class="flex-row items-start justify-between gap-3">
          <View class="flex-1 gap-1">
            <If when={Boolean(props.title)}>
              <Text class="text-sm font-semibold text-card-foreground">{props.title}</Text>
            </If>
            <If when={Boolean(props.description)}>
              <Text class="text-xs text-muted-foreground">{props.description}</Text>
            </If>
          </View>
          {props.headerRight}
        </View>
      </If>
      {props.children}
    </View>
  );
}
