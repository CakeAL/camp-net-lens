import { Text, View } from "nsh";
import { navigateTo } from "../store";
import { Button, Card, Icon } from "../ui";

export interface AuthRequiredBannerProps {
  scopeLabel?: string;
}

/** Guidance banner shown on protected pages when self-service session is not authenticated. */
export function AuthRequiredBanner(props: AuthRequiredBannerProps) {
  return (
    <Card class="border-chart-4/50 bg-chart-4/10">
      <View class="flex-row flex-wrap items-center justify-between gap-3">
        <View class="flex-row items-start gap-2.5 flex-1 min-w-56 max-w-full">
          <Icon name="alert-circle" size={18} tone="warning" class="mt-0.5" />
          <View class="flex-1 min-w-0 gap-0.5">
            <Text class="text-sm font-semibold text-foreground">
              尚未登录校园网自助服务后台
            </Text>
            <Text class="text-xs text-muted-foreground">
              {props.scopeLabel
                ? `请先在总览首页完成登录，即可查看并操作「${props.scopeLabel}」。`
                : "请先在总览首页完成登录（支持校内直连与校外 WebVPN 自动切换），再获取个人数据。"}
            </Text>
          </View>
        </View>
        <Button
          size="sm"
          variant="primary"
          label="前往首页登录"
          testID="btn-goto-login"
          onPress={() => navigateTo("overview")}
        >
          <Icon name="arrow-up-right" size={14} tone="primary-foreground" />
        </Button>
      </View>
    </Card>
  );
}
