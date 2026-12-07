import { Text, View, type JSX } from "nsh";
import { Menu as BaseMenu, MenuItem as BaseMenuItem, MenuSeparator } from "nsh/base";
import { Icon, type IconName } from "./Icon";

export interface MenuEntry {
  id: string;
  label: string;
  icon?: IconName;
  destructive?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface MenuProps {
  trigger: JSX.Element;
  items: MenuEntry[];
}

/** Popup/sheet action menu over `nsh/base` `Menu`, `MenuItem`, and `MenuSeparator`. */
export function ActionMenu(props: MenuProps) {
  return (
    <BaseMenu
      trigger={props.trigger}
      popupClass="min-w-44 bg-popover border border-border rounded-lg p-1 shadow-md"
      backdropClass="bg-foreground/20"
    >
      <Each of={props.items}>
        {(item) => (
          <BaseMenuItem
            destructive={item().destructive}
            disabled={item().disabled}
            onSelect={item().onSelect}
            class="flex-row items-center gap-2 px-3 py-2 rounded-(--radius) focus:bg-accent hover:bg-accent disabled:opacity-45"
          >
            <If when={Boolean(item().icon)}>
              <Icon
                name={item().icon!}
                size={15}
                tone={item().destructive ? "destructive" : "muted"}
              />
            </If>
            <Text
              class={
                item().destructive
                  ? "text-sm font-medium text-destructive"
                  : "text-sm text-popover-foreground"
              }
            >
              {item().label}
            </Text>
          </BaseMenuItem>
        )}
      </Each>
    </BaseMenu>
  );
}

export function ActionMenuDivider() {
  return <MenuSeparator class="h-px bg-border my-1" />;
}

export function MenuPlaceholder() {
  return <View />;
}
