const completedKey = (adminId: string) => `atlas.onboarding.${adminId}`;

export function hasCompletedOnboarding(adminId: string) {
  try {
    return localStorage.getItem(completedKey(adminId)) === "complete";
  } catch {
    return false;
  }
}

export function completeOnboarding(adminId: string) {
  try {
    localStorage.setItem(completedKey(adminId), "complete");
  } catch {
    // Onboarding still completes for this session when browser storage is unavailable.
  }
}
