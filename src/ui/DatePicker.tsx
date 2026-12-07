import { Text, View, platform } from "nsh";
import {
  DatePicker as BaseDatePicker,
  type CalendarEntry,
  type DatePickerValue,
  type DateRangePreset,
} from "nsh/base";
import { Icon } from "./Icon";
import { mobileControlHeight } from "./controlSize";

export type { DatePickerValue, DateRangePreset };

export interface AppDatePickerProps {
  value: DatePickerValue;
  range?: boolean;
  presets?: DateRangePreset[];
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  testID?: string;
  class?: string;
  onChange: (value: DatePickerValue) => void;
}

const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];

function formatDateValue(val: DatePickerValue, range: boolean, placeholder: string): string {
  if (!val) {
    return placeholder;
  }
  if (typeof val === "string") {
    return val || placeholder;
  }
  const [start, end] = val;
  if (!start && !end) {
    return placeholder;
  }
  if (range) {
    return `${start ?? "..."} ~ ${end ?? "..."}`;
  }
  return start ?? end ?? placeholder;
}

function renderCalendarEntry(entry: CalendarEntry) {
  switch (entry.kind) {
    case "previous":
      return <Icon name="chevron-left" size={14} tone="foreground" />;
    case "next":
      return <Icon name="chevron-right" size={14} tone="foreground" />;
    case "monthToggle":
      return (
        <Text class="text-xs font-semibold text-foreground px-1.5 py-0.5">
          {`${entry.month}月`}
        </Text>
      );
    case "yearToggle":
      return (
        <Text class="text-xs font-semibold text-foreground px-1.5 py-0.5">
          {`${entry.year}年`}
        </Text>
      );
    case "weekday":
      return (
        <Text class="text-[11px] font-medium text-muted-foreground">
          {WEEKDAY_LABELS[entry.value] ?? ""}
        </Text>
      );
    case "month":
      return (
        <Text class="text-xs text-foreground group-selected:text-primary-foreground">
          {`${entry.value}月`}
        </Text>
      );
    case "year":
      return (
        <Text class="text-xs text-foreground group-selected:text-primary-foreground">
          {String(entry.value)}
        </Text>
      );
    case "day":
    default:
      return (
        <Text
          class={
            entry.outside
              ? "text-xs text-muted-foreground/50 group-selected:text-primary-foreground"
              : "text-xs text-foreground group-selected:text-primary-foreground group-data-range-start:text-primary-foreground group-data-range-end:text-primary-foreground"
          }
        >
          {String(entry.value)}
        </Text>
      );
  }
}

/**
 * Calendar-backed date and date-range picker wrapping `nsh/base` `DatePicker`.
 */
export function DatePicker(props: AppDatePickerProps) {
  const displayText = () =>
    formatDateValue(
      props.value,
      Boolean(props.range),
      props.placeholder ?? (props.range ? "选择起止日期" : "选择日期"),
    );

  return (
    <View class={`min-w-0 max-w-full gap-1.5 ${props.class ?? ""}`}>
      <If when={Boolean(props.label)}>
        <Text class="text-xs font-medium text-foreground">{props.label}</Text>
      </If>
      <BaseDatePicker
        value={props.value}
        range={Boolean(props.range)}
        presets={props.presets}
        dateFormat="%Y-%m-%d"
        firstDayOfWeek={0}
        disabled={Boolean(props.disabled)}
        accessibilityLabel={props.label ?? "选择日期"}
        onChange={(ev) => props.onChange(ev.value)}
        renderItem={renderCalendarEntry}
        popupClass="bg-popover border border-border rounded-xl p-3 shadow-lg"
        backdropClass="bg-foreground/25"
        contentClass="flex-row flex-wrap gap-3"
        presetsClass={platform.desktop ? "gap-1 pr-3 border-r border-border min-w-24" : "flex-row flex-wrap gap-1"}
        presetClass="px-2.5 py-1.5 rounded-md text-xs text-foreground hover:bg-accent active:opacity-80"
        calendarClass="gap-2"
        headerClass="flex-row items-center justify-between gap-1 pb-1"
        bodyClass="gap-1"
        monthClass="gap-1"
        rowClass="flex-row items-center gap-0.5"
        itemClass="group w-8 h-8 items-center justify-center rounded-md hover:bg-accent selected:bg-primary data-today:border data-today:border-primary data-range-start:bg-primary data-range-end:bg-primary data-range-middle:bg-accent disabled:opacity-35 focus-visible:ring-2 focus-visible:ring-ring"
        trigger={
          <View
            testID={props.testID}
            class={`h-9 ${mobileControlHeight} px-3 rounded-(--radius) border border-input bg-card flex-row items-center justify-between gap-2 hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring ${
              props.disabled ? "opacity-50" : ""
            }`}
          >
            <View class="flex-row shrink min-w-0 items-center gap-2">
              <Icon name="calendar" size={14} tone="muted" />
              <Text class="shrink text-sm text-foreground">{displayText()}</Text>
            </View>
            <Icon name="chevron-down" size={14} tone="muted" />
          </View>
        }
      />
    </View>
  );
}
