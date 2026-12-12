# Android 桌面小部件

在配置与主题中选择 1 到 12 小时，默认 2 小时。小部件依赖当前已保存的账号。刷新前探测校内服务，可用时直连，否则按高校能力和 WebVPN 回退设置登录。失败时保留上一次结果和时间，更换账号或高校时清空。无小部件时不启动定时网络请求。实际执行时间由操作系统决定。

小部件独立于主进程。为支持后台登录，应用将当前账号的用户名、密码、所选高校配置和刷新设置写入应用专用的 camp-quota/request.json，文件为明文，权限 0600。删除已保存账号后同步清除对应凭据。quota.json 只含余量、总量、时间与提示。请勿分享该目录。

执行 `scripts/android-widget.sh` 后再使用 NSH 构建 Android 应用。需要 JDK、Android SDK 和 build-tools。可用 ANDROID_HOME、ANDROID_JAR 和 AAPT2 覆盖探测路径。生成的 .nsh/widgets/camp-quota.aar 包含桌面接收器、JobService 和布局，原生入口由应用的 libnsh.so 提供。

配置和快照保存在 getNoBackupFilesDir() 下。所有实例共用一个周期任务，添加或修改设置时另触发一次即时任务。删除最后一个实例会取消两项任务。
