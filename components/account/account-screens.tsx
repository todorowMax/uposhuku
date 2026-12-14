"use client";

import dynamic from "next/dynamic";
import { deleteScreenStore, exportScreenStore, notificationSettingsStore } from "@/lib/account/client";
import { useStore } from "@/lib/store";
import { useExitMount } from "@/lib/ui/use-exit-mount";

const NotificationSettings = dynamic(() => import("./notification-settings").then((module) => module.NotificationSettings), { ssr: false });
const ExportDataScreen = dynamic(() => import("./export-data-screen").then((module) => module.ExportDataScreen), { ssr: false });
const DeleteAccountScreen = dynamic(() => import("./delete-account-screen").then((module) => module.DeleteAccountScreen), { ssr: false });

/** У меню й за прямим посиланням доступні ті ж сховища. Екрани потрібні лише після вибору дії. */
export const AccountScreens = () => {
  const settings = useExitMount(useStore(notificationSettingsStore));
  const exporting = useExitMount(useStore(exportScreenStore));
  const deleting = useExitMount(useStore(deleteScreenStore));
  return (
    <>
      {settings.shown && <NotificationSettings />}
      {exporting.shown && <ExportDataScreen />}
      {deleting.shown && <DeleteAccountScreen />}
    </>
  );
};
