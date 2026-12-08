export interface DoctorCheckResult {
  name: string;
  pass: boolean;
  message: string;
}

function checkWellFormedUrl(
  name: string,
  envVarName: string,
  value: string | undefined,
): DoctorCheckResult {
  if (!value) {
    return { name, pass: false, message: `${envVarName} is not set` };
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { name, pass: false, message: `${envVarName} ("${value}") is not a valid URL` };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { name, pass: false, message: `${envVarName} must use http(s)` };
  }
  return { name, pass: true, message: `${envVarName} is well-formed` };
}

async function checkBaseUrlReachable(
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): Promise<DoctorCheckResult> {
  const name = 'base URL reachable';
  const baseUrl = env.LOCKERSTACK_BASE_URL;
  if (!baseUrl) {
    return { name, pass: false, message: 'LOCKERSTACK_BASE_URL is not set' };
  }
  try {
    await fetchImpl(baseUrl);
    return { name, pass: true, message: `${baseUrl} responded` };
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    return { name, pass: false, message: `${baseUrl} was not reachable: ${reason}` };
  }
}

function checkClientCredentials(env: Record<string, string | undefined>): DoctorCheckResult {
  const name = 'client credentials';
  const hasId = Boolean(env.LOCKERSTACK_CLIENT_ID);
  const hasSecret = Boolean(env.LOCKERSTACK_CLIENT_SECRET);
  if (hasId && hasSecret) {
    return {
      name,
      pass: true,
      message: 'LOCKERSTACK_CLIENT_ID and LOCKERSTACK_CLIENT_SECRET are set',
    };
  }
  const missing = [
    !hasId ? 'LOCKERSTACK_CLIENT_ID' : undefined,
    !hasSecret ? 'LOCKERSTACK_CLIENT_SECRET' : undefined,
  ].filter((v): v is string => v !== undefined);
  return { name, pass: false, message: `missing: ${missing.join(', ')}` };
}

export async function runDoctor(
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch = fetch,
): Promise<DoctorCheckResult[]> {
  return [
    checkWellFormedUrl('redirect URI', 'LOCKERSTACK_REDIRECT_URI', env.LOCKERSTACK_REDIRECT_URI),
    await checkBaseUrlReachable(env, fetchImpl),
    checkClientCredentials(env),
    checkWellFormedUrl('simulator URL set', 'SIMULATOR_URL', env.SIMULATOR_URL),
  ];
}
