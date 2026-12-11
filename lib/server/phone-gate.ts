// lib/server/phone-gate.ts
//
// Ворота телефону: замовник без підтвердженого номера не дивиться відгуки, не відкриває й не веде розмову, не пропонує й не приймає
// угоду, коли прапорець `phone_verify` увімкнений для нього. Виконавця не чіпають. Маршрути викликають їх через `permissionGate`
// (lib/server/permissions.ts), який знає, яким діям номер потрібен. Повертає готову відповідь 409 або null (за зразком legal-gate).

import { problem } from "@/lib/api/problem";
import { PHONE_REQUIRED_CODE, PHONE_REQUIRED_DETAIL } from "@/lib/phone/codes";
import { isPhoneRequired } from "./phone-repo";

export const phoneGate = async (user: { id: string; email: string }): Promise<Response | null> =>
  (await isPhoneRequired(user)) ? problem(409, "Потрібен телефон", PHONE_REQUIRED_DETAIL, "/problems/phone-required", PHONE_REQUIRED_CODE) : null;
