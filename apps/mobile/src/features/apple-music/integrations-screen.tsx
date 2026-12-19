import { Alert, Linking } from "react-native";
import { FieldGroup, ListItem, Text } from "@expo/ui";
import { ProgressView } from "@expo/ui/swift-ui";

import type { SyncProgress } from "./state";
import { SymbolIcon } from "~/components/symbol-icon";
import {
  Form,
  Row,
  SECONDARY_LABEL,
  SwitchRow,
} from "~/features/settings/form";
import { errorFeedback } from "~/lib/haptics";
import { appleMusic } from "./native";
import {
  updateAppleMusicSettings,
  useAppleMusicSetting,
  useSyncProgress,
} from "./state";
import { linkAppleMusic, syncAppleMusic, unlinkAppleMusic } from "./sync";

const DESTRUCTIVE = "#FF453A";

function failed(error: unknown) {
  errorFeedback();
  Alert.alert(
    "Couldn't Reach Apple Music",
    error instanceof Error ? error.message : "Try again.",
  );
}

/**
 * After linking: what would stop Apple Music songs from playing. Reading
 * the library needs only permission; playing and the catalog also need
 * MusicKit's developer token and a subscription.
 */
async function checkSubscription() {
  const check = await appleMusic().check?.();
  const problem = [check?.developerToken, check?.catalog].find(
    (result) => result !== undefined && result !== "ok",
  );
  if (problem !== undefined) {
    Alert.alert(
      "Apple Music Isn't Reachable",
      `Your library is in SYNQ, but Apple Music won't let SYNQ play songs or search its catalog.\n\n${problem}`,
    );
    return;
  }
  const subscription = await appleMusic().subscription();
  if (subscription.canPlayCatalogContent) return;
  Alert.alert(
    "Apple Music Subscription Needed",
    "Your Apple Music library is in SYNQ, but its songs play only with an Apple Music subscription.",
  );
}

function link() {
  linkAppleMusic().then(async (status) => {
    if (status === "authorized") {
      await checkSubscription();
      return;
    }
    Alert.alert(
      "Allow Apple Music",
      "Turn on Media & Apple Music for SYNQ in Settings.",
      [
        { style: "cancel", text: "Not Now" },
        { onPress: () => void Linking.openSettings(), text: "Open Settings" },
      ],
    );
  }, failed);
}

function unlink() {
  Alert.alert(
    "Unlink Apple Music?",
    "SYNQ stops following your Apple Music library. Songs already in SYNQ stay.",
    [
      { style: "cancel", text: "Cancel" },
      { onPress: unlinkAppleMusic, style: "destructive", text: "Unlink" },
    ],
  );
}

function progressLabel(progress: SyncProgress) {
  switch (progress.phase) {
    case "reading":
      return "Reading Your Apple Music Library…";
    case "adding":
      return `Adding ${String(progress.done)} of ${String(progress.total)} Songs…`;
    case "playlists":
      return "Copying Playlists…";
  }
}

function SyncRow({ progress }: { progress: SyncProgress }) {
  const fraction =
    progress.phase === "adding" && progress.total > 0
      ? progress.done / progress.total
      : null;
  return (
    <ListItem>
      <Text>{progressLabel(progress)}</Text>
      <ProgressView value={fraction} />
    </ListItem>
  );
}

function LinkedRows() {
  const addToAppleMusic = useAppleMusicSetting("addToAppleMusic");
  return (
    <>
      <SwitchRow
        icon="plus.circle"
        label="Add Saved Songs to Apple Music"
        value={addToAppleMusic}
        onValueChange={(on) =>
          updateAppleMusicSettings({ addToAppleMusic: on })
        }
      />
      <Row
        icon="arrow.triangle.2.circlepath"
        label="Sync Now"
        trailing="none"
        onPress={() => {
          syncAppleMusic({ playlists: false }).catch(failed);
        }}
      />
      <ListItem
        leading={<SymbolIcon name="link" size={19} tintColor={DESTRUCTIVE} />}
        onPress={unlink}
      >
        <Text textStyle={{ color: DESTRUCTIVE }}>Unlink Apple Music</Text>
      </ListItem>
    </>
  );
}

/** Settings → Integrations: where SYNQ's music comes from besides files. */
export function IntegrationsScreen() {
  const linked = useAppleMusicSetting("linked");
  const progress = useSyncProgress();
  return (
    <Form>
      <FieldGroup.Section title="Apple Music">
        {progress !== null && <SyncRow progress={progress} />}
        {linked ? (
          progress === null && <LinkedRows />
        ) : progress === null ? (
          <Row
            icon="music.note"
            label="Link Apple Music"
            trailing="none"
            onPress={link}
          />
        ) : (
          <ListItem>
            <Text textStyle={{ color: SECONDARY_LABEL }}>Linking…</Text>
          </ListItem>
        )}
      </FieldGroup.Section>
    </Form>
  );
}
