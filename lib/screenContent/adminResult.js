export const ok = (value) => ({ ok: true, value });
export const fail = (code, error) => ({ ok: false, code, error });
