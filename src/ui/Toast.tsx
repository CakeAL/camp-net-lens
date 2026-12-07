import { Overlay, Text, View, signal } from "nsh";
import { Toast as BaseToast, ToastManager, ToastStack } from "nsh/base";
import { Button } from "./Button";
import { Icon } from "./Icon";

export type ToastTone = "info" | "success" | "warning" | "error";

export interface AppToastPayload {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
}

const manager = new ToastManager({ duration: 240, exitDuration: 180 });
const visibleToasts = signal<
  Array<{ id: string; status: "starting" | "present" | "ending"; value: AppToastPayload }>
>([]);
const stackExpanded = signal(false);

let seq = 1;
let tickTimer: ReturnType<typeof setInterval> | null = null;

function syncToasts() {
  const list = manager.visible(3).map((entry) => ({
    id: entry.id,
    status: entry.status,
    value: entry.value as AppToastPayload,
  }));
  visibleToasts.set(list);
  if (manager.isEmpty() && tickTimer !== null) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
}

function ensureLoop() {
  if (tickTimer !== null) {
    return;
  }
  tickTimer = setInterval(() => {
    const adv = manager.advance(stackExpanded());
    if (adv.changed || manager.isEmpty()) {
      syncToasts();
    }
  }, 120);
}

/** Enqueues a transient notification toast visible in `AppToastViewport`. */
export function showToast(
  title: string,
  tone: ToastTone = "info",
  description?: string,
  timeout = 3200,
): string {
  const id = `toast-${seq++}`;
  manager.push(id, { id, title, description, tone } satisfies AppToastPayload, { timeout });
  manager.advance(stackExpanded());
  syncToasts();
  ensureLoop();
  return id;
}

export function dismissToast(id: string): void {
  manager.dismiss(id);
  syncToasts();
}

function toneBorderClass(tone: ToastTone): string {
  switch (tone) {
    case "success":
      return "border-chart-3";
    case "warning":
      return "border-chart-4";
    case "error":
      return "border-destructive";
    default:
      return "border-border";
  }
}

/** Root overlay hosting the reactive `ToastStack`. Mount once near the root of `App.tsx`. */
export function AppToastViewport() {
  return (
    <If when={visibleToasts().length > 0}>
      <Overlay class="inset-0 items-end justify-start pt-14 pr-4" style={{ pointerEvents: "box-none" }}>
        <ToastStack
          placement="topRight"
          class="w-80"
          onExpandedChange={(ev) => stackExpanded.set(ev.expanded)}
          onCancel={() => {
            const list = visibleToasts();
            if (list.length > 0) {
              dismissToast(list[list.length - 1].id);
            }
          }}
        >
          <Each of={visibleToasts()}>
            {(item) => (
              <BaseToast
                transitionStatus={item().status}
                accessibilityLabel={item().value.title}
                onDismissRequest={() => dismissToast(item().id)}
                class={`bg-popover border rounded-lg p-3 shadow-md flex-row items-start justify-between gap-2 transition-all motion-reduce:transition-none ${toneBorderClass(item().value.tone)}`}
                startingClass="opacity-0 translate-y-2"
                endingClass="opacity-0 translate-x-4"
              >
                <View class="flex-1 gap-0.5">
                  <Text class="text-sm font-medium text-popover-foreground">
                    {item().value.title}
                  </Text>
                  <If when={Boolean(item().value.description)}>
                    <Text class="text-xs text-muted-foreground">{item().value.description}</Text>
                  </If>
                </View>
                <Button
                  variant="ghost"
                  size="icon"
                  accessibilityLabel="关闭通知"
                  onPress={() => dismissToast(item().id)}
                >
                  <Icon name="x" size={14} tone="muted" />
                </Button>
              </BaseToast>
            )}
          </Each>
        </ToastStack>
      </Overlay>
    </If>
  );
}
