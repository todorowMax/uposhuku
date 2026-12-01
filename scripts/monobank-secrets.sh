#!/usr/bin/env bash
# scripts/monobank-secrets.sh
#
# Перевіряє токен Monobank у банку й кладе ключі в секрети воркера. Токен вводиться прихованим вводом і ніде не
# друкується: не в чат, не в git, не в історію shell і не в список процесів.
#
#   bash scripts/monobank-secrets.sh check           # лише перевірити токен (читання), нічого не записує
#   bash scripts/monobank-secrets.sh development     # dev (dev.findlyfy.com): приймає лише тестовий токен
#   bash scripts/monobank-secrets.sh production      # прод (findlyfy.com): приймає лише бойовий токен
#
# Які секрети:
#   MONOBANK_TOKEN                 звичайний термінал: оплата комісії за фактом і розміщення на карті
#   MONOBANK_SPLIT_TOKEN           термінал розщеплення: безпечна угода (коли банк увімкне розщеплення)
#   MONOBANK_PLATFORM_RECEIVER_ID  id отримувача-платформи в розщепленні (зі списку, який друкує перевірка)
#
# Кожен можна пропустити: Enter на питання «Оновити?» без «y» лишає секрет як є.
# Тестовий токен впізнаємо за merchantId, що починається з «test_» (так само, як scripts/mono-split-probe.ts).
# Для тестового токена створюємо й одразу скасовуємо пробний рахунок на 1 ₴: термінал розщеплення відхиляє рахунок
# без splitReceiverId, тож у MONOBANK_TOKEN (комісія, розміщення) він не годиться.

set -euo pipefail

MODE="${1:-}"
if [[ "$MODE" != "check" && "$MODE" != "development" && "$MODE" != "production" ]]; then
  echo "Вкажіть режим: check, development або production." >&2
  echo "Приклад: bash scripts/monobank-secrets.sh development" >&2
  exit 1
fi

cd "$(dirname "$0")/.."

TOKEN=""
KIND=""
PLAIN=""
CODE=""
BODY=""

# «Так» у будь-якій розкладці: «н» стоїть на клавіші «y», ще «д», «да», «так».
is_yes() {
  case "$1" in
    y | Y | yes | н | Н | д | Д | да | Да | так | Так) return 0 ;;
    *) return 1 ;;
  esac
}

# Прихований ввід. Повертає 1, якщо нічого не ввели чи це явно не токен.
read_token() {
  TOKEN=""
  read -r -s -p "Вставте токен (на екрані не з'явиться) й натисніть Enter: " TOKEN || true
  echo
  TOKEN="${TOKEN//[[:space:]]/}"
  if [[ -z "$TOKEN" || "$TOKEN" == *\"* || "$TOKEN" == *\\* ]]; then
    echo "Порожньо або це не токен." >&2
    return 1
  fi
}

# Запит до банку з токеном: $1 шлях, $2 тіло JSON (тоді POST). Заголовок з токеном іде через stdin, а не аргументом curl.
mono_call() {
  local raw
  local -a body=()
  [[ -z "${2:-}" ]] || body=(-H 'content-type: application/json' -d "$2")
  raw="$(printf 'header = "X-Token: %s"\n' "$TOKEN" |
    curl -sS -m 20 -K - -H 'X-Cms: findlyfy' ${body[@]+"${body[@]}"} -w $'\n%{http_code}' "https://api.monobank.ua$1")" || return 1
  CODE="${raw##*$'\n'}"
  BODY="${raw%$'\n'*}"
}

# Друкує частину відповіді банку: $1 це вираз від розібраного JSON `r`.
from_body() {
  printf '%s' "$BODY" | node -e '
    let text = "";
    process.stdin.on("data", (chunk) => (text += chunk)).on("end", () => {
      let r = {};
      try { r = JSON.parse(text) ?? {}; } catch {}
      process.stdout.write(String(new Function("r", "return " + process.argv[1])(r) ?? ""));
    });' "$1"
}

# Лише для тестового токена. Ставить PLAIN=yes|no|unknown: чи приймає термінал рахунок без отримувача розщеплення.
check_plain() {
  local invoice_id
  PLAIN="unknown"
  mono_call /api/merchant/invoice/create '{"amount":100,"ccy":980,"merchantPaymInfo":{"reference":"token-check","destination":"token check","basketOrder":[{"name":"token check","qty":1,"sum":100,"code":"check"}]}}' ||
    { echo "  Звичайні оплати: не перевірено, банк не відповів." >&2; return 0; }
  if [[ "$CODE" == "200" ]]; then
    PLAIN="yes"
    invoice_id="$(from_body 'r.invoiceId')"
    echo "  Звичайні оплати (комісія, розміщення): так."
    mono_call /api/merchant/invoice/remove "{\"invoiceId\":\"$invoice_id\"}" || true
  elif [[ "$BODY" == *splitReceiverId* ]]; then
    PLAIN="no"
    echo "  Звичайні оплати (комісія, розміщення): НІ, це термінал розщеплення (банк вимагає splitReceiverId)."
  else
    echo "  Звичайні оплати: не перевірено, HTTP $CODE $(from_body 'r.errText ?? r.errorDescription')"
  fi
}

# Питає банк, чий це токен і які отримувачі розщеплення на ньому є. Ставить KIND=test|live.
check_token() {
  local merchant_id
  PLAIN="unknown"
  mono_call /api/merchant/details || { echo "Не вдалося з'єднатися з банком." >&2; return 1; }
  if [[ "$CODE" != "200" ]]; then
    echo "Банк НЕ прийняв токен: HTTP $CODE $(from_body 'r.errText ?? r.errorDescription')" >&2
    return 1
  fi
  merchant_id="$(from_body 'r.merchantId')"
  if [[ -z "$merchant_id" ]]; then
    echo "Банк відповів без merchantId, токен не перевірено." >&2
    return 1
  fi
  if [[ "$merchant_id" == test_* ]]; then KIND="test"; else KIND="live"; fi
  echo
  echo "Банк прийняв токен."
  echo "  Мерчант: $(from_body 'r.merchantName') ($merchant_id), код $(from_body 'r.edrpou')"
  if [[ "$KIND" == "test" ]]; then echo "  Це ТЕСТОВИЙ токен."; else echo "  Це БОЙОВИЙ токен."; fi

  if ! mono_call /api/merchant/split-receiver/list; then
    echo "  Розщеплення: банк не відповів." >&2
  elif [[ "$CODE" == "200" ]]; then
    echo "  Отримувачів розщеплення: $(from_body '(r.list ?? []).length')"
    from_body '(r.list ?? []).map((x) => `    ${x.id}  ${x.edrpou}  ${x.name}\n`).join("")'
  else
    echo "  Розщеплення: HTTP $CODE $(from_body 'r.errText ?? r.errorDescription')"
  fi
  [[ "$KIND" != "test" ]] || check_plain
}

if [[ "$MODE" == "check" ]]; then
  read_token
  check_token
  echo
  echo "Нічого не записано."
  exit 0
fi

if [[ "$MODE" == "production" ]]; then
  read -r -p "Це ПРОД (findlyfy.com). Продовжити? [y/N] " sure
  is_yes "$sure" || { echo "Скасовано."; exit 0; }
fi

wanted() {
  local name="$1" hint="$2" answer
  echo
  echo "$name: $hint"
  read -r -p "Оновити $name на $MODE? [y/N] " answer
  is_yes "$answer" || { echo "Пропущено."; return 1; }
}

put_secret() {
  printf '%s' "$2" | npx wrangler secret put "$1" --env "$MODE"
}

# Токен записуємо лише після того, як банк його прийняв і він пасує середовищу.
check_and_put() {
  wanted "$1" "$2" || return 0
  read_token && check_token || { echo "$1 не змінено."; return 0; }
  if [[ "$MODE" == "development" && "$KIND" != "test" ]]; then
    echo "На dev вхід за тестовим кодом, тому бойовий токен сюди не кладемо. $1 не змінено." >&2
    return 0
  fi
  if [[ "$MODE" == "production" && "$KIND" != "live" ]]; then
    echo "На прод тестовий токен не кладемо. $1 не змінено." >&2
    return 0
  fi
  if [[ "$1" == "MONOBANK_TOKEN" && "$KIND" == "test" && "$PLAIN" != "yes" ]]; then
    echo "Цей токен не пройшов пробний звичайний рахунок. $1 не змінено." >&2
    return 0
  fi
  put_secret "$1" "$TOKEN"
}

check_and_put MONOBANK_TOKEN "звичайний термінал Findlyfy (комісія за фактом, розміщення)"
check_and_put MONOBANK_SPLIT_TOKEN "термінал розщеплення (безпечна угода)"

if wanted MONOBANK_PLATFORM_RECEIVER_ID "id отримувача-платформи (нашого ФОП) у розщепленні"; then
  receiver=""
  read -r -p "Вставте id і натисніть Enter: " receiver || true
  receiver="${receiver//[[:space:]]/}"
  if [[ -n "$receiver" ]]; then put_secret MONOBANK_PLATFORM_RECEIVER_ID "$receiver"; else echo "Порожньо, не змінено."; fi
fi

echo
echo "Секрети Monobank на $MODE зараз (лише назви):"
npx wrangler secret list --env "$MODE" | grep -o '"MONOBANK[A-Z_]*"' || echo "(жодного)"
echo
echo "Готово. Секрет діє одразу, окремий деплой не потрібен."
