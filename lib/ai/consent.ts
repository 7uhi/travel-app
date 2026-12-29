/**
 * The version of what people are told before their information goes to an AI
 * provider (components/preferences/AiSettingsPanel.tsx, AiAgreement.tsx, and
 * the privacy policy). Raise it whenever something new is sent or the provider
 * changes: every trip and member is then off until they agree again.
 *
 * 1: Claude on Amazon Web Services. Trips turned on before versions existed
 * are 0, because the text they confirmed named no provider.
 */
export const AI_CONSENT_VERSION = 1;

/** Whether the owner has suggestions on, under the current disclosure. */
export function isTripConsentCurrent(
  setting: { suggestionsEnabled: boolean; consentVersion: number } | null,
): boolean {
  return (
    setting !== null &&
    setting.suggestionsEnabled &&
    setting.consentVersion === AI_CONSENT_VERSION
  );
}
