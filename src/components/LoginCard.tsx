import { Text, View, effect, platform, signal } from "nsh";
import {
  activeAccount,
  activeProvider,
  appSettings,
  campusReachable,
  isCampusProbing,
  isPortalBusy,
  loginCampusPortal,
  loginSelfService,
  probeCampusNetwork,
  removeAccount,
  saveOrUpdateAccount,
  sessionSnapshot,
} from "../store";
import { Badge, Button, Card, Icon, Input, Switch, confirmAlert } from "../ui";

export interface LoginCardProps {
  /** Compact inline mode used when re-authenticating or switching accounts. */
  compact?: boolean;
}

/**
 * Self-service & one-click Campus Portal authentication card.
 * Respects active provider capability flags (`portalLogin`, `webvpn`).
 */
export function LoginCard(props: LoginCardProps) {
  const initialAcc = activeAccount();
  const username = signal(initialAcc?.username ?? "");
  const password = signal(initialAcc?.password ?? "");
  const label = signal(initialAcc?.label ?? "");
  const viaWebvpn = signal(false);
  const rememberAccount = signal(true);
  const userTouchedFields = signal(false);
  const userTouchedWebvpn = signal(false);

  const caps = () => activeProvider()?.capabilities;
  const snap = () => sessionSnapshot();

  if (campusReachable() === null && !isCampusProbing()) {
    void probeCampusNetwork();
  }

  effect(() => {
    const acc = activeAccount();
    if (acc && !userTouchedFields() && !username() && !password()) {
      const nextUsername = acc.username;
      const nextPassword = acc.password;
      const nextLabel = acc.label;
      queueMicrotask(() => {
        if (!userTouchedFields() && !username() && !password()) {
          username.set(nextUsername);
          password.set(nextPassword);
          label.set(nextLabel);
        }
      });
    }
  });

  effect(() => {
    const reachable = campusReachable();
    const supportsWebvpn = Boolean(caps()?.webvpn);
    if (!userTouchedWebvpn() && reachable !== null) {
      const next = !reachable && supportsWebvpn;
      if (next !== viaWebvpn()) {
        queueMicrotask(() => {
          const current = campusReachable();
          if (userTouchedWebvpn() || current === null) return;
          const desired = !current && Boolean(caps()?.webvpn);
          if (desired !== viaWebvpn()) viaWebvpn.set(desired);
        });
      }
    }
  });

  const handleSelfLogin = async () => {
    const u = username().trim();
    const p = password();
    const accountLabel = label().trim();
    const remember = rememberAccount();
    if (!u || !p) {
      return;
    }
    const result = await loginSelfService(u, p, viaWebvpn());
    if (result && remember) {
      await saveOrUpdateAccount({ username: u, password: p, label: accountLabel });
    }
  };

  const handlePortalLogin = async () => {
    const u = username().trim();
    const p = password();
    const accountLabel = label().trim();
    const remember = rememberAccount();
    if (!u || !p) {
      return;
    }
    const result = await loginCampusPortal(u, p);
    if (result?.success && remember) {
      await saveOrUpdateAccount({ username: u, password: p, label: accountLabel });
    }
  };

  return (
    <Card
      title={props.compact ? "重新验证身份" : `连接 ${activeProvider()?.name ?? "校园网"}`}
      description="凭学号/工号同时完成校园网 Wi-Fi 上网认证与自助服务后台登录"
      headerRight={
        <Badge
          label={activeProvider()?.shortName ?? "CAMPUS"}
          variant="outline"
        />
      }
    >
      <View class="flex-row flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-(--radius) border border-border bg-muted/35">
        <View class="flex-row items-center gap-2 max-w-full">
          <Badge
            label={
              isCampusProbing()
                ? "网络检测中"
                : campusReachable() === true
                  ? "校内直连"
                  : campusReachable() === false
                    ? "校外网络"
                    : "待检测"
            }
            variant={
              campusReachable() === true
                ? "success"
                : campusReachable() === false
                  ? "primary"
                  : "outline"
            }
          />
          <Text class="text-xs text-muted-foreground shrink min-w-0">
            {isCampusProbing()
              ? "正在检测当前是否位于校园网内..."
              : campusReachable() === true
                ? "已识别在校园网内，默认使用校内直连"
                : campusReachable() === false
                  ? caps()?.webvpn
                    ? "当前不在校园网内，已自动勾选 WebVPN 隧道登录"
                    : "当前不在校园网内，请确认网络或切换高校配置"
                  : "点击右侧可重新检测校园网环境"}
          </Text>
        </View>
        <Button
          size="sm"
          variant="ghost"
          label="检测"
          busy={isCampusProbing()}
          onPress={() => {
            userTouchedWebvpn.set(false);
            void probeCampusNetwork();
          }}
        />
      </View>

      <If when={appSettings().accounts.length > 0}>
        <View class="gap-1.5">
          <Text class="text-xs text-muted-foreground">快速填入已保存账号</Text>
          <View class="flex-row flex-wrap gap-1.5">
            <Each of={appSettings().accounts}>
              {(acc) => (
                <View class="flex-row items-center gap-1">
                  <Button
                    size="sm"
                    variant={username() === acc().username ? "secondary" : "outline"}
                    label={acc().label ? `${acc().label} (${acc().username})` : acc().username}
                    onPress={() => {
                      userTouchedFields.set(true);
                      username.set(acc().username);
                      password.set(acc().password);
                      label.set(acc().label);
                    }}
                  />
                  <Button
                    size="icon"
                    variant="ghost"
                    accessibilityLabel={`删除账号 ${acc().username}`}
                    onPress={async () => {
                      const account = acc().username;
                      const ok = await confirmAlert({
                        title: "删除已保存账号",
                        description: `移除账号 ${account} 的本地凭据？`,
                      });
                      if (!ok) return;
                      await removeAccount(account);
                      if (username() === account) {
                        userTouchedFields.set(true);
                        username.set("");
                        password.set("");
                        label.set("");
                      }
                    }}
                  >
                    <Icon name="trash-2" size={14} tone="muted" />
                  </Button>
                </View>
              )}
            </Each>
          </View>
        </View>
      </If>

      <View class="gap-3">
        <Input
          label="学号 / 账号"
          placeholder="请输入校园网账号"
          value={username()}
          testID="login-username"
          onChangeText={(v) => {
            userTouchedFields.set(true);
            username.set(v);
          }}
        />
        <Input
          label="密码"
          placeholder="请输入统一认证密码"
          value={password()}
          secureTextEntry={true}
          testID="login-password"
          onChangeText={(v) => {
            userTouchedFields.set(true);
            password.set(v);
          }}
          onSubmitEditing={() => void handleSelfLogin()}
        />
        <Input
          label="账号备注（可选）"
          placeholder="如：主力账号 / 实验室账号"
          value={label()}
          onChangeText={(v) => {
            userTouchedFields.set(true);
            label.set(v);
          }}
        />
      </View>

      <View class="gap-2">
        <If when={Boolean(caps()?.webvpn)}>
          <Switch
            label="通过 WebVPN 隧道登录"
            description="校外网络无法直连自助服务后台时自动开启"
            checked={viaWebvpn()}
            onChange={(checked) => {
              userTouchedWebvpn.set(true);
              viaWebvpn.set(checked);
            }}
          />
        </If>
        <Switch
          label="记住当前账号凭据"
          description="保存在本地设置并可用于一键切换与 OneDrive 同步"
          checked={rememberAccount()}
          onChange={(checked) => rememberAccount.set(checked)}
        />
      </View>

      <If when={Boolean(snap().lastError)}>
        <View class="bg-destructive/10 border border-destructive rounded-(--radius) px-3 py-2">
          <Text class="text-xs text-destructive">{snap().lastError?.message ?? ""}</Text>
        </View>
      </If>

      <View class={platform.desktop ? "flex-row flex-wrap gap-2 pt-1" : "gap-2 pt-1 w-full min-w-0"}>
        <Button
          variant="primary"
          class={platform.desktop ? "" : "w-full"}
          label="登录自助服务"
          busy={snap().loading}
          disabled={!username().trim() || !password()}
          testID="btn-self-login"
          onPress={() => void handleSelfLogin()}
        >
          <Icon name="shield-check" size={15} tone="primary-foreground" />
        </Button>

        <If when={Boolean(caps()?.portalLogin)}>
          <Button
            variant="outline"
            class={platform.desktop ? "" : "w-full"}
            label="一键认证校园网 Wi-Fi"
            busy={isPortalBusy()}
            disabled={!username().trim() || !password()}
            testID="btn-portal-login"
            onPress={() => void handlePortalLogin()}
          >
            <Icon name="wifi" size={15} tone="foreground" />
          </Button>
        </If>
      </View>
    </Card>
  );
}
