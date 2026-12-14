"use client";

import dynamic from "next/dynamic";
import { openProfileStore } from "@/lib/profile/navigation";
import { useStore } from "@/lib/store";

const ProfileView = dynamic(() => import("./profile-view").then((module) => module.ProfileView), { ssr: false });

export const ProfileViewHost = () => {
  const id = useStore(openProfileStore);
  return id === null ? null : <ProfileView key={id} id={id} initial={null} />;
};
