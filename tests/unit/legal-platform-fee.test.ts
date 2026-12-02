import { describe, expect, it } from "vitest";
import { RETENTION_YEARS } from "@/lib/account/deletion";
import { MIN_FEE_PAYMENT_KOP, POSTPAID_FEE_BP } from "@/lib/fees/fees";
import { DUE_GRACE_DAYS } from "@/lib/fees/period";
import { FEE_UNDO_MINUTES } from "@/lib/fees/marks";
import { CONTACT_EMAIL, FEE_DISPUTE_DAYS, fill } from "@/lib/legal/config";
import { privacySections } from "@/lib/legal/privacy";
import { termsSections } from "@/lib/legal/terms";
import { type LegalFlags, NO_LEGAL_FLAGS } from "@/lib/legal/types";

// Розділи про комісію за фактом з прямих переказів: видно лише з прапорцем `postpaid`, цифри з коду.

const ON: LegalFlags = { ...NO_LEGAL_FLAGS, postpaid: true };

const textOf = (sections: { title: string; items: string[] }[]) => sections.flatMap((section) => [section.title, ...section.items]).map(fill).join("\n");
const feeSection = (flags: LegalFlags) => textOf(termsSections(flags).filter((section) => section.id === "platform-fee"));

describe("комісія платформи в умовах і політиці", () => {
  it("прапорець вимкнений: розділу й абзацу немає й старі твердження на місці, увімкнений: розділ з'являється", () => {
    expect(termsSections(ON).some((section) => section.id === "platform-fee")).toBe(true);
    const terms = termsSections(NO_LEGAL_FLAGS);
    const privacy = textOf(privacySections(NO_LEGAL_FLAGS));
    expect(terms.some((section) => section.id === "platform-fee")).toBe(false);
    expect(textOf(terms)).toContain("Прямий переказ доступний завжди: виконавець сам вказує");
    expect(textOf(terms)).toContain("Сервіс сам гроші не приймає: оплата йде напряму між вами.");
    expect(textOf(terms)).not.toMatch(/комісі/i);
    expect(privacy).not.toMatch(/комісі/i);
    expect(privacy).toContain("меню акаунта, «Завантажити мої дані». Щоб виправити дані");
  });

  it("прапорець увімкнений: цифри розділу беруться з констант", () => {
    const text = feeSection(ON);
    for (const part of [
      `Ставка становить ${POSTPAID_FEE_BP / 100}% від суми кожного етапу`,
      `Найменший платіж ${MIN_FEE_PAYMENT_KOP / 100} ₴`,
      `Строк оплати: ${DUE_GRACE_DAYS} днів після кінця календарного кварталу`,
      `через ${FEE_UNDO_MINUTES} хвилин після позначки`,
      `скасувати її кнопкою «Скасувати позначку» протягом ${FEE_UNDO_MINUTES} хвилин`,
      `Строк для обох: ${FEE_DISPUTE_DAYS} днів після нарахування`,
      `напишіть на ${CONTACT_EMAIL} протягом ${FEE_DISPUTE_DAYS} днів після нарахування`,
      `щонайменше ${RETENTION_YEARS} роки після видалення акаунта`,
    ])
      expect(text).toContain(part);
    expect(text).not.toMatch(/\{\w+\}/);
  });

  it("прапорець увімкнений: хто платить, коли нараховуємо, обмеження за борг і чого немає", () => {
    const text = feeSection(ON);
    for (const part of [
      /лише з угод із прямим переказом/,
      /Комісію платить замовник/,
      /замовник зобов'язується сплатити Оператору комісію платформи в розмірі, показаному в угоді, у строк і в порядку, визначених у цьому розділі/,
      /«Я оплатив\(ла\)».*«Оплату отримано».*або раніше, щойно друга сторона її підтвердить/,
      /«Я не платив\(ла\)», виконавець кнопкою «Грошей не отримано»/,
      /не нараховуємо, а нараховану не вважаємо простроченою/,
      /Спір вирішує модератор/,
      /Автоматичних списань немає/,
      /найстаріші нарахування/,
      /публікацію та відновлення запитів, створення й прийняття угод і початок нових розмов/,
      /Оплата боргу, вивантаження своїх даних, наявні розмови й дії з уже прийнятими угодами лишаються доступними/,
      /До рішення щодо спору жодна зі сторін не може видалити акаунт/,
      /Штрафів, пені й відсотків за прострочення немає/,
      /скасує нарахування коригувальним записом/,
      /Видалення акаунта не скасовує борг/,
    ])
      expect(text).toMatch(part);
  });

  it("про оплату гаманцем чи хешем кажемо лише з увімкненою криптою", () => {
    expect(feeSection(ON)).not.toMatch(/гаманцем|хешем/);
    expect(feeSection({ ...ON, crypto: true })).toContain("Для оплати, підтвердженої гаманцем або хешем транзакції, комісію нараховуємо одразу");
  });

  it("про безпечну угоду й ескроу кажемо лише коли вони публічно ввімкнені", () => {
    expect(feeSection(ON)).not.toMatch(/безпечн|ескроу/i);
    expect(feeSection({ ...ON, safeDeal: true })).toContain("У безпечній угоді цієї комісії немає.");
    expect(feeSection({ ...ON, crypto: true })).toContain("В угоді через ескроу-контракт цієї комісії немає.");
  });

  it("з комісією інші тексти їй не суперечать", () => {
    const terms = textOf(termsSections(ON));
    expect(terms).not.toContain("Прямий переказ доступний завжди");
    expect(terms).not.toContain("Сервіс сам гроші не приймає");
    expect(terms).toContain("Комісію платформи замовник сплачує Оператору окремо");
    // Виписка містить журнал комісії (lib/server/account-export.ts), тож винятку в політиці немає.
    expect(textOf(privacySections(ON))).toContain("меню акаунта, «Завантажити мої дані». Щоб виправити дані");
    expect(textOf(privacySections(ON))).not.toMatch(/в цей файл поки не входить/);
  });

  it("політика каже про нагадування про комісію лише з увімкненою комісією", () => {
    expect(textOf(privacySections(ON))).toMatch(/Нагадування про комісію:.*за 14 і за 3 дні.*через 7 днів після/);
    expect(textOf(privacySections())).not.toContain("Нагадування про комісію");
  });

  it("політика описує журнал, рахунки, мету, строк і платіж через банк", () => {
    const text = textOf(privacySections(ON));
    for (const part of [/\*\*Комісія платформи:\*\* журнал нарахувань, оплат і коригувань/, /номер рахунку в банку, сума, статус/, /Мета: нарахувати й отримати комісію/, new RegExp(`щонайменше ${RETENTION_YEARS} роки після видалення акаунта`), /Monobank.*дані картки отримує лише банк, до Оператора вони не потрапляють/]) expect(text).toMatch(part);
  });
});

describe("борг після видалення акаунта й спори", () => {
  it("умови й політика називають обидва ключі; без телефону лише пошту", () => {
    const both = { ...ON, phone: true };
    expect(feeSection(both)).toMatch(/з тією самою поштою або підтвердити в ньому телефон видаленого акаунта, борг/);
    const privacy = textOf(privacySections(both));
    expect(privacy).toMatch(/пошту ми не зберігаємо, а лишаємо її захищений відбиток.*хеш підтвердженого телефону теж лишається.*з тією самою поштою або з тим самим підтвердженим телефоном/);
    expect(privacy).toContain("щоб борг чи блокування не зникали разом з акаунтом");
    expect(privacy).toMatch(/Спори щодо комісії:.*причина/);
    expect(feeSection(ON)).toContain("з тією самою поштою, борг");
    expect(textOf(privacySections(ON))).not.toMatch(/підтверджен(им|ого) телефон/i);
  });

  it("з вимкненою комісією нових абзаців немає, а текст про телефон старий", () => {
    const privacy = textOf(privacySections({ ...NO_LEGAL_FLAGS, phone: true }));
    expect(privacy).not.toMatch(/комісі|відбиток пошти/i);
    expect(privacy).toContain("щоб після боргу чи блокування не можна було одразу завести новий акаунт");
  });
});
