# Android 桌面小部件

在配置与主题中选择 1 到 12 小时，默认 2 小时。小部件依赖当前已保存的账号。刷新前探测校内服务，可用时直连，否则按高校能力和 WebVPN 回退设置登录。失败时保留上一次结果和时间，更换账号或高校时清空。无小部件时不启动定时网络请求。实际执行时间由操作系统决定。

小部件独立于主进程。为支持后台登录，应用将当前账号的用户名、密码、所选高校配置和刷新设置写入应用专用的 camp-quota/request.json，文件为明文，权限 0600。删除已保存账号后同步清除对应凭据。quota.json 只含余量、总量、时间与提示。请勿分享该目录。

执行 `scripts/android-widget.sh` 后再使用 NSH 构建 Android 应用。需要 JDK、Android SDK 和 build-tools。可用 ANDROID_HOME、ANDROID_JAR 和 AAPT2 覆盖探测路径。生成的 .nsh/widgets/camp-quota.aar 包含桌面接收器、JobService 和布局，原生入口由应用的 libnsh.so 提供。

配置和快照保存在 getNoBackupFilesDir() 下。所有实例共用一个周期任务，添加或修改设置时另触发一次即时任务。删除最后一个实例会取消两项任务。

## 认证校园网 Wi-Fi

小部件底部提供“认证校园网 Wi-Fi”按钮，使用 `request.json` 中当前账号与高校配置调用同一条 `portal_login` 流程（是否显示由 Provider 的 `portal_login` 能力决定）。点击后由 JobService 在后台线程调用 `camp-net-widget::portal_login`；状态写入 `auth.json`（`working` / `success` / `failed` + 一句提示），小部件原位显示“正在认证…”及成功或失败原因。账号或高校切换时 `auth.json` 与小组件余量一起清空，不会显示上一账号的认证结果。

该按钮不读取本机 MAC：USTB Portal 用重定向参数 `wlanuserip` 关联当前设备，Android 10+ 也不向普通应用提供硬件 MAC（系统按 SSID 随机化）。主窗口、菜单栏与小组件因此共用不含本机 MAC 的 Portal 认证流。
