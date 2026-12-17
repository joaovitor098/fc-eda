export const isUuid = (value) =>
  typeof value === 'string' && value.length === 36 &&
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);

export function parseBalanceUpdated(value) {
  let event;
  try {
    event = JSON.parse(value?.toString('utf8'));
  } catch {
    return null;
  }

  if (event?.Name !== 'BalanceUpdated') return null;
  const payload = event.Payload;
  if (!isUuid(payload?.account_id_from) || !isUuid(payload?.account_id_to) ||
      !Number.isFinite(payload.balance_account_id_from) ||
      !Number.isFinite(payload.balance_account_id_to)) {
    return null;
  }

  return [
    { accountId: payload.account_id_from.toLowerCase(), balance: payload.balance_account_id_from },
    { accountId: payload.account_id_to.toLowerCase(), balance: payload.balance_account_id_to },
  ];
}
