# Угоди й оплата

Опис перенесено з `AGENTS.md` (розділи «Stack» і «Environments») 2026-11-15 без змін змісту. Правило для агента, що вантажиться при роботі з кодом цієї фічі: [.claude/rules/features/deals-payments.md](../../.claude/rules/features/deals-payments.md). Індекс фіч: [README.md](README.md).

## Де в коді

- Угоди: `lib/deals/`, `components/deals/`, `app/api/deals/`, `lib/server/deal-*.ts`, `lib/server/payment-repo.ts`, `lib/server/payout-repo.ts`.
- Безпечна угода, Monobank: `lib/server/safe-deal.ts`, `lib/monobank/`, `app/api/monobank/`.
- Крипта й ескроу: `lib/crypto/`, `components/wallet/`, `lib/server/escrow-gate.ts`, `lib/server/escrow-sync.ts`, `lib/server/crypto-config.ts`, `app/api/crypto/`.
- Допомога у спорах: `lib/deals/dispute-aids.ts`, `lib/deals/complaints.ts`, `lib/admin/deal-timeline.ts`.
- Реквізити виконавця: `lib/deals/requisites.ts`, `components/requisites/`, `app/api/requisites/`.

## Опис

- Wallets: wagmi 3 + viem + react-query (`components/wallet`, `lib/crypto/pay-flow.ts`). They load only through
  `next/dynamic` in the payment and requisites panels; nothing imports them on the home page or the map. The
  end-to-end check against a local Hardhat node is `npm run test:chain` (needs `contracts` built).
  Escrow deals (`method: "escrow"`, amounts in whole USDT, one contract clone per stage) take their stage status only from
  the contract state (`lib/deals/escrow-state.ts`, `lib/server/escrow-sync.ts`); `CRYPTO_MAX_DEAL_USDT` caps a deal
  (default 1000, never above the factory limit read from the contract). Wallet reads go through the connected wallet's provider.

- Escrow cap `CRYPTO_MAX_DEAL_USDT`: development 1000, production 10000 (`wrangler.jsonc`). The production contract
  is deployed with 50 000; raising the server cap above 10 000 waits for an audit. Code default 1000 is not changed.

- Безпечна угода (гроші через Monobank) вмикається змінними `SAFE_DEAL_MODE` = `off` (типово) | `allowlist` | `on`
  та `SAFE_DEAL_USERS` (пошти через кому). Нові угоди й оплата питають режим (`lib/server/safe-deal.ts`), гроші, що вже
  в русі (вебхук, звірка, виплата, sweep), його не питають. Юридичні тексти показують її лише в режимі `on`; крипту (розділ «Крипта» в умовах, отримувачі в політиці) лише коли хоч один із `crypto_proof`, `crypto_wallet`, `crypto_escrow` у режимі `on` (`cryptoPublic()` у `lib/server/safe-deal.ts`); про `foreign_links` вони не кажуть ніде.
  Токени: `MONOBANK_TOKEN` (звичайний термінал) і `MONOBANK_SPLIT_TOKEN` (розщеплення), `MONOBANK_PLATFORM_RECEIVER_ID`.
  «Заморожено» і «виплачено» ставить лише підтверджена банком відповідь (`lib/deals/payment-status.ts`).

- Допомога у спорах (`lib/deals/dispute-aids.ts`, `complaints.ts`, `lib/admin/deal-timeline.ts`): «Що вважаємо готовим» (до 500) ставиться
  при створенні умов і потім не змінюється; чек (`stage.receiptAttachmentId`) це картинка з розмови угоди, угода без `conversationId`
  чек не приймає; результат етапу (`stage.delivery`: текст до 1000 і https-посилання) додається до «здати етап». Скарга на пряму угоду
  (`deal_complaints`, `POST /api/deals/:id/complaint`) гроші й статус етапу не чіпає; закриває її модератор у `/admin?tab=complaints`,
  закриття (хто, коли, коментар) лежить у самому рядку скарги, окремого журналу немає. Друга сторона бачить лише службовий рядок у розмові.

- «Перевірена угода» (`reviews.verified`, `lib/deals/verified.ts`): сервер ставить її при створенні відгуку, якщо угода `completed` і оплату кожного етапу підтвердив банк (`paidAmount`), контракт (`paidUnits`) або блокчейн (запис у `crypto_proofs`). Переказ на IBAN, Binance, PayPal і Wise ніколи не дає позначки; старі відгуки мають `verified = 0`.

- Нарахування комісії за фактом (`lib/fees/marks.ts`, `lib/server/fee-booking.ts`), лише прямі угоди з `deal.fee`. «Я оплатив(ла)» чи «Оплату отримано» з `pending` ставить на етап `paidMark`; 30 хвилин (`FEE_UNDO_MINUTES`) той, хто натиснув, бачить «Скасувати позначку», і скасування прибирає позначку з її часом і способом оплати (мітки нагадувань, чек і результат лишаються). Скасувати не можна, щойно друга сторона відповіла (підтвердила, прийняла, після позначки виконавця додала чек) чи етап здано. У журнал комісія йде, коли строк минув або друга сторона погодилась: позначку замовника підтверджує «Оплату отримано», позначку виконавця приймання роботи замовником (здача виконавцем згодою не є). Оплата гаманцем і за хешем USDT (`claimDirectPayment` із `proven`) та позначки без `paidMark` записуються одразу й не скасовуються. Пише це кожен запис угоди й крок tick `book_fees` (до 50 угод за прохід): нарахування і `feeBookedAt` в етапі одним batch лише для прочитаної ревізії угоди, тож збій наздоганяється, а двічі не пишеться.

- Спори щодо комісії (`fee_disputes`, `lib/server/fee-dispute-repo.ts`, `POST /api/deals/:id/fee-mark`): друга сторона відкриває спір із моменту позначки, той, хто натиснув, коли скасувати вже не можна; обидва до 14 днів (`FEE_DISPUTE_DAYS`) після запису. Один відкритий спір на етап; причину (10–500 символів) бачить лише модератор, стан спору обидві сторони бачать під етапом. Поки спір відкритий: незаписана комісія не записується, записана позначена «на розгляді» й не входить у строк і прострочення (`dueDateOf`, `isFeeOverdue` у `lib/fees/due.ts`, дані `feeDueEntries`), скасувати позначку не можна, жодна зі сторін не видалить акаунт. Інші дії з етапом спір не зупиняє. Рішення в `/admin?tab=fees` (`POST /api/admin/fee-disputes/:id/decision`, коментар і TOTP, лист власнику): `paid` лишає чи записує комісію, і ту саму позначку вдруге не оскаржити; `not_paid` повертає етап у `pending` (завершена угода знову `accepted`), записану комісію знімає коригування `fee_void_<id>` без `invoiceId`, а `feeRound` в етапі росте, тож справжня оплата нарахується знову (унікальний індекс за угодою, етапом і `round`). Наступні етапи чекають, доки повернутий етап знову не пройдено. Відгуки не змінюються: залишений на завершеній угоді лишається.

- Оплата комісії за фактом (`lib/server/fee-repo.ts`, `fee-reconcile.ts`, `components/fees`): борг гасить разовий рахунок Monobank, у журнал його пише лише `success` з нашою сумою, один раз; за однакової `modifiedDate` він приймається після `created`, `processing` чи `hold`. Поки банк обробляє рахунок (`processing`, `hold`), «Рахунок» показує це й замість «Сплатити» дає «Перевірити статус», а `POST /api/fees/invoice` відповідає 409 `fee_invoice_pending`. Платіжний рахунок у людини один (`lib/server/fee-invoice-open.ts`): перед новим сервер питає банк про кожен незавершений, оплачений зараховує, неоплачений `created` скасовує в банку (`POST /api/merchant/invoice/remove`, сторінку оплати не зберігаємо) і позначає `expired`; банк не відповів: 502, нового рахунку немає. Дві вкладки одночасно розводить двохвилинний замок в `auth_attempts` (409 `fee_invoice_busy`). Рахунок, старший за 48 годин, не замикає оплату: 404 від банку чи невдале скасування `created` закривають його в нас, а `failure` і `expired` приймаються й за тієї самої `modifiedDate`. Крок tick `fee_reconcile` звіряє незавершені рахунки віком від 2 хвилин до 48 годин (в обробці й старші), до 20 за прохід. Переплата лишається на рахунку, «Рахунок» показує її як залік у наступні нарахування. Адреси повернення й вебхука рахунку комісії беруться з `SITE_URL` (без нього з запиту). У формах умов «без комісії» й «немає» видно лише після відповіді `/api/fees`: поки її немає, у рядку комісії стоїть перевірка чи «Спробувати ще», а замовник пряму угоду не надсилає. `reversed` зарахованого рахунку додає коригування `fee_rev_<invoiceId>` (борг і строк стають як до оплати); приходить воно лише вебхуком, бо оплачений рахунок уже не звіряється. `reversed` з ненульовою `finalAmount` і часткове повернення зі статусом `success` журнал не міняють: перший пишеться в журнал подій як `fee_partial_reversal`.
