// lib/server/safe-deal.ts
//
// Рішення про безпечну угоду на сервері: тонка обгортка над прапорцем `safe_deal` (lib/server/features.ts).
// Нові оплати й нові угоди питають тут; гроші, що вже в русі (вебхук, звірка, виплата), режиму не питають.

import type { FeatureMode } from "@/lib/features/flags";
import type { LegalFlags } from "@/lib/legal/types";
import { featureEnabledFor, featureMode, featuresFor } from "./features";

export const safeDealMode = (): Promise<FeatureMode> => featureMode("safe_deal");

/** Чи може ця людина створювати безпечні угоди й оплачувати їх. */
export const safeDealEnabledFor = (email: string | null | undefined): Promise<boolean> => featureEnabledFor("safe_deal", email);

/** Юридичні тексти показують безпечну угоду лише в режимі `on`. */
export const safeDealPublic = async (): Promise<boolean> => (await safeDealMode()) === "on";

/** Крипто-функції (USDT за хешем, оплата з гаманця, ескроу) видно в юридичних текстах, коли будь-яка з них у режимі `on`. */
export const cryptoPublic = async (): Promise<boolean> => {
  const modes = await Promise.all([featureMode("crypto_proof"), featureMode("crypto_wallet"), featureMode("crypto_escrow")]);
  return modes.some((mode) => mode === "on");
};

/** Підтвердження телефона видно в політиці, коли `phone_verify` у режимі `on`. */
export const phonePublic = async (): Promise<boolean> => (await featureMode("phone_verify")) === "on";

/** Комісію за фактом видно в умовах і політиці, коли `postpaid_fee` у режимі `on`. */
export const postpaidPublic = async (): Promise<boolean> => (await featureMode("postpaid_fee")) === "on";

/** Що з функцій показувати в умовах і політиці. */
export const legalFlags = async (): Promise<LegalFlags> => {
  const features = await featuresFor(null);
  const { crypto_proof: cryptoProof, crypto_wallet: cryptoWallet, crypto_escrow: cryptoEscrow } = features;
  return {
    safeDeal: features.safe_deal, crypto: cryptoProof || cryptoWallet || cryptoEscrow,
    phone: features.phone_verify, postpaid: features.postpaid_fee, cryptoProof, cryptoWallet, cryptoEscrow,
    nbuQr: features.nbu_qr, foreignLinks: features.foreign_links, feeRestrict: features.fee_restrict,
  };
};
