export const wizardStepKey = 'fiesta.spotify.wizardStep';
export const registrationKey = 'fiesta.spotify.registrationRequired';

export function validClientId(value: string, mock: boolean) {
  const id = value.trim();
  return /^[a-f0-9]{32}$/i.test(id) || (mock && id === 'mock');
}

export const issues = {
  cancelled: { step: 4, message: 'admin.youCancelledSpotifyAuthorisation' },
  client: { step: 3, message: 'wizard.clientError' },
  redirect: { step: 2, message: 'wizard.redirectError' },
  registration: { step: 4, message: 'wizard.registration' },
  generic: { step: 4, message: 'wizard.failed' },
} as const;
export type Issue = keyof typeof issues;
export function isIssue(value: string | null): value is Issue {
  return value !== null && Object.hasOwn(issues, value);
}
export function tokenIssue(code: string, description?: string): Issue {
  if (code === 'invalid_client') return 'client';
  if (code === 'invalid_grant' && /redirect/i.test(description || '')) return 'redirect';
  return 'generic';
}
export function registrationRequired(status: number, body: string) {
  return status === 403 && /user (?:is )?not registered/i.test(body);
}
