import { Text, View, signal } from "nsh";
import {
  activeAccount,
  activeProvider,
  appSettings,
  isPortalBusy,
  loginCampusPortal,
  loginSelfService,
  saveOrUpdateAccount,
  sessionSnapshot,
} from "../store";
import { Badge, Button, Card, Icon, Input, Switch } from "../ui";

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

  const caps = () => activeProvider()?.capabilities;
  const snap = () => sessionSnapshot();

  const handleSelfLogin = async () => {
    const u = username().trim();
    const p = password();
    if (!u || !p) {
      return;
    }
    if (rememberAccount()) {
      await saveOrUpdateAccount({
        username: u,
        password: p,
        label: label().trim(),
      });
    }
    await loginSelfService(u, p, viaWebvpn());
  };

  const handlePortalLogin = async () => {
    const u = username().trim();
    const p = password();
    if (!u || !p) {
      return;
    }
    if (rememberAccount()) {
      await saveOrUpdateAccount({
        username: u,
        password: p,
        label: label().trim(),
      });
    }
    await loginCampusPortal(u, p);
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
      <If when={appSettings().accounts.length > 0}>
        <View class="gap-1.5">
          <Text class="text-xs text-muted-foreground">快速填入已保存账号</Text>
          <View class="flex-row flex-wrap gap-1.5">
            <Each of={appSettings().accounts}>
              {(acc) => (
                <Button
                  size="sm"
                  variant={username() === acc().username ? "secondary" : "outline"}
                  label={acc().label ? `${acc().label} (${acc().username})` : acc().username}
                  onPress={() => {
                    username.set(acc().username);
                    password.set(acc().password);
                    label.set(acc().label);
                  }}
                />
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
          onChangeText={(v) => username.set(v)}
        />
        <Input
          label="密码"
          placeholder="请输入统一认证密码"
          value={password()}
          secureTextEntry={true}
          testID="login-password"
          onChangeText={(v) => password.set(v)}
          onSubmitEditing={() => void handleSelfLogin()}
        />
        <Input
          label="账号备注（可选）"
          placeholder="如：主力账号 / 实验室账号"
          value={label()}
          onChangeText={(v) => label.set(v)}
        />
      </View>

      <View class="gap-2">
        <If when={Boolean(caps()?.webvpn)}>
          <Switch
            label="通过 WebVPN 隧道登录"
            description="校外网络无法直连自助服务后台时开启"
            checked={viaWebvpn()}
            onChange={(checked) => viaWebvpn.set(checked)}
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

      <View class="flex-row flex-wrap gap-2 pt-1">
        <Button
          variant="primary"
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
