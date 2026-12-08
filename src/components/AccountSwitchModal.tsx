import { Text, View, signal } from "nsh";
import {
  appSettings,
  loginSelfService,
  removeAccount,
  saveOrUpdateAccount,
  updateSettings,
} from "../store";
import { Badge, Button, Dialog, EmptyState, Icon, Input, confirmAlert } from "../ui";

export interface AccountSwitchModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Multi-account quick-switch & add/remove modal preserving ustb-wifi-tools account switching.
 */
export function AccountSwitchModal(props: AccountSwitchModalProps) {
  const newUsername = signal("");
  const newPassword = signal("");
  const newLabel = signal("");
  const useVpn = signal(false);

  const handleAddAndSwitch = async () => {
    const u = newUsername().trim();
    const p = newPassword();
    const accountLabel = newLabel().trim();
    if (!u || !p) {
      return;
    }
    const result = await loginSelfService(u, p, useVpn());
    if (!result) return;
    await saveOrUpdateAccount({ username: u, password: p, label: accountLabel });
    newUsername.set("");
    newPassword.set("");
    newLabel.set("");
    props.onOpenChange(false);
  };

  return (
    <Dialog
      open={props.open}
      title="多账号快速切换"
      description="选择已保存账号立即切换并重新登录自助服务后台"
      testID="account-switch-modal"
      onOpenChange={props.onOpenChange}
    >
      <View class="gap-3">
        <If
          when={appSettings().accounts.length > 0}
          else={
            <EmptyState
              icon="users"
              title="暂无已保存账号"
              description="在下方新增账号后可随时一键切换。"
            />
          }
        >
          <View class="gap-2">
            <Each of={appSettings().accounts}>
              {(acc, idx) => (
                <View class="flex-row items-center justify-between gap-2 p-2.5 rounded-(--radius) border border-border bg-card">
                  <View class="flex-1 min-w-0 gap-0.5">
                    <View class="flex-row flex-wrap items-center gap-1.5">
                      <Text class="text-sm font-medium text-foreground">{acc().username}</Text>
                      <If when={idx() === appSettings().activeAccountIndex}>
                        <Badge label="当前" variant="primary" />
                      </If>
                    </View>
                    <If when={Boolean(acc().label)}>
                      <Text class="text-xs text-muted-foreground">{acc().label}</Text>
                    </If>
                  </View>

                  <View class="flex-row flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      label="切换并登录"
                      onPress={async () => {
                        const result = await loginSelfService(acc().username, acc().password, useVpn());
                        if (result) {
                          await updateSettings({ activeAccountIndex: idx() });
                          props.onOpenChange(false);
                        }
                      }}
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      accessibilityLabel={`删除账号 ${acc().username}`}
                      onPress={async () => {
                        const ok = await confirmAlert({
                          title: "删除已保存账号",
                          description: `确定移除账号 ${acc().username} 的本地凭据吗？`,
                        });
                        if (ok) {
                          await removeAccount(acc().username);
                        }
                      }}
                    >
                      <Icon name="trash-2" size={14} tone="destructive" />
                    </Button>
                  </View>
                </View>
              )}
            </Each>
          </View>
        </If>

        <View class="border-t border-border pt-3 gap-2">
          <Text class="text-xs font-semibold text-foreground">新增账号</Text>
          <Input
            placeholder="学号 / 账号"
            value={newUsername()}
            onChangeText={(v) => newUsername.set(v)}
          />
          <Input
            placeholder="密码"
            value={newPassword()}
            secureTextEntry={true}
            onChangeText={(v) => newPassword.set(v)}
          />
          <Input
            placeholder="备注（可选）"
            value={newLabel()}
            onChangeText={(v) => newLabel.set(v)}
          />
          <View class="flex-row items-center justify-between pt-1">
            <Button
              size="sm"
              variant={useVpn() ? "secondary" : "outline"}
              label={useVpn() ? "模式: WebVPN" : "模式: 校内直连"}
              onPress={() => useVpn.set(!useVpn())}
            />
            <Button
              size="sm"
              label="保存并登录"
              disabled={!newUsername().trim() || !newPassword()}
              onPress={() => void handleAddAndSwitch()}
            />
          </View>
        </View>
      </View>
    </Dialog>
  );
}
