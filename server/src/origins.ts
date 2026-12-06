export function publicOrigins(value = process.env.PUBLIC_ORIGIN) {
  return (
    value
      ?.split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const url = new URL(s);
        if (
          !['http:', 'https:'].includes(url.protocol) ||
          url.origin !== s.replace(/\/$/, '')
        )
          throw Error(
            'PUBLIC_ORIGIN needs HTTP(S) origins separated by commas',
          );
        return url.origin;
      }) ?? []
  );
}
export function allowsOrigin(
  origin: string | undefined,
  host: string | undefined,
  origins = publicOrigins(),
) {
  if (!origin) return true;
  if (origins.length) return origins.includes(origin);
  return origin === 'http://' + host || origin === 'https://' + host;
}
export function secureCookies() {
  return (
    !!process.env.RAILWAY_ENVIRONMENT_ID ||
    publicOrigins().some((o) => o.startsWith('https://'))
  );
}
