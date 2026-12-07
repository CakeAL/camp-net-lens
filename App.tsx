import { mount, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { BridgeInfo } from "camp-net-native";

function App() {
  return (
    <View class="flex-1 items-center justify-center bg-background p-4">
      <Text class="text-foreground">Camp Net Lens v{BridgeInfo.version()}</Text>
    </View>
  );
}

mount(() => <Window id="main">{App}</Window>);
