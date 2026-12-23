import { Stack } from "expo-router";
import { FieldGroup, ListItem, Text } from "@expo/ui";
import { ProgressView } from "@expo/ui/swift-ui";

import { useNativeColor } from "~/components/native-host";
import { SymbolIcon } from "~/components/symbol-icon";
import { useBackupActions } from "~/features/backup/use-backup-actions";
import { Form, Row } from "~/features/settings/form";
import { infoRow } from "~/features/settings/info-row";

/** Backup & Restore: back up, restore (3.0 or 2.5.2 backups), erase. */
export default function BackupScreen() {
  const { backUp, erase, restore, task } = useBackupActions();
  const destructive = useNativeColor("--color-destructive");
  const muted = useNativeColor("--color-muted");
  return (
    <>
      <Stack.Screen
        options={{ headerLargeTitleEnabled: false, title: "Backup & Restore" }}
      />
      <Form>
        <FieldGroup.Section>
          {task === null ? (
            <>
              <Row
                icon="arrow.up.doc"
                label="Back Up Library"
                trailing="none"
                onPress={backUp}
              />
              <Row
                icon="arrow.down.doc"
                label="Restore from Backup"
                trailing="none"
                onPress={restore}
              />
            </>
          ) : (
            <ListItem
              modifiers={infoRow(
                `${task.label}…`,
                task.progress === null
                  ? undefined
                  : `${String(Math.round(task.progress * 100))}%`,
              )}
              supportingText={
                task.progress === null
                  ? undefined
                  : `${String(Math.round(task.progress * 100))}%`
              }
            >
              <Text>{`${task.label}…`}</Text>
              <ProgressView value={task.progress} />
            </ListItem>
          )}
        </FieldGroup.Section>
        <FieldGroup.Section>
          <ListItem
            leading={
              <SymbolIcon
                name="trash"
                size={19}
                tintColorClassName="accent-destructive"
              />
            }
            onPress={task === null ? erase : undefined}
          >
            <Text
              textStyle={{
                color: task === null ? destructive : muted,
              }}
            >
              Erase Library
            </Text>
          </ListItem>
        </FieldGroup.Section>
      </Form>
    </>
  );
}
