// lib/map/avatar-style.ts
//
// Фон-аватар для DOM: власне фото профілю, без нього аватар з першою літерою
// імені. На полотні карти те саме малює lib/map/portrait.ts.

import type { CSSProperties } from "react";
import { letterAvatarUrl } from "@/lib/profile/letter-avatar";
import type { Performer } from "./types";

export const avatarBackground = (performer: Pick<Performer, "photo" | "name">, size?: number): CSSProperties => {
  const fallback = `url("${letterAvatarUrl(performer.name)}")`;
  return {
    ...(size ? { width: size, height: size } : {}),
    backgroundImage: performer.photo ? `url(${performer.photo}), ${fallback}` : fallback,
    backgroundSize: "cover",
    backgroundPosition: "center",
  };
};
